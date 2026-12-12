// modul/ai.js — .ai: tanya AI (tanpa ingatan, 1 proses = 1 jawaban). Urutan: Ollama lokal dulu, API cadangan kedua (ai_api_* di pengaturan.ini;
// ai_lokal = tidak melewati Ollama; ai_api_provider = openai atau gemini)
// Aturan:
//  - hanya pemain terdaftar; pemain sudahmati ditolak
//  - GLOBAL hanya 1 proses AI pada satu waktu (yang lain ditolak, tidak diantre)
//  - biaya wallet per pertanyaan (default Rp1.000, owner bisa ubah lewat .aiharga)
//  - biaya dipotong lewat wager.lock; kalau AI gagal/timeout biaya dikembalikan (refund)
//    dan kalau bot crash di tengah proses, taruhan.json merefundnya saat bot start lagi
//  - model, system prompt, harga, dan temperature diatur owner, disimpan di ai_config.json
const { chatOpenAI, chatGemini, bersih } = require('../_inti/apicadangan')

module.exports = (api) => {
  const { wager, playerSelf, pinjolSettle, pinjolTail, judolGet, rp, THIN, log, NEED_DAFTAR, DEAD_TEXT, makeJsonStore, parseAmount, WALLET_MAX } = api

  const store = makeJsonStore('./ai_config.json', 'ai_config.json')
  const DEFAULTS = {
    host: 'http://127.0.0.1:11434', // pakai 127.0.0.1 (bukan localhost) supaya tidak nyasar ke IPv6 di Windows
    model: 'gemma3:1b',
    price: 1000,
    prompt: 'Kamu asisten WhatsApp. Jawab singkat, jelas, dan sopan dalam bahasa Indonesia kecuali pengguna memakai bahasa lain. Jangan mengarang fakta; kalau tidak tahu, bilang tidak tahu.',
    maxTokens: 350, // batas panjang jawaban (token)
    timeoutSec: 120, // batas waktu satu proses
    temperature: 0.7,
  }
  const Q_MAX = 600 // batas karakter pertanyaan
  const PROMPT_MAX = 1500 // batas karakter system prompt
  const ANSWER_MAX = 3500 // batas karakter jawaban yang dikirim ke WhatsApp
  const PRICE_MAX = 1e6
  const TEMP_MIN = 0
  const TEMP_MAX = 2

  function cfg() {
    const raw = store.read()
    const c = { ...DEFAULTS }
    if (typeof raw.host === 'string' && /^https?:\/\//.test(raw.host)) c.host = raw.host.replace(/\/+$/, '')
    if (typeof raw.model === 'string' && raw.model.trim()) c.model = raw.model.trim().slice(0, 100)
    if (Number.isSafeInteger(raw.price) && raw.price >= 0 && raw.price <= PRICE_MAX) c.price = raw.price
    if (typeof raw.prompt === 'string') c.prompt = raw.prompt.slice(0, PROMPT_MAX)
    if (Number.isInteger(raw.maxTokens) && raw.maxTokens >= 16 && raw.maxTokens <= 2000) c.maxTokens = raw.maxTokens
    if (Number.isInteger(raw.timeoutSec) && raw.timeoutSec >= 10 && raw.timeoutSec <= 600) c.timeoutSec = raw.timeoutSec
    if (Number.isFinite(raw.temperature) && raw.temperature >= TEMP_MIN && raw.temperature <= TEMP_MAX) c.temperature = raw.temperature
    return c
  }
  // Simpan hanya field yang berbeda dari bawaan supaya file tetap kecil dan mudah dibaca.
  function patch(obj) {
    const cur = store.read()
    store.save({ ...cur, ...obj })
  }

  let running = null // { key, since, ctrl } — satu-satunya proses AI yang boleh berjalan

  async function ollama(c, path, body, ctrl) {
    const res = await fetch(c.host + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      let msg = ''
      try { msg = (await res.json()).error || '' } catch {}
      const e = new Error(msg || `HTTP ${res.status}`)
      e.status = res.status
      throw e
    }
    return res.json()
  }
  const installedModels = async (c) => ((await ollama(c, '/api/tags')).models || []).map((m) => String(m.name || m.model || '')).filter(Boolean)

  const quotedText = (m) => {
    const q = m.extendedTextMessage?.contextInfo?.quotedMessage
    return String(q?.conversation || q?.extendedTextMessage?.text || '').trim()
  }

  async function cmdAi(c) {
    const { arg, m, reply } = c
    const me = await playerSelf(c)
    if (!me.key) return reply(NEED_DAFTAR)
    if (judolGet(me.key)?.sudahmati) return reply(DEAD_TEXT.taruhan.replace('bertaruh', 'bertanya ke AI'))
    const cf = cfg()
    let q = String(arg || '').trim()
    if (!q) q = quotedText(m) // .ai tanpa teks + reply pesan = pertanyaannya isi pesan yang di-reply
    if (!q) return reply(`🤖 *TANYA AI*\n${THIN}\nGunakan: *.ai <pertanyaan>*\nBisa juga reply pesan lalu ketik *.ai*\n💰 Biaya: ${rp(cf.price)} per pertanyaan (dikembalikan kalau AI gagal)\n🧠 Tanpa ingatan: tiap pertanyaan berdiri sendiri.\n⏳ AI hanya melayani 1 orang pada satu waktu.`)
    if (q.length > Q_MAX) return reply(`❌ Pertanyaan terlalu panjang (${q.length} karakter). Maksimal ${Q_MAX}.`)
    if (running) return reply('⏳ AI sedang memproses pertanyaan lain. Coba lagi sebentar lagi (saldomu tidak dipotong).')

    // Slot proses diambil SINKRON sebelum await apa pun supaya dua pesan serentak tidak lolos bersamaan.
    const ctrl = new AbortController()
    running = { key: me.key, since: Date.now(), ctrl }
    let holdId = null
    try {
      const pr = pinjolSettle(me.key) // auto-debet pinjol dulu, seperti perintah game lain
      if (cf.price > 0) {
        const r = wager.lock(me.key, cf.price, 'ai')
        if (r.error === 'saldo') return reply(`❌ Saldo tidak cukup. Biaya .ai ${rp(cf.price)}, walletmu ${rp(r.balance)}.` + pinjolTail(pr))
        if (r.error === 'hold') return reply('❌ Kamu masih punya taruhan yang sedang berjalan. Selesaikan dulu.' + pinjolTail(pr))
        if (r.error === 'dead') return reply(DEAD_TEXT.taruhan)
        if (!r.ok) return reply('❌ Biaya tidak bisa diproses, coba lagi.' + pinjolTail(pr))
        holdId = r.id
      }
      // URUTAN: (1) Ollama lokal -> (2) API cadangan (ai_api_* di pengaturan.ini). Biaya hanya terpakai kalau salah satunya menjawab.
      const B = api.core.PENGATURAN.v
      const t0 = Date.now()
      let text = ''
      let via = ''
      const gagal = [] // alasan tiap tahap yang gagal
      if (B.ai_lokal) {
        const timer = setTimeout(() => ctrl.abort(), cf.timeoutSec * 1000)
        try {
          const data = await ollama(cf, '/api/chat', {
            model: cf.model,
            stream: false,
            keep_alive: '10m',
            messages: [{ role: 'system', content: cf.prompt }, { role: 'user', content: q }], // tidak ada riwayat: 1 proses 1 jawaban
            options: { num_predict: cf.maxTokens, temperature: cf.temperature },
          }, ctrl)
          text = String(data?.message?.content || '').trim()
          if (text) via = 'lokal'; else gagal.push('lokal memberi jawaban kosong')
        } catch (e) {
          gagal.push(ctrl.signal.aborted ? (api.isShuttingDown() ? 'bot sedang dimatikan' : `Ollama melewati batas waktu ${cf.timeoutSec} detik`)
            : /fetch failed|ECONNREFUSED/i.test(String(e.message) + String(e.cause?.code || '')) ? 'Ollama tidak bisa dihubungi'
            : e.status === 404 ? `model *${cf.model}* tidak ditemukan di Ollama`
            : String(e.message).split('\n')[0].slice(0, 120))
        } finally { clearTimeout(timer) }
      } else gagal.push('lokal dimatikan (ai_lokal = tidak)')

      const provider = B.ai_api_provider === 'gemini' ? 'gemini' : 'openai'
      const apiLabel = provider === 'gemini' ? 'Gemini' : 'API'
      const adaApi = provider === 'gemini' ? !!B.ai_api_key : !!B.ai_api_url // Gemini cukup key; OpenAI butuh URL
      if (!text && adaApi && !api.isShuttingDown()) {
        if (B.ai_lokal) log(`⚠️ .ai lokal gagal (${gagal[gagal.length - 1]}), pindah ke ${apiLabel}`)
        const ctrl2 = new AbortController()
        running.ctrl = ctrl2
        const timer2 = setTimeout(() => ctrl2.abort(), B.api_timeout_detik * 1000)
        try {
          const o = {
            url: B.ai_api_url, key: B.ai_api_key, model: B.ai_api_model,
            messages: [{ role: 'system', content: cf.prompt }, { role: 'user', content: q }],
            temperature: cf.temperature, maxTokens: cf.maxTokens, signal: ctrl2.signal,
          }
          text = provider === 'gemini' ? await chatGemini(o) : await chatOpenAI(o)
          if (text) via = apiLabel; else gagal.push(`${apiLabel} memberi jawaban kosong`)
        } catch (e) {
          gagal.push(ctrl2.signal.aborted && api.isShuttingDown() ? 'bot sedang dimatikan' : `${apiLabel}: ${bersih(e.message, B.ai_api_key)}`)
        } finally { clearTimeout(timer2) }
      } else if (!text) {
        gagal.push(provider === 'gemini' ? 'kunci Gemini (ai_api_key) belum diisi' : 'API cadangan belum diisi')
      }

      if (!text) {
        if (holdId) { wager.refund(holdId); holdId = null }
        const why = gagal.join('; ')
        log(`⚠️ .ai gagal (${me.key}): ${why}`)
        return reply(`❌ AI gagal menjawab: ${why}.\n💰 Biayamu dikembalikan.` + pinjolTail(pr))
      }
      if (holdId) { wager.pay(holdId, 0); holdId = null } // jawaban sudah ada: biaya resmi terpakai
      if (text.length > ANSWER_MAX) text = text.slice(0, ANSWER_MAX).trimEnd() + '…'
      const sec = ((Date.now() - t0) / 1000).toFixed(1)
      log(`🤖 .ai ${me.key} via=${via} model=${via === 'lokal' ? cf.model : B.ai_api_model} temp=${cf.temperature} ${sec}s ${text.length} karakter`)
      const saldo = cf.price > 0 ? `\n💰 -${rp(cf.price)} • sisa ${rp(me.rec.wallet)}` : ''
      // Jawaban langsung tampil tanpa header/nama model; info kecepatan & saldo di bawah.
      return reply(`${text}\n${THIN}\n⏱️ ${sec} dtk${via !== 'lokal' ? ` • via ${via}` : ''}${saldo}` + pinjolTail(pr))
    } finally {
      if (holdId) { try { wager.refund(holdId) } catch {} } // jaring pengaman kalau ada error tak terduga
      running = null
    }
  }

  async function cmdModel(c) {
    const { arg, reply } = c
    const cf = cfg()
    const name = String(arg || '').trim().split(/\s+/)[0]
    let list = null; let err = ''
    try { list = await installedModels(cf) } catch (e) { err = /fetch failed|ECONNREFUSED|timeout|aborted/i.test(String(e.message) + String(e.cause?.code || '') + e.name) ? 'Ollama tidak bisa dihubungi' : String(e.message).split('\n')[0] }
    if (!name) {
      return reply(`🧠 *MODEL AI*\n${THIN}\nAktif: *${cf.model}*\nHost: ${cf.host}\nTerpasang: ${list ? (list.length ? list.map((x) => (x === cf.model ? `*${x}* ✅` : x)).join(', ') : '(kosong)') : `⚠️ ${err}`}\n\nGanti: *.aimodel <nama>* (contoh: .aimodel gemma3:270m)`)
    }
    if (!/^[A-Za-z0-9._:\/-]{1,100}$/.test(name)) return reply('❌ Nama model tidak valid.')
    if (!list) return reply(`❌ Tidak bisa memeriksa daftar model: ${err}.\nModel tidak diganti.`)
    const hit = list.find((x) => x === name) || list.find((x) => x === name + ':latest')
    if (!hit) return reply(`❌ Model *${name}* belum terpasang di Ollama.\nTerpasang: ${list.join(', ') || '(kosong)'}\nPasang dulu di terminal: ollama pull ${name}`)
    patch({ model: hit })
    log(`🧠 .aimodel -> ${hit}`)
    return reply(`✅ Model AI sekarang: *${hit}*`)
  }

  async function cmdPrompt(c) {
    const { arg, reply } = c
    const cf = cfg()
    const t = String(arg || '').trim()
    if (!t) return reply(`📝 *SYSTEM PROMPT AI*\n${THIN}\n${cf.prompt}\n${THIN}\nGanti: *.aiprompt <teks>* (maks ${PROMPT_MAX} karakter, boleh beberapa baris)\nKembali ke bawaan: *.aiprompt reset*`)
    if (t.toLowerCase() === 'reset') { const cur = store.read(); delete cur.prompt; store.save(cur); return reply('✅ System prompt dikembalikan ke bawaan.') }
    if (t.length > PROMPT_MAX) return reply(`❌ Terlalu panjang (${t.length}). Maksimal ${PROMPT_MAX} karakter.`)
    patch({ prompt: t })
    log(`📝 .aiprompt diubah (${t.length} karakter)`)
    return reply(`✅ System prompt diperbarui (${t.length} karakter).`)
  }

  async function cmdHarga(c) {
    const { arg, reply } = c
    const cf = cfg()
    const t = String(arg || '').trim().toLowerCase()
    if (!t) return reply(`💰 Biaya .ai sekarang: *${rp(cf.price)}* per pertanyaan.\nGanti: *.aiharga <jumlah>* (boleh 500 / 1k / 0 untuk gratis)`)
    const v = t === '0' ? 0 : parseAmount(t)
    if (!Number.isSafeInteger(v) || v < 0 || v > PRICE_MAX || v > WALLET_MAX) return reply(`❌ Jumlah tidak valid. Maksimal ${rp(PRICE_MAX)}.`)
    patch({ price: v })
    log(`💰 .aiharga -> ${v}`)
    return reply(`✅ Biaya .ai sekarang: *${rp(v)}* per pertanyaan.`)
  }

  async function cmdTemp(c) {
    const { arg, reply } = c
    const cf = cfg()
    const t = String(arg || '').trim().toLowerCase()
    if (!t) {
      return reply(`🌡️ *TEMPERATURE AI*\n${THIN}\nSekarang: *${cf.temperature}*\nBawaan: ${DEFAULTS.temperature}\nRentang: ${TEMP_MIN} – ${TEMP_MAX}\n\nGanti: *.aitemp <angka>* (contoh: .aitemp 0.5)\nKembali ke bawaan: *.aitemp reset*\n\n• 0 – 0.3 : stabil & konsisten, cocok untuk fakta\n• 0.4 – 0.9 : seimbang\n• 1 ke atas : makin kreatif, tapi lebih mudah ngawur`)
    }
    if (t === 'reset') {
      const cur = store.read(); delete cur.temperature; store.save(cur)
      log('🌡️ .aitemp -> reset')
      return reply(`✅ Temperature dikembalikan ke bawaan: *${DEFAULTS.temperature}*`)
    }
    if (!/^\d+([.,]\d+)?$/.test(t)) return reply(`❌ Angka tidak valid. Pakai angka ${TEMP_MIN}–${TEMP_MAX}, contoh: *.aitemp 0.5*`)
    const v = Math.round(Number(t.replace(',', '.')) * 100) / 100
    if (!Number.isFinite(v) || v < TEMP_MIN || v > TEMP_MAX) return reply(`❌ Di luar rentang. Temperature harus ${TEMP_MIN}–${TEMP_MAX}.`)
    patch({ temperature: v })
    log(`🌡️ .aitemp -> ${v}`)
    return reply(`✅ Temperature AI sekarang: *${v}*`)
  }

  const OWNER_CMDS = new Set(['.aimodel', '.aiprompt', '.aiharga', '.aitemp'])
  return {
    name: 'ai',
    menuOrder: 40,
    menus: {
      hiburan: `▸ *.ai <pertanyaan>* — tanya AI lokal/API (berbayar wallet, tanpa ingatan)`,
      pengaturan: `▸ *.aimodel [nama]* — lihat/ganti model Ollama (owner)
▸ *.aiprompt [teks/reset]* — lihat/ganti system prompt (owner)
▸ *.aiharga [jumlah]* — lihat/ganti biaya (owner)
▸ *.aitemp [0-2/reset]* — lihat/ganti temperature AI (owner)`,
    },
    cmds: ['.ai', '.aimodel', '.aiprompt', '.aiharga', '.aitemp'],
    async run(c) {
      if (OWNER_CMDS.has(c.cmd) && !c.isOwner) return c.reply('❌ Khusus owner.')
      switch (c.cmd) {
        case '.ai': return cmdAi(c)
        case '.aimodel': return cmdModel(c)
        case '.aiprompt': return cmdPrompt(c)
        case '.aiharga': return cmdHarga(c)
        case '.aitemp': return cmdTemp(c)
      }
    },
    flush() { try { running?.ctrl.abort() } catch {} }, // saat shutdown: hentikan proses AI, biaya direfund di blok catch
  }
}

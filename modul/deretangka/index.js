// modul/deretangka/index.js — soal deret angka ala TIU CPNS, hanya di grup aktif. State di memori.
const TIME_MS = 60 * 1000
const HINT_AT_MS = 30 * 1000
const NEXT_DELAY_MS = 5 * 1000
const REWARD_WALLET = 3000
const REWARD_XP = 20
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

function makeQuestion(rand) {
  const kind = rand(0, 6)

  if (kind === 0) {
    // Aritmetika bertingkat (beda tingkat 1 bertambah konstan)
    const start = rand(1, 20)
    const d0 = rand(1, 7)
    const step = rand(1, 5)
    const seq = [start]
    for (let i = 0; i < 6; i++) seq.push(seq[i] + d0 + i * step)
    const answer = seq.pop()
    const diffs = []
    for (let i = 0; i < 5; i++) diffs.push(`+${d0 + i * step}`)
    return {
      seq,
      answer,
      clue: 'Pola aritmetika bertingkat (selisih bertambah tetap)',
      explain: `Selisih tiap suku: ${diffs.join(', ')}, lalu +${d0 + 5 * step}`,
    }
  }

  if (kind === 1) {
    // Dua larik selang-seling (ganjil & genap terpisah)
    const s1 = rand(2, 25)
    const s2 = rand(10, 40)
    const d1 = rand(2, 8) * (rand(0, 1) ? 1 : -1)
    let d2 = rand(2, 8) * (rand(0, 1) ? 1 : -1)
    if (d2 === d1) d2 = -d2
    const seq = []
    for (let i = 0; i < 8; i++) {
      seq.push(i % 2 === 0 ? s1 + (i / 2) * d1 : s2 + ((i - 1) / 2) * d2)
    }
    const answer = seq.pop() // indeks 7 (larik genap ke-4)
    const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`)
    return {
      seq,
      answer,
      clue: 'Pola dua larik selang-seling (posisi ganjil & genap terpisah)',
      explain: `Larik ke-1 (${fmt(d1)}), larik ke-2 (${fmt(d2)})`,
    }
  }

  if (kind === 2) {
    // Perkalian & penjumlahan/pengurangan bergantian
    const start = rand(2, 8)
    const mul = rand(2, 3)
    const add = rand(1, 7) * (rand(0, 2) === 0 ? -1 : 1)
    const seq = [start]
    const firstMul = rand(0, 1) === 1
    for (let i = 0; i < 6; i++) {
      const useMul = firstMul ? i % 2 === 0 : i % 2 === 1
      const next = useMul ? seq[i] * mul : seq[i] + add
      seq.push(next)
    }
    if (seq.some((x) => x <= 0 || x > 5000)) return makeQuestion(rand)
    const answer = seq.pop()
    const opAdd = add >= 0 ? `+${add}` : `${add}`
    return {
      seq,
      answer,
      clue: 'Pola operasi bergantian (perkalian & penjumlahan/pengurangan)',
      explain: firstMul ? `Bergantian ×${mul}, ${opAdd}` : `Bergantian ${opAdd}, ×${mul}`,
    }
  }

  if (kind === 3) {
    // Fibonacci (+ konstanta opsional)
    const a = rand(1, 6)
    const b = rand(2, 9)
    const c = rand(0, 2)
    const seq = [a, b]
    for (let i = 2; i < 7; i++) seq.push(seq[i - 1] + seq[i - 2] + c)
    const answer = seq.pop()
    return {
      seq,
      answer,
      clue: 'Pola penjumlahan dua suku sebelumnya (Fibonacci)',
      explain: c === 0 ? 'Setiap suku = jumlah 2 suku sebelumnya' : `Setiap suku = jumlah 2 suku sebelumnya + ${c}`,
    }
  }

  if (kind === 4) {
    // Perkalian tetap + offset tetap (x*m + k)
    const start = rand(2, 6)
    const mul = 2
    const k = rand(1, 5) * (rand(0, 2) === 0 ? -1 : 1)
    const seq = [start]
    for (let i = 0; i < 6; i++) seq.push(seq[i] * mul + k)
    if (seq.some((x) => x <= 0 || x > 2000) || new Set(seq).size < 6) return makeQuestion(rand)
    const answer = seq.pop()
    const opK = k >= 0 ? `+ ${k}` : `- ${Math.abs(k)}`
    return {
      seq,
      answer,
      clue: 'Pola perkalian tetap diikuti penjumlahan/pengurangan tetap',
      explain: `Setiap suku dikali ${mul} lalu ${opK}`,
    }
  }

  if (kind === 5) {
    // Pola bilangan kuadrat + konstanta
    const base = rand(1, 4)
    const offset = rand(-2, 8)
    const seq = []
    for (let i = 0; i < 7; i++) seq.push((base + i) * (base + i) + offset)
    if (seq.some((x) => x <= 0)) return makeQuestion(rand)
    const answer = seq.pop()
    const offStr = offset === 0 ? '' : offset > 0 ? ` + ${offset}` : ` - ${Math.abs(offset)}`
    return {
      seq,
      answer,
      clue: 'Pola bilangan kuadrat (n²)',
      explain: `Suku ke-n = (${base} + n - 1)²${offStr}`,
    }
  }

  // Pola 3 operasi berulang (+a, -b, +c) dengan 7 suku terlihat (2 siklus penuh)
  const a = rand(4, 12)
  const b = rand(1, a - 1)
  const c = rand(2, 10)
  const ops = [a, -b, c]
  const seq = [rand(5, 20)]
  for (let i = 0; i < 7; i++) seq.push(seq[i] + ops[i % 3])
  if (seq.some((x) => x <= 0)) return makeQuestion(rand)
  const answer = seq.pop()
  const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`)
  return {
    seq,
    answer,
    clue: 'Pola tiga operasi berulang',
    explain: `Siklus berulang: ${ops.map(fmt).join(', ')}`,
  }
}

function parseAns(s) {
  const t = String(s || '').trim()
  if (!/^-?\d{1,7}$/.test(t)) return null
  return Number(t)
}

module.exports = (api) => {
  const games = new Map()
  const lastEnd = new Map()
  const hourly = new Map()
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1))

  const say = async (jid, content) => {
    const sock = api.getSock()
    if (!sock) return
    try { await sock.sendMessage(jid, content) } catch (e) { api.log(`⚠️ deretangka: gagal kirim ke ${jid} (${String(e.message).split('\n')[0]})`) }
  }

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.t1); clearTimeout(g.t2)
    games.delete(jid)
    lastEnd.set(jid, Date.now())
    if (api.quiz) api.quiz.end(jid, 'deretangka')
    return g
  }

  function give(key) {
    if (!key) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    const rec = api.userData[key]
    if (!rec) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    if (api.judolGet(key)?.sudahmati) return { note: '👻 Arwah tidak menerima hadiah.' }
    const now = Date.now()
    const list = (hourly.get(key) || []).filter((t) => now - t < HOUR_MS)
    if (list.length >= REWARD_PER_HOUR) { hourly.set(key, list); return { note: `⏳ Batas hadiah ${REWARD_PER_HOUR}x per jam tercapai, kali ini tanpa hadiah.` } }
    list.push(now); hourly.set(key, list)
    const before = rec.wallet
    rec.wallet = Math.min(api.WALLET_MAX, before + REWARD_WALLET)
    const r = api.level?.addXp(key, REWARD_XP)
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? REWARD_XP : 0, levelUp: r?.levelUp || null, rec }
  }

  async function run(c) {
    if (!c.isGroup) return c.reply('❌ *.deretangka* hanya bisa dimainkan di grup.')
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'menyerah' || sub === 'skip') {
      const g = clearGame(c.jid)
      if (!g) return c.reply('ℹ️ Tidak ada soal deret angka yang sedang berjalan.')
      return c.reply(`🏳️ *MENYERAH*\n${api.THIN}\nDeret: ${g.q.seq.join(', ')}, *${g.q.answer}*\n💡 Pola: ${g.q.explain}\nKetik *.deretangka* untuk soal baru.`)
    }
    if (games.has(c.jid)) {
      const g = games.get(c.jid)
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - g.started)) / 1000))
      return c.reply(`🧮 Soal masih berjalan:\n*${g.q.seq.join(', ')}, ...?*\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat, atau *.deretangka nyerah*.`)
    }
    const wait = NEXT_DELAY_MS - (Date.now() - (lastEnd.get(c.jid) || 0))
    if (wait > 0) return c.reply(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi untuk soal baru.`)
    if (api.quiz) {
      const q = api.quiz.tryStart(c.jid, 'deretangka')
      if (!q.ok) return c.reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu.`)
    }
    const qq = makeQuestion(rand)
    const g = { q: qq, started: Date.now(), t1: null, t2: null }
    g.t1 = setTimeout(() => {
      if (games.get(c.jid) !== g) return
      say(c.jid, { text: `💡 *PETUNJUK TIU*\n${api.THIN}\n🔍 ${qq.clue}\n⏱️ Sisa waktu ${Math.round((TIME_MS - HINT_AT_MS) / 1000)} detik` })
    }, HINT_AT_MS)
    g.t2 = setTimeout(() => {
      if (games.get(c.jid) !== g) return
      clearGame(c.jid)
      say(c.jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\nDeret: ${qq.seq.join(', ')}, *${qq.answer}*\n💡 Pola: ${qq.explain}\nKetik *.deretangka* untuk soal baru.` })
    }, TIME_MS)
    if (g.t1.unref) { g.t1.unref(); g.t2.unref() }
    games.set(c.jid, g)
    api.log(`🧮 deretangka dimulai di ${c.jid}: ${qq.seq.join(', ')} -> ${qq.answer}`)
    return c.reply(`🧮 *DERET ANGKA (TIU CPNS)*\n${api.THIN}\nLanjutkan deret berikut:\n\n*${qq.seq.join(', ')}, ...?*\n\n⏱️ ${TIME_MS / 1000} detik. Jawab angkanya langsung di chat!\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (maks ${REWARD_PER_HOUR}x/jam)`)
  }

  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    const n = parseAns(c.text)
    if (n === null || n !== g.q.answer) return false
    if (!clearGame(c.jid)) return false
    let key = null
    try { key = (await api.playerSelf(c)).key } catch {}
    const rw = give(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `✅ *BENAR!* ${g.q.seq.join(', ')}, *${g.q.answer}*\n💡 ${g.q.explain}\n@${api.num(winner)}`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    t += '\n\nKetik *.deretangka* untuk soal baru.'
    api.log(`🧮 deretangka dijawab ${key || winner}: ${g.q.answer}`)
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'deretangka',
    menuOrder: 74,
    menus: {
      game: `▸ *.deretangka* — deret angka TIU CPNS, 60 dtk, Rp3.000 + 20 XP`,
    },
    cmds: ['.deretangka'],
    run,
    onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { makeQuestion, parseAns, games },
  }
}

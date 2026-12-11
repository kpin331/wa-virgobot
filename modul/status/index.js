// modul/status/index.js — VirgoBot Status: otomatis lihat dan unduh status WhatsApp kontak.
// SEMUA bawaan NONAKTIF. Fitur ini tersembunyi: hanya owner yang melihatnya (.menu status), dan hanya
// owner asli / nomor bot sendiri yang boleh mengubahnya (owner sementara dari .testowner tidak bisa).
//
// Perintah (direct): .statusview .statusreact .statusemoji .statusdl .statusaman
// Alur status masuk: virgobot.js (messages.upsert, status@broadcast) -> api.status.onStatus(sock, msg) -> antrean serial -> proses().
// Data: status.json (pengaturan + hitungan). Jeda mode aman bisa diubah di pengaturan.ini (status_aman_*).
//
// REAKSI STATUS DIHAPUS: reaksi ke status lewat Baileys 7 terbukti tidak berfungsi (lihat issue Baileys #2790/#2794).
// .statusreact dan .statusemoji tetap ada di menu tetapi hanya membalas "belum bisa digunakan". Setelan react lama di status.json diabaikan.
const path = require('path')
const { downloadMediaMessage } = require('@whiskeysockets/baileys')

module.exports = (api) => {
  const core = api.core
  const { log, sleep, rand, num, THIN } = api

  const DAY = 24 * 3600 * 1000
  const STATUS_JID = 'status@broadcast'
  const QUEUE_MAX = 200            // status menunggu diproses; lebihnya dibuang (status kadaluarsa 24 jam)
  const SEEN_MAX = 3000            // id status yang sudah pernah diproses (anti dobel)
  const DL_TIMEOUT_MS = 2 * 60 * 1000
  const REACT_NA = '⚠️ Fitur reaksi status masih belum bisa digunakan untuk saat ini.'

  // ===== Data (status.json) =====
  const store = api.makeJsonStore(path.join(core.ROOT_DIR, 'status.json'), 'status.json')
  let S = null
  let saveTimer = null
  const posInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)

  function load() {
    if (S) return S
    const r = store.read()
    const st = r.stat && typeof r.stat === 'object' ? r.stat : {}
    // Hanya setelan yang masih dipakai yang disimpan; react/emoji/direaksi/reactLog dari versi lama dibuang.
    S = {
      view: r.view === true,
      dl: r.dl === true,
      aman: r.aman === true,
      stat: { dilihat: posInt(st.dilihat), diunduh: posInt(st.diunduh) },
    }
    return S
  }
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
    if (S) store.save(S)
  }
  function save() { // ditunda 2 dtk supaya status beruntun tidak menulis file berkali-kali
    if (saveTimer) return
    saveTimer = setTimeout(() => { saveTimer = null; if (S) store.save(S) }, 2000)
    saveTimer.unref?.()
  }

  // ===== Jeda mode aman dari pengaturan.ini (dengan pengaman bila kunci belum ada) =====
  const cfg = () => {
    const v = (core.PENGATURAN && core.PENGATURAN.v) || {}
    let a = Number(v.status_aman_jeda_min_detik); let b = Number(v.status_aman_jeda_maks_detik)
    if (!Number.isFinite(a)) a = 5
    if (!Number.isFinite(b)) b = 20
    if (b < a) [a, b] = [b, a]
    return { jedaMin: a, jedaMax: b, videoMb: Number(v.video_maks_mb) || 100, fotoMb: Number(v.foto_maks_mb) || 16 }
  }

  // ===== Membaca isi status =====
  const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage']
  function unwrap(m) {
    let cur = m
    for (let i = 0; i < 4 && cur; i++) {
      const w = WRAPPERS.find((k) => cur[k] && cur[k].message)
      if (!w) break
      cur = cur[w].message
    }
    return cur || {}
  }
  // { kind: 'text'|'image'|'video'|'audio', node } atau null (protokol, reaksi, hapus, dll. = bukan status sungguhan)
  function statusKind(message) {
    const m = unwrap(message)
    if (m.imageMessage) return { kind: 'image', node: m.imageMessage }
    if (m.videoMessage) return { kind: 'video', node: m.videoMessage }
    if (m.audioMessage) return { kind: 'audio', node: m.audioMessage }
    if (m.extendedTextMessage || m.conversation) return { kind: 'text', node: m.extendedTextMessage || {} }
    return null
  }
  const tsMs = (msg) => { const t = Number(msg.messageTimestamp); return Number.isFinite(t) && t > 0 ? t * 1000 : 0 }
  const waktuWib = (ms) => new Date(ms || Date.now()).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace('.', ':')

  // ===== Nomor telepon pengirim status =====
  // Status dari kontak sering datang dengan participant berformat LID (xxxx@lid) tanpa participantAlt, jadi nomornya harus dicari
  // lewat pemetaan LID -> nomor milik Baileys. Urutan: (1) participantAlt / participant yang sudah berupa nomor, (2) lidMapping.getPNForLID,
  // (3) penyimpanan 'lid-mapping' langsung di authState. Hasil (termasuk "tidak ketemu") di-cache supaya tidak bolak-balik.
  const pnCache = new Map()
  const asPn = (j) => (typeof j === 'string' && j.endsWith('@s.whatsapp.net') ? num(j) : '')
  async function phoneOf(sock, key) {
    const direct = asPn(key.participantAlt) || asPn(key.participant)
    if (direct) return direct
    const lid = [key.participant, key.participantAlt].find((j) => typeof j === 'string' && j.endsWith('@lid'))
    if (!lid) return ''
    const lidUser = lid.split('@')[0].split(':')[0]
    if (pnCache.has(lidUser)) return pnCache.get(lidUser)
    let pn = ''
    try {
      const lm = sock.signalRepository?.lidMapping
      if (lm && typeof lm.getPNForLID === 'function') pn = asPn(await lm.getPNForLID(`${lidUser}@lid`)) || asPn(await lm.getPNForLID(lidUser))
    } catch (e) { log(`⚠️ Status: lidMapping gagal (${String(e.message).split('\n')[0]})`) }
    if (!pn) {
      try {
        const got = await sock.authState?.keys?.get('lid-mapping', [`${lidUser}_reverse`])
        const v = got && got[`${lidUser}_reverse`]
        if (v) pn = num(String(v))
      } catch {}
    }
    if (pnCache.size > 2000) pnCache.delete(pnCache.keys().next().value)
    if (pn) pnCache.set(lidUser, pn) // yang tidak ketemu tidak di-cache: pemetaan bisa baru terisi nanti
    return pn
  }

  // ===== Aksi ke WhatsApp =====
  const jedaAman = (s, c) => (s.aman ? rand(c.jedaMin * 1000, c.jedaMax * 1000) : rand(300, 900))

  async function lihat(sock, key) {
    await sock.readMessages([key])
    const s = load(); s.stat.dilihat++; save()
  }

  // true = terkirim, false = dilewati (mis. kebesaran)
  async function unduh(sock, msg, info, pn) {
    const c = cfg()
    const bytes = Number(info.node.fileLength) || 0
    const maxMb = info.kind === 'video' ? c.videoMb : c.fotoMb
    if (bytes > maxMb * 1024 * 1024) { log(`📥 Status ${msg.key.id} dilewati: ${(bytes / 1048576).toFixed(1)} MB > ${maxMb} MB`); return false }
    const buf = await Promise.race([
      downloadMediaMessage(msg, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage }),
      sleep(DL_TIMEOUT_MS).then(() => { throw new Error('unduh melewati batas waktu') }),
    ])
    if (!buf || !buf.length) throw new Error('hasil unduhan kosong')
    const caption = [
      `📥 *Status ${info.kind === 'video' ? 'video' : 'foto'}*`,
      `👤 ${msg.pushName || '-'} (${pn ? '+' + pn : 'nomor tidak diketahui'})`,
      `🕐 ${waktuWib(tsMs(msg))} WIB`,
      info.node.caption ? `\n${info.node.caption}` : '',
    ].filter((x) => x !== '').join('\n')
    const to = `${core.PHONE}@s.whatsapp.net` // nomor bot sendiri
    await sock.sendMessage(to, info.kind === 'video'
      ? { video: buf, caption, mimetype: info.node.mimetype || 'video/mp4', gifPlayback: info.node.gifPlayback === true }
      : { image: buf, caption })
    const s = load(); s.stat.diunduh++; save()
    return true
  }

  // Memproses satu status. Setelan dibaca ulang di sini: kalau owner mematikan fitur saat status masih mengantre, langsung berlaku.
  async function proses({ sock: sock0, msg }) {
    const s = load(); const c = cfg()
    const sock = api.getSock() || sock0
    const key = msg.key
    const info = statusKind(msg.message)
    if (!info) return
    const t = tsMs(msg)
    if (t && Date.now() - t > DAY) return // status sudah kadaluarsa
    const doDl = s.dl && (info.kind === 'image' || info.kind === 'video')
    if (!s.view && !doDl) return
    const pn = await phoneOf(sock, key)
    const who = pn || num(key.participant)

    if (s.view) {
      await sleep(jedaAman(s, c))
      try { await lihat(sock, key); log(`👁️ Status dilihat: ${who}${s.aman ? ' (aman)' : ''}`) }
      catch (e) { log(`⚠️ Gagal melihat status ${who}: ${String(e.message).split('\n')[0]}`) }
    }

    if (doDl && s.dl) {
      try { if (await unduh(sock, msg, info, pn)) log(`📥 Status ${info.kind} dari ${who} dikirim ke nomor bot`) }
      catch (e) { log(`⚠️ Gagal mengunduh status ${who}: ${String(e.message).split('\n')[0]}`) }
    }
  }

  // ===== Antrean serial =====
  const queue = []
  const seen = new Set()
  let working = false
  async function pump() {
    if (working) return
    working = true
    try {
      while (queue.length && !api.isShuttingDown()) {
        const job = queue.shift()
        try { await proses(job) } catch (e) { log(`⚠️ Status: ${String(e.message).split('\n')[0]}`) }
        await sleep(rand(200, 500))
      }
    } finally { working = false }
  }

  // Dipanggil virgobot.js untuk setiap pesan status@broadcast.
  function onStatus(sock, msg) {
    const s = load()
    if (!s.view && !s.dl) return // semua nonaktif = tidak ada kerja
    const key = msg && msg.key
    if (!key || key.fromMe || key.remoteJid !== STATUS_JID || !key.participant || !msg.message) return
    const mine = [sock.user?.id, sock.user?.lid].filter(Boolean).map(num)
    if (mine.includes(num(key.participant)) || (key.participantAlt && mine.includes(num(key.participantAlt)))) return // status sendiri
    if (!statusKind(msg.message)) return
    const t = tsMs(msg)
    if (t && Date.now() - t > DAY) return
    if (!key.id || seen.has(key.id)) return
    seen.add(key.id); if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value)
    if (queue.length >= QUEUE_MAX) { log(`⚠️ Antrean status penuh (${QUEUE_MAX}), status dari ${num(key.participant)} dilewati`); return }
    queue.push({ sock, msg })
    pump()
  }

  // ===== Perintah =====
  const FLAG = { '.statusview': 'view', '.statusdl': 'dl', '.statusaman': 'aman' }
  const DENY = '❌ Khusus owner asli atau nomor bot. Owner sementara tidak bisa mengatur fitur status.'

  async function cmd_toggle(mctx) {
    const { cmd, arg, isOwner, realOwner, from, reply } = mctx
    if (!isOwner) return // fitur tersembunyi: non-owner tidak dibalas
    const s = load(); const f = FLAG[cmd]
    const v = arg.toLowerCase().trim()
    if (v !== 'on' && v !== 'off') return reply(`Status *${cmd}*: *${s[f] ? 'aktif' : 'nonaktif'}*\nGunakan: *${cmd} on* atau *${cmd} off*`)
    if (!realOwner) return reply(DENY)
    const want = v === 'on'
    if (s[f] === want) return reply(`ℹ️ *${cmd}* sudah ${want ? 'aktif' : 'nonaktif'}. Tidak ada yang diubah.`)
    s[f] = want; saveNow()
    log(`📡 ${cmd} ${v} oleh ${from}`)
    const c = cfg()
    const msgs = {
      view: want ? '✅ Auto-lihat status aktif. Status kontak akan dilihat otomatis.' : '✅ Auto-lihat status dinonaktifkan.',
      dl: want ? '✅ Auto-unduh status aktif. Foto & video status kontak dikirim ke nomor bot ini.' : '✅ Auto-unduh status dinonaktifkan.',
      aman: want
        ? `✅ Mode aman aktif: jeda ${c.jedaMin}-${c.jedaMax} detik sebelum melihat status.`
        : '✅ Mode aman dinonaktifkan: tanpa jeda panjang.',
    }
    return reply(msgs[f])
  }

  // .statusreact dan .statusemoji: fitur reaksi belum bisa dipakai. Owner dapat jawaban itu; non-owner tetap tidak dibalas.
  async function cmd_reaksi(mctx) {
    if (!mctx.isOwner) return
    return mctx.reply(REACT_NA)
  }

  const HANDLERS = {
    '.statusview': cmd_toggle,
    '.statusreact': cmd_reaksi,
    '.statusemoji': cmd_reaksi,
    '.statusdl': cmd_toggle,
    '.statusaman': cmd_toggle,
  }

  // ===== Menu (.menu status, hanya owner; tidak ada di .menu biasa / .menu semua / .info) =====
  const fmtN = (n) => Number(n).toLocaleString('id-ID')
  const onOff = (b) => (b ? '🟢 aktif' : '🔴 nonaktif')
  function menuStatus() {
    const s = load(); const c = cfg()
    return `▸ *.statusview on/off* — lihat status kontak otomatis: ${onOff(s.view)}
▸ *.statusreact on/off* — reaksi status otomatis: ⛔ belum tersedia
▸ *.statusemoji <emoji…|random>* — emoji reaksi: ⛔ belum tersedia
▸ *.statusdl on/off* — unduh foto/video status, kirim ke nomor bot: ${onOff(s.dl)}
▸ *.statusaman on/off* — mode aman: ${onOff(s.aman)}
   jeda ${c.jedaMin}-${c.jedaMax} dtk sebelum melihat status

🔐 Atur on/off: nomor bot & owner asli (owner sementara hanya bisa melihat).
ℹ️ Bawaan semua nonaktif.

📊 *ANTRIAN*
${THIN}
👁️ Status dilihat: *${fmtN(s.stat.dilihat)}*
📥 Unduhan terkirim ke nomor bot: *${fmtN(s.stat.diunduh)}*
⏳ Menunggu diproses: *${queue.length + (working ? 1 : 0)}*`
  }

  return {
    name: 'status',
    menuOrder: 50,
    menus: { status: () => menuStatus() }, // bagian "status" tersembunyi, hanya dibuka .menu status oleh owner (lihat virgobot.js)
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
    expose: { onStatus },
    flush: saveNow,
  }
}

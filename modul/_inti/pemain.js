// modul/_inti/pemain.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
function makeJsonStore(file, label) {
  return {
    read() {
      try {
        if (!core.fs.existsSync(file)) return {}
        const raw = JSON.parse(core.fs.readFileSync(file, 'utf8'))
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('isi file bukan objek')
        return raw
      } catch (e) {
        core.log(`⚠️ ${label} rusak, dibuat ulang: ${String(e.message).split('\n')[0]}`)
        try { core.fs.renameSync(file, `${file}.rusak-${Date.now()}`) } catch {}
        return {}
      }
    },
    save(data) {
      try {
        const tmpF = `${file}.tmp`
        core.fs.writeFileSync(tmpF, JSON.stringify(data, null, 2))
        core.fs.renameSync(tmpF, file)
      } catch (e) { core.log(`❌ Gagal menyimpan ${label}: ${String(e.message).split('\n')[0]}`) }
    },
  }
}
const userStore = makeJsonStore(core.USER_FILE, 'user.json')
const judolStore = makeJsonStore(core.JUDOL_FILE, 'dataplayerjudol.json')
// ----- user.json -----
let userData = null
const userIndex = new Map() // nomor/LID apa pun -> kunci pemain
function userReindex() {
  userIndex.clear()
  for (const [k, v] of Object.entries(userData)) for (const id of v.ids) if (!userIndex.has(id)) userIndex.set(id, k)
}
function userLoad() {
  if (userData) return userData
  userData = {}
  for (const [k, v] of Object.entries(userStore.read())) {
    if (!v || typeof v !== 'object') continue
    const w = Number(v.wallet)
    userData[k] = {
      nama: String(v.nama || '').slice(0, 40),
      nomor: String(v.nomor || ''),
      ids: [...new Set([k, v.nomor, ...(Array.isArray(v.ids) ? v.ids : [])].filter(Boolean).map(String))],
      gender: String(v.gender || 'Tidak diketahui').slice(0, core.GENDER_CUSTOM_MAX),
      bio: String(v.bio || '').slice(0, core.BIO_MAX),
      wallet: Number.isFinite(w) && w > 0 ? Math.floor(Math.min(w, core.WALLET_MAX)) : 0,
      daftar: Number.isFinite(v.daftar) ? v.daftar : Date.now(),
      xp: Number.isFinite(Number(v.xp)) && Number(v.xp) > 0 ? Math.floor(Math.min(Number(v.xp), 1e12)) : 0, // modul/level.js
      level: Number.isFinite(Number(v.level)) && Number(v.level) > 0 ? Math.floor(Math.min(Number(v.level), 1e6)) : 0,
      namaCustom: v.namaCustom === true, // true = nickname dari .daftar <nama>, tidak ditimpa nama WhatsApp
    }
  }
  userReindex()
  core.log(`👤 user.json dimuat: ${Object.keys(userData).length} pemain`)
  return userData
}
const userDeleteHooks = [] // dipakai modul (inves, fx) untuk membuang data pemain yang dihapus lewat .deluser
const userSaveHooks = [] // dipakai modul (mis. level) untuk tahu bahwa seluruh user.json baru saja tertulis
const userSave = () => { userStore.save(userData); for (const f of userSaveHooks) { try { f() } catch {} } }
function userFind(ids) {
  userLoad()
  for (const n of ids) { const k = userIndex.get(n); if (k && userData[k]) return k }
  return null
}
// ----- dataplayerjudol.json -----
// Catatan pinjol satu pemain. Entri lama tanpa field ini otomatis dianggap tidak punya utang (level 1).
function pinjolClean(v) {
  const n = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0)
  v = v && typeof v === 'object' ? v : {}
  const lv = Math.floor(Number(v.level))
  const aktif = v.aktif === true && n(v.pokok) > 0 && n(v.sejak) > 0
  return {
    level: Number.isFinite(lv) && lv >= 1 ? Math.min(core.PINJOL_LIMITS.length, lv) : 1,
    aktif,
    pokok: aktif ? Math.min(core.PINJOL_TOTAL_MAX, n(v.pokok)) : 0,
    dibayar: aktif ? n(v.dibayar) : 0,
    sejak: aktif ? n(v.sejak) : 0,
    sita: aktif && v.sita === true,
    blacklist: aktif && v.blacklist === true,
  }
}
let judolData = null
function judolLoad() {
  if (judolData) return judolData
  judolData = {}
  for (const [k, v] of Object.entries(judolStore.read())) {
    if (!v || typeof v !== 'object') continue
    judolData[k] = {
      spin: Number.isFinite(v.spin) && v.spin > 0 ? Math.floor(v.spin) : 0,
      streak: Number.isFinite(v.streak) && v.streak > 0 ? Math.floor(v.streak) : 0,
      kalah: Number.isFinite(v.kalah) && v.kalah > 0 ? Math.floor(v.kalah) : 0,
      lastBet: Number.isFinite(v.lastBet) && v.lastBet > 0 ? Math.floor(v.lastBet) : 0,
      bansos: v.bansos === true,
      tobat: Number.isFinite(v.tobat) && v.tobat > 0 ? Math.floor(v.tobat) : 0,
      sudahmati: v.sudahmati === true,
      sudahvasektomi: v.sudahvasektomi === true,
      daily: Number.isFinite(v.daily) && v.daily > 0 ? Math.floor(v.daily) : 0,
      jualorgan: Number.isFinite(v.jualorgan) && v.jualorgan > 0 ? Math.min(core.ORGAN_MAX, Math.floor(v.jualorgan)) : 0,
      revive: Number.isFinite(v.revive) && v.revive > 0 ? Math.min(core.REVIVE_MAX, Math.floor(v.revive)) : 0,
      pinjol: pinjolClean(v.pinjol),
    }
  }
  return judolData
}
const judolSave = () => judolStore.save(judolData)
const judolGet = (key) => judolLoad()[key] || null
function judolEnsure(key) {
  const d = judolLoad()
  if (!d[key]) d[key] = { spin: 0, streak: 0, kalah: 0, lastBet: 0, bansos: false, tobat: 0, sudahmati: false, sudahvasektomi: false, daily: 0, jualorgan: 0, revive: 0, pinjol: pinjolClean(null) }
  return d[key]
}
// ----- Identitas pengirim & target -----
// Satu orang bisa muncul sebagai nomor (PN) atau LID. Di grup, data peserta dipakai untuk mendapat kedua variasinya (seperti .afk).
// phones = hanya yang pasti nomor telepon (berakhiran @s.whatsapp.net), dipakai untuk memverifikasi nomor di .daftar.
async function playerWho(c) {
  const { sock, msg, jid, isGroup } = c
  const ids = new Set(); const phones = new Set()
  const addJ = (j) => {
    if (!j) return
    const s = String(j)
    if (s.endsWith('@g.us') || s.endsWith('@broadcast')) return
    const n = core.num(s)
    if (!n) return
    ids.add(n)
    if (s.endsWith('@s.whatsapp.net')) phones.add(n)
  }
  if (msg.key.fromMe) { addJ(sock.user?.id); addJ(sock.user?.lid) } // pesan dari akun bot sendiri: pengirimnya akun bot, bukan lawan chat
  if (!msg.key.fromMe || isGroup) for (const j of [msg.key.participant, msg.key.participantAlt, msg.key.remoteJid, msg.key.remoteJidAlt]) addJ(j)
  if (isGroup) {
    try {
      const p = core.findParticipant(await core.getMeta(sock, jid), [...core.senderIds(msg), ...(msg.key.fromMe ? core.botIds(sock) : [])])
      if (p) for (const j of [p.id, p.phoneNumber, p.lid, p.jid]) addJ(j)
    } catch (e) { core.log(`⚠️ pemain: data grup tidak diambil (${String(e.message).split('\n')[0]})`) }
  }
  return { ids: [...ids], phones: [...phones] }
}
// Pengirim yang sudah terdaftar: ID baru ikut dicatat, nama WhatsApp diperbarui.
async function playerSelf(c) {
  const who = await playerWho(c)
  const key = userFind(who.ids)
  if (!key) return { who, key: null, rec: null }
  const rec = userData[key]
  let changed = false
  for (const id of who.ids) if (!userIndex.has(id)) { rec.ids.push(id); userIndex.set(id, key); changed = true }
  const name = String(c.msg.pushName || '').trim().slice(0, 40)
  if (name && !c.msg.key.fromMe && !rec.namaCustom && name !== rec.nama) { rec.nama = name; changed = true }
  if (changed) userSave()
  return { who, key, rec }
}
// Target dari kata pertama (nomor), lalu tag, lalu pesan yang di-reply. Hasil: { none } | { error } | { key|null, jid, mention }
async function findPlayerTarget(c, firstTok) {
  const { sock, jid, isGroup, m } = c
  const ctx = m.extendedTextMessage?.contextInfo
  const botNums = core.botIds(sock).filter(Boolean).map((j) => core.num(j))
  let cand = null
  if (firstTok) {
    const n = core.normNum(firstTok)
    if (!n) return { error: '❌ Nomor tidak valid.' }
    cand = { ids: [n], jid: `${n}@s.whatsapp.net`, mention: null }
  } else if (ctx?.mentionedJid?.length) {
    const t = ctx.mentionedJid[0]
    cand = { ids: [core.num(t)], jid: t, mention: t }
  } else if (ctx?.participant && !botNums.includes(core.num(ctx.participant))) {
    cand = { ids: [core.num(ctx.participant), core.num(ctx.participantAlt || '')].filter(Boolean), jid: ctx.participant, mention: ctx.participant }
  }
  if (!cand) return { none: true }
  let key = userFind(cand.ids)
  if (!key && isGroup) {
    try {
      const p = core.findParticipant(await core.getMeta(sock, jid), [cand.jid])
      if (p) key = userFind(core.participantNums(p))
    } catch {}
  }
  return { key, jid: cand.jid, mention: cand.mention }
}
// "10000", "10.000", "10k", "10rb", "1jt", "Rp10.000" -> angka bulat; 0 kalau tidak valid
function parseAmount(s) {
  const t = String(s || '').toLowerCase().replace(/^rp\.?/, '')
  const mm = t.match(/^(\d{1,3}(?:[.,]\d{3})+|\d+)(k|rb|jt)?$/)
  if (!mm) return 0
  const v = Number(mm[1].replace(/[.,]/g, '')) * (mm[2] === 'jt' ? 1e6 : mm[2] ? 1e3 : 1)
  return Number.isSafeInteger(v) && v > 0 && v <= core.WALLET_MAX ? v : 0
}
// "<nomor> <jumlah>" atau "<jumlah>" (dengan tag/reply). Jumlah selalu kata terakhir.
// allowAll = true: kata terakhir "all" diterima, hasilnya { all: true, amount: 0 } dan pemanggil mengisi jumlahnya sendiri (mis. seluruh saldo).
function parseTargetAmount(arg, ctx, allowAll = false) {
  const toks = String(arg || '').split(/\s+/).filter(Boolean)
  if (!toks.length) return null
  const isAll = allowAll && toks[toks.length - 1].toLowerCase() === 'all'
  const amount = isAll ? 0 : parseAmount(toks[toks.length - 1])
  if (!amount && !isAll) return null
  const extra = isAll ? { all: true } : {}
  if (toks.length >= 2 && !toks[0].startsWith('@')) return { firstTok: toks[0], amount, ...extra }
  if (ctx?.mentionedJid?.length || ctx?.participant) return { firstTok: '', amount, ...extra }
  return null
}
const playerMention = (rec, mention) => (mention ? `@${core.num(mention)}` : `*${rec.nama || 'Pengguna'}*`)
// ----- Pesan pilihan (balas dengan angka) -----
const gamePending = new Map() // `${chat}|${pengirim}|${idPesanBot}` -> { type, data, key, timer }
const gameAsking = new Set() // `${chat}|${pengirim}` yang pesan pilihannya sedang dikirim
const gameHasPending = (base) => gameAsking.has(base) || [...gamePending.keys()].some((k) => k.startsWith(base + '|'))
const gameEdit = (sock, jid, key, text) => sock.sendMessage(jid, { text, edit: key }).catch((e) => core.log(`⚠️ Edit pesan pilihan gagal: ${e.message}`))
async function gameAsk(c, type, data, text) {
  const { sock, jid, from, reply } = c
  const base = `${jid}|${from}`
  if (gameHasPending(base)) return reply('❌ Masih ada pilihan yang belum dijawab. Balas pesan pilihan sebelumnya dulu.')
  gameAsking.add(base)
  try {
    const sent = await reply(text)
    const key = `${base}|${sent.key.id}`
    const entry = { type, data, key: sent.key }
    entry.timer = setTimeout(() => {
      if (gamePending.get(key) !== entry) return
      gamePending.delete(key)
      gameEdit(sock, jid, entry.key, 'dibatalkan karena tidak ada balasan')
    }, core.GAME_WAIT_MS)
    gamePending.set(key, entry)
  } finally { gameAsking.delete(base) }
}
// ----- Teks -----
const DAFTAR_USAGE = '📝 *Cara daftar*\n' +
  '• Punya nomor: *.daftar <nomor>*\n  Contoh: .daftar 628123456789 / .daftar 601123456789\n' +
  '• Nickname custom: *.daftar <nama>*\n  Contoh: .daftar Budi Santoso\n' +
  '• Username / nomor tersembunyi: *.daftar* saja (tanpa nomor)'
const GENDER_TEXT = '📝 *PENDAFTARAN*\nPilih gender dengan membalas pesan ini dengan angka:\n1 — Cowok\n2 — Cewek\n3 — Custom (kamu ketik sendiri)\n\n⚠️ Pilih dengan hati-hati! Gender tidak bisa diubah setelah terdaftar.\n(berlaku 1 menit)'
const GENDER_CUSTOM_TEXT = `✍️ Balas pesan ini dengan gender custom kamu (maksimal ${core.GENDER_CUSTOM_MAX} karakter, satu baris).\n\n⚠️ Pilih dengan hati-hati! Gender tidak bisa diubah setelah terdaftar.\n(berlaku 1 menit)`
const BANSOS_TEXT = '🚨 *PERINGATAN SISTEM NEGARA*\nKalau lanjut main judi, kamu *akan masuk database* dan *tidak akan bisa menerima bansos*.\n\nYakin tetap lanjut?\n\nBalas pesan ini dengan angka:\n1 — Lanjut, bansos urusan nanti\n2 — Batal, aku masih sayang bansos\n(berlaku 1 menit)'
const ORGAN_TEXT_1 = '🏥 *PASAR GELAP*\nSeorang pria bermasker menawarimu transaksi organ dengan bayaran fantastis.\n\n⚠️ Kemungkinan *sangat besar* kamu tidak akan bisa bermain judol lagi untuk selamanya.\n\nBalas pesan ini dengan angka:\n1 — Lanjut\n2 — Batal\n(berlaku 1 menit)'
const ORGAN_TEXT_2 = '🔒 *VERIFIKASI AKHIR*\nIni langkah terakhir. Setelah operasi dimulai, tidak ada jalan kembali.\n\nBenar-benar yakin?\n\nBalas pesan ini dengan angka:\n1 — Ya, jual organku\n2 — Batal\n(berlaku 1 menit)'
const VASEKTOMI_TEXT = `🏛️ *PROGRAM KB GUBERNUR*\nApa kamu yakin menyerahkan masa depanmu demi uang ${core.rp(core.VASEKTOMI_BONUS)}?\n\nBalas pesan ini dengan angka:\n1 — Yakin\n2 — Batal\n(berlaku 1 menit)`
const VASEKTOMI_SUDAH_TEXT = '🏛️ Pak Gubernur mengenalimu dari baliho. Bantuan KB hanya berlaku sekali seumur hidup. Silakan pulang.'
const DEAD_TEXT = {
  slot: '💀 Kamu sudah meninggal dunia. Arwah dilarang bermain slot.',
  vasektomi: '💀 Kamu sudah meninggal dunia. Gubernur tidak melayani program KB untuk arwah.',
  jualorgan: '💀 Kamu sudah meninggal dunia. Tidak ada organ yang bisa dijual lagi.',
  pinjol: '💀 Kamu sudah meninggal dunia. Arwah dilarang berutang, penagih pun tidak sampai ke alam baka.',
  daily: '💀 Kamu sudah meninggal dunia. Arwah tidak menerima hadiah harian.',
  redeem: '💀 Kamu sudah meninggal dunia. Arwah tidak bisa menukar kode redeem.',
  inves: '💀 Kamu sudah meninggal dunia. Arwah tidak bisa membuka investasi baru (posisi lama masih bisa dicek dan ditarik).',
  fx: '💀 Kamu sudah meninggal dunia. Arwah tidak bisa membuka posisi forex baru (posisi lama masih bisa dicek dan ditarik).',
  taruhan: '💀 Kamu sudah meninggal dunia. Arwah dilarang bertaruh.',
}
const REVIVE_WARNING = '⚠️ Jangan mengulangi apa yang telah kamu lakukan sebelumnya.'
const REVIVE_OK_TEXT = '✨ *KEAJAIBAN*\nKamu terbangun dari alam baka dan hidup kembali.\n\n' + REVIVE_WARNING
const REVIVE_GAGAL_TEXT = '🕯️ Tidak ada yang terjadi. Arwahmu tetap berada di alam baka. Kamu telah diberi kesempatan dan menyia-nyiakan itu.\n\n' + REVIVE_WARNING

return { makeJsonStore, userStore, judolStore, userIndex, userReindex, userLoad, userDeleteHooks, userSaveHooks, userSave, userFind, pinjolClean, judolLoad, judolSave, judolGet, judolEnsure, playerWho, playerSelf, findPlayerTarget, parseAmount, parseTargetAmount, playerMention, gamePending, gameAsking, gameHasPending, gameEdit, gameAsk, DAFTAR_USAGE, GENDER_TEXT, GENDER_CUSTOM_TEXT, BANSOS_TEXT, ORGAN_TEXT_1, ORGAN_TEXT_2, VASEKTOMI_TEXT, VASEKTOMI_SUDAH_TEXT, DEAD_TEXT, REVIVE_WARNING, REVIVE_OK_TEXT, REVIVE_GAGAL_TEXT }
}

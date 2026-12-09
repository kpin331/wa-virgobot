// modul/_inti/keamanan.js — blacklist dan penjaga antilink/antitelepon.
// Di-require langsung oleh virgobot8.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const { loadConf, num } = core
// ===== Blacklist =====
// Disimpan di config.json (field "blacklist"), di-cache di memori supaya
// tidak membaca file setiap ada pesan masuk.
let blSet = new Set()
const setBlacklist = (arr) => {
  blSet = new Set((arr || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))
}
setBlacklist(loadConf().blacklist)

const isBlacklisted = (jids) =>
  jids.some((j) => j && !j.endsWith('@g.us') && blSet.has(num(j)))

// Rapikan input nomor: buang simbol, 08xxx jadi 628xxx, panjang 8-20 digit.
function normNum(x) {
  let d = String(x).replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  return d.length >= 8 && d.length <= 20 ? d : ''
}

// Ambil target dari teks perintah, lalu dari tag (@), lalu dari pesan yang di-reply.
function collectTargets(arg, ctx) {
  const out = []
  const add = (x) => { const n = normNum(x); if (n && !out.includes(n)) out.push(n) }
  for (const tok of arg.split(/[\s,;]+/)) if (tok) add(tok)
  if (!out.length) for (const j of ctx?.mentionedJid || []) add(num(j))
  if (!out.length && ctx?.participant) add(num(ctx.participant))
  return out
}

// Salinan stiker masuk yang punya audio, disimpan per ID pesan.
// Dipakai saat stiker itu di-reply, karena quote WhatsApp bisa tidak membawa audio.
const incomingStickers = new Map()
function rememberIncomingSticker(msg) {
  const im = msg.message?.ephemeralMessage?.message || msg.message
  if (!im?.stickerMessage?.audioMessage) return
  incomingStickers.set(msg.key.id, { key: msg.key, message: { stickerMessage: im.stickerMessage } })
  if (incomingStickers.size > 400) incomingStickers.delete(incomingStickers.keys().next().value)
}

// ===== Helper .antilink =====
const LINK_RE = /(?:https?:\/\/|www\.)\S+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:(?:com|net|org|xyz|gg|info|biz|online|site|shop|link|co\.id|my\.id)(?![\w-]|\.\w)|(?:id|co|me|ly|be|io|app|cc|to)\/\S*)/i
const hasLink = (t) => LINK_RE.test(String(t || ''))

// .antilink: pesan berisi link dari member biasa dihapus tanpa balasan (owner, admin, dan bot dikecualikan).
// Mengembalikan true kalau pesan dihapus, supaya handle() berhenti memprosesnya.
async function antilinkGuard(sock, msg, { jid, from, text, isOwner, conf }) {
  if (isOwner || msg.key.fromMe || !(conf.antiLink || []).includes(jid) || !hasLink(text)) return false
  try {
    if (!core.isAdminP(core.findParticipant(await core.getMeta(sock, jid), core.senderIds(msg)))) {
      await sock.sendMessage(jid, { delete: msg.key })
      core.log(`🔗 .antilink: pesan dari ${from} dihapus`)
      return true
    }
  } catch (e) { core.log(`⚠️ .antilink: ${e.message.split('\n')[0]}`) }
  return false
}

// .antitlp: tolak telepon dan video call masuk
async function antiTeleponOnCall(sock, calls) {
  if (core.loadConf().antiTelepon !== true) return
  for (const call of calls) {
    if (call.status !== 'offer') continue
    try {
      await sock.rejectCall(call.id, call.from)
      core.log(`📵 ${call.isVideo ? 'Video call' : 'Telepon'} dari ${num(call.from)} ditolak`)
    } catch (e) { core.log(`⚠️ .antitlp: ${e.message}`) }
  }
}

return { antilinkGuard, antiTeleponOnCall, setBlacklist, isBlacklisted, normNum, collectTargets, incomingStickers, rememberIncomingSticker, hasLink }
}

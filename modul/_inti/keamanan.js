// modul/_inti/keamanan.js — blacklist dan penjaga antilink/antitelepon.
// Di-require langsung oleh virgobot.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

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
// Deteksi tautan ketat: skema apa pun (http/https/ftp/wa/...), "www.", dan domain polos
// termasuk TLD pendek seperti j.co, bit.ly, serta subdomain seperti teio.my.id.
// Nama file yang berdiri sendiri (data.json, sticker.webp) dikecualikan agar tidak salah hapus.
const SCHEME_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/i
const WWW_RE = /\bwww\.[^\s<>"'`]+/i
// Titik/strip/garis bawah di depan domain (.situs.com) tidak meloloskan link; yang menempel setelah huruf, angka, atau @ (email) tetap dilewati.
const DOMAIN_RE = /(?<![a-z0-9@][._-]{0,8})(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?![a-z0-9_-])(?::\d{1,5})?(?:\/[^\s<>"'`]*)?/gi

// Ekstensi file yang sering muncul di chat; jangan dianggap domain bila berdiri sendiri.
const FILE_EXT = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'json5', 'txt', 'md', 'markdown',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'xml', 'yml', 'yaml', 'toml',
  'ini', 'cfg', 'conf', 'log', 'csv', 'tsv', 'pdf', 'doc', 'docx', 'xls', 'xlsx',
  'ppt', 'pptx', 'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz',
  'exe', 'msi', 'apk', 'ipa', 'dmg', 'iso', 'bat', 'cmd', 'ps1', 'sh',
  'py', 'rb', 'php', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'rs', 'swift', 'kt', 'sql',
  'db', 'sqlite', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico',
  'tif', 'tiff', 'heic', 'avif', 'mp3', 'mp4', 'm4a', 'wav', 'ogg', 'opus',
  'flac', 'aac', 'webm', 'mkv', 'avi', 'mov', 'wmv', 'flv', '3gp',
  'ttf', 'otf', 'woff', 'woff2', 'eot', 'wasm', 'map', 'lock', 'env',
  'gitignore', 'npmrc', 'editorconfig', 'tmp', 'bak', 'old',
])

// Rapikan teks sebelum dicek: buang karakter tak terlihat dan kenali penyamaran link sederhana.
const normalizeLinkText = (t) => String(t || '')
  .replace(/[\u200B-\u200D\uFEFF]/g, '')
  .replace(/\s*[\[(]\s*(?:dot|titik)\s*[\])]\s*/gi, '.')
  .replace(/\s*[\[(]\s*\.\s*[\])]\s*/g, '.')

const cleanUrlToken = (s) => String(s).replace(/^[('"`<\[]+/, '').replace(/[.,!?;:'")\]}>]+$/, '')

function hasLink(t) {
  const text = normalizeLinkText(t)
  if (SCHEME_RE.test(text) || WWW_RE.test(text)) return true
  DOMAIN_RE.lastIndex = 0
  let m
  while ((m = DOMAIN_RE.exec(text))) {
    const token = cleanUrlToken(m[0])
    if (!token) continue
    // Ada path/query/fragmen = tautan, apa pun TLD-nya.
    if (/[/?#]/.test(token)) return true
    const host = token.split(':', 1)[0].toLowerCase()
    const labels = host.split('.')
    const tld = labels[labels.length - 1]
    // Subdomain (teio.my.id, chat.whatsapp.com) dianggap tautan,
    // kecuali semuanya ekstensi file (file.tar.gz).
    if (labels.length > 2) {
      if (!labels.slice(1).every((x) => FILE_EXT.has(x))) return true
      continue
    }
    // Satu label + ekstensi file umum (data.json, sticker.webp) bukan tautan.
    if (FILE_EXT.has(tld)) continue
    return true
  }
  return false
}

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

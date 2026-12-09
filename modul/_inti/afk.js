// modul/_inti/afk.js — nama tampilan (pushName) dan mesin AFK.
// Di-require langsung oleh virgobot8.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const { fs, log, num, tsOf } = core
// Nama panggilan (pushName) yang pernah terlihat sejak bot menyala; dipakai .listadmin dan .afk
const pushNames = new Map()
const PUSHNAME_MAX = 5000
const senderNums = (msg) => [...new Set([msg.key.participant, msg.key.participantAlt, msg.key.remoteJid, msg.key.remoteJidAlt]
  .filter((j) => j && !j.endsWith('@g.us') && !j.endsWith('@broadcast')).map((j) => num(j)).filter(Boolean))]
function rememberPushName(msg) {
  const name = String(msg.pushName || '').trim().slice(0, 40)
  if (!name || msg.key.fromMe) return
  for (const n of senderNums(msg)) { pushNames.delete(n); pushNames.set(n, name) }
  while (pushNames.size > PUSHNAME_MAX) pushNames.delete(pushNames.keys().next().value)
}

function fmtAfkDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const mnt = Math.floor((s % 3600) / 60)
  const parts = []
  if (d) parts.push(`${d} hari`)
  if (h) parts.push(`${h} jam`)
  if (mnt && parts.length < 2) parts.push(`${mnt} menit`)
  return parts.length ? parts.slice(0, 2).join(' ') : 'kurang dari 1 menit'
}

// ----- AFK -----
// Disimpan di afk.json (bukan config.json): { "<nomorUtama>": { since, reason, name, ids: [semua variasi nomor/LID] } }
// "since" = waktu pesan .afk dikirim (bukan waktu bot memprosesnya), jadi lama AFK tetap benar walau bot sempat mati.
const AFK_FILE = './afk.json'
const AFK_NOTICE_COOLDOWN_MS = 3 * 60 * 1000 // balasan "sedang AFK" per grup per orang AFK
const AFK_REASON_MAX = 100
const AFK_MAX_NOTICE = 5 // maksimal orang AFK yang dibalas dalam satu pesan
const AFK_IGNORED_KEYS = new Set(['senderKeyDistributionMessage', 'messageContextInfo', 'protocolMessage', 'reactionMessage', 'encReactionMessage', 'pollUpdateMessage', 'keepInChatMessage'])
let afkData = null
const afkIndex = new Map() // nomor/LID apa pun -> nomorUtama
function afkReindex() {
  afkIndex.clear()
  for (const [k, v] of Object.entries(afkData)) for (const id of v.ids) afkIndex.set(id, k)
}
function afkLoad() {
  if (afkData) return afkData
  afkData = {}
  try {
    if (fs.existsSync(AFK_FILE)) {
      const raw = JSON.parse(fs.readFileSync(AFK_FILE, 'utf8'))
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [k, v] of Object.entries(raw)) {
          if (!v || !Number.isFinite(v.since)) continue
          afkData[k] = { since: v.since, reason: String(v.reason || ''), name: String(v.name || ''), ids: [...new Set([k, ...(Array.isArray(v.ids) ? v.ids : [])].map(String))] }
        }
      }
      log(`💤 afk.json dimuat: ${Object.keys(afkData).length} orang AFK`)
    }
  } catch (e) {
    log(`⚠️ afk.json rusak, dibuat ulang: ${String(e.message).split('\n')[0]}`)
    try { fs.renameSync(AFK_FILE, `${AFK_FILE}.rusak-${Date.now()}`) } catch {}
    afkData = {}
  }
  afkReindex()
  return afkData
}
function afkSave() {
  try {
    const tmpF = `${AFK_FILE}.tmp`
    fs.writeFileSync(tmpF, JSON.stringify(afkData, null, 2))
    fs.renameSync(tmpF, AFK_FILE)
  } catch (e) { log(`❌ Gagal menyimpan afk.json: ${String(e.message).split('\n')[0]}`) }
}
const afkFind = (nums) => { afkLoad(); for (const n of nums) { const k = afkIndex.get(n); if (k) return k } return null }

// Dipanggil untuk setiap pesan masuk (kecuali pesan bot sendiri dan perintah .afk):
// 1) pengirim yang sedang AFK otomatis dicabut; 2) orang AFK yang di-tag dibalas (dibatasi cooldown).
// canSpeak() = bot boleh membalas di chat ini (chat pribadi atau grup yang sudah .aktif); kalau tidak, pencabutan tetap jalan tanpa balasan.
async function afkOnMessage({ msg, m, jid, canSpeak, reply }) {
  if (msg.key.fromMe) return
  afkLoad()
  if (!Object.keys(afkData).length) return
  if (!Object.keys(m).some((k) => !AFK_IGNORED_KEYS.has(k))) return // reaksi, hapus pesan, dll. bukan aktivitas

  const sentMs = tsOf(msg) * 1000 || Date.now()
  const myKey = afkFind(senderNums(msg))
  if (myKey) {
    const rec = afkData[myKey]
    if (sentMs > rec.since) { // pesan yang lebih lama dari .afk (terlambat sampai) diabaikan
      delete afkData[myKey]
      afkReindex()
      afkSave()
      const lama = fmtAfkDur(sentMs - rec.since)
      log(`💤 AFK dicabut: ${myKey} setelah ${lama}`)
      if (canSpeak()) reply(`👋 Selamat datang kembali${rec.name ? `, *${rec.name}*` : ''}! Kamu AFK selama ${lama}.` + (rec.reason ? `\n📝 Alasan tadi: ${rec.reason}` : '')).catch(() => {})
    }
  }

  const mentioned = new Set()
  for (const v of Object.values(m)) {
    const list = v && v.contextInfo && v.contextInfo.mentionedJid
    if (Array.isArray(list)) list.forEach((j) => mentioned.add(num(j)))
  }
  if (!mentioned.size) return
  const notices = []
  const done = new Set()
  for (const n of mentioned) {
    const k = afkIndex.get(n)
    if (!k || done.has(k)) continue
    done.add(k)
    if (!core.canNotify(`afk:${jid}:${k}`, AFK_NOTICE_COOLDOWN_MS)) continue
    const rec = afkData[k]
    notices.push(`💤 *${rec.name || 'Pengguna ini'}* sedang AFK sejak ${fmtAfkDur(Date.now() - rec.since)} lalu` + (rec.reason ? `\n📝 Alasan: ${rec.reason}` : ''))
    if (notices.length >= AFK_MAX_NOTICE) break
  }
  if (notices.length && canSpeak()) {
    log(`💤 Balasan AFK: ${notices.length} orang di ${jid}`)
    reply(notices.join('\n\n')).catch(() => {})
  }
}

return { pushNames, senderNums, rememberPushName, fmtAfkDur, AFK_REASON_MAX, afkReindex, afkLoad, afkSave, afkFind, afkOnMessage, get afkData() { return afkData } }
}

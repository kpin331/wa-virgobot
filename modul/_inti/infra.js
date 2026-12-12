// modul/_inti/infra.js — infrastruktur: cache & retry, file sementara, antrean, cache hasil unduhan/stiker.
// Di-require langsung oleh virgobot.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const { BOT_DISK_LIMIT_BYTES, CACHE_DIR, CACHE_DIR_NAME, CACHE_EVICT_MARGIN, CACHE_MAX_BYTES, CACHE_MAX_ITEM_BYTES, CACHE_TTL_MS, JOB_GAP_MS, MAX_PARALLEL, OWNER_IDS, PHONE, SIGNAL_REFRESH, SIGNAL_REFRESH_TTL_MS, TASK_TIMEOUT_MS, TEST_OWNER_DIR_NAME, TMP_MAX_AGE_MS, crypto, fs, jobDeadline, log, num, secs } = core
function withTimeout(promise, ms, label) {
  let t
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(`${label} melebihi batas waktu`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t))
}

const lastNotice = new Map()
function canNotify(key, ms = 15000) {
  const now = Date.now()
  if (now - (lastNotice.get(key) || 0) < ms) return false
  lastNotice.set(key, now)
  return true
}

const shuffle = (arr) => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ===== Cache & retry =====

const sentCache = new Map()
function cacheSent(id, message) {
  if (!id || !message) return
  sentCache.set(id, message)
  if (sentCache.size > 400) sentCache.delete(sentCache.keys().next().value)
}

const retryStore = new Map()
const msgRetryCounterCache = {
  get: (k) => retryStore.get(k),
  set: (k, v) => {
    retryStore.set(k, v)
    if (retryStore.size > 1000) retryStore.delete(retryStore.keys().next().value)
  },
  del: (k) => retryStore.delete(k),
  flushAll: () => retryStore.clear(),
}

// Atribusi: logika penyegaran sesi ini (cache per-JID dengan TTL, groupMetadata 2,5 dtk, maks 32 peserta,
// assertSessions 4 dtk, jeda ulang 15 dtk) diadaptasi dari refreshSignalSessionBeforeSend di WAudioSticker
// (t6mas, MIT): https://github.com/t6mas/WAudioSticker (node_engine/main.js). Lihat THIRD_PARTY_NOTICES.md.
// Perbedaan: assertSessions(jids, false) agar sesi sehat tidak ditimpa (mencegah "Bad MAC"), TTL 5 menit.
const sessionRefresh = new Map()
async function refreshSessions(sock, jid) {
  if (!SIGNAL_REFRESH || typeof sock.assertSessions !== 'function' || !jid) return
  const now = Date.now()
  const st = sessionRefresh.get(jid)
  if (st && now - (st.ok || 0) < SIGNAL_REFRESH_TTL_MS) return
  if (st && now < (st.retryAfter || 0)) return
  const t0 = Date.now()
  try {
    let jids = [jid]
    if (jid.endsWith('@g.us')) {
      const meta = await withTimeout(sock.groupMetadata(jid), 2500, 'Ambil data grup')
      jids = (meta.participants || []).map((p) => p && p.id).filter(Boolean).slice(0, 32)
    }
    if (!jids.length) return
    // false = hanya buat sesi yang BELUM ada. Sesi yang sudah sehat tidak ditimpa (menimpa sesi memicu "Bad MAC")
    await withTimeout(sock.assertSessions(jids, false), 4000, 'Penyegaran sesi')
    sessionRefresh.set(jid, { ok: Date.now() })
    log(`🔐 Sesi disegarkan (${jids.length} kontak, ${secs(t0)} detik)`)
  } catch (e) {
    sessionRefresh.set(jid, { retryAfter: Date.now() + 15000 })
    log(`⚠️ Penyegaran sesi dilewati: ${e.message}`)
  }
}

// ===== File sementara =====
function cleanTmp(prefix) {
  try { for (const f of fs.readdirSync('tmp')) if (f.startsWith(prefix)) fs.rmSync(`tmp/${f}`, { recursive: true, force: true }) } catch {}
}
function clearTmp() {
  try { for (const f of fs.readdirSync('tmp')) fs.rmSync(`tmp/${f}`, { recursive: true, force: true }) } catch {}
}
function cleanTmpAged(maxAge) {
  try {
    const now = Date.now()
    for (const f of fs.readdirSync('tmp')) {
      if (f === TEST_OWNER_DIR_NAME || f === CACHE_DIR_NAME) continue
      const p = `tmp/${f}`
      if (now - fs.statSync(p).mtimeMs > maxAge) fs.rmSync(p, { recursive: true, force: true })
    }
  } catch {}
}
function cleanOldTmp() {
  cleanTmpAged(TMP_MAX_AGE_MS)
}
function dirBytes(root, skipName) {
  let total = 0
  const stack = [root]
  while (stack.length) {
    const cur = stack.pop()
    let entries
    try { entries = fs.readdirSync(cur, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      if (e.name === skipName) continue
      const p = `${cur}/${e.name}`
      if (e.isDirectory()) stack.push(p)
      else { try { total += fs.statSync(p).size } catch {} }
    }
  }
  return total
}
function tmpBytes() {
  return dirBytes('tmp', TEST_OWNER_DIR_NAME)
}
function ensureDiskRoom() {
  if (tmpBytes() <= BOT_DISK_LIMIT_BYTES) return true
  cleanOldTmp()
  return tmpBytes() <= BOT_DISK_LIMIT_BYTES
}

// Owner sementara: memori + folder tmp/testowners. clearTmp() saat nyala/mati menghapus foldernya.
const testOwnerSet = new Set()
// ID lain (LID / nomor telepon) milik owner dan owner sementara yang dipelajari dari pesan masuk,
// karena satu orang bisa muncul sebagai LID atau nomor telepon (dan tag/reply memberi LID)
const ownerAliasSet = new Set()
const testAliasSet = new Set()
function learnAliases(ids, isRealOwner) {
  const set = isRealOwner ? ownerAliasSet : testAliasSet
  for (const j of ids) {
    if (!j || String(j).endsWith('@g.us')) continue
    const n = num(j)
    if (n) set.add(n)
  }
}
// Alasan nomor tidak boleh di-blacklist, atau null kalau boleh. n sudah berupa angka saja (tanpa :device).
function protectedReason(sock, n) {
  if (OWNER_IDS.includes(n) || ownerAliasSet.has(n)) return 'nomor owner'
  if (testOwnerSet.has(n) || testAliasSet.has(n)) return 'owner sementara'
  if (n === PHONE || [sock.user?.id, sock.user?.lid].some((j) => j && num(j) === n)) return 'nomor bot sendiri'
  return null
}
function testOwnerDir() { return `tmp/${TEST_OWNER_DIR_NAME}` }
function isTestOwnerJids(jids) {
  return (jids || []).some((j) => j && !String(j).endsWith('@g.us') && testOwnerSet.has(num(j)))
}
function addTestOwners(nums) {
  fs.mkdirSync(testOwnerDir(), { recursive: true })
  for (const n of nums) {
    testOwnerSet.add(n)
    try { fs.writeFileSync(`${testOwnerDir()}/${n}`, String(Date.now())) } catch (e) { log(`⚠️ Simpan owner sementara gagal: ${e.message}`) }
  }
}
function collectTestOwnerIds(arg, ctx) {
  const out = []
  const add = (x) => { const n = core.normNum(x); if (n && !out.includes(n)) out.push(n) }
  for (const tok of String(arg || '').split(/[\s,;]+/)) if (tok) add(tok)
  for (const j of ctx?.mentionedJid || []) add(num(j))
  if (ctx?.participant) add(num(ctx.participant))
  if (ctx?.participantAlt) add(num(ctx.participantAlt))
  return out
}

// ===== Antrean =====
const queue = []
const activeUsers = new Set()
let running = 0
let startTimer = null
// Maksimal MAX_PARALLEL tugas berjalan bersamaan; jarak antar mulai tugas yang menunggu = JOB_GAP_MS
const freeAt = [] // waktu paling awal tiap slot yang baru selesai boleh dipakai lagi
function runQueue() {
  if (startTimer) return
  while (queue.length && running < MAX_PARALLEL) {
    const now = Date.now()
    while (freeAt.length && freeAt[0] <= now) freeAt.shift()
    if (running + freeAt.length >= MAX_PARALLEL) {
      startTimer = setTimeout(() => { startTimer = null; runQueue() }, freeAt[0] - now)
      return
    }
    runJob(queue.shift())
  }
}
async function runJob({ user, task }) {
  running++
  try {
    await jobDeadline.run(Date.now() + TASK_TIMEOUT_MS, () => withTimeout(task(), TASK_TIMEOUT_MS, 'Proses'))
  } catch (e) { log('❌ Error pada antrean:', e.message) }
  running--
  activeUsers.delete(user)
  freeAt.push(Date.now() + JOB_GAP_MS)
  runQueue()
}

// ===== Cache hasil unduhan & stiker =====
// Dibagi untuk semua chat. Satu item hidup maksimal 1 jam (CACHE_TTL_MS), maksimal 500 MB per item,
// total cache maksimal setengah kuota penyimpanan bot.
// Dua jalur penghapusan:
//  1. Item kedaluwarsa (umur >= 1 jam): dihapus penyapu HANYA saat bot idle (tidak ada tugas berjalan,
//     antrean kosong, tidak ada pengguna aktif). Item kedaluwarsa tidak pernah dipakai walau belum dihapus.
//  2. Cache penuh: item baru TETAP disimpan, tapi sebelumnya item terlama dihapus lebih dulu (urut dari yang
//     paling lama) sampai ruang cukup untuk item baru + margin. Jalur ini dikecualikan dari aturan idle:
//     tetap berjalan walau semua slot proses terpakai (5/5). Aman karena pembacaan cache selalu berupa
//     salinan sinkron, tidak ada pembacaan yang tertunda saat penghapusan.
const cacheIndex = new Map() // kunci -> { file, bytes, at }
let cacheGarbage = [] // file pengganti yang menunggu dihapus saat bot idle
let cacheBytesUsed = 0 // total byte di disk (item aktif + sampah)
const cacheStats = { hit: 0, miss: 0, store: 0, skip: 0, swept: 0, evicted: 0 }
let cacheSeq = 0

const botIdle = () => running === 0 && queue.length === 0 && activeUsers.size === 0
const cacheKey = (...parts) => crypto.createHash('sha256').update(parts.map(String).join('\u0000')).digest('hex')
const cacheFresh = (e) => !!e && Date.now() - e.at < CACHE_TTL_MS

function cacheLookup(key, dest, what) {
  const e = cacheIndex.get(key)
  if (!cacheFresh(e) || !fs.existsSync(e.file)) { cacheStats.miss++; return false }
  try {
    fs.copyFileSync(e.file, dest)
  } catch (err) { log(`⚠️ Cache gagal dibaca: ${err.message}`); cacheStats.miss++; return false }
  cacheStats.hit++
  log(`♻️ Cache dipakai (${what}), tidak perlu proses ulang. Umur ${Math.round((Date.now() - e.at) / 60000)} menit`)
  return true
}

// Cache penuh: hapus dari yang paling lama sampai ruang kosong >= ukuran item baru + margin (10%).
// Sampah (file pengganti) dihapus lebih dulu karena paling lama dan sudah tidak terpakai. Berjalan walau bot sibuk.
function cacheEvictFor(newBytes) {
  const target = Math.min(CACHE_MAX_BYTES, Math.ceil(newBytes * (1 + CACHE_EVICT_MARGIN)))
  const free = () => CACHE_MAX_BYTES - cacheBytesUsed
  if (free() >= target) return
  const busy = !botIdle()
  let n = 0; let freed = 0
  while (cacheGarbage.length && free() < target) {
    const g = cacheGarbage.shift()
    try { fs.rmSync(g.file, { force: true }) } catch {}
    cacheBytesUsed -= g.bytes; freed += g.bytes; n++
  }
  if (free() < target) {
    const oldestFirst = [...cacheIndex].sort((a, b) => a[1].at - b[1].at)
    for (const [k, e] of oldestFirst) {
      if (free() >= target) break
      try { fs.rmSync(e.file, { force: true }) } catch {}
      cacheBytesUsed -= e.bytes; freed += e.bytes; cacheIndex.delete(k); n++
    }
  }
  if (cacheBytesUsed < 0) cacheBytesUsed = 0
  cacheStats.evicted += n
  log(`🧹 Cache penuh: ${n} item terlama dihapus (${(freed / 1048576).toFixed(1)} MB) untuk item baru ${(newBytes / 1048576).toFixed(1)} MB${busy ? ' (bot sibuk, penghapusan tetap berjalan)' : ''}`)
}

function cacheStore(key, src, what) {
  try {
    if (cacheFresh(cacheIndex.get(key))) return true
    const bytes = fs.statSync(src).size
    if (bytes <= 0 || bytes > CACHE_MAX_ITEM_BYTES || bytes > CACHE_MAX_BYTES) { cacheStats.skip++; return false }
    if (cacheBytesUsed + bytes > CACHE_MAX_BYTES) cacheEvictFor(bytes)
    if (cacheBytesUsed + bytes > CACHE_MAX_BYTES) { cacheStats.skip++; log(`🗃️ Cache tidak cukup ruang, ${what} tidak disimpan`); return false }
    const old = cacheIndex.get(key) // diambil setelah penghapusan: item lama kunci ini bisa saja sudah ikut terhapus
    fs.mkdirSync(CACHE_DIR, { recursive: true })
    const file = `${CACHE_DIR}/${Date.now()}_${++cacheSeq}.bin`
    fs.copyFileSync(src, file)
    if (old) cacheGarbage.push({ file: old.file, bytes: old.bytes }) // dihapus nanti saat idle
    cacheIndex.set(key, { file, bytes, at: Date.now() })
    cacheBytesUsed += bytes
    cacheStats.store++
    log(`🗃️ Cache disimpan (${what}): ${(bytes / 1048576).toFixed(2)} MB`)
    return true
  } catch (err) {
    log(`⚠️ Cache gagal disimpan: ${err.message}`)
    return false
  }
}

// Hapus item kedaluwarsa dan sampah, tapi hanya kalau bot sedang idle. Semuanya sinkron, jadi tidak ada tugas
// yang bisa mulai di tengah penghapusan.
function cacheSweep() {
  const now = Date.now()
  const expired = []
  for (const [k, e] of cacheIndex) if (now - e.at >= CACHE_TTL_MS) expired.push(k)
  if (!expired.length && !cacheGarbage.length) return
  if (!botIdle()) {
    if (canNotify('cache-wait', 10 * 60 * 1000)) log(`🗃️ ${expired.length + cacheGarbage.length} item cache kedaluwarsa menunggu bot idle`)
    return
  }
  let n = 0
  for (const k of expired) {
    const e = cacheIndex.get(k)
    try { fs.rmSync(e.file, { force: true }) } catch {}
    cacheBytesUsed -= e.bytes; cacheIndex.delete(k); n++
  }
  for (const g of cacheGarbage) {
    try { fs.rmSync(g.file, { force: true }) } catch {}
    cacheBytesUsed -= g.bytes; n++
  }
  cacheGarbage = []
  if (cacheBytesUsed < 0) cacheBytesUsed = 0
  cacheStats.swept += n
  log(`🧹 Cache: ${n} item kedaluwarsa dihapus (bot idle), sisa ${cacheIndex.size} item`)
}

// Teks untuk .ping
function cacheInfo() {
  const mb = (b) => (b / 1048576).toFixed(1)
  let next
  if (!cacheIndex.size && !cacheGarbage.length) next = 'tidak ada item'
  else {
    const oldest = [...cacheIndex.values()].reduce((a, e) => Math.min(a, e.at), Infinity)
    const left = oldest + CACHE_TTL_MS - Date.now()
    if (cacheGarbage.length || left <= 0) next = botIdle() ? 'sebentar lagi (bot idle)' : 'menunggu bot idle'
    else next = `${Math.max(1, Math.ceil(left / 60000))} menit lagi (hanya saat bot idle)`
  }
  return (
    `🗃️ Cache (dibagi semua chat): ${cacheIndex.size} item, ${mb(cacheBytesUsed)} / ${mb(CACHE_MAX_BYTES)} MB (maks ${CACHE_MAX_ITEM_BYTES / 1048576} MB per item, umur ${CACHE_TTL_MS / 60000} menit)\n` +
    `♻️ Cache dipakai ulang: ${cacheStats.hit}x | tidak ada di cache: ${cacheStats.miss}x | tidak disimpan: ${cacheStats.skip}x | dihapus karena penuh: ${cacheStats.evicted}x\n` +
    `🧹 Penghapusan cache berikutnya: ${next}\n` +
    `💤 Status bot: ${botIdle() ? 'idle' : 'sedang memproses'}\n`
  )
}

// Kunci link: link yang sama dengan parameter pelacak berbeda dianggap satu
const URL_TRACK_PARAM = /^(utm_|fbclid$|igshid$|igsh$|si$|feature$|share_id$|is_from_webapp$|sender_device$|_t$|_r$|ref$|mibextid$|s$|t$)/i
function normUrlKey(url) {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '')
    let id = null
    if (host === 'youtu.be') id = u.pathname.split('/')[1]
    else if (host === 'youtube.com' || host === 'music.youtube.com') {
      id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/) || [])[1]
    }
    if (id) return `yt:${id}`
    // Niconico: link watch, nico.ms, dan sp. dianggap satu video (supaya .nndsearch dan .nnd memakai cache yang sama)
    if (host === 'nicovideo.jp' || host.endsWith('.nicovideo.jp') || host === 'nico.ms') {
      const nm = u.pathname.match(/^\/(?:watch\/)?((?:sm|nm|so)?\d+)\/?$/i)
      if (nm) return `nico:${nm[1].toLowerCase()}`
    }
    const keep = [...u.searchParams].filter(([k]) => !URL_TRACK_PARAM.test(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `${host}${u.pathname.replace(/\/+$/, '')}${keep.length ? '?' + keep.map(([k, v]) => `${k}=${v}`).join('&') : ''}`
  } catch { return String(url).trim() }
}

function fileSha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256')
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')))
  })
}

// Cache hasil akhir pemrosesan (.tovid, .pudin, dll). Kunci = nama fitur + sha256 isi masukan + parameter yang
// memengaruhi hasil. Kalau salah satu bagian kunci kosong (null), hasil tidak di-cache. Mengembalikan true bila dari cache.
const bufSha = (b) => crypto.createHash('sha256').update(b).digest('hex')
async function cachedProduce(label, parts, outF, produce) {
  const usable = parts.every((x) => x !== null && x !== undefined && x !== '')
  const key = usable ? cacheKey('hasil', label, ...parts) : null
  if (key && cacheLookup(key, outF, `hasil ${label}`)) return true
  await produce()
  if (key) cacheStore(key, outF, `hasil ${label}`)
  return false
}

return { withTimeout, canNotify, shuffle, sentCache, cacheSent, msgRetryCounterCache, refreshSessions, cleanTmp, clearTmp, cleanOldTmp, tmpBytes, ensureDiskRoom, testOwnerSet, ownerAliasSet, testAliasSet, learnAliases, protectedReason, isTestOwnerJids, addTestOwners, collectTestOwnerIds, queue, activeUsers, runQueue, cacheKey, cacheLookup, cacheStore, cacheSweep, cacheInfo, normUrlKey, fileSha256, bufSha, cachedProduce, get running() { return running } }
}

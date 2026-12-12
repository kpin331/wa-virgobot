const {
  default: makeWASocket,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  DisconnectReason,
  downloadMediaMessage,
  prepareWAMessageMedia,
  proto,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys')
const { Writer, Reader } = require('protobufjs/minimal')
const pino = require('pino')
const fs = require('fs')
const crypto = require('crypto')
const { execFile, spawn } = require('child_process')
const { promisify } = require('util')
const webpmux = require('node-webpmux')
const path = require('path')
const os = require('os')
const { AsyncLocalStorage } = require('async_hooks')
const readline = require('readline')
const { monitorEventLoopDelay } = require('perf_hooks')
// Opsional: hanya diperlukan untuk login lewat QR (npm install qrcode-terminal)
let qrTerminal = null
try { qrTerminal = require('qrcode-terminal') } catch {}

// Folder kerja selalu folder tempat virgobot.js berada (config.json, menu.jpg, meme.ttf, auth/, auth_backup/, tmp/)
process.chdir(__dirname)

// Semua batas (ukuran unduhan, antrean, cache, durasi stiker, dst.) dibaca dari pengaturan.ini lewat baca-pengaturan.js.
// Nilai salah tidak membuat bot mati: diganti nilai bawaan dan peringatannya dicetak di bawah.
// Kalau pengaturan.ini belum ada, file itu dibuat otomatis dari pengaturan.contoh.ini (default = perilaku lama).
const { muatPengaturan, DEFS: PENGATURAN_DEFS_ANGKA, DEFS_TEKS: PENGATURAN_DEFS_TEKS } = require('./baca-pengaturan')
const PENGATURAN_DEFS = [...PENGATURAN_DEFS_ANGKA, ...PENGATURAN_DEFS_TEKS]
const PENGATURAN = muatPengaturan()
const BATAS = PENGATURAN.v
for (const w of PENGATURAN.warnings) console.log(w)
if (PENGATURAN.dibuat) console.log('📝 pengaturan.ini belum ada, dibuat otomatis dari pengaturan.contoh.ini')
if (PENGATURAN.ada) console.log(`⚙️ pengaturan.ini dimuat: ${PENGATURAN_DEFS.length} nilai${PENGATURAN.berubah.length ? `, diubah dari bawaan: ${PENGATURAN.berubah.join(', ')}` : ' (semua nilai = bawaan)'}`)

const execFileRaw = promisify(execFile)

// Batas waktu perintah luar: tidak boleh melewati sisa waktu tugas antrean
const FFMPEG_TIMEOUT_MS = BATAS.timeout_ffmpeg_menit * 60 * 1000
const jobDeadline = new AsyncLocalStorage()
function cmdTimeout(own) {
  const deadline = jobDeadline.getStore()
  if (!deadline) return own
  const left = deadline - Date.now()
  if (left <= 0) throw Object.assign(new Error('Proses melebihi batas waktu'), { killed: true })
  return own ? Math.min(own, left) : left
}
async function execFileP(file, args, opts = {}) {
  const { onStdout, ...execOpts } = opts // onStdout (opsional): dipanggil tiap ada keluaran stdout, dipakai untuk log persen unduhan
  const isFf = file === 'ffmpeg' || file === 'ffprobe'
  const timeout = cmdTimeout(execOpts.timeout || (isFf ? FFMPEG_TIMEOUT_MS : 0))
  const p = execFileRaw(file, args, { ...execOpts, timeout, ...(isFf ? { killSignal: 'SIGKILL' } : {}) })
  if (onStdout) p.child?.stdout?.on('data', onStdout)
  return p
}

// ===== Pengaturan =====

const PHONE = (process.env.BOT_NUMBER || '').replace(/\D/g, '')
// OWNER & OWNER_LID boleh berisi banyak nomor, dipisah koma atau titik koma. Contoh: OWNER=6281111111111,6282222222222
const parseNums = (v) => [...new Set(String(v || '').split(/[,;\n]+/).map((x) => x.replace(/\D/g, '')).filter(Boolean))]
const OWNER_LIST = parseNums(process.env.OWNER)
const OWNER_LID_LIST = parseNums(process.env.OWNER_LID)
const OWNER = OWNER_LIST[0] || '' // owner utama (nomor pertama), tetap string seperti sebelumnya
const OWNER_LID = OWNER_LID_LIST[0] || ''
const OWNER_IDS = [...new Set([...OWNER_LIST, ...OWNER_LID_LIST])]
if (!PHONE || !OWNER) {
  console.log('❌ BOT_NUMBER dan OWNER belum diisi. Jalankan bot dengan: start.bat')
  process.exit(1)
}

const BOT_NAME = 'VirgoBot'
const BOT_CREATOR = 'Arta'
const BOT_ASSISTANT = 'Claude (Anthropic)'

const DEBUG = process.env.DEBUG === '1'
const RESET_AUTH_ON_EXIT = process.env.RESET_AUTH === '1'
const SIGNAL_REFRESH = process.env.SIGNAL_REFRESH !== '0'
const SIGNAL_REFRESH_TTL_MS = 5 * 60 * 1000

// Cookie Pixiv (opsional, isi kalau mau NSFW beneran)
const PIXIV_COOKIE_RAW = (process.env.PIXIV_COOKIE || '').trim()
// Kalau yang diisi hanya nilai sesi (tanpa tanda '='), otomatis diberi awalan PHPSESSID=
const PIXIV_COOKIE = PIXIV_COOKIE_RAW && !PIXIV_COOKIE_RAW.includes('=') ? `PHPSESSID=${PIXIV_COOKIE_RAW}` : PIXIV_COOKIE_RAW

// API key SauceNAO (.sauce): hanya dibaca dari environment (start.bat: SAUCENAO_API_KEY), BUKAN dari config.json.
// Nilainya tidak pernah dicetak ke log/terminal maupun dikirim ke chat.
const SAUCENAO_API_KEY = (process.env.SAUCENAO_API_KEY || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim()

const ALLOWED_HOSTS = [
  'instagram.com', 'tiktok.com', 'facebook.com', 'fb.watch',
  'youtube.com', 'youtu.be', 'x.com', 'twitter.com',
  'nicovideo.jp', 'nico.ms',
]
const MAX_VIDEO_MB = BATAS.video_maks_mb
const MAX_AUDIO_MB = BATAS.audio_maks_mb

// Batas durasi stiker suara (.sa .sad .sbsa .sbsad .sca .scad) dan fps stiker fokus-fps (.sad .sd .sbsad .sbsd .scad .scd)
// disimpan di config.json lewat .setlimitsa dan .setfps
const LIMIT_SA_MIN = 1
const LIMIT_SA_MAX = 30
const LIMIT_SA_DEFAULT = 10
const FPS_MIN = 1
const FPS_MAX = 20
const FPS_DEFAULT = 20
const SA_USE_SIDECAR = process.env.SA_SIDECAR !== '0'
const SA_KEEP = process.env.SA_KEEP === '1'

const S_MAX_SECONDS = BATAS.stiker_maks_detik

// Batas ukuran AKHIR (setelah EXIF) untuk SEMUA stiker animated yang dikompres: 990 KB (desimal)
const FINAL_MAX_BYTES = 990 * 1000

const SD_MAX_SECONDS = BATAS.stiker_sd_maks_detik
const PUDIN_MAX_SECONDS = BATAS.pudin_maks_detik
const BURIKIN_MAX_SECONDS = BATAS.burikin_maks_detik

// Kuota lunak folder tmp (bukan kuota disk Windows). Diatur di pengaturan.ini (tmp_maks_gb).
// Cadangan: kalau kunci itu tidak sah/tidak ada di file, env BOT_DISK_LIMIT_GB (kalau ada) dipakai.
const BOT_DISK_LIMIT_GB = PENGATURAN.set.has('tmp_maks_gb') ? BATAS.tmp_maks_gb : (Number(process.env.BOT_DISK_LIMIT_GB) > 0 ? Number(process.env.BOT_DISK_LIMIT_GB) : BATAS.tmp_maks_gb)
const BOT_DISK_LIMIT_BYTES = Math.floor(BOT_DISK_LIMIT_GB * 1073741824)
// Batas CPU bot (persen dari TOTAL CPU laptop). Hanya diisi batas-ram.ps1 lewat BOT_CPU_LIMIT_PERCENT. 0 = tidak aktif.
const BOT_CPU_LIMIT_PERCENT = (() => {
  const v = Number(process.env.BOT_CPU_LIMIT_PERCENT)
  return Number.isFinite(v) && v >= 1 && v <= 100 ? Math.round(v) : 0
})()
const TEST_OWNER_DIR_NAME = 'testowners'

// Cache hasil unduhan dan hasil kompresi stiker (dibagi untuk semua chat), disimpan di tmp/cache
const CACHE_DIR_NAME = 'cache'
const CACHE_DIR = `tmp/${CACHE_DIR_NAME}`
const CACHE_TTL_MS = BATAS.cache_umur_menit * 60 * 1000 // satu item hidup maksimal 1 jam
const CACHE_MAX_ITEM_BYTES = BATAS.cache_item_maks_mb * 1024 * 1024 // item lebih besar dari 500 MB tidak disimpan
const CACHE_MAX_BYTES = Math.floor(BOT_DISK_LIMIT_BYTES / 2) // total cache selalu setengah dari kuota penyimpanan bot (BOT_DISK_LIMIT_GB)
const CACHE_EVICT_MARGIN = 0.1 // saat cache penuh, hapus item terlama sampai ruang kosong >= ukuran item baru + 10%
const CACHE_SWEEP_EVERY_MS = BATAS.cache_sapu_detik * 1000 // cek item kedaluwarsa tiap 1 menit, dihapus hanya saat bot idle

// Hanya 1 gambar per permintaan .pin / .pixiv
const IMG_SEARCH_COUNT = 1

const MENU_IMAGE_CANDIDATES = ['./menu.jpg', './menu.jpeg', './menu.png', './menu.webp']

const PROCESSING_EMOJI = '🕐'
const REPLY_DELAY_MIN = BATAS.jeda_balas_min_ms
const REPLY_DELAY_MAX = BATAS.jeda_balas_maks_ms
const JOB_GAP_MS = Math.round(BATAS.jeda_antar_tugas_detik * 1000)
const MAX_QUEUE = BATAS.antrean_maks
const TASK_TIMEOUT_MS = BATAS.timeout_tugas_menit * 60 * 1000
const MAX_PARALLEL = BATAS.proses_bersamaan_maks // jumlah tugas yang diproses bersamaan
const DL_TIMEOUT_MS = BATAS.unduh_timeout_menit * 60 * 1000 // batas waktu unduh yt-dlp / gallery-dl
const TMP_MAX_AGE_MS = BATAS.tmp_umur_maks_menit * 60 * 1000

// ===== Menu =====
// File ini hanya memuat menu perintah inti. Menu fitur ada di masing-masing modul (menus: { <bagian>: teks | (cf) => teks }).
const MENU_SECTIONS = {
  stiker: ['🎨', 'STIKER', 'buat & ubah stiker'],
  efek: ['🤡', 'EFEK', 'efek lucu foto/video'],
  audio: ['🎵', 'AUDIO', 'MP3 & lagu'],
  unduh: ['📥', 'UNDUH', 'video dari media sosial'],
  alatgambar: ['🛠️', 'ALAT GAMBAR', 'konversi stiker, QR & crop'],
  carigambar: ['🖼️', 'CARI GAMBAR', 'Pinterest, Pixiv, sumber anime'],
  akun: ['👤', 'AKUN', 'daftar, profil, level'],
  ekonomi: ['💰', 'EKONOMI', 'wallet, pinjol, investasi'],
  game: ['🎮', 'GAME', 'kuis & duel'],
  hiburan: ['🎲', 'HIBURAN', 'iseng & AI'],
  grup: ['👥', 'GRUP', 'info, admin, AFK'],
  pengaturan: ['⚙️', 'PENGATURAN', 'khusus owner'],
  lainnya: ['📖', 'LAINNYA', 'info, kontak, hapus'],
}
const MENU_ORDER = Object.keys(MENU_SECTIONS)
// 'rahasia' dan 'status' bukan bagian MENU_ORDER: tidak tampil di .menu / .menu semua, hanya dibuka owner (.menu rahasia, .menu status)
const MOD_MENU = Object.fromEntries([...MENU_ORDER, 'rahasia', 'status'].map((k) => [k, []])) // diisi loader modul
const menuCore = () => ({
  pengaturan: `▸ *.aktif* / *.nonaktif* — bot di grup (owner)`,
  lainnya: `▸ *.menu [kategori/semua]* — menu bot`,
})
const menuModText = (k, cf) => [...MOD_MENU[k]]
  .sort((a, b) => a.order - b.order)
  .map((x) => (typeof x.text === 'function' ? x.text(cf) : String(x.text)))
// Hanya bagian yang ada isinya (kalau modul gagal dimuat, menunya ikut hilang)
const buildMenuSections = (cf = loadConf()) => {
  const core = menuCore()
  const sec = {}
  for (const k of MENU_ORDER) {
    const [icon, title, desc] = MENU_SECTIONS[k]
    const body = [core[k], ...menuModText(k, cf)].filter(Boolean).join('\n\n')
    if (body) sec[k] = { icon, title, desc, body }
  }
  return sec
}

// Alias nama kategori (huruf kecil, tanpa spasi/tanda baca). Satu alias bisa menunjuk beberapa bagian.
const MENU_ALIASES = {
  stiker: ['stiker'], sticker: ['stiker'], stickers: ['stiker'], s: ['stiker'],
  efek: ['efek'], effect: ['efek'], effects: ['efek'],
  audio: ['audio'], musik: ['audio'], music: ['audio'],
  unduh: ['unduh'], download: ['unduh'], downloader: ['unduh'], dl: ['unduh'],
  alatgambar: ['alatgambar'], alat: ['alatgambar'], tools: ['alatgambar'], imagetools: ['alatgambar'],
  carigambar: ['carigambar'], cari: ['carigambar'], search: ['carigambar'], imagesearch: ['carigambar'],
  gambar: ['alatgambar', 'carigambar'], image: ['alatgambar', 'carigambar'], images: ['alatgambar', 'carigambar'],
  akun: ['akun'], profil: ['akun'], profile: ['akun'],
  ekonomi: ['ekonomi'], wallet: ['ekonomi'], economy: ['ekonomi'],
  game: ['game'], games: ['game'],
  hiburan: ['hiburan'], fun: ['hiburan'],
  pengaturan: ['pengaturan'], setting: ['pengaturan'], settings: ['pengaturan'], config: ['pengaturan'],
  grup: ['grup'], group: ['grup'], gc: ['grup'],
  lainnya: ['lainnya'], other: ['lainnya'], others: ['lainnya'], misc: ['lainnya'],
}
const menuSectionText = (sec) => `${sec.icon} *${sec.title}*\n${THIN}\n${sec.body}`
const MENU_CATEGORY_LIST = `${MENU_ORDER.join(', ')} (atau: gambar, semua)`

// Menu utama: pendek, muat sebagai caption gambar (<= 1000 karakter)
const buildMenu = (tag) => `${LINE}
🌌 *MENU ${BOT_NAME.toUpperCase()}* 🌌
${LINE}

Halo ${tag}! 👋
🕐 ${wibNow()} WIB · untuk ${tag}
Selamat datang di *${BOT_NAME}*.

📂 *KATEGORI*
${THIN}
${(() => { const s = buildMenuSections(); return Object.keys(s).map((k) => `${s[k].icon} *.menu ${k}* — ${s[k].desc}`).join('\n') })()}

📋 *.menu semua* — daftar lengkap
♍ Versi bot:1.2.0 alpha
${LINE}`

// Isi satu atau beberapa kategori. keys = daftar kunci bagian.
const buildMenuCategory = (keys, cf = loadConf()) => {
  const s = buildMenuSections(cf)
  return `${keys.map((k) => (s[k] ? menuSectionText(s[k]) : '⚠️ Menu ini sedang tidak tersedia.')).join('\n\n')}\n\n↩️ kembali: *.menu*`
}

// Menu lengkap (seperti menu lama): semua bagian dalam satu teks
const buildMenuFull = (tag, cf = loadConf()) => {
  const s = buildMenuSections(cf)
  return `${LINE}
🌌 *MENU ${BOT_NAME.toUpperCase()}* 🌌
${LINE}

Halo ${tag}! 👋
🕐 ${wibNow()} WIB · untuk ${tag}
Selamat datang di *${BOT_NAME}*.
Ini daftar perintah yang bisa dipakai:

${Object.values(s).map(menuSectionText).join('\n\n')}
♍ Versi bot:1.2.0 alpha
${LINE}`
}

// Menu status (modul/status): kontrol + antrian fitur VirgoBot Status. Hanya dibuka lewat .menu status oleh owner.
const buildMenuStatus = (cf = loadConf()) => `📡 *VIRGOBOT STATUS*
${THIN}
🔐 Hanya owner yang bisa membuka daftar ini. Tidak ada di menu biasa.

${menuModText('status', cf).join('\n') || '⚠️ Fitur status sedang tidak tersedia.'}

↩️ kembali: *.menu*`

// Menu rahasia: daftar perintah yang tidak muncul di menu biasa. Hanya dibuka lewat .menu rahasia oleh owner.
const buildMenuRahasia = (cf = loadConf()) => `🕶️ *MENU RAHASIA*
${THIN}
🔐 Hanya owner yang bisa membuka daftar ini. Perintah di bawah tidak ada di menu biasa.

${menuModText('rahasia', cf).join('\n')}
🕶️ *.menu rahasia* — daftar ini (owner).

↩️ kembali: *.menu*`

const CONF = './config.json'
// Mode slot: 'off' (adaptif), 'on' (normal), 'gacor' (normal yang condong menguntungkan pemain).
// config.json lama hanya punya boolean slotNormal: true -> 'on', selain itu -> 'off'. slotNormal tetap disinkronkan (true untuk on/gacor).
const SLOT_MODES = ['off', 'on', 'gacor', 'rtp']
const SLOT_MODE_LABEL = { off: 'adaptif (off)', on: 'normal', gacor: 'gacor', rtp: 'RTP bebas (.settingslot rtp)' }
const slotModeOf = (c) => (SLOT_MODES.includes(c?.slotMode) ? c.slotMode : c?.slotNormal === true ? 'on' : 'off')
const loadConf = () => {
  let data = {}
  try { data = JSON.parse(fs.readFileSync(CONF, 'utf8')) } catch {}
  const c = { pack: 'Stiker Bot', author: 'Bot', groups: [], nsfwPixiv: false, blacklist: [], privateBot: false, limitSa: LIMIT_SA_DEFAULT, fps: FPS_DEFAULT, slotNormal: false, slotRtp: 95, ...data }
  if (!Array.isArray(c.groups)) c.groups = []
  if (!Array.isArray(c.blacklist)) c.blacklist = []
  if (typeof c.privateBot !== 'boolean') c.privateBot = false
  c.slotMode = slotModeOf(c)
  c.slotNormal = c.slotMode !== 'off'
  if (!Number.isFinite(c.slotRtp) || c.slotRtp < 0 || c.slotRtp > 321) c.slotRtp = 95 // RTP mode 'rtp' (.settingslot rtp), persen 0-321 (>= ~320,5 = semua spin menang)
  if (!Number.isInteger(c.limitSa) || c.limitSa < LIMIT_SA_MIN || c.limitSa > LIMIT_SA_MAX) c.limitSa = LIMIT_SA_DEFAULT
  if (!Number.isInteger(c.fps) || c.fps < FPS_MIN || c.fps > FPS_MAX) c.fps = FPS_DEFAULT
  return c
}
const saveConf = (c) => fs.writeFileSync(CONF, JSON.stringify(c, null, 2))

// null = ada tanda "|" tapi pack atau author kosong.
// Tanpa "|": argumen diabaikan, pack config yang dipakai (supaya caption biasa tidak error).

// ===== Fungsi bantu =====

const log = (...args) => console.log(`[${new Date().toLocaleTimeString('id-ID')}]`, ...args)
const num = (jid = '') => jid.split('@')[0].split(':')[0].replace(/\D/g, '')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const uid = () => `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
const secs = (t0) => ((Date.now() - t0) / 1000).toFixed(1)

const tsOf = (x) => {
  const t = x.messageTimestamp
  return typeof t === 'number' ? t : t && typeof t.toNumber === 'function' ? t.toNumber() : Number(t) || 0
}


// ===== Lock =====
const LOCK = './bot.lock'
function acquireLock() {
  try {
    const pid = Number(fs.readFileSync(LOCK, 'utf8'))
    if (pid && pid !== process.pid) {
      let alive = false
      try { process.kill(pid, 0); alive = true } catch (e) { alive = e.code === 'EPERM' }
      if (alive) {
        try { alive = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('node') } catch {}
      }
      if (alive) {
        console.log(`❌ Bot sudah berjalan (PID ${pid}). Tutup jendela bot yang lain. Jika yakin tidak ada bot lain, hapus dengan "del bot.lock".`)
        process.exit(1)
      }
    }
  } catch {}
  fs.writeFileSync(LOCK, String(process.pid))
}
function releaseLock() {
  try { if (Number(fs.readFileSync(LOCK, 'utf8')) === process.pid) fs.unlinkSync(LOCK) } catch {}
}


// Data pemain, mesin slot/pinjol/takdir, taruhan, dan balasan angka ada di modul/_inti/.
// Urutan require penting: jangan ditukar.
const intiCore = {
  get PENGATURAN() { return PENGATURAN },
  get BANSOS_TEXT() { return BANSOS_TEXT },
  get BIO_MAX() { return BIO_MAX },
  get DEAD_TEXT() { return DEAD_TEXT },
  get GAME_WAIT_MS() { return GAME_WAIT_MS },
  get GENDER_CUSTOM_MAX() { return GENDER_CUSTOM_MAX },
  get GENDER_CUSTOM_TEXT() { return GENDER_CUSTOM_TEXT },
  get JUDOL_FILE() { return JUDOL_FILE },
  get ORGAN_MAX() { return ORGAN_MAX },
  get ORGAN_PRIZE() { return ORGAN_PRIZE },
  get ORGAN_TEXT_2() { return ORGAN_TEXT_2 },
  get OWNER_IDS() { return OWNER_IDS },
  get PINJOL_LIMITS() { return PINJOL_LIMITS },
  get PINJOL_TOTAL_MAX() { return PINJOL_TOTAL_MAX },
  get REVIVE_MAX() { return REVIVE_MAX },
  get SLOT_MIN_BET() { return SLOT_MIN_BET },
  get START_WALLET() { return START_WALLET },
  get THIN() { return THIN },
  get USER_FILE() { return USER_FILE },
  get VASEKTOMI_BONUS() { return VASEKTOMI_BONUS },
  get VASEKTOMI_SUDAH_TEXT() { return VASEKTOMI_SUDAH_TEXT },
  get WAGER_FILE() { return WAGER_FILE },
  get WALLET_MAX() { return WALLET_MAX },
  get botIds() { return botIds },
  get canNotify() { return canNotify },
  get findParticipant() { return findParticipant },
  get fs() { return fs },
  get gameAsk() { return gameAsk },
  get gameEdit() { return gameEdit },
  get gachaGo() { return modApi.gacha?.go },
  get gamePending() { return gamePending },
  get getMeta() { return getMeta },
  get isAdminP() { return isAdminP },
  get judolEnsure() { return judolEnsure },
  get judolGet() { return judolGet },
  get judolSave() { return judolSave },
  get loadConf() { return loadConf },
  get log() { return log },
  get makeJsonStore() { return makeJsonStore },
  get normNum() { return normNum },
  get num() { return num },
  get organResolve() { return organResolve },
  get ownerAliasSet() { return ownerAliasSet },
  get participantNums() { return participantNums },
  get pinjolAmbil() { return pinjolAmbil },
  get pinjolCairText() { return pinjolCairText },
  get pinjolClean() { return pinjolClean },
  get pinjolErrorText() { return pinjolErrorText },
  get pinjolTail() { return pinjolTail },
  get registerDone() { return registerDone },
  get registerPlayer() { return registerPlayer },
  get rp() { return rp },
  get senderIds() { return senderIds },
  get slotExecute() { return slotExecute },
  get slotModeOf() { return slotModeOf },
  get slotReplyError() { return slotReplyError },
  get slotText() { return slotText },
  get testAliasSet() { return testAliasSet },
  get testOwnerSet() { return testOwnerSet },
  get userData() { return userLoad() },
  get userFind() { return userFind },
  get userIndex() { return userIndex },
  get userLoad() { return userLoad },
  get userSave() { return userSave },
  get vasektomiExecute() { return vasektomiExecute },
  // --- ditambahkan: nama untuk mesin hasil pemecahan (sistem/infra/keamanan/stiker/unduh/gambar/grup/qr/afk) ---
  get ALLOWED_HOSTS() { return ALLOWED_HOSTS },
  get BOT_CPU_LIMIT_PERCENT() { return BOT_CPU_LIMIT_PERCENT },
  get BOT_DISK_LIMIT_BYTES() { return BOT_DISK_LIMIT_BYTES },
  get CACHE_DIR() { return CACHE_DIR },
  get CACHE_DIR_NAME() { return CACHE_DIR_NAME },
  get CACHE_EVICT_MARGIN() { return CACHE_EVICT_MARGIN },
  get CACHE_MAX_BYTES() { return CACHE_MAX_BYTES },
  get CACHE_MAX_ITEM_BYTES() { return CACHE_MAX_ITEM_BYTES },
  get CACHE_TTL_MS() { return CACHE_TTL_MS },
  get DL_TIMEOUT_MS() { return DL_TIMEOUT_MS },
  get FFMPEG_TIMEOUT_MS() { return FFMPEG_TIMEOUT_MS },
  get FINAL_MAX_BYTES() { return FINAL_MAX_BYTES },
  get JOB_GAP_MS() { return JOB_GAP_MS },
  get LINE() { return LINE },
  get MAX_AUDIO_MB() { return MAX_AUDIO_MB },
  get MAX_PARALLEL() { return MAX_PARALLEL },
  get MAX_PHOTO_MB() { return MAX_PHOTO_MB },
  get MAX_VIDEO_MB() { return MAX_VIDEO_MB },
  get PHONE() { return PHONE },
  get PIXIV_COOKIE() { return PIXIV_COOKIE },
  get REPLY_DELAY_MAX() { return REPLY_DELAY_MAX },
  get REPLY_DELAY_MIN() { return REPLY_DELAY_MIN },
  get Reader() { return Reader },
  get SAUCENAO_API_KEY() { return SAUCENAO_API_KEY },
  get SA_USE_SIDECAR() { return SA_USE_SIDECAR },
  get SIGNAL_REFRESH() { return SIGNAL_REFRESH },
  get SIGNAL_REFRESH_TTL_MS() { return SIGNAL_REFRESH_TTL_MS },
  get TASK_TIMEOUT_MS() { return TASK_TIMEOUT_MS },
  get TEST_OWNER_DIR_NAME() { return TEST_OWNER_DIR_NAME },
  get TMP_MAX_AGE_MS() { return TMP_MAX_AGE_MS },
  get Writer() { return Writer },
  get cacheKey() { return cacheKey },
  get cacheLookup() { return cacheLookup },
  get cacheSent() { return cacheSent },
  get cacheStore() { return cacheStore },
  get cmdTimeout() { return cmdTimeout },
  get crypto() { return crypto },
  get downloadMediaMessage() { return downloadMediaMessage },
  get execFileP() { return execFileP },
  get fetchImageBuffer() { return fetchImageBuffer },
  get fileSha256() { return fileSha256 },
  get incomingStickers() { return incomingStickers },
  get isAllowedUrl() { return isAllowedUrl },
  get isPinterestHost() { return isPinterestHost },
  get pinterestPinId() { return pinterestPinId },
  get normalizePinterestPinUrl() { return normalizePinterestPinUrl },
  get downloadPinterestVideoDirect() { return downloadPinterestVideoDirect },
  get PINTEREST_HOSTS() { return PINTEREST_HOSTS },
  get jobDeadline() { return jobDeadline },
  get normUrlKey() { return normUrlKey },
  get os() { return os },
  get path() { return path },
  get pino() { return pino },
  get prepareWAMessageMedia() { return prepareWAMessageMedia },
  get probeVideoInfo() { return probeVideoInfo },
  get proto() { return proto },
  get rand() { return rand },
  get refreshSessions() { return refreshSessions },
  get secs() { return secs },
  get sentCache() { return sentCache },
  get shuffle() { return shuffle },
  get sleep() { return sleep },
  get spawn() { return spawn },
  get tsOf() { return tsOf },
  get unwrapDoc() { return unwrapDoc },
  get webpmux() { return webpmux },
  get withTimeout() { return withTimeout },
}
const { fmtUptime, cpuUsage, fmtGB, ramLimitInfo, BAILEYS_VERSION, botCpuUsage, cpuLimitInfo } = require('./modul/_inti/sistem')(intiCore)
const infraInti = require('./modul/_inti/infra')(intiCore)
const { withTimeout, canNotify, shuffle, sentCache, cacheSent, msgRetryCounterCache, refreshSessions, cleanTmp, clearTmp, cleanOldTmp, tmpBytes, ensureDiskRoom, testOwnerSet, ownerAliasSet, testAliasSet, learnAliases, protectedReason, isTestOwnerJids, addTestOwners, collectTestOwnerIds, queue, activeUsers, runQueue, cacheKey, cacheLookup, cacheStore, cacheSweep, cacheInfo, normUrlKey, fileSha256, bufSha, cachedProduce } = infraInti
const { antilinkGuard, antiTeleponOnCall, setBlacklist, isBlacklisted, normNum, collectTargets, incomingStickers, rememberIncomingSticker, hasLink } = require('./modul/_inti/keamanan')(intiCore)
const { LINE, THIN, KONTAK_OWNER_TEXT, wibNow, parsePackArg, PACK_USAGE, addExif, makeVF, toStickerImage, SBS_VF, makeVFSbs, makeVFCrop, SC_VF, isAnimatedWebp, webpToPng, animatedWebpToGif, probeDuration, probeFps, probeVideoInfo, probeAudioBitrate, hasAudioStream, makeOgg, webpMaxBytes, makeAnimatedWebp, makeSbsaWebp, makeSadWebp, buildSoundSticker, readSoundSha, relayExistingSound, relaySound, MEME_FONT, renderMemeStillWebp, burnMemeVideo, memeFailWhy, splitMemeArg, burnMemeAlpha, findStickerSource, loadSticker, pudinFilter } = require('./modul/_inti/stiker')(intiCore)
const { isAllowedUrl, findUrl, listUrlMsg, ytdlpWhy, downloadVideo, downloadAudio, extractAudio, MAX_PHOTO_MB, tryGalleryFallback, PLAY_WAIT_MS, PLAY_MAX_MIN, playPending, trunc, fmtDur, isYoutubeUrl, clearPlay, fetchSongCover, searchSongsYtm, downloadMusic, ytErrorText, mimeExt, unwrapDoc, resolveMedia, PLATFORMS, DL_WAIT_MS, dlPending, dlAsking, isPlatformUrl, hasDlPending, platformErrorText, fmtWait, oneLine, NND_SEARCH_WAIT_MS, nndSearchPending, clearNndSearch, searchNiconico, SAUCE_WAIT_MS, saucePending, sauceAsking, hasSaucePending, sauceCooldownLeft, sauceCooldownMark, scrubSecret, sauceBuildUpload, traceMoeSearch, traceMoeCaption, sauceNaoSearch, sauceNaoCaption, isSpotifyUrl, spotifyResolve, spotifyPick, delRecords, recordResult } = require('./modul/_inti/unduh')(intiCore)
const { fetchImageBuffer, downloadPinimg, pinRemember, pinterestSearch, pixivSearch, fetchPixivImage, isPixivHost, extractPixivId, fetchPixivLinkMetadata, PINTEREST_HOSTS, isPinterestHost, pinterestPinId, resolvePinterestShortLink, fetchPinterestPinPage, downloadPinterestPinImage, normalizePinterestPinUrl, downloadPinterestVideoDirect } = require('./modul/_inti/gambar')(intiCore)
const { GROUP_ONLY_TEXT, GROUP_CMDS, participantNums, findParticipant, isAdminP, senderIds, botIds, getMeta, rawArg, getWelcome, welcomeMembers } = require('./modul/_inti/grup')(intiCore)
const qrInti = require('./modul/_inti/qr')(intiCore)
const { QR_MAX_BYTES, QRSCAN_SIZES, QRSCAN_MAX_REPLY } = qrInti
const afkInti = require('./modul/_inti/afk')(intiCore)
const { pushNames, senderNums, rememberPushName, fmtAfkDur, AFK_REASON_MAX, afkReindex, afkLoad, afkSave, afkFind, afkOnMessage } = afkInti
const { USER_FILE, JUDOL_FILE, WAGER_FILE, START_WALLET, WALLET_MAX, BIO_MAX, BIO_MAX_LINES, GENDER_CUSTOM_MAX, TRANSFER_MIN, DEAD_TAX, GAME_WAIT_MS, NEED_DAFTAR, rp } = require('./modul/_inti/dasar')(intiCore)
const { VASEKTOMI_BONUS, ORGAN_MAX, ORGAN_DEATH, ORGAN_PRIZE, REVIVE_MAX, vasektomiExecute, organResolve, reviveExecute, registerPlayer, registerDone, playerIsOwner } = require('./modul/_inti/takdir')(intiCore)
const { SLOT_MIN_BET, SLOT_COOLDOWN_MS, slotExecute, slotText, slotReplyError, slotSecretHint } = require('./modul/_inti/slot')(intiCore)
const { PINJOL_LIMITS, PINJOL_MIN, PINJOL_TOTAL_MAX, pinjolOf, pinjolState, pinjolSettle, pinjolQuote, pinjolAmbil, pinjolBayar, pinjolDur, pinjolLevelText, pinjolTail, pinjolStatusText, pinjolWalletBlock, pinjolInfoText, pinjolErrorText, pinjolTermsText, pinjolCairText } = require('./modul/_inti/pinjol')(intiCore)
const { makeJsonStore, userIndex, userLoad, userDeleteHooks, userSaveHooks, userSave, userFind, pinjolClean, judolLoad, judolSave, judolGet, judolEnsure, playerWho, playerSelf, findPlayerTarget, parseAmount, parseTargetAmount, playerMention, gamePending, gameEdit, gameAsk, DAFTAR_USAGE, GENDER_TEXT, GENDER_CUSTOM_TEXT, BANSOS_TEXT, ORGAN_TEXT_1, ORGAN_TEXT_2, VASEKTOMI_TEXT, VASEKTOMI_SUDAH_TEXT, DEAD_TEXT, REVIVE_OK_TEXT, REVIVE_GAGAL_TEXT } = require('./modul/_inti/pemain')(intiCore)
const { TOBAT_COOLDOWN_MS, tobatApply, wager, quiz, warnJudi } = require('./modul/_inti/taruhan')(intiCore)
const { playerReply } = require('./modul/_inti/balasan')(intiCore)






const PLAYER_CMDS = new Set() // diisi loader modul


























// ===== Sistem modul (folder modul/) =====
// Tiap modul = file modul/<nama>.js atau folder modul/<nama>/index.js (nama berawalan "_" diabaikan) yang mengekspor (api) => ({ name, cmds, menu, menuOwner?, run(c), onText?(c), onAny?(c), flush?(), expose? }).
//  - cmds otomatis masuk PLAYER_CMDS dan dilayani lewat playerCommand (error ditangkap di sana)
//  - direct: true (modul fitur di folder): cmds dilayani langsung oleh handle() dengan konteks lengkap (+ submit, react, cutNotice), galat naik seperti perintah inti
//  - api.core: fungsi/variabel inti yang boleh dipakai modul (dibaca saat perintah jalan, jadi selalu nilai terbaru)
//  - onAny(c): setiap pesan (termasuk perintah) di grup aktif / chat pribadi, dipakai untuk XP
//  - onText(c): pesan BUKAN perintah di grup aktif / chat pribadi; kembalikan true kalau pesan sudah dipakai (tidak diproses lagi)
//  - flush(): dipanggil saat shutdown. expose: objek yang bisa dipakai modul lain lewat api.<name>
// Modul rusak hanya dilewati (dicatat di log), bot tidak crash. Modul TIDAK boleh require file utama.
const MOD_DIR = path.join(__dirname, 'modul')
const MODS = []
const MOD_CMDS = new Map()
const DIRECT_CMDS = new Map() // perintah modul "direct" (modul/<folder>/): dijalankan langsung dari handle() dengan konteks lengkap

const modApi = {
  get userData() { return userLoad() },
  userLoad, userSave, userFind, playerSelf, judolGet, judolEnsure, rp, THIN, log, sleep, rand, num,
  WALLET_MAX, pinjolSettle, pinjolTail,
  pinjolAktif: (key) => { const j = judolGet(key); return !!(j && pinjolOf(j).aktif) },
  wager, quiz, warnJudi, findPlayerTarget, parseTargetAmount, playerMention,
  loadConf, makeJsonStore, parseAmount, fmtAfkDur, DEAD_TEXT, NEED_DAFTAR, OWNER_IDS, OWNER_LID, rawArg, senderNums,
  getSock: () => currentSock, // socket aktif terbaru (berganti saat reconnect)
  isShuttingDown: () => shuttingDown,
  onUserSave: (fn) => { userSaveHooks.push(fn) },
  onUserDelete: (fn) => { userDeleteHooks.push(fn) },
}
// Pintu masuk modul ke fungsi/variabel inti. Berupa getter supaya nilainya dibaca saat dipakai (aman dari urutan deklarasi,
// dan variabel yang berubah seperti afkData/userData selalu terbaru). Hanya nama yang dipakai modul fitur yang dibuka.
modApi.core = {
  get BANSOS_TEXT() { return BANSOS_TEXT },
  get BIO_MAX() { return BIO_MAX },
  get BIO_MAX_LINES() { return BIO_MAX_LINES },
  get DAFTAR_USAGE() { return DAFTAR_USAGE },
  get DEAD_TAX() { return DEAD_TAX },
  get DEAD_TEXT() { return DEAD_TEXT },
  get GENDER_TEXT() { return GENDER_TEXT },
  get NEED_DAFTAR() { return NEED_DAFTAR },
  get ORGAN_DEATH() { return ORGAN_DEATH },
  get ORGAN_MAX() { return ORGAN_MAX },
  get ORGAN_PRIZE() { return ORGAN_PRIZE },
  get ORGAN_TEXT_1() { return ORGAN_TEXT_1 },
  get PINJOL_LIMITS() { return PINJOL_LIMITS },
  get PINJOL_MIN() { return PINJOL_MIN },
  get PINJOL_TOTAL_MAX() { return PINJOL_TOTAL_MAX },
  get REVIVE_GAGAL_TEXT() { return REVIVE_GAGAL_TEXT },
  get REVIVE_OK_TEXT() { return REVIVE_OK_TEXT },
  get SLOT_COOLDOWN_MS() { return SLOT_COOLDOWN_MS },
  get SLOT_MIN_BET() { return SLOT_MIN_BET },
  get SLOT_MODES() { return SLOT_MODES },
  get SLOT_MODE_LABEL() { return SLOT_MODE_LABEL },
  get TOBAT_COOLDOWN_MS() { return TOBAT_COOLDOWN_MS },
  get TRANSFER_MIN() { return TRANSFER_MIN },
  get VASEKTOMI_BONUS() { return VASEKTOMI_BONUS },
  get VASEKTOMI_SUDAH_TEXT() { return VASEKTOMI_SUDAH_TEXT },
  get VASEKTOMI_TEXT() { return VASEKTOMI_TEXT },
  get WALLET_MAX() { return WALLET_MAX },
  get findPlayerTarget() { return findPlayerTarget },
  get fmtAfkDur() { return fmtAfkDur },
  get gameAsk() { return gameAsk },
  get judolEnsure() { return judolEnsure },
  get judolGet() { return judolGet },
  get judolLoad() { return judolLoad },
  get judolSave() { return judolSave },
  get normNum() { return normNum },
  get parseAmount() { return parseAmount },
  get parseTargetAmount() { return parseTargetAmount },
  get pinjolBayar() { return pinjolBayar },
  get pinjolDur() { return pinjolDur },
  get pinjolErrorText() { return pinjolErrorText },
  get pinjolInfoText() { return pinjolInfoText },
  get pinjolLevelText() { return pinjolLevelText },
  get pinjolOf() { return pinjolOf },
  get pinjolQuote() { return pinjolQuote },
  get pinjolSettle() { return pinjolSettle },
  get pinjolState() { return pinjolState },
  get pinjolStatusText() { return pinjolStatusText },
  get pinjolTail() { return pinjolTail },
  get pinjolTermsText() { return pinjolTermsText },
  get pinjolWalletBlock() { return pinjolWalletBlock },
  get playerIsOwner() { return playerIsOwner },
  get playerMention() { return playerMention },
  get playerSelf() { return playerSelf },
  get playerWho() { return playerWho },
  get reviveExecute() { return reviveExecute },
  get rp() { return rp },
  get slotExecute() { return slotExecute },
  get slotModeOf() { return slotModeOf },
  get slotReplyError() { return slotReplyError },
  get slotSecretHint() { return slotSecretHint },
  get slotText() { return slotText },
  get tobatApply() { return tobatApply },
  get userData() { return userLoad() },
  get userDeleteHooks() { return userDeleteHooks },
  get userFind() { return userFind },
  get userIndex() { return userIndex },
  get userLoad() { return userLoad },
  get userSave() { return userSave },
  get withTimeout() { return withTimeout },
  ROOT_DIR: __dirname,
  get AFK_REASON_MAX() { return AFK_REASON_MAX },
  get BAILEYS_VERSION() { return BAILEYS_VERSION },
  get BOT_ASSISTANT() { return BOT_ASSISTANT },
  get BOT_CREATOR() { return BOT_CREATOR },
  get BOT_DISK_LIMIT_BYTES() { return BOT_DISK_LIMIT_BYTES },
  get BOT_NAME() { return BOT_NAME },
  get BURIKIN_MAX_SECONDS() { return BURIKIN_MAX_SECONDS },
  get CONF() { return CONF },
  get DL_TIMEOUT_MS() { return DL_TIMEOUT_MS },
  get DL_WAIT_MS() { return DL_WAIT_MS },
  get FFMPEG_TIMEOUT_MS() { return FFMPEG_TIMEOUT_MS },
  get FINAL_MAX_BYTES() { return FINAL_MAX_BYTES },
  get FPS_DEFAULT() { return FPS_DEFAULT },
  get FPS_MAX() { return FPS_MAX },
  get FPS_MIN() { return FPS_MIN },
  get GROUP_ONLY_TEXT() { return GROUP_ONLY_TEXT },
  get IMG_SEARCH_COUNT() { return IMG_SEARCH_COUNT },
  get JOB_GAP_MS() { return JOB_GAP_MS },
  get KONTAK_OWNER_TEXT() { return KONTAK_OWNER_TEXT },
  get LIMIT_SA_DEFAULT() { return LIMIT_SA_DEFAULT },
  get LIMIT_SA_MAX() { return LIMIT_SA_MAX },
  get LIMIT_SA_MIN() { return LIMIT_SA_MIN },
  get MAX_AUDIO_MB() { return MAX_AUDIO_MB },
  get MAX_PARALLEL() { return MAX_PARALLEL },
  get MAX_QUEUE() { return MAX_QUEUE },
  get MAX_VIDEO_MB() { return MAX_VIDEO_MB },
  get MEME_FONT() { return MEME_FONT },
  get NND_SEARCH_WAIT_MS() { return NND_SEARCH_WAIT_MS },
  get OWNER_IDS() { return OWNER_IDS },
  get PACK_USAGE() { return PACK_USAGE },
  get PHONE() { return PHONE },
  get PINTEREST_HOSTS() { return PINTEREST_HOSTS },
  get PIXIV_COOKIE() { return PIXIV_COOKIE },
  get PLATFORMS() { return PLATFORMS },
  get PLAY_MAX_MIN() { return PLAY_MAX_MIN },
  get PLAY_WAIT_MS() { return PLAY_WAIT_MS },
  get PENGATURAN() { return PENGATURAN },
  get PENGATURAN_DEFS() { return PENGATURAN_DEFS },
  get PUDIN_MAX_SECONDS() { return PUDIN_MAX_SECONDS },
  get QRSCAN_MAX_REPLY() { return QRSCAN_MAX_REPLY },
  get QRSCAN_SIZES() { return QRSCAN_SIZES },
  get QR_MAX_BYTES() { return QR_MAX_BYTES },
  get REPLY_DELAY_MAX() { return REPLY_DELAY_MAX },
  get REPLY_DELAY_MIN() { return REPLY_DELAY_MIN },
  get SAUCENAO_API_KEY() { return SAUCENAO_API_KEY },
  get SAUCE_WAIT_MS() { return SAUCE_WAIT_MS },
  get SA_KEEP() { return SA_KEEP },
  get SBS_VF() { return SBS_VF },
  get SC_VF() { return SC_VF },
  get SD_MAX_SECONDS() { return SD_MAX_SECONDS },
  get S_MAX_SECONDS() { return S_MAX_SECONDS },
  get TASK_TIMEOUT_MS() { return TASK_TIMEOUT_MS },
  get THIN() { return THIN },
  get activeUsers() { return activeUsers },
  get addExif() { return addExif },
  get addTestOwners() { return addTestOwners },
  get afkData() { return afkInti.afkData },
  get afkFind() { return afkFind },
  get afkLoad() { return afkLoad },
  get afkReindex() { return afkReindex },
  get afkSave() { return afkSave },
  get animatedWebpToGif() { return animatedWebpToGif },
  get botCpuUsage() { return botCpuUsage },
  get botIds() { return botIds },
  get bufSha() { return bufSha },
  get buildSoundSticker() { return buildSoundSticker },
  get burnMemeAlpha() { return burnMemeAlpha },
  get burnMemeVideo() { return burnMemeVideo },
  get cacheInfo() { return cacheInfo },
  get cachedProduce() { return cachedProduce },
  get canNotify() { return canNotify },
  get cleanTmp() { return cleanTmp },
  get clearNndSearch() { return clearNndSearch },
  get clearPlay() { return clearPlay },
  get collectTargets() { return collectTargets },
  get collectTestOwnerIds() { return collectTestOwnerIds },
  get cpuLimitInfo() { return cpuLimitInfo },
  get cpuUsage() { return cpuUsage },
  get delRecords() { return delRecords },
  get dlAsking() { return dlAsking },
  get dlPending() { return dlPending },
  get downloadAudio() { return downloadAudio },
  get downloadMusic() { return downloadMusic },
  get downloadPinimg() { return downloadPinimg },
  get downloadPinterestPinImage() { return downloadPinterestPinImage },
  get downloadVideo() { return downloadVideo },
  get execFileP() { return execFileP },
  get extractAudio() { return extractAudio },
  get extractPixivId() { return extractPixivId },
  get fetchImageBuffer() { return fetchImageBuffer },
  get fetchPinterestPinPage() { return fetchPinterestPinPage },
  get fetchPixivImage() { return fetchPixivImage },
  get fetchPixivLinkMetadata() { return fetchPixivLinkMetadata },
  get fetchSongCover() { return fetchSongCover },
  get findParticipant() { return findParticipant },
  get findStickerSource() { return findStickerSource },
  get findUrl() { return findUrl },
  get fmtDur() { return fmtDur },
  get fmtGB() { return fmtGB },
  get fmtUptime() { return fmtUptime },
  get fmtWait() { return fmtWait },
  get getMeta() { return getMeta },
  get getWelcome() { return getWelcome },
  get hasAudioStream() { return hasAudioStream },
  get hasDlPending() { return hasDlPending },
  get hasLink() { return hasLink },
  get hasSaucePending() { return hasSaucePending },
  get incomingStickers() { return incomingStickers },
  get isAdminP() { return isAdminP },
  get isAllowedUrl() { return isAllowedUrl },
  get isAnimatedWebp() { return isAnimatedWebp },
  get isPinterestHost() { return isPinterestHost },
  get normalizePinterestPinUrl() { return normalizePinterestPinUrl },
  get isPixivHost() { return isPixivHost },
  get isPlatformUrl() { return isPlatformUrl },
  get isSpotifyUrl() { return isSpotifyUrl },
  get isYoutubeUrl() { return isYoutubeUrl },
  get jsQrLib() { return qrInti.jsQrLib },
  get listUrlMsg() { return listUrlMsg },
  get loadConf() { return loadConf },
  get loadSticker() { return loadSticker },
  get log() { return log },
  get makeAnimatedWebp() { return makeAnimatedWebp },
  get makeOgg() { return makeOgg },
  get makeSadWebp() { return makeSadWebp },
  get makeSbsaWebp() { return makeSbsaWebp },
  get makeVF() { return makeVF },
  get makeVFCrop() { return makeVFCrop },
  get makeVFSbs() { return makeVFSbs },
  get memeFailWhy() { return memeFailWhy },
  get mimeExt() { return mimeExt },
  get nndSearchPending() { return nndSearchPending },
  get num() { return num },
  get oneLine() { return oneLine },
  get parsePackArg() { return parsePackArg },
  get participantNums() { return participantNums },
  get pinRemember() { return pinRemember },
  get pinterestPinId() { return pinterestPinId },
  get pinterestSearch() { return pinterestSearch },
  get pixivSearch() { return pixivSearch },
  get platformErrorText() { return platformErrorText },
  get playPending() { return playPending },
  get probeAudioBitrate() { return probeAudioBitrate },
  get probeDuration() { return probeDuration },
  get probeFps() { return probeFps },
  get probeVideoInfo() { return probeVideoInfo },
  get protectedReason() { return protectedReason },
  get pudinFilter() { return pudinFilter },
  get pushNames() { return pushNames },
  get qrLib() { return qrInti.qrLib },
  get queue() { return queue },
  get ramLimitInfo() { return ramLimitInfo },
  get rawArg() { return rawArg },
  get readSoundSha() { return readSoundSha },
  get recordResult() { return recordResult },
  get relayExistingSound() { return relayExistingSound },
  get relaySound() { return relaySound },
  get renderMemeStillWebp() { return renderMemeStillWebp },
  get resolveMedia() { return resolveMedia },
  get resolvePinterestShortLink() { return resolvePinterestShortLink },
  get running() { return infraInti.running },
  get sauceAsking() { return sauceAsking },
  get sauceBuildUpload() { return sauceBuildUpload },
  get sauceCooldownLeft() { return sauceCooldownLeft },
  get sauceCooldownMark() { return sauceCooldownMark },
  get sauceNaoCaption() { return sauceNaoCaption },
  get sauceNaoSearch() { return sauceNaoSearch },
  get saucePending() { return saucePending },
  get saveConf() { return saveConf },
  get scrubSecret() { return scrubSecret },
  get searchNiconico() { return searchNiconico },
  get searchSongsYtm() { return searchSongsYtm },
  get secs() { return secs },
  get senderIds() { return senderIds },
  get senderNums() { return senderNums },
  get sentCache() { return sentCache },
  get setBlacklist() { return setBlacklist },
  get splitMemeArg() { return splitMemeArg },
  get spotifyPick() { return spotifyPick },
  get spotifyResolve() { return spotifyResolve },
  get tmpBytes() { return tmpBytes },
  get toStickerImage() { return toStickerImage },
  get traceMoeCaption() { return traceMoeCaption },
  get traceMoeSearch() { return traceMoeSearch },
  get trunc() { return trunc },
  get tryGalleryFallback() { return tryGalleryFallback },
  get tsOf() { return tsOf },
  get uid() { return uid },
  get unwrapDoc() { return unwrapDoc },
  get webpMaxBytes() { return webpMaxBytes },
  get webpToPng() { return webpToPng },
  get ytErrorText() { return ytErrorText },
  get ytdlpWhy() { return ytdlpWhy },
}
function loadModules() {
  let files
  try {
    // Modul = folder modul/<nama>/index.js (berkas .js langsung di modul/ juga diterima).
    // Nama berawalan "_" diabaikan. Urutan muat = urutan nama.
    const isFile = (e) => !e.name.startsWith('_') && e.isFile() && e.name.endsWith('.js')
    const isModDir = (e) => !e.name.startsWith('_') && e.isDirectory() && fs.existsSync(path.join(MOD_DIR, e.name, 'index.js'))
    files = fs.readdirSync(MOD_DIR, { withFileTypes: true })
      .filter((e) => isFile(e) || isModDir(e))
      .map((e) => e.name)
      .sort()
  }
  catch (e) { log(e.code === 'ENOENT' ? 'ℹ️ Folder modul tidak ditemukan, fitur modul tidak aktif.' : `⚠️ Folder modul tidak terbaca: ${e.message}`); return }
  for (const f of files) {
    try {
      const mod = require(path.join(MOD_DIR, f))(modApi)
      if (!mod || typeof mod.run !== 'function' || !Array.isArray(mod.cmds) || !mod.cmds.length) throw new Error('bentuk modul tidak valid')
      const name = String(mod.name || path.basename(f, '.js'))
      const cmds = []
      for (const c0 of mod.cmds) {
        const cmd = String(c0).toLowerCase()
        if (!cmd.startsWith('.') || PLAYER_CMDS.has(cmd) || MOD_CMDS.has(cmd) || DIRECT_CMDS.has(cmd)) { log(`⚠️ Modul ${name}: perintah ${cmd} bentrok/tidak valid, dilewati`); continue }
        cmds.push(cmd)
      }
      if (!cmds.length) throw new Error('tidak ada perintah yang bisa didaftarkan')
      for (const cmd of cmds) { if (mod.direct) DIRECT_CMDS.set(cmd, mod); else { PLAYER_CMDS.add(cmd); MOD_CMDS.set(cmd, mod) } }
      const addMenu = (k, text) => {
        if (!text) return
        if (!MOD_MENU[k]) return log(`⚠️ Modul ${name}: bagian menu "${k}" tidak dikenal`)
        MOD_MENU[k].push({ text, order: mod.menuOrder ?? 100 })
      }
      addMenu('hiburan', mod.menu) // bentuk lama, tetap didukung
      addMenu('pengaturan', mod.menuOwner)
      for (const [k, text] of Object.entries(mod.menus || {})) addMenu(k, text)
      if (mod.expose) modApi[name] = mod.expose
      MODS.push(mod)
      log(`🧩 Modul dimuat: ${name} (${cmds.join(' ')})`)
    } catch (e) { log(`❌ Modul ${f} gagal dimuat, dilewati: ${String(e.message).split('\n')[0]}`) }
  }
}
loadModules()

// ===== Alias perintah (satu tabel untuk semua fitur) =====
// Kunci = nama alias, nilai = perintah asli. handle() mengganti `cmd` sebelum routing, jadi alias otomatis
// berlaku di semua jalur (grup/pribadi, owner, GROUP_CMDS, balasan pilihan). Teks pesan (`text`/`first`) tidak diubah.
// Menambah alias = tambah satu baris di sini (tanpa menyentuh modul). Alias tidak muncul di .menu.
const CMD_ALIASES = new Map(Object.entries({
  '.ytmp4': '.yt',
  '.lowres': '.burikin',
  '.tf': '.transferwallet',
  '.stiker': '.s',
  '.pinterest': '.pin',
  '.unduh': '.dl',
}))
const CORE_CMDS = ['.menu', '.help', '.aktif', '.nonaktif']
const isKnownCmd = (c) => CORE_CMDS.includes(c) || PLAYER_CMDS.has(c) || MOD_CMDS.has(c) || DIRECT_CMDS.has(c)
for (const [alias, target] of [...CMD_ALIASES]) {
  if (isKnownCmd(alias)) { log(`⚠️ Alias ${alias} bentrok dengan perintah yang sudah ada, alias dilewati`); CMD_ALIASES.delete(alias) }
  else if (!isKnownCmd(target)) { log(`⚠️ Alias ${alias} menunjuk ke ${target} yang tidak ada, alias dilewati`); CMD_ALIASES.delete(alias) }
}
log(`🔀 Alias perintah aktif: ${CMD_ALIASES.size}`)

// Hook pesan untuk modul. true = pesan sudah dipakai modul (mis. jawaban benar .tebakkata), hentikan pemrosesan.
async function modHooks(c) {
  for (const mod of MODS) {
    if (!mod.onAny) continue
    try { await mod.onAny(c) } catch (e) { log(`⚠️ Modul ${mod.name} (onAny): ${String(e.message).split('\n')[0]}`) }
  }
  // Pesan yang sedang menunggu balasan pilihan (angka) jangan ditelan onText game,
  // mis. .tebakangka yang mengambil semua angka 1-100.
  const qid = c.m.extendedTextMessage?.contextInfo?.stanzaId || ''
  const k3 = `${c.jid}|${c.from}|${qid}`
  const k2 = `${c.jid}|${c.from}`
  const lagiMemilih = gamePending.has(k3) || dlPending.has(k3) || saucePending.has(k3) || playPending.has(k2) || nndSearchPending.has(k2)
  if (lagiMemilih) return false
  if (c.cmd.startsWith('.') || !c.text) return false
  for (const mod of MODS) {
    if (!mod.onText) continue
    try { if (await mod.onText(c)) return true } catch (e) { log(`⚠️ Modul ${mod.name} (onText): ${String(e.message).split('\n')[0]}`) }
  }
  return false
}


async function playerCommand(c) {
  try {
    const mod = MOD_CMDS.get(c.cmd)
    if (mod) return await mod.run(c)
  } catch (e) {
    log(`❌ ${c.cmd} gagal: ${String(e.message).split('\n')[0]}`)
    await c.reply('❌ Terjadi kesalahan, coba lagi sebentar lagi.').catch(() => {})
  }
}


// ===== Handler =====
async function handle(sock, msg, isOwner) {
  const jid = msg.key.remoteJid
  const isGroup = jid.endsWith('@g.us')
  const m = unwrapDoc(msg.message.ephemeralMessage?.message || msg.message)
  const text = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || m.documentMessage?.caption || ''
  const [first = '', ...rest] = text.trim().split(/\s+/)
  const cmd0 = first.toLowerCase()
  const cmd = CMD_ALIASES.get(cmd0) || cmd0 // alias -> perintah asli (lihat CMD_ALIASES)
  const arg = rest.join(' ').trim()
  const from = num(msg.key.participant || jid)
  const realOwner = !!msg.key.fromMe || [msg.key.participant, msg.key.participantAlt, msg.key.remoteJid, msg.key.remoteJidAlt]
    .some((j) => j && OWNER_IDS.includes(num(j)))
  if (loadConf().privateBot && !isOwner) {
    if (cmd.startsWith('.') && canNotify(`priv:${from}`, 60000)) log(`🔒 Mode privat, diabaikan: ${from}`)
    return
  }

  const send = async (content, opts) => {
    try { await sock.sendPresenceUpdate('composing', jid) } catch {}
    await sleep(rand(REPLY_DELAY_MIN, REPLY_DELAY_MAX))
    try { await sock.sendPresenceUpdate('paused', jid) } catch {}
    return sock.sendMessage(jid, content, opts)
  }
  const reply = (t) => send({ text: t }, { quoted: msg })
  // Video lebih panjang dari batas stiker suara (.setlimitsa): dipotong dari detik awal, user diberi tahu
  const cutNotice = async (rawDur, dur) => {
    if (Math.round(rawDur) > Math.round(dur)) {
      log(`✂️ Video ${rawDur.toFixed(1)} dtk dipotong jadi ${dur.toFixed(0)} dtk (batas .setlimitsa)`)
      await reply(`✂️ Video ${Math.round(rawDur)} dtk dipotong jadi ${Math.round(dur)} dtk sesuai batas bot.`).catch(() => {})
    }
  }
  const react = async (emoji) => {
    try { await sleep(rand(300, 600)); await sock.sendMessage(jid, { react: { text: emoji, key: msg.key } }) }
    catch (e) { log('⚠️ Gagal reaksi:', e.message) }
  }

  const submit = async (task) => {
    if (!ensureDiskRoom()) {
      log(`💾 ${from} ditolak: penyimpanan bot penuh`)
      if (canNotify(`disk:${from}`)) await reply(`❌ Penyimpanan bot penuh (batas ${BOT_DISK_LIMIT_GB} GB).`)
      return
    }
    if (activeUsers.has(from)) {
      log(`⏳ ${from} ditolak: masih ada proses berjalan`)
      if (canNotify(`busy:${from}`)) await reply('⏳ Permintaan sebelumnya masih diproses.')
      return
    }
    if (queue.length >= MAX_QUEUE) { log(`⚠️ ${from} diabaikan: antrean penuh`); return }
    activeUsers.add(from)
    try {
      await react(PROCESSING_EMOJI)
      // Posisi antrean hanya diberitahukan bila semua slot proses sedang terpakai
      const ahead = queue.length + infraInti.running - MAX_PARALLEL + 1
      if (ahead > 0) { log(`📋 ${from} masuk antrean ke-${ahead}`); await reply(`📋 Antrean ke-${ahead}, mohon menunggu.`) }
    } catch (e) { activeUsers.delete(from); throw e }
    queue.push({ user: from, task })
    runQueue()
  }

  // Konteks lengkap untuk modul fitur (modul/<folder>/) dan penangkap balasan unduhan.
  const ctx = { sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd, send, reply, react, submit, cutNotice }

  if (cmd.startsWith('.')) log(`📩 ${cmd} dari ${from}${isGroup ? ' (grup)' : ' (pribadi)'}${isOwner ? ' [owner]' : ''}`)

  // AFK: cabut AFK pengirim & balas kalau orang AFK di-tag (tidak menghalangi perintah di bawah)
  rememberPushName(msg)
  if (cmd !== '.afk') {
    await afkOnMessage({ msg, m, jid, reply, canSpeak: () => !isGroup || loadConf().groups.includes(jid) })
      .catch((e) => log(`⚠️ AFK: ${String(e.message).split('\n')[0]}`))
  }

  if (isGroup) {
    const conf = loadConf()
    const aktif = conf.groups.includes(jid)
    if (cmd === '.aktif' || cmd === '.nonaktif') {
      if (!isOwner) return aktif ? reply('❌ Khusus owner.') : undefined
      if (cmd === '.aktif') {
        if (aktif) return reply('ℹ️ Bot sudah aktif di grup ini.')
        conf.groups.push(jid); saveConf(conf)
        log(`✅ Grup diaktifkan: ${jid}`)
        return reply('✅ Bot diaktifkan di grup ini.')
      }
      if (!aktif) return reply('ℹ️ Bot memang belum aktif di grup ini.')
      conf.groups = conf.groups.filter((g) => g !== jid); saveConf(conf)
      log(`🛑 Grup dinonaktifkan: ${jid}`)
      return reply('✅ Bot dinonaktifkan di grup ini.')
    }
    if (!aktif) return

    // .antilink (modul/_inti/keamanan.js): link dari member biasa dihapus tanpa balasan
    if (await antilinkGuard(sock, msg, { jid, from, text, isOwner, conf })) return
  } else if (cmd === '.aktif' || cmd === '.nonaktif') {
    return reply('ℹ️ Perintah ini hanya dapat digunakan di dalam grup.')
  }

  // Hook modul (XP level, jawaban .tebakkata, dll.). Sampai sini hanya kalau grup aktif atau chat pribadi.
  if (await modHooks({ sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd, send, reply })) return

  // Balasan angka untuk pilihan .daftar (gender), .slot (bansos), .gacha (1x/10x), .jualorgan (verifikasi). Sebelum penangkap angka .play.
  if (!cmd.startsWith('.') && gamePending.size) {
    const gKey = `${jid}|${from}|${m.extendedTextMessage?.contextInfo?.stanzaId || ''}`
    if (gamePending.has(gKey)) return playerReply({ sock, msg, m, jid, isGroup, isOwner, from, text, first, arg, cmd, send, reply }, gKey)
  }

  // Balasan angka/pilihan untuk opsi unduhan, .sauce, .nndsearch dan .play (modul/unduh/kit.js). true = pesan sudah dipakai.
  if (modApi.unduh && await modApi.unduh.pending(ctx)) return
  if (modApi.stiker && await modApi.stiker.pending(ctx)) return // balasan audio .smix / .smixd

  // Perintah fitur dari folder modul/<fitur>/index.js (stiker, konversi, unduh, grup, dll.). Dijalankan langsung dengan konteks lengkap;
  // galat dibiarkan naik ke pemanggil handle() seperti perintah inti.
  if (DIRECT_CMDS.has(cmd)) {
    if (GROUP_CMDS.includes(cmd) && !isGroup) return reply(GROUP_ONLY_TEXT)
    return DIRECT_CMDS.get(cmd).run(ctx)
  }

  // .menu / .menu <kategori> / .menu semua / .menu rahasia (owner)
  if (cmd === '.menu' || cmd === '.help') {
    // Tentukan siapa yang di-tag (pengirim perintah)
    let senderJid = (msg.key.participant || jid).replace(/:\d+@/, '@')
    if (senderJid.endsWith('@g.us')) senderJid = (sock.user?.lid || sock.user?.id || '').replace(/:\d+@/, '@')
    const tag = senderJid ? `@${num(senderJid)}` : 'kamu'
    const mentions = senderJid ? [senderJid] : []

    const catArg = arg.toLowerCase().replace(/[^a-z]/g, '')
    let menuText
    let withImage = false
    if (!catArg) {
      menuText = buildMenu(tag)
      withImage = true
    } else if (catArg === 'semua' || catArg === 'all' || catArg === 'lengkap' || catArg === 'full') {
      menuText = buildMenuFull(tag)
      withImage = true
    } else if (catArg === 'rahasia' && isOwner) {
      menuText = buildMenuRahasia() // non-owner jatuh ke "kategori tidak dikenal" di bawah, jadi keberadaannya tidak terbongkar
    } else if (catArg === 'status' && isOwner) {
      menuText = buildMenuStatus() // sama: tersembunyi dari non-owner (modul/status)
    } else if (Object.prototype.hasOwnProperty.call(MENU_ALIASES, catArg)) {
      menuText = buildMenuCategory(MENU_ALIASES[catArg])
    } else {
      log(`📋 .menu kategori tidak dikenal: "${arg.slice(0, 40)}"`)
      return reply(`❌ Kategori "${arg.slice(0, 30)}" tidak dikenal.\n\nKategori yang ada:\n${MENU_CATEGORY_LIST}\n\nKetik *.menu* untuk melihat daftarnya.`)
    }

    const imgPath = withImage ? MENU_IMAGE_CANDIDATES.find((p) => fs.existsSync(p)) : null
    if (imgPath) {
      if (menuText.length <= 1000) {
        return send({ image: fs.readFileSync(imgPath), caption: menuText, mentions }, { quoted: msg })
      }
      await send({ image: fs.readFileSync(imgPath), caption: `🌟 ${BOT_NAME}` }, { quoted: msg })
      return send({ text: menuText, mentions }, { quoted: msg })
    }
    return send({ text: menuText, mentions }, { quoted: msg })
  }

  // ===== Pemain: .daftar .profile/.profil .setbio .wallet .transferwallet .topsultan .slot .vasektomi .jualorgan .tambahwallet .kurangiwallet .kirimbansos .settingslot .pinjol .bayarpinjol .daily .revive .topwallet .setredeem .redeem .tobat (+ perintah modul) =====
  if (PLAYER_CMDS.has(cmd)) return playerCommand({ sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd, send, reply })

  // ===== Perintah grup =====
  if (GROUP_CMDS.includes(cmd) && !isGroup) return reply(GROUP_ONLY_TEXT)
}

// ===== Auth: pelacakan penulisan, backup, pemulihan =====
const AUTH_DIR = 'auth'
const AUTH_BACKUP_DIR = 'auth_backup'
const AUTH_BACKUP_KEEP = 5                    // jumlah backup yang disimpan
const AUTH_BACKUP_EVERY_MS = 5 * 60 * 1000    // seberapa sering bot MEMERIKSA apakah perlu backup
const AUTH_BACKUP_MIN_GAP_MS = 25 * 60 * 1000 // jarak minimal antar backup (backup pertama tidak menunggu)
const DECRYPT_SUSPECT_MS = 15 * 60 * 1000     // gagal dekripsi terakhir belum diikuti pesan sukses: backup ditunda selama ini
const STUB_CIPHERTEXT = proto?.WebMessageInfo?.StubType?.CIPHERTEXT ?? 2

let authPending = 0 // penulisan auth (kunci sesi / creds) yang sedang berjalan
let currentSaveCreds = null
let connectionOpen = false
let lastDecryptFailAt = 0
let lastDecryptOkAt = 0 // pesan masuk terakhir yang berhasil dibaca
const decryptFails = []

// Log Baileys (warn ke atas) ke baileys.log, supaya error dekripsi/sesi terlihat
let baileysLogger
try {
  try { if (fs.statSync('baileys.log').size > 5 * 1024 * 1024) fs.renameSync('baileys.log', 'baileys.log.old') } catch {}
  baileysLogger = pino({ level: 'warn' }, pino.destination({ dest: 'baileys.log', sync: true }))
} catch { baileysLogger = pino({ level: 'silent' }) }

// Tunggu sampai tidak ada penulisan auth yang berjalan (dan tenang sebentar)
async function flushAuth(maxMs = 8000) {
  const t0 = Date.now()
  let quiet = 0
  while (Date.now() - t0 < maxMs) {
    if (authPending === 0) { if (++quiet >= 3) return true } else quiet = 0
    await sleep(100)
  }
  return false
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// 'missing' | 'corrupt' | 'ok' — hanya memeriksa apakah creds.json bisa dibaca
function credsFileState(dir) {
  let raw
  try { raw = fs.readFileSync(path.join(dir, 'creds.json'), 'utf8') } catch { return 'missing' }
  try { JSON.parse(raw); return 'ok' } catch { return 'corrupt' }
}
// Backup hanya dianggap sah kalau creds-nya sudah tertaut ke akun
function credsLinked(dir) {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8'))
    return !!(c && (c.me || c.account || c.registered))
  } catch { return false }
}
function backupNames() {
  try {
    return fs.readdirSync(AUTH_BACKUP_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^auth-\d{8}-\d{6}$/.test(d.name))
      .map((d) => d.name).sort()
  } catch { return [] }
}

function backupAuth(reason) {
  try {
    if (!fs.existsSync(AUTH_DIR) || !credsLinked(AUTH_DIR)) return false
    if (authPending > 0) return false
    // Sesi dianggap mencurigakan hanya kalau gagal dekripsi terakhir BELUM diikuti pesan yang berhasil dibaca.
    // (Setelah pairing baru, gagal dekripsi dari kontak yang belum punya sesi itu wajar.)
    if (lastDecryptFailAt > lastDecryptOkAt && Date.now() - lastDecryptFailAt < DECRYPT_SUSPECT_MS) {
      if (canNotify('backup-skip', 30 * 60 * 1000)) log('⏳ Backup auth ditunda: belum ada pesan yang berhasil dibaca sejak gagal dekripsi terakhir. Dicoba lagi nanti.')
      return false
    }
    const names = backupNames()
    if (names.length) {
      const newest = path.join(AUTH_BACKUP_DIR, names[names.length - 1])
      if (Date.now() - fs.statSync(newest).mtimeMs < AUTH_BACKUP_MIN_GAP_MS) return false
    }
    fs.mkdirSync(AUTH_BACKUP_DIR, { recursive: true })
    for (const f of fs.readdirSync(AUTH_BACKUP_DIR)) {
      if (f.startsWith('.tmp-')) fs.rmSync(path.join(AUTH_BACKUP_DIR, f), { recursive: true, force: true })
    }
    const name = `auth-${stamp()}`
    const tmp = path.join(AUTH_BACKUP_DIR, `.tmp-${name}`)
    fs.cpSync(AUTH_DIR, tmp, { recursive: true })
    fs.renameSync(tmp, path.join(AUTH_BACKUP_DIR, name))
    const all = backupNames()
    for (const old of all.slice(0, Math.max(0, all.length - AUTH_BACKUP_KEEP))) {
      fs.rmSync(path.join(AUTH_BACKUP_DIR, old), { recursive: true, force: true })
    }
    log(`💾 Backup auth tersimpan (${reason}): ${name}`)
    return true
  } catch (e) { log('⚠️ Backup auth gagal:', e.message); return false }
}

// nth = 1 berarti backup sah yang paling baru. Folder auth lama disimpan sebagai auth_rusak-*
function restoreAuthFromBackup(nth = 1) {
  const valid = backupNames().reverse().filter((n) => credsLinked(path.join(AUTH_BACKUP_DIR, n)))
  const pick = valid[nth - 1]
  if (!pick) return null
  if (fs.existsSync(AUTH_DIR)) fs.renameSync(AUTH_DIR, `auth_rusak-${stamp()}`)
  fs.cpSync(path.join(AUTH_BACKUP_DIR, pick), AUTH_DIR, { recursive: true })
  try {
    const olds = fs.readdirSync('.').filter((f) => /^auth_rusak-\d{8}-\d{6}$/.test(f)).sort()
    for (const o of olds.slice(0, Math.max(0, olds.length - 2))) fs.rmSync(o, { recursive: true, force: true })
  } catch {}
  return pick
}

function noteDecryptFail(msg) {
  const now = Date.now()
  lastDecryptFailAt = now
  decryptFails.push(now)
  while (decryptFails.length && now - decryptFails[0] > 5 * 60 * 1000) decryptFails.shift()
  const who = num(msg.key.participant || msg.key.remoteJid)
  const reason = String((msg.messageStubParameters || [])[0] || '').split('\n')[0].slice(0, 80)
  if (canNotify(`dec:${who}`, 60000)) {
    log(`🔓 Pesan dari ${who} gagal didekripsi${reason ? ` (${reason})` : ''}. Biasanya WhatsApp mengirim ulang otomatis.`)
  }
  if (decryptFails.length >= 5 && lastDecryptOkAt < decryptFails[0] && canNotify('dec-burst', 30 * 60 * 1000)) {
    log('🚨 Banyak pesan gagal didekripsi dalam 5 menit dan belum ada satu pun yang berhasil dibaca: sesi enkripsi kemungkinan rusak. Cek baileys.log: kalau ada "Buffer timeout reached", penyebabnya sinkronisasi awal yang macet, bukan sesi rusak. Kalau tidak ada, tutup bot (Ctrl+C), jalankan: node restore-auth.js, lalu nyalakan lagi.')
  }
}

// ===== Koneksi =====
const seen = new Set()
let currentSock = null
let shuttingDown = false
let retryCount = 0

// Cara login saat bot belum tertaut: 'qr' atau 'kode'. Bisa dipaksa lewat variabel LOGIN_MODE di start.bat
let loginMode = null
async function chooseLoginMode() {
  const env = String(process.env.LOGIN_MODE || '').trim().toLowerCase()
  let mode = env === 'qr' || env === 'kode' ? env : null
  if (!mode && !process.stdin.isTTY) mode = 'kode'
  if (!mode) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    rl.on('SIGINT', () => shutdown('SIGINT'))
    const ask = (q) => new Promise((r) => rl.question(q, r))
    console.log('\nPilih cara login:\n  1. Kode pairing\n  2. QR code')
    while (!mode) {
      const a = (await ask('Ketik 1 atau 2 lalu Enter: ')).trim()
      if (a === '1') mode = 'kode'
      else if (a === '2') mode = 'qr'
    }
    rl.close()
  }
  if (mode === 'qr' && !qrTerminal) {
    console.log('⚠️ Paket qrcode-terminal belum terpasang (jalankan: npm install qrcode-terminal). Memakai kode pairing.')
    mode = 'kode'
  }
  return mode
}

// Menyambung ulang tanpa berhenti: kalau start() gagal, dicoba lagi (jeda naik sampai 30 dtk)
let reconnecting = false
async function reconnectLoop() {
  if (reconnecting) return
  reconnecting = true
  try {
    while (!shuttingDown) {
      retryCount++
      const wait = Math.min(30000, 2000 * retryCount)
      log(`🔄 Menyambung ulang dalam ${wait / 1000} dtk (percobaan ${retryCount})...`)
      await sleep(wait)
      if (shuttingDown) return
      await flushAuth(3000) // jangan baca auth selagi soket lama masih menulis
      try {
        const old = currentSock
        if (old) {
          try { old.ev.removeAllListeners('messages.upsert'); old.ev.removeAllListeners('connection.update') } catch {}
          try { old.end(undefined) } catch {}
        }
        await start()
        return
      } catch (e) { log('❌ Gagal reconnect:', e.message) }
    }
  } finally { reconnecting = false }
}

async function start() {
  // creds.json terpotong (bot mati saat menulis) -> pulihkan dari backup terbaru yang sah
  if (credsFileState(AUTH_DIR) === 'corrupt') {
    log('⚠️ creds.json rusak (kemungkinan bot mati saat menulis). Memulihkan dari backup...')
    try {
      const pick = restoreAuthFromBackup(1)
      log(pick ? `✅ Auth dipulihkan dari ${pick}. Folder lama disimpan sebagai auth_rusak-*.` : '⚠️ Tidak ada backup yang sah. Pairing ulang diperlukan.')
    } catch (e) { log('❌ Pemulihan auth gagal:', e.message) }
  }
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  // Lacak penulisan kunci sesi supaya shutdown dan backup menunggu sampai tuntas
  if (state.keys && typeof state.keys.set === 'function') {
    const rawKeysSet = state.keys.set.bind(state.keys)
    state.keys.set = async (data) => { authPending++; try { return await rawKeysSet(data) } finally { authPending-- } }
  }
  const saveCredsTracked = async () => { authPending++; try { await saveCreds() } finally { authPending-- } }
  currentSaveCreds = saveCredsTracked
  const { version } = await fetchLatestBaileysVersion()
  const logger = baileysLogger

  // creds.account terisi setelah berhasil tertaut, baik lewat QR maupun kode
  const needLogin = !state.creds.registered && !state.creds.account
  if (needLogin) {
    if (!loginMode) loginMode = await chooseLoginMode()
    // Sisa percobaan kode pairing yang tidak selesai menghalangi QR
    if (loginMode === 'qr') { delete state.creds.me; delete state.creds.pairingCode }
  }

  const sock = makeWASocket({
    version,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    logger,
    browser: ['Ubuntu', 'Chrome', '120.0.0'],
    keepAliveIntervalMs: 20000,
    connectTimeoutMs: 45000,
    defaultQueryTimeoutMs: 60000,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    // PENTING (Baileys 7.0.0-rc.9): kalau shouldSyncHistoryMessage tidak diisi, bawaannya menjadi
    // () => !!syncFullHistory, yaitu MENOLAK SEMUA sinkronisasi (termasuk INITIAL_BOOTSTRAP) saat
    // syncFullHistory false. Akibatnya pemetaan LID dan data peserta grup tidak terisi
    // ("No session found" untuk peserta @lid) dan sinkronisasi awal macet sampai timeout
    // ("Buffer timeout reached, auto-flushing"), lalu pesan masuk tidak terbaca.
    // Di sini hanya riwayat penuh (FULL) yang ditolak, sama seperti bawaan Baileys yang benar.
    shouldSyncHistoryMessage: ({ syncType } = {}) => syncType !== (proto?.HistorySync?.HistorySyncType?.FULL ?? 2),
    msgRetryCounterCache,
    getMessage: async (key) => (key && key.id ? sentCache.get(key.id) : undefined),
  })
  currentSock = sock

  const origSend = sock.sendMessage.bind(sock)
  sock.sendMessage = async (jid, content, opts) => {
    const hasMedia = !!(content && (content.sticker || content.image || content.video || content.audio || content.document))
    if (hasMedia) await refreshSessions(sock, jid)
    const sent = await origSend(jid, content, opts)
    if (sent && sent.key && sent.key.id && sent.message) cacheSent(sent.key.id, sent.message)
    return sent
  }

  if (needLogin && loginMode === 'kode') {
    await new Promise((r) => setTimeout(r, 3000))
    const code = await sock.requestPairingCode(PHONE)
    console.log('\n🔑 Kode pairing Anda:', code, '\n')
    console.log('Buka WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon\n')
  }

  sock.ev.on('creds.update', () => { saveCredsTracked().catch((e) => log('⚠️ Gagal menyimpan creds:', e.message)) })

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && needLogin && loginMode === 'qr') {
      console.log('\n📷 Pindai QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat\n')
      qrTerminal.generate(qr, { small: true })
    }
    if (connection === 'open') {
      retryCount = 0; connectionOpen = true
      log(`✅ ${BOT_NAME} terhubung.`)
      setTimeout(() => { if (connectionOpen && !shuttingDown) backupAuth('setelah terhubung') }, 2 * 60 * 1000).unref()
      return
    }
    if (connection !== 'close' || shuttingDown) return
    connectionOpen = false
    try { sock.ev.removeAllListeners('messages.upsert'); sock.ev.removeAllListeners('connection.update') } catch {}
    const code = lastDisconnect?.error?.output?.statusCode
    if (code === DisconnectReason.loggedOut) {
      log('🔒 Logged out. Hapus auth, jalankan ulang.')
      fs.rmSync(AUTH_DIR, { recursive: true, force: true }); fs.rmSync(AUTH_BACKUP_DIR, { recursive: true, force: true }); clearTmp(); releaseLock(); process.exit(1)
    } else if (code === DisconnectReason.connectionReplaced) {
      log('⚠️ Sesi dipakai proses lain. Tutup jendela bot yang lain, jalankan ulang.'); releaseLock(); process.exit(1)
    } else {
      log(`⚠️ Koneksi terputus (${code ?? '?'}).`)
      reconnectLoop().catch((e) => log('❌ Reconnect:', e.message))
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    const isRecent = (x) => Math.floor(Date.now() / 1000) - tsOf(x) <= 60
    if (DEBUG || (type !== 'notify' && messages.length > 5)) log(`📨 ${type}: ${messages.length} pesan`)
    for (const msg of messages) {
      if (!msg.message && msg.messageStubType === STUB_CIPHERTEXT && msg.key.remoteJid !== 'status@broadcast') noteDecryptFail(msg)
      else if (msg.message && type === 'notify' && !msg.key.fromMe && msg.key.remoteJid !== 'status@broadcast') lastDecryptOkAt = Date.now()
      if (!msg.message) continue
      if (msg.key.remoteJid === 'status@broadcast') {
        // Status kontak: ditangani modul/status (semua bawaan nonaktif). Bukan pesan perintah, jadi tidak lanjut ke handle().
        if (modApi.status && (type === 'notify' || isRecent(msg))) {
          try { modApi.status.onStatus(sock, msg) } catch (e) { log(`⚠️ Modul status: ${String(e.message).split('\n')[0]}`) }
        }
        continue
      }
      if (type !== 'notify' && !isRecent(msg)) continue
      const id = msg.key.id
      if (seen.has(id)) continue
      seen.add(id)
      if (seen.size > 500) seen.delete(seen.values().next().value)
      if (DEBUG) log(`🔎 ${msg.key.remoteJid} fromMe=${msg.key.fromMe} isi=${Object.keys(msg.message).join(',')}`)
      const k = msg.key
      const ids = [k.participant, k.participantAlt, k.remoteJid, k.remoteJidAlt]
      const realOwner = !!k.fromMe || ids.some((j) => j && OWNER_IDS.includes(num(j)))
      const isOwner = realOwner || isTestOwnerJids(ids)
      if (isOwner && !k.fromMe) learnAliases(ids, realOwner)

      // Nomor yang di-blacklist diabaikan total (owner tidak pernah terkena)
      if (!isOwner && isBlacklisted(ids)) {
        const who = num(k.participant || k.remoteJid)
        if (canNotify(`bl:${who}`, 60000)) log(`🚫 Pesan dari nomor blacklist diabaikan: ${who}`)
        continue
      }

      rememberIncomingSticker(msg)
      handle(sock, msg, isOwner).catch((e) => log('❌ Error:', e.message))
    }
  })

  // .antitlp (modul/_inti/keamanan.js): tolak telepon dan video call masuk
  sock.ev.on('call', (calls) => antiTeleponOnCall(sock, calls).catch((e) => log(`⚠️ .antitlp: ${e.message}`)))

  sock.ev.on('group-participants.update', (update) => {
    welcomeMembers(sock, update).catch((e) => log('❌ Sambutan:', e.message))
  })
}

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  log(`🛑 Bot dihentikan (${signal}). Menyimpan auth, jangan tutup jendela dulu...`)
  for (const mod of MODS) { try { mod.flush?.() } catch (e) { log(`⚠️ Modul ${mod.name} (flush): ${String(e.message).split('\n')[0]}`) } }
  const wasOpen = connectionOpen
  try {
    if (RESET_AUTH_ON_EXIT && currentSock) {
      await Promise.race([Promise.resolve(currentSock.logout()).catch(() => {}), sleep(5000)])
      fs.rmSync(AUTH_DIR, { recursive: true, force: true })
      fs.rmSync(AUTH_BACKUP_DIR, { recursive: true, force: true })
    } else if (currentSock) {
      await sleep(500); try { currentSock.end(undefined) } catch {}
      let ok = await flushAuth(8000)
      if (currentSaveCreds) await Promise.race([currentSaveCreds().catch(() => {}), sleep(3000)])
      ok = (await flushAuth(3000)) && ok
      if (ok && wasOpen) backupAuth('saat dimatikan')
      log(ok ? '✅ Auth tersimpan, aman ditutup.' : '⚠️ Penyimpanan auth belum tuntas (batas waktu), data sesi mungkin tidak lengkap.')
    }
  } catch (e) { log('⚠️ Gagal cleanup:', e.message) }
  clearTmp(); releaseLock(); process.exit(0)
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => shutdown(sig))
process.on('exit', releaseLock)
process.on('unhandledRejection', (e) => log('⚠️ Unhandled:', (e && e.message) || e))
process.on('uncaughtException', (e) => log('⚠️ Uncaught:', (e && e.message) || e))

acquireLock()
fs.mkdirSync('tmp', { recursive: true })
clearTmp()
setInterval(cleanOldTmp, 10 * 60 * 1000).unref()
setInterval(cacheSweep, CACHE_SWEEP_EVERY_MS).unref()
setInterval(() => { if (connectionOpen && !shuttingDown) backupAuth('berkala') }, AUTH_BACKUP_EVERY_MS).unref()
start().catch((e) => { log('❌ Gagal mulai:', e.message); releaseLock(); process.exit(1) })

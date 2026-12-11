// modul/_inti/unduh.js — mesin unduhan: yt-dlp/gallery-dl, .play, platform, Niconico, .sauce, Spotify, catatan .del.
// Di-require langsung oleh virgobot.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const BATAS = core.PENGATURAN.v // pengaturan.ini
const { ALLOWED_HOSTS, DL_TIMEOUT_MS, MAX_AUDIO_MB, MAX_VIDEO_MB, SAUCENAO_API_KEY, execFileP, fs, log, path } = core
// ===== Unduhan =====
function isAllowedUrl(url, extraHosts = []) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    return [...ALLOWED_HOSTS, ...extraHosts].some((d) => host === d || host.endsWith('.' + d))
  } catch { return false }
}

function findUrl(arg, m) {
  const q = m.extendedTextMessage?.contextInfo?.quotedMessage
  const qText = q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || ''
  const re = /https?:\/\/\S+/i
  const hit = arg.match(re) || qText.match(re)
  return hit ? hit[0].replace(/[)\]>.,;!?]+$/, '') : null
}

// Pengaman daftar/profil: hanya link SATU video atau postingan yang boleh diunduh.
// YouTube: playlist, channel (@nama, /channel, /c, /user), halaman pencarian, dan daftar lain ditolak.
// TikTok, Instagram, X/Twitter: halaman profil dan daftar (tag, media, likes, pencarian) ditolak.
// Link video YouTube yang membawa &list=... tetap boleh (hanya videonya yang diunduh, bukan playlist-nya).
const YT_LIST_MSG = '❌ Playlist, channel, atau halaman daftar video YouTube tidak bisa diunduh. Kirim link satu video saja.'
const hostIs = (h, d) => h === d || h.endsWith('.' + d)
function isYoutubeHostUrl(url) {
  try {
    const h = new URL(url).hostname.toLowerCase()
    return h === 'youtu.be' || hostIs(h, 'youtube.com')
  } catch { return false }
}
function isYoutubeSingleVideoUrl(url) {
  try {
    const u = new URL(url)
    const h = u.hostname.toLowerCase()
    const okId = (x) => /^[\w-]{11}$/.test(x || '')
    if (h === 'youtu.be') return okId(u.pathname.split('/')[1])
    if (u.pathname === '/watch') return okId(u.searchParams.get('v'))
    const mm = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})(?:[/?#]|$)/)
    return !!mm
  } catch { return false }
}
const isYoutubeListUrl = (url) => isYoutubeHostUrl(url) && !isYoutubeSingleVideoUrl(url)

// Mengembalikan pesan penolakan kalau link adalah profil/daftar, atau '' kalau boleh
function listUrlMsg(url) {
  let u
  try { u = new URL(url) } catch { return '' }
  const h = u.hostname.toLowerCase()
  const p = u.pathname
  if (isYoutubeListUrl(url)) return YT_LIST_MSG
  if (hostIs(h, 'tiktok.com')) {
    // vm.tiktok.com / vt.tiktok.com adalah link pendek ke satu video
    const short = (h === 'vm.tiktok.com' || h === 'vt.tiktok.com') && p.replace(/\//g, '') !== ''
    const single = /^\/@[\w.-]+\/(?:video|photo)\/\d+/.test(p) || /^\/(?:v|t)\/[\w.-]+/.test(p) || /^\/embed\/(?:v2\/)?\d+/.test(p)
    if (!short && !single) return '❌ Profil atau halaman daftar video TikTok tidak bisa diunduh. Kirim link satu video saja.'
  } else if (hostIs(h, 'instagram.com')) {
    const single = /^\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/(?!audio(?:\/|$))[\w-]{5,}/.test(p) ||
      /^\/stories\/(?:highlights\/\d+|[\w.]+\/\d+)/.test(p) || /^\/(?:share|s)\/[\w=-]+/.test(p)
    if (!single) return '❌ Profil atau halaman daftar Instagram tidak bisa diunduh. Kirim link satu postingan, reel, atau story saja.'
  } else if (h === 'x.com' || h === 'twitter.com' || hostIs(h, 'x.com') || hostIs(h, 'twitter.com')) {
    const single = /^\/(?:\w+|i(?:\/web)?)\/status(?:es)?\/\d+/.test(p) || /^\/i\/(?:broadcasts|spaces)\/\w+/.test(p)
    if (!single) return '❌ Profil atau halaman daftar X/Twitter tidak bisa diunduh. Kirim link satu postingan saja.'
  } else if (hostIs(h, 'nicovideo.jp') || h === 'nico.ms') {
    // Hanya video biasa (sm/nm/so/angka) dan Shorts (/shorts/ss<angka>). Mylist, seri, profil, tag, dan siaran langsung (lv) ditolak.
    const single = h === 'nico.ms' ? /^\/(?:sm|nm|so)?\d+/.test(p) : /^\/(?:watch\/(?:sm|nm|so)?|shorts\/(?:ss|sm|nm|so)?)\d+/.test(p)
    if (!single) return '❌ Mylist, seri, profil, atau halaman daftar Niconico tidak bisa diunduh. Kirim link satu video saja.'
  } else if (core.isPinterestHost(url)) {
    // Hanya satu pin (pinterest.com/pin/<id>) atau link pendek pin.it/<kode>. Board, profil, dan pencarian ditolak.
    const short = hostIs(h, 'pin.it') && /^\/[\w-]{3,}\/?$/.test(p)
    if (!short && !core.pinterestPinId(url)) return '❌ Board, profil, atau halaman pencarian Pinterest tidak bisa diunduh. Kirim link satu pin saja.'
  }
  return ''
}
function assertNotListUrl(url) {
  const msg = listUrlMsg(url)
  if (msg) {
    log(`🚫 Link profil/daftar ditolak: ${url}`)
    throw new Error(msg.replace(/^❌ /, ''))
  }
}

// Log persen unduhan yt-dlp di terminal (tiap kelipatan 10%, plus 100%). Tiap "bagian" (video, audio) punya hitungan sendiri.
function makeProgressLogger(label) {
  let buf = ''
  let parts = 0 // jumlah bagian yang diunduh (mis. video + audio = 2)
  let part = 0 // bagian yang sedang diunduh
  let lastStep = -1
  const handle = (line) => {
    let m
    if ((m = line.match(/Downloading (\d+) format\(s\)/))) { parts = Number(m[1]); return }
    if (/^\[download\] Destination:/.test(line)) { part++; lastStep = -1; return }
    if ((m = line.match(/^\[download\]\s+(\d+(?:\.\d+)?)%(?:\s+of\s+~?\s*(\S+))?(?:.*?\bat\s+(\S+))?(?:.*?\bETA\s+(\S+))?/))) {
      const pct = Math.min(100, Math.floor(Number(m[1])))
      const step = pct >= 100 ? 100 : Math.floor(pct / 10) * 10
      if (step <= lastStep) return
      lastStep = step
      const bagian = parts > 1 ? ` bagian ${Math.max(part, 1)}/${parts}` : ''
      const size = m[2] ? ` dari ${m[2]}` : ''
      const speed = m[3] && !/^unknown$/i.test(m[3]) ? ` | ${m[3]}` : ''
      const eta = m[4] && !/^unknown$/i.test(m[4]) && pct < 100 ? ` | ETA ${m[4]}` : ''
      log(`⬇️ ${label} unduh${bagian}: ${pct}%${size}${speed}${eta}`)
      return
    }
    if (/^\[Merger\]/.test(line)) log(`🔗 ${label} menggabungkan video dan audio`)
    else if (/^\[ExtractAudio\]/.test(line)) log(`🎵 ${label} mengonversi ke MP3`)
  }
  return (chunk) => {
    buf += chunk.toString()
    const lines = buf.split(/\r\n|\n|\r/)
    buf = lines.pop()
    for (const line of lines) handle(line)
  }
}

// Alasan galat yang sebenarnya dari yt-dlp (baris "ERROR:" terakhir di stderr).
// e.message hanya berisi "Command failed: yt-dlp ..." tanpa alasan.
function ytdlpWhy(e) {
  const lines = String(e?.stderr || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const hit = [...lines].reverse().find((l) => /^ERROR:/i.test(l))
  return (hit || lines[lines.length - 1] || String(e?.message || '').split('\n')[0]).slice(0, 300)
}

// Cookies untuk yt-dlp selain YouTube: memakai file GDL_COOKIES yang sama dengan gallery-dl
// (satu cookies.txt format Netscape berisi semua situs: IG, FB, Niconico, dst).
// Yang dipakai adalah salinan per unduhan (copyPath), karena yt-dlp menulis ulang file cookies
// saat selesai dan beberapa unduhan bisa berjalan bersamaan.

// Domain cookies untuk sebuah link (link pendek dipetakan ke domain aslinya)
function cookieDomainOf(url) {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    if (h === 'nico.ms') return 'nicovideo.jp'
    return h.split('.').slice(-2).join('.')
  } catch { return '' }
}
// Baca cookies.txt (Netscape). Baris "#HttpOnly_" tetap cookie sah; baris komentar lain dilewati.
function readCookieFile() {
  if (!GDL_COOKIES) return { ok: false, why: 'GDL_COOKIES belum diisi', items: [] }
  if (!fs.existsSync(GDL_COOKIES)) return { ok: false, why: `file tidak ditemukan: ${GDL_COOKIES}`, items: [] }
  try {
    const items = []
    for (const raw of fs.readFileSync(GDL_COOKIES, 'utf8').split(/\r?\n/)) {
      const line = raw.replace(/^#HttpOnly_/, '')
      if (!line.trim() || line.startsWith('#')) continue
      const f = line.split('\t')
      if (f.length >= 7) items.push({ domain: f[0].replace(/^\./, '').toLowerCase(), name: f[5], value: f.slice(6).join('\t').trim() })
    }
    return { ok: true, items }
  } catch (e) { return { ok: false, why: `gagal dibaca: ${String(e.message).split('\n')[0]}`, items: [] } }
}
const cookieHasDomain = (items, d) => !!d && items.some((c) => c.domain === d || c.domain.endsWith('.' + d))
// Catat status cookies di log: terdeteksi atau tidak
function logCookieStatus(url) {
  const r = readCookieFile()
  const d = cookieDomainOf(url)
  const nm = GDL_COOKIES ? path.basename(GDL_COOKIES) : 'cookies.txt'
  if (!r.ok) log(`🍪 Cookies tidak terdeteksi (${r.why}), lanjut tanpa login: ${d}`)
  else if (cookieHasDomain(r.items, d)) log(`🍪 Cookies terdeteksi (${nm}, ada cookies ${d})`)
  else log(`🍪 Cookies terdeteksi (${nm}), tapi tidak ada cookies untuk ${d}, lanjut tanpa login`)
  return r
}
function ytdlpCookieArgs(url, copyPath) {
  if (isYoutubeUrl(url)) return []
  logCookieStatus(url)
  if (!GDL_COOKIES) return []
  try { fs.copyFileSync(GDL_COOKIES, copyPath); return ['--cookies', copyPath] }
  catch (e) { log(`⚠️ Cookies untuk yt-dlp dilewati: ${String(e.message).split('\n')[0]}`); return [] }
}

// ===== Niconico =====
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, '') } catch { return '' } }
const isNicoUrl = (url) => { const h = hostOf(url); return hostIs(h, 'nicovideo.jp') || h === 'nico.ms' }
// Format yt-dlp untuk situs yang tingginya selalu dibatasi 720p (tanpa cadangan tanpa batas) dan memilih H.264 dulu
const CAPPED_FMT = `bv*[height<=?${BATAS.tinggi_maks_niconico}]+ba/b[height<=?${BATAS.tinggi_maks_niconico}]`
const CAPPED_SORT = `res:${BATAS.tinggi_maks_niconico},vcodec:h264,acodec:aac`

// ===== Penyesuaian video untuk WhatsApp =====
// WhatsApp menolak video dengan pesan "This video isn't available because something is wrong with the file"
// kalau isinya bukan H.264 + AAC di MP4, pikselnya bukan 8-bit yuv420p, dimensinya ganjil, atau indeks (moov)
// tidak di awal berkas. IG/TikTok/FB/X kadang menyajikan HEVC/VP9/AV1, jadi semua video unduhan dicek dulu
// dan diubah seperlunya (tanpa ubah video kalau sudah aman).
// WA_MAX_HEIGHT = batas penyusutan saat video HARUS di-encode ulang: yang tertinggi dari tiga pengaturan tinggi_maks_* (bawaan 1080)
const OTHER_MAX_HEIGHT = BATAS.tinggi_maks_platform_lain // batas "kualitas tinggi" untuk IG/TikTok/FB/X (bawaan 1080)
const WA_MAX_HEIGHT = Math.max(BATAS.tinggi_maks_youtube, BATAS.tinggi_maks_niconico, OTHER_MAX_HEIGHT)
const WA_MAX_WIDTH = Math.round(WA_MAX_HEIGHT * 16 / 9 / 2) * 2 // 1080 -> 1920

// true kalau 'moov' (indeks MP4) ada sebelum 'mdat' (isi video) = faststart.
// Atom MP4 dibaca berurutan (ftyp -> moov/mdat), jadi tidak perlu membaca seluruh berkas.
function moovAtFront(file) {
  try {
    const size = fs.statSync(file).size
    const fd = fs.openSync(file, 'r')
    try {
      let pos = 0
      for (let i = 0; i < 64 && pos + 8 <= size; i++) {
        const head = Buffer.alloc(16)
        const n = fs.readSync(fd, head, 0, 16, pos)
        if (n < 8) return false
        let atomSize = head.readUInt32BE(0)
        const type = head.toString('latin1', 4, 8)
        if (atomSize === 1) {
          if (n < 16) return false
          atomSize = Number(head.readBigUInt64BE(8))
        } else if (atomSize === 0) {
          atomSize = size - pos
        }
        if (type === 'moov') return true
        if (type === 'mdat') return false
        if (atomSize < 8) return false
        pos += atomSize
      }
      return false
    } finally { fs.closeSync(fd) }
  } catch { return false }
}

async function probeWaVideo(file) {
  const { stdout } = await execFileP('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height', '-of', 'json', file,
  ])
  const j = JSON.parse(stdout)
  const streams = Array.isArray(j.streams) ? j.streams : []
  const v = streams.find((s) => s.codec_type === 'video')
  const a = streams.find((s) => s.codec_type === 'audio')
  if (!v) return { ok: false, v: null, a, vOk: false, aOk: false, fast: false }
  const vOk = v.codec_name === 'h264' && (v.pix_fmt === 'yuv420p' || v.pix_fmt === 'yuvj420p') &&
    Number(v.width) > 0 && Number(v.height) > 0 && Number(v.width) % 2 === 0 && Number(v.height) % 2 === 0
  const aOk = !a || a.codec_name === 'aac'
  const fast = moovAtFront(file)
  return { ok: vOk && aOk && fast, v, a, vOk, aOk, fast }
}

// Ubah video di tempat agar bisa diputar WhatsApp. Mode paling ringan dipilih:
// sudah H.264/AAC hanya kurang faststart -> remux (tanpa encode ulang), audio saja yang salah -> audio di-encode,
// video salah -> encode H.264 ulang. Mengembalikan true kalau berkas diubah.
async function ensureWhatsAppVideo(file, tag = 'video') {
  let p
  try { p = await probeWaVideo(file) }
  catch (e) {
    log(`⚠️ ${tag}: ffprobe gagal (${String(e.message).split('\n')[0]}), video dikirim apa adanya`)
    return false
  }
  if (p.ok) return false
  const why = [
    !p.vOk && `video ${p.v?.codec_name || '?'}/${p.v?.pix_fmt || '?'} ${p.v?.width || '?'}x${p.v?.height || '?'}`,
    !p.aOk && `audio ${p.a?.codec_name || '?'}`,
    !p.fast && 'moov di akhir',
  ].filter(Boolean).join(', ')
  log(`🎞️ ${tag}: menyesuaikan video untuk WhatsApp (${why})`)
  const out = `${file}.wa.mp4`
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v:0', '-map', '0:a:0?']
  if (p.vOk) args.push('-c:v', 'copy')
  else {
    const vf = `scale='min(${WA_MAX_WIDTH},iw)':'min(${WA_MAX_HEIGHT},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`
    args.push('-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high')
  }
  if (p.a) args.push(...(p.aOk ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2']))
  args.push('-movflags', '+faststart', out)
  try {
    await execFileP('ffmpeg', args)
    if (!fs.existsSync(out) || fs.statSync(out).size < 1024) throw new Error('hasil ffmpeg kosong')
    fs.rmSync(file, { force: true })
    fs.renameSync(out, file)
    log(`✅ ${tag}: video sekarang H.264/AAC + faststart, aman untuk WhatsApp`)
    return true
  } catch (e) {
    fs.rmSync(out, { force: true })
    log(`⚠️ ${tag}: gagal menyesuaikan video (${String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200)}), video dikirim apa adanya`)
    return false
  }
}

async function downloadVideo(url, outFile) {
  assertNotListUrl(url)
  const key = core.cacheKey('video_wa_hq', core.normUrlKey(url))
  if (core.cacheLookup(key, outFile, 'video unduhan')) return
  const label = outFile.replace(/^tmp\//, '').replace(/\.mp4$/, '')
  const yt = isYoutubeUrl(url)
  const capped = isNicoUrl(url) // Niconico: selalu maksimal 720p
  // YouTube: pengaturan lama tidak diubah. Platform lain (IG, TikTok, FB, X): ambil kualitas terbaik sampai 1080p
  // (bukan lagi 720p), utamakan H.264/AAC agar tidak perlu encode ulang, dengan cadangan tanpa batas tinggi.
  // Postingan berisi banyak item (carousel) dianggap playlist oleh yt-dlp, jadi hanya item pertama yang diambil.
  const fmt = capped ? CAPPED_FMT : yt ? `bv*[height<=${BATAS.tinggi_maks_youtube}]+ba/b[height<=${BATAS.tinggi_maks_youtube}]`
    : `bv*[height<=?${OTHER_MAX_HEIGHT}]+ba/b[height<=?${OTHER_MAX_HEIGHT}]/bv*+ba/b`
  const sort = capped ? CAPPED_SORT : yt ? '' : `res:${OTHER_MAX_HEIGHT},vcodec:h264,acodec:aac`
  const cookieFile = `${outFile}.cookies.txt`
  try {
    await execFileP('yt-dlp', [
      '--newline', '--no-playlist', ...(yt ? [] : ['--playlist-items', '1']), '--merge-output-format', 'mp4',
      '-f', fmt, ...(sort ? ['-S', sort] : []), ...ytdlpCookieArgs(url, cookieFile),
      '--max-filesize', `${MAX_VIDEO_MB}M`, '-o', outFile, url,
    ], { timeout: DL_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, onStdout: makeProgressLogger(label) })
  } catch (e) {
    // Pinterest: yt-dlp gagal (atau tidak terpasang) -> coba ambil mp4/HLS langsung dari halaman pin.
    // Kalau cadangan ikut gagal, galat asli yt-dlp yang dilempar (dipakai gallery-dl dan platformErrorText).
    if (!core.isPinterestHost(url) || e.killed) throw e
    log(`📌 yt-dlp gagal (${ytdlpWhy(e)}), mencoba ambil video langsung dari halaman pin`)
    try { await core.downloadPinterestVideoDirect(url, outFile); log('✅ Video pin diambil langsung dari halaman') }
    catch (err) { fs.rmSync(outFile, { force: true }); log(`⚠️ Ambil langsung gagal: ${String(err.message).split('\n')[0]}`); throw e }
  } finally { fs.rmSync(cookieFile, { force: true }) }
  await ensureWhatsAppVideo(outFile, label)
  core.cacheStore(key, outFile, 'video unduhan')
}
async function downloadAudio(url, prefix) {
  assertNotListUrl(url)
  const out = `tmp/${prefix}.mp3`
  const key = core.cacheKey('audio', core.normUrlKey(url))
  if (core.cacheLookup(key, out, 'audio unduhan')) return out
  const yt = isYoutubeUrl(url)
  const cookieFile = `tmp/${prefix}.cookies.txt`
  try {
    await execFileP('yt-dlp', [
      '--newline', '--no-playlist', ...(yt ? [] : ['--playlist-items', '1']), '-x', '--audio-format', 'mp3', '--audio-quality', '0',
      ...ytdlpCookieArgs(url, cookieFile),
      '--max-filesize', `${MAX_AUDIO_MB}M`, '-o', `tmp/${prefix}.%(ext)s`, url,
    ], { timeout: DL_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, onStdout: makeProgressLogger(prefix) })
  } finally { fs.rmSync(cookieFile, { force: true }) }
  core.cacheStore(key, out, 'audio unduhan')
  return out
}
async function extractAudio(input, output) {
  await execFileP('ffmpeg', ['-y', '-i', input, '-vn', '-acodec', 'libmp3lame', '-q:a', '2', output])
}

// ===== Unduhan foto / story (gallery-dl) =====
// Cadangan kalau yt-dlp gagal: postingan foto, carousel, dan story.
// Perlu: pip install gallery-dl. Untuk story IG, isi GDL_COOKIES di start.bat (jalur file cookies.txt).
const GDL_HOSTS = ['instagram.com', 'x.com', 'twitter.com', 'tiktok.com', 'facebook.com', 'fb.watch', 'pinterest.com']
// Tanda kutip di sekitar jalur dibuang: `set GDL_COOKIES="C:\...\cookies.txt"` di file .bat membuat tanda kutipnya ikut masuk ke nilai variabel.
const GDL_COOKIES = (process.env.GDL_COOKIES || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim()
const GDL_MAX_ITEMS = BATAS.galeri_maks_item
const MAX_PHOTO_MB = BATAS.foto_maks_mb
const GDL_IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp']
const GDL_VID_EXT = ['.mp4']

// Hanya jika yt-dlp keluar dengan galat biasa (bukan terlalu besar / waktu habis / yt-dlp tidak ada)
function canTryGalleryDl(url, e) {
  if (!e || typeof e.code !== 'number' || e.killed) return false
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    return GDL_HOSTS.some((d) => host === d || host.endsWith('.' + d))
  } catch { return false }
}

// Link bagikan Facebook (facebook.com/share/...) hanyalah pengarah; gallery-dl butuh alamat aslinya.
async function resolveFbShare(url) {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    if (!(host === 'facebook.com' || host.endsWith('.facebook.com')) || !u.pathname.startsWith('/share/')) return url
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) })
    const final = res.url
    try { await res.body?.cancel() } catch {}
    if (final && final !== url && isAllowedUrl(final)) { log('🔗 link bagikan FB diikuti ke alamat asli'); return final }
  } catch (e) { log(`⚠️ Gagal mengikuti link bagikan FB: ${String(e.message).split('\n')[0]}`) }
  return url
}

// story.php / permalink.php diubah ke format <id>/posts/<story_fbid> untuk gallery-dl
function fixFbStoryUrl(url) {
  try {
    const u = new URL(url)
    if (!/(^|\.)facebook\.com$/i.test(u.hostname)) return url
    if (!/^\/(story|permalink)\.php$/.test(u.pathname)) return url
    const story = u.searchParams.get('story_fbid')
    const id = u.searchParams.get('id')
    if (!story || !/^\d+$/.test(id || '')) return url
    return `https://www.facebook.com/${id}/posts/${encodeURIComponent(story)}`
  } catch { return url }
}

async function downloadGalleryMedia(url, dirName) {
  url = fixFbStoryUrl(await resolveFbShare(url))
  const dir = `tmp/${dirName}`
  fs.mkdirSync(dir, { recursive: true })
  const args = ['-q', '-D', dir, '--range', `1-${GDL_MAX_ITEMS}`]
  if (GDL_COOKIES) args.push('--cookies', GDL_COOKIES)
  args.push(url)
  let lastErr = null
  try {
    await execFileP('gallery-dl', args, { timeout: DL_TIMEOUT_MS })
  } catch (e) {
    if (e.code === 'ENOENT' || e.killed) throw e
    lastErr = e // tetap cek apakah ada file yang sempat terunduh
  }
  const names = fs.readdirSync(dir)
  // Video dari gallery-dl juga bisa HEVC/VP9 (mis. IG/FB), jadi disamakan dulu agar bisa diputar WhatsApp.
  for (const name of names) {
    if (GDL_VID_EXT.includes(name.slice(name.lastIndexOf('.')).toLowerCase())) {
      await ensureWhatsAppVideo(`${dir}/${name}`, name)
    }
  }
  const files = names
    .map((name) => {
      const p = `${dir}/${name}`
      const st = fs.statSync(p)
      const i = name.lastIndexOf('.')
      return { name, path: p, ext: i >= 0 ? name.slice(i).toLowerCase() : '', size: st.size, mtime: st.mtimeMs }
    })
    .filter((f) => GDL_IMG_EXT.includes(f.ext) || GDL_VID_EXT.includes(f.ext))
    .sort((a, b) => a.mtime - b.mtime || a.name.localeCompare(b.name))
  if (!files.length) {
    const detail = String(lastErr?.stderr || '').trim().split('\n').pop() || 'tanpa keterangan'
    throw new Error(`tidak ada media (${detail})`)
  }
  return files
}

async function sendGalleryMedia(url, dirName, deliver) {
  const files = await downloadGalleryMedia(url, dirName)
  const items = files.filter((f) => {
    const mb = f.size / 1048576
    const ok = GDL_VID_EXT.includes(f.ext) ? mb <= MAX_VIDEO_MB : mb <= MAX_PHOTO_MB
    if (!ok) log(`⚠️ gallery-dl: ${f.name} dilewati, terlalu besar (${mb.toFixed(1)} MB)`)
    return ok
  })
  if (!items.length) throw new Error('semua media terlalu besar')
  let sent = 0
  for (let i = 0; i < items.length; i++) {
    const f = items[i]
    const nomor = items.length > 1 ? ` (${i + 1}/${items.length})` : ''
    try {
      if (GDL_VID_EXT.includes(f.ext)) {
        const info = await core.probeVideoInfo(f.path)
        const caption =
          `📥 *Video selesai*${nomor}\n` +
          `📺 Resolusi: ${info.width || '?'}×${info.height || '?'}\n` +
          `📦 Ukuran: ${(f.size / 1048576).toFixed(2)} MB`
        await deliver({ video: fs.readFileSync(f.path), mimetype: 'video/mp4', caption })
      } else {
        const caption = `📥 *Foto selesai*${nomor}\n📦 Ukuran: ${(f.size / 1048576).toFixed(2)} MB`
        await deliver({ image: fs.readFileSync(f.path), caption })
      }
      sent++
    } catch (e) { log(`⚠️ gallery-dl: gagal kirim ${f.name}: ${e.message.split('\n')[0]}`) }
  }
  if (!sent) throw new Error('semua media gagal dikirim')
  return sent
}

// true = media sudah terkirim. false = tidak berlaku / gagal (alasan dicatat di log terminal),
// pemanggil lanjut ke pesan galat aslinya.
async function tryGalleryFallback(url, e, dirName, deliver) {
  if (!canTryGalleryDl(url, e)) return false
  log(`🖼️ yt-dlp gagal (${ytdlpWhy(e)}), mencoba gallery-dl (${GDL_COOKIES ? 'dengan cookies' : 'TANPA cookies'}): ${url}`)
  try {
    const n = await sendGalleryMedia(url, dirName, deliver)
    log(`✅ gallery-dl selesai: ${n} media`)
    return true
  } catch (err) {
    const why = err.code === 'ENOENT' ? 'gallery-dl belum terpasang (jalankan: pip install gallery-dl)'
      : err.killed ? 'waktu unduh habis'
      : err.message.split('\n')[0]
    log(`⚠️ gallery-dl gagal: ${why}`)
    return false
  }
}

// ===== Helper .play =====
const PLAY_WAIT_MS = BATAS.tunggu_pilihan_play_detik * 1000
const PLAY_MAX_RESULTS = 10
const PLAY_MAX_MIN = BATAS.lagu_maks_menit
const playPending = new Map() // `${chat}|${pengirim}` -> { items, timer }

const trunc = (str, n) => (str.length > n ? str.slice(0, n - 1) + '…' : str)
function fmtDur(sec) {
  const t = Math.round(sec)
  const h = Math.floor(t / 3600); const mnt = Math.floor((t % 3600) / 60); const d = t % 60
  const two = (x) => String(x).padStart(2, '0')
  return h ? `${h}:${two(mnt)}:${two(d)}` : `${mnt}:${two(d)}`
}
function isYoutubeUrl(url) {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
    return h === 'youtube.com' || h === 'music.youtube.com' || h === 'youtu.be'
  } catch { return false }
}
function clearPlay(key) {
  const old = playPending.get(key)
  if (old) { clearTimeout(old.timer); playPending.delete(key) }
}

function parseSongLines(stdout) {
  const items = []; const seen = new Set()
  for (const line of String(stdout).split('\n')) {
    const t = line.trim()
    if (!t || t[0] !== '{') continue
    let j
    try { j = JSON.parse(t) } catch { continue }
    const id = String(j.id || '')
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue
    if (j.live_status === 'is_live' || j.live_status === 'is_upcoming') continue
    seen.add(id)
    const dur = Number(j.duration)
    items.push({
      id, url: '',
      title: String(j.title || 'Tanpa judul'),
      artist: String(j.channel || j.uploader || j.artist || ''),
      duration: dur > 0 ? Math.round(dur) : 0,
    })
    if (items.length >= PLAY_MAX_RESULTS) break
  }
  return items
}

// Cari di YouTube Music dulu (bagian lagu), kalau gagal/kosong pakai pencarian YouTube biasa
async function searchSongs(query) {
  const base = ['--flat-playlist', '--dump-json', '--no-warnings', '--playlist-items', `1-${PLAY_MAX_RESULTS}`]
  const tries = [
    ['YT Music', `https://music.youtube.com/search?q=${encodeURIComponent(query)}#songs`],
    ['YouTube', `ytsearch${PLAY_MAX_RESULTS}:${query}`],
  ]
  let failed = 0
  for (const [name, target] of tries) {
    try {
      const { stdout } = await execFileP('yt-dlp', [...base, target], { timeout: 45000, maxBuffer: 16 * 1024 * 1024 })
      const items = parseSongLines(stdout)
      if (items.length) { log(`✅ .play ${name}: ${items.length} hasil`); return items }
      log(`ℹ️ .play ${name}: hasil kosong`)
    } catch (e) {
      failed++
      log(`⚠️ .play ${name} gagal: ${String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200)}`)
    }
  }
  if (failed === tries.length) throw new Error('pencarian gagal, coba lagi nanti')
  return []
}

// Sampul lagu untuk .play: thumbnail YT Music (dibesarkan dulu), lalu thumbnail YouTube dari id video.
function ytIdFromUrl(url) {
  try {
    const u = new URL(url)
    const h = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
    let id = ''
    if (h === 'youtu.be') id = u.pathname.split('/')[1] || ''
    else if (u.pathname === '/watch') id = u.searchParams.get('v') || ''
    else { const mm = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/); if (mm) id = mm[1] }
    return /^[\w-]{11}$/.test(id) ? id : ''
  } catch { return '' }
}
async function fetchSongCover(item) {
  try {
    const id = item.id || ytIdFromUrl(item.url || '')
    const urls = []
    if (item.thumb) {
      const big = item.thumb.replace(/=w\d+-h\d+/, '=w544-h544')
      if (big !== item.thumb) urls.push(big)
      urls.push(item.thumb)
    }
    if (id) urls.push(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
    for (const u of urls) {
      try {
        const buf = await core.withTimeout(core.fetchImageBuffer(u), 10000, 'Ambil sampul')
        if (buf && buf.length > 1000) return buf
      } catch (e) { log(`⚠️ .play sampul gagal diambil: ${String(e.message).split('\n')[0]}`) }
    }
  } catch {}
  return null
}

// Pencarian .play lewat ytmusic-api (hasil YouTube Music: judul, artis, durasi).
// Kalau paket belum terpasang / gagal, memakai searchSongs() lama sebagai cadangan.
let ytmClient = null
let ytmInit = null
async function getYtmClient() {
  if (ytmClient) return ytmClient
  if (!ytmInit) {
    ytmInit = (async () => {
      const mod = await import('ytmusic-api') // import() jalan untuk paket ESM maupun CJS
      let YTMusic = mod.default
      if (YTMusic && typeof YTMusic !== 'function' && YTMusic.default) YTMusic = YTMusic.default
      if (typeof YTMusic !== 'function') YTMusic = mod.YTMusic
      if (typeof YTMusic !== 'function') throw new Error('kelas YTMusic tidak ditemukan di paket ytmusic-api')
      const c = new YTMusic()
      await c.initialize()
      return c
    })().catch((e) => { ytmInit = null; throw e })
  }
  ytmClient = await ytmInit
  return ytmClient
}

async function searchSongsYtm(query) {
  try {
    const client = await core.withTimeout(getYtmClient(), 30000, 'Memulai YT Music')
    const res = await core.withTimeout(client.searchSongs(query), 20000, 'Cari di YT Music')
    const items = []; const seen = new Set()
    for (const r of res || []) {
      const id = String(r?.videoId || '')
      if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue
      seen.add(id)
      const dur = Number(r.duration)
      const th = (Array.isArray(r.thumbnails) ? r.thumbnails : []).filter((t) => t?.url).sort((a, b) => (b.width || 0) - (a.width || 0))[0]
      items.push({
        id, url: '',
        title: String(r.name || 'Tanpa judul'),
        artist: String(r.artist?.name || ''),
        duration: dur > 0 ? Math.round(dur) : 0,
        thumb: th ? String(th.url) : '',
      })
      if (items.length >= PLAY_MAX_RESULTS) break
    }
    log(`✅ .play ytmusic-api: ${items.length} hasil`)
    return items
  } catch (e) {
    log(`⚠️ .play ytmusic-api gagal (${String(e.message).split('\n')[0].slice(0, 150)}), memakai pencarian lama`)
    return searchSongs(query)
  }
}

async function downloadMusic(target, prefix) {
  assertNotListUrl(target)
  const out = `tmp/${prefix}.mp3`
  const key = core.cacheKey('music', core.normUrlKey(target))
  if (core.cacheLookup(key, out, 'lagu .play')) return out
  await execFileP('yt-dlp', [
    '--no-playlist', '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '3',
    '--max-filesize', `${MAX_AUDIO_MB}M`, '-o', `tmp/${prefix}.%(ext)s`, target,
  ], { timeout: DL_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 })
  if (!fs.existsSync(out)) throw new Error('FILE_TIDAK_ADA')
  core.cacheStore(key, out, 'lagu .play')
  return out
}

function ytErrorText(e) {
  const s = `${e.stderr || ''} ${e.message || ''}`
  if (e.message === 'FILE_TIDAK_ADA') return 'lagu terlalu panjang/besar atau tidak bisa diunduh'
  if (e.killed || /ETIMEDOUT|timed out/i.test(s)) return 'waktu unduh habis, coba lagi'
  if (/ENOENT/.test(s)) return 'yt-dlp tidak ditemukan'
  if (/Sign in to confirm|not a bot/i.test(s)) return 'YouTube meminta verifikasi, coba lagi nanti'
  if (/age-restricted|confirm your age/i.test(s)) return 'lagu dibatasi umur'
  if (/unavailable|Private video|removed|not available|blocked/i.test(s)) return 'lagu tidak tersedia'
  return 'unduhan gagal'
}

function isImageDoc(d) {
  if (!d) return false
  const mime = String(d.mimetype || '').toLowerCase()
  return mime.startsWith('image/') && !mime.includes('svg')
}

function mimeExt(mime) {
  const s = String(mime || '').toLowerCase()
  if (s.includes('png')) return 'png'
  if (s.includes('webp')) return 'webp'
  if (s.includes('gif')) return 'gif'
  if (s.includes('bmp')) return 'bmp'
  return 'jpg'
}

// Dokumen yang dikirim dengan caption dibungkus documentWithCaptionMessage
const unwrapDoc = (m) => m?.documentWithCaptionMessage?.message || m

// Dokumen video atau GIF (diperlakukan sebagai video)
function isMotionDoc(d) {
  if (!d) return false
  const mime = String(d.mimetype || '').toLowerCase()
  return mime.startsWith('video/') || mime === 'image/gif' || /\.(mp4|mkv|mov|webm|avi|3gp|m4v|gif)$/i.test(d.fileName || '')
}

// Dokumen foto yang mimetype-nya umum (application/octet-stream) dikenali dari nama file
function asImageDoc(d) {
  if (isImageDoc(d)) return d.mimetype
  const ext = String(d?.fileName || '').match(/\.(jpe?g|png|webp|bmp)$/i)?.[1]
  return ext ? `image/${ext.toLowerCase()}` : null
}

function docMedia(target, d) {
  if (isMotionDoc(d)) return { target, isVideo: true, mime: d.mimetype, gif: /gif/i.test(`${d.mimetype} ${d.fileName}`) }
  const mime = asImageDoc(d)
  return mime ? { target, isVideo: false, mime } : null
}

function resolveMedia(msg, m) {
  const jid = msg.key.remoteJid
  const ctx = m.extendedTextMessage?.contextInfo
  const quoted = unwrapDoc(ctx?.quotedMessage)

  if (m.imageMessage) return { target: msg, isVideo: false, mime: m.imageMessage.mimetype }
  if (m.videoMessage) return { target: msg, isVideo: true, mime: m.videoMessage.mimetype, gif: !!m.videoMessage.gifPlayback }
  const ownDoc = docMedia(msg, m.documentMessage)
  if (ownDoc) return ownDoc

  if (quoted) {
    const target = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, message: quoted }
    if (quoted.imageMessage) return { target, isVideo: false, mime: quoted.imageMessage.mimetype }
    if (quoted.videoMessage) return { target, isVideo: true, mime: quoted.videoMessage.mimetype, gif: !!quoted.videoMessage.gifPlayback }
    const quotedDoc = docMedia(target, quoted.documentMessage)
    if (quotedDoc) return quotedDoc
  }
  return null
}

// ===== Helper unduhan platform =====
const PLATFORMS = {
  '.fb': { name: 'Facebook', domains: ['facebook.com', 'fb.watch'] },
  '.ig': { name: 'Instagram', domains: ['instagram.com'] },
  '.yt': { name: 'YouTube', domains: ['youtube.com', 'youtu.be'] },
  '.tt': { name: 'TikTok', domains: ['tiktok.com'] },
  '.x': { name: 'X/Twitter', domains: ['x.com', 'twitter.com'] },
  '.twitter': { name: 'X/Twitter', domains: ['x.com', 'twitter.com'] },
  '.nnd': { name: 'Niconico', domains: ['nicovideo.jp', 'nico.ms'] },
}
const DL_WAIT_MS = BATAS.tunggu_pilihan_dl_detik * 1000
const dlPending = new Map() // `${chat}|${pengirim}|${idPesanBot}` -> { url, msg, key, timer }
const dlAsking = new Set() // `${chat}|${pengirim}` yang pesan opsinya sedang dikirim

function isPlatformUrl(url, domains) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    return domains.some((d) => host === d || host.endsWith('.' + d))
  } catch { return false }
}
const hasDlPending = (base) => dlAsking.has(base) || [...dlPending.keys()].some((k) => k.startsWith(base + '|'))
function platformErrorText(e) {
  if (e.code === 'ENOENT' && /yt-dlp/.test(e.message)) return 'yt-dlp tidak ditemukan'
  if (e.code === 'ENOENT') return 'file terlalu besar atau tidak bisa diunduh'
  if (e.killed) return 'waktu unduh habis'
  if (/tidak bisa diunduh/.test(String(e.message))) return String(e.message).split('\n')[0] // penolakan link profil/daftar
  const why = ytdlpWhy(e)
  if (/not available in your (country|region)|geo.?(restrict|block)|region.?(lock|block)|in your country/i.test(why)) return 'video diblokir untuk wilayah ini (tidak tersedia di negara bot)'
  if (/premium|paid|purchas|payment|members?[- ]?only|membership|subscri/i.test(why)) return 'video khusus member/berbayar, tidak bisa diunduh'
  if (/delet|has been removed|no longer available|does not exist|not found|404|video unavailable/i.test(why)) return 'video sudah dihapus atau tidak tersedia'
  if (/log ?in|sign ?in|cookies?|rate-limit|empty media response|checkpoint/i.test(ytdlpWhy(e))) return 'platform meminta login atau membatasi permintaan, coba lagi nanti'
  return 'unduhan gagal, link mungkin privat atau tidak didukung'
}

// ===== Batch 2: .nndsearch & .sauce =====
function fmtWait(ms) {
  const s = Math.max(1, Math.ceil(ms / 1000))
  const mnt = Math.floor(s / 60); const d = s % 60
  return mnt ? `${mnt} mnt ${d} dtk` : `${d} dtk`
}
const oneLine = (str) => String(str ?? '').replace(/\s+/g, ' ').trim()

// ----- .nndsearch (Niconico Snapshot Search API v2, bukan pencarian yt-dlp) -----
const NND_SEARCH_URL = 'https://snapshot.search.nicovideo.jp/api/v2/snapshot/video/contents/search'
const NND_SEARCH_SHOW = 10 // jumlah hasil yang ditampilkan
const NND_SEARCH_FETCH = 40 // diambil lebih banyak dulu, disaring, baru 10 teratas dipakai
const NND_SHORT_MAX_SECONDS = BATAS.nnd_shorts_maks_detik // durasi <= ini dianggap Shorts dan disaring. Isi 0 untuk mematikan penyaringan Shorts
const NND_SEARCH_WAIT_MS = BATAS.tunggu_pilihan_nndsearch_detik * 1000
const nndSearchPending = new Map() // `${chat}|${pengirim}` -> { items, timer }
function clearNndSearch(key) {
  const old = nndSearchPending.get(key)
  if (old) { clearTimeout(old.timer); nndSearchPending.delete(key) }
}
// "Saring murah": hanya dari metadata, tanpa mengecek satu per satu lewat yt-dlp
function nndSearchKeep(it) {
  const id = String(it?.contentId || '')
  if (!/^[a-z]*\d+$/i.test(id)) return false // ID aneh
  if (/^so/i.test(id)) return false // so... = video channel/berbayar/khusus member
  if (!oneLine(it.title)) return false // judul kosong, biasanya video dihapus
  const len = Number(it.lengthSeconds)
  if (!Number.isFinite(len) || len <= 0) return false // durasi tidak valid, biasanya dihapus
  if (NND_SHORT_MAX_SECONDS > 0 && len <= NND_SHORT_MAX_SECONDS) return false // Shorts
  return true
}
async function searchNiconico(q) {
  const params = new URLSearchParams({
    q, targets: 'title,tags', fields: 'contentId,title,lengthSeconds',
    _sort: '-viewCounter', _limit: String(NND_SEARCH_FETCH), _context: 'virgobot',
  })
  let res
  try {
    res = await fetch(`${NND_SEARCH_URL}?${params}`, {
      headers: { 'User-Agent': 'VirgoBot', Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    })
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'server pencarian Niconico tidak menjawab (waktu habis)' : 'tidak bisa terhubung ke server pencarian Niconico')
  }
  let body = null
  try { body = await res.json() } catch {}
  const st = body?.meta?.status ?? res.status
  if (st === 503) throw new Error('pencarian Niconico sedang maintenance, coba lagi nanti')
  if (st === 429) throw new Error('pencarian Niconico membatasi permintaan, coba lagi nanti')
  if (st !== 200) throw new Error(`pencarian Niconico gagal (${st}${body?.meta?.errorMessage ? ': ' + String(body.meta.errorMessage).slice(0, 80) : ''})`)
  const data = Array.isArray(body?.data) ? body.data : []
  const seenIds = new Set()
  const kept = data.filter((it) => {
    if (!nndSearchKeep(it) || seenIds.has(it.contentId)) return false
    seenIds.add(it.contentId); return true
  })
  log(`🔎 Niconico: ${data.length} hasil API, ${kept.length} lolos saringan`)
  return kept.slice(0, NND_SEARCH_SHOW)
}

// ----- .sauce (trace.moe + SauceNAO) -----
const SAUCE_COOLDOWN_MS = BATAS.sauce_cooldown_menit * 60 * 1000 // per pengguna, global (semua chat pribadi dan grup)
const SAUCE_WAIT_MS = BATAS.tunggu_pilihan_sauce_detik * 1000
const SAUCE_MIN_TRACE = 90 // di bawah ini diberi peringatan
const SAUCE_MIN_NAO = 70
// ID database SauceNAO yang khusus konten dewasa (H-Magazines, H-Game CG, DoujinshiDB, FAKKU, H-Misc nhentai/e-hentai, H-Anime)
const SAUCE_ADULT_INDEXES = new Set([0, 2, 3, 16, 18, 22, 38])
const SAUCE_IMG_MAX_BYTES = 10 * 1024 * 1024 // gambar lebih besar dikompres dulu
const sauceCooldown = new Map() // nomor/LID pengirim -> waktu pencarian terakhir
const saucePending = new Map() // `${chat}|${pengirim}|${idPesanBot}` -> { found, msg, key, timer }
const sauceAsking = new Set()
const hasSaucePending = (base) => sauceAsking.has(base) || [...saucePending.keys()].some((k) => k.startsWith(base + '|'))
// Satu orang bisa muncul sebagai nomor (PN) di chat pribadi dan LID di grup, jadi semua variasi dicek dan dicatat bersama
function sauceCooldownLeft(ids) {
  let left = 0
  for (const id of ids) {
    const t = sauceCooldown.get(id)
    if (!t) continue
    const l = t + SAUCE_COOLDOWN_MS - Date.now()
    if (l > left) left = l
    else if (l <= 0) sauceCooldown.delete(id)
  }
  return left
}
function sauceCooldownMark(ids) {
  const now = Date.now()
  for (const id of ids) sauceCooldown.set(id, now)
  if (sauceCooldown.size > 2000) for (const [k, t] of sauceCooldown) if (now - t > SAUCE_COOLDOWN_MS) sauceCooldown.delete(k)
}
// Jaga-jaga: kalau teks galat entah bagaimana memuat API key, disamarkan sebelum masuk log/chat
const scrubSecret = (str) => {
  const t = String(str ?? '')
  return SAUCENAO_API_KEY ? t.split(SAUCENAO_API_KEY).join('***') : t
}

// Siapkan berkas untuk diunggah. Video/GIF dikecilkan (maks 10 dtk, 480px, tanpa suara) supaya aman dari batas ukuran trace.moe.
async function sauceBuildUpload(inF, prefix, found) {
  if (found.isVideo) {
    const outF = `tmp/${prefix}_up.mp4`
    await execFileP('ffmpeg', [
      '-y', '-i', inF, '-t', '10', '-an', '-vf', "scale='min(480,iw)':-2,fps=15",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outF,
    ])
    return { buf: fs.readFileSync(outF), name: 'clip.mp4', mime: 'video/mp4' }
  }
  const ext = mimeExt(found.mime)
  const raw = fs.readFileSync(inF)
  if (raw.length <= SAUCE_IMG_MAX_BYTES && (ext === 'jpg' || ext === 'png' || ext === 'gif')) {
    return { buf: raw, name: `image.${ext}`, mime: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` }
  }
  const outF = `tmp/${prefix}_up.jpg`
  await execFileP('ffmpeg', ['-y', '-i', inF, '-frames:v', '1', '-vf', "scale='min(2000,iw)':-2", '-q:v', '3', outF])
  return { buf: fs.readFileSync(outF), name: 'image.jpg', mime: 'image/jpeg' }
}

async function traceMoeSearch(up) {
  const form = new FormData()
  form.append('image', new Blob([up.buf], { type: up.mime }), up.name)
  let res
  try {
    res = await fetch('https://api.trace.moe/search?anilistInfo&cutBorders', {
      method: 'POST', body: form, headers: { 'User-Agent': 'VirgoBot' }, signal: AbortSignal.timeout(60000),
    })
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'trace.moe tidak menjawab (waktu habis)' : 'tidak bisa terhubung ke trace.moe')
  }
  let body = null
  try { body = await res.json() } catch {}
  if (res.status === 429) throw new Error('trace.moe membatasi permintaan, coba lagi nanti')
  if (res.status === 402) throw new Error('kuota trace.moe habis, coba lagi nanti')
  if (!res.ok || body?.error) throw new Error(`trace.moe: ${oneLine(body?.error || `HTTP ${res.status}`).slice(0, 120)}`)
  const r = body?.result?.[0]
  if (!r) throw new Error('trace.moe tidak menemukan hasil')
  return r
}
function traceMoeCaption(r) {
  const t = r.anilist?.title || {}
  const title = oneLine(t.english || t.romaji || t.native || r.filename || 'Judul tidak diketahui')
  const sim = (Number(r.similarity) || 0) * 100
  const epRaw = Array.isArray(r.episode) ? r.episode.join(', ') : r.episode
  const ep = epRaw === null || epRaw === undefined || epRaw === '' ? '-' : String(epRaw)
  const aid = typeof r.anilist === 'number' ? r.anilist : r.anilist?.id
  const lines = [
    `📺 *${title}*`,
    `🎞️ Episode: ${ep}`,
    `⏱️ Menit: ${fmtDur(r.at ?? r.from)}`,
    `🎯 Kemiripan: ${sim.toFixed(1)}%`,
    `🔗 ${aid ? `https://anilist.co/anime/${aid}` : 'Link tidak tersedia'}`,
  ]
  if (sim < SAUCE_MIN_TRACE) lines.push(`⚠️ Kemiripan rendah (di bawah ${SAUCE_MIN_TRACE}%), hasil ini kemungkinan bukan yang dicari.`)
  return { text: lines.join('\n'), sim, adult: r.anilist?.isAdult === true, thumb: r.image }
}

async function sauceNaoSearch(up, nsfwOk) {
  const form = new FormData()
  form.append('api_key', SAUCENAO_API_KEY) // di badan permintaan, bukan di URL, supaya tidak ikut tercetak di pesan galat
  form.append('output_type', '2')
  form.append('numres', '8')
  form.append('db', '999')
  form.append('hide', String(nsfwOk ? 0 : 3)) // .nsfw nonaktif: hanya hasil yang diperkirakan aman
  form.append('file', new Blob([up.buf], { type: up.mime }), up.name)
  let res
  try {
    res = await fetch('https://saucenao.com/search.php', {
      method: 'POST', body: form, headers: { 'User-Agent': 'VirgoBot' }, signal: AbortSignal.timeout(45000),
    })
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'SauceNAO tidak menjawab (waktu habis)' : 'tidak bisa terhubung ke SauceNAO')
  }
  let body = null
  try { body = await res.json() } catch {}
  if (res.status === 429) throw new Error('SauceNAO membatasi permintaan atau kuota harian habis, coba lagi nanti')
  if (res.status === 403) throw new Error('API key SauceNAO ditolak, minta owner memeriksa SAUCENAO_API_KEY')
  const hs = body?.header?.status
  if (!res.ok || typeof hs !== 'number') throw new Error(`SauceNAO gagal (HTTP ${res.status})`)
  if (hs > 0) throw new Error(`SauceNAO menolak permintaan (kode ${hs}${body.header.message ? ': ' + oneLine(body.header.message).slice(0, 100) : ''})`)
  if (hs < 0) throw new Error('server SauceNAO sedang bermasalah, coba lagi nanti')
  let list = Array.isArray(body.results) ? body.results : []
  let hidden = 0
  if (!nsfwOk) { // penyaring kedua di sisi bot: buang database khusus dewasa
    const before = list.length
    list = list.filter((r) => !SAUCE_ADULT_INDEXES.has(Number(r?.header?.index_id)))
    hidden = before - list.length
  }
  const best = list.reduce((a, b) => (!a || parseFloat(b?.header?.similarity) > parseFloat(a?.header?.similarity) ? b : a), null)
  return { best, hidden }
}
function sauceNaoCaption(r) {
  const d = r.data || {}
  const sim = parseFloat(r.header?.similarity) || 0
  const srcUrl = typeof d.source === 'string' && /^https?:\/\//i.test(d.source) ? d.source : null
  const link = (Array.isArray(d.ext_urls) && d.ext_urls[0]) || srcUrl
  const title = oneLine(d.title || d.jp_name || d.eng_name || (srcUrl ? '' : d.source) || d.material || r.header?.index_name || 'Judul tidak diketahui')
  const lines = [
    `🖼️ *${trunc(title, 150)}*`,
    `🎯 Kemiripan: ${sim.toFixed(1)}%`,
    `🔗 ${link || 'Link tidak tersedia'}`,
  ]
  if (sim < SAUCE_MIN_NAO) lines.push(`⚠️ Kemiripan rendah (di bawah ${SAUCE_MIN_NAO}%), hasil ini kemungkinan bukan yang dicari.`)
  return { text: lines.join('\n'), sim, thumb: r.header?.thumbnail }
}

// ===== .spotify =====
// Spotify tidak bisa diunduh langsung (DRM). Alurnya: baca judul + artis dari halaman link lagu, cari lagu yang sama
// di YouTube Music (searchSongsYtm), lalu unduh seperti .play.
const SPOTIFY_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const spotifyMetaCache = new Map() // id lagu -> { meta, at }
const SPOTIFY_META_TTL_MS = 60 * 60 * 1000
const decodeHtml = (t) => String(t ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const normTxt = (t) => String(t ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
function spotifyTrackId(url) {
  try {
    const u = new URL(url)
    if (u.hostname.toLowerCase().replace(/^www\./, '') !== 'open.spotify.com') return null
    const mm = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{22})(?:[/?#]|$)/)
    return mm ? mm[1] : null
  } catch { return null }
}
function metaTag(html, prop) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'))
  if (a) return decodeHtml(a[1])
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))
  return b ? decodeHtml(b[1]) : ''
}
const SPOTIFY_HEADERS = { 'User-Agent': SPOTIFY_UA, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' }
async function spotifyGet(url, asJson = false) {
  const res = await fetch(url, { headers: SPOTIFY_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(12000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return asJson ? res.json() : res.text()
}
// Cari objek lagu (punya daftar artists) di dalam data JSON halaman embed
function spotifyFindEntity(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 10) return null
  if (Array.isArray(node.artists) && node.artists.length && (typeof node.name === 'string' || typeof node.title === 'string') &&
      (typeof node.uri !== 'string' || node.uri.startsWith('spotify:track:'))) return node
  for (const v of Object.values(node)) { const r = spotifyFindEntity(v, depth + 1); if (r) return r }
  return null
}
async function spotifyViaEmbed(id) {
  const html = await spotifyGet(`https://open.spotify.com/embed/track/${id}`)
  const mm = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)
  if (!mm) throw new Error('data embed tidak ada')
  const ent = spotifyFindEntity(JSON.parse(mm[1]))
  if (!ent) throw new Error('data lagu tidak ada di embed')
  let dur = Number(ent.duration ?? ent.duration_ms ?? ent.durationMs) || 0
  if (dur > 10000) dur = Math.round(dur / 1000) // embed memberi milidetik
  return {
    title: String(ent.name || ent.title || '').trim(),
    artist: ent.artists.map((a) => String(a?.name || '').trim()).filter(Boolean).join(', '),
    duration: dur,
  }
}
async function spotifyViaPage(id) {
  const html = await spotifyGet(`https://open.spotify.com/track/${id}`)
  let title = ''; let artist = ''
  const tt = decodeHtml((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '')
  const tm = tt.match(/^(.+?) - (?:song|single)(?: and lyrics)? by (.+?) \| Spotify$/i)
  if (tm) { title = tm[1].trim(); artist = tm[2].trim() }
  if (!title) {
    title = metaTag(html, 'og:title').trim()
    artist = (metaTag(html, 'og:description').split(' · ')[0] || '').trim()
  }
  return { title, artist, duration: Number(metaTag(html, 'music:duration')) || 0 }
}
async function spotifyViaOembed(id) {
  const j = await spotifyGet(`https://open.spotify.com/oembed?url=${encodeURIComponent('https://open.spotify.com/track/' + id)}`, true)
  return { title: String(j?.title || '').trim(), artist: '', duration: 0 }
}
const isSpotifyUrl = (url) => { const h = hostOf(url); return h === 'open.spotify.com' || h === 'spotify.link' || h.endsWith('.spotify.link') || h === 'spoti.fi' }
async function spotifyResolve(rawUrl) {
  let url = rawUrl
  const h0 = hostOf(url)
  if (h0 === 'spotify.link' || h0.endsWith('.spotify.link') || h0 === 'spoti.fi') {
    try { url = (await fetch(url, { headers: { 'User-Agent': SPOTIFY_UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) })).url }
    catch { throw new Error('link pendek Spotify tidak bisa dibuka') }
  }
  if (hostOf(url) !== 'open.spotify.com') throw new Error('link harus dari Spotify (open.spotify.com atau spotify.link)')
  const id = spotifyTrackId(url)
  if (!id) throw new Error(/\/(playlist|album|artist|show|episode|user)\//.test(url) ? 'hanya link satu lagu (track) yang didukung, bukan playlist, album, artis, atau podcast' : 'link Spotify ini tidak dikenali sebagai lagu')
  const hit = spotifyMetaCache.get(id)
  if (hit && Date.now() - hit.at < SPOTIFY_META_TTL_MS) return hit.meta
  // Beberapa sumber dicoba berurutan. Halaman utama Spotify sering tidak memberi judul/artis ke bot,
  // sedangkan halaman embed dan oEmbed memang disediakan untuk dibaca program.
  const errs = []
  let got = null
  for (const [name, fn] of [['embed', spotifyViaEmbed], ['halaman', spotifyViaPage], ['oEmbed', spotifyViaOembed]]) {
    try {
      const r = await fn(id)
      if (r && r.title) { got = r; break }
      errs.push(`${name}: judul kosong`)
    } catch (e) { errs.push(`${name}: ${String(e.message).split('\n')[0].slice(0, 80)}`) }
  }
  if (!got) {
    log(`⚠️ .spotify semua sumber gagal -> ${errs.join(' | ')}`)
    throw new Error(`info lagu tidak terbaca dari Spotify (${errs.join('; ')})`)
  }
  if (errs.length) log(`ℹ️ .spotify berhasil lewat cadangan (sumber yang gagal: ${errs.join(' | ')})`)
  const meta = { id, title: got.title, artist: got.artist || '', duration: got.duration || 0 }
  spotifyMetaCache.set(id, { meta, at: Date.now() })
  if (spotifyMetaCache.size > 500) spotifyMetaCache.delete(spotifyMetaCache.keys().next().value)
  return meta
}
// Pilih hasil YouTube Music yang paling mirip dengan lagu Spotify (judul, artis, durasi). weak = kecocokan lemah.
function spotifyPick(items, meta) {
  const wantT = normTxt(meta.title); const wantA = normTxt((meta.artist || '').split(/[,&]/)[0])
  let best = items[0]; let bestScore = -1; let bestTitleOk = false
  for (const it of items.slice(0, 5)) {
    const t = normTxt(it.title); const a = normTxt(it.artist)
    const titleOk = !!wantT && (t.includes(wantT) || wantT.includes(t))
    let sc = titleOk ? 3 : 0
    if (wantA && a && (a.includes(wantA) || wantA.includes(a))) sc += 2
    if (meta.duration && it.duration) {
      const d = Math.abs(meta.duration - it.duration)
      if (d <= 5) sc += 2; else if (d <= 10) sc += 1
    }
    if (sc > bestScore) { best = it; bestScore = sc; bestTitleOk = titleOk }
  }
  return { item: best, weak: !bestTitleOk }
}

// ===== Catatan untuk .del (hanya di memori) =====
const DEL_MAX_RECORDS = 2000
const delRecords = new Map() // idPesanBot -> { jid, requester, key }
function recordResult(sent, jid, requester) {
  if (!sent?.key?.id) return
  delRecords.set(sent.key.id, { jid, requester, key: sent.key })
  if (delRecords.size > DEL_MAX_RECORDS) delRecords.delete(delRecords.keys().next().value)
}

return { isAllowedUrl, findUrl, listUrlMsg, ytdlpWhy, downloadVideo, downloadAudio, extractAudio, ensureWhatsAppVideo, MAX_PHOTO_MB, tryGalleryFallback, PLAY_WAIT_MS, PLAY_MAX_MIN, playPending, trunc, fmtDur, isYoutubeUrl, clearPlay, fetchSongCover, searchSongsYtm, downloadMusic, ytErrorText, mimeExt, unwrapDoc, resolveMedia, PLATFORMS, DL_WAIT_MS, dlPending, dlAsking, isPlatformUrl, hasDlPending, platformErrorText, fmtWait, oneLine, NND_SEARCH_WAIT_MS, nndSearchPending, clearNndSearch, searchNiconico, SAUCE_WAIT_MS, saucePending, sauceAsking, hasSaucePending, sauceCooldownLeft, sauceCooldownMark, scrubSecret, sauceBuildUpload, traceMoeSearch, traceMoeCaption, sauceNaoSearch, sauceNaoCaption, isSpotifyUrl, spotifyResolve, spotifyPick, delRecords, recordResult }
}

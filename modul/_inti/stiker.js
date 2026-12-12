// modul/_inti/stiker.js — mesin stiker: EXIF, konversi, encoder WebP, stiker suara, meme.
// Di-require langsung oleh virgobot.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const { FFMPEG_TIMEOUT_MS, FINAL_MAX_BYTES, Reader, SA_USE_SIDECAR, Writer, cmdTimeout, crypto, downloadMediaMessage, execFileP, fs, loadConf, log, pino, prepareWAMessageMedia, proto, secs, spawn, webpmux } = core
// ===== Patch protobuf stiker audio (encode) =====
// Atribusi: pendekatan menimpa proto.Message.encode untuk menyisipkan envelope field 134 (134 -> 1 -> 26 -> 26)
// mengacu pada coelhobugado/whatsapp-figurinhas-com-som (Gabriel Fonseca Silva, MIT), src/sound-sticker.ts.
// Kode di bawah ditulis sendiri dengan Writer Baileys. Lihat THIRD_PARTY_NOTICES.md.
const origEncode = proto.Message.encode
proto.Message.encode = function (message, writer) {
  const sticker = message && message.stickerMessage
  if (!sticker || !sticker.audioMessage) return origEncode.call(this, message, writer)

  const w = writer || Writer.create()
  const sw = proto.Message.StickerMessage.encode(sticker)
  sw.uint32((26 << 3) | 2).bytes(proto.Message.AudioMessage.encode(sticker.audioMessage).finish())
  const stickerBytes = sw.finish()

  const innerW = Writer.create()
  innerW.uint32((26 << 3) | 2).bytes(stickerBytes)

  const futureW = Writer.create()
  futureW.uint32((1 << 3) | 2).bytes(innerW.finish())

  w.uint32((134 << 3) | 2).bytes(futureW.finish())

  if (message.messageContextInfo && proto.MessageContextInfo) {
    w.uint32((35 << 3) | 2).bytes(proto.MessageContextInfo.encode(message.messageContextInfo).finish())
  }
  return w
}

// ===== Patch protobuf stiker audio (decode) =====
// Baileys 7 tidak men-decode field 134, jadi audioMessage hilang dari stiker masuk.
// Patch ini membaca field 134 secara manual (kebalikan dari patch encode di atas).

// Atribusi: ide membaca envelope 134 secara manual lewat patch proto.Message.decode, serta nama helper `fieldBytes`,
// mengacu pada coelhobugado/whatsapp-figurinhas-com-som (MIT), src/sound-sticker.ts. Implementasinya memakai Reader Baileys.
// Ambil isi field wire-type-2 pertama dengan nomor tertentu
function fieldBytes(buf, num) {
  const r = new Reader(buf)
  while (r.pos < r.len) {
    const tag = r.uint32()
    if (tag >>> 3 === num && (tag & 7) === 2) return r.bytes()
    r.skipType(tag & 7)
  }
  return null
}

// Layout audio sticker: 134 -> 1 -> 26 (sticker) -> 26 (audio)
function readAudioSticker(bytes) {
  const fut = fieldBytes(bytes, 134); if (!fut) return null
  const inner = fieldBytes(fut, 1); if (!inner) return null
  const stk = fieldBytes(inner, 26); if (!stk) return null
  const aud = fieldBytes(stk, 26); if (!aud) return null
  return { stk, aud }
}

const origDecode = proto.Message.decode
proto.Message.decode = function (input, length) {
  const reader = input instanceof Reader ? input : Reader.create(input)
  const start = reader.pos
  const msg = origDecode.call(this, reader, length)
  if (msg.stickerMessage?.audioMessage) return msg
  const end = length === undefined ? reader.len : start + length
  try {
    const found = readAudioSticker(reader.buf.subarray(start, end))
    if (found) {
      const sticker = proto.Message.StickerMessage.decode(found.stk)
      sticker.audioMessage = proto.Message.AudioMessage.decode(found.aud)
      msg.stickerMessage = sticker
    }
  } catch (e) {
    log(`⚠️ decode field 134 gagal: ${e.message}`)
  }
  return msg
}
const LINE = '═══════════════════════'
const THIN = '───────────────────────'

// Teks balasan .kontakowner. Ganti kalimat ini kalau mau.
const KONTAK_OWNER_TEXT = 'wa.me/6287872150555' +
  '\n\n🐞 *Lapor Bug / Error*\n' +
  'Apabila Anda menemukan bug atau error pada bot, silakan laporkan kepada owner dengan menyertakan:\n' +
  '1. Perintah yang digunakan\n' +
  '2. Jenis media yang dikirim (foto, video, GIF, stiker, atau dokumen)\n' +
  '3. Pesan error yang muncul, beserta tangkapan layar\n' +
  '4. Waktu kejadian\n' +
  'Terima kasih atas bantuan Anda.'

function wibNow() {
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (t) => parts.find((p) => p.type === t)?.value || ''
  return `${get('weekday')}, ${get('day')} ${get('month')} ${get('hour')}:${get('minute')}`
}

function parsePackArg(arg) {
  const conf = loadConf()
  const raw = String(arg || '').trim()
  if (!raw || !raw.includes('|')) return { pack: conf.pack, author: conf.author }
  const bar = raw.indexOf('|')
  const pack = raw.slice(0, bar).trim().slice(0, 40)
  const author = raw.slice(bar + 1).trim().slice(0, 40)
  if (!pack || !author) return null
  return { pack, author }
}
const PACK_USAGE = 'Pack khusus: *<perintah> <nama pack>|<author>*\nContoh: .s Stiker Lucu|Budi\nKedua sisi wajib diisi. Tanpa tanda |, pack dari pengaturan yang dipakai.'

// ===== EXIF & konversi =====
async function addExif(file, pack, author, emoji = '🤖', soundSha = null) {
  const img = new webpmux.Image()
  await img.load(file)
  const json = {
    'sticker-pack-id': `bot.${Date.now()}`,
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: [emoji],
  }
  if (soundSha) json['sound-sha256'] = soundSha
  const head = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00,
    0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ])
  const body = Buffer.from(JSON.stringify(json), 'utf8')
  head.writeUIntLE(body.length, 14, 4)
  img.exif = Buffer.concat([head, body])
  await img.save(file)
}

const VF = 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
const makeVF = (size) =>
  `scale=${size}:${size}:force_original_aspect_ratio=decrease,` +
  `format=rgba,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`

async function toStickerImage(input, output, vf = VF) {
  await execFileP('ffmpeg', [
    '-y', '-i', input, '-vf', vf,
    '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '75',
    '-loop', '0', '-preset', 'default', '-an', output,
  ])
}

// ===== Helper fitur .sbs / .toimg / .togif =====
const SBS_VF = 'scale=512:512,setsar=1,format=rgba'
// Versi 1:1 dari makeVF (untuk .sbsd / .sbsad yang menurunkan resolusi demi fps)
const makeVFSbs = (size) => `scale=${size}:${size},setsar=1,format=rgba`
// Potong tengah sampai 1:1, tanpa melar dan tanpa pita
const makeVFCrop = (size) =>
  `scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size},setsar=1,format=rgba`
const SC_VF = makeVFCrop(512)

// Cek apakah buffer WebP berisi animasi (flag animasi di header VP8X)
function isAnimatedWebp(buf) {
  return !!buf && buf.length > 21 &&
    buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP' &&
    buf.slice(12, 16).toString() === 'VP8X' && (buf[20] & 0x02) !== 0
}

// node-webpmux 3.x: getFrameData() wajib didahului Image.initLib() (sekali saja)
let webpmuxLibReady = null
function initWebpmuxLib() {
  if (!webpmuxLibReady) {
    webpmuxLibReady = Promise.resolve(typeof webpmux.Image.initLib === 'function' ? webpmux.Image.initLib() : null)
      .catch((e) => { webpmuxLibReady = null; throw e })
  }
  return webpmuxLibReady
}

// Frame pertama WebP animasi -> PNG tanpa ffmpeg-baca-animasi dan tanpa pustaka wasm (memakai parseAnimatedWebp)
async function animatedWebpFirstFramePng(buf, output) {
  const { width, height, frames } = parseAnimatedWebp(buf)
  const f = frames[0]
  const frameF = `${output}.f0.webp`
  const rawF = `${output}.f0.rgba`
  try {
    fs.writeFileSync(frameF, f.file)
    const { stdout } = await execFileP(
      'ffmpeg', ['-v', 'error', '-i', frameF, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
    )
    if (stdout.length !== f.w * f.h * 4) throw new Error('frame stiker rusak')
    const canvas = Buffer.alloc(width * height * 4)
    drawFrame(canvas, width, height, f, stdout)
    fs.writeFileSync(rawF, canvas)
    await execFileP('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', rawF, '-frames:v', '1', output])
  } finally {
    fs.rmSync(frameF, { force: true })
    fs.rmSync(rawF, { force: true })
  }
}

// WebP -> PNG. Stiker statis: ffmpeg. Stiker animasi (ffmpeg tidak bisa membacanya): frame pertama lewat pembaca sendiri,
// cadangan terakhir node-webpmux (dengan initLib).
async function webpToPng(input, output) {
  try {
    await execFileP('ffmpeg', ['-y', '-i', input, '-frames:v', '1', output])
    if (fs.existsSync(output) && fs.statSync(output).size > 0) return
  } catch {}
  let firstErr = null
  try {
    const buf = fs.readFileSync(input)
    if (isAnimatedWebp(buf)) {
      await animatedWebpFirstFramePng(buf, output)
      if (fs.existsSync(output) && fs.statSync(output).size > 0) return
    }
  } catch (e) { firstErr = e; log(`⚠️ webpToPng: baca frame sendiri gagal (${String(e.message).split('\n')[0]}), coba node-webpmux`) }
  await initWebpmuxLib()
  const img = new webpmux.Image()
  await img.load(input)
  const firstF = `${output}.first.webp`
  fs.writeFileSync(firstF, await img.getFrameData(0))
  await execFileP('ffmpeg', ['-y', '-i', firstF, '-frames:v', '1', output])
  fs.rmSync(firstF, { force: true })
}

// ===== Helper .togif: baca frame WebP animasi langsung dari file =====
function webpChunks(buf, start, end) {
  const out = []
  let p = start
  while (p + 8 <= end) {
    const type = buf.toString('ascii', p, p + 4)
    const size = buf.readUInt32LE(p + 4)
    if (p + 8 + size > end) break
    out.push({ type, data: buf.subarray(p + 8, p + 8 + size) })
    p += 8 + size + (size & 1)
  }
  return out
}

function webpChunk(type, data) {
  const head = Buffer.alloc(8)
  head.write(type, 0, 'ascii')
  head.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, data, Buffer.alloc(data.length & 1)])
}

function parseAnimatedWebp(buf) {
  let width = 0, height = 0
  const frames = []
  for (const c of webpChunks(buf, 12, buf.length)) {
    if (c.type === 'VP8X') {
      width = c.data.readUIntLE(4, 3) + 1
      height = c.data.readUIntLE(7, 3) + 1
    } else if (c.type === 'ANMF') {
      const d = c.data
      const f = {
        x: d.readUIntLE(0, 3) * 2, y: d.readUIntLE(3, 3) * 2,
        w: d.readUIntLE(6, 3) + 1, h: d.readUIntLE(9, 3) + 1,
        delay: d.readUIntLE(12, 3) || 100,
        blend: (d[15] & 0x02) === 0, dispose: (d[15] & 0x01) !== 0,
      }
      // Bungkus ulang satu frame menjadi file WebP biasa (tidak bergerak)
      const parts = webpChunks(d, 16, d.length).filter((p) => ['ALPH', 'VP8 ', 'VP8L'].includes(p.type))
      const body = parts.map((p) => webpChunk(p.type, p.data))
      if (parts.some((p) => p.type === 'ALPH')) {
        const x = Buffer.alloc(10)
        x[0] = 0x10
        x.writeUIntLE(f.w - 1, 4, 3)
        x.writeUIntLE(f.h - 1, 7, 3)
        body.unshift(webpChunk('VP8X', x))
      }
      f.file = webpChunk('RIFF', Buffer.concat([Buffer.from('WEBP'), ...body]))
      frames.push(f)
    }
  }
  if (!width || !height || !frames.length) throw new Error('frame stiker tidak terbaca')
  return { width, height, frames }
}

// Tempel satu frame (RGBA) ke kanvas
function drawFrame(canvas, width, height, f, px) {
  for (let row = 0; row < f.h && f.y + row < height; row++) {
    for (let col = 0; col < f.w && f.x + col < width; col++) {
      const s = (row * f.w + col) * 4
      const d = ((f.y + row) * width + f.x + col) * 4
      const a = px[s + 3]
      if (!f.blend || a === 255) { px.copy(canvas, d, s, s + 4); continue }
      if (a === 0) continue
      const back = canvas[d + 3] * (255 - a) / 255
      const total = a + back
      for (let k = 0; k < 3; k++) canvas[d + k] = Math.round((px[s + k] * a + canvas[d + k] * back) / total)
      canvas[d + 3] = Math.round(total)
    }
  }
}

// Kanvas transparan -> RGB berlatar putih (video tidak mendukung transparan)
function flattenWhite(canvas) {
  const rgb = Buffer.alloc((canvas.length / 4) * 3)
  for (let s = 0, d = 0; s < canvas.length; s += 4, d += 3) {
    const a = canvas[s + 3]
    for (let k = 0; k < 3; k++) rgb[d + k] = Math.round((canvas[s + k] * a + 255 * (255 - a)) / 255)
  }
  return rgb
}

// WebP animasi -> MP4 (WhatsApp menampilkan "GIF" sebagai MP4 yang berulang)
// opts.alpha = true: keluaran .mov yang tetap transparan (dipakai .smemed dan .smeme)
// Hemat RAM: bila animasi tidak perlu diulang (total >= minMs), frame langsung dialirkan ke ffmpeg satu per satu.
// Hanya animasi pendek yang perlu diulang (< minMs) yang disimpan di memori, dan itu kecil.
async function animatedWebpToGif(buf, output, prefix, opts = {}) {
  const FPS = 20
  const MAX_MS = opts.maxMs ?? 15000
  const MIN_MS = opts.minMs ?? 2000
  const alpha = !!opts.alpha
  const { width, height, frames } = parseAnimatedWebp(buf)
  if (width > 1024 || height > 1024) throw new Error('ukuran stiker terlalu besar')

  // Frame yang dipakai: berhenti begitu total durasi mencapai MAX_MS
  const used = []
  let totalMs = 0
  for (const f of frames) {
    if (totalMs >= MAX_MS) break
    used.push(f)
    totalMs += f.delay
  }
  // Stiker yang sangat pendek diulang supaya GIF minimal sekitar 2 detik
  const loops = Math.max(1, Math.ceil(MIN_MS / totalMs))
  const count = Math.max(1, Math.round((Math.min(totalMs, MAX_MS) * FPS) / 1000))
  const stream = loops === 1

  const ff = spawn('ffmpeg', [
    '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', alpha ? 'rgba' : 'rgb24', '-s', `${width}x${height}`, '-r', String(FPS), '-i', 'pipe:0',
    ...(alpha
      ? ['-c:v', 'qtrle']
      : ['-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart']),
    '-an', output,
  ], { stdio: ['pipe', 'ignore', 'pipe'], timeout: cmdTimeout(FFMPEG_TIMEOUT_MS), killSignal: 'SIGKILL' })
  let errText = ''
  ff.stderr.on('data', (d) => { errText = (errText + d).slice(-500) })
  ff.stdin.on('error', () => {})
  const done = new Promise((resolve, reject) => {
    ff.on('error', reject)
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(errText.trim().split('\n')[0] || `ffmpeg gagal (${code})`))))
  })
  done.catch(() => {})
  const put = async (rgb) => {
    if (ff.exitCode !== null) return
    if (!ff.stdin.write(rgb)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), done])
  }

  const frameF = `tmp/${prefix}_frame.webp`
  const canvas = Buffer.alloc(width * height * 4)
  const shots = [] // hanya dipakai bila animasi harus diulang
  let nextN = 0; let endMs = 0
  try {
    for (let k = 0; k < used.length; k++) {
      const f = used[k]
      fs.writeFileSync(frameF, f.file)
      const { stdout } = await execFileP(
        'ffmpeg', ['-v', 'error', '-i', frameF, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
        { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
      )
      if (stdout.length !== f.w * f.h * 4) throw new Error('frame stiker rusak')
      drawFrame(canvas, width, height, f, stdout)
      endMs += f.delay
      const rgb = alpha ? Buffer.from(canvas) : flattenWhite(canvas)
      if (stream) {
        // Frame ini dipakai untuk semua waktu keluaran sebelum frame berikutnya mulai (frame terakhir: sisanya)
        const last = k === used.length - 1
        while (nextN < count && (last || (nextN * 1000) / FPS < endMs)) { await put(rgb); nextN++ }
      } else {
        shots.push({ rgb, end: endMs })
      }
      if (f.dispose) {
        for (let row = f.y; row < Math.min(height, f.y + f.h); row++) {
          canvas.fill(0, (row * width + f.x) * 4, (row * width + Math.min(width, f.x + f.w)) * 4)
        }
      }
    }
    if (!stream) {
      for (let l = 0; l < loops && ff.exitCode === null; l++) {
        let i = 0
        for (let n = 0; n < count && ff.exitCode === null; n++) {
          const t = (n * 1000) / FPS
          while (i < shots.length - 1 && t >= shots[i].end) i++
          await put(shots[i].rgb)
        }
      }
    }
  } catch (e) {
    ff.stdin.destroy()
    ff.kill('SIGKILL')
    throw e
  }
  ff.stdin.end()
  await done
}

// ===== Probe =====
async function probeDuration(file) {
  const { stdout } = await execFileP('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return parseFloat(stdout) || 0
}
async function probeFps(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', file,
    ])
    const [a, b] = stdout.trim().split('/').map(Number)
    const v = b ? a / b : a
    return v > 0 && v < 240 ? Math.max(1, Math.round(v)) : 0
  } catch { return 0 }
}
async function probeVideoInfo(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,bit_rate,codec_name:format=bit_rate', '-of', 'json', file,
    ])
    const j = JSON.parse(stdout)
    const s = j.streams?.[0] || {}
    const f = j.format || {}
    return {
      width: s.width || 0, height: s.height || 0,
      bitrate: Math.round((Number(s.bit_rate) || Number(f.bit_rate) || 0) / 1000),
      codec: s.codec_name || '',
    }
  } catch { return { width: 0, height: 0, bitrate: 0, codec: '' } }
}
async function probeAudioBitrate(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=bit_rate:format=bit_rate', '-of', 'json', file,
    ])
    const j = JSON.parse(stdout)
    const s = j.streams?.[0] || {}
    const f = j.format || {}
    return Math.round((Number(s.bit_rate) || Number(f.bit_rate) || 0) / 1000)
  } catch { return 0 }
}
async function hasAudioStream(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file,
    ])
    return !!String(stdout).trim()
  } catch { return false }
}

async function makeOgg(input, output, duration) {
  await execFileP('ffmpeg', [
    '-y', '-i', input, '-vn', '-map', '0:a:0',
    '-af', 'aresample=async=1:first_pts=0,apad',
    '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', '32k', '-t', duration.toFixed(2), '-f', 'ogg', output,
  ])
}

// ===== Encoder WebP: satu mesin kompresi untuk semua stiker animated =====
// Batas AKHIR (WebP + EXIF) = FINAL_MAX_BYTES (990 KB). Mesin mencoba sampai 10 tahap, makin lama makin kecil:
//  1 resolusi penuh, kualitas tinggi    2 kualitas turun / 448 px   3 384 px         4 320-256 px
//  5 kualitas rendah di 256 px          6 denoise ringan (hqdn3d)   7 encoder libwebp_anim
//  8 192 px                             9 160-128 px                10 96 px
// Fitur fokus-fps (.sad .sd .sbsad .sbsd .scad .scd): fps TIDAK pernah turun, yang turun hanya resolusi/kualitas.
// Fitur lain (.s .sa .sbs .sbsa .sc .sca .smeme): fps boleh turun supaya stiker tetap jadi.
// Pencarian memakai ukuran NYATA hasil encode (bukan perkiraan rumus): coba tahap 1, lalu tahap terakhir,
// lalu pencarian biner di antaranya.

// Batas ukuran WebP sebelum EXIF (menyisakan ruang untuk EXIF pack/author, termasuk yang panjang)
function webpMaxBytes() {
  const c = loadConf()
  const padLen = (t) => Math.max(160, Buffer.byteLength(String(t || ''), 'utf8'))
  const exifJson = JSON.stringify({
    'sticker-pack-id': `bot.${Date.now()}`,
    'sticker-pack-name': 'x'.repeat(padLen(c.pack)),
    'sticker-pack-publisher': 'x'.repeat(padLen(c.author)),
    emojis: ['🔊'],
    'sound-sha256': 'x'.repeat(44),
  })
  return FINAL_MAX_BYTES - (22 + Buffer.byteLength(exifJson, 'utf8') + 9 + 128)
}

let animEncoderChecked = null
async function hasAnimEncoder() {
  if (animEncoderChecked !== null) return animEncoderChecked
  try {
    const { stdout } = await execFileP('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 15000 })
    animEncoderChecked = /libwebp_anim/.test(String(stdout))
  } catch { animEncoderChecked = false }
  return animEncoderChecked
}

// Daftar tahap, diurutkan dari terbesar ke terkecil
function buildLadder(fpsFocus, fixedFps, srcFps) {
  const L = []
  if (fpsFocus) {
    const e = (t, size, q, o = {}) => L.push({ t, enc: 'full', size, fps: fixedFps, q, dn: false, ...o })
    e(1, 512, 50)
    e(2, 512, 40); e(2, 448, 40)
    e(3, 384, 40); e(3, 384, 30)
    e(4, 320, 40); e(4, 320, 30); e(4, 256, 40)
    e(5, 256, 30); e(5, 256, 20)
    e(6, 320, 30, { dn: true }); e(6, 256, 30, { dn: true }); e(6, 256, 20, { dn: true })
    e(7, 256, 30, { enc: 'anim' }); e(7, 192, 40); e(7, 192, 30)
    e(8, 192, 30, { enc: 'anim' }); e(8, 192, 20, { dn: true }); e(8, 160, 30)
    e(9, 128, 30); e(9, 128, 20, { dn: true })
    e(10, 96, 30); e(10, 96, 20, { dn: true }); e(10, 96, 10, { dn: true })
  } else {
    const maxFps = srcFps > 0 ? srcFps : 30
    const n = (t, size, fps, q, o = {}) => {
      const f = Math.max(1, Math.min(fps, maxFps))
      const last = L[L.length - 1]
      if (last && last.t === t && last.size === size && last.fps === f && last.q === q && last.enc === (o.enc || 'full') && last.dn === !!o.dn) return
      L.push({ t, enc: 'full', size, fps: f, q, dn: false, ...o })
    }
    n(1, 512, 15, 60); n(1, 512, 15, 50)
    n(2, 512, 15, 40); n(2, 512, 12, 40)
    n(3, 512, 12, 30); n(3, 512, 10, 30); n(3, 512, 10, 25)
    n(4, 512, 8, 30); n(4, 512, 8, 20); n(4, 512, 6, 20); n(4, 512, 6, 12)
    n(5, 384, 10, 30); n(5, 384, 8, 30)
    n(6, 320, 10, 30); n(6, 256, 10, 30)
    n(7, 256, 8, 30, { dn: true }); n(7, 256, 8, 20, { dn: true })
    n(8, 256, 8, 30, { enc: 'anim' })
    n(9, 192, 8, 30); n(9, 192, 8, 30, { enc: 'anim' }); n(9, 160, 8, 20); n(9, 128, 8, 20, { dn: true })
    n(10, 96, 8, 20, { dn: true }); n(10, 96, 6, 10, { dn: true })
  }
  return L
}

async function encodeStage(input, output, duration, st, vfMaker) {
  const vf = [`fps=${st.fps}`, st.dn ? 'hqdn3d=4:3:6:4.5' : '', vfMaker(st.size)].filter(Boolean).join(',')
  await execFileP('ffmpeg', [
    '-y', '-i', input, '-t', duration.toFixed(2), '-vf', vf,
    '-c:v', st.enc === 'anim' ? 'libwebp_anim' : 'libwebp', '-lossless', '0', '-q:v', String(st.q),
    '-compression_level', '2', '-loop', '0', '-an', output,
  ])
  return fs.statSync(output).size
}

const stageDesc = (st) => `tahap ${st.t}/10: ${st.size}px, fps ${st.fps}, kualitas ${st.q}${st.dn ? ', denoise' : ''}${st.enc === 'anim' ? ', libwebp_anim' : ''}`

// opts: { vfMaker, fpsFocus, fps (fitur fokus-fps), durHint (saran .setlimitsa saat gagal) }
async function compressSticker(input, output, duration, srcFps, opts = {}) {
  const vfMaker = opts.vfMaker || makeVF
  const fpsFocus = !!opts.fpsFocus
  const fixedFps = fpsFocus ? (opts.fps || loadConf().fps) : 0
  const maxBytes = webpMaxBytes()
  // Cache hasil kompresi (sebelum EXIF pack/author): video sama + pengaturan sama = hasil sama
  let cKey = null
  try {
    cKey = core.cacheKey('stiker', await core.fileSha256(input), duration.toFixed(2), fpsFocus, fixedFps, srcFps, vfMaker.name || 'vf', maxBytes)
    if (core.cacheLookup(cKey, output, 'hasil stiker')) return
  } catch (e) { log(`⚠️ Cache stiker dilewati: ${e.message}`); cKey = null }
  let ladder = buildLadder(fpsFocus, fixedFps, srcFps)
  if (!(await hasAnimEncoder())) ladder = ladder.filter((s) => s.enc !== 'anim')

  const tries = new Map() // indeks tahap -> { bytes, file }
  const fileOf = (i) => `${output}.t${i}.webp`
  const proxyF = `${output}.proxy.mov`
  let src = input // sumber yang dibaca tiap percobaan (berganti ke salinan 512 px bila sumber berat)
  const cleanup = () => { for (const r of tries.values()) fs.rmSync(r.file, { force: true }); fs.rmSync(proxyF, { force: true }) }
  // Tiap percobaan tahap harus men-decode ulang sumber. Untuk sumber berat (video besar/noise) decode itulah yang
  // memakan waktu (bukan encode WebP-nya), jadi setelah percobaan pertama lambat dan gagal, buat salinan 512 px
  // sekali saja (lossless, transparansi terjaga) dan baca itu untuk percobaan berikutnya.
  const makeProxy = async () => {
    const pfps = Math.max(...ladder.map((st) => st.fps))
    if (duration * pfps * 512 * 512 * 4 > 250e6) return // jaga ruang disk tmp
    const t0 = Date.now()
    try {
      await execFileP('ffmpeg', ['-y', '-v', 'error', '-i', input, '-t', duration.toFixed(2), '-vf', `fps=${pfps},${vfMaker(512)}`, '-c:v', 'qtrle', '-pix_fmt', 'argb', '-an', proxyF],
        { timeout: cmdTimeout(FFMPEG_TIMEOUT_MS), killSignal: 'SIGKILL' })
      src = proxyF
      log(`⚡ Sumber berat: salinan 512 px dibuat ${secs(t0)} detik, tahap berikutnya lebih cepat`)
    } catch (e) { fs.rmSync(proxyF, { force: true }); log(`⚠️ Salinan sumber dilewati: ${String(e.message).split('\n')[0]}`) }
  }
  const run = async (i) => {
    if (tries.has(i)) return tries.get(i)
    const st = ladder[i]
    const t0 = Date.now()
    const file = fileOf(i)
    const bytes = await encodeStage(src, file, duration, st, vfMaker)
    const r = { bytes, file, ok: bytes <= maxBytes, ms: Date.now() - t0 }
    tries.set(i, r)
    log(`⏱️ ${stageDesc(st)}: ${secs(t0)} detik, ${(bytes / 1000).toFixed(0)} KB (batas ${(maxBytes / 1000).toFixed(0)} KB)${r.ok ? '' : ' → terlalu besar'}`)
    return r
  }

  try {
    let best = -1
    const first = await run(0)
    if (first.ok) best = 0
    else {
      if (first.ms > 2500) await makeProxy()
      const lastIdx = ladder.length - 1
      const last = await run(lastIdx)
      if (!last.ok) {
        const small = ladder[lastIdx]
        const dur = Math.max(1, Math.round(duration))
        if (fpsFocus) {
          throw new Error(
            `video ${dur} dtk pada ${fixedFps} fps tidak muat di 990 KB walau resolusi sudah diturunkan sampai ${small.size} px. ` +
            `Turunkan fps (.setfps)${opts.durHint ? ' atau pendekkan durasi (.setlimitsa)' : ''}.`
          )
        }
        throw new Error(
          `video ${dur} dtk tidak muat di 990 KB walau sudah dikompres sampai tahap terakhir (${small.size} px, fps ${small.fps}). ` +
          `Gunakan video yang lebih pendek atau lebih sederhana.`
        )
      }
      let lo = 0; let hi = lastIdx
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        const r = await run(mid)
        if (r.ok) hi = mid; else lo = mid
      }
      best = hi
    }
    const chosen = tries.get(best)
    fs.copyFileSync(chosen.file, output)
    log(`✅ ${stageDesc(ladder[best])}, ${(chosen.bytes / 1000).toFixed(0)} KB dipakai`)
    if (cKey) core.cacheStore(cKey, output, 'hasil stiker')
  } finally { cleanup() }
}

// Pembungkus lama supaya pemanggil di handler tetap sederhana
const vfToMaker = (vf) => (vf === SBS_VF ? makeVFSbs : vf === SC_VF ? makeVFCrop : makeVF)

// Fitur biasa (fps boleh turun): .s .sa .sbs .sc .smeme dan lainnya
async function makeAnimatedWebp(input, output, duration, srcFps, vf = VF) {
  await compressSticker(input, output, duration, srcFps, { vfMaker: vfToMaker(vf), fpsFocus: false })
}

// .sbsa dan .sca (fps boleh turun)
async function makeSbsaWebp(input, output, duration, srcFps, vf = SBS_VF, vfMaker = makeVFSbs) {
  await compressSticker(input, output, duration, srcFps, { vfMaker, fpsFocus: false })
}

// Fitur fokus-fps: fps tetap sesuai .setfps (default 20), tidak pernah diturunkan otomatis
async function makeSadWebp(input, output, duration, srcFps, vfMaker = makeVF, durHint = false) {
  await compressSticker(input, output, duration, srcFps, { vfMaker, fpsFocus: true, fps: loadConf().fps, durHint })
}

// ===== Stiker suara =====
// Atribusi: struktur fungsi ini (urutan langkah, nama variabel, loop chunk 64 KiB) diadaptasi dari
// computeAudioStreamingSidecar di WAudioSticker (t6mas, MIT): https://github.com/t6mas/WAudioSticker (node_engine/main.js).
// Protokol stiker bersuara dan ide memvalidasi hash file terenkripsi (fileEncSha256) sebelum memakai sidecar mengacu pada
// coelhobugado/whatsapp-figurinhas-com-som (Gabriel Fonseca Silva, MIT), src/sound-sticker.ts. Lihat THIRD_PARTY_NOTICES.md.
// Tambahan di sini: HKDF bawaan Node.
function computeAudioStreamingSidecar(plain, mediaKey, expectedEncSha256) {
  const expanded = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(mediaKey), Buffer.alloc(0), 'WhatsApp Audio Keys', 112))
  const iv = expanded.subarray(0, 16)
  const cipherKey = expanded.subarray(16, 48)
  const macKey = expanded.subarray(48, 80)
  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv)
  const enc = Buffer.concat([cipher.update(plain), cipher.final()])
  const encWithIv = Buffer.concat([iv, enc])
  const mac = crypto.createHmac('sha256', macKey).update(encWithIv).digest().subarray(0, 10)
  const encSha = crypto.createHash('sha256').update(Buffer.concat([enc, mac])).digest()
  const valid = expectedEncSha256 ? Buffer.from(expectedEncSha256).equals(encSha) : null
  const chunk = 65536; const parts = []
  for (let off = 0; off < enc.length; off += chunk) {
    const slice = encWithIv.subarray(off, Math.min(off + chunk + 16, encWithIv.length))
    parts.push(crypto.createHmac('sha256', macKey).update(slice).digest().subarray(0, 10))
  }
  return { sidecar: Buffer.concat(parts), valid }
}

// Rebuild audio sticker dari webp+ogg yang sudah tersedia di disk.
// packName & authorName custom.
async function buildSoundStickerCustom(sock, webpF, oggBuf, seconds, packName, authorName, maxBytes = 0) {
  const soundSha = crypto.createHash('sha256').update(oggBuf).digest('base64')
  await addExif(webpF, packName, authorName, '🔊', soundSha)
  if (maxBytes && fs.statSync(webpF).size > maxBytes) throw new Error(`ukuran stiker melebihi ${Math.round(maxBytes / 1000)} KB`)

  const t0 = Date.now()
  const opts = { upload: sock.waUploadToServer, logger: pino({ level: 'silent' }) }
  const [stickerUp, audioUp] = await Promise.all([
    prepareWAMessageMedia({ sticker: fs.readFileSync(webpF) }, opts),
    prepareWAMessageMedia({ audio: oggBuf, mimetype: 'audio/ogg; codecs=opus', ptt: false }, opts),
  ])
  log(`⏱️ Unggah stiker+audio: ${secs(t0)} detik`)

  const sticker = { ...stickerUp.stickerMessage, isAnimated: true, width: 512, height: 512 }
  const audio = { ...audioUp.audioMessage, seconds }

  if (SA_USE_SIDECAR && !audio.streamingSidecar && audio.mediaKey) {
    const { sidecar, valid } = computeAudioStreamingSidecar(oggBuf, audio.mediaKey, audio.fileEncSha256)
    if (valid === true) { audio.streamingSidecar = sidecar; log(`✅ streamingSidecar ok`) }
    else log('⚠️ streamingSidecar tidak dipakai: kunci tidak cocok')
  }
  sticker.audioMessage = audio
  return { stickerMessage: sticker }
}

async function buildSoundSticker(sock, webpF, oggF, seconds, maxBytes = 0, packName = '', authorName = '') {
  const conf = loadConf()
  const oggBuf = fs.readFileSync(oggF)
  return buildSoundStickerCustom(sock, webpF, oggBuf, seconds, packName || conf.pack, authorName || conf.author, maxBytes)
}

// EXIF stiker = header TIFF + JSON. Header-nya tidak selalu persis 22 byte (stiker yang dibaca balik dari WhatsApp bisa
// bergeser/berpadding, mis. karakter tak terlihat sebelum "{"), jadi JSON dicari lewat "{"..."}" bukan offset tetap.
function parseStickerExif(exif) {
  const txt = Buffer.from(exif).toString('utf8')
  const a = txt.indexOf('{'); const b = txt.lastIndexOf('}')
  if (a < 0) return null
  let err = null
  if (b > a) {
    try { return JSON.parse(txt.slice(a, b + 1)) } catch (e) { err = e }
  }
  // JSON rusak/terpotong: ambil sound-sha256 langsung bila masih terbaca
  const sha = txt.match(/"sound-sha256"\s*:\s*"([^"]+)"/)
  if (sha) return { 'sound-sha256': sha[1] }
  if (err) throw err
  return null
}

async function readSoundSha(webpF) {
  try {
    const img = new webpmux.Image()
    await img.load(webpF)
    if (img.exif && img.exif.length > 0) {
      const parsed = parseStickerExif(img.exif)
      if (parsed) return parsed['sound-sha256'] || null
    }
  } catch (e) { log(`⚠️ Baca EXIF suara gagal: ${e.message}`) }
  return null
}

// Pakai audioMessage yang sudah ada (tidak mengunggah ulang audio), sama seperti .swm.
async function relayExistingSound(sock, jid, webpF, audioMsg, pack, author, soundSha) {
  await addExif(webpF, pack, author, '🔊', soundSha || null)
  const opts = { upload: sock.waUploadToServer, logger: pino({ level: 'silent' }) }
  const stickerUp = await prepareWAMessageMedia({ sticker: fs.readFileSync(webpF) }, opts)
  const sticker = { ...stickerUp.stickerMessage, isAnimated: true, width: 512, height: 512 }
  sticker.audioMessage = audioMsg
  await relaySound(sock, jid, { stickerMessage: sticker })
}

async function relaySound(sock, jid, content) {
  const messageId = '3EB0' + crypto.randomBytes(8).toString('hex').toUpperCase()
  await core.refreshSessions(sock, jid)
  core.cacheSent(messageId, content)
  await sock.relayMessage(jid, content, { messageId })
}

// ===== Helper .smeme =====
// Font: taruh file .ttf bernama meme.ttf di folder bot (sejajar dengan botwa.js)
const MEME_FONT = './meme.ttf'

function wrapMeme(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines = []
  let cur = ''
  for (let w of words) {
    while (w.length > maxChars) {
      if (cur) { lines.push(cur); cur = '' }
      lines.push(w.slice(0, maxChars)); w = w.slice(maxChars)
    }
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w
    else { lines.push(cur); cur = w }
  }
  if (cur) lines.push(cur)
  return lines
}

// Perkiraan awal: ukuran font + pemotongan baris (nanti dikoreksi dengan ukuran asli)
function memeLayout(text, W, H) {
  const limitH = H * 0.3
  for (let size = Math.round(W * 0.12); size >= 12; size -= 2) {
    const maxChars = Math.max(1, Math.floor((W * 0.92) / (size * 0.62)))
    const lines = wrapMeme(text, maxChars)
    if (lines.length <= 4 && lines.length * size * 1.25 <= limitH) return { size, lines }
  }
  const maxChars = Math.max(1, Math.floor((W * 0.92) / (12 * 0.62)))
  return { size: 12, lines: wrapMeme(text, maxChars).slice(0, 4) }
}

// drawtext biasa memusatkan kotak teks, tapi baris di dalamnya rata kiri. Supaya tiap baris rata tengah:
// - ffmpeg yang punya opsi text_align (6.1+): pakai text_align=center (posisi sama seperti sebelumnya)
// - ffmpeg lama: satu drawtext per baris, masing-masing dipusatkan sendiri
let memeTextAlignOk = null
async function memeSupportsTextAlign() {
  if (memeTextAlignOk !== null) return memeTextAlignOk
  try {
    const { stdout, stderr } = await execFileP('ffmpeg', ['-hide_banner', '-h', 'filter=drawtext'], { maxBuffer: 4 * 1024 * 1024 })
    memeTextAlignOk = /text_align/.test(`${stdout}\n${stderr}`)
  } catch { memeTextAlignOk = false }
  log(`ℹ️ .smeme: ${memeTextAlignOk ? 'text_align tersedia' : 'text_align tidak ada, pakai satu drawtext per baris'}`)
  return memeTextAlignOk
}

function memeDrawFilters(block, size, bw, margin, native) {
  const sp = Math.round(size * 0.05)
  const common = `fontfile=${MEME_FONT}:expansion=none:fontsize=${size}:fontcolor=white:borderw=${bw}:bordercolor=black`
  if (native) {
    return [`drawtext=${common}:textfile=${block.file}:line_spacing=${sp}:text_align=center:x=(w-text_w)/2:` +
      (block.name === 'top' ? `y=${margin}` : `y=h-text_h-${margin}`)]
  }
  const n = block.lineFiles.length
  return block.lineFiles.map((file, i) => {
    const y = block.name === 'top'
      ? `${margin}+${i}*(line_h+${sp})`
      : `h-${margin}-${n - 1 - i}*(line_h+${sp})-max_glyph_a`
    return `drawtext=${common}:textfile=${file}:x=(w-text_w)/2:y=${y}`
  })
}

// Ukur lebar teks sebenarnya (px, di ukuran font 100) lewat ffmpeg. null kalau gagal.
async function measureMemeWidth(textFile, lineCount) {
  try {
    const rows = lineCount * 150 + 80
    const { stderr } = await execFileP('ffmpeg', [
      '-hide_banner', '-f', 'lavfi', '-i', `color=c=black:s=4000x${rows}:r=10:d=1`,
      '-vf', `drawtext=fontfile=${MEME_FONT}:textfile=${textFile}:expansion=none:fontsize=100:fontcolor=white:x=40:y=40,cropdetect=limit=0.1:round=1:reset=0`,
      '-f', 'null', '-',
    ], { maxBuffer: 4 * 1024 * 1024 })
    const all = [...String(stderr).matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)]
    if (!all.length) return null
    const w = Number(all[all.length - 1][1])
    return w > 0 ? w : null
  } catch { return null }
}

function memeFit(info) {
  const sc = Math.min(512 / info.width, 512 / info.height)
  const W = Math.max(2, Math.round(info.width * sc))
  const H = Math.max(2, Math.round(info.height * sc))
  return { W, H }
}

async function buildMemeOverlay(prefix, topT, botT, W, H) {
  const blocks = []
  let size = Infinity
  const memeNative = await memeSupportsTextAlign()
  for (const [name, text] of [['top', topT], ['bot', botT]]) {
    if (!text) continue
    const lay = memeLayout(text, W, H)
    const file = `tmp/${prefix}_${name}.txt`
    fs.writeFileSync(file, lay.lines.join('\n'), 'utf8')
    let sz = lay.size
    const wRef = await measureMemeWidth(file, lay.lines.length)
    if (wRef) sz = Math.min(sz, Math.floor((W * 0.94) / (wRef / 100 + 0.16)))
    size = Math.min(size, Math.max(10, sz))
    const lineFiles = memeNative ? [] : lay.lines.map((ln, i) => {
      const lf = `tmp/${prefix}_${name}${i}.txt`
      fs.writeFileSync(lf, ln, 'utf8')
      return lf
    })
    blocks.push({ name, file, lineFiles })
  }
  if (!Number.isFinite(size)) size = 32
  const bw = Math.max(2, Math.round(size * 0.08))
  const margin = Math.round(H * 0.03)
  const filters = blocks.flatMap((b) => memeDrawFilters(b, size, bw, margin, memeNative))
  return { size, filters }
}

async function renderMemeStillWebp(inF, outF, prefix, topT, botT) {
  const info = await probeVideoInfo(inF)
  if (!info.width || !info.height) throw new Error('ukuran gambar tidak terbaca')
  const { W, H } = memeFit(info)
  const { size, filters } = await buildMemeOverlay(prefix, topT, botT, W, H)
  const vf = [
    `scale=${W}:${H}:flags=lanczos`, 'format=rgba',
    ...filters,
    'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
  ].join(',')
  await execFileP('ffmpeg', [
    '-y', '-i', inF, '-vf', vf, '-frames:v', '1',
    '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '75', '-loop', '0', '-preset', 'default', '-an', outF,
  ])
  return size
}

async function burnMemeVideo(inF, midF, prefix, topT, botT, duration) {
  const info = await probeVideoInfo(inF)
  if (!info.width || !info.height) throw new Error('ukuran video tidak terbaca')
  // libx264 + yuv420p menolak sisi ganjil (mis. 1620x1080 -> 512x341), jadi dibulatkan ke bawah ke genap
  const fit = memeFit(info)
  const W = Math.max(2, fit.W - (fit.W % 2)); const H = Math.max(2, fit.H - (fit.H % 2))
  const { size, filters } = await buildMemeOverlay(prefix, topT, botT, W, H)
  const vf = [`scale=${W}:${H}:flags=lanczos`, 'format=rgba', ...filters].join(',')
  await execFileP('ffmpeg', [
    '-y', '-i', inF, '-t', duration.toFixed(2), '-vf', vf,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', midF,
  ])
  return size
}

function memeFailWhy(e) {
  const errTxt = String(e.stderr || '')
  return /No such filter: 'drawtext'|Filter not found/i.test(errTxt) ? 'ffmpeg di perangkat ini tidak punya filter drawtext'
    : /Could not load font|Cannot find a valid font|Error initializing filter 'drawtext'/i.test(errTxt) ? 'file meme.ttf tidak valid, ganti dengan font .ttf lain'
    : (errTxt ? errTxt.trim().split('\n').pop().slice(0, 150) : e.message.split('\n')[0])
}

function splitMemeArg(arg) {
  const raw = String(arg || '')
  const sep = raw.indexOf('::')
  const memePart = (sep >= 0 ? raw.slice(0, sep) : raw).trim()
  const packPart = sep >= 0 ? raw.slice(sep + 2).trim() : ''
  const clean = (t) => t.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).toUpperCase()
  const bar = memePart.indexOf('|')
  const topT = clean(bar >= 0 ? memePart.slice(0, bar) : memePart)
  const botT = clean(bar >= 0 ? memePart.slice(bar + 1) : '')
  return { topT, botT, packPart }
}

// ===== Helper .smemed / .tovid / .pudin =====
// Teks meme di atas animasi transparan (.mov), transparansinya dipertahankan
async function burnMemeAlpha(inF, outF, prefix, topT, botT, duration) {
  const info = await probeVideoInfo(inF)
  if (!info.width || !info.height) throw new Error('ukuran stiker tidak terbaca')
  const { W, H } = memeFit(info)
  const { size, filters } = await buildMemeOverlay(prefix, topT, botT, W, H)
  const vf = [`scale=${W}:${H}:flags=lanczos`, 'format=rgba', ...filters].join(',')
  await execFileP('ffmpeg', ['-y', '-i', inF, '-t', duration.toFixed(2), '-vf', vf, '-c:v', 'qtrle', '-an', outF])
  return size
}

// Stiker dari pesan itu sendiri atau dari pesan yang di-reply, termasuk dokumen .webp
function findStickerSource(msg, m) {
  const jid = msg.key.remoteJid
  const ctx = m.extendedTextMessage?.contextInfo
  const quoted = core.unwrapDoc(ctx?.quotedMessage)
  const isWebpDoc = (d) => !!d && (/image\/webp/i.test(d.mimetype || '') || /\.webp$/i.test(d.fileName || ''))
  const pick = (message, key, quotedId) => {
    const lottie = message?.lottieStickerMessage
    const sticker = message?.stickerMessage || lottie?.message?.stickerMessage
    if (sticker) return { sticker, lottie: !!(lottie || sticker.isLottie), key, message, quotedId }
    if (isWebpDoc(message?.documentMessage)) return { sticker: null, lottie: false, key, message, quotedId }
    return null
  }
  const fromQuote = quoted
    ? pick(quoted, { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, ctx.stanzaId)
    : null
  return fromQuote || pick(m, msg.key, msg.key.id)
}

// Unduh stiker, sekaligus cari audionya (quote WhatsApp sering tidak membawa audio)
async function loadSticker(sock, src) {
  const stored = src.quotedId ? core.incomingStickers.get(src.quotedId) : null
  const cached = stored?.message?.stickerMessage || (src.quotedId ? core.sentCache.get(src.quotedId)?.stickerMessage : null)
  const audioMsg = src.sticker ? src.sticker.audioMessage || cached?.audioMessage || null : null
  const srcMsg = stored && !src.sticker?.audioMessage ? stored : { key: src.key, message: src.message }
  const buf = await downloadMediaMessage(srcMsg, 'buffer', {}, {
    reuploadRequest: sock.updateMediaMessage,
    logger: pino({ level: 'silent' }),
  })
  return { buf, audioMsg }
}

// .pudin: tinggi dipenyet 68,36% (tersisa 81/256, sama dengan mengubah 9:16 menjadi 16:9), lebar tetap
async function pudinFilter(inF, prefix) {
  const frameF = `tmp/${prefix}_size.png`
  await execFileP('ffmpeg', ['-y', '-i', inF, '-vf', 'scale=trunc(iw*sar):ih,setsar=1', '-frames:v', '1', frameF])
  const info = await probeVideoInfo(frameF)
  if (!info.width || !info.height) throw new Error('ukuran media tidak terbaca')
  const even = (v) => Math.max(2, Math.round(v / 2) * 2)
  const W = 480
  const H = Math.min(1920, even((W * info.height * 81) / (info.width * 256)))
  return `scale=96:${even(H / 5)},setsar=1,scale=${W}:${H}:flags=neighbor,setsar=1`
}

return { LINE, THIN, KONTAK_OWNER_TEXT, wibNow, parsePackArg, PACK_USAGE, addExif, makeVF, toStickerImage, SBS_VF, makeVFSbs, makeVFCrop, SC_VF, isAnimatedWebp, webpToPng, animatedWebpToGif, probeDuration, probeFps, probeVideoInfo, probeAudioBitrate, hasAudioStream, makeOgg, webpMaxBytes, makeAnimatedWebp, makeSbsaWebp, makeSadWebp, buildSoundSticker, readSoundSha, relayExistingSound, relaySound, MEME_FONT, renderMemeStillWebp, burnMemeVideo, memeFailWhy, splitMemeArg, burnMemeAlpha, findStickerSource, loadSticker, pudinFilter }
}

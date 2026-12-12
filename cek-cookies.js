#!/usr/bin/env node
// Diagnosa cookies & kredensial bot: cookies.txt (Netscape) untuk yt-dlp/gallery-dl,
// plus cek env penting (BOT_NUMBER, OWNER, PIXIV_COOKIE, SAUCENAO_API_KEY, GDL_COOKIES).
//
// Pakai:
//   node cek-cookies.js                          -> file dari GDL_COOKIES / cookies.txt
//   node cek-cookies.js C:\stickerbot\cookies.txt
//   node cek-cookies.js cookies.txt --fix        -> rapikan (cadangan dibuat dulu)
//   node cek-cookies.js cookies.txt --live       -> tes sungguhan ke SauceNAO, Pixiv, Ollama, Gemini
//
// Nilai rahasia (cookie, API key, nomor) TIDAK pernah dicetak utuh: hanya awalan/akhiran
// dan panjangnya, supaya aman ditempel ke chat/tiket bantuan.

const fs = require('fs')
const os = require('os')
const path = require('path')

const args = process.argv.slice(2)
const fix = args.includes('--fix')
const live = args.includes('--live')
const fileArg = args.find((a) => !a.startsWith('--'))

// ===== Baca nilai dari environment + start.bat / start.sh =====
// Penting: skrip ini dijalankan di terminal biasa, jadi env dari start.bat belum tentu ada.
function parseEnvSources() {
  const out = {}
  const files = []
  const expand = (v) => v
    .replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (_, k) => process.env[k] ?? '')
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, a, b) => process.env[a || b] ?? '')
    .replace(/^~(?=$|[\\/])/, process.env.USERPROFILE || process.env.HOME || '')
  // start.bat diprioritaskan (Windows); start.sh hanya bila ada (Linux/Mac).
  for (const name of ['start.bat', 'start.sh']) {
    let raw = ''
    try { raw = fs.readFileSync(name, 'utf8') } catch { continue }
    files.push(name)
    for (const line of raw.split(/\r?\n/)) {
      const m = name.endsWith('.bat')
        ? line.match(/^\s*set\s+"?([A-Za-z_][A-Za-z0-9_]*)=(.*?)"?\s*$/i)
        : line.match(/^\s*export\s+([A-Za-z_][A-Za-z0-9_]*)=('[^']*'|"[^"]*"|[^\s#]+)/)
      if (!m) continue
      const key = m[1]
      const val = m[2].replace(/^(['"])(.*)\1$/, '$2').trim()
      if (out[key] === undefined) out[key] = expand(val)
    }
  }
  return { values: out, files }
}
const envSource = parseEnvSources()
const fromFiles = envSource.values
const envVal = (k) => String(process.env[k] ?? fromFiles[k] ?? '').trim()
const hasEnvSource = envSource.files.length > 0

// Pengaturan bot (pengaturan.ini). Kalau gagal dibaca, tetap jalan dengan nilai kosong.
let peng = {}
try { peng = require('./baca-pengaturan').muatPengaturan().v } catch {}
const aiProvider = peng.ai_api_provider === 'gemini' ? 'gemini' : 'openai'

const mask = (s, keep = 4) => (s.length <= keep * 2 ? '*'.repeat(s.length) : s.slice(0, keep) + '…' + s.slice(-keep))

// ===== Lokasi cookies.txt =====
function resolveCookieFile() {
  if (fileArg) return fileArg
  const fromEnv = envVal('GDL_COOKIES')
  if (fromEnv) return fromEnv
  return 'cookies.txt'
}
const file = resolveCookieFile()

const problems = [] // masalah yang bisa bikin yt-dlp / gallery-dl gagal
const warns = []    // peringatan saja

// ===== Cek kredensial bot =====
function checkCredentials() {
  const lines = []
  const note = hasEnvSource ? ` (env + ${envSource.files.join(' + ')})` : ' (env saja)'
  lines.push(`\n🔑 Kredensial bot${note}`)

  const bot = envVal('BOT_NUMBER')
  const owner = envVal('OWNER')
  if (!bot) problems.push('BOT_NUMBER kosong: bot langsung keluar saat dijalankan.')
  else if (!/^62\d{8,14}$/.test(bot)) warns.push(`BOT_NUMBER tidak diawali 62 / panjang aneh (${mask(bot)}).`)
  if (!owner) problems.push('OWNER kosong: bot langsung keluar saat dijalankan.')

  lines.push(`   BOT_NUMBER       : ${bot ? 'ada (' + mask(bot) + ')' : '❌ KOSONG'}`)
  lines.push(`   OWNER            : ${owner ? 'ada (' + mask(owner) + ')' : '❌ KOSONG'}`)

  // Pixiv: dipakai .pixiv/.pin. Isinya harus cookie mentah "PHPSESSID=..."
  const pix = envVal('PIXIV_COOKIE')
  if (!pix) {
    lines.push('   PIXIV_COOKIE     : kosong (opsional; hasil R-18 tidak muncul)')
  } else {
    const ok = /PHPSESSID=/.test(pix)
    if (!ok) warns.push('PIXIV_COOKIE tidak berisi "PHPSESSID=". Salin nilai cookie dari browser apa adanya.')
    if (/^["'\s]|["'\s]$|[\r\n]/.test(pix)) warns.push('PIXIV_COOKIE punya kutip/spasi/baris baru di tepi (sering terjadi saat menyalin ke file start).')
    lines.push(`   PIXIV_COOKIE     : ada (${mask(pix, 6)}, ${pix.length} karakter) ${ok ? '✓' : '⚠'}`)
  }

  // SauceNAO: dipakai .sauce. Format resmi 40 karakter hex.
  const sa = envVal('SAUCENAO_API_KEY')
  if (!sa) {
    lines.push('   SAUCENAO_API_KEY : kosong (opsional; .sauce tidak bisa dipakai)')
  } else {
    const ok = /^[0-9a-f]{40}$/i.test(sa)
    if (!ok) warns.push('SAUCENAO_API_KEY bukan 40 karakter hex; kemungkinan salah salin.')
    lines.push(`   SAUCENAO_API_KEY : ada (${mask(sa)}, ${sa.length} karakter) ${ok ? '✓' : '⚠'}`)
  }

  // GDL_COOKIES: jalur file yang benar-benar dipakai bot (yt-dlp & gallery-dl).
  const gdl = envVal('GDL_COOKIES')
  if (!gdl) {
    if (fs.existsSync('cookies.txt')) warns.push('GDL_COOKIES belum diisi: cookies.txt ADA tapi bot TIDAK akan memakainya. Isi GDL_COOKIES di start.bat.')
    else lines.push('   GDL_COOKIES      : kosong (bot mengunduh tanpa login)')
  } else if (!fs.existsSync(gdl)) {
    problems.push(`GDL_COOKIES menunjuk ke file yang tidak ada: ${gdl}`)
    lines.push(`   GDL_COOKIES      : ❌ tidak ditemukan (${gdl})`)
  } else {
    lines.push(`   GDL_COOKIES      : ada (${gdl}) ✓`)
    if (path.resolve(gdl) !== path.resolve(file)) {
      warns.push(`File yang diperiksa sekarang (${file}) BUKAN file yang dipakai bot (${gdl}).`)
    }
  }

  const cfgPath = 'ai_config.json'
  try {
    const ai = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
    if (ai.model) lines.push(`   .ai model lokal  : ${ai.model} (Ollama, cek dengan --live)`)
  } catch {}
  lines.push(`   .ai API          : ${aiProvider}${peng.ai_api_model ? ` (${peng.ai_api_model})` : ' (ai_api_model kosong)'}`)
  if (aiProvider === 'gemini') {
    const gk = String(peng.ai_api_key || '')
    lines.push(`   ai_api_key       : ${gk ? `ada (${mask(gk)}, ${gk.length} karakter)` : 'kosong (Gemini belum bisa dipakai)'}`)
  }

  console.log(lines.join('\n'))
}
checkCredentials()

// ===== Analisis cookies.txt =====
let buf
try { buf = fs.readFileSync(file) }
catch (e) {
  console.log(`\n❌ Tidak bisa membaca file cookies: ${file}`)
  console.log('   ' + e.message)
  console.log('   Isi GDL_COOKIES di start.bat, atau berikan jalur: node cek-cookies.js "C:\\stickerbot\\cookies.txt"')
  process.exit(2)
}
let text = buf.toString('utf8')

// ---- BOM & akhir baris ----
if (text.charCodeAt(0) === 0xfeff) { problems.push('File diawali BOM (tanda UTF-8 yang ditambahkan Notepad). Header jadi tidak terbaca.'); text = text.slice(1) }
const noCrlf = text.replace(/\r\n/g, '')
const nCrlf = (text.match(/\r\n/g) || []).length
const nLf = (noCrlf.match(/\n/g) || []).length
const nCr = (noCrlf.match(/\r/g) || []).length
if (nCrlf && nLf) problems.push(`Akhir baris campur aduk: ${nCrlf} baris CRLF dan ${nLf} baris LF.`)
if (nCr) problems.push(`Ada ${nCr} karakter CR yang berdiri sendiri (akhir baris rusak).`)

// ---- baris demi baris ----
const rawLines = text.split(/\r\n|\n|\r/)
const HEADERS = ['# Netscape HTTP Cookie File', '# HTTP Cookie File']
const firstReal = rawLines.find((l) => l.trim() !== '')
const hasHeader = !!firstReal && HEADERS.includes(firstReal.trim())
if (!hasHeader) problems.push('Baris pertama bukan "# Netscape HTTP Cookie File".')

const cookies = [] // { domain, flag, path, secure, expiry, name, value, line }
const badLines = []
let spaceFixed = 0
rawLines.forEach((raw, i) => {
  const lineNo = i + 1
  const line = raw.replace(/\s+$/, '') // buang spasi/CR di ujung
  if (!line.trim()) return
  if (line.startsWith('#') && !line.startsWith('#HttpOnly_')) return // komentar biasa
  let f = line.split('\t')
  if (f.length !== 7) {
    const alt = line.split(/\s+/)
    if (alt.length === 7) { f = alt; spaceFixed++ } // tab berubah jadi spasi
    else { badLines.push(lineNo); return }
  }
  const [domain, flag, cookiePath, secure, expiry, name, value] = f
  if (!/^(TRUE|FALSE)$/.test(flag) || !/^(TRUE|FALSE)$/.test(secure) || !/^-?\d+$/.test(expiry) || !name) { badLines.push(lineNo); return }
  cookies.push({ domain, flag, path: cookiePath, secure, expiry: Number(expiry), name, value, line: lineNo })
})
if (spaceFixed) problems.push(`${spaceFixed} baris memakai spasi, bukan tab, sebagai pemisah kolom (editor mengubah tab jadi spasi).`)
if (badLines.length) problems.push(`${badLines.length} baris tidak bisa dibaca (kolom salah/rusak), baris nomor: ${badLines.slice(0, 15).join(', ')}${badLines.length > 15 ? ', ...' : ''}. Baris ini akan dibuang oleh --fix.`)

// ---- duplikat (domain + path + nama sama) ----
const seen = new Map()
cookies.forEach((c) => {
  const k = `${c.domain}|${c.path}|${c.name}`
  if (!seen.has(k)) seen.set(k, [])
  seen.get(k).push(c)
})
const dupes = [...seen.values()].filter((g) => g.length > 1)
if (dupes.length) {
  problems.push(`${dupes.length} cookie dobel (nama + domain sama, mis. cookie lama dan baru sama-sama ada): ` +
    dupes.slice(0, 8).map((g) => `${g[0].name}@${g[0].domain.replace(/^#HttpOnly_/, '')} (${g.length}x)`).join(', ') + (dupes.length > 8 ? ', ...' : ''))
}
const unique = [...seen.values()].map((g) => g[g.length - 1]) // yang paling bawah (paling baru) dipertahankan

// ---- kedaluwarsa ----
const now = Math.floor(Date.now() / 1000)
const expired = unique.filter((c) => c.expiry > 0 && c.expiry < now)
if (expired.length) warns.push(`${expired.length} cookie sudah kedaluwarsa: ` + expired.slice(0, 10).map((c) => `${c.name}@${c.domain.replace(/^#HttpOnly_/, '').replace(/^\./, '')}`).join(', '))

// ---- cookie penting per situs (sesuai PLATFORMS di modul/_inti/unduh.js) ----
const bare = (d) => d.replace(/^#HttpOnly_/, '').replace(/^\./, '').toLowerCase()
const SITES = [
  { label: 'Instagram', match: 'instagram.com', need: ['sessionid', 'csrftoken', 'ds_user_id'] },
  { label: 'Facebook', match: 'facebook.com', need: ['c_user', 'xs'] },
  { label: 'X/Twitter', match: 'x.com', alt: 'twitter.com', need: ['auth_token', 'ct0'] },
  { label: 'TikTok', match: 'tiktok.com', need: [] },
  { label: 'Niconico', match: 'nicovideo.jp', alt: 'nico.ms', need: ['user_session'] },
]
console.log(`\n📄 ${file}`)
console.log(`   ${cookies.length} baris cookie terbaca, ${unique.length} unik`)
console.log('   (YouTube sengaja tidak memakai cookie oleh bot; platform lain di atas.)')
for (const s of SITES) {
  const mine = unique.filter((c) => { const d = bare(c.domain); return d === s.match || d.endsWith('.' + s.match) || (s.alt && (d === s.alt || d.endsWith('.' + s.alt))) })
  if (!mine.length) { if (s.need.length) console.log(`   ${s.label}: ❌ belum ada cookie`); continue }
  const names = new Set(mine.map((c) => c.name))
  const missing = s.need.filter((n) => !names.has(n))
  console.log(`   ${s.label}: ${mine.length} cookie (${[...names].slice(0, 12).join(', ')}${names.size > 12 ? ', ...' : ''})`)
  if (missing.length) warns.push(`${s.label}: cookie penting tidak ada: ${missing.join(', ')}. Ekspor ulang saat sedang login.`)
}

// ===== Tes langsung (opsional, hanya dengan --live) =====
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
async function fetchT(url, opts, ms) {
  return fetch(url, { ...opts, signal: AbortSignal.timeout(ms) })
}
async function checkLive() {
  console.log('\n🌐 Tes langsung (--live)')
  const sa = envVal('SAUCENAO_API_KEY')
  if (!sa) {
    console.log('   SauceNAO : dilewati (SAUCENAO_API_KEY kosong)')
  } else {
    try {
      const fd = new FormData()
      fd.append('api_key', sa)
      fd.append('output_type', '2')
      fd.append('db', '999')
      fd.append('file', new Blob([PNG_1PX], { type: 'image/png' }), 'cek.png')
      const res = await fetchT('https://saucenao.com/search.php', { method: 'POST', body: fd }, 20000)
      if (res.status === 403) warns.push('SauceNAO menolak API key (HTTP 403). Periksa SAUCENAO_API_KEY.')
      else if (res.status === 429) warns.push('SauceNAO membatasi permintaan (HTTP 429); key belum bisa dipastikan, coba lagi nanti.')
      else if (!res.ok) warns.push(`SauceNAO menjawab HTTP ${res.status}; key belum bisa dipastikan.`)
      else console.log('   SauceNAO : ✅ key diterima (HTTP 200)')
    } catch (e) { warns.push('SauceNAO tidak bisa dihubungi: ' + String(e.message).split('\n')[0]) }
  }

  const pix = envVal('PIXIV_COOKIE')
  if (!pix) {
    console.log('   Pixiv    : dilewati (PIXIV_COOKIE kosong)')
  } else {
    try {
      const res = await fetchT('https://www.pixiv.net/ajax/search/artworks/blue%20archive?word=blue%20archive&order=date_d&mode=all&p=1&s_mode=s_tag&type=all&lang=en', {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', Referer: 'https://www.pixiv.net/', Cookie: pix },
      }, 20000)
      const uid = res.headers.get('x-userid')
      if (!res.ok) warns.push(`Pixiv menjawab HTTP ${res.status}; cookie belum bisa dipastikan.`)
      else if (!uid || uid === '0') warns.push('PIXIV_COOKIE tidak dianggap login oleh Pixiv (x-userid 0/kosong). Ekspor ulang cookie.')
      else console.log(`   Pixiv    : ✅ cookie login (userid ${mask(uid)})`)
    } catch (e) { warns.push('Pixiv tidak bisa dihubungi: ' + String(e.message).split('\n')[0]) }
  }

  let aiModel = ''
  try { aiModel = JSON.parse(fs.readFileSync('ai_config.json', 'utf8')).model || '' } catch {}
  try {
    const res = await fetchT('http://127.0.0.1:11434/api/tags', {}, 5000)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const models = (data.models || []).map((m) => String(m.name || m.model || '')).filter(Boolean)
    if (aiModel && !models.includes(aiModel)) warns.push(`Ollama jalan, tapi model "${aiModel}" tidak terpasang (ada: ${models.slice(0, 5).join(', ') || 'kosong'}). Jalankan: ollama pull ${aiModel}`)
    else console.log(`   Ollama   : ✅ jalan (${models.length} model${aiModel ? ', ' + aiModel + ' ada' : ''})`)
  } catch (e) {
    warns.push('Ollama tidak terdeteksi di 127.0.0.1:11434 (opsional, hanya untuk .ai).')
  }

  if (aiProvider === 'gemini') {
    const key = String(peng.ai_api_key || '')
    if (!key) {
      console.log('   Gemini   : dilewati (ai_api_key kosong)')
    } else {
      try {
        const { chatGemini } = require('./modul/_inti/apicadangan')
        const text = await chatGemini({
          url: peng.ai_api_url, key, model: peng.ai_api_model,
          messages: [{ role: 'user', content: 'Balas satu kata: ok' }], temperature: 0, maxTokens: 16,
        })
        console.log(`   Gemini   : ✅ key diterima${text ? ` (jawaban: ${text.replace(/\s+/g, ' ').slice(0, 40)})` : ''}`)
      } catch (e) {
        warns.push('Gemini gagal: ' + String(e.message).split(key).join('***').split('\n')[0])
      }
    }
  }
}

// ===== Ringkasan =====
function printSummary() {
  console.log()
  if (!problems.length) console.log('✅ Format cookies bersih, tidak ada masalah yang ditemukan.')
  else { console.log('❌ Masalah yang ditemukan:'); problems.forEach((p) => console.log('   • ' + p)) }
  if (warns.length) { console.log('\n⚠️ Peringatan:'); warns.forEach((w) => console.log('   • ' + w)) }
}

// ---- perbaikan ----
function runFix() {
  const eol = os.platform() === 'win32' ? '\r\n' : '\n'
  const out = ['# Netscape HTTP Cookie File']
  unique.forEach((c) => out.push([c.domain, c.flag, c.path, c.secure, c.expiry, c.name, c.value.trim()].join('\t')))
  const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
  fs.copyFileSync(file, backup)
  fs.writeFileSync(file, out.join(eol) + eol, 'utf8') // UTF-8 tanpa BOM
  console.log(`\n🛠️ Dirapikan: header ditulis ulang, akhir baris seragam (${eol === '\r\n' ? 'CRLF' : 'LF'}), pemisah kolom tab, duplikat dibuang.`)
  console.log(`   Cadangan file asli: ${backup}`)
  console.log('   Jalankan skrip ini sekali lagi (tanpa --fix) untuk memastikan hasilnya.')
}

;(async () => {
  if (live) await checkLive()
  printSummary()
  if (!fix) {
    if (problems.length) console.log('\nUntuk merapikan otomatis (cadangan dibuat dulu):\n   node cek-cookies.js "' + file + '" --fix')
    process.exitCode = problems.length ? 2 : 0
    return
  }
  runFix()
  process.exitCode = 0
})()

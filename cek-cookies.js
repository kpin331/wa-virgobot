#!/usr/bin/env node
// Pengecek & perapi file cookies.txt (format Netscape) untuk yt-dlp dan gallery-dl.
//
// Pakai:
//   node cek-cookies.js C:\stickerbot\cookies.txt          -> hanya memeriksa, TIDAK mengubah apa pun
//   node cek-cookies.js C:\stickerbot\cookies.txt --fix    -> bikin cadangan, lalu menulis file yang sudah dirapikan
//
// Nilai cookie (isi sessionid dan sejenisnya) TIDAK pernah dicetak ke layar, hanya nama dan jumlahnya.

const fs = require('fs')
const os = require('os')

const file = process.argv[2]
const fix = process.argv.includes('--fix')
if (!file || file.startsWith('--')) {
  console.log('Pakai: node cek-cookies.js <jalur cookies.txt> [--fix]')
  process.exit(1)
}

let buf
try { buf = fs.readFileSync(file) } catch (e) { console.log('❌ Tidak bisa membaca file:', e.message); process.exit(1) }
let text = buf.toString('utf8')

const problems = [] // masalah yang bisa bikin yt-dlp / gallery-dl gagal
const warns = []    // peringatan saja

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
  const [domain, flag, path, secure, expiry, name, value] = f
  if (!/^(TRUE|FALSE)$/.test(flag) || !/^(TRUE|FALSE)$/.test(secure) || !/^-?\d+$/.test(expiry) || !name) { badLines.push(lineNo); return }
  cookies.push({ domain, flag, path, secure, expiry: Number(expiry), name, value, line: lineNo })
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

// ---- cookie penting per situs ----
const bare = (d) => d.replace(/^#HttpOnly_/, '').replace(/^\./, '').toLowerCase()
const SITES = [
  { label: 'Instagram', match: 'instagram.com', need: ['sessionid', 'csrftoken', 'ds_user_id'] },
  { label: 'Facebook', match: 'facebook.com', need: ['c_user', 'xs'] },
  { label: 'X/Twitter', match: 'x.com', alt: 'twitter.com', need: ['auth_token', 'ct0'] },
  { label: 'TikTok', match: 'tiktok.com', need: [] },
]
console.log(`\n📄 ${file}`)
console.log(`   ${cookies.length} baris cookie terbaca, ${unique.length} unik\n`)
for (const s of SITES) {
  const mine = unique.filter((c) => { const d = bare(c.domain); return d === s.match || d.endsWith('.' + s.match) || (s.alt && (d === s.alt || d.endsWith('.' + s.alt))) })
  if (!mine.length) continue
  const names = new Set(mine.map((c) => c.name))
  const missing = s.need.filter((n) => !names.has(n))
  console.log(`   ${s.label}: ${mine.length} cookie (${[...names].slice(0, 12).join(', ')}${names.size > 12 ? ', ...' : ''})`)
  if (missing.length) warns.push(`${s.label}: cookie penting tidak ada: ${missing.join(', ')}. Ekspor ulang saat sedang login.`)
}

console.log()
if (!problems.length) console.log('✅ Format file bersih, tidak ada masalah yang ditemukan.')
else { console.log('❌ Masalah format yang ditemukan:'); problems.forEach((p) => console.log('   • ' + p)) }
if (warns.length) { console.log('\n⚠️ Peringatan:'); warns.forEach((w) => console.log('   • ' + w)) }

// ---- perbaikan ----
if (!fix) {
  if (problems.length) console.log('\nUntuk merapikan otomatis (cadangan dibuat dulu):\n   node cek-cookies.js "' + file + '" --fix')
  process.exit(problems.length ? 2 : 0)
}
const eol = os.platform() === 'win32' ? '\r\n' : '\n'
const out = ['# Netscape HTTP Cookie File']
unique.forEach((c) => out.push([c.domain, c.flag, c.path, c.secure, c.expiry, c.name, c.value.trim()].join('\t')))
const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
fs.copyFileSync(file, backup)
fs.writeFileSync(file, out.join(eol) + eol, 'utf8') // UTF-8 tanpa BOM
console.log(`\n🛠️ Dirapikan: header ditulis ulang, akhir baris seragam (${eol === '\r\n' ? 'CRLF' : 'LF'}), pemisah kolom tab, duplikat dibuang.`)
console.log(`   Cadangan file asli: ${backup}`)
console.log('   Jalankan skrip ini sekali lagi (tanpa --fix) untuk memastikan hasilnya.')

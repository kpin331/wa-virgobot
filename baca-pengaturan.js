// baca-pengaturan.js — membaca pengaturan.ini (satu-satunya tempat mengatur batas bot).
// Dimuat paling awal oleh virgobot.js. Tidak bergantung pada file lain dan TIDAK boleh membuat bot mati:
// nilai salah diganti nilai bawaan dan dicatat di `warnings`.
// Nilai bawaan di DEFS HARUS sama dengan yang tertulis di pengaturan.contoh.ini (bot tetap jalan walau file hilang).
// pengaturan.ini TIDAK ikut repo (lihat .gitignore): kalau belum ada, file itu disalin otomatis dari
// pengaturan.contoh.ini supaya pengguna tetap punya satu file untuk diedit dan `git pull` tidak bentrok.
// batas-ram.ps1 membaca tiga kunci dari file yang sama (tmp_maks_gb, ram_maks_gb, cpu_maks_persen).

const fs = require('fs')
const path = require('path')

const FILE = path.join(__dirname, 'pengaturan.ini')
const CONTOH = path.join(__dirname, 'pengaturan.contoh.ini')

// [kunci, bawaan, min, max, harusBulat]
const DEFS = [
  // unduh
  ['video_maks_mb', 100, 1, 2000, true],
  ['audio_maks_mb', 50, 1, 2000, true],
  ['foto_maks_mb', 16, 1, 100, true],
  ['lagu_maks_menit', 20, 1, 600, true],
  ['unduh_timeout_menit', 5, 1, 60, false],
  ['tinggi_maks_youtube', 720, 144, 4320, true],
  ['tinggi_maks_niconico', 720, 144, 4320, true],
  ['tinggi_maks_platform_lain', 1080, 144, 4320, true],
  ['galeri_maks_item', 20, 1, 100, true],
  ['tunggu_pilihan_dl_detik', 60, 10, 600, false],
  ['tunggu_pilihan_play_detik', 60, 10, 600, false],
  ['tunggu_pilihan_nndsearch_detik', 60, 10, 600, false],
  ['tunggu_pilihan_sauce_detik', 60, 10, 600, false],
  ['sauce_cooldown_menit', 3, 0, 1440, false],
  ['nnd_shorts_maks_detik', 60, 0, 600, true],
  // antrean
  ['proses_bersamaan_maks', 5, 1, 50, true],
  ['antrean_maks', 20, 1, 1000, true],
  ['jeda_antar_tugas_detik', 3, 0, 300, false],
  ['timeout_tugas_menit', 8, 1, 120, false],
  ['timeout_ffmpeg_menit', 5, 1, 120, false],
  ['jeda_balas_min_ms', 1000, 0, 60000, true],
  ['jeda_balas_maks_ms', 2000, 0, 60000, true],
  // penyimpanan
  ['tmp_maks_gb', 2, 0.1, 1000, false],
  ['cache_umur_menit', 60, 1, 10080, false],
  ['cache_item_maks_mb', 500, 1, 10000, true],
  ['cache_sapu_detik', 60, 5, 3600, false],
  ['tmp_umur_maks_menit', 30, 1, 10080, false],
  // media
  ['stiker_maks_detik', 6, 1, 10, true],
  ['stiker_sd_maks_detik', 6, 1, 10, true],
  ['pudin_maks_detik', 300, 5, 3600, true],
  ['burikin_maks_detik', 300, 5, 3600, true],
  ['tunggu_audio_smix_detik', 60, 10, 600, false],
  // status (modul/status, mode aman)
  ['status_aman_jeda_min_detik', 5, 0, 600, false],
  ['status_aman_jeda_maks_detik', 20, 0, 600, false],
  // gambar lokal (modul/hd, modul/rembg) dan API cadangan
  ['hd_skala', 2, 2, 4, true],
  ['hd_input_maks_px', 2560, 64, 8000, true],
  ['hd_timeout_menit', 5, 1, 60, false],
  ['waifu2x_noise', 1, -1, 3, true],
  ['realcugan_noise', -1, -1, 3, true],
  ['rembg_timeout_menit', 3, 1, 60, false],
  ['api_timeout_detik', 60, 10, 600, false],
  ['api_hasil_maks_mb', 40, 1, 200, true],
  // peluncur (dipakai batas-ram.ps1; di sini hanya divalidasi supaya salah ketik ketahuan)
  ['ram_maks_gb', 4, 0.5, 1024, false],
  ['cpu_maks_persen', 33, 1, 100, true],
]

// Kunci non-angka. [kunci, bawaan, jenis, opsi, rahasia]
//   jenis 'ya'      : ya/tidak (juga on/off, true/false, 1/0) -> boolean
//   jenis 'teks'    : teks bebas (boleh kosong)
//   jenis 'url'     : kosong atau diawali http:// / https://
//   jenis 'pilihan' : salah satu dari `opsi`
// rahasia = true: nilainya tidak pernah dicetak ke terminal/log.
// Kunci ada tapi dikosongkan = kosong dipakai apa adanya (mis. awalan header kosong); kunci tidak ada = bawaan.
const DEFS_TEKS = [
  // .hd / .remini / .upscale / .waifu2x
  ['hd_lokal', true, 'ya'],
  ['hd_kirim_sebagai', 'dokumen', 'pilihan', ['dokumen', 'gambar']],
  ['hd_mesin', 'waifu2x', 'pilihan', ['waifu2x', 'realcugan']],
  ['waifu2x_perintah', '', 'teks'],
  ['waifu2x_model', 'models-cunet', 'teks'],
  ['waifu2x_gpu', 'auto', 'teks'],
  ['realcugan_perintah', '', 'teks'],
  ['realcugan_model', 'models-se', 'teks'],
  ['realcugan_gpu', 'auto', 'teks'],
  ['hd_api_url', '', 'url'],
  ['hd_api_key', '', 'teks', null, true],
  ['hd_api_key_header', 'Authorization', 'teks'],
  ['hd_api_key_awalan', 'Bearer', 'teks'],
  ['hd_api_field', 'image', 'teks'],
  ['hd_api_param', '', 'teks'],
  ['hd_api_hasil', '', 'teks'],
  // .rembg
  ['rembg_lokal', true, 'ya'],
  ['rembg_perintah', '', 'teks'],
  ['rembg_model', 'u2net', 'teks'],
  ['rembg_api_url', '', 'url'],
  ['rembg_api_key', '', 'teks', null, true],
  ['rembg_api_key_header', 'Authorization', 'teks'],
  ['rembg_api_key_awalan', 'Bearer', 'teks'],
  ['rembg_api_field', 'image', 'teks'],
  ['rembg_api_param', '', 'teks'],
  ['rembg_api_hasil', '', 'teks'],
  // .ai (API cadangan: openai = kompatibel /chat/completions, gemini = API resmi Google)
  ['ai_lokal', true, 'ya'],
  ['ai_api_provider', 'openai', 'pilihan', ['openai', 'gemini']],
  ['ai_api_url', '', 'url'],
  ['ai_api_key', '', 'teks', null, true],
  ['ai_api_model', '', 'teks'],
]
const YA = new Set(['ya', 'y', 'on', 'true', '1', 'aktif', 'yes'])
const TIDAK = new Set(['tidak', 'n', 'off', 'false', '0', 'nonaktif', 'no', 'skip', 'lewati'])

function parseIni(text) {
  const out = new Map() // kunci -> { raw, line }
  const dup = []
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((ln, i) => {
    const t = ln.trim()
    if (!t || t[0] === '#' || t[0] === ';' || t[0] === '[') return
    const eq = t.indexOf('=')
    if (eq < 1) return
    const key = t.slice(0, eq).trim().toLowerCase()
    const raw = t.slice(eq + 1).replace(/[#;].*$/, '').trim() // catatan di ujung baris: `100 # ...`
    if (out.has(key)) dup.push(`baris ${i + 1}: "${key}" ditulis dua kali, yang terakhir dipakai`)
    // Kunci teks: catatan di ujung baris hanya dibuang bila diawali spasi (` # ...`), supaya URL/key yang berisi # atau ; tetap utuh
    const rawTeks = t.slice(eq + 1).replace(/\s+[#;].*$/, '').trim()
    out.set(key, { raw, rawTeks, line: i + 1 })
  })
  return { out, dup }
}

// Buat pengaturan.ini dari pengaturan.contoh.ini kalau belum ada (clone baru / file terhapus).
// Gagal menyalin bukan alasan bot berhenti: semua kunci tetap punya nilai bawaan di DEFS.
function siapkanFile() {
  try {
    if (fs.existsSync(FILE) || !fs.existsSync(CONTOH)) return false
    fs.copyFileSync(CONTOH, FILE)
    return true
  } catch { return false }
}

function muatPengaturan() {
  const v = {}
  const set = new Set() // kunci yang diisi file dengan nilai sah
  const warnings = []
  const berubah = [] // "kunci=nilai" yang berbeda dari bawaan
  for (const [k, d] of DEFS) v[k] = d

  const dibuat = siapkanFile()
  let text = null
  try { text = fs.readFileSync(FILE, 'utf8') } catch (e) {
    warnings.push(`⚠️ pengaturan.ini tidak bisa dibaca (${e.code || e.message}), semua batas memakai nilai bawaan`)
    return { v, set, warnings, berubah, file: FILE, ada: false, dibuat }
  }

  const { out, dup } = parseIni(text)
  for (const d of dup) warnings.push(`⚠️ pengaturan.ini ${d}`)

  for (const d of DEFS_TEKS) v[d[0]] = d[1]
  const known = new Set([...DEFS.map((d) => d[0]), ...DEFS_TEKS.map((d) => d[0])])
  for (const [k, e] of out) {
    if (!known.has(k)) warnings.push(`⚠️ pengaturan.ini baris ${e.line}: kunci "${k}" tidak dikenal (salah ketik?), diabaikan`)
  }

  // Setelah update bot, contoh bisa punya kunci baru yang belum ada di file pengguna.
  // Tidak disalin otomatis (file pengguna tidak diubah tanpa izin), cukup diingatkan sekali.
  let baru = []
  try {
    const contoh = parseIni(fs.readFileSync(CONTOH, 'utf8')).out
    baru = [...contoh.keys()].filter((k) => !out.has(k) && known.has(k))
    if (baru.length) warnings.push(`⚠️ pengaturan.ini tidak memuat kunci dari pengaturan.contoh.ini: ${baru.join(', ')} (bot memakai nilai bawaan; salin barisnya agar bisa diatur)`)
  } catch {}

  for (const [k, def, min, max, int] of DEFS) {
    const e = out.get(k)
    if (!e) { if (!baru.includes(k)) warnings.push(`⚠️ pengaturan.ini: "${k}" tidak ada, memakai bawaan ${def}`); continue }
    const s = e.raw.replace(',', '.')
    const n = /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
    let why = ''
    if (!Number.isFinite(n)) why = 'bukan angka'
    else if (int && !Number.isInteger(n)) why = 'harus bilangan bulat'
    else if (n < min || n > max) why = `di luar rentang ${min}-${max}`
    if (why) { warnings.push(`⚠️ pengaturan.ini baris ${e.line}: ${k} = "${e.raw}" ${why}, memakai bawaan ${def}`); continue }
    v[k] = n
    set.add(k)
    if (n !== def) berubah.push(`${k}=${n}`)
  }

  for (const [k, def, jenis, opsi, rahasia] of DEFS_TEKS) {
    const e = out.get(k)
    if (!e) { if (!baru.includes(k)) warnings.push(`⚠️ pengaturan.ini: "${k}" tidak ada, memakai bawaan${rahasia ? '' : ` ${JSON.stringify(def)}`}`); continue }
    const val = e.rawTeks
    let hasil = val
    let why = ''
    if (jenis === 'ya') {
      const l = val.toLowerCase()
      if (YA.has(l)) hasil = true
      else if (TIDAK.has(l)) hasil = false
      else why = 'harus ya atau tidak'
    } else if (jenis === 'url') {
      if (val && !/^https?:\/\/\S+$/i.test(val)) why = 'harus diawali http:// atau https://'
    } else if (jenis === 'pilihan') {
      hasil = val.toLowerCase()
      if (!opsi.includes(hasil)) why = `harus salah satu dari: ${opsi.join(', ')}`
    }
    if (why) { warnings.push(`⚠️ pengaturan.ini baris ${e.line}: ${k} ${rahasia ? '' : `= "${val}" `}${why}, memakai bawaan`); continue }
    v[k] = hasil
    set.add(k)
    if (hasil !== def) berubah.push(rahasia ? `${k}=(diisi)` : `${k}=${hasil}`)
  }

  // Pemeriksaan antar-nilai
  if (v.jeda_balas_maks_ms < v.jeda_balas_min_ms) {
    warnings.push(`⚠️ pengaturan.ini: jeda_balas_maks_ms (${v.jeda_balas_maks_ms}) lebih kecil dari jeda_balas_min_ms (${v.jeda_balas_min_ms}), keduanya memakai bawaan`)
    v.jeda_balas_min_ms = 1000
    v.jeda_balas_maks_ms = 2000
    for (const k of ['jeda_balas_min_ms', 'jeda_balas_maks_ms']) { const i = berubah.findIndex((x) => x.startsWith(k + '=')); if (i >= 0) berubah.splice(i, 1) }
  }
  if (v.timeout_tugas_menit <= v.unduh_timeout_menit) {
    warnings.push(`⚠️ pengaturan.ini: timeout_tugas_menit (${v.timeout_tugas_menit}) tidak lebih besar dari unduh_timeout_menit (${v.unduh_timeout_menit}); unduhan bisa terpotong oleh batas tugas`)
  }
  return { v, set, warnings, berubah, file: FILE, ada: true, dibuat }
}

module.exports = { muatPengaturan, DEFS, DEFS_TEKS, FILE, CONTOH }

// restore-auth.js — pulihkan folder auth dari auth_backup (bot harus dalam keadaan mati)
//   node restore-auth.js        -> pulihkan backup sah yang paling baru
//   node restore-auth.js 2      -> pulihkan backup sah terbaru ke-2 (kalau yang terbaru ternyata bermasalah)
//   node restore-auth.js list   -> hanya tampilkan daftar backup
const fs = require('fs')
const path = require('path')
process.chdir(__dirname)

const AUTH_DIR = 'auth'
const BACKUP_DIR = 'auth_backup'
const arg = (process.argv[2] || '').trim().toLowerCase()

// Bot masih jalan?
try {
  const pid = Number(fs.readFileSync('bot.lock', 'utf8'))
  if (pid) {
    let alive = false
    try { process.kill(pid, 0); alive = true } catch (e) { alive = e.code === 'EPERM' }
    if (alive) {
      console.log(`❌ Bot masih berjalan (PID ${pid}). Tutup bot dulu (Ctrl+C, tunggu "aman ditutup"), lalu ulangi.`)
      process.exit(1)
    }
  }
} catch {}

const linked = (dir) => {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8'))
    return !!(c && (c.me || c.account || c.registered))
  } catch { return false }
}
let names = []
try {
  names = fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^auth-\d{8}-\d{6}$/.test(d.name))
    .map((d) => d.name).sort().reverse()
} catch {}
const pretty = (n) => {
  const m = n.match(/^auth-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}:${m[6]}` : n
}
const valid = names.filter((n) => linked(path.join(BACKUP_DIR, n)))

if (!names.length) { console.log('❌ Tidak ada backup di folder auth_backup.'); process.exit(1) }
console.log('Backup yang tersedia (terbaru dulu):')
valid.forEach((n, i) => console.log(`  ${i + 1}. ${pretty(n)}`))
if (names.length !== valid.length) console.log(`  (${names.length - valid.length} backup tidak sah dilewati)`)
if (arg === 'list') process.exit(0)

const nth = arg ? Number(arg) : 1
if (!Number.isInteger(nth) || nth < 1 || nth > valid.length) {
  console.log(`❌ Pilihan tidak valid. Gunakan angka 1 sampai ${valid.length}, atau "list".`)
  process.exit(1)
}
const pick = valid[nth - 1]
const stamp = () => {
  const d = new Date(); const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
try {
  let moved = null
  if (fs.existsSync(AUTH_DIR)) { moved = `auth_rusak-${stamp()}`; fs.renameSync(AUTH_DIR, moved) }
  fs.cpSync(path.join(BACKUP_DIR, pick), AUTH_DIR, { recursive: true })
  const olds = fs.readdirSync('.').filter((f) => /^auth_rusak-\d{8}-\d{6}$/.test(f)).sort()
  for (const o of olds.slice(0, Math.max(0, olds.length - 2))) fs.rmSync(o, { recursive: true, force: true })
  console.log(`\n✅ Auth dipulihkan dari backup ${nth} (${pretty(pick)}).`)
  if (moved) console.log(`   Folder auth lama disimpan sebagai ${moved}.`)
  console.log('   Sekarang nyalakan bot seperti biasa (start.bat).')
} catch (e) {
  console.log('❌ Gagal memulihkan:', e.message, '\n   Pastikan bot dan jendela lain yang memakai folder auth sudah ditutup.')
  process.exit(1)
}

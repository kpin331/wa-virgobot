// modul/_inti/sistem.js — pemantauan CPU/RAM/disk dan versi Baileys (untuk .ping/.info).
// Di-require langsung oleh virgobot8.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const { BOT_CPU_LIMIT_PERCENT, execFileP, fs, os, path, sleep } = core
const fmtUptime = (s) => {
  s = Math.floor(s)
  return `${Math.floor(s / 3600)} jam ${Math.floor((s % 3600) / 60)} menit ${s % 60} detik`
}

// Pemakaian CPU seluruh laptop (%), diukur selama 0,5 detik
async function cpuUsage() {
  const snap = () => os.cpus().reduce((a, c) => {
    const total = Object.values(c.times).reduce((x, y) => x + y, 0)
    return { idle: a.idle + c.times.idle, total: a.total + total }
  }, { idle: 0, total: 0 })
  const a = snap(); await sleep(500); const b = snap()
  const total = b.total - a.total
  return total > 0 ? Math.round(100 * (1 - (b.idle - a.idle) / total)) : 0
}
const fmtGB = (n) => `${(n / 1073741824).toFixed(1)} GB`

// Info batas RAM. Variabel ini hanya diisi batas-ram.ps1 setelah batas berhasil dipasang.
async function ramLimitInfo() {
  const limit = Number(process.env.BOT_RAM_LIMIT_GB)
  const root = Number(process.env.BOT_LAUNCHER_PID)
  if (!limit || !root) return '🔒 Batas RAM bot: tidak aktif'
  const head = `🔒 Batas RAM bot: ${limit} GB (aktif)`
  try {
    // Jumlahkan memori peluncur dan semua proses turunannya, kecuali proses pengukur ini
    const script = `$all = Get-CimInstance Win32_Process; $ids = @(${root}); ` +
      `do { $new = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId -and $_.ProcessId -ne $PID }); ` +
      `$ids += @($new | ForEach-Object { $_.ProcessId }) } while ($new.Count); ` +
      `($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object PrivatePageCount -Sum).Sum`
    const { stdout } = await execFileP('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 15000 })
    const used = Number(stdout.trim())
    if (!used) throw new Error('kosong')
    const max = limit * 1073741824
    return `${head}\n📈 Dipakai bot + proses turunan: ${fmtGB(used)} / ${limit} GB (${Math.round((used / max) * 100)}%)\n🟢 Sisa jatah: ${fmtGB(Math.max(0, max - used))}`
  } catch { return `${head}\n📈 Pemakaian total: tidak terbaca` }
}

// Versi Baileys yang terpasang (hanya untuk ditampilkan di .ping, '-' kalau tidak terbaca)
const BAILEYS_VERSION = (() => {
  try { return require('@whiskeysockets/baileys/package.json').version } catch {}
  try {
    const p = path.join(path.dirname(require.resolve('@whiskeysockets/baileys')), '..', 'package.json')
    return JSON.parse(fs.readFileSync(p, 'utf8')).version
  } catch {}
  return '-'
})()

// Pemakaian CPU bot, dalam % dari TOTAL CPU laptop (satuan yang sama dengan batas CPU di batas-ram.ps1).
// node = proses Node.js saja. tree = peluncur + Node.js + semua proses turunan (ffmpeg, yt-dlp, gallery-dl),
// yaitu kelompok yang dibatasi oleh batas CPU. tree = null kalau tidak terbaca (bukan Windows / PowerShell gagal).
// Pengukuran memakan sekitar 1-3 detik.
async function botCpuUsage() {
  const cores = os.cpus().length || 1
  const n0 = process.cpuUsage()
  const h0 = process.hrtime.bigint()
  let tree = null
  try {
    const root = Number(process.env.BOT_LAUNCHER_PID) || process.pid
    // Dua kali ambil waktu CPU tiap proses (jeda 1 detik). Proses pengukur sendiri tidak ikut dihitung.
    const script = `$self = $PID; $root = ${root}; ` +
      `function Snap { $all = Get-CimInstance Win32_Process; $t = [DateTime]::UtcNow.Ticks; $ids = @($root); ` +
      `do { $new = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId }); ` +
      `$ids += @($new | ForEach-Object { $_.ProcessId }) } while ($new.Count); ` +
      `$m = @{}; foreach ($p in $all) { if ($ids -contains $p.ProcessId -and $p.ProcessId -ne $self -and $p.CommandLine -notlike '*Win32_Process*') { ` +
      `$m[[int]$p.ProcessId] = [double]$p.KernelModeTime + [double]$p.UserModeTime } }; ` +
      `return @{ T = $t; M = $m } }; ` +
      `$a = Snap; Start-Sleep -Milliseconds 1000; $b = Snap; $d = 0.0; ` +
      `foreach ($k in $b.M.Keys) { $cur = $b.M[$k]; if ($a.M.ContainsKey($k)) { $d += [Math]::Max(0.0, $cur - $a.M[$k]) } else { $d += $cur } }; ` +
      `Write-Output ('{0} {1}' -f [int64]$d, [int](($b.T - $a.T) / 10000))`
    const { stdout } = await execFileP('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 20000 })
    const [d, ms] = stdout.trim().split(/\s+/).map(Number) // d = waktu CPU (satuan 100 ns), ms = lama jendela ukur
    if (Number.isFinite(d) && Number.isFinite(ms) && ms > 0) tree = Math.min(100, (d / 10000) / (ms * cores) * 100)
  } catch {}
  const u = process.cpuUsage(n0)
  const wall = Number(process.hrtime.bigint() - h0) / 1e6
  const node = wall > 0 ? Math.min(100, ((u.user + u.system) / 1000) / (wall * cores) * 100) : 0
  return { node, tree, cores }
}

// Info batas CPU. Variabel BOT_CPU_LIMIT_PERCENT hanya diisi batas-ram.ps1 setelah batas berhasil dipasang.
function cpuLimitInfo(cpu) {
  const limit = BOT_CPU_LIMIT_PERCENT
  if (!limit) return '🔒 Batas CPU bot: tidak aktif'
  const cores = cpu?.cores || os.cpus().length || 1
  const head = `🔒 Batas CPU bot: ${limit}% dari total CPU (aktif)\n` +
    `⚙️ Setara ±${((cores * limit) / 100).toFixed(1)} dari ${cores} thread (batas keras, bot di-throttle kalau melewati)`
  if (cpu?.tree == null) return `${head}\n📈 CPU bot + proses turunan: tidak terbaca`
  const used = cpu.tree
  const pct = Math.round((used / limit) * 100)
  return `${head}\n📈 CPU bot + proses turunan: ${used.toFixed(1)}% / ${limit}% (${Math.min(100, pct)}% dari jatah)\n` +
    `${pct >= 90 ? '🔴' : '🟢'} Sisa jatah CPU: ${Math.max(0, limit - used).toFixed(1)}%` + (pct >= 90 ? ' (hampir habis, bot bisa melambat)' : '')
}

return { fmtUptime, cpuUsage, fmtGB, ramLimitInfo, BAILEYS_VERSION, botCpuUsage, cpuLimitInfo }
}

# Menjalankan VirgoBot dengan batas RAM, CPU, dan penyimpanan
# Batas RAM dan CPU berlaku untuk gabungan node, ffmpeg, yt-dlp, dan gallery-dl.
#
# CARA MENGGANTI BATAS:
#   Semua angka sekarang diatur di file pengaturan.ini (satu folder dengan file ini):
#     ram_maks_gb      = batas RAM total (GB)
#     cpu_maks_persen  = batas CPU total (persen, 1-100)
#     tmp_maks_gb      = batas folder tmp (GB)
#   Ubah di sana, simpan, tutup bot beserta jendela PowerShell-nya, lalu jalankan lagi.
#   Kalau pengaturan.ini belum ada, file itu disalin otomatis dari pengaturan.contoh.ini.
#   Angka di bawah ini HANYA cadangan bila pengaturan.ini hilang atau isinya salah.

# ================= NILAI CADANGAN =================
$LimitGB = 4
$CpuPercent = 33
$DiskGB = 2
# ============ AKHIR NILAI CADANGAN ================

# Membaca pengaturan.ini (baris "kunci = nilai"; baris berawalan # atau ; atau [ diabaikan).
# Nilai salah tidak menghentikan peluncuran: dipakai nilai cadangan di atas dan muncul peringatan.
function Baca-Ini([string]$file) {
  $h = @{}
  foreach ($line in (Get-Content -LiteralPath $file -Encoding UTF8)) {
    $t = $line.Trim()
    if ($t.Length -eq 0) { continue }
    if ($t.StartsWith('#') -or $t.StartsWith(';') -or $t.StartsWith('[')) { continue }
    $i = $t.IndexOf('=')
    if ($i -lt 1) { continue }
    $k = $t.Substring(0, $i).Trim().ToLower()
    $v = ($t.Substring($i + 1) -replace '[#;].*$', '').Trim()
    $h[$k] = $v
  }
  return $h
}
function Ambil-Angka($h, [string]$key, [double]$def, [double]$min, [double]$max, [bool]$bulat) {
  if (-not $h.ContainsKey($key)) { Write-Host "PERINGATAN: '$key' tidak ada di pengaturan.ini, dipakai cadangan $def"; return $def }
  $n = 0.0
  $s = ([string]$h[$key]).Replace(',', '.')
  # Pola sama dengan baca-pengaturan.js: hanya angka biasa (bukan 1e3, .5, +5)
  if ($s -notmatch '^-?\d+(\.\d+)?$') { Write-Host "PERINGATAN: $key = '$($h[$key])' bukan angka, dipakai cadangan $def"; return $def }
  $ok = [double]::TryParse($s, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$n)
  if (-not $ok) { Write-Host "PERINGATAN: $key = '$($h[$key])' bukan angka, dipakai cadangan $def"; return $def }
  if ($bulat -and ($n -ne [math]::Floor($n))) { Write-Host "PERINGATAN: $key harus bilangan bulat, dipakai cadangan $def"; return $def }
  if ($n -lt $min -or $n -gt $max) { Write-Host "PERINGATAN: $key = $n di luar rentang $min-$max, dipakai cadangan $def"; return $def }
  return $n
}
$IniFile = Join-Path $PSScriptRoot 'pengaturan.ini'
$ContohFile = Join-Path $PSScriptRoot 'pengaturan.contoh.ini'
# Sama seperti baca-pengaturan.js: pengaturan.ini tidak ikut repo, jadi buat dari contoh saat pertama kali.
if (-not (Test-Path -LiteralPath $IniFile) -and (Test-Path -LiteralPath $ContohFile)) {
  try {
    Copy-Item -LiteralPath $ContohFile -Destination $IniFile
    Write-Host "pengaturan.ini belum ada, dibuat otomatis dari pengaturan.contoh.ini"
  } catch {}
}
if (Test-Path -LiteralPath $IniFile) {
  try {
    $ini = Baca-Ini $IniFile
    $LimitGB = Ambil-Angka $ini 'ram_maks_gb' $LimitGB 0.5 1024 $false
    $CpuPercent = [int](Ambil-Angka $ini 'cpu_maks_persen' $CpuPercent 1 100 $true)
    $DiskGB = Ambil-Angka $ini 'tmp_maks_gb' $DiskGB 0.1 1000 $false
  } catch {
    Write-Host "PERINGATAN: pengaturan.ini gagal dibaca ($($_.Exception.Message)), dipakai nilai cadangan"
  }
} else {
  Write-Host "PERINGATAN: pengaturan.ini tidak ditemukan, dipakai nilai cadangan"
}

$ErrorActionPreference = 'Stop'

Add-Type -IgnoreWarnings -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class BotJob {
  [StructLayout(LayoutKind.Sequential)] struct BASIC {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)] struct CPU {
    public uint ControlFlags, CpuRate;
  }
  [StructLayout(LayoutKind.Sequential)] struct IO {
    public ulong a, b, c, d, e, f;
  }
  [StructLayout(LayoutKind.Sequential)] struct EXT {
    public BASIC Basic;
    public IO Io;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int cls, ref EXT info, int len);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int cls, ref CPU info, int len);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  public static void Limit(ulong bytes, uint cpuPercent) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    EXT info = new EXT();
    info.Basic.LimitFlags = 0x200; // JOB_OBJECT_LIMIT_JOB_MEMORY
    info.JobMemoryLimit = new UIntPtr(bytes);
    if (!SetInformationJobObject(job, 9, ref info, Marshal.SizeOf(typeof(EXT)))) throw new System.ComponentModel.Win32Exception();
    CPU cpu = new CPU();
    cpu.ControlFlags = 0x1 | 0x4; // CPU_RATE_CONTROL_ENABLE | HARD_CAP
    cpu.CpuRate = cpuPercent * 100; // satuan 1/100 persen
    if (!SetInformationJobObject(job, 15, ref cpu, Marshal.SizeOf(typeof(CPU)))) throw new System.ComponentModel.Win32Exception();
    if (!AssignProcessToJobObject(job, GetCurrentProcess())) throw new System.ComponentModel.Win32Exception();
  }
}
"@

[BotJob]::Limit([uint64]($LimitGB * 1GB), [uint32]$CpuPercent)
Write-Host "Batas memori bot: $LimitGB GB"
Write-Host "Batas CPU bot: $CpuPercent%"
$env:BOT_RAM_LIMIT_GB = "$LimitGB"
$env:BOT_DISK_LIMIT_GB = "$DiskGB"
$env:BOT_CPU_LIMIT_PERCENT = "$CpuPercent"
$env:BOT_LAUNCHER_PID = "$PID"
Write-Host "Batas penyimpanan bot (tmp): $DiskGB GB"
Set-Location -LiteralPath $PSScriptRoot
try {
  node virgobot.js
} finally {
  # Saat Ctrl+C, PowerShell bisa berhenti lebih dulu. Tunggu node selesai menyimpan auth
  # (maksimal 20 detik) supaya jendela tidak tertutup sebelum penyimpanan tuntas.
  $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$PID" -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'node.exe' })
  if ($kids.Count -gt 0) {
    Write-Host "Menunggu bot selesai menyimpan auth..."
    foreach ($k in $kids) { Wait-Process -Id $k.ProcessId -Timeout 20 -ErrorAction SilentlyContinue }
  }
}

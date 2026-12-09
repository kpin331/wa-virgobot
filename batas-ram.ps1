# Menjalankan VirgoBot dengan batas RAM, CPU, dan penyimpanan
# Batas RAM dan CPU berlaku untuk gabungan node, ffmpeg, yt-dlp, dan gallery-dl.
#
# CARA MENGGANTI BATAS:
#   1. Ubah angka di bagian PENGATURAN di bawah (hanya angka setelah tanda =).
#   2. Simpan file (di Notepad: Ctrl+S).
#   3. Tutup bot beserta jendela PowerShell-nya, lalu jalankan lagi file ini.

# ================= PENGATURAN =================

# Batas RAM total, dalam GB. Contoh: 3, 4, 5, atau 2.5 (pakai titik, bukan koma).
# Sisakan minimal 3 GB untuk Windows (laptop 8 GB: sebaiknya maksimal 5).
$LimitGB = 4

# Batas CPU total, dalam persen. Angka bulat 1-100, tanpa tanda %.
# Saran: 50-60 kalau laptop sambil dipakai, 70 normal, 80-85 kalau khusus untuk bot.
$CpuPercent = 33

# Batas penyimpanan file sementara bot (folder tmp), dalam GB. Contoh: 1, 2, 5.
# Harus lebih dari 0. Ini bukan batas untuk seluruh disk laptop.
$DiskGB = 2

# ============ AKHIR PENGATURAN ================
# Bagian di bawah ini tidak perlu diubah.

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
  node virgobot8.js
} finally {
  # Saat Ctrl+C, PowerShell bisa berhenti lebih dulu. Tunggu node selesai menyimpan auth
  # (maksimal 20 detik) supaya jendela tidak tertutup sebelum penyimpanan tuntas.
  $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$PID" -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'node.exe' })
  if ($kids.Count -gt 0) {
    Write-Host "Menunggu bot selesai menyimpan auth..."
    foreach ($k in $kids) { Wait-Process -Id $k.ProcessId -Timeout 20 -ErrorAction SilentlyContinue }
  }
}

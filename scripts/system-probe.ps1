<#
.SYNOPSIS
Read-only snapshot of CPU / RAM / GPU / disk load and the process table for the system-guard plugin.

.DESCRIPTION
Prints one JSON object to stdout:
  time, cpuPct, cpuLogical, ramTotalMB, ramAvailMB, ramUsedPct, commitPct,
  gpu (NVIDIA via nvidia-smi or $null), disks, diskBusyPct, diskQueue,
  procs[] (pid, ppid, name, ageS, cpu, wsMB, ioKBps, responding, cmd)

`cpu` is the per-process share of the whole machine (0..100), `ioKBps` is read+write bytes
per second. `cmd` is only filled for OpenCode processes and helper executables.

Used by `.opencode/plugins/system-guard.ts`; safe to run manually:
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/system-probe.ps1
#>
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$now = Get-Date
$logical = [Environment]::ProcessorCount
if ($logical -lt 1) { $logical = 1 }

# One shared local CIM session: each standalone Get-CimInstance costs 0.3-1 s, with a session most
# follow-up queries take 30-300 ms.
$cimArgs = @{}
$cimSession = New-CimSession
if ($cimSession) { $cimArgs.CimSession = $cimSession }

$cpuPct = 0
$cpuRow = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor @cimArgs | Where-Object { $_.Name -eq '_Total' } | Select-Object -First 1
if ($cpuRow) { $cpuPct = [double]$cpuRow.PercentProcessorTime }

$mem = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory @cimArgs
$os = Get-CimInstance Win32_OperatingSystem @cimArgs
$ramTotalMB = [int][math]::Round($os.TotalVisibleMemorySize / 1024)
if ($mem) {
  $ramAvailMB = [int]$mem.AvailableMBytes
  $commitPct = [int]$mem.PercentCommittedBytesInUse
} else {
  $ramAvailMB = [int][math]::Round($os.FreePhysicalMemory / 1024)
  $commitPct = 0
}
$ramUsedPct = [math]::Round((100 * ($ramTotalMB - $ramAvailMB)) / [math]::Max(1, $ramTotalMB), 1)

$gpu = $null
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) {
  $line = & nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits 2>$null | Select-Object -First 1
  if ($line) {
    $parts = ([string]$line) -split ','
    if ($parts.Count -ge 5) {
      $gpu = @{
        name = $parts[0].Trim()
        utilPct = [int]$parts[1]
        vramUsedMB = [int]$parts[2]
        vramTotalMB = [int]$parts[3]
        tempC = [int]$parts[4]
      }
    }
  }
}

$disks = @()
foreach ($d in (Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' @cimArgs)) {
  $disks += @{
    drive = [string]$d.DeviceID
    totalGB = [math]::Round([double]$d.Size / 1GB, 1)
    freeGB = [math]::Round([double]$d.FreeSpace / 1GB, 1)
  }
}
$diskBusyPct = 0
$diskQueue = 0
$pd = @(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk @cimArgs | Where-Object { $_.Name -ne '_Total' })
if ($pd.Count -gt 0) {
  $diskBusyPct = [int](($pd | Measure-Object PercentDiskTime -Maximum).Maximum)
  if ($diskBusyPct -gt 100) { $diskBusyPct = 100 }
  $diskQueue = [int](($pd | Measure-Object CurrentDiskQueueLength -Maximum).Maximum)
}

$perf = @{}
foreach ($row in (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process @cimArgs)) {
  $id = [int]$row.IDProcess
  if ($id -gt 0) {
    $perf[$id] = @{
      cpu = [double]$row.PercentProcessorTime / $logical
      io = [double]$row.IOReadBytesPersec + [double]$row.IOWriteBytesPersec
    }
  }
}

$respondingMap = @{}
foreach ($gp in (Get-Process)) {
  try { $respondingMap[$gp.Id] = [bool]$gp.Responding } catch {}
}

$cmdNamePattern = '^(node|chrome|msedge|powershell|pwsh|cmd|java|adb|tesseract|qemu-system-x86_64|esbuild|python|python3|bun|deno|browse|opencode-cli|opencode|OpenCode|opencode-pty)\.exe$'
$procs = @()
foreach ($p in (Get-CimInstance Win32_Process @cimArgs)) {
  $procId = [int]$p.ProcessId
  $name = [string]$p.Name
  $cmd = ''
  if ($name -match $cmdNamePattern) {
    $cmd = [string]$p.CommandLine
    $cmd = ($cmd -replace '\s+', ' ')
    if ($cmd.Length -gt 240) { $cmd = $cmd.Substring(0, 240) }
  }
  $ageS = 0
  if ($p.CreationDate) {
    $delta = ($now - $p.CreationDate).TotalSeconds
    if ($delta -gt 0) { $ageS = [int]$delta }
  }
  $perfRow = $perf[$procId]
  $cpuRaw = 0
  $ioKBps = 0
  if ($perfRow) {
    $cpuRaw = [math]::Round($perfRow.cpu, 1)
    $ioKBps = [math]::Round($perfRow.io / 1024, 1)
  }
  $resp = $true
  if ($respondingMap.ContainsKey($procId)) { $resp = $respondingMap[$procId] }
  $procs += @{
    pid = $procId
    ppid = [int]$p.ParentProcessId
    name = $name
    ageS = $ageS
    cpu = $cpuRaw
    wsMB = [math]::Round([double]$p.WorkingSetSize / 1MB, 1)
    ioKBps = $ioKBps
    responding = $resp
    cmd = $cmd
  }
}

$snapshot = [ordered]@{
  time = $now.ToUniversalTime().ToString('o')
  cpuPct = [int]$cpuPct
  cpuLogical = $logical
  ramTotalMB = $ramTotalMB
  ramAvailMB = $ramAvailMB
  ramUsedPct = $ramUsedPct
  commitPct = $commitPct
  gpu = $gpu
  disks = $disks
  diskBusyPct = $diskBusyPct
  diskQueue = $diskQueue
  procs = $procs
}
$snapshot | ConvertTo-Json -Depth 5 -Compress
if ($cimSession) { Remove-CimSession $cimSession }

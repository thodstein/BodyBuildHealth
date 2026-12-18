<#
.SYNOPSIS
Keeps Windows from entering automatic sleep while OpenCode agent sessions are running.

.DESCRIPTION
Calls SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) on its own thread so the
system stays awake during agent runs. The display may still turn off: running processes
(OpenCode server, agents, tools) keep working. The request stays in effect until this
process exits.

Used automatically by `.opencode/plugins/keep-awake.ts`, which starts it when an agent
session starts executing and kills it when every session is idle.

.PARAMETER ParentPid
Optional process id to watch. When that process is gone, the script exits within
10 seconds (covers a crashed OpenCode server that could not stop it).

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/keep-awake.ps1

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/keep-awake.ps1 -ParentPid 1234
#>
param(
  [int]$ParentPid = 0
)

$ErrorActionPreference = 'Stop'

if (-not ('KeepAwake.NativePower' -as [type])) {
  Add-Type -Namespace KeepAwake -Name NativePower -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)]
public static extern uint SetThreadExecutionState(uint esFlags);
'@
}

# PowerShell 5.1 parses hex >= 0x80000000 as a negative Int32, so use decimal literals.
$ES_CONTINUOUS = [uint32]2147483648 # 0x80000000: keep the request until reset or process exit
$ES_SYSTEM_REQUIRED = [uint32]1 # 0x00000001: block idle sleep (display is allowed to turn off)

$previous = [KeepAwake.NativePower]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)
if ($previous -eq 0) {
  $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
  Write-Error ('keep-awake: SetThreadExecutionState failed (Win32 error {0})' -f $code)
  exit 1
}

try {
  while ($true) {
    Start-Sleep -Seconds 10
    if ($ParentPid -gt 0) {
      $parent = Get-Process -Id $ParentPid -ErrorAction SilentlyContinue
      if ($null -eq $parent) { break }
    }
  }
} finally {
  [void][KeepAwake.NativePower]::SetThreadExecutionState($ES_CONTINUOUS)
}

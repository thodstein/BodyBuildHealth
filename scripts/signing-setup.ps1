#requires -Version 5.1
<#
.SYNOPSIS
  Подготовка и загрузка секретов подписи Windows (Authenticode) и iOS (Apple).

.DESCRIPTION
  Интерактивный помощник для Windows:
    1) генерирует ключ и CSR для Apple (OpenSSL из Git for Windows, Mac не нужен);
    2) собирает .p12 из скачанного в Apple Developer сертификата .cer;
    3) проверяет файлы, загружает секреты в GitHub Secrets (gh secret set)
       и по желанию запускает подписанные сборки (Android APK + iOS IPA + Windows).

  Файлы кладутся в .signing-local/ в корне репозитория (папка в .gitignore).

  Запуск без параметров — интерактивное меню:
    scripts\signing-setup.cmd

  Неинтерактивно:
    powershell -ExecutionPolicy Bypass -File scripts\signing-setup.ps1 -Action status
    ... -Action ios-csr
    ... -Action ios-p12
    ... -Action upload -DryRun
    ... -Action upload -Dispatch

  Пароли можно передать через переменные окружения HE_SIGN_WIN_PASS (пароль .pfx)
  и HE_SIGN_IOS_PASS (пароль .p12), иначе скрипт спросит их скрыто.
#>
param(
  [ValidateSet('menu', 'status', 'ios-csr', 'ios-p12', 'upload')]
  [string]$Action = 'menu',
  [string]$Dir = '',
  [switch]$DryRun,
  [switch]$Dispatch,
  [switch]$AutoYes
)

$ErrorActionPreference = 'Stop'
$script:RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $Dir) {
  $Dir = Join-Path $script:RepoRoot '.signing-local'
}
$script:SignDir = $Dir
$script:OpenSsl = $null

function Write-Step([string]$Text) { Write-Host "`n=== $Text ===" -ForegroundColor Cyan }
function Write-Ok([string]$Text) { Write-Host "  [OK] $Text" -ForegroundColor Green }
function Write-Warn([string]$Text) { Write-Host "  [!] $Text" -ForegroundColor Yellow }
function Write-Err([string]$Text) { Write-Host "  [ОШИБКА] $Text" -ForegroundColor Red }

function Find-OpenSsl {
  $candidates = @(
    'openssl',
    'C:\Program Files\Git\usr\bin\openssl.exe',
    'C:\Program Files\Git\mingw64\bin\openssl.exe',
    'C:\Program Files\OpenSSL-Win64\bin\openssl.exe',
    'C:\Program Files\OpenSSL\bin\openssl.exe'
  )
  foreach ($candidate in $candidates) {
    $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
  }
  throw 'OpenSSL не найден. Установите Git for Windows (в нём есть C:\Program Files\Git\usr\bin\openssl.exe) или OpenSSL.'
}

function Get-OpenSsl {
  if (-not $script:OpenSsl) { $script:OpenSsl = Find-OpenSsl }
  return $script:OpenSsl
}

function Invoke-Native {
  param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [string[]]$Arguments = @(),
    [switch]$Capture,
    [switch]$AllowFail
  )
  # В PowerShell 5.1 stderr нативного процесса при 2>&1 и ErrorActionPreference=Stop
  # превращается в terminating error даже при коде возврата 0 — поэтому глушим EAP
  # на время вызова и проверяем $LASTEXITCODE вручную.
  $oldEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($Capture) {
      $raw = & $Exe @Arguments 2>&1
      $code = $LASTEXITCODE
      $text = (@($raw | ForEach-Object { "$_" }) -join "`n").Trim()
      if (-not $AllowFail -and $code -ne 0) {
        throw "$(Split-Path $Exe -Leaf) $($Arguments -join ' ') завершился с кодом $code`n$text"
      }
      return [pscustomobject]@{ ExitCode = $code; Text = $text }
    }
    & $Exe @Arguments
    $code = $LASTEXITCODE
    if (-not $AllowFail -and $code -ne 0) {
      throw "$(Split-Path $Exe -Leaf) $($Arguments -join ' ') завершился с кодом $code"
    }
    return [pscustomobject]@{ ExitCode = $code; Text = '' }
  } finally {
    $ErrorActionPreference = $oldEap
  }
}

function Invoke-Ossl {
  param(
    [Parameter(Mandatory = $true)][string[]]$OsslArgs,
    [switch]$PassThruText
  )
  $exe = Get-OpenSsl
  $res = Invoke-Native -Exe $exe -Arguments $OsslArgs -Capture
  if ($PassThruText) { return $res.Text }
}

function Read-SecretValue {
  param([string]$Prompt, [string]$EnvName)
  $fromEnv = [Environment]::GetEnvironmentVariable($EnvName)
  if ($fromEnv) { return $fromEnv }
  $secure = Read-Host -Prompt $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Resolve-InputFile {
  param([string]$PreferredName, [string]$Pattern, [string]$Label)
  $preferred = Join-Path $script:SignDir $PreferredName
  if (Test-Path -LiteralPath $preferred) { return $preferred }
  if (-not (Test-Path -LiteralPath $script:SignDir)) { return $null }
  $found = @(Get-ChildItem -LiteralPath $script:SignDir -Filter $Pattern -File -ErrorAction SilentlyContinue)
  if ($found.Count -eq 1) { return $found[0].FullName }
  if ($found.Count -gt 1) {
    throw "В $($script:SignDir) несколько файлов по маске $Pattern ($Label). Переименуйте нужный в $PreferredName."
  }
  return $null
}

function Get-RepoSlug {
  try {
    $res = Invoke-Native -Exe 'gh' -Arguments @('repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner') -Capture -AllowFail
    if ($res.ExitCode -eq 0 -and $res.Text -match '^[^/]+/[^/]+$') { return $res.Text }
  } catch { <# fallback ниже #> }
  return 'thodstein/BodyBuildHealth'
}

function Assert-GhAuth {
  $res = Invoke-Native -Exe 'gh' -Arguments @('auth', 'status') -Capture -AllowFail
  if ($res.ExitCode -ne 0) {
    throw 'GitHub CLI (gh) не авторизован. Выполните: gh auth login'
  }
}

function Ensure-SignDir {
  if (-not (Test-Path -LiteralPath $script:SignDir)) {
    New-Item -ItemType Directory -Path $script:SignDir -Force | Out-Null
  }
}

# ------------------------------------------------------------------
# iOS: CSR + .p12 из .cer
# ------------------------------------------------------------------

function New-IosCsr {
  Ensure-SignDir
  $keyPath = Join-Path $script:SignDir 'ios-distribution.key'
  $csrPath = Join-Path $script:SignDir 'ios-distribution.csr'
  if (Test-Path -LiteralPath $keyPath) {
    Write-Warn "Ключ уже есть: $keyPath (не перезаписываю — он нужен для текущего CSR/сертификата)."
  } else {
    Invoke-Ossl @('genrsa', '-out', $keyPath, '2048')
    Write-Ok "Создан приватный ключ: $keyPath"
  }
  Invoke-Ossl @('req', '-new', '-sha256', '-key', $keyPath, '-out', $csrPath, '-subj', '/CN=Health Engine Distribution/O=Health Engine/C=RU')
  Write-Ok "Создан CSR: $csrPath"
  Write-Host @"

Дальше в браузере (нужен Apple Developer Program, $99/год):
  1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → +
     App ID: com.healthengine.app, включите capability HealthKit → Continue → Register.
  2. Certificates → + → Apple Distribution → Continue → Upload файл:
       $csrPath
     → скачайте distribution.cer и положите в:
       $($script:SignDir)\distribution.cer
  3. Profiles → + → App Store Connect (или Ad Hoc / Development) → App ID
     com.healthengine.app → выберите сертификат Apple Distribution → скачайте
     .mobileprovision и сохраните как:
       $($script:SignDir)\ios-profile.mobileprovision
  4. Вернитесь в меню, выберите «Сделать .p12 из .cer» (пункт 2), затем «Загрузить секреты».
"@
}

function Convert-IosCerToP12 {
  param([string]$Password)
  Ensure-SignDir
  $keyPath = Join-Path $script:SignDir 'ios-distribution.key'
  $cerPath = Resolve-InputFile 'distribution.cer' '*.cer' 'сертификат Apple .cer'
  if (-not (Test-Path -LiteralPath $keyPath)) {
    throw "Нет ключа $keyPath. Сначала выполните пункт 1 (сгенерировать CSR) на этой же машине."
  }
  if (-not $cerPath) {
    throw "Нет файла distribution.cer в $($script:SignDir). Скачайте сертификат из Apple Developer (Certificates → Apple Distribution) и положите как distribution.cer."
  }
  if (-not $Password) {
    $Password = Read-SecretValue 'Придумайте пароль для .p12 (запомните — он нужен при загрузке в GitHub Secrets)' 'HE_SIGN_IOS_PASS'
  }
  if ($Password.Length -lt 8) { Write-Warn 'Пароль .p12 короче 8 символов — лучше длиннее.' }
  $pemPath = Join-Path $script:SignDir 'distribution.pem'
  try {
    Invoke-Ossl @('x509', '-inform', 'DER', '-in', $cerPath, '-out', $pemPath)
  } catch {
    # На случай, если сертификат уже в PEM
    Invoke-Ossl @('x509', '-inform', 'PEM', '-in', $cerPath, '-out', $pemPath)
  }
  $p12Path = Join-Path $script:SignDir 'ios-cert.p12'
  if (Test-Path -LiteralPath $p12Path) {
    $answer = Read-Host "Файл $p12Path уже существует. Перезаписать? [y/N]"
    if ($answer -notmatch '^[yYдД]') { Write-Warn 'Оставляю существующий ios-cert.p12.'; return }
  }
  $env:HE_SIGN_OSSL_PASS = $Password
  try {
    $exported = $false
    $attempts = @(
      @('pkcs12', '-export', '-legacy', '-inkey', $keyPath, '-in', $pemPath, '-out', $p12Path, '-passout', 'env:HE_SIGN_OSSL_PASS'),
      @('pkcs12', '-export', '-certpbe', 'PBE-SHA1-3DES', '-keypbe', 'PBE-SHA1-3DES', '-inkey', $keyPath, '-in', $pemPath, '-out', $p12Path, '-passout', 'env:HE_SIGN_OSSL_PASS'),
      @('pkcs12', '-export', '-inkey', $keyPath, '-in', $pemPath, '-out', $p12Path, '-passout', 'env:HE_SIGN_OSSL_PASS')
    )
    foreach ($argsTry in $attempts) {
      try {
        Invoke-Ossl -OsslArgs $argsTry
        $exported = $true
        break
      } catch {
        if (Test-Path -LiteralPath $p12Path) { Remove-Item -LiteralPath $p12Path -Force -ErrorAction SilentlyContinue }
      }
    }
    if (-not $exported) { throw 'Не удалось собрать .p12 ни одним из вариантов OpenSSL.' }
  } finally {
    Remove-Item Env:HE_SIGN_OSSL_PASS -ErrorAction SilentlyContinue
  }
  Write-Ok "Создан $p12Path"
  Write-Host '  Пароль .p12 понадобится при загрузке секретов (пункт 3).'
}

# ------------------------------------------------------------------
# Проверки перед загрузкой
# ------------------------------------------------------------------

function Test-Pkcs12Readable {
  param([string]$Path, [string]$Password, [string]$EnvName)
  Set-Item -Path "Env:$EnvName" -Value $Password
  try {
    $exe = Get-OpenSsl
    $res = Invoke-Native -Exe $exe -Arguments @('pkcs12', '-in', $Path, '-passin', "env:$EnvName", '-noout') -Capture -AllowFail
    if ($res.ExitCode -ne 0) {
      $res = Invoke-Native -Exe $exe -Arguments @('pkcs12', '-in', $Path, '-passin', "env:$EnvName", '-noout', '-legacy') -Capture -AllowFail
    }
    return ($res.ExitCode -eq 0)
  } finally {
    Remove-Item "Env:$EnvName" -ErrorAction SilentlyContinue
  }
}

function Get-PfxSummary {
  param([string]$Path, [string]$Password)
  Set-Item -Path 'Env:HE_SIGN_CHECK_PASS' -Value $Password
  try {
    $pem = ''
    $variants = @(
      @('pkcs12', '-in', $Path, '-passin', 'env:HE_SIGN_CHECK_PASS', '-nokeys', '-clcerts', '-legacy'),
      @('pkcs12', '-in', $Path, '-passin', 'env:HE_SIGN_CHECK_PASS', '-nokeys', '-clcerts')
    )
    foreach ($argsTry in $variants) {
      try {
        $pem = Invoke-Ossl -OsslArgs $argsTry -PassThruText
        if ($pem) { break }
      } catch { <# пробуем следующий вариант #> }
    }
    if (-not $pem) { return '' }
    $lines = $pem -split "`r?`n"
    $start = -1
    for ($i = 0; $i -lt $lines.Length; $i++) {
      if ($lines[$i] -match 'BEGIN CERTIFICATE') { $start = $i; break }
    }
    if ($start -lt 0) { return '' }
    $certText = ($lines[$start..($lines.Length - 1)] -join "`n")
    $certFile = Join-Path $env:TEMP ("he-cert-" + [guid]::NewGuid().ToString('N') + ".pem")
    try {
      Set-Content -LiteralPath $certFile -Value $certText -Encoding ascii
      $summary = Invoke-Native -Exe (Get-OpenSsl) -Arguments @('x509', '-in', $certFile, '-noout', '-subject', '-enddate', '-ext', 'extendedKeyUsage') -Capture
      return $summary.Text
    } finally {
      Remove-Item -LiteralPath $certFile -Force -ErrorAction SilentlyContinue
    }
  } finally {
    Remove-Item Env:HE_SIGN_CHECK_PASS -ErrorAction SilentlyContinue
  }
}

function Get-IosProfileInfo {
  param([string]$Path, [string]$TeamId)
  $exe = Get-OpenSsl
  $res = Invoke-Native -Exe $exe -Arguments @('smime', '-verify', '-noverify', '-inform', 'DER', '-in', $Path) -Capture -AllowFail
  if ($res.ExitCode -ne 0) {
    $res = Invoke-Native -Exe $exe -Arguments @('cms', '-verify', '-noverify', '-inform', 'DER', '-in', $Path) -Capture -AllowFail
  }
  if ($res.ExitCode -ne 0) {
    throw "Не удалось прочитать provisioning profile ($Path). Убедитесь, что это .mobileprovision из Apple Developer."
  }
  $text = $res.Text
  $errors = @()
  if ($text -notmatch 'com\.healthengine\.app') { $errors += 'профиль не для bundle id com.healthengine.app' }
  if ($text -notmatch 'com\.apple\.developer\.healthkit') { $errors += 'в профиле нет HealthKit (включите capability HealthKit у App ID и пересоздайте профиль)' }
  if ($TeamId -and ($text -notmatch [regex]::Escape($TeamId))) { $errors += "профиль не содержит Team ID $TeamId" }
  if ($errors.Count -gt 0) { throw ("Профиль не подходит: " + ($errors -join '; ')) }

  $allDevices = $text -match '(?s)<key>ProvisionsAllDevices</key>\s*<true\s*/>'
  $hasProvisionedDevices = $text -match '<key>ProvisionedDevices</key>'
  $getTaskAllow = $text -match '(?s)<key>get-task-allow</key>\s*<true\s*/>'
  $method = 'app-store-connect'
  if ($allDevices) {
    $method = 'enterprise'
  } elseif ($hasProvisionedDevices) {
    if ($getTaskAllow) { $method = 'debugging' } else { $method = 'release-testing' }
  }
  return [pscustomobject]@{ ExportMethod = $method; HasDevices = $hasProvisionedDevices; GetTaskAllow = $getTaskAllow }
}

function Test-AscFiles {
  $key = Resolve-InputFile 'asc-key.p8' 'AuthKey_*.p8' 'ключ App Store Connect API'
  $keyId = Join-Path $script:SignDir 'asc-key-id.txt'
  $issuerId = Join-Path $script:SignDir 'asc-issuer-id.txt'
  if ($key -and (Test-Path -LiteralPath $keyId) -and (Test-Path -LiteralPath $issuerId)) {
    return [pscustomobject]@{
      Key = $key
      KeyId = (Get-Content -LiteralPath $keyId -Raw).Trim()
      IssuerId = (Get-Content -LiteralPath $issuerId -Raw).Trim()
    }
  }
  return $null
}

function Set-GhSecret {
  param([string]$Repo, [string]$Name, [string]$Value)
  if ($DryRun) {
    Write-Host ("  [dry-run] секрет {0} ({1} симв.)" -f $Name, $Value.Length)
    return
  }
  $res = Invoke-Native -Exe 'gh' -Arguments @('secret', 'set', $Name, '--repo', $Repo, '--body', $Value) -Capture -AllowFail
  if ($res.ExitCode -ne 0) { throw "gh secret set $Name завершился с ошибкой: $($res.Text)" }
  Write-Ok "Секрет $Name загружен"
}

function Get-NextVersion {
  $resolver = Join-Path $script:RepoRoot 'scripts\apk-version.mjs'
  if (Test-Path -LiteralPath $resolver) {
    try {
      $res = Invoke-Native -Exe 'node' -Arguments @($resolver, 'resolve', '--event', 'workflow_dispatch', '--ref', 'refs/heads/main') -Capture -AllowFail
      if ($res.ExitCode -eq 0) {
        $line = @($res.Text -split "`r?`n" | Where-Object { $_ -match '^version=' }) | Select-Object -First 1
        if ($line) { return ($line -replace '^version=', '').Trim() }
      }
    } catch { <# fallback ниже #> }
  }
  $latest = ''
  try {
    $res = Invoke-Native -Exe 'gh' -Arguments @('api', "repos/$(Get-RepoSlug)/releases/latest", '--jq', '.tag_name') -Capture -AllowFail
    if ($res.ExitCode -eq 0) { $latest = $res.Text.Trim().TrimStart('v') }
  } catch { <# ignore #> }
  $pkgVersion = ''
  try {
    $pkgPath = Join-Path $script:RepoRoot 'package.json'
    $pkgVersion = (Get-Content -LiteralPath $pkgPath -Raw | ConvertFrom-Json).version
  } catch { <# ignore #> }
  $base = @($latest, $pkgVersion) | Where-Object { $_ -match '^\d+\.\d+\.\d+$' } | Sort-Object { [version]$_ } | Select-Object -Last 1
  if (-not $base) { throw 'Не удалось определить текущую версию (package.json / GitHub Release).' }
  $v = [version]$base
  return ('{0}.{1}.{2}' -f $v.Major, $v.Minor, ($v.Build + 1))
}

function Invoke-Upload {
  Write-Step 'Проверка окружения'
  Assert-GhAuth
  $repo = Get-RepoSlug
  Write-Ok "GitHub репозиторий: $repo"
  if (-not (Test-Path -LiteralPath $script:SignDir)) {
    throw "Нет папки $($script:SignDir). Сначала подготовьте файлы (пункты 1–2 и подсказки скрипта)."
  }

  $winPfx = Resolve-InputFile 'windows-codesign.pfx' '*.pfx' 'сертификат Windows .pfx'
  if (-not $winPfx) {
    throw "Нет Windows-сертификата. Положите .pfx в $($script:SignDir)\windows-codesign.pfx (или единственный *.pfx в этой папке)."
  }

  $iosP12 = Resolve-InputFile 'ios-cert.p12' '*.p12' 'сертификат iOS .p12'
  $iosProfile = Resolve-InputFile 'ios-profile.mobileprovision' '*.mobileprovision' 'профиль iOS .mobileprovision'
  $iosKey = Join-Path $script:SignDir 'ios-distribution.key'
  $iosCer = Resolve-InputFile 'distribution.cer' '*.cer' 'сертификат Apple .cer'

  $iosPwd = ''
  if (-not $iosP12 -and (Test-Path -LiteralPath $iosKey) -and $iosCer) {
    Write-Warn 'Нет ios-cert.p12, но есть ключ и .cer — собираю .p12.'
    $iosPwd = Read-SecretValue 'Пароль для нового .p12' 'HE_SIGN_IOS_PASS'
    Convert-IosCerToP12 -Password $iosPwd
    $iosP12 = Resolve-InputFile 'ios-cert.p12' '*.p12' 'сертификат iOS .p12'
  }
  if (-not $iosP12) {
    throw "Нет ios-cert.p12. Положите .p12 в $($script:SignDir)\ios-cert.p12 (сделайте пунктом 2 скрипта из .cer + ключа)."
  }
  if (-not $iosProfile) {
    throw "Нет ios-profile.mobileprovision. Скачайте профиль в Apple Developer и положите в $($script:SignDir)\ios-profile.mobileprovision."
  }

  $teamIdPath = Join-Path $script:SignDir 'ios-team-id.txt'
  if (Test-Path -LiteralPath $teamIdPath) {
    $teamId = (Get-Content -LiteralPath $teamIdPath -Raw).Trim()
  } else {
    $teamId = ''
  }
  if (-not $teamId -or $teamId -notmatch '^[A-Z0-9]{10}$') {
    $teamId = (Read-Host 'IOS_TEAM_ID (10 символов, developer.apple.com → Membership details)').Trim()
    if ($teamId -notmatch '^[A-Z0-9]{10}$') { throw 'Team ID должен быть 10 символов (A-Z, 0-9).' }
    Set-Content -LiteralPath $teamIdPath -Value $teamId -Encoding ascii
  }

  $winPwd = Read-SecretValue 'Пароль от Windows .pfx' 'HE_SIGN_WIN_PASS'
  if (-not $winPwd) { throw 'Пустой пароль Windows .pfx.' }
  Write-Step 'Проверка сертификатов'
  if (-not (Test-Pkcs12Readable -Path $winPfx -Password $winPwd -EnvName 'HE_SIGN_WIN_PASS')) {
    throw 'Не удалось открыть Windows .pfx этим паролем (или файл повреждён).'
  }
  Write-Ok "Windows .pfx читается: $(Split-Path $winPfx -Leaf)"
  try {
    $pfxInfo = Get-PfxSummary -Path $winPfx -Password $winPwd
    if ($pfxInfo) { Write-Host ($pfxInfo -replace "`r?`n", ' | ') }
  } catch { Write-Warn 'Не удалось вывести сведения о сертификате (не критично).' }

  if (-not $iosPwd) { $iosPwd = Read-SecretValue 'Пароль от iOS .p12' 'HE_SIGN_IOS_PASS' }
  if (-not $iosPwd) { throw 'Пустой пароль iOS .p12.' }
  if (-not (Test-Pkcs12Readable -Path $iosP12 -Password $iosPwd -EnvName 'HE_SIGN_IOS_PASS')) {
    throw 'Не удалось открыть iOS .p12 этим паролем (или файл повреждён).'
  }
  Write-Ok "iOS .p12 читается: $(Split-Path $iosP12 -Leaf)"

  $profileInfo = Get-IosProfileInfo -Path $iosProfile -TeamId $teamId
  Write-Ok "Профиль подходит: bundle id com.healthengine.app, HealthKit есть, export_method=$($profileInfo.ExportMethod)"

  $asc = Test-AscFiles
  if ($asc) { Write-Ok 'Найдены ключи App Store Connect API (можно залить в TestFlight).' }

  Write-Step 'Загрузка секретов в GitHub'
  $secrets = [ordered]@{}
  $secrets['WINDOWS_CERTIFICATE_BASE64'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes($winPfx))
  $secrets['WINDOWS_CERTIFICATE_PASSWORD'] = $winPwd
  $secrets['IOS_CERTIFICATE_BASE64'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes($iosP12))
  $secrets['IOS_CERTIFICATE_PASSWORD'] = $iosPwd
  $secrets['IOS_PROVISIONING_PROFILE_BASE64'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes($iosProfile))
  $secrets['IOS_TEAM_ID'] = $teamId
  if ($asc) {
    $secrets['ASC_KEY_BASE64'] = [Convert]::ToBase64String([IO.File]::ReadAllBytes($asc.Key))
    $secrets['ASC_KEY_ID'] = $asc.KeyId
    $secrets['ASC_ISSUER_ID'] = $asc.IssuerId
  }
  foreach ($name in $secrets.Keys) {
    Set-GhSecret -Repo $repo -Name $name -Value $secrets[$name]
  }
  if ($DryRun) {
    Write-Warn 'DryRun: секреты не отправлены, сборки не запускаются.'
    return
  }

  $doDispatch = $false
  if ($Dispatch) {
    $doDispatch = $true
  } elseif (Read-Host 'Запустить подписанные сборки сейчас (общий релиз: Android APK + iOS IPA + Windows Setup)? [Y/n]' -notmatch '^[nNнН]') {
    $doDispatch = $true
  }
  if (-not $doDispatch) {
    Write-Host 'Секреты загружены. Запустить сборки можно позже: скрипт → пункт 3 с -Dispatch или gh workflow run ...'
    return
  }

  $version = ''
  try { $version = Get-NextVersion } catch { Write-Warn $_; }
  if (-not $version) { throw 'Не удалось вычислить следующую версию.' }
  Write-Step "Запуск сборок v$version"
  Write-Host "Будут запущены: android-apk, ios-build (export_method=$($profileInfo.ExportMethod)), windows-build."

  $uploadTf = 'false'
  if ($asc) {
    if ($AutoYes -or (Read-Host 'Залить подписанный IPA в TestFlight (upload=true)? [y/N]' -match '^[yYдД]')) {
      $uploadTf = 'true'
    }
  }

  $null = Invoke-Native -Exe 'gh' -Arguments @('workflow', 'run', 'android-apk.yml', '--repo', $repo, '--ref', 'main', '-f', "version=$version", '-f', 'publish=true') -Capture
  Start-Sleep -Seconds 3
  $null = Invoke-Native -Exe 'gh' -Arguments @('workflow', 'run', 'windows-build.yml', '--repo', $repo, '--ref', 'main', '-f', "version=$version", '-f', 'publish=true') -Capture
  Start-Sleep -Seconds 3
  $null = Invoke-Native -Exe 'gh' -Arguments @('workflow', 'run', 'ios-build.yml', '--repo', $repo, '--ref', 'main', '-f', "version=$version", '-f', 'publish=true', '-f', "export_method=$($profileInfo.ExportMethod)", '-f', "upload=$uploadTf") -Capture

  Write-Ok "Запущены сборки релиза v$version."
  Start-Sleep -Seconds 3
  $runs = Invoke-Native -Exe 'gh' -Arguments @('run', 'list', '--repo', $repo, '--limit', '6') -Capture -AllowFail
  if ($runs.Text) { Write-Host $runs.Text }
  Write-Host "`nСледить за прогрессом: gh run watch <id> --repo $repo"
}

# ------------------------------------------------------------------
# Статус и меню
# ------------------------------------------------------------------

function Show-Status {
  Write-Step 'Статус подписи'
  Write-Host "  Папка файлов: $($script:SignDir)"
  if (Test-Path -LiteralPath $script:SignDir) {
    $items = @(
      @('windows-codesign.pfx', '*.pfx', 'Windows сертификат .pfx'),
      @('ios-distribution.key', 'iOS ключ (генерит скрипт)'),
      @('ios-distribution.csr', 'iOS CSR (генерит скрипт)'),
      @('distribution.cer', 'Apple Distribution .cer (скачать в Apple)'),
      @('ios-cert.p12', 'iOS сертификат .p12 (собрать пунктом 2)'),
      @('ios-profile.mobileprovision', 'iOS provisioning profile'),
      @('ios-team-id.txt', 'Team ID (10 символов)'),
      @('asc-key.p8', 'App Store Connect API key (опционально)')
    )
    foreach ($item in $items) {
      $name = $item[0]
      $label = $item[1]
      $pattern = $item[2]
      $present = $null
      if ($pattern) {
        $present = Resolve-InputFile $name $pattern $label
      } else {
        $p = Join-Path $script:SignDir $name
        if (Test-Path -LiteralPath $p) { $present = $p }
      }
      if ($present) {
        Write-Host ("  [есть]  {0} ({1})" -f $name, $label) -ForegroundColor Green
      } else {
        Write-Host ("  [нет]   {0} ({1})" -f $name, $label) -ForegroundColor DarkGray
      }
    }
  } else {
    Write-Warn 'Папка ещё не создана.'
  }
  Write-Host ''
  try {
    Assert-GhAuth
    $repo = Get-RepoSlug
    $secretList = Invoke-Native -Exe 'gh' -Arguments @('secret', 'list', '--repo', $repo) -Capture -AllowFail
    $names = @($secretList.Text -split "`r?`n" | ForEach-Object { ($_ -split "`t")[0] })
    $need = @('WINDOWS_CERTIFICATE_BASE64', 'WINDOWS_CERTIFICATE_PASSWORD', 'IOS_CERTIFICATE_BASE64', 'IOS_CERTIFICATE_PASSWORD', 'IOS_PROVISIONING_PROFILE_BASE64', 'IOS_TEAM_ID')
    Write-Host "  GitHub Secrets ($repo):"
    foreach ($n in $need) {
      if ($names -contains $n) { Write-Host "    [есть] $n" -ForegroundColor Green }
      else { Write-Host "    [нет]  $n" -ForegroundColor DarkGray }
    }
  } catch {
    Write-Warn $_.Exception.Message
  }
}

function Show-WhereToGet {
  Write-Host @"
Где взять файлы:
  Windows (нужен доверенный Code Signing сертификат от УЦ):
    • Купить/оформить: Certum (certum.eu), SSL.com, DigiCert, Sectigo/Comodo (через реселлеров),
      Microsoft Azure Trusted Signing (если доступен в вашей стране/аккаунте).
    • Нужен сертификат, который можно выгрузить как .pfx (или уже есть .pfx).
      Новые сертификаты с 2023 года часто выдают на USB-токене/в облаке — тогда .pfx не выгрузить;
      напишите, и мы подключим облачную подпись (Azure Trusted Signing / eSigner).
    • Положите файл: $($script:SignDir)\windows-codesign.pfx
  iOS (нужен Apple Developer Program, \$99/год: developer.apple.com/programs/enroll):
    1. Запустите здесь «Сгенерировать CSR» (OpenSSL из Git, Mac не нужен).
    2. developer.apple.com → Identifiers: App ID com.healthengine.app + capability HealthKit.
    3. Certificates → + → Apple Distribution → загрузить ios-distribution.csr → скачать
       distribution.cer в $($script:SignDir)\distribution.cer
    4. Profiles → + → App Store Connect / Ad Hoc / Development → App ID + сертификат →
       скачать .mobileprovision в $($script:SignDir)\ios-profile.mobileprovision
    5. В этом скрипте: «Сделать .p12 из .cer» → получится ios-cert.p12.
    6. Team ID (10 символов) — developer.apple.com → Membership details.
    7. Для TestFlight (опционально): App Store Connect → Users and Access → Integrations →
       App Store Connect API → Team Keys → + (.p8 скачивается один раз). Положите:
       asc-key.p8, asc-key-id.txt, asc-issuer-id.txt.
"@
}

function Show-Menu {
  while ($true) {
    Write-Host ''
    Write-Host '========== Health Engine: подпись Windows + iOS ==========' -ForegroundColor Cyan
    Write-Host '  1. Сгенерировать ключ и CSR для Apple (Mac не нужен)'
    Write-Host '  2. Сделать ios-cert.p12 из distribution.cer'
    Write-Host '  3. Проверить файлы, загрузить секреты в GitHub и запустить сборки'
    Write-Host '  4. Показать статус (файлы и GitHub Secrets)'
    Write-Host '  5. Где взять сертификаты и ключи'
    Write-Host '  0. Выход'
    $choice = Read-Host 'Выберите пункт'
    try {
      switch ($choice.Trim()) {
        '1' { New-IosCsr }
        '2' { Convert-IosCerToP12 -Password '' }
        '3' { Invoke-Upload }
        '4' { Show-Status }
        '5' { Show-WhereToGet }
        '0' { return }
        default { Write-Warn 'Нет такого пункта.' }
      }
    } catch {
      Write-Err $_.Exception.Message
    }
  }
}

try {
  switch ($Action) {
    'status' { Show-Status }
    'ios-csr' { New-IosCsr }
    'ios-p12' { Convert-IosCerToP12 -Password '' }
    'upload' { Invoke-Upload }
    default {
      Write-Host "Health Engine signing setup — папка: $($script:SignDir)"
      Show-Menu
    }
  }
} catch {
  Write-Err $_.Exception.Message
  exit 1
}

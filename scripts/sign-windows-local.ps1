#requires -Version 5.1
<#
.SYNOPSIS
  Local self-signed Authenticode code signing for the personal Windows PC.

.DESCRIPTION
  Local-only helper (not used by CI). CI signs with the same self-signed
  certificate uploaded as WINDOWS_CERTIFICATE_BASE64 / WINDOWS_CERTIFICATE_PASSWORD
  (see docs/WINDOWS-APP.md §4); a CA-issued certificate is still needed for true
  SmartScreen reputation on other PCs.

  Actions:
    create  Reuse a non-expired certificate with the same Subject in Cert:\CurrentUser\My
            or create a self-signed code-signing certificate, export the local PFX and
            (unless -NoTrust) trust the certificate for the current user.
    sign    Ensure the certificate/PFX exists, then sign -Target executable(s).
    verify  Check Get-AuthenticodeSignature status for -Target executable(s); exit 0 only
            when every file is Valid.
    remove  Remove matching certificates from CurrentUser My/Root/TrustedPublisher and
            delete the local PFX.
    all     create + sign + verify.

  Directory -Target discovery:
    HealthEngine-Setup-*-windows-x64.exe (root of the directory)
    Health Engine.exe (root of the directory, if present)
    win-unpacked\Health Engine.exe (if present)

  Notes:
    Changes to CurrentUser\Root are protected by Windows: importing the certificate shows a
    Security Warning dialog and removing it shows a confirmation dialog. Click Yes in those
    dialogs to trust/remove the certificate for the current Windows user. -NoTrust skips the
    trust store import (for example for offline PFX creation or CI-like checks).

.PARAMETER Action
  create | sign | verify | remove | all. Default: sign.

.PARAMETER PfxPath
  Local PFX path. Default: <repo>\.signing-local\health-engine-codesign.pfx

.PARAMETER PfxPassword
  Password for the local PFX. Default: content of pfx-password.txt next to the PFX
  (or health-engine-local when that file is absent).

.PARAMETER Subject
  Certificate subject. Default: CN=Health Engine, O=BodyBuildHealth

.PARAMETER Target
  File or directory to sign/verify. Required for sign and verify.

.PARAMETER NoTrust
  Skip importing the public certificate into CurrentUser\Root and
  CurrentUser\TrustedPublisher. A self-signed signature will not be Valid without trust.

.PARAMETER CertStore
  Certificate store for the private-key certificate. Default: Cert:\CurrentUser\My

.PARAMETER TimestampServer
  Optional RFC 3161 timestamp URL. Only passed to Set-AuthenticodeSignature when non-empty.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sign-windows-local.ps1 -Action all -Target dist-windows
#>
param(
  [ValidateSet('create', 'sign', 'verify', 'remove', 'all')]
  [string]$Action = 'sign',
  [string]$PfxPath = '',
  [string]$PfxPassword = '',
  [string]$Subject = 'CN=Health Engine, O=BodyBuildHealth',
  [string]$Target = '',
  [switch]$NoTrust,
  [string]$CertStore = 'Cert:\CurrentUser\My',
  [string]$TimestampServer = ''
)

$ErrorActionPreference = 'Stop'

$script:RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $PfxPath) {
  $PfxPath = Join-Path (Join-Path $script:RepoRoot '.signing-local') 'health-engine-codesign.pfx'
}
if (-not $PfxPassword) {
  $passwordFile = Join-Path (Split-Path -Parent $PfxPath) 'pfx-password.txt'
  if (Test-Path -LiteralPath $passwordFile -PathType Leaf) {
    $PfxPassword = (Get-Content -LiteralPath $passwordFile -Raw).Trim()
  }
}
if (-not $PfxPassword) {
  $PfxPassword = 'health-engine-local'
}
$script:TrustStores = @('Cert:\CurrentUser\Root', 'Cert:\CurrentUser\TrustedPublisher')

function Get-ExistingSigningCertificate {
  $now = Get-Date
  $found = @(Get-ChildItem -Path $CertStore -ErrorAction SilentlyContinue | Where-Object {
    $_.Subject -eq $Subject -and $_.NotAfter -gt $now -and $_.HasPrivateKey
  } | Sort-Object NotAfter -Descending)
  if ($found.Count -eq 0) { return $null }
  return $found[0]
}

function Register-LocalTrust {
  param($Cert)
  $thumbprint = $Cert.Thumbprint
  $pending = @()
  foreach ($store in $script:TrustStores) {
    $existing = @(Get-ChildItem -Path $store -ErrorAction SilentlyContinue | Where-Object { $_.Thumbprint -eq $thumbprint })
    if ($existing.Count -gt 0) {
      Write-Host ('Trust store already contains {0}: {1}' -f $thumbprint, $store)
    } else {
      $pending += $store
    }
  }
  if ($pending.Count -eq 0) { return }

  $tempCer = Join-Path $env:TEMP ('he-local-codesign-' + [guid]::NewGuid().ToString('N') + '.cer')
  try {
    Export-Certificate -Cert $Cert -FilePath $tempCer -Type CERT | Out-Null
    Write-Host 'Importing certificate into CurrentUser trust stores. Windows may show a Security Warning dialog for the Root store; click Yes to trust it for the current user.'
    foreach ($store in $pending) {
      Import-Certificate -FilePath $tempCer -CertStoreLocation $store | Out-Null
      Write-Host ('Imported certificate into {0}: {1}' -f $store, $thumbprint)
    }
  } finally {
    if (Test-Path -LiteralPath $tempCer) {
      Remove-Item -LiteralPath $tempCer -Force -ErrorAction SilentlyContinue
    }
  }
}

function Invoke-Create {
  if ([string]::IsNullOrEmpty($PfxPassword)) {
    throw 'PfxPassword must not be empty.'
  }
  if (-not (Test-Path -Path $CertStore)) {
    throw ("Certificate store not found: {0}" -f $CertStore)
  }

  $cert = Get-ExistingSigningCertificate
  if ($cert) {
    Write-Host ('Reusing certificate in {0}: {1}' -f $CertStore, $cert.Thumbprint)
  } else {
    Write-Host ('Creating self-signed code-signing certificate in {0}...' -f $CertStore)
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Subject -KeyExportPolicy Exportable -KeyUsage DigitalSignature -KeyLength 2048 -HashAlgorithm SHA256 -CertStoreLocation $CertStore -NotAfter (Get-Date).AddYears(5)
    Write-Host ('Created certificate: {0}' -f $cert.Thumbprint)
  }

  $pfxDir = Split-Path -Parent $PfxPath
  if ($pfxDir -and -not (Test-Path -LiteralPath $pfxDir)) {
    New-Item -ItemType Directory -Path $pfxDir -Force | Out-Null
  }
  $securePassword = ConvertTo-SecureString -String $PfxPassword -AsPlainText -Force
  $tempPfx = $PfxPath + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
  try {
    Export-PfxCertificate -Cert $cert -FilePath $tempPfx -Password $securePassword | Out-Null
    Move-Item -LiteralPath $tempPfx -Destination $PfxPath -Force
  } finally {
    if (Test-Path -LiteralPath $tempPfx) {
      Remove-Item -LiteralPath $tempPfx -Force -ErrorAction SilentlyContinue
    }
  }

  Write-Host ('Subject: {0}' -f $cert.Subject)
  Write-Host ('Thumbprint: {0}' -f $cert.Thumbprint)
  Write-Host ('Expires: {0}' -f $cert.NotAfter.ToString('yyyy-MM-dd HH:mm:ss'))
  Write-Host ('PFX: {0}' -f $PfxPath)

  if ($NoTrust) {
    Write-Host 'Trust import skipped (-NoTrust): self-signed signatures will not be Valid until the certificate is imported into CurrentUser\Root and CurrentUser\TrustedPublisher.'
  } else {
    Register-LocalTrust -Cert $cert
  }
  return $cert
}

function Get-TargetFiles {
  if ([string]::IsNullOrWhiteSpace($Target)) {
    throw ("-Target is required for -Action {0}. Pass an executable file or a directory with HealthEngine-Setup-*-windows-x64.exe / 'Health Engine.exe'." -f $Action)
  }
  if (-not (Test-Path -LiteralPath $Target)) {
    throw ("Target not found: {0}" -f $Target)
  }
  $item = Get-Item -LiteralPath $Target
  if (-not $item.PSIsContainer) {
    return @($item)
  }

  $files = @()
  $files += @(Get-ChildItem -LiteralPath $item.FullName -Filter 'HealthEngine-Setup-*-windows-x64.exe' -File -ErrorAction SilentlyContinue)
  $appExe = Join-Path $item.FullName 'Health Engine.exe'
  if (Test-Path -LiteralPath $appExe -PathType Leaf) {
    $files += Get-Item -LiteralPath $appExe
  }
  $unpackedExe = Join-Path $item.FullName 'win-unpacked\Health Engine.exe'
  if (Test-Path -LiteralPath $unpackedExe -PathType Leaf) {
    $files += Get-Item -LiteralPath $unpackedExe
  }
  if ($files.Count -eq 0) {
    throw ("No signable executables found in directory '{0}'. Expected HealthEngine-Setup-*-windows-x64.exe, 'Health Engine.exe' or 'win-unpacked\Health Engine.exe'." -f $item.FullName)
  }
  return @($files | Sort-Object FullName -Unique)
}

function Invoke-Sign {
  $cert = Get-ExistingSigningCertificate
  $pfxExists = Test-Path -LiteralPath $PfxPath -PathType Leaf
  if (-not $cert -or -not $pfxExists) {
    if (-not $cert) {
      Write-Host 'No matching certificate found in the certificate store; running create flow first.'
    } elseif (-not $pfxExists) {
      Write-Host 'Local PFX is missing; running create flow first.'
    }
    $cert = Invoke-Create
  } else {
    Write-Host ('Using certificate in {0}: {1}' -f $CertStore, $cert.Thumbprint)
    if ($NoTrust) {
      Write-Host 'Trust import skipped (-NoTrust).'
    } else {
      Register-LocalTrust -Cert $cert
    }
  }

  $files = @(Get-TargetFiles)
  $failed = @()
  foreach ($file in $files) {
    Write-Host ('Signing: {0}' -f $file.FullName)
    $signParams = @{
      LiteralPath = $file.FullName
      Certificate = $cert
      HashAlgorithm = 'SHA256'
    }
    if (-not [string]::IsNullOrWhiteSpace($TimestampServer)) {
      $signParams['TimestampServer'] = $TimestampServer
    }
    $sig = Set-AuthenticodeSignature @signParams
    $status = [string]$sig.Status
    Write-Host ('  Status: {0}' -f $status)
    if ($status -ne 'Valid' -and $sig.StatusMessage) { Write-Host ('  StatusMessage: {0}' -f $sig.StatusMessage) }
    if ($sig.SignerCertificate) { Write-Host ('  Signer: {0}' -f $sig.SignerCertificate.Subject) }
    if ($status -ne 'Valid') { $failed += $file }
  }

  if ($failed.Count -gt 0) {
    $names = ($failed | ForEach-Object { $_.Name }) -join ', '
    $hint = 'A self-signed signature is Valid only after the certificate is imported into CurrentUser\Root and CurrentUser\TrustedPublisher (for the current Windows user, without elevation). Re-run create/sign without -NoTrust as the current user, then retry.'
    if ($NoTrust) { $hint = '-NoTrust skipped the trust store import. ' + $hint }
    throw ("Signature status is not Valid for: {0}. {1}" -f $names, $hint)
  }
  Write-Host ('Signed {0} file(s); all signatures report Valid.' -f $files.Count)
}

function Invoke-Verify {
  $files = @(Get-TargetFiles)
  $invalid = @()
  foreach ($file in $files) {
    $sig = Get-AuthenticodeSignature -LiteralPath $file.FullName
    $status = [string]$sig.Status
    Write-Host ('{0}: {1}' -f $file.FullName, $status)
    if ($status -ne 'Valid' -and $sig.StatusMessage) { Write-Host ('  StatusMessage: {0}' -f $sig.StatusMessage) }
    if ($sig.SignerCertificate) { Write-Host ('  Signer: {0}' -f $sig.SignerCertificate.Subject) }
    if ($status -ne 'Valid') { $invalid += $file }
  }
  if ($invalid.Count -gt 0) {
    Write-Host ('VERIFY FAILED: {0} of {1} file(s) are not Valid.' -f $invalid.Count, $files.Count)
    exit 1
  }
  Write-Host ('VERIFY OK: {0} file(s) are Valid.' -f $files.Count)
}

function Remove-CertificateFromStore {
  param([string]$StoreName, [string]$Thumbprint)
  # certutil removes from CurrentUser stores without the interactive Root-store
  # confirmation dialog that Remove-Item / X509Store.Remove show on Windows.
  $oldEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & certutil.exe -user -delstore $StoreName $Thumbprint 2>&1
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $oldEap
  }
  if ($code -ne 0) {
    $text = (@($output | ForEach-Object { "$_" }) -join ' ').Trim()
    throw ("Failed to remove certificate {0} from CurrentUser\{1} (certutil exit {2}): {3}" -f $Thumbprint, $StoreName, $code, $text)
  }
}

function Invoke-Remove {
  $stores = @(
    @{ Path = 'Cert:\CurrentUser\My'; Name = 'My' },
    @{ Path = 'Cert:\CurrentUser\Root'; Name = 'Root' },
    @{ Path = 'Cert:\CurrentUser\TrustedPublisher'; Name = 'TrustedPublisher' }
  )
  $removedCount = 0
  foreach ($store in $stores) {
    $found = @(Get-ChildItem -Path $store.Path -ErrorAction SilentlyContinue | Where-Object { $_.Subject -eq $Subject })
    if ($store.Name -eq 'Root' -and $found.Count -gt 0) {
      Write-Host 'Removing a Root store certificate. Windows may show a confirmation dialog; click Yes to continue.'
    }
    foreach ($cert in $found) {
      Remove-CertificateFromStore -StoreName $store.Name -Thumbprint $cert.Thumbprint
      Write-Host ('Removed certificate {0} from {1}' -f $cert.Thumbprint, $store.Path)
      $removedCount++
    }
  }
  if ($removedCount -eq 0) {
    Write-Host ("No certificate with subject '{0}' found in CurrentUser My/Root/TrustedPublisher." -f $Subject)
  }

  if (Test-Path -LiteralPath $PfxPath -PathType Leaf) {
    Remove-Item -LiteralPath $PfxPath -Force
    Write-Host ('Deleted PFX: {0}' -f $PfxPath)
  } else {
    Write-Host ('PFX not found (nothing to delete): {0}' -f $PfxPath)
  }
}

try {
  switch ($Action) {
    'create' { $null = Invoke-Create }
    'sign' { Invoke-Sign }
    'verify' { Invoke-Verify }
    'remove' { Invoke-Remove }
    'all' {
      $null = Invoke-Create
      Invoke-Sign
      Invoke-Verify
    }
  }
} catch {
  Write-Host ('ERROR: ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
}

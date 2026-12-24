# Phase I: create the local transaction-PIN pepper once. Never prints it and never replaces it:
# a different pepper makes every stored PIN unusable (customers would need staff recovery).
# Without this file the core still starts, but PIN setup and PIN approvals fail closed (503).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$name = 'core/zubekobo.security.pin-pepper'
$path = Join-Path $root "infra/.secrets/$name"
git -C $root check-ignore -q -- "infra/.secrets/$name"
if ($LASTEXITCODE -ne 0) { throw 'The pepper path must be ignored by Git.' }
if (!(Test-Path -LiteralPath (Join-Path $root 'infra/.secrets/core') -PathType Container)) {
    throw 'Run scripts/Initialize-LocalDb.ps1 first.'
}
if (Test-Path -LiteralPath $path) {
    Write-Output 'Keeping the existing PIN pepper. Back it up with the database backups; it cannot be recovered.'
    return
}
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$file = [IO.File]::Open($path, [IO.FileMode]::CreateNew)
try {
    $encoded = [Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($bytes))
    $file.Write($encoded, 0, $encoded.Length)
} finally { $file.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
Write-Output 'Created the ignored local PIN pepper. Restart the core to use it.'

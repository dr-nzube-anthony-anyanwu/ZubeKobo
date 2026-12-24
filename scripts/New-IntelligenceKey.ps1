# M4: create the key the Java core uses to sign requests to the intelligence service. Created once,
# never printed; replacing it only means restarting the core and the service together.
# Without it the service refuses to start and the core scores transfers with its rules alone.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$name = 'core/zubekobo.intelligence.key'
$path = Join-Path $root "infra/.secrets/$name"
git -C $root check-ignore -q -- "infra/.secrets/$name"
if ($LASTEXITCODE -ne 0) { throw 'The key path must be ignored by Git.' }
if (!(Test-Path -LiteralPath (Join-Path $root 'infra/.secrets/core') -PathType Container)) {
    throw 'Run scripts/Initialize-LocalDb.ps1 first.'
}
if (Test-Path -LiteralPath $path) {
    Write-Output 'Keeping the existing intelligence service key.'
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
Write-Output 'Created the ignored intelligence service key. Restart the core and the service to use it.'

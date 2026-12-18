# Generate independent local-only credentials. Never replace existing volume credentials.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$directory = Join-Path $root 'infra/.secrets'
$names = 'admin', 'core/spring.flyway.password', 'core/spring.datasource.password'
foreach ($name in $names) {
    git -C $root check-ignore -q -- "infra/.secrets/$name"
    if ($LASTEXITCODE -ne 0) { throw 'Local credential path must be ignored by Git.' }
}
if (Test-Path -LiteralPath $directory) {
    foreach ($name in $names) {
        if (!(Test-Path -LiteralPath (Join-Path $directory $name) -PathType Leaf)) {
            throw 'Incomplete local credentials. Restore the original files before startup.'
        }
    }
    Write-Output 'Keeping existing local database credentials.'
    return
}
New-Item -ItemType Directory -Path (Join-Path $directory 'core') | Out-Null
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($name in $names) {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $file = [IO.File]::Open((Join-Path $directory $name), [IO.FileMode]::CreateNew)
        try {
            $encoded = [Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($bytes))
            $file.Write($encoded, 0, $encoded.Length)
        } finally { $file.Dispose() }
    }
} finally { $rng.Dispose() }
Write-Output 'Created ignored local database credentials.'

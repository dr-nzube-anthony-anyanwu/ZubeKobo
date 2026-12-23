# Run the local Go payment simulator on https://127.0.0.1:8090. Ctrl+C to stop.
# Creates the signing key and pinned certificate once under the ignored infra/.secrets/pay.
# The durable journal lives in the ignored infra/.pay-state. Never delete it while bills are pending.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$secrets = Join-Path $root 'infra/.secrets/pay'
$state = Join-Path $root 'infra/.pay-state'
$binary = Join-Path $root 'build/pay.exe'
$portable = Join-Path $root 'build/go1.27.5/go/bin/go.exe'
$installed = Get-Command go.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$go = if ($installed) { $installed.Source } elseif (Test-Path -LiteralPath $portable) { $portable } else {
    throw 'Go is unavailable. Follow guides/INSTALLATION.md.' }

Push-Location (Join-Path $root 'services/pay')
try {
    $env:GOCACHE = Join-Path $root 'build/go-cache'
    $env:GOTOOLCHAIN = 'local'
    $env:GOPROXY = 'off'
    # No version-control stamping: git may refuse repositories on external drives.
    & $go build -buildvcs=false -o $binary ./cmd/pay
    if ($LASTEXITCODE) { throw 'Could not build the payment simulator.' }
} finally {
    Pop-Location
}
if (!(Test-Path -LiteralPath (Join-Path $secrets 'signing.key'))) {
    & $binary -init -secrets $secrets
    if ($LASTEXITCODE) { throw 'Could not create simulator keys.' }
}
& $binary -secrets $secrets -state $state

# Check the provider from any working directory. No downloads or global settings.
[CmdletBinding()]
param([switch]$Race, [switch]$Java)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$portable = Join-Path $root 'build/go1.27.5/go/bin/go.exe'
$installed = Get-Command go.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($installed) {
    $go = $installed.Source
} elseif (Test-Path -LiteralPath $portable -PathType Leaf) {
    $go = $portable
} else {
    throw 'Go is unavailable. Follow guides/INSTALLATION.md in the repository root.'
}

$before = @{}
foreach ($name in 'GOCACHE','GOPATH','GOTOOLCHAIN','GOPROXY','CGO_ENABLED') {
    $before[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
Push-Location (Join-Path $root 'services/pay')
try {
    $env:GOCACHE = Join-Path $root 'build/go-cache'
    $env:GOPATH = Join-Path $root 'build/go-path'
    $env:GOTOOLCHAIN = 'local'
    $env:GOPROXY = 'off'
    & $go version
    if ($LASTEXITCODE) { throw 'Cannot start Go. See guides/INSTALLATION.md.' }
    $tags = @()
    if ($Java) {
        $tags = @('-tags=java')
    }
    & $go test -count=1 @tags ./...
    if ($LASTEXITCODE) { throw 'Provider tests failed.' }
    & $go vet @tags ./...
    if ($LASTEXITCODE) { throw 'Go vet failed.' }
    Write-Output 'PASS | Go provider tests and vet'
    if ($Race) {
        $env:CGO_ENABLED = '1'
        & $go test -race -count=1 @tags ./...
        if ($LASTEXITCODE) { throw 'Race check failed. See guides/INSTALLATION.md for prerequisites.' }
        Write-Output 'PASS | Go race detector'
    }
} finally {
    Pop-Location
    foreach ($name in $before.Keys) {
        [Environment]::SetEnvironmentVariable($name, $before[$name], 'Process')
    }
}

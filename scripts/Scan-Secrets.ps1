# Local Windows x64 check. Network access is opt-in and never uploads source.
[CmdletBinding()]
param([switch]$Download)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $version = '8.30.1'
    $tool = "build/gitleaks-$version/gitleaks.exe"
    $zip = "build/gitleaks_${version}_windows_x64.zip"
    $archiveHash = 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e'
    $binaryHash = '17157e2ee8b76fc8b1d8bee607a250e34b8a8023c8bc81822d4b5ee4d78fcb7c'
    if (!(Test-Path -LiteralPath $tool) -and $Download) {
        New-Item -ItemType Directory -Force -Path build | Out-Null
        $file = Split-Path -Leaf $zip
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/gitleaks/gitleaks/releases/download/v$version/$file" -OutFile $zip
        if ((Get-FileHash $zip).Hash -ne $archiveHash) { throw 'Gitleaks archive hash mismatch' }
        Expand-Archive -LiteralPath $zip -DestinationPath (Split-Path -Parent $tool)
    }
    if (!(Test-Path -LiteralPath $tool)) { throw 'Run scripts/Scan-Secrets.ps1 -Download once to obtain Gitleaks' }
    if ((Get-FileHash $tool).Hash -ne $binaryHash) { throw 'Gitleaks executable hash mismatch' }
    git rev-parse --show-toplevel | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot access the Git repository' }
    function Invoke-ProjectScan([string]$scope, [string]$option) {
        $start = [Diagnostics.ProcessStartInfo]::new()
        $start.FileName = (Resolve-Path $tool).Path
        $start.WorkingDirectory = $root
        $start.Arguments = "git $option --redact=100 --no-banner --log-level info ."
        $start.UseShellExecute = $false
        $start.RedirectStandardError = $true
        # Staged files and history are already selected. Avoid reading user ignore files.
        $n = [int]$env:GIT_CONFIG_COUNT
        $start.EnvironmentVariables["GIT_CONFIG_KEY_$n"] = 'core.excludesFile'
        $start.EnvironmentVariables["GIT_CONFIG_VALUE_$n"] = 'NUL'
        $start.EnvironmentVariables['GIT_CONFIG_COUNT'] = [string]($n + 1)
        $process = [Diagnostics.Process]::Start($start)
        try {
            $log = $process.StandardError.ReadToEnd()
            $process.WaitForExit()
            if ($process.ExitCode -ne 0 -or $log -match '\b(ERR|FTL|ERROR|FATAL)\b') {
                throw "$scope scan failed"
            }
            Write-Output "$scope scan passed"
        } finally {
            $process.Dispose()
        }
    }
    Invoke-ProjectScan 'Staged' '--staged'
    git rev-parse --verify --quiet HEAD | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Invoke-ProjectScan 'History' '--log-opts=--all'
    } else {
        Write-Output 'No commits yet. Run again after the first commit.'
    }
} finally {
    Pop-Location
}

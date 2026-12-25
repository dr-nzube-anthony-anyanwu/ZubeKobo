# Starts everything ZubeKobo needs for a demo and skips what is already running: the database, the
# bill simulator, the AI service and the core with customers, bills, Command and the app switched on.
# Docker Desktop must be running. -Project is the copy with infra/.secrets and the built core.
param([string]$Project = (Split-Path $PSScriptRoot))
$ErrorActionPreference = 'Stop'
$jar = Join-Path $Project 'services\core\target\postgres\core-0.0.1-SNAPSHOT.jar'
if (-not (Test-Path $jar) -or -not (Test-Path "$Project\infra\.secrets\core")) {
    throw 'This copy has no built core or local secrets. Use -Project with the folder that has them.'
}
$logs = Join-Path (Split-Path $PSScriptRoot) 'build'
New-Item -ItemType Directory -Force $logs | Out-Null

function Test-Port([int]$Port) { [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }
function Start-Part([string]$Name, [int]$Port, [string]$File, [string[]]$Arguments, [string]$Folder) {
    if (Test-Port $Port) { "$Name was already running."; return }
    "Starting $Name..."
    $process = Start-Process $File -ArgumentList $Arguments -WorkingDirectory $Folder -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput "$logs\$Name.log" -RedirectStandardError "$logs\$Name.err.log"
    $limit = (Get-Date).AddMinutes(4)
    while (-not (Test-Port $Port)) {
        if ($process.HasExited -or (Get-Date) -gt $limit) { throw "$Name did not start. See $logs\$Name.log and $Name.err.log." }
        Start-Sleep 2
    }
    "$Name is running."
}

docker start zubekobo-db-1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not start the database. Is Docker Desktop running?' }
$limit = (Get-Date).AddMinutes(1)
while ((docker inspect -f '{{.State.Health.Status}}' zubekobo-db-1) -ne 'healthy') {
    if ((Get-Date) -gt $limit) { throw 'The database is not healthy yet.' }
    Start-Sleep 2
}
'database is running.'
$run = '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'
Start-Part 'pay' 8090 'powershell' ($run + "`"$Project\scripts\Start-Pay.ps1`"") $Project
Start-Part 'ai' 8095 'powershell' ($run + "`"$Project\scripts\Start-Intelligence.ps1`"") $Project
Start-Part 'core' 8080 'java' @('-jar', 'target\postgres\core-0.0.1-SNAPSHOT.jar', '--spring.profiles.active=local',
    '--zubekobo.customers.enabled=true', '--zubekobo.bills.enabled=true', '--zubekobo.command.enabled=true',
    '--zubekobo.app.enabled=true') "$Project\services\core"
'ZubeKobo is ready at http://127.0.0.1:8080. Next: Open-Android.ps1 for the emulator, or with -Phone.'

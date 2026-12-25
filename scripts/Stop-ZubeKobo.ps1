# Stops what Start-ZubeKobo.ps1 started: the core first, then the bill simulator, AI service and database.
# Accounts and money records stay saved. A program that is not part of ZubeKobo is never stopped.
$ErrorActionPreference = 'Stop'

function Stop-Part([string]$Name, [int]$Port, [string]$Expected) {
    $owner = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty OwningProcess
    if (-not $owner) { "$Name was not running."; return }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$owner"
    if ("$($process.Name) $($process.CommandLine)" -notmatch $Expected) {
        Write-Warning "Port $Port is used by $($process.Name), which is not ZubeKobo. Left alone."
        return
    }
    Stop-Process -Id $owner -Force
    Wait-Process -Id $owner -Timeout 20 -ErrorAction SilentlyContinue
    "$Name stopped."
}

Stop-Part 'core' 8080 'core-0\.0\.1-SNAPSHOT\.jar'
Stop-Part 'pay' 8090 '^pay\.exe'
Stop-Part 'ai' 8095 'zk_intelligence'
docker stop zubekobo-db-1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not stop the database. If Docker Desktop is closed, it is already stopped.' }
'database stopped.'
'ZubeKobo is off. Your accounts and money records are saved.'

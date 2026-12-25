# Opens the installed ZubeKobo app on the emulator (default) or a USB phone (-Phone), for a demo.
# -Install installs or updates it first from build\android. Data inside the app is kept on an update.
param([switch]$Phone, [switch]$Install, [string]$Avd = 'Pixel_7')
$ErrorActionPreference = 'Stop'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$adb = "$sdk\platform-tools\adb.exe"
$apk = Join-Path (Split-Path $PSScriptRoot) 'build\android\ZubeKobo.apk'

function Get-Device {
    $pattern = if ($Phone) { '^(?!emulator-)(\S+)\s+device$' } else { '^(emulator-\d+)\s+device$' }
    & $adb devices | ForEach-Object { if ($_ -match $pattern) { $Matches[1] } } | Select-Object -First 1
}

$device = Get-Device
if (-not $device) {
    if ($Phone) { throw 'No phone found. Connect the cable and accept "Allow USB debugging?".' }
    # Draw with the laptop's graphics chip. The automatic choice was much slower software drawing.
    Start-Process "$sdk\emulator\emulator.exe" -ArgumentList '-avd', $Avd, '-gpu', 'host', '-memory', '3072'
    'Starting the emulator. The first start can take two or three minutes.'
    $limit = (Get-Date).AddMinutes(6)
    while (-not ($device = Get-Device)) {
        if ((Get-Date) -gt $limit) { throw 'The emulator did not start.' }
        Start-Sleep 3
    }
    while ("$(& $adb -s $device shell getprop sys.boot_completed)".Trim() -ne '1') {
        if ((Get-Date) -gt $limit) { throw 'Android did not finish starting.' }
        Start-Sleep 3
    }
}
if ($Install) {
    & $adb -s $device install -r $apk
    if ($LASTEXITCODE -ne 0) { throw 'Install failed.' }
}
& $adb -s $device reverse tcp:8080 tcp:8080 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not connect the device to port 8080 on this laptop.' }
& $adb -s $device shell am start -n ng.zubekobo.app/.MainActivity | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'The app is not installed. Run this again with -Install.' }
if (-not (Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Warning 'The core is not running on port 8080, so sign-in will not work yet.'
}
"ZubeKobo opened on $device."

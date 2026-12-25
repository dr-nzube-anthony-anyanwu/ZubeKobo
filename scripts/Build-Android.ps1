# Builds an installable ZubeKobo APK on this laptop. No Expo account or cloud build is used.
# Default: the app talks to your own core at 127.0.0.1:8080 through the USB cable or the emulator.
# -Practice: sample data only, no network. -Clean: regenerate mobile/android from scratch.
# Setup: guides/INSTALLATION.md.
param([switch]$Practice, [switch]$Clean)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$mobile = Join-Path $root 'mobile'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
if (-not (Test-Path "$sdk\platform-tools\adb.exe")) { throw 'Android SDK not found. See guides/INSTALLATION.md.' }
if (-not (Test-Path "$mobile\node_modules\expo\package.json")) { throw 'Run npm ci in mobile first.' }
$volume = Get-Volume -DriveLetter $root.Substring(0, 1)
if ($volume.FileSystem -ne 'NTFS') { throw "Build from a copy on an NTFS drive with a short path, such as C:\zk. This one is $($volume.FileSystem)." }
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Split-Path (Split-Path (Get-Command java).Source) }
$env:ANDROID_HOME = $sdk
$env:NODE_ENV = 'production'
$env:EXPO_NO_TELEMETRY = '1'
$env:EXPO_PUBLIC_ZUBEKOBO_API = if ($Practice) { '' } else { 'http://127.0.0.1:8080' }

function Invoke-Checked([string]$What, [scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "$What failed with exit code $LASTEXITCODE." }
}

Push-Location $mobile
try {
    Invoke-Checked 'Expo prebuild' { npx.cmd expo prebuild --platform android --no-install $(if ($Clean) { '--clean' }) }
    Push-Location android
    try {
        # Phones use arm64-v8a, the emulator x86_64. Two workers and no daemon suit a 16 GB laptop.
        # The bundle task is always rerun because Gradle does not notice a changed API address.
        # Longer timeouts let the first downloads survive a slow connection.
        # cmakeObjectPathMax makes CMake shorten long file names to stay under Windows' 260-character limit.
        $wrapper = 'gradle\wrapper\gradle-wrapper.properties'
        (Get-Content $wrapper) -replace '^networkTimeout=.*', 'networkTimeout=120000' | Set-Content $wrapper -Encoding ascii
        Invoke-Checked 'Gradle' {
            .\gradlew.bat :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease --no-daemon --max-workers=2 --console=plain `
                '-PreactNativeArchitectures=arm64-v8a,x86_64' '-Pexpo.android.cmakeObjectPathMax=240' `
                '-Dorg.gradle.internal.http.connectionTimeout=120000' '-Dorg.gradle.internal.http.socketTimeout=120000'
        }
    } finally { Pop-Location }
} finally { Pop-Location }

$out = Join-Path $root 'build\android'
New-Item -ItemType Directory -Force $out | Out-Null
$apk = Join-Path $out $(if ($Practice) { 'ZubeKobo-practice.apk' } else { 'ZubeKobo.apk' })
Copy-Item "$mobile\android\app\build\outputs\apk\release\app-release.apk" $apk -Force
"Built $apk ($([math]::Round((Get-Item $apk).Length / 1MB, 1)) MB)"

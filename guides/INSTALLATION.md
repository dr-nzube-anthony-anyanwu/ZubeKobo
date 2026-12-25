# ZubeKobo installation guide

**Windows x64 · VS Code · PowerShell · Last checked 24 December 2026**

Start here whenever a project task needs a tool, extension, account or configuration change. Sections are ordered by need. The [README](../README.md) covers running the wallets and the [implementation history](../docs/implementation.md) records past setup problems and fixes.

## What you need today

**On this machine everything needed is installed** (checked 24 December 2026): JDK 21 with the Maven Wrapper, Docker Desktop with PostgreSQL 17, Go 1.27.5, Node 24 for the web pages, Python 3.13 with the intelligence service's environment, and (25 December 2026) Android Studio with the SDK and a Pixel 7 emulator. The only paid service is OpenRouter (live AI wording, capped at $0.50 by the service). A fresh machine needs the rows below plus [M5 customer pages](#m5-customer-pages), [Phase I](#phase-i-transaction-approval) and [M4 intelligence service](#m4-intelligence-service). The M6 scanners and k6 run from the ignored `build/m6-tools` folder and are never required to use ZubeKobo.

| Goal | What to use | Status on the checked machine |
|---|---|---|
| Run the Go tests | [One PowerShell command or VS Code task](#run-the-go-checks) | Installed Go 1.27.5 with a portable fallback |
| Learn and edit Go in VS Code | [Go extension and gopls](#set-up-vs-code-for-go) | Go extension 0.60.0 installed in the default profile. Editor activation unverified |
| Type go directly in PowerShell | [Windows Go installer](#install-go-on-windows) | Go 1.27.5 verified on PATH |
| Check for data races | [MinGW-w64 compiler](#optional-race-detector) | Verified with MSYS2 UCRT64 GCC 16.2.0 and the [Windows PowerShell profile](#keep-gcc-available-in-new-terminals). |
| Work on the wallets | [Java and database setup](#other-project-tools) | JDK 21, Git, Docker CLI, Node and Java extension pack detected |
| Run the intelligence service | [M4 intelligence service](#m4-intelligence-service) | Python 3.13.6, environment in services/intelligence/.venv, key created |
| Preview the mobile app on Android | [M8 mobile preview](#m8-mobile-preview-expo-go) | Node 24 and the packages in mobile/package-lock.json installed. Expo Go on the phone is yours to install |
| Connect the app to your local ZubeKobo | [Android platform tools](#android-platform-tools-m83-connected-mode) | r37.0.4 unpacked in `build\android-tools` (checksum verified 25 December 2026) |
| Install the app as an APK, or use an emulator | [Installable Android app](#installable-android-app-and-emulator-m89) | Android Studio, SDK, JDK 21 and a Pixel 7 emulator found 25 December 2026; the first build downloads the rest |

This inventory describes one checkout. The portable SDK and generated caches are ignored by Git. A fresh clone or removal of build/ means you need Go again unless it is already installed on Windows.

## Run the Go checks

1. Connect the SSD. In VS Code choose **File → Open Folder** and open the directory containing README.md, AGENTS.md and services. Use the actual drive letter.
2. Select **Terminal → New Terminal** and choose PowerShell. In the verified checkout run the following.

```powershell
Set-Location 'D:\technologies\ZubeKobo'
.\scripts\Test-Go.ps1
```

Alternatively press **Ctrl+Shift+P**, choose **Tasks: Run Task**, then **ZubeKobo - Verify Go**. This task uses the same script. No Go extension is required to run it.

Expect a Go version, an `ok` line for the provider package and `PASS | Go provider tests and vet`. Tests check behaviour. Vet checks for common coding mistakes. A first compilation on an external drive may take several minutes.

### Java and Go signing check

For M3.5, verify `java -version` and `javac -version` in the same VS Code PowerShell terminal. Both should use JDK 21. From the root run `.\scripts\Test-Go.ps1 -Java`. Add `-Race` for the optional compiler-assisted check. The Java flag enables a Go test that compiles the signer and its fixture in a temporary directory. Expect both Go packages to pass and the usual vet success line. No network listener, saved key, database or extra package is required. If compilation fails, check that both JDK commands resolve before retrying. Omit `-Java` for Go-only checks.

[The script](../scripts/Test-Go.ps1) prefers go.exe on PATH and falls back to `build\go1.27.5\go\bin\go.exe`. It runs in services/pay, uses project-local caches and disables automatic toolchain and module downloads for this standard-library package. It restores the previous directory and temporary environment settings when finished. It does not install anything.

## Set up VS Code for Go

For regular Go development, the simplest setup is the [Windows Go installer](#install-go-on-windows) followed by the official extension. For occasional testing, the previous section is enough.

1. Press **Ctrl+Shift+X**. Search for `@id:golang.go`. Select [Go by the Go Team at Google](https://marketplace.visualstudio.com/items?itemName=golang.go) and click **Install**. It is also listed under workspace recommendations. Recommendations never install the extension on their own.
2. Open [provider.go](../services/pay/internal/provider/provider.go). If VS Code cannot find Go, follow the PATH troubleshooting below. A terminal-only change does not configure an already running extension host.
3. Allow the official extension to set up its Go tools. To manage them manually, open **Ctrl+Shift+P → Go: Install/Update Tools**. Use **gopls** for suggestions, navigation, formatting and diagnostics. **dlv** (Delve) is optional for breakpoints and debugging. Tool installation may download files.
4. Open [provider_test.go](../services/pay/internal/provider/provider_test.go) and look for **Run Test** above a test. Run TestDecisions. In provider.go use **F12** on a symbol to check navigation. If module discovery fails, open services/pay in a separate VS Code window and run the test there.

See [VS Code Go support](https://code.visualstudio.com/docs/languages/go) and the [Go extension tools guide](https://github.com/golang/vscode-go/wiki/tools).

## Install Go on Windows

Use this option for a fresh checkout or a permanent editor setup. Keep the repository on the SSD. A normal Windows installation can live on the computer.

1. Run `Get-Command go -ErrorAction SilentlyContinue`. If found, run `go version`. The [module](../services/pay/go.mod) declares Go 1.23.0 as the minimum language version. Prefer a supported stable release.
2. From [official Go downloads](https://go.dev/dl/), select the Windows amd64 MSI for an Intel or AMD 64-bit Windows machine. For other hardware check **Settings → System → About → System type** first.
3. Follow the [official installer instructions](https://go.dev/doc/install). Keep defaults unless your computer requires a different location. Close all VS Code windows and reopen the project so the editor inherits the new PATH.
4. Open a fresh PowerShell terminal at the repository root and verify the installation.

```powershell
Get-Command go
go version
.\scripts\Test-Go.ps1
```

For direct Go commands use `Set-Location services/pay`, then `go test ./...` and `go vet ./...`. The project already has a go.mod. Do not initialize a second module at the repository root.

### Use the portable copy in one terminal

For direct commands without an MSI, start in the project root. This changes only the current terminal and processes launched from it. Closing the terminal undoes the change.

```powershell
$bin = (Resolve-Path .\build\go1.27.5\go\bin).Path
$env:Path = "$bin;$env:Path"
go version
```

For the editor to inherit this temporary PATH, save work and close **all** VS Code windows first. Use a separate PowerShell window in the project root, run the three lines above, then `code .`. Avoid setting GOROOT manually. Do not permanently add a removable drive to the system PATH.

## Optional race detector

The ordinary tests already send concurrent requests. The race detector adds runtime checks for unsafe shared memory access. The [Go race detector requirements](https://go.dev/doc/articles/race_detector) include cgo and a compatible Windows C compiler. Skip this section until you need the race check.

1. Check `Get-Command gcc -ErrorAction SilentlyContinue`. If available, run `gcc --print-file-name libsynchronization.a`. A full library path indicates a compatible runtime. If the command only echoes the filename, check the compiler version and PATH.
2. If missing, install [MSYS2 for Windows x64](https://www.msys2.org/). This free, optional installation adds a separate toolchain under `C:\msys64` by default.
3. Open **MSYS2 UCRT64** from Start. Run [the package update](https://www.msys2.org/docs/updating/) with `pacman -Syu`. If prompted to close the terminal, confirm, reopen **MSYS2 UCRT64** and repeat the update.
4. In **MSYS2 UCRT64**, run `pacman -S mingw-w64-ucrt-x86_64-gcc` and confirm installation.
5. In VS Code, open a PowerShell terminal at the project root. Adjust the path below if you chose a different installation folder. The change applies only to this terminal. The script enables cgo for the race check and restores its previous setting.

```powershell
$env:Path = "C:\msys64\ucrt64\bin;$env:Path"
gcc --version
gcc --print-file-name libsynchronization.a
.\scripts\Test-Go.ps1 -Race
```

The additional success line is `PASS | Go race detector`. An ordinary test pass alone leaves this check unverified. Closing the terminal clears its temporary PATH change.

### Keep GCC available in new terminals

The development machine uses the current user's Windows PowerShell profile because the Windows PATH editor rejected the longer value. Open a fresh **Windows PowerShell** terminal in VS Code. Run `(Get-Command gcc).Source` and expect `C:\msys64\ucrt64\bin\gcc.exe`. From the repository root, run `.\scripts\Test-Go.ps1 -Race`.

To reproduce this setup, open `$PROFILE.CurrentUserAllHosts` in Windows PowerShell with `code $PROFILE.CurrentUserAllHosts`. Back up any existing file first. Append this block once and save.

```powershell
# BEGIN MSYS2 UCRT64 GCC
if ((Test-Path -LiteralPath 'C:\msys64\ucrt64\bin\gcc.exe' -PathType Leaf) -and
    ($env:Path -split ';' -notcontains 'C:\msys64\ucrt64\bin')) {
    $env:Path = $env:Path.TrimEnd(';') + ';C:\msys64\ucrt64\bin'
}
# END MSYS2 UCRT64 GCC
```

This adds the tools to the end of the session PATH for Windows PowerShell and its child processes. PowerShell 7 uses a separate profile. Sessions started with `-NoProfile` skip this setup. For those sessions use step 5 above. To undo the change, remove only the marked block and open a fresh terminal.

#### Optional Windows user PATH

If the editor reports a 2,047-character limit, cancel the edit and use the profile approach above. Keep all existing entries.

For an optional permanent setup, add the existing compiler directory to your Windows user PATH once. This affects all programs launched under your account and can affect which compiler other projects use. No download or administrator access is required.

1. Search Start for **Edit environment variables for your account**.
2. Under **User variables**, select **Path** and click **Edit**. Choose **New**, enter `C:\msys64\ucrt64\bin` once and click **OK** in each dialog. Preserve the existing entries.
3. Exit all VS Code and Windows Terminal windows. Reopen VS Code from Start and open a new PowerShell terminal at the repository root.
4. Run `(Get-Command gcc).Source`. Expect `C:\msys64\ucrt64\bin\gcc.exe`. Run the last three commands in step 5 above, skipping the temporary PATH assignment.

If the change has not appeared, sign out and back in. If another compiler takes precedence, use the temporary command in step 5 for this project. To undo the permanent change, remove only the entry you added and restart your terminals.

## P1 customer credentials and Command

The PostgreSQL Maven profile uses [Spring Security Argon2](https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html) and [Bouncy Castle](https://www.bouncycastle.org/download/bouncy-castle-java/) bcprov-jdk18on 1.87. Maven downloads the provider to its normal cache on first use. No global Java provider registration, subscription or manual installation is needed.

From PowerShell or the VS Code terminal in services/core, run `.\mvnw.cmd -Ppostgres "-Dtest=CustomerPasswordTests,CustomerCredentialTests" test` with Docker running. Expect synthetic password and disposable PostgreSQL tests. If the dependency is missing, check Maven Central connectivity and Maven proxy settings and retry the wrapper online. Never substitute a weaker encoder. See [database recovery](POSTGRES.md).

Command (phase F) needs no new dependency. Staff sign-in uses an authenticator app on your phone, such as any app that supports time-based six-digit codes with manual key entry. Nothing is installed on the computer. Never place enrollment links, keys or recovery codes in code, documentation or chat.

## Phase I transaction approval

**Nothing new to install.** The PostgreSQL profile adds [webauthn4j](https://github.com/webauthn4j/webauthn4j) 0.32.1.RELEASE (Apache-2.0) to verify passkeys on the server. Maven downloads it on first use. PINs reuse Spring Security's Argon2 encoder and Bouncy Castle from P1. No paid service, SMS provider, email provider or AI service is used.

**One local secret.** From the repository root, with the core stopped, run `.\scripts\New-PinPepper.ps1` once. It writes 32 random bytes to `infra\.secrets\core\zubekobo.security.pin-pepper`, which Git ignores. It never prints the value and never replaces an existing file. Copy that file next to your database backups, off the external drive: database backups do not contain it, and a lost or changed pepper makes every PIN unusable. Expected output: `Created the ignored local PIN pepper.` (or `Keeping the existing PIN pepper.` on later runs). If it stops with "dubious ownership", git does not yet trust this exFAT folder: see the note in [Phase I](POSTGRES.md#phase-i--transaction-approval-done-24-december-2026), which also has the full upgrade.

**Passkeys.** Use Chrome or Edge on Windows with Windows Hello (PIN, fingerprint or face), or a phone through the browser's own prompt. Open ZubeKobo at http://localhost:8080 for passkeys, because WebAuthn does not accept an IP address such as 127.0.0.1. Nothing biometric ever reaches ZubeKobo. Passkeys have been tested only with Chrome's built-in virtual authenticator, not yet with a physical device.

## M4 intelligence service

**Why.** Shield's risk model and the AI explanations run in a small Python service on your computer (127.0.0.1:8095). Java asks it for advice and keeps working without it.

**Check what you have first.** `python --version` should print 3.11 or newer (checked: 3.13.6). If Python is missing, install it from [python.org](https://www.python.org/downloads/windows/) with "Add python.exe to PATH" ticked. It is free and needs no account.

**Set up once.** From the repository root:

```powershell
Set-Location .\services\intelligence
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
Set-Location ..\..
.\scripts\New-IntelligenceKey.ps1
.\scripts\Start-Intelligence.ps1 -Test
```

The install downloads about 400 MB from PyPI into services/intelligence/.venv, which Git ignores; on the exFAT drive it takes several minutes. `New-IntelligenceKey.ps1` writes the key Java uses to sign its requests to `infra\.secrets\core\zubekobo.intelligence.key` (ignored by Git, never printed). Expected test result: `33 passed`. On this exFAT drive, if a script stops with "dubious ownership", see [the git note](POSTGRES.md#phase-i--transaction-approval-done-24-december-2026).

**Run it.** `.\scripts\Start-Intelligence.ps1` in its own terminal; stop with Ctrl+C. Expected: `Uvicorn running on http://127.0.0.1:8095`.

**Live AI (optional, paid, capped).** The explanations use OpenRouter only when the root `.env` (ignored by Git) has `AI_ENABLED=true` and `OPENROUTER_API_KEY=sk-or-…`. Leave `AI_BASE_URL` empty: the key is only ever sent to https://openrouter.ai. The service refuses to spend more than $0.50 in total or $0.10 a day (lower them with `AI_TOTAL_BUDGET_USD` and `AI_DAILY_BUDGET_USD`; they cannot go above $1.00 and $0.25). One explanation costs about $0.0001. Keep your OpenRouter key's own limit (yours is $2) as a second guard. With `AI_ENABLED=false` everything still works with written templates and no calls.

## M5 customer pages

**Why.** The new customer pages (homepage, sign-up, sign-in and dashboard, more screens later) are built with Next.js, React, TypeScript and Tailwind CSS. The build produces plain files that Java serves at http://127.0.0.1:8080. Nothing runs in Node while you use ZubeKobo, and the pages call the same Java API as today.

**Check what you have first.** In a new PowerShell terminal run `node --version` and `npm --version`. You need Node 20.9 or newer. On the checked machine Node 24.18.0 and npm 11.5.2 were already installed, so nothing new was needed. If Node is missing, install the LTS version from [nodejs.org](https://nodejs.org/) with the Windows installer and default options, then open a new terminal and check again. It is free and needs no account.

**Install the pinned packages, once.** From the repository root:

```powershell
Set-Location .\web
npm ci
```

`npm ci` installs exactly the versions in web/package-lock.json into web/node_modules, which Git ignores. It changes nothing outside web/. It downloads from the public npm registry and takes a few minutes the first time. Expected result: `added … packages` and `found 0 vulnerabilities`. If it fails part-way, delete web/node_modules and run it again.

**Build after each change.** Still in web/, run `npm run check`. It regenerates the API types from contracts/openapi.yaml, type-checks, builds into web/out and checks the output for anything the browser policy would block. Expected last line: `Export check passed`. Restart the core (it reads web/out through `zubekobo.web.root` in the local profile), then open http://127.0.0.1:8080.

**Fonts** (Inter, Plus Jakarta Sans and JetBrains Mono, all under the SIL Open Font License) come from the pinned Fontsource packages and are served by Java with the pages. Pages never contact a font service, analytics or any other site.

**QR codes** (phase H) use qrcode-generator 2.0.4 (MIT) to draw and jsQR 1.4.0 (Apache-2.0) to read, both pinned, without dependencies, and bundled into the pages. QR codes are made and read on the device; nothing is sent to a QR service. After pulling these changes run `npm ci` in web/ again.

**Known issue on exFAT drives.** Webpack builds fail on exFAT with `EISDIR … readlink`. The project uses the default Turbopack build, which works on this SSD.

## M8 mobile preview (Expo Go)

**Why.** M8 adds a React Native app under mobile/. The M8.1 preview runs inside **Expo Go**, a free app from Google Play, so you need no Android Studio, emulator, USB cable, developer account or paid build service. The preview uses fictional data only: PostgreSQL, Go, Spring and Python can stay off.

**Check what you have first.** `node --version` and `npm --version` in a new PowerShell terminal. Expo SDK 58 needs a current Node LTS; Node 24.18.0 and npm 11.5.2 were already installed on the checked machine. Nothing is installed globally: commands run through `npx.cmd` (use `npx.cmd` rather than `npx` if PowerShell blocks scripts).

**On the phone.** Install [Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent) from Google Play (free). Expo Go from Google Play runs the current stable SDK; on 24 December 2026 npm listed SDK 58 as the current stable release (59 was still a pre-release). If Expo Go says the project is incompatible, report both version numbers before anything is changed.

**Install the pinned packages, once.** From the repository root:

```powershell
Set-Location .\mobile
npm ci
```

This installs exactly the versions in mobile/package-lock.json into mobile/node_modules (ignored by Git) and changes nothing outside mobile/. On the external SSD with a slow connection the first install took about 17 minutes; later installs use npm's cache.

**Verify.** Still in mobile/, `npm run check` should end with `Dependencies are up to date`, after the type check, 13 passing unit tests and a clean lint.

**Run it.** `npx.cmd expo start --go`, then scan the terminal's QR code with Expo Go. Step-by-step instructions and what each screen should show: [mobile/README.md](../mobile/README.md).

**Network.** The phone and the laptop must be on the same trusted Wi-Fi, with no guest or client isolation. Expo Go reaches Metro on the laptop's port 8081 over that Wi-Fi. On the checked machine Windows treats the home Wi-Fi as a **Public** network, which normally blocks the phone. If Expo Go cannot connect and the Wi-Fi is your own trusted network, set it to Private (Settings → Network & internet → Wi-Fi → your network → Private network) and, when Windows asks about Node.js, allow it on **private networks only**. Keep the firewall switched on. Never expose port 8080 or start a public tunnel for this preview.

**Recovery.** Delete mobile/node_modules and run `npm ci` again. Stop Metro with Ctrl+C before unplugging the SSD.

**Cost and system changes.** None, apart from the network category above if you choose to change it.

### Android platform tools (M8.3, connected mode)

**Why.** In connected mode the app signs in to the ZubeKobo running on your laptop. The core listens only on 127.0.0.1, so the phone reaches it through the USB cable with `adb reverse`: nothing listens on Wi-Fi and the firewall is unchanged. The same cable can also carry Metro, which avoids the Wi-Fi and Public-network problems.

**What is installed.** Google's platform tools r37.0.4 for Windows, unpacked into `build\android-tools\platform-tools` (ignored by Git, about 17 MB). Nothing is installed system-wide, no administrator rights are needed and PATH is unchanged. Downloaded on 25 December 2026 from `https://dl.google.com/android/repository/platform-tools_r37.0.4-win.zip` and checked against the SHA-1 in Google's repository index (`1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8`). Verify with:

```powershell
D:\technologies\ZubeKobo\build\android-tools\platform-tools\adb.exe version
```

Expected: `Android Debug Bridge version 1.0.41`, `Version 37.0.4-17106620`.

**On the phone, once.** Settings → About phone → Software information → tap **Build number** seven times, then Settings → Developer options → switch on **USB debugging**. Connect the cable and accept "Allow USB debugging?" for this computer. `adb.exe devices` should then list the phone as `device` (not `unauthorized`).

**Each session.** With the phone connected: `adb.exe reverse tcp:8080 tcp:8080` (the core) and `adb.exe reverse tcp:8081 tcp:8081` (Metro). The full steps are in [mobile/README.md](../mobile/README.md#connected-mode-sign-in-to-your-own-zubekobo). `adb` starts a small helper that listens only on 127.0.0.1:5037; `adb.exe kill-server` stops it.

**Recovery.** Delete `build\android-tools` and unpack the zip again. On the phone, Developer options → **Revoke USB debugging authorisations** removes the laptop's permission; switching USB debugging off turns the whole feature off.

**Cost and system changes.** Free. On the phone: Developer options and USB debugging, both reversible.

### Installable Android app and emulator (M8.9)

**Why.** An APK installs ZubeKobo as a normal app, with its own icon and the emerald splash screen. It needs neither Expo Go nor Metro. The emulator is a phone on the laptop's screen, useful for recording a demo. Both are free and local: no Expo account, cloud build or Play Store account.

**Check what you have first.** The checked machine (25 December 2026) already had Android Studio 2026.2.3, its SDK in `%LOCALAPPDATA%\Android\Sdk`, JDK 21, a **Pixel 7** emulator (Android 14) and working hardware acceleration. For a new machine, install [Android Studio](https://developer.android.com/studio) with the standard setup, then create a phone in **Device Manager**.

**What the first build adds.** Gradle downloads the versions React Native 0.88 asks for into the same SDK folder: Android platform 37, build tools 37.0.0, NDK 27.1.12297006 and CMake. It also fills `%USERPROFILE%\.gradle`. Allow about 10 GB free on C: and a long first build. These are covered by the Android SDK licence accepted in Android Studio.

**Use an NTFS drive and a short path.** Build from a copy such as `C:\zk`, not from the exFAT SSD. Windows limits paths to 260 characters and the native build creates long ones.

```powershell
git clone https://github.com/dr-nzube-anthony-anyanwu/ZubeKobo.git C:\zk
Set-Location C:\zk\mobile
npm ci
Set-Location ..
powershell -ExecutionPolicy Bypass -File .\scripts\Build-Android.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1 -Install          # emulator
powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1 -Phone -Install   # USB phone
```

**Expected.** The build ends with `Built ...\build\android\ZubeKobo.apk`. The second script starts the emulator if needed, installs the app, connects its port 8080 to the core on this laptop and opens ZubeKobo. Daily use and recording: [mobile/README.md](../mobile/README.md#installed-app-and-emulator).

**Android Studio is not needed to run any of this.** If it asks for a Gradle JVM for another project, that choice affects only that project. Close Android Studio during a build or a recording: it and the emulator together leave little memory on a 16 GB laptop.

**Recovery.** Delete `mobile\android` and build again; it is generated. If the emulator misbehaves, use Device Manager › **Cold Boot**. To remove the app, uninstall it like any other.

**Limits.** The APK is signed with the public development key from the Expo template. That is fine for your own devices, but never share it as a release. The Play Store needs a private key and a hosted server.

**Start every service in one step.** With Docker Desktop running, `powershell -ExecutionPolicy Bypass -File .\scripts\Start-ZubeKobo.ps1` starts the database, bill simulator, AI service and core. Add `-Project` when the secrets and built core are in another copy. Logs go to `build\`. `Stop-ZubeKobo.ps1` stops them again. Everyday steps: [How to start ZubeKobo](../START-ZUBEKOBO.md).

## Other project tools

| Stage | Install or configure only when needed | Detailed instructions |
|---|---|---|
| M0–M1 | Git, a JDK 21 including javac, VS Code and optionally the Microsoft Java extension pack | [Windows and SSD setup](START-HERE.md), [security checks](CHECKS.md) |
| M2 | JDK 21 and the included Maven Wrapper. Docker Desktop in Linux container mode for PostgreSQL and integration tests. Compose provides PostgreSQL | [Database startup, verification and recovery](POSTGRES.md) |
| M3.8 reservations and recovery | Reuse the M2 setup. No extra software. The PostgreSQL profile tests V4 and V5 and restarts a disposable container. Back up existing volumes before starting the upgraded core. | [Migration recovery](POSTGRES.md#recovery) |
| Browser tests | Node.js, Chrome and playwright-core for automated UI checks. Manual wallet use only requires a browser | [Lab tests](CHECKS.md), [persistent wallet tests](POSTGRES.md) |
| M3 | Go Modules under services/pay. Use the instructions above | [Provider contract](../contracts/provider-v1.md), [first Go lesson](LEARN.md) |
| M4 | Python 3.13 (checked: 3.13.6) with a private environment in services/intelligence/.venv and the locked libraries. See [M4 intelligence service](#m4-intelligence-service) | [Runtime boundaries](STACK.md) |
| Phase I | Nothing new. The PIN pepper file from `scripts/New-PinPepper.ps1`. Passkeys need http://localhost:8080 | [Phase I](#phase-i-transaction-approval), [upgrade and rollback](POSTGRES.md#phase-i--transaction-approval-done-24-december-2026) |
| M5 | Node.js 20.9 or newer (checked: 24.18.0) and the packages pinned in web/package-lock.json. Nothing global. See [M5 customer pages](#m5-customer-pages) | [web/README.md](../web/README.md) |
| M8 | Node 24 (checked) and the packages pinned in mobile/package-lock.json; Expo Go on an Android phone. For the APK or emulator, Android Studio and its SDK. See [M8 mobile preview](#m8-mobile-preview-expo-go) and [the installable app](#installable-android-app-and-emulator-m89) | [mobile/README.md](../mobile/README.md) |
| Hosting and AI services | Deferred. No paid accounts, hosted resources or live keys needed for current work | [Account planning](ACCOUNTS.md) |

## Troubleshooting and maintenance

- **Go works in the task but not in a terminal.** The script found its portable fallback. Select the temporary PATH or use the MSI instructions.
- **An old Go version runs first.** Check `Get-Command go -All`. Put the desired version first in the current terminal PATH and rerun the script.
- **No go.mod found.** Run direct commands inside services/pay. The root contains several independent applications.
- **No Go extension controls.** Check the active VS Code profile, open a .go file and use **Go: Locate Configured Go Tools**. Check the Go output panel before reinstalling.
- **PowerShell blocks scripts.** Respect the machine policy. Use the direct Go commands in services/pay with a working Go executable. No permanent policy change is required.
- **Moving the SSD.** Stop running services, close the editor and eject safely. Update the drive letter when reconnecting. Docker volumes may live on the host computer separately from the repository.

For every new prerequisite, update this guide before asking the builder to install anything. Include the milestone, reason, existing-tool check, official source, steps, verification, expected result, recovery and any costs or global changes. Keep optional tools separate. Link detailed procedures here and record actual setup outcomes in the implementation history. Never paste credentials, private configuration or raw logs into a guide.

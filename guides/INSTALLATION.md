# ZubeKobo installation guide

**Windows x64 · VS Code · PowerShell · Last checked 18 December 2026**

Start here whenever a project task needs a tool, extension, account or configuration change. Sections are ordered by need. The [README](../README.md) covers running the wallets and the [implementation history](../docs/implementation.md) records past setup problems and fixes.

## What you need today

**For M3.1 on this SSD, no new installation is required.** This checkout already contains a verified portable Go toolchain in the ignored build folder. The current simulator uses only the Go standard library. It runs through tests, with no server, Docker, cloud account or API key.

| Goal | What to use | Status on the checked machine |
|---|---|---|
| Run the Go tests | [One PowerShell command or VS Code task](#run-the-go-checks) | Ready with portable Go 1.27.5 |
| Learn and edit Go in VS Code | [Go extension and gopls](#set-up-vs-code-for-go) | Recommended. Go extension absent from the default profile |
| Type go directly in any terminal | [Windows Go installer](#install-go-on-windows) | Optional. Go was absent from the default PATH |
| Check for data races | [MinGW-w64 compiler](#optional-race-detector) | Optional for ordinary tests. GCC missing on this machine |
| Work on the wallets | [Java and database setup](#other-project-tools) | JDK 21, Git, Docker CLI, Node and Java extension pack detected |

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
2. If missing, follow the [official MSYS2 instructions](https://www.msys2.org/) for Windows x64. In the **MSYS2 UCRT64** terminal run `pacman -S mingw-w64-ucrt-x86_64-gcc`. This is a separate optional system installation.
3. In PowerShell at the project root, use the actual installation directory. The example uses the default MSYS2 path for this terminal only.

```powershell
$env:Path = "C:\msys64\ucrt64\bin;$env:Path"
gcc --version
gcc --print-file-name libsynchronization.a
.\scripts\Test-Go.ps1 -Race
```

The additional success line is `PASS | Go race detector`. An ordinary test pass alone leaves this check unverified. Closing the terminal clears its temporary PATH change.

## Other project tools

| Stage | Install or configure only when needed | Detailed instructions |
|---|---|---|
| M0–M1 | Git, a JDK 21 including javac, VS Code and optionally the Microsoft Java extension pack | [Windows and SSD setup](START-HERE.md), [security checks](CHECKS.md) |
| M2 | JDK 21 and the included Maven Wrapper. Docker Desktop in Linux container mode for PostgreSQL and integration tests. Compose provides PostgreSQL | [Database startup, verification and recovery](POSTGRES.md) |
| Browser tests | Node.js, Chrome and playwright-core for automated UI checks. Manual wallet use only requires a browser | [Lab tests](CHECKS.md), [persistent wallet tests](POSTGRES.md) |
| M3 | Go Modules under services/pay. Use the instructions above | [Provider contract](../contracts/provider-v1.md), [first Go lesson](LEARN.md) |
| M4 | Deferred. Python environment only under services/intelligence/.venv. No project-wide virtual environment | [Runtime boundaries](STACK.md) |
| M5 | Deferred. Next.js and TypeScript dependencies belong under web with their own package manifest and lockfile | [Milestones](../PHASES.md) |
| Hosting and AI services | Deferred. No paid accounts, hosted resources or live keys needed for current work | [Account planning](ACCOUNTS.md) |

## Troubleshooting and maintenance

- **Go works in the task but not in a terminal.** The script found its portable fallback. Select the temporary PATH or use the MSI instructions.
- **An old Go version runs first.** Check `Get-Command go -All`. Put the desired version first in the current terminal PATH and rerun the script.
- **No go.mod found.** Run direct commands inside services/pay. The root contains several independent applications.
- **No Go extension controls.** Check the active VS Code profile, open a .go file and use **Go: Locate Configured Go Tools**. Check the Go output panel before reinstalling.
- **PowerShell blocks scripts.** Respect the machine policy. Use the direct Go commands in services/pay with a working Go executable. No permanent policy change is required.
- **Moving the SSD.** Stop running services, close the editor and eject safely. Update the drive letter when reconnecting. Docker volumes may live on the host computer separately from the repository.

For every new prerequisite, update this guide before asking the builder to install anything. Include the milestone, reason, existing-tool check, official source, steps, verification, expected result, recovery and any costs or global changes. Keep optional tools separate. Link detailed procedures here and record actual setup outcomes in the implementation history. Never paste credentials, private configuration or raw logs into a guide.

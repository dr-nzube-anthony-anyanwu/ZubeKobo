# Where does my virtual environment go?

## Today • one command, two parts

A visitor types an amount in the frontend. The frontend is the part a person sees and clicks. The backend decides whether the transfer is allowed. It returns the result and the frontend displays a receipt. Java serves both the web files and the API at http://127.0.0.1:8068, so only one terminal is needed now.

1. Open the extracted folder containing README.md, AGENTS.md and scripts in VS Code.
2. Open Terminal → New Terminal. Run `java -version`, then `java scripts/Build.java test`, then `java scripts/Build.java run`. See [Windows setup](START-HERE.md) for JDK installation.
3. Open the address printed by the run command. Leave the terminal running. Stop with Ctrl+C when done.

## Follow one transfer

- The frontend lives in examples/java-lab/src/main/resources/lab. index.html defines what is on screen, style.css defines its appearance and app.js handles review, confirmation, sending, receipts and reset. Edit a label in HTML, save and refresh. A refresh also starts a new wallet.
- The backend lives in examples/java-lab/src/main/java/ng/zubekobo/lab. Lab.java handles POST /start and POST /send. Money.java validates naira and converts it to kobo. Ledger.java records paired changes and rejects overspending. Stop, retest and restart after changing Java.
- The current data lives in memory. The separate Spring Boot wallet below uses PostgreSQL. The ledger is authoritative even if a visitor changes a displayed number. Simulated and local only.

## M2A • separate local Spring Boot process

The JDK-only wallet stays on 8068 and uses its own temporary ledger. The core in services/core listens on 127.0.0.1:8080. The default build permits only GET /health/ready. The readiness controller receives Spring's ApplicationAvailability through its constructor and checks whether the application accepts traffic. The access rules live in WebSecurity.java. See [startup commands](../README.md).

The default Maven build runs HTTP tests without Docker. The postgres profile also compiles src/postgres/java, which contains the session HTTP adapter and transactional store. Those routes are enabled only when configured, as in application-local.properties. A session cookie is shared across tabs, unlike the independent 8068 lab sessions. The [postgres Maven profile](POSTGRES.md) adds JPA, Flyway, the PostgreSQL driver and a disposable Testcontainers test. Pair its packaged JAR with the local Spring profile to migrate the Compose database.

## M2B.6 • persistent local wallet

The local PostgreSQL profile serves /wallet.html, /wallet.css and /wallet.js from services/core/src/main/resources/static. The default security chain denies all three. SessionApi permits those exact GET paths when the session API is enabled. Only the Java service writes ledger entries.

On page load the browser calls GET /api/v1/sessions/current. It creates a session only after 401. SessionStore reads the original expiry under a shared lock, so refreshing cannot extend the lifetime. A transfer starts with a review, then confirmation sends an integer kobo amount and a fresh request key. The client loads balances, history and the saved receipt from the API. How it works retrieves the actual journal separately. This small local flow keeps the M1 example independent until the planned Next.js work.

## M3.1 • Go simulator tests

The module in services/pay is a standard library package. Use Go 1.23 or newer. In a new PowerShell session from the root, select the portable toolchain if present or use Go on PATH. These settings affect only that terminal. Generated caches stay under ignored build/.

```powershell
if (Test-Path .\build\go1.27.5\go\bin\go.exe) {
    $env:Path = (Resolve-Path .\build\go1.27.5\go\bin).Path + ';' + $env:Path
}
$env:GOCACHE = Join-Path (Get-Location) 'build/go-cache'
$env:GOPATH = Join-Path (Get-Location) 'build/go-path'
go version
Set-Location services/pay
go test ./...
go vet ./...
```

Run `go test -race ./...` when supported. Windows race detection requires cgo and a compatible C compiler. The portable toolchain is local and ignored. A fresh checkout needs its own Go installation. No global settings, external Go packages or Go server are required for these tests. See [the contract](../contracts/provider-v1.md).

## Runtime locations

| Location in the target project | Runtime | Dependency management |
|---|---|---|
| services/core | JDK 21 and Spring Boot | pom.xml and Maven Wrapper |
| services/pay | Go | go.mod and go.sum for dependencies |
| services/intelligence | Python and FastAPI | .venv plus pyproject.toml and a lock file |
| web | Node.js and Next.js | package.json and package lock |
| infra | Docker Compose for PostgreSQL | compose.yaml and a named volume |

A .venv holds a private Python interpreter environment and installed Python libraries. A .env holds configuration values. The similar names refer to different things. Never store application code inside .venv and never commit real credentials. This build uses neither. The included .env.example contains placeholders only.

## M4 only • create the Python environment on the SSD

Wait until Codex has created services/intelligence and its dependency manifest. Start in the repository root. Confirm the folder exists before changing directory.

```powershell
Test-Path .\services\intelligence
```

If False, stop here. When True, run these commands in a new PowerShell terminal.

```powershell
Set-Location .\services\intelligence
py --version
py -m venv .venv
.\.venv\Scripts\python.exe -c "import sys; print(sys.executable)"
.\.venv\Scripts\python.exe -m pip --version
```

The printed interpreter path should end in services\intelligence\.venv\Scripts\python.exe. In VS Code install Microsoft's Python extension. Press Ctrl+Shift+P → Python: Select Interpreter → Enter interpreter path and browse to that file. If desired, activate with `.\.venv\Scripts\Activate.ps1`. If PowerShell blocks it, use the explicit interpreter as above. There is no need to weaken execution policy.

Use the install command documented with the future lockfile. Do not guess package versions or install globally. If the SSD drive letter or computer changes, recreate the environment using the lockfile. The root .gitignore excludes .venv directories. To return to the root from services/intelligence run `Set-Location ..\..`.

Use separate terminals when the services actually exist. Start PostgreSQL, core and only the additional services needed for that lesson. Leave live OpenRouter calls disabled while learning. See [Python venv documentation](https://docs.python.org/3/library/venv.html).

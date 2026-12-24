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

## M3.8 • Java recovery and Go simulator tests

The [restart test](../services/core/src/postgres-test/java/ng/zubekobo/core/ProviderRecoveryTests.java) closes the first Java connection, restarts its disposable PostgreSQL container and opens a new connection as the runtime role. A stub records whether Java submits or looks up the original payment. The worker runs only when the test calls it.

Run `.\mvnw.cmd -Ppostgres verify` in services/core for the [reservation tests](../services/core/src/postgres-test/java/ng/zubekobo/core/TransferTests.java). A hold reduces what Ada can spend while the posted journal balance stays unchanged. The tests call the reservation method directly. Customer routes cannot start a provider payment.

In services/core run `.\mvnw.cmd verify` to test [reply handling](../contracts/provider-v1.md#java-reply-handling). A stub supplies a Java future, a placeholder for a reply that can arrive later. The client waits up to the signed deadline. An unanswered call leaves the original reference available for lookup. These tests use no provider server or database.

From the root run `.\scripts\Test-Go.ps1 -Java` to verify [Java signing](../contracts/provider-v1.md#java-signing-fixture) against the Go handler. A private process pipe carries the test requests. The wallet has no route to the simulator.

The handler uses a buffered Go channel as a four-slot counter. A worker reserves a slot before starting and releases it when its provider call ends. The [batch exercise](../services/pay/internal/paymenthttp/dispatch_test.go) uses separate channels for jobs and replies. Only the test batches work.

The [handler tests](../services/pay/internal/paymenthttp/handler_test.go) use the Go standard library, ephemeral keys and in-process requests. No listener, certificates or configured secrets are needed.

The [restart tests](../services/pay/internal/provider/journal_test.go) use temporary files and a separate Go test process. No database or additional installation is required. Each file has one owner. Java remains the only ledger writer.

The Go module under services/pay uses only the standard library. From the root run `.\scripts\Test-Go.ps1` or use the VS Code task **ZubeKobo - Verify Go**. The [installation guide](INSTALLATION.md) covers the portable toolchain, permanent installation, editor support and optional race detector. The [provider contract](../contracts/provider-v1.md) describes expected outcomes.

## Planned P1 identity boundary

Keep the existing 8068 teaching lab and 8080 demo as fixtures. Spring Security will resolve customer and staff principals independently. PostgreSQL will hold durable wallet ownership outside the demo purge graph. Go remains a payment simulator with no user or admin authority. See the [impact map](../docs/P1-Ownership.md#repository-impact-map). No identity tooling or additional service is required for this design review.

## M5 • Next.js pages served by Java

The new customer pages live in [web](../web/README.md). Node.js is only a build tool: `npm run check` in web/ writes plain HTML, CSS, JavaScript and font files to web/out. The core serves that folder at the root, http://127.0.0.1:8080, when `zubekobo.web.root` is set, as the local profile does; the previous pages move to `/classic` ([WebPreview.java](../services/core/src/main/java/ng/zubekobo/core/WebPreview.java)). The pages and the API share one origin, so the HttpOnly session cookie, exact Origin check, CSRF proof and Content-Security-Policy work unchanged. No proxy or Node server runs. The handler serves GET and HEAD only, allowlists file names, stays inside the folder and answers 404 with the export's own page. The current pages at `/` keep working until each screen moves.

## Phase I • transaction approval

Approval is checked in Java (`TransactionSecurity`) before each money action and recorded in PostgreSQL (`security` schema). Passkeys are verified on the server with webauthn4j; the browser only relays the WebAuthn response. The PIN pepper is a local secret file read through Spring's config tree, never stored in the database. Builds from before phase I cannot move money on an upgraded database (the `zk_customer_approved` role). No new runtime or service.

## Runtime locations

| Location in the target project | Runtime | Dependency management |
|---|---|---|
| services/core | JDK 21 and Spring Boot | pom.xml and Maven Wrapper |
| services/pay | Go | go.mod and go.sum for dependencies |
| services/intelligence | Python and FastAPI | .venv plus pyproject.toml and a lock file |
| web | Node.js and Next.js at build time only. Java serves the export | package.json and package-lock.json |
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

Then install the locked libraries: `.\.venv\Scripts\python.exe -m pip install -r requirements.lock` (FastAPI, Uvicorn, httpx, Pydantic, scikit-learn, NumPy and pytest, about 400 MB; slow on exFAT). Do not guess package versions or install globally. If the SSD drive letter or computer changes, recreate the environment using the lockfile. The root .gitignore excludes .venv directories. To return to the root from services/intelligence run `Set-Location ..\..`.

**Since M4 the service exists** (24 December 2026). Start it with `.\scripts\Start-Intelligence.ps1` from the root in its own terminal (127.0.0.1:8095); run its tests with `.\scripts\Start-Intelligence.ps1 -Test`; rerun the experiment with `.\.venv\Scripts\python.exe -m experiment.run` in services/intelligence. It has no database access: Java sends it facts and treats its answers as advice, falling back to rules and templates when it is off. Live OpenRouter calls happen only with `AI_ENABLED=true` in the root .env and stay within the service's spending ledger. See [Python venv documentation](https://docs.python.org/3/library/venv.html).

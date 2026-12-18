# ZubeKobo

**A Nigerian digital banking and payment simulation built for learning and live demonstrations.**

Explore a transfer from review to receipt, see how account balances change and inspect the paired accounting entries behind it. Every person and amount in the demo is fictional. **No real funds move. Keep the application on localhost.**

[Installation guide](guides/INSTALLATION.md) · [Implementation history and handoff](docs/implementation.md) · [Milestones](PHASES.md) · [Product guide](guides/PRODUCT.md) · [API reference](contracts/openapi.yaml) · [Security](guides/THREATS.md)

## Project status

| Component | State | Entry point |
|---|---|---|
| Persistent wallet | M2 verified locally with Spring Boot and PostgreSQL | [Open wallet](http://127.0.0.1:8080/wallet.html) |
| Standalone teaching wallet | M1 verified locally with JDK 21 | [Open lab](http://127.0.0.1:8068) |
| Go payment simulator | M3 in progress, local library with contract tests | [Provider contract](contracts/provider-v1.md) |
| Financial intelligence, Next.js and hosting | Planned | [Roadmap](docs/10-Roadmap.md) |

Start the selected application before opening its link. The current wallet supports internal transfers from Ada to Emeka, simulated receipts, transaction history and reset. The Go package models immediate and delayed success or failure in memory. It remains isolated from the wallet and loses its records when the process exits. No cloud account, live provider or AI key is required.

## Run the persistent wallet

Use **JDK 21**, PowerShell and Docker Desktop with Linux containers. The repository includes the Maven Wrapper. The first run needs access to download dependencies and container images. Open the repository root in VS Code and run the following from its terminal.

```powershell
java -version
.\scripts\Initialize-LocalDb.ps1
docker compose -f infra/compose.yaml up -d --wait db
Set-Location services/core
.\mvnw.cmd -Ppostgres verify
java -jar target/postgres/core-0.0.1-SNAPSHOT.jar --spring.profiles.active=local
```

Open [127.0.0.1:8080/wallet.html](http://127.0.0.1:8080/wallet.html). Use this exact host. The initializer preserves existing local credentials. See [database setup, verification and recovery](guides/POSTGRES.md) before changing credentials, migrations or storage.

1. Review a simulated ₦20,000 transfer from Ada to Emeka. Confirm only after checking the recipient, amount and zero fee.
2. Open the receipt. Ada should have ₦80,000 remaining. **How it works** shows Emeka’s ₦50,000 balance and the paired entries.
3. Reload the page and open the same receipt from **Activity**. The session lasts 30 minutes. Tabs in one browser profile share it.
4. If the outcome is uncertain, use **Retry safely**. Check Activity before starting another payment. Reset starts a fresh simulation.

Stop Java with Ctrl+C. From the repository root, run `docker compose -f infra/compose.yaml stop db` to preserve the named volume. Stop services before disconnecting an external drive.

## Run the standalone lab

For the quickest walkthrough, use JDK 21 from the repository root.

```powershell
java scripts/Build.java test
java scripts/Build.java run
```

Visit [127.0.0.1:8068](http://127.0.0.1:8068). Each reload starts a new in-memory wallet. Stop with Ctrl+C. This lab runs independently of PostgreSQL. See the [presentation walkthrough](guides/PRESENT.md).

## Architecture

```text
Browser · HTML, CSS and JavaScript
    │  same-origin HTTP and JSON
    ▼
Spring Boot · sessions, authorization, transfers and receipts
    │  JDBC transactions and Flyway migrations
    ▼
PostgreSQL · accounts, journal entries, audit records and outbox
```

Java owns all financial writes. Amounts use whole kobo. One request key identifies one instruction, so retrying a confirmed transfer can recover the saved decision. A posted payment has equal and opposite entries. A decline cannot create a successful receipt. See [one payment from end to end](docs/implementation.md#trace-one-internal-payment).

| Directory | Contents |
|---|---|
| [services/core](services/core) | Spring Boot API, customer wallet, migrations and tests |
| [services/pay](services/pay) | Go module for deterministic provider simulation |
| [examples/java-lab](examples/java-lab) | Standalone teaching application |
| [infra](infra) | Local Compose configuration and database roles |
| [contracts](contracts) | Public API schemas and internal provider contract |
| [scripts](scripts) | Build, browser verification, database setup and secret checks |

## Verification

Run each command from the directory shown. The [installation guide](guides/INSTALLATION.md) explains which tools you need, how to check existing installations and how to set up VS Code. See [runtime boundaries](guides/STACK.md) for service-specific details.

| Directory | Command | Purpose |
|---|---|---|
| Root | `java scripts/Guard.java` | Limited local pattern check |
| Root | `.\scripts\Scan-Secrets.ps1` | Scan staged changes and history with Gitleaks. Use `-Download` on first setup |
| services/core | `.\mvnw.cmd verify` | Docker-free readiness and route-denial tests |
| services/core | `.\mvnw.cmd -Ppostgres verify` | Disposable PostgreSQL tests, including posting, replay, rollback and concurrent spending |
| Root | `node scripts/core-browser-check.cjs` | [Chrome wallet checks](guides/POSTGRES.md) with the local core running |
| Root | `node scripts/browser-check.cjs` | [Chrome lab checks](guides/CHECKS.md) with the standalone lab running |
| Root | `.\scripts\Test-Go.ps1` | Run Go tests and vet on Windows using installed or portable Go. Also available as **ZubeKobo - Verify Go** in VS Code |
| services/pay | `go test ./...` followed by `go vet ./...` | Go provider contract and static analysis. Run `go test -race ./...` on a supported toolchain |

The default Spring Boot build exposes only [readiness](http://127.0.0.1:8080/health/ready) when launched with `.\mvnw.cmd spring-boot:run`. A 403 at the root is expected. Use the PostgreSQL build and local profile above to see the wallet.

## Working on ZubeKobo

Read [repository instructions](AGENTS.md), the [current handoff](docs/implementation.md#resume-here) and [phase checklist](PHASES.md) before editing. After each completed part or phase, update this README, append verified results to [implementation history](docs/implementation.md) and align affected guides, contracts and tests.

Keep secrets, session data and personal records out of source control and logs. No public release has been verified. Deployment, paid resources and external publication require explicit authorization.

[Learning guide](guides/LEARN.md) · [Requirements](docs/02-SRS.md) · [Testing plan](docs/09-Testing.md) · [Development prompts](prompts/NEXT.md)

**Dr. Anthony Nzubechukwu Anyanwu · ZubeVision Technologies Ltd**

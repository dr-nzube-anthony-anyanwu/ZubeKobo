# ZubeKobo • Every kobo accounted for

**Dr. Anthony Nzubechukwu Anyanwu · ZubeVision Technologies Ltd · Presentation build 0.2**

Read [the frontend and backend guide](guides/STACK.md), [product direction](guides/PRODUCT.md), [presentation script](guides/PRESENT.md) and [updated assistant prompt](prompts/PRODUCT.md).

Start with [the Windows guide](guides/START-HERE.md). Do not expose this lab to the internet. Fictional funds only. No passwords, cloud account, payment service or API key is needed.

## First five minutes

Open the folder containing this file in VS Code. In Terminal → New Terminal, run one line at a time with JDK 21 installed.

```powershell
java -version
java scripts/Guard.java
java scripts/Build.java test
java scripts/Build.java run
```

Visit [the local lab](http://127.0.0.1:8068). Review 20000, confirm, close the receipt, open How it works, replay and reset. Stop with Ctrl+C. The test runner also prints a temporary port which closes when tests finish. Only the run command keeps the app open.

## Spring Boot core · M2A

The wallet on port 8068 works independently of the new service. From the project root, run the following in PowerShell with JDK 21. The wrapper downloads Maven and dependencies on first use.

```powershell
Set-Location .\services\core
.\mvnw.cmd verify
.\mvnw.cmd spring-boot:run
```

Visit [readiness](http://127.0.0.1:8080/health/ready) or run `Invoke-RestMethod http://127.0.0.1:8080/health/ready` in another terminal. Expect UP after startup. The root path returns 403 by design. Stop with Ctrl+C. No database, Docker or credentials are needed. See [the runtime guide](guides/STACK.md) for the boundary.

## Optional local database · M2B.4

Follow [PostgreSQL startup and recovery](guides/POSTGRES.md) to run the separate database-enabled core. Verify with `.\mvnw.cmd -Ppostgres verify` in services/core with Docker running. Tests use a disposable database. The core now supports [isolated sessions and account reads](docs/06-Contracts.md) with balanced fictional opening entries. The core supports [internal transfers, simulated receipts, ledger lines and paginated history](docs/06-Contracts.md). With the PostgreSQL JAR running under the local profile, open [the persistent wallet](http://127.0.0.1:8080/wallet.html). Reloading resumes an active simulation. The wallet on port 8068 still uses its independent in-memory ledger.

## Read in this order

1. [Windows and SSD setup](guides/START-HERE.md) and [manual browser checks](guides/CHECKS.md).
2. [File-by-file lesson](guides/LEARN.md) and [current threat record](guides/THREATS.md).
3. [Phases and remaining work](PHASES.md) and [account setup by phase](guides/ACCOUNTS.md).
4. [First Codex or Claude Code prompt](prompts/FIRST.md) and [implementation prompts](prompts/NEXT.md).
5. [Original design index and repository instructions](AGENTS.md). The 12 Markdown documents include revised audience guidance. Word copies are the earlier design snapshot. [Review copies](reference/Word) are optional.

## What actually runs

A Java 21 in-memory ledger and a local HTML/CSS/JavaScript teaching screen. Ada sends NGN to Emeka. It is intentionally limited to one direction and a fixed beneficiary. Each page load gets a new temporary session. The server caps active sessions at 64 and commands per session at 100. Restarting discards everything.

The original design documents describe the target. References there to an empty planning pack describe its previous state. Section M0 of AGENTS.md is the first review gate. Verify the existing files before changing them. The wallet source is in examples/java-lab. Persistent financial operations, Go, Python, Next.js, AI and public hosting are future phases. Never present this lab as deployed banking software.

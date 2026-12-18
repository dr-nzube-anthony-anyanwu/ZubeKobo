# ZubeKobo implementation history

**Simulation only · Last reviewed 18 December 2026 · Africa/Lagos**

## Resume here

| Question | Current answer |
|---|---|
| What works? | M0–M2 passed their local exit checks. The primary wallet uses Spring Boot and PostgreSQL. The original JDK lab remains independent. |
| What changed most recently? | M3.1 introduces the Go provider contract and an isolated in-process simulation. The Java wallet continues to accept internal payments only. |
| What comes next? | M3.2. Prove durable recovery of the same provider reference and original decision time after restart. Start with a failing test. See the [provider contract](../contracts/provider-v1.md). |
| What must remain true? | Java alone changes balances. A missed reply, deadline, missing lookup or pending status never authorizes a release, second payment or redirect. Keep every operation synthetic and local. |
| What remains unverified? | End-to-end T05, the provider half of T09, signed service traffic, deployment controls and all future AI features. See [open work](#open-work). |

For installation and editor setup, see [the central installation guide](../guides/INSTALLATION.md). From the root, run `.\scripts\Test-Go.ps1` to check Go without a global PATH change.

Start with [README](../README.md), [repository instructions](../AGENTS.md) and [PHASES](../PHASES.md). Compare this page with the working tree before continuing. Uncommitted work can be newer than this record.

```powershell
Get-Location
git status --short --branch
git log -8 --format="%h %ad %s" --date=short
git diff --stat
git diff --cached --stat
```

Run commands from the repository root unless a service folder is specified. For an exact file list use `git show --stat <commit>` with the short ID in the timeline. For recent history use `git log --oneline -- docs/implementation.md`. Keep unrelated work intact. Use Markdown as the authority for requirements and Git plus reproducible tests as evidence of actual behaviour.

## How the system fits together

| Component | Where to read | Responsibility |
|---|---|---|
| Teaching wallet | [Java lab](../examples/java-lab/src) | JDK 21 serves the UI and HTTP endpoints in one process on port 8068. A refresh creates a fresh in-memory simulation. |
| Persistent wallet | [HTML](../services/core/src/main/resources/static/wallet.html), [CSS](../services/core/src/main/resources/static/wallet.css), [JavaScript](../services/core/src/main/resources/static/wallet.js) | Customer review, confirmation, activity, receipt, print, safe retry and optional accounting explanation. Served on 8080 under the local PostgreSQL configuration. |
| Default core | [Main Java package](../services/core/src/main/java/ng/zubekobo/core) | CoreApplication boots Spring. ReadinessController reports traffic readiness. WebSecurity denies other routes by default. |
| Session boundary | [SessionApi](../services/core/src/postgres/java/ng/zubekobo/core/SessionApi.java), [SessionStore](../services/core/src/postgres/java/ng/zubekobo/core/SessionStore.java) | Restrict routes and browser origin, validate sessions and write proofs, issue and reset synthetic accounts, expire and purge complete sessions. |
| Financial writes | [TransferInput](../services/core/src/postgres/java/ng/zubekobo/core/TransferInput.java), [TransferStore](../services/core/src/postgres/java/ng/zubekobo/core/TransferStore.java) | Validate instructions, claim request keys, lock accounts in order, check funds and commit decisions atomically. |
| Financial reads | [TransferReads](../services/core/src/postgres/java/ng/zubekobo/core/TransferReads.java), [HistoryCursor](../services/core/src/postgres/java/ng/zubekobo/core/HistoryCursor.java) | Reconstruct receipts and signed entries. Return posted activity ordered by timestamp and payment ID. Enforce ownership on every lookup. |
| Database | [Compose](../infra/compose.yaml), [roles](../infra/roles.sql), [Flyway migrations](../services/core/src/main/resources/db/migration) | PostgreSQL stores sessions, accounts, claims, decisions, immutable entries, audit records and outbox events. Flyway applies ordered schema changes. |
| Provider simulation | [Go module](../services/pay/go.mod), [provider package](../services/pay/internal/provider) | Test deterministic outcomes without a listener, real provider, database access or money movement. |
| Verification | [Scripts](../scripts), [default tests](../services/core/src/test/java/ng/zubekobo/core), [PostgreSQL tests](../services/core/src/postgres-test/java/ng/zubekobo/core) | Separate fast checks, independent database tests and browser evidence. Follow the [verification guide](#verification-and-recovery). |

### Trace one internal payment

1. The browser resumes the current session or starts a fresh 30-minute simulation. Ada starts with ₦100,000 and Emeka with ₦30,000. The two opening journals include offsetting entries against an opening account.
2. The customer reviews the recipient, zero fee and amount. Confirmation converts ₦20,000 to 2,000,000 integer kobo. A fresh request key identifies the instruction. A retry reuses the original key and amount.
3. The browser sends same-origin JSON to Java. The HTTP layer checks the host, write origin, cookie, one CSRF proof and the request format. Java verifies access and validates the amount independently of the screen.
4. Java claims the key within the session and operation. A matching normalized request returns the existing decision. Changing the request under that key returns 409. Stable account lock ordering reduces deadlocks. A separate balance query after locking sees intervening committed payments.
5. For a posted transfer, the payment, audit row, outbox event, journal and two signed entries commit together. The entries sum to zero. Ada has ₦80,000 and Emeka ₦50,000. A failed credit insert rolls the whole transaction back.
6. Insufficient funds saves a decline without a receipt or posted entries. A validation error can also return 422. The client checks the response shape. A lost response leaves the outcome uncertain until the same instruction is retried.
7. The browser reads balances, activity and the saved receipt. The optional engineering view loads the actual ledger. The database reconciliation view reports discrepancies without editing the ledger.

### Decisions that future changes must preserve

- A session is shared across tabs in one browser profile. Separate contexts isolate simulations. The session digest lives in PostgreSQL. Expiry uses the original database time. Reloading never renews it. Reset revokes the previous session and issues a new one atomically.
- A shared database lock keeps reset from interleaving with a protected read. A missing or foreign object returns the same 404. Expiry or revocation returns 401. Hiding a button cannot grant or remove authority.
- A history cursor identifies where the previous page ended. It is bound to the account and session. Authorization still runs on every page. Newer payments become visible on refresh.
- The browser retains a pending synthetic command and retry key only for recovery in that tab. Credentials stay out of browser storage. Closing the tab can lose the retry key. Inspect Activity before attempting another payment.
- The M1 process lock is useful for teaching. M2 uses PostgreSQL transactions across independent connections. A Go mutex only protects its own process. No process-local test proves multi-instance durability.

## Verification and recovery

| Run from | Commands or procedure | What it verifies |
|---|---|---|
| Root | `java scripts/Guard.java`, `.\scripts\Scan-Secrets.ps1`, `git diff --cached --check` | Limited source patterns, staged and historical Gitleaks scans, staged whitespace. Inspect untracked paths separately. |
| Root | `java scripts/Build.java test`, then [lab checks](../guides/CHECKS.md) | M1 ledger and HTTP tests, optional Node and Chrome tests against the running lab. |
| services/core | `.\mvnw.cmd verify` | Default readiness and denial of application routes without a database. |
| services/core | `.\mvnw.cmd -Ppostgres verify` | Docker-backed disposable databases for migration, session, transfer and history tests. The total includes the default tests. |
| Root with local core running | `node scripts/core-browser-check.cjs` using [browser prerequisites](../guides/POSTGRES.md) | Local Chrome with synthetic sessions. Screenshots and PDF evidence stay under ignored build/. |
| services/pay | `go test ./...`, `go vet ./...`, `go test -race ./...` where supported | Provider contract, static analysis and optional race detection. See [Go setup](../guides/INSTALLATION.md). |

Use [PostgreSQL startup and recovery](../guides/POSTGRES.md) for role provisioning, migrations, read-only reconciliation and shutdown. Preserve the named volume, original credentials and applied migration checksums. Rehearse recovery on a disposable copy. A ready HTTP server alone does not prove database health. A nonzero discrepancy count warrants investigation before further posting.

## Open work

- **M3** needs durable reference recovery, authenticated internal calls, strict transport validation, bounded workers, cancellation, Java holds and outbox leases. Test lost replies, repeated final confirmations, definitive failure and an internal payment racing a reservation after restart.
- **Operational risk** includes shared rate limits, cleanup during prolonged downtime, hosted TLS and cookie settings, monitoring, dependency checks, rollback drills and resource measurements. The current installation is loopback only. T12 has partial evidence.
- **Product validation** still needs screen-reader testing, native print preview, projector checks, a five-person usability study and broader accessibility tests. Local Chrome evidence covers selected screens and widths.
- **Later design** includes Python FastAPI with a dedicated service environment, scoring, LangGraph and OpenRouter, then Next.js and TypeScript with their own package management. No live model call, provider integration, public deployment or hosting claim follows from the design documents.

## How to maintain this record

After **every completed part, fix or milestone**, refresh the handoff above, update the root README and append a dated entry below. Update PHASES and any affected tests, contracts, prompts and guides in the same change. Update [the installation guide](../guides/INSTALLATION.md) before asking for new setup. Preserve earlier outcomes. When correcting an earlier report, state the new evidence and the reason. Use the commit subject when the current commit ID does not exist yet.

```text
YYYY-MM-DD · milestone and behaviour · checkpoint or commit subject
Purpose and requirement IDs
Implementation, files and decisions
Observed problem, cause, correction and date verified
Checks actually run, results, skipped checks and evidence
Migration or recovery notes when relevant
Remaining risk and first next test
```

Record only sanitized facts and synthetic examples. Exclude secret values, API keys, session material, raw prompts, customer data, private paths, environment dumps, private service URLs and unfiltered logs. Keep generated reports and screenshots out of Git. A test intentionally failing before a new feature or during an injected fault is labelled separately from an observed product defect.

## Dated engineering record

This history was reconstructed from local Git, [PHASES](../PHASES.md), test code, guides and the recorded local runs. The design documents carry 17 December 2026. The first eight Git checkpoints all carry 18 December 2026. For work predating the first checkpoint, the date means **verified by that date**. Earlier individual edit times and unrecorded experiments cannot be reconstructed reliably.

### 2026-12-17 · Design baseline

The [PRD](01-PRD.md), [requirements](02-SRS.md), [architecture](03-Architecture.md), [security plan](04-Security.md), [database design](05-Database.md), [contracts](06-Contracts.md), [AI plan](07-AI.md), [deployment plan](08-Deployment.md), [test catalogue](09-Testing.md), [roadmap](10-Roadmap.md) and [curriculum](11-Curriculum.md) define the intended product. [AGENTS](../AGENTS.md) carries the working agreement. Early references to a planning-only repository describe this period. The goal is a clearly labelled Nigerian banking simulation for customers and presenters with optional technical detail.

### 2026-12-18 · M0 and M1 · `1d7111f`

**Foundation.** Local Git, ignore rules, placeholder configuration, threat notes, Java Guard and the Windows Gitleaks wrapper established the baseline. A synthetic credential was detected in an isolated index. Two matches came from the downloaded scanner documentation and repeated inside its archive. Those third-party artifacts stayed outside the source checkpoint. The original review snapshots were checked separately. No remote CI result was established.

**Wallet.** Lab.java served the browser and teaching endpoints. Money.java parsed decimal text exactly. Ledger.java synchronized the in-memory decision map and reconstructed balances from paired movements. The UI added a review step, edit and cancellation, confirmation, printable receipts, Activity, reset and a separate replay explanation. The lab caps active sessions at 64 and commands per session at 100.

**Defects and regression evidence.** A paused send that finished after reset returned 200. Revocation checks now reject it with 401. Noncanonical request IDs return 422. The browser clears stale activity after a simulated 401. The exact-balance regression uses a fresh ledger, spends the full available amount and then verifies that one additional kobo is declined without changing the first snapshot. A test clock verified access at 29:59 and denial at 30:00, followed by cleanup without disrupting a younger session.

**Evidence.** LedgerTest and HttpTest, the Node smoke test and Chrome checks passed. T01–T03 and local T09 included ten concurrent retries, 100 single-process spending races and lost-response recovery. T11 checks covered 360, 768, 1024 and 1440 px, keyboard navigation, repeat Enter protection and print CSS. M1 has no persistence or cross-process locking.

### 2026-12-18 · M2A · `692d0cb`

The original lab moved to examples/java-lab with its launch commands preserved. The lab regression checks passed again. The new services/core project used JDK 21, Spring Boot 4.1.3 and Maven Wrapper 3.10.2. Initial HTTP tests saw 401 from the default policy, including readiness. An explicit stateless policy permitted only GET /health/ready and denied other paths. Three readiness tests verified UP, refusal and default denial. The packaged service bound to loopback port 8080. No database was needed.

### 2026-12-18 · M2B.1 · `ec383fe`

PostgreSQL 17.11 ran under Docker Compose on loopback port 5432. The configuration separates administrator, migration owner and application runtime. A named volume retains data. The first disposable database test found zero migrations. Adding V1__demo_session.sql established the first schema and the PostgreSQL build passed four tests. The test-only V9999 rollback probe intentionally failed and preserved the original row. It is absent from production migration resources. Restarting the local database retained V1. Later grants and migrations supersede the initial runtime restrictions.

### 2026-12-18 · M2B.2 · `1966470`

FR01 and N02 introduced sessions, account reads, balanced opening journals and atomic reset. The initial test saw 403 because session creation had no permitted route. The scoped security chain, SessionApi, SessionStore and V2__session_accounts.sql enabled the intended requests. Two sessions survived a Java restart. Foreign account access returned 404. The old session failed after reset while the second session retained access. Nine PostgreSQL profile tests and three default tests passed. They covered CSRF, role restrictions, concurrent resets, expiry, whole-session cleanup and rejection of cross-session journal entries.

### 2026-12-18 · M2B.3 · `c9ee2cf`

FR02–FR04 and N01 introduced V3__internal_transfers.sql, TransferInput and TransferStore. The transfer route initially returned 403 before implementation. The scoped POST route now saves a stable decision and protects its key. The PostgreSQL build passed 16 tests. T02 verified exact kobo, invalid commands, ownership, insufficient funds and spending the last kobo. T03 resolved ten concurrent submissions to one payment. A changed amount returned 409.

T04 deliberately failed the credit insert. Balances stayed unchanged and the claim, payment, audit and event rolled back. A malformed test journal was detected and rolled back. Internal T09 used two distinct PostgreSQL connections per round. Across 100 fresh races, two ₦70,000 requests competed for ₦100,000. One posted and one declined in each round. Provider reservations remained unimplemented.

### 2026-12-18 · M2B.4 · `d5920ac`

The first lookup tests saw 403 for the new routes. SessionApi allowed only the three intended reads. TransferReads scoped detail, ledger and history to the active session. HistoryCursor kept the original timestamp precision in PostgreSQL. A second sort key resolved timestamp ties. Tests included changes between pages, tampered cursors, cross-account use, reset and expiry. Declines have a reason, a null receipt and no activity lines. The first OpenAPI file described these three routes.

All 22 PostgreSQL profile tests passed. The separate default build passed three. A live local ₦20,000 payment kept one receipt and two lines after restarting Java. An identical replay returned 200. An altered request returned 409. Reconciliation found zero discrepancies.

### 2026-12-18 · M2B.5 · `c00d818`

A conflicting second CSRF header was ignored when the first value was valid. A regression test reproduced an unintended 201. Requiring exactly one proof on transfer and reset produced 403 for both conflicting orders. Tests verified unchanged balances, session access and continued availability of the original key.

An initial audit incorrectly reported that discarded-response coverage was absent. An existing replay authorization test already discarded the first reply. The new T03 test additionally matched the recovered ID and signed debit to the single history item. The API contract expanded to eight operations, including the distinct validation and decline shapes for 422. The PostgreSQL build passed 24 tests. The default build passed three. The roadmap still required a persistent browser receipt before M2 could close.

### 2026-12-18 · M2B.6 · `d28ab74`

Spring began serving the wallet from its own origin. The ninth operation, GET /api/v1/sessions/current, restores an active session without issuing a new cookie or changing its original expiry. The three static assets are denied in the default build. A restrictive content policy limits browser connections and prevents framing.

Chrome checked 1440, 768 and 360 px, keyboard review, editing, fractional input rejection, decline, receipt PDF generation, reload, history and ledger inspection. The new wallet uses a suffix from the active account ID. A storage failure now stops submission before a request leaves the browser. A dropped reply after a one-kobo posting, reload and retry produced one debit. Separate contexts, stale tabs, reset, the browser expiry timer and missing cookies were exercised. The server expiry case used a real PostgreSQL fixture. Browser tooling was installed locally from a cached archive after offline package resolution failed.

All 25 PostgreSQL profile tests and the default three passed. The final browser-only changes were repackaged and the Chrome checks repeated. Reconciliation reported zero discrepancies. Java and PostgreSQL were stopped with the volume preserved. M2 met its local exit criteria. The browser still uses native HTML, CSS and JavaScript.

### 2026-12-18 · Documentation and handoff

The README still described persistence as future work and labelled the database section M2B.4. It now separates the two wallets, the default readiness build and the Go package. This history consolidates the earlier evidence and records conflicting or corrected observations. AGENTS.md, CLAUDE.md and the startup prompts now direct future assistants to read this file, keep the README current and record each completed part. The recurring Windows Git global ignore permission warning did not prevent local repository commands. No machine-wide permissions were changed.

### 2026-12-18 · M3.1 · Start the deterministic Go provider simulator

**Purpose and scope.** FR05 and N04, provider portion of T05. The [Go contract](../contracts/provider-v1.md) defines the first isolated behaviour. Timeouts, lookup misses and cancellations leave the financial outcome unresolved. Only the explicit FAILED status represents a definitive failure. No wallet route, schema or balance changed.

**Implementation.** services/pay/go.mod declares the module and a Go 1.23 language minimum. The package uses the standard library only. In internal/provider/provider.go, PaymentRequest carries a synthetic payment ID, amount, currency and allowlisted scenario. Submit binds a reference to the first request. Lookup reads its current status. A mutex serializes access to a capacity-limited map. Existing records remain accessible at capacity. Reusing a reference with changed fields returns a conflict. No background worker sleeps while waiting for an outcome.

**Timing decision.** Delayed fixtures use five seconds from first acceptance. This lets a test observe PENDING at the proposed three-second Java deadline and the final decision two seconds later. Replaying at three seconds must never restart the delay. The injected clock lets tests cross this boundary immediately. Once observed, the terminal decision remains stable even if the clock moves backwards.

**Setup and errors.** Go was missing from PATH. The first metadata request was blocked by the sandbox. Official release metadata was retrieved with approved network access. A portable Go 1.27.5 Windows amd64 archive was placed under ignored build/ and matched its published SHA-256. Windows tar returned a failure while restoring timestamps. All 15,674 extracted file sizes matched the archive and every executable hash matched. The compiler and tests ran successfully. The toolchain, build caches and local PATH selection are outside the source checkpoint. Fresh checkouts need Go separately.

**Evidence.** The first contract test build failed on the missing PaymentRequest and scenario types before implementation. Four test functions in provider_test.go cover all four outcomes, the exact delay boundary, discarded reply, conflicts, capacity, invalid data, missing lookup, cancellation, deadline and 32 simultaneous replays. Initial coverage of 97.7% exposed an untested invalid lookup branch. Added that case plus negative amount and zero UUID checks. The final `go test ./...`, `go vet ./...`, formatting check and `go test -cover -count=50 ./...` passed. Statement coverage was 100% for this package only. Both standalone Java test groups passed via `java scripts/Build.java test`. The Spring and browser suites were not rerun for this independent package. The documentation check resolved 147 local link targets. Guard, staged whitespace checks and Gitleaks staged and history scans passed.

**Remaining limits.** `go test -race ./...` stopped with cgo disabled. A process-only retry with cgo enabled confirmed that gcc was unavailable. Concurrent functional tests passed but cannot replace race detection. Repeat with a supported compiler. No global toolchain or system setting was changed. The maps are volatile. Authentication, durable recovery, deadlines across HTTP, bounded workers and Java integration remain open. M3 is incomplete.

**Next test.** Accept a delayed payment, discard the reply, recreate the provider from durable synthetic state and look up the same reference across the five-second boundary. Require the original outcome and a conflict on a changed request. Never release a Java reservation based on absence of a response.


### 2026-12-18 · Windows and VS Code setup for M3.1

The portable Go 1.27.5 SDK passed ordinary tests, but a new terminal could not find Go on PATH. The default VS Code profile contained the Java extension pack and lacked the Go extension. The first VS Code CLI check encountered a sandbox log-directory restriction. A second inventory with normal log access confirmed the result.

The [installation guide](../guides/INSTALLATION.md) now centralizes prerequisite checks and instructions by milestone. AGENTS.md and CLAUDE.md require guide updates before requesting setup. The workspace recommends golang.go without installing it. [Test-Go.ps1](../scripts/Test-Go.ps1) selects an installed Go executable or the ignored local SDK and runs the module checks without persistent configuration changes. The VS Code task invokes the same script.

Verified both VS Code JSON files, ran the configured task command from PowerShell and ran the script from services/core. Fresh provider tests and vet passed with the fallback and a temporary PATH. Working directory and environment restoration passed after success and after the optional race check failed because GCC was missing. No extension, compiler or global settings were installed or changed. The editor UI and an actual race-enabled run remain unverified. The next product task remains M3.2 restart recovery.

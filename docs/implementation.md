# ZubeKobo implementation history

**Simulation only · Last reviewed 25 December 2026 · Africa/Lagos**

## Resume here

The [Windows PowerShell profile](../guides/INSTALLATION.md#keep-gcc-available-in-new-terminals) now loads GCC automatically. A fresh shell passed `.\scripts\Test-Go.ps1 -Race`.

| Question | Current answer |
|---|---|
| What works? | M0–M2, **delivery phases A–I**, **M4** and **M5** are complete on the local database and in Chrome: accounts, Verify Tiers 1–3, ten-digit account numbers with Receive and QR, transfers within limits, each money action approved with a PIN or passkey (lockout, freeze, Security Centre, staff-reviewed PIN reset), electricity bills through the Go simulator, savings goals, simulated loans, the private Command dashboard with staff MFA and Tier 3 review, a unified statement with print and CSV, saved recipients and an inbox, Shield holding unusual transfers for staff release or rejection with checked AI explanations, and monthly Insights (the Python intelligence service runs beside the core, with live AI capped at $0.50). **M6 release checks** are under way: scans are clean, performance targets N03 and N03a pass locally, the restore drill passed, the ZAP baseline is clean after three fixes, and the release register records every requirement's status. Try demo and the independent JDK lab still work. **M8 mobile (M8.0–M8.9)**: an app, installed as an APK or run in Expo Go, with a practice mode and a connected mode over USB that does everything the website does (sign-in and registration, wallet, activity, Send and Pay bills with the PIN and safe retries, Receive and QR scanning, savings, loans, recipients, Verify, inbox, Security), plus an optional fingerprint app lock and dark mode; on the owner's phone so far: practice mode, connected sign-in, Home, Payments, Savings, Insights, Profile, dark mode and bills. |
| What changed most recently? | **M8.9 installable app** (25 December 2026): an APK built on the laptop with its own icon and splash, checked on the Pixel 7 emulator and installed on the owner's phone. The owner signed in, made a transaction and paid a bill in it on the phone, and also tested it on the emulator; `Start-ZubeKobo.ps1` starts every local service ([record](Mobile.md#m89--installable-app-and-emulator-25-december-2026)). Before that, **M8.8 share statement and the camera selfie** (25 December 2026): the app shares a month's statement as the web's CSV and Verify Tier 2 can use the front camera, with nothing saved or sent ([record](Mobile.md#m88--share-statement-and-the-camera-selfie-25-december-2026)). Before that, **Bills explained and typed meters** (25 December 2026): bill payments were working; the owner's failures were all on Sample Shop C, a practice meter built to fail. Each meter now says what it does and a meter number can be typed, on the web and in the app; the app also shows an emerald ZK launch screen. Retested on the phone: bills work ([record](Mobile.md#m87--bills-explained-typed-meters-and-a-branded-start-25-december-2026)). Before that, **M8.7 dark mode** (25 December 2026): the owner-approved dark palette in the app, by role, following the phone or Profile › Appearance, checked in Chrome in both modes ([record](Mobile.md#m87--dark-mode-built-25-december-2026)). Before that, **M8.5–M8.6 the whole website on the phone** (25 December 2026): app routes for every remaining web feature, served by the web's own handlers through a request attribute set only after the bearer check (OpenAPI 1.16.0, no database change), app registration, and in the app Verify, receipts, held transfers, recipients, savings and loan actions, the inbox and bell, the Security Centre, Receive and QR scanning, pull-to-refresh, haptics, sharing and an optional fingerprint app lock; push, passkeys, device signing and dark mode recorded as not built with reasons ([record](Mobile.md#m85m86--the-whole-website-on-the-phone-and-phone-features-built-25-december-2026)). Before that, **M8.4 money from the phone** (25 December 2026): transfers and electricity bills in the app, approved with the transaction PIN through seven `/api/v1/app` routes that share the web's Java methods (OpenAPI 1.15.0, no database change), with the review and Idempotency-Key kept in secure storage until Java answers, so a lost reply can be retried without paying twice; tested on throwaway databases and running on the local core, not yet tried on the phone ([record](Mobile.md#m84--money-with-the-pin-built-25-december-2026)). Before that, real activity, savings and insights in the app (read-only, OpenAPI 1.14.0). Before that, **M8.3 app sign-in** (25 December 2026): Java `/api/v1/app` routes with 15-minute bearer tokens, single-use 30-day refresh tokens and revocable phones (identity V7, OpenAPI 1.13.0), and a connected mode in the app over USB; tested on throwaway databases, then applied to the local database with a backup ([record](Mobile.md#m83--app-sign-in-in-java-and-connected-mode-built-25-december-2026-on-your-database-the-same-day)). Before that, **M8.2 practice sign-in** (25 December 2026): Create account and Sign in screens in the Expo app behind an `AuthClient` interface whose only client sends nothing ([record](Mobile.md#m82--practice-sign-in-built-25-december-2026)). Before that, **M8.0–M8.1 mobile preview** (24 December 2026): an Expo SDK 58 app in mobile/ that runs in Expo Go with fixture data only (no sign-in, network or money), checked by type check, unit tests, lint, Expo Doctor, Android bundling and a layout review; the phone run is pending ([details](Mobile.md#m80m81--expo-go-preview-24-december-2026)). Before that: **M4 Shield and insights** (payments V6 holds, security V2 review cases, the Python intelligence service with a synthetic-data model, Java review policy, Command release or reject, checked AI explanations and monthly insights through OpenRouter with a hard spending ledger) was rehearsed, then applied to the local database with live AI on and pushed on 24 December 2026; see the [M4 entry](#2026-12-24--m4--shield-holds-ai-explanations-and-insights-local-upgrade-pending-approval). Before that, **Phase I transaction approval** (security V1, staff V4, the `zk_customer_approved` role, webauthn4j passkeys, Security Centre, Command PIN-reset review, `/classic` read-only for money) was verified on throwaway databases, then applied to the local database with a backup and pushed on 24 December 2026. See the [Phase I entry](#2026-12-24--phase-i--transaction-approval-local-upgrade-pending-approval). Before that, `/` began serving the new pages; the previous pages are at `/classic` and `/preview` links redirect. Before that, M5 slice 6 added the statement, inbox and saved-recipient management. Slices 4–5 added bills, savings and loans. Before that, Phase H account numbers (finance V5, payments V5, OpenAPI 1.10.0, new-page Send by number, Receive and QR) were verified on throwaway databases, then applied to the local database with a backup on 24 December 2026. Before that, M5 slice 3 added Verify to the new pages (camera allowed on /preview, as on the current pages). Slice 2 added send money (review, confirm, receipt, safe retry, print and reopen) to the new pages, with no Java or database change. Before that, M5 slice 1: the approved ZubeKobo brand in Next.js (homepage, sign-up, sign-in, dashboard) at /preview, served by Java from the same origin. No database change. Verified with 127 PostgreSQL-profile tests, 14 default tests and Chrome on the local database. |
| What comes next? | The rest of the owner's phone checks: a lost connection during a payment, typed meters, Loans, Verify, Inbox, Security, the app lock, revocation and a wrong password, large text and TalkBack (the acceptance logs in [Mobile.md](Mobile.md)). Later, only with approval: push and phone passkeys once there is a hosted domain. Alongside: M6, continued: a screen-reader pass, the lab and connected-scenario re-runs and a hosting write-up ([register](M6-Release-Checks.md)). Passkeys on a physical device at http://localhost:8080. A five-person usability study (only the owner can arrange it), and later retire `/classic`. After M6: optional depth (M7). |
| What must remain true? | Java alone changes balances. A missed reply, deadline, missing lookup or pending status never authorizes a release, second payment or redirect. Keep every operation synthetic and local. |
| What remains unverified? | The mobile checks still marked Untested in [Mobile.md](Mobile.md) (among them a lost connection during a payment, the app lock, large text and TalkBack), and the camera, QR scanning and app lock in the installed app. Starting after a full laptop restart (a start from fully stopped services passed). Customer passkeys on a physical device (only Chrome's virtual authenticator so far), passkeys (WebAuthn) for staff, hosted TLS and a separate staff origin, shared rate limits across instances, screen-reader testing, performance on hosting (local figures only), and the risk model on real-world data (trained on synthetic data). See [open work](#open-work). |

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
| Database | [Compose](../infra/compose.yaml), [roles](../infra/roles.sql), [Flyway migrations](../services/core/src/main/resources/db/migration) | PostgreSQL stores sessions, accounts, claims, decisions, active holds, immutable entries, audit records and outbox events. Flyway applies ordered schema changes. |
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

### Existing demo decisions to preserve

The following session rules apply to the demo. Registered data will follow [durable ownership](P1-Ownership.md). Do not use the demo capability or its cleanup function for a customer login.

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
| services/core | `.\mvnw.cmd verify` | Default readiness, route denial, signing and stubbed provider replies without a database. |
| services/core | `.\mvnw.cmd -Ppostgres verify` | Docker-backed disposable databases for migration, session, transfer and history tests. The total includes the default tests. |
| Root with local core running | `node scripts/core-browser-check.cjs` using [browser prerequisites](../guides/POSTGRES.md) | Local Chrome with synthetic sessions. Screenshots and PDF evidence stay under ignored build/. |
| services/pay | `go test ./...`, `go vet ./...`, `go test -race ./...` where supported | Provider contract, static analysis and optional race detection. See [Go setup](../guides/INSTALLATION.md). |

Use [PostgreSQL startup and recovery](../guides/POSTGRES.md) for role provisioning, migrations, read-only reconciliation and shutdown. Preserve the named volume, original credentials and applied migration checksums. Rehearse recovery on a disposable copy. A ready HTTP server alone does not prove database health. A nonzero discrepancy count warrants investigation before further posting.

## Open work

- **Payments.** Phase D settles or releases registered bill holds exactly once across provider crashes. Still open: backoff while the provider is down, more than one worker, airtime, data and TV, non-zero fees, a staff tool for provider CONFLICT, and serializing logout with confirmations. Demo M3.9 is deliberately not built.
- **Customer security.** Customer passkeys are verified only with Chrome's virtual authenticator, not a physical device, and work only at http://localhost:8080 until there is a hosted origin. The previous version's setup script must never run on a newer database. The PIN pepper and the intelligence key must be backed up separately (they are not in database backups).
- **Shield and AI.** The risk model is trained on synthetic data only. Holds cover transfers, not bills, savings or loans, and a held transfer does not expire on its own. Explanations are checked for facts, not tone. Live AI depends on OpenRouter and is capped at $0.50 in total.
- **Staff security.** Authenticator codes stand in for WebAuthn passkeys, the stored authenticator key is not separately encrypted, and there is one staff member. Staff management, two-person approval and a separate hosted staff origin are open. See [document 04](04-Security.md#owner-provisioning-and-mfa).
- **Customer features.** No interest, savings schedules, penalties or collections. Notifications start from the phase G upgrade, with no push or email. Statements are simulated, not official documents. Insights cover one month at a time; deeper spending analytics are later work.
- **Operational risk** includes shared rate limits, cleanup during prolonged downtime, hosted TLS and cookie settings, and monitoring. Dependency scans, rollback rehearsals, a backup restore drill and local load and resource measurements are done (M6 register). The current installation is loopback only. T12 has partial evidence.
- **Product validation** still needs screen-reader testing, native print preview, projector checks, a five-person usability study and broader accessibility tests. Local Chrome evidence covers selected screens and widths.
- **Later design** includes the rest of the M6 release checks, optional depth (M7) and the mobile app (M8). No public deployment or hosting claim follows from the design documents. Keep all [recovery precautions](../guides/POSTGRES.md#recovery).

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

### 2026-12-18 · Windows Go installation verified

After the builder installed Go and the extension, Get-Command go resolved the Windows installation and go version reported go1.27.5 windows/amd64. With normal log access, code --list-extensions --show-versions confirmed golang.go 0.60.0 in the default profile. This supersedes the earlier setup inventory.

The root Test-Go.ps1 script passed go test -count=1 ./... and go vet ./... in services/pay. Editor activation and gopls remain unverified. Skipped the optional race check because cgo was disabled and GCC was absent from PATH. No change to T05 or T09 coverage. Next up is M3.2 restart recovery.

### 2026-12-18 · M3.1 race detector setup

Go reported windows/amd64, CGO_ENABLED=0 and CC=gcc. PowerShell found neither gcc nor pacman on PATH. The standard MSYS2 UCRT64 compiler path was absent. Expanded the installation guide with the MSYS2 update and VS Code steps. No installation, settings change or race run took place.

### 2026-12-18 · M3.1 race detector verified

After the builder installed GCC, adding the MSYS2 UCRT64 bin directory to the process PATH exposed GCC 16.2.0. `gcc --print-file-name libsynchronization.a` returned a full path. From the root, `.\scripts\Test-Go.ps1 -Race` passed fresh provider tests, vet and race-enabled tests. No data race was reported on the exercised paths. No permanent settings changed. End-to-end T05 and provider T09 remain open. Next is M3.2 restart recovery.

### 2026-12-18 · M3.1 optional Windows user PATH

Confirmed the UCRT64 compiler exists and its directory is absent from the current process, user and machine PATH. Documented per-user setup, verification and rollback. No settings changed. Permanent setup remains unverified.

### 2026-12-18 · M3.1 Windows PowerShell profile verified

The Windows editor rejected the longer PATH. Created the previously absent current-user all-hosts Windows PowerShell profile with a guarded UCRT64 PATH addition. The saved Windows PATH was unchanged. A new shell resolved GCC 16.2.0 automatically. Reloading the profile kept one entry. Provider tests, vet and race detection passed with Go 1.27.5. VS Code UI and PowerShell 7 were not tested. T05 and T09 coverage is unchanged. Next is M3.2 restart recovery.

### 2026-12-18 · M3.2 · Recover a provider decision after restart

**Scope.** FR05 / N04, provider prerequisite for T05. Added optional single-writer synthetic file storage in [provider](../services/pay/internal/provider) without changing the public Submit and Lookup contract. No migration, network access or ledger writes.

**Evidence.** Before implementation, `go test -run TestLostReplyRestart ./...` failed all four scenarios with unknown reference. After implementation, `.\scripts\Test-Go.ps1 -Race` passed tests, vet and race detection. A child process exited without Close after accepting a delayed success. The parent recovered PENDING at three seconds and SUCCESS at five. Reopen tests covered both outcomes, clock rollback, conflicts and capacity. Missing, damaged and unwritable state tests passed.

**Limits and next test.** The caller must prevent simultaneous owners. Storage failure leaves payment status uncertain. Full T05 and provider T09 remain unverified. Next reject unauthenticated requests before they reach Submit or Lookup.

### 2026-12-18 · M3.3 · Verify signed requests before provider dispatch

**Scope.** FR05 / N04 and service authentication checks from T12. Added [paymenthttp](../services/pay/internal/paymenthttp) and shared the provider validators with its strict decoder. The [wire contract](../contracts/provider-v1.md#signed-request-contract) binds method, path, timestamp, deadline, nonce, trace and body digest to a Java-Go key. Tests generate temporary keys.

**Evidence.** `go test -run TestRejectedBeforeProvider ./internal/paymenthttp` initially failed against the placeholder 404 handler. The completed handler passed `.\scripts\Test-Go.ps1 -Race` including vet and both packages under race detection. Sixteen simultaneous copies reached the provider once. Freshly signed retries preserved the decision. Changed amounts returned 409. Invalid calls never reached the spy. Formatting, staged and history scans and a separate redacted Gitleaks directory scan of services/pay passed.

**Limits and next test.** TLS metadata was simulated. The replay cache is local to one handler. Java signing, real TLS, durable replay protection and full T05, T09 and T12 remain open. No migration or deployment. Next hold provider calls behind a barrier and test bounded dispatch and cancellation.

### 2026-12-18 · M3.4 · Bound provider work under load

**Scope.** FR05 / N04, provider prerequisite for T05 and G3. [Dispatch](../services/pay/internal/paymenthttp/dispatch.go) reserves up to four shared GET and PUT slots per handler. Additional calls receive 503 without queuing. A cancelled caller can leave while the worker finishes. The worker releases its slot on exit.

**Evidence.** Before the change, `go test -run TestDispatchLimit ./internal/paymenthttp` returned 200 on the fifth call. The fixed test passed 20 runs. The 100-lookup batch peaked at four. Cancelling after 50 completed lookups stopped the four active calls and returned all capacity. Worker failure tests verified generic 503 responses and recovery. Root `.\scripts\Test-Go.ps1 -Race` passed tests, vet and race detection for both packages.

**Limits and next test.** The cap covers provider execution only. A stalled provider retains a slot. No Java, database or network changes. Full T05, provider T09 and live T12 remain open. Next prove Java and Go agree on signed request bytes without exposing a listener.

### 2026-12-18 · M3.5 · Verify Java signatures in Go

**Scope.** FR05 / N04 and the request portion of T12. Added a typed [Java signer](../services/core/src/main/java/ng/zubekobo/core/ProviderSigner.java), Java validation tests and a [Go interoperability test](../services/pay/internal/paymenthttp/java_test.go). The optional `-Java` switch compiles a test fixture with JDK 21. Only ephemeral test keys cross the private pipe.

**Evidence.** The initial Java tests failed compilation before the signer existed. A separate Maven test process later failed to load ReadinessTests. Both `.\mvnw.cmd verify "-DforkCount=0"` and the subsequent standard `.\mvnw.cmd verify` passed all five default tests. The Go handler rejected a changed scenario and replay with 401. Original and freshly signed identical submissions returned PENDING. A changed amount returned 409 and the five-second lookup returned SUCCESS.

Root `.\scripts\Test-Go.ps1 -Java -Race` passed both packages, vet and race detection. The repository secret scanner and separate redacted directory scans of services/core/src, services/pay and scripts passed.

**Limits and next test.** TLS metadata was simulated. No payment listener, wallet integration, migration or deployment. The PostgreSQL profile and end-to-end T05, provider T09 and live T12 remain open. Next test Java interpretation of uncertain responses using a stub.

### 2026-12-18 · M3.6 · Preserve uncertainty after a lost provider reply

**Scope.** FR05 / N04 and the Java reply prerequisite for T05. [ProviderClient](../services/core/src/main/java/ng/zubekobo/core/ProviderClient.java) signs each attempt and classifies a stubbed reply against the original trace and deadline. An uncertain result keeps the reference. Matching 409 responses flag a conflict for investigation. The client never resubmits on its own.

**Evidence.** The targeted Maven test initially failed compilation because ProviderClient was absent. From services/core, `.\mvnw.cmd verify` passed 11 tests with no failures, errors or skips. The six [reply tests](../services/core/src/test/java/ng/zubekobo/core/ProviderClientTests.java) cover status, trace, malformed JSON, cancellation, lost submission, explicit lookup and expiry. The unanswered call test took 3.06 seconds. A completed failure at the deadline remained UNKNOWN.

**Limits and next test.** The transport is a stub. No database, ledger, UI, listener or migration changes. Live TLS, actual hold retention, repeated settlement and provider T09 remain open. Next test reservation effects on available funds in disposable PostgreSQL.

### 2026-12-18 · M3.7 · Reserve available funds without posting

**Scope.** FR05 / N01, T05 prerequisite and T09. Java locks both session accounts in UUID order and reads posted less held in a fresh statement. A successful reservation commits one key claim, provider payment, active hold, audit record and outbox event. Customer routes still reject provider commands. The clearing account stays private.

**Evidence.** The upgrade test expected one migration after V3 and initially found zero. V4 passed the upgrade fixture and new database tests. A ₦70,000 hold left ₦100,000 posted and ₦30,000 available. Replaying the same key preserved one hold. A missing hold forced the complete transaction to roll back. Expiry removed the retried reservation. T09 ran 100 two-connection races for each of two cases, an internal transfer versus another transfer and an internal transfer versus a reservation. All rounds left ₦30,000 available and reconciliation found no issues.

**Verification.** From services/core, `.\mvnw.cmd -Ppostgres verify` passed 37 tests with no failures, errors or skips. The HTTP test rejected ₦30,000.01, allowed exactly ₦30,000 and returned 404 for clearing, provider payment and ledger details. OpenAPI YAML parsing, local documentation paths, Git diff checks and secret scans passed.

**Recovery and limits.** Only disposable PostgreSQL was migrated. Before upgrading a persistent volume, stop old writers and follow [V4 recovery](../guides/POSTGRES.md#recovery). No live dispatch, settlement or release. Next prove a lost reply cannot free the reservation.

### 2026-12-18 · M3.8 · Recover a lost provider reply

**Scope.** FR05 / N01 / N04 and the recovery portion of T05. [ProviderRecovery](../services/core/src/postgres/java/ng/zubekobo/core/ProviderRecovery.java) commits a five-second claim before calling a stub outside database locks. [V5](../services/core/src/main/resources/db/migration/V5__provider_recovery.sql) preserves the original RESERVED payment and derives its current UNKNOWN state from durable attempt history. A fresh worker uses GET on the original reference. Only the current lease may append an observation.

**Evidence.** The migration test initially found zero upgrades after V4. The first restart test could not reconnect using the cached JDBC address. Reading the current Docker loopback binding fixed the fixture. From services/core, `.\mvnw.cmd -Ppostgres verify` passed 39 tests with no failures, errors or skips. The [restart test](../services/core/src/postgres-test/java/ng/zubekobo/core/ProviderRecoveryTests.java) observed one PUT and three GETs through 404, PENDING and SUCCESS. Repeated confirmation added no call. Posted funds remained ₦100,000 and available funds ₦30,000 with no journal. A superseded worker could not replace SUCCESS with a late FAILED. Secret scans passed.

**Limits and recovery.** The provider is stubbed. No settlement, release, scheduler or listener was added. Only disposable databases were upgraded. Follow [V5 recovery](../guides/POSTGRES.md#recovery) before persistent startup. Next test exactly-once posting after confirmed success.

### 2026-12-18 · Personal banking and Command architecture review

**Scope and correction.** The supplied [personal banking](Personal-Banking.md) and [Command](Command.md) proposals referenced M3.7 and longer filenames. The working tree already contained M3.8 and V5, including uncommitted work. Rechecked recovery before planning. M3.8 covers uncertainty, not settlement. The earlier P1 backlog label now means the identity and ownership foundation. Command means private staff oversight. Demo engineering controls stay separate.

**Decision.** [P1 ownership](P1-Ownership.md) maps all twelve current session-scoped tables, supporting views and locks, login and cleanup boundaries, provider recovery, APIs and cursor checks. Keep the temporary world intact. Use separate durable customer and staff principals, a shared registered ledger, owner-specific projections and independent cleanup permissions. Controlled owner enrollment, MFA and permission tests precede read-only Command. The proposed security budgets, schema names, cookie lifetimes and opening credit are design choices for validation.

**Files.** Updated AGENTS, README, PHASES, documents 01–11, this handoff, product, stack, presentation, installation, PostgreSQL and threat guides, and NEXT and PRODUCT prompts. Added the decision record. Preserved both briefs and previous dated evidence. No source, test, migration, deployment or OpenAPI changes in this review.

**Verification.** From services/core, `.\mvnw.cmd -Ppostgres verify` passed all 39 tests with no failures, errors or skips, including the disposable restart. Root `.\scripts\Test-Go.ps1 -Java -Race` passed both packages, signing interoperability, vet and race detection. Guard, staged and historical scans, redacted Gitleaks scans of the working documentation and Git whitespace checks passed. A local Node check verified linked paths, anchors, FR09–FR20 and T13–T23 catalogue entries. The staged diff was empty. Git reported line-ending and global ignore access warnings.

**Limits and next step.** FR09–FR20, N06–N07 and T13–T23 are planned. No new authentication, registration, provisioned owner, private dashboard, browser exercise or identity tests ran. No persistent database change. Write T13 first on a disposable upgrade and empty schema. On the separate engineering track, M3.9 must prove one posting for repeated confirmation. Full T05, release and restart race checks remain open.

### 2026-12-18 · P1.1 customer and login lifetimes

**Scope.** FR09 and N06, first T13 cases. A customer survives deletion of the final expired login. A live second login survives both demo and login cleanup. The cleanup role can only invoke the bounded identity purge within this schema. No login UI or scheduled job.

**Files and decision.** Added infra/identity-roles.sql, db/identity/V1__customer_logins.sql and IdentityBoundaryTests. Shared the ProviderRecoveryTests fixture within the Java test package. Updated README, PHASES, documents 05 and 09, P1-Ownership, the PostgreSQL and installation guides, NEXT and this handoff. The default migrator lacks schema creation rights. Separate NOLOGIN roles and a separate Flyway history keep the demo on public V5.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=IdentityBoundaryTests" test` first failed twice on missing migration count. After implementation `.\mvnw.cmd -Ppostgres verify` passed 41 tests with zero failures, errors or skips. Tested a fresh database and populated V5, preserving a 7,000,000 kobo hold, 10,000,000 posted, 3,000,000 available, one attempt, one observation and zero ledger issues. Verified permission denials and 101 expired rows removed in batches of 100 and one. Root `.\scripts\Test-Go.ps1 -Java -Race`, Guard, staged and history scans, working file secret checks, link and whitespace checks passed. No staged changes.

**Recovery and limits.** Follow the [additive recovery plan](P1-Ownership.md#additive-rollout-and-recovery). Keep identity disabled and verify both histories after a failure. Apply forward corrections after commit. No persistent changes, backup restore rehearsal, browser exercise or staff provisioning. Next prove independent staff and audit isolation. Registered wallets, authentication and durable restart checks remain pending.

### 2026-12-18 · P1.1 staff identity and audit isolation

**Scope.** FR17 and N07, extending T13 with a database prerequisite for T17. Customer creation left staff empty. A synthetic pending staff principal and denied overview event survived the Java demo reset and expired login purge. The audit writer could append only the defined denial through the function. Direct table access and audit alteration were denied. No enabled staff, public endpoint or live access decision.

**Files.** Added infra/staff-roles.sql, db/staff/V1__staff_access.sql and StaffBoundaryTests.java. Expanded PHASES.md with the current build and next test, all customer and Command stages and engineering milestones. Updated README, documents 04, 05 and 09, the PostgreSQL guide, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=StaffBoundaryTests" test` failed on zero staff migrations before implementation. Then `.\mvnw.cmd -Ppostgres verify` passed 42 tests with zero failures, errors or skips. Guard, staged and history scans, redacted working file scans, documentation link and whitespace checks passed. The staged diff was empty. Git warned about global ignore access. Go and browser checks were skipped because neither path changed.

**Recovery and next step.** Default startup stays on public V5. Separate disposable staff setup and Flyway history only. Follow [recovery guidance](../guides/POSTGRES.md), keep staff access disabled, verify all histories after failure and correct committed changes forward. No persistent upgrade or restore test. Next prove denial before MFA and on expiry or revocation. T17 remains open.

### 2026-12-18 · P1.1 staff session checks

**Scope.** FR17, N07 and part of T17. A separate read-only role resolves an actor only for an active principal with matching grant version, recorded MFA at issuance and a valid session. Tested a pending actor, activation, missing MFA, unknown digest, ten-minute idle and four-hour absolute expiry, session and principal revocation, grant change and version rollback refusal. Separate connections verified the next lookup after commit. Default 403 responses covered the Command page, overview and activity with and without a demo session. Future configured routes have separate authentication contracts.

**Files.** Added infra/staff-session-role.sql, staff V2 and StaffSessionTests. Extended StaffBoundaryTests and SessionTests. Updated README, PHASES, documents 04, 05 and 09, POSTGRES, NEXT and this handoff.

**Verification.** From services/core, `.\mvnw.cmd -Ppostgres "-Dtest=StaffSessionTests" test` failed on zero new migrations before implementation. `.\mvnw.cmd -Ppostgres verify` passed all 43 compiled tests. The additional HTTP regression was added after compilation, so `.\mvnw.cmd -Ppostgres "-Dtest=SessionTests" test` ran all seven session cases including the new one. Both successful runs had no skips. Guard, staged and history scans and redacted working scans passed. No staged changes. Git warned about global ignore access. Go and browser suites were skipped because their code was unchanged.

**Recovery and limits.** Tested fresh and populated V1 staff schemas in disposable PostgreSQL. Keep staff disabled, verify histories and correct forward per the [database guide](../guides/POSTGRES.md). No persistent upgrade or restore. No real MFA, session issuance, permissions or Command data access. Next test concurrent fictional username normalization for P1.2.

### 2026-12-18 · P1.2 fictional profiles

**Scope.** FR09 and N06, parts of T13–T14. Identity V2 adds a separate profile linked to a durable customer. Username policy for this slice trims ASCII whitespace, folds ASCII case and accepts 3–32 letters, digits or underscores. Display names retain case and allow 1–60 characters. No public signup.

**Files.** Added V2__customer_profiles.sql and CustomerProfileTests. Extended IdentityBoundaryTests and StaffBoundaryTests. Updated README, PHASES, documents 05, 06 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerProfileTests" test` failed on the absent migration. Then `.\mvnw.cmd -Ppostgres verify` passed 45 tests with zero skips. Two connections produced one customer and one duplicate rejection. Invalid input and rollback left no extra row. V1 identity and login survived, cleanup retained profiles and demo and cleanup roles were denied.

**Recovery and next step.** Disposable upgrades only. Verify V1 history and existing rows after a failure, correct forward after commit and keep signup disabled. Next test registered wallet ownership. Credentials, grants, full registration and restart checks remain open.

### 2026-12-18 · P1.2 registered wallet ownership

**Scope.** FR10 and N06, parts of T13–T14. Two profiles share a registered ledger with distinct NGN wallets, references and backing accounts. Tested cleanup, ownership mismatch, duplicate owners and wallets, invalid references, currency and role denials. The schema enforces at most one primary wallet per owner. Registration must still ensure every new profile receives one.

**Files.** Added infra/finance-roles.sql, finance/V1__wallet_ownership.sql and WalletOwnershipTests. Updated README, PHASES, documents 05 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=WalletOwnershipTests" test` failed on the missing migration. Then `.\mvnw.cmd -Ppostgres verify` passed all 46 tests with no skips. Guard, staged and historical scans, redacted working scans, documentation links and whitespace checks passed. No staged changes. Git warned about global ignore access. Go and browser suites skipped because no changes touched them.

**Recovery and limits.** No persistent change, public registration, customer access checks, funding or restore rehearsal. Keep signup disabled, verify both histories and reconcile profiles, owners and accounts. Retain the ledger and correct forward per the [PostgreSQL guide](../guides/POSTGRES.md#disposable-registered-wallets). Next test one balanced opening credit and rollback.

### 2026-12-18 · P1.2 simulated opening grant

**Scope.** FR10 / N01, grant portion of T14. Java posts exactly 10,000,000 kobo from OPENING to the registered NGN wallet. Ordered account locks and a unique owner and currency key protect retries. The journal check at commit requires the exact debit and matching owner credit. No signup endpoint or runtime membership.

**Files.** Added infra/opening-role.sql, finance/V2__opening_grants.sql, OpeningGrant.java and OpeningGrantTests.java. Extended WalletOwnershipTests.java. Updated README, PHASES, documents 05 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=OpeningGrantTests" test` failed before V2 with one finance migration instead of two. `.\mvnw.cmd -Ppostgres verify` then passed 47 tests with no skips, errors or failures. Concurrent retries returned the same journal. Credit fault and outer rollback left no partial grant. Empty and misdirected journals failed. Writer modifications were denied. A populated V1 upgrade preserved two wallets without funding either. Guard, staged and history scans and redacted working checks passed. The staged diff was empty. Git warned about global ignore access. Go and browser checks were skipped because their paths were unchanged.

**Recovery and next step.** Only disposable PostgreSQL was used. Keep signup closed and follow [finance recovery](../guides/POSTGRES.md#disposable-registered-wallets). Verify counts, preserve grants and correct forward. No restore rehearsal or full signup test. Next verify credential hashing and restricted storage before joining the registration writes.

### 2026-12-18 · P1.2 customer credential storage

**Scope.** FR09, T14–T15 prerequisites. Spring Security Argon2id with 16-byte random salts and fixed 19 MiB, two iterations and one lane. Hashing and comparison run outside Spring transactions. Insert requires an active transaction. Identity V3 adds one encoded credential per profile without backfill. Separate NOLOGIN roles for insertion and single-ID lookup. No public route, new application permission or real password.

**Files.** Added CustomerPassword, CustomerCredentials, their two test classes, identity V3 and infra/credential-roles.sql. Updated the PostgreSQL Maven profile with Bouncy Castle 1.87, migration counts in CustomerProfileTests, IdentityBoundaryTests, OpeningGrantTests, StaffBoundaryTests and WalletOwnershipTests, README, PHASES, documents 04, 05 and 09, INSTALLATION, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerPasswordTests" test` first failed compilation before CustomerPassword existed. `.\mvnw.cmd -Ppostgres verify` passed 49 tests with no failures, errors or skips. Synthetic checks covered independent hashes, exact matching, rollback, restricted reads and populated V2 upgrade. Guard, staged and historical scans, redacted working scans, local Markdown links and Git whitespace checks passed. Staging was empty. Git warned about global ignore access and line endings. Go and browser suites were skipped because their paths were unchanged.

**Recovery and limits.** Disposable databases only. Follow the [recovery guide](../guides/POSTGRES.md#disposable-customer-credentials). Verify history and role grants separately and correct forward without resetting credentials. Next test atomic registration. Before public use add offline password screening, comparable failure work, throttling and bounded load measurements. No persistent migration, restore rehearsal or deployment.

### 2026-12-18 · P1.2 internal registration transaction

**Scope.** FR09–FR10, N01 and part of T14. Java hashes before the transaction and creates a fictional customer, credential, NGN wallet, balanced opening grant, audit and queued event together. Request keys bind normalized non-secret fields only. A duplicate username on another key retains a request binding without granting access. No login session, staff account or public route.

**Files.** Added Registration.java, RegistrationTests.java, registration/V1__registration.sql and infra/registration-roles.sql. Updated README, PHASES, documents 04–06 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=RegistrationTests" test` initially failed compilation before the service existed, then passed. Added the shared-key race and ran `.\mvnw.cmd -Ppostgres verify`. All 50 tests passed with no skips. Forced credit and event failures rolled back all registration writes. Both race variants created one funded customer apiece. Replays preserved the credential and original grant. Guard, staged and historical scans, redacted working scans, local links and whitespace checks passed. Staging was empty. Git warned about global ignore access. Go and browser suites were skipped because neither path changed.

**Recovery and next step.** Only disposable PostgreSQL was used. Keep signup closed, reconcile committed evidence and correct forward using the [registration recovery guide](../guides/POSTGRES.md#disposable-registration). No persistent upgrade, restore rehearsal or event delivery. Next verify two registrations across restart and replay. Public access still requires abuse controls, credential screening and authentication checks.

### 2026-12-18 · P1.2 registration persistence and replay

**Scope.** FR09–FR10 and N06, durability portions of T13–T14. One JVM registered two customers and exited. The test restarted its own PostgreSQL container, verified a later database start time, reset a demo, purged its expired predecessor and removed two expired customer logins. A fresh JVM replayed the requests with swapped password inputs. Each customer retained the original credential, wallet reference, account, ₦100,000 opening balance, journal, audit timestamp and event. No staff principal or login session resulted.

**Files.** Added RegistrationRestartTests.java. Shared test setup, restart and loopback reconnection in TestDatabase.java, ProviderRecoveryTests.java and RegistrationTests.java. Updated README, PHASES, documents 09 and 10, POSTGRES, NEXT and this handoff. No application, migration or API changes.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=RegistrationRestartTests" test` passed on its first run. Added the reset and purge checks and ran `.\mvnw.cmd -Ppostgres verify`. All 51 tests passed with no failures, errors or skips. Guard, staged and historical scans, redacted working scans, local links and Git whitespace checks passed. Staging was empty. Git warned about global ignore access. Go and browser checks were skipped because neither path changed.

**Limits and next step.** Password verification used the restricted credential reader. Full Spring Boot login, cookies, return visits and backup restoration remain untested. No persistent database operations. Next test P1.3 concurrent login budgets and cooldowns.

### 2026-12-18 · P1.3 shared customer login limits

**Scope.** FR09, N02 and part of T15. Ten client attempts and five failed or in-progress checks per normalized username in rolling ten-minute windows. The Java guard derives separate keyed tags from a trusted peer and account, reserves before invoking a synthetic verifier and releases the account slot on success. No public route or persistent key.

**Files.** Added LoginThrottle.java, LoginThrottleTests.java, throttle/V1__customer_login.sql and infra/throttle-roles.sql. Updated README, PHASES, documents 04–06 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=LoginThrottleTests" test` failed compilation before the guard existed and passed after implementation. Extended coverage for interruption, in-flight release, bounded purge and denied database access. `.\mvnw.cmd -Ppostgres verify` passed 52 tests with no failures, errors or skips. Separate connections competed for the final slots. Expired fixtures permitted new checks. Guard, staged and historical scans, redacted working scans, local Markdown links and whitespace checks passed. Staging was empty. Git warned about global ignore access. No changes to Go or UI, so those suites were skipped.

**Recovery and next step.** Disposable PostgreSQL only. Keep login closed, check grants and throttle history and correct forward per the [database guide](../guides/POSTGRES.md#disposable-login-throttling). No persistent rollout or restore rehearsal. Next join username-based password verification and test equivalent failure work. HTTP 429, trusted proxy resolution, key management, scheduled cleanup, registration limits and session issuance remain open.

### 2026-12-18 · P1.3 username and password verification

**Scope.** FR09, N02 and part of T15. The internal customer verifier receives the canonical username through the limiter. With valid inputs, wrong passwords, unknown usernames, disabled profiles and missing credentials produce the same failure with one Argon2id comparison. A blocked attempt performs none. Only successful verification returns a server-side customer UUID. No session is created.

**Files.** Added CustomerLogin.java, CustomerLoginTests.java, identity/V4__customer_login_lookup.sql and infra/login-verifier-role.sql. Updated migration expectations in CustomerCredentialTests, CustomerProfileTests, IdentityBoundaryTests, OpeningGrantTests, RegistrationTests, StaffBoundaryTests and WalletOwnershipTests. Updated README, PHASES, documents 04, 05 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerLoginTests" test` initially failed compilation before the verifier existed. `.\mvnw.cmd -Ppostgres verify` then passed all 53 tests with no failures, errors or skips. Verified role denials, password comparisons, cooldown and the existing restart regressions. Guard, staged and historical scans, working file scans, local links and whitespace checks passed. Staging was empty. Git warned about global ignore access. Go and browser checks were skipped since those paths were unchanged.

**Recovery and next step.** Disposable PostgreSQL only. Keep login closed, verify version history and grants separately, preserve enablement flags and correct forward per the [database guide](../guides/POSTGRES.md#disposable-username-verification). No timing benchmark, restore rehearsal, public login or persistent upgrade. Next test session issuance and changes to credentials or status between verification and issuance.

### 2026-12-19 · P1.3 internal customer session issuance

**Scope.** FR09, N02, N06 and parts of T14–T15. Identity V5 captures a version during verification and checks it under a customer lock at issuance. A credential or enablement change invalidates earlier versions. A successful login receives 32 fresh random bytes encoded for transport. The database stores only the digest, with 30-minute idle and 12-hour absolute deadlines. Resolution checks both without renewal.

**Files.** Added CustomerSessions.java, CustomerSessionTests.java, identity/V5__customer_sessions.sql and infra/session-issuer-role.sql. Updated CustomerLogin, CustomerLoginTests and RegistrationRestartTests. Adjusted migration counts in CustomerCredentialTests, CustomerProfileTests, IdentityBoundaryTests, OpeningGrantTests, RegistrationTests, StaffBoundaryTests and WalletOwnershipTests. Updated README, PHASES, documents 04, 05 and 09, POSTGRES, NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerSessionTests" test` initially failed compilation before implementation. `.\mvnw.cmd -Ppostgres verify` passed 54 tests with zero failures, errors or skips. Independent connections exercised stale checks. Two customer sessions had distinct tokens. Expiry, throttling and credential and status changes denied access. Both original customers signed in internally after PostgreSQL restart and replay. Guard, staged and historical scans, working scans, local links and Git whitespace checks passed. Staging was empty. Git warned about global ignore access. Go and browser suites were skipped because their paths were unchanged.

**Recovery and next step.** Disposable PostgreSQL only. Follow the [database guide](../guides/POSTGRES.md#disposable-username-verification), preserve versions, require fresh login for unversioned rows and correct forward after commit. No persistent upgrade, restore rehearsal or public routes. Next prove single-session logout with two devices, followed by bounded activity renewal. Cookies, CSRF and browser return visits remain pending.

### 2026-12-19 · P1.3 customer logout and bounded renewal

**Scope.** FR09, N02, N06 and part of T15. Logout marks only the presented login revoked. Read-only checks leave expiry unchanged. Activity checks the customer version and login under lock, then uses database time to enforce the 30-minute idle window and 12-hour maximum.

**Files.** Added identity/V6__session_activity.sql, infra/session-activity-grants.sql and CustomerLogoutTests. Updated CustomerSessions, CustomerLoginTests and CustomerSessionTests. Advanced the expected identity migration counts in CustomerCredentialTests, CustomerProfileTests, IdentityBoundaryTests, OpeningGrantTests, RegistrationTests, StaffBoundaryTests and WalletOwnershipTests. Updated README, PHASES, documents 04–06 and 09, POSTGRES, NEXT and this history.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerLogoutTests" test` failed compilation before the methods existed. `.\mvnw.cmd -Ppostgres verify` then passed all 55 tests with zero failures, errors or skips. Local link and Git whitespace checks passed. Staging was empty. Git warned about global ignore access. Two connections raced renewal and logout. Both sessions were denied after their respective logouts. Credentials, wallet, audit, grant and opening entries survived. Renewal rejected expired and superseded sessions. Guard and staged, historical and working secret scans passed. No Go or browser paths changed, so those suites were skipped.

**Recovery and next step.** Keep login closed on identity V6 or grant failure. Follow the [recovery steps](../guides/POSTGRES.md#disposable-username-verification) and preserve revocations after commit. No persistent database changes or restore rehearsal. Next test exact origin and short-lived browser-bound CSRF proofs before credential processing. Public authentication and browser return visits remain pending.

### 2026-12-19 · P1.3 customer pre-authentication checks

**Scope.** FR09, N02, N07 and part of T15. The internal Java guard checks secure transport, method, customer path, exact origin and a single browser-bound proof before invoking credential work. Each pair expires after five minutes. One process keeps at most 4,096 outstanding digests and issue times. Consumption is synchronized. The credential callback runs outside the lock.

**Files.** Added CustomerPreAuth.java and CustomerPreAuthTests.java. Updated README, PHASES, documents 04, 06 and 09, prompts/NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerPreAuthTests" test` initially failed to compile with the guard missing and a test type error. After implementation and an explicit Boolean type the first four tests passed. Added failure and fresh-instance cases for the full suite. `.\mvnw.cmd -Ppostgres verify` passed 61 tests including six pre-authentication tests with zero failures, errors or skips. Guard, staged and historical scans, redacted working scans, local links and whitespace checks passed. Staging was empty. Git warned about global ignore access.

**Recovery and next step.** No schema or persistent data changes. A restart invalidates outstanding proofs. Request a fresh context and preserve any registration key. No public endpoints, cookie delivery, multi-instance store, issuance throttling or authenticated CSRF integration yet. Next test a shared limit on concurrent password work. Go and live browser tests were skipped because their paths did not change.

### 2026-12-19 · P1.3 bounded password work

**Scope.** FR09, N02, N07 and part of T15. The customer encoder and verifier share two permits per JVM. Busy operations fail immediately. The limit allows two existing concurrent signup writers and still needs load testing. Login reservations remain counted on capacity failure. A rejected signup has not opened a transaction.

**Files.** Added PasswordWork.java and PasswordWorkTests.java. Updated CustomerPassword.java, README, PHASES, documents 04, 06 and 09, guides/POSTGRES, prompts/NEXT and this handoff.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=PasswordWorkTests" test` failed compilation before the class existed. `.\mvnw.cmd -Ppostgres verify` passed 63 tests with zero failures, errors or skips. Two workers excluded a third. Both slots were reusable after an exception. Real and dummy verification respected the limit and cooldown. Retrying signup with the original key created one additional wallet and balanced opening journal. Guard, staged and historical secret scans, redacted working scans, links and whitespace checks passed. Staging was empty. Git warned about global ignore access.

**Recovery and next step.** Disposable PostgreSQL only. No migration or persistent changes. Preserve signup keys on retry and respect login cooldowns. Public error handling and performance benchmarks remain pending. No changes to Go or browser paths, so their suites were skipped. Next test shared signup throttling before hashing.

### 2026-12-19 · P1.3 shared signup throttling

**Scope.** FR09, N02, N07 and parts of T14–T15. CustomerSignup reserves one of five attempts per trusted client per rolling hour. The reservation commits before validation and hashing. Retries consume slots but reuse registration keys to prevent duplicate grants. Denials report seconds until the earliest expiry without extending it.

**Files.** Added CustomerSignup.java, CustomerSignupTests.java, throttle/V2__customer_signup.sql and infra/signup-throttle-grants.sql. Updated throttle migration assertions in CustomerLoginTests and LoginThrottleTests. Updated README, PHASES, documents 04–06 and 09, guides/POSTGRES, prompts/NEXT and this history.

**Verification.** In services/core, `.\mvnw.cmd -Ppostgres "-Dtest=CustomerSignupTests" test` failed compilation before implementation. `.\mvnw.cmd -Ppostgres verify` passed 64 tests with zero failures, errors or skips. Two independent connections competed for the last slot. Only one succeeded. Checked denial with full password capacity, independent client limits, expiry, role restrictions, unchanged login counters and balanced grants. Guard, staged and history scans, redacted working scans, local links and whitespace checks passed. Staging was empty. Git warned about global ignore access. Go and browser tests were skipped because their paths were unchanged.

**Recovery and next step.** Disposable databases only. Keep signup disabled on failure. Verify throttle V1 history and preserve existing counters, then follow the [database guide](../guides/POSTGRES.md) for grants and forward correction. No persistent upgrade, restore rehearsal, public routes or multi-server deployment. Next test offline compromised-password screening using synthetic fixtures.

### 2026-12-23 · Baseline verification and first GitHub checkpoint

**Purpose.** Claude Code joined the project. Before continuing P1.3, it reran the existing checks against the working tree and published a single checkpoint of all uncommitted work since M3.1 (M3.2–M3.8 and P1.0–P1.3) to the project's GitHub remote at the builder's request. No source, test, migration or contract changed in this step.

**Checks actually run.** Root `java scripts/Guard.java` passed. `java scripts/Build.java test` passed both lab groups. Root `.\scripts\Test-Go.ps1 -Java -Race` passed tests, vet, Java signing interoperability and race detection. The tool's shell did not load the PowerShell profile, so the first race run could not find GCC. Adding the UCRT64 directory to that process PATH only fixed it. In services/core, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 64 tests, both with zero failures, errors or skips. The logged Flyway error is the intentional V9999 rollback probe. A stale MigrationTests report from 18 December remained in the default target folder and was ignored. `.\scripts\Scan-Secrets.ps1` passed staged and history scans. Redacted Gitleaks directory scans of services/core/src, services/pay, infra, scripts, contracts, docs, guides, prompts and the root Markdown files found nothing.

**Setup note.** Git rejects the repository on the external drive as dubious ownership because the file system records no owner. Commands used a per-command `safe.directory` override. No global Git setting changed. The secret scanner accepts the same override through `GIT_CONFIG_COUNT` variables.

**Publication.** The branch was renamed from main to master and pushed to origin following the builder's usual GitHub steps. The Word review snapshots under reference/ remain untracked by decision. Ignored paths such as build/, target/, logs and .env stay local. No deployment, cloud resource or live provider traffic.

**Next test.** Unchanged. P1.3 offline compromised-password screening before signup hashing, using synthetic fixtures.

### 2026-12-23 · Delivery phases and mobile plan

**Decision.** At the builder's request, work moves from one small behaviour per session to [delivery phases](10-Roadmap.md#delivery-phases) A–E, each ending in something usable in the browser. P stages and M milestones still define scope and gates. Test-first development and every ledger and access invariant are unchanged. README and history updates now happen at the end of each phase. Mid-phase checkpoints are committed with accurate messages. AGENTS, CLAUDE, PHASES, the roadmap and prompts/NEXT changed accordingly.

**Mobile.** The builder supplied requirements for a future React Native, Expo and TypeScript app. [docs/Mobile.md](Mobile.md) tailors them to ZubeKobo and lists decisions in the current code that could hinder mobile: browser-only pre-authentication, cookie-only sessions, web session lifetimes, per-IP limits under carrier-grade NAT, the browser-bound demo API, the planned web proxy and retry-key storage. M8 and T24 were added to the roadmap, architecture and test catalogue. Nothing was installed.

### 2026-12-23 · Phase A · Registered accounts over HTTP (checkpoint)

**Purpose.** FR09–FR10, N02, N06–N07, T13–T15. Turn the internal P1.2–P1.3 services into a working Create account, Log in and own wallet flow without weakening any existing control.

**Implementation.** [PasswordScreen](../services/core/src/postgres/java/ng/zubekobo/core/PasswordScreen.java) rejects short, long, name-containing, common and simple passwords offline. It uses a [bundled list](../services/core/src/main/resources/customer/password-blocklist.txt) of generic words written for this project and fails closed if the list is missing. CustomerSignup screens after reserving the throttle slot and before hashing, so a rejected password writes nothing else and the same request key can retry. [Portal V1](../services/core/src/main/resources/db/portal/V1__customer_self.sql) adds a sixth Flyway history whose single function resolves the session in the database and returns only the caller's own profile and wallet. [RegisteredProvisioning](../services/core/src/postgres/java/ng/zubekobo/core/RegisteredProvisioning.java) applies all role scripts and histories in the tested order. It is repeatable and runs through the `provision` profile and [Enable-CustomerAccounts.ps1](../scripts/Enable-CustomerAccounts.ps1), which takes a `pg_dump` first. The runtime login can `SET ROLE zk_customer_app` but does not inherit it. A separate [customer pool](../services/core/src/postgres/java/ng/zubekobo/core/CustomerDatabase.java) does so on every connection and refuses startup if the database is not provisioned. [CustomerApi](../services/core/src/postgres/java/ng/zubekobo/core/CustomerApi.java) adds six routes behind `zubekobo.customers.enabled`. CustomerPreAuth gained an explicit loopback mode for `http://127.0.0.1:<port>`. The HTTPS mode is unchanged. New static pages: index.html, account.css and account.js. OpenAPI is now 1.3.0 with 15 operations.

**Decisions.** The planned `GET /auth/context` became `POST /customer/preauth` because it sets a cookie. `GET /session` became `GET /me`. A taken username returns the same 202 as a new account, and the page explains a failed automatic sign-in. CSRF for authenticated writes is an HMAC of the session token. Without `zubekobo.customers.key` each process uses a random key, which is fine for one local process.

**Evidence.** PasswordScreenTests and SignupScreeningTests first failed to compile without PasswordScreen. CustomerAccountsHttpTests first failed to compile without RegisteredProvisioning. Its first run then failed one case because the welcome page lacked the product's **Try demo** label, and the page was corrected. The test runs the app as a real non-superuser runtime login. It covers signup, normalized login, own wallet with ₦100,000 and a ZK reference, renewal, logout, return to the same wallet, two independent sessions, identical failures for wrong and unknown users, single-use proofs, wrong origins, missing CSRF, weak and refused signups creating nothing, a taken username, unknown JSON fields, HTTP 429 with Retry-After, repeatable provisioning and complete separation of demo and customer cookies. From services/core, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 80, both with zero failures, errors or skips. OpenAPI parsed with all references resolved.

**Not yet done.** The local persistent database is not provisioned and the pages have not been checked in Chrome. Both wait for explicit approval of the backup and upgrade. No customer transfers, hosted TLS, proxy-aware client addresses, shared key management, scheduled login and throttle cleanup or multi-instance pre-authentication store yet.

**Recovery.** Disposable databases only so far. See [customer accounts recovery](../guides/POSTGRES.md#customer-accounts).

**Next test.** After approval, run the setup script against the local volume, then create, sign out of and return to an account in Chrome at 360, 768 and 1440 px.

### 2026-12-23 · Phase A complete · Local database and Chrome

**Authorization.** The builder approved running the setup against the local volume and checking the pages in Chrome.

**Observed problem and fix.** The first script run failed at once because the call wrapped the script in `2>&1`, and Windows PowerShell 5.1 then treats Docker progress on stderr as an error. Nothing but the container start had happened. The second run saved a backup, and Spring's normal startup migrated the public schema from V3 to V5. Then the provision profile stopped before setup. It had set `spring.main.web-application-type=none`, but WebSecurity needs HttpSecurity, which exists only in a web context. Neither test had started the real profile. The V5 checks afterwards showed V1–V5 successful, zero `ledger_issue` rows, zero holds and no customer schemas. [ProvisionProfileTests](../services/core/src/postgres-test/java/ng/zubekobo/core/ProvisionProfileTests.java) now starts the real `provision` profile with `zubekobo.provision.exit=false`. The profile keeps the web layer on a random loopback port with demo and customer routes off. Its configtree import is optional.

**Local upgrade.** A third run saved a fresh `pg_dump` under `%USERPROFILE%\ZubeKobo-backups` and ran all 14 role scripts and 14 migrations: identity V1–V6, finance V1–V2, staff V1–V2, registration V1, throttle V1–V2 and portal V1. Startup with `--zubekobo.customers.enabled=true` passed the provisioning check.

**Chrome.** The new [account-browser-check.cjs](../scripts/account-browser-check.cjs) passed at 1440, 768 and 360 px. It covers welcome labels, weak-password and mismatch messages, signup into the new wallet with ₦100,000.00 and a ZK reference, hide and show, reload, a second device, logout on one device only, a generic wrong-password message, return to the same wallet and the Try demo link. It saw no page errors or off-origin requests. Screenshot review found low contrast for Hide balance over the card pattern. A solid background fixed it and the check passed again. The existing `core-browser-check.cjs` demo regression passed against the upgraded V5 database. Afterwards there were zero ledger issues and balanced opening entries for the two fictional check accounts.

**Verification.** `.\mvnw.cmd -Ppostgres verify` passed 81 tests with zero failures, errors or skips. Its final repackage step failed only because the running core held the JAR open on Windows. That JAR had been packaged from the same sources after the fix. The default build is unchanged at 11 passing tests.

**Remaining limits.** Local loopback only. Hosted TLS cookies, trusted-proxy client addresses, a shared customer key, a multi-instance pre-authentication store, scheduled login and throttle cleanup and the mobile-ready rate-limit redesign remain for later phases. Screen-reader and native print checks are still open.

**Next test.** Phase B: transfer ₦20,000 between two registered ₦100,000 wallets by reference. Require ₦80,000 and ₦120,000, one journal and participant-only receipts (T16).

### 2026-12-23 · ZubeKobo Verify planning

**Request.** The builder supplied a tiered KYC and transaction-limit requirement to fit into the plan. It refers to `docs/ZubeKobo-KYC.md`. The builder's brief already existed as [docs/KYC.md](KYC.md) and had been included in the phase A checkpoint 38cd34c without being noticed.

**Correction.** While drafting, Claude overwrote docs/KYC.md with its own version, which had different limits and a maximum-balance rule that the brief explicitly excludes. The tool reported an update to an existing file. The original was restored unchanged from 38cd34c. Only a dated "Repository mapping" section was appended. The brief's limits stand: Tier 1 ₦25,000 per payment and ₦50,000 per Lagos day, Tier 2 ₦100,000 and ₦200,000, Tier 3 ₦500,000 and ₦1,000,000.

**Decisions.** Verify core (Unverified, Tier 1, policy, limits readout and enforcement inside the registered posting transaction) joins phase B, because registered payments must not exist without limits. A new phase C covers Tiers 2–3, the on-device selfie step, sample address and bills, status, history and notices. Payments engine, savings and loans, and staff and Command move to D, E and F. Command review arrives with staff access in F. Fixture choices replace any free-text ID or upload field. Approvals and tier changes lock the tier row for update and registered payments lock it for share, so the two serialize.

**Files.** docs/KYC.md (appended), PRD, SRS (FR21–FR23, N08), database, contracts, testing (T25–T27), Command brief, mobile plan, roadmap, PHASES, AGENTS, README, THREATS, prompts/NEXT and this history. No code, migration, test or database change.

**Next test.** Phase B begins with failing T25 cases for the Tier 1 limits on disposable PostgreSQL.

### 2026-12-23 · Phase B · Verify Tier 1 and registered transfers

**Purpose.** FR10–FR12, FR21–FR22, N01, N08, T16 and T25 with parts of T26. Registered customers pay each other by wallet reference within Verify limits, and nobody can exceed a limit by retrying, racing tabs or using two devices.

**Implementation.** Two new Flyway histories are added through provisioning, with no change to any existing migration. [verify V1](../services/core/src/main/resources/db/verify/V1__tiers_and_limits.sql) holds the versioned limit policy from the brief, three Tier 1 fixtures, `customer_tier` with a backfill and a trigger on new profiles, and append-only events. Its `submit` and `record_decision` functions enforce next-tier-only, allowlisted fixtures, one open application, five per Lagos day, idempotency per key and a stale-tier guard. [payments V1](../services/core/src/main/resources/db/payments/V1__registered_transfers.sql) holds reviews, claims, payments, entries, audit and outbox, plus the lock, read and reconciliation functions and deferred evidence triggers. [Portal V2](../services/core/src/main/resources/db/portal/V2__balance_with_transfers.sql) adds transfer lines to the balance. New role scripts are verify-roles, payments-roles, portal-payments-grants and customer-app-grants. [TransferLimits](../services/core/src/postgres/java/ng/zubekobo/core/TransferLimits.java) decides in Java in this order: unverified, single, daily, funds. [RegisteredTransfers](../services/core/src/postgres/java/ng/zubekobo/core/RegisteredTransfers.java) follows the demo protocol: claim, lock, fresh read, decide, write. [VerifyService](../services/core/src/postgres/java/ng/zubekobo/core/VerifyService.java) submits through the customer role and decides through a separate one-connection pool as `zk_verify_decider`, which the runtime may switch into but does not inherit. CustomerApi gained seven routes. OpenAPI is now 1.4.0 with 22 operations. The account page gained finish setup, send money with review and confirm, receipts, activity with paging, a printable statement and a limits panel.

**Decisions.** Advisory locks (7401 customer, 7402 accounts) replace row locks so the payment owner needs no update rights on identity or finance tables. Verify decisions take the customer lock exclusively and payments take it shared. Limit declines are stored decisions that use no allowance. A review is consumed by its first confirmation. An expired review rolls back its claim. The recipient sees only incoming posted lines and the sender's display name. The history cursor is only a position. Active holds count as zero until phase D. Balance caps were not adopted, following the brief.

**Evidence.** TransferLimitsTests and RegisteredTransfersHttpTests first failed to compile without TransferLimits. Both then passed on their first run: 6 and 6 tests, plus the updated ProvisionProfileTests for 17 migrations. From services/core, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 93, with zero failures, errors or skips. Chrome ran against a throwaway PostgreSQL container on loopback port 15432. Port 55432 sits in a Windows reserved range. The container was provisioned by the real `provision` profile with 18 scripts and 17 migrations, then removed. The local volume was untouched.

`transfer-browser-check.cjs` first failed by reading activity before it loaded, which the check now waits for. A rerun was then blocked by the signup limit, five slots from 127.0.0.1, which confirms the limit works. Screenshots showed radio inputs stretched by the shared form style, which was fixed. `account-browser-check.cjs` then exposed a real page race: a refresh or keep-alive reply arriving after sign-out replaced "You have signed out" with "Your session ended". A per-session generation counter now ignores late replies, the sign-out click no longer triggers keep-alive, and sign-out clears activity and setup choices. Afterwards account, transfer and demo checks passed, and the account check passed twice more. Throwaway reconciliation showed zero ledger issues and exactly ₦100,000 per wallet across 12 wallets.

**Recovery.** Additive histories only. On failure keep customers disabled, verify the verify, payments and portal histories and rerun the script. After commit correct forward. Registered payments are durable evidence. Never delete them to undo a test.

**Remaining limits.** Logout is not serialized with a confirmation under a session lock: an in-flight confirmation can finish just after logout. There is no rate limit on reviews, and expired reviews are kept. No beneficiaries, downloadable statements or notifications. Bill holds, Tiers 2–3 and camera privacy come in phases C and D. The local volume is still at phase A.

**Next test.** With approval, run the setup script on the local volume and repeat the Chrome check there. Then phase C begins with failing T26 tests for Tier 2 fixtures and the no-image-upload guarantee.

### 2026-12-23 · Phase B on the local database

With the builder's approval, `Enable-CustomerAccounts.ps1` saved a new backup under `%USERPROFILE%\ZubeKobo-backups`. It ran 6 scripts: the four new ones plus the two repeatable grant scripts. It skipped 12 present steps and applied verify V1, payments V1 and portal V2. Both existing customers received Unverified. Payments and demo ledgers showed zero issues before and after. The core started with customers enabled. `transfer-browser-check.cjs`, `account-browser-check.cjs` and `core-browser-check.cjs` all passed at 1440, 768 and 360 px. Afterwards registered money was exactly 50,000,000 kobo across 5 fictional wallets, ₦100,000 each, so the transfer moved money without creating or losing any. No code changed. Next is phase C.

### 2026-12-23 · Phase C · Verify Tiers 2 and 3

**Purpose.** FR21, N08 and T26. Customers can upgrade beyond Tier 1 using only synthetic fixtures, with an optional camera step that never sends or stores an image, a labelled simulated review, notices and history.

**Implementation.** [verify V2](../services/core/src/main/resources/db/verify/V2__upgrades_review_notices.sql) is a forward migration. It adds fixture kinds, three SELFIE fixtures (00 is the on-device camera step), two fictional addresses and three sample bills, `extra_fixture`, an IN_REVIEW event, a `notice` table filled by a decision trigger, and the `submit2`, `pending_reviews`, `history`, `read_notice` and replaced `status` functions. [VerifyService](../services/core/src/postgres/java/ng/zubekobo/core/VerifyService.java) decides deterministically. Tier 2 rejects only the dark sample. Tier 3 rejects a stale bill or one for another address. [SimulatedReviewer](../services/core/src/postgres/java/ng/zubekobo/core/SimulatedReviewer.java) runs on the decider pool and decides Tier 3 after `zubekobo.verify.review-delay-seconds`, 20 by default. It never approves on error. CustomerApi gained history and notice routes and accepts an optional `extraFixture`, still refusing any other field. The account page sends `Permissions-Policy: camera=(self)` and the demo wallet `camera=()`. The page renders the next tier's steps, a progress bar, the camera (start, capture, retake, cancel, then erase on submit, sign-out, hide or leave), watermarked sample bills, polling while in review, notices and history. OpenAPI is 1.5.0 with 24 operations.

**Observed problem and fix.** VerifyUpgradeHttpTests first failed on all three behaviours. After implementation two still failed. A wrong-kind fixture left an application open and a Tier 3 request without a bill was accepted. The cause was three-valued logic: an unknown fixture's kind is NULL, and `NOT (NULL)` let the guard pass. `coalesce(..., false)` fixed it before any persistent use. Chrome screenshots then showed the bill watermark overlapping at 360 px, fixed with a block layout.

**Evidence.** From services/core, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 97, with zero failures, errors or skips. The final repackage failed only because the running local core held the JAR. On a fresh throwaway PostgreSQL container (18 scripts, 18 migrations, removed afterwards), `verify-browser-check.cjs` used Chrome's synthetic fake camera. It covered capture, retake, the camera stopping after capture, the picture erased after submit, denied permission falling back to a sample, Tier 2 and 3, a stale-bill rejection notice, dismissal and approval, history entries, no request body with image data, and empty local, session and IndexedDB storage. The transfer, account and demo checks also passed. There were zero ledger issues.

**Remaining limits.** The next-tier limits in the page copy duplicate policy version 1. No application cancel, no rate limit on history reads, and a single reviewer instance. Command review comes in phase F. Native camera testing waits for M8. The local volume is still at phase B.

**Next test.** With approval, run the setup script on the local volume and repeat the Chrome checks there. Then phase D starts with M3.9: one consumed hold and one balanced posting for a repeated confirmed success.

### 2026-12-23 · Phase C on the local database, and a page fix

**Upgrade.** With the builder's approval, `Enable-CustomerAccounts.ps1` saved a new backup under `%USERPROFILE%\ZubeKobo-backups` and applied verify V2. It ran 4 scripts and skipped 14 present steps. Both ledgers showed zero issues.

**Observed problem.** On the local core the verify check passed but the transfer check twice timed out waiting for the review dialog, though it had passed on throwaway databases. The server log showed no errors. The check now saves a screenshot and the status line when it fails. That evidence showed the ₦20,000 Review click being silently ignored right after the ₦25,000.01 refusal. **Cause:** `account.js` used one global busy flag for every button. Confirm kept it set while the page refreshed balances, activity and history, so a click on Review during that refresh did nothing. A real customer clicking quickly would see the same. **Fix:** a busy flag per button. A double click still cannot submit twice, and an overlapping retry reuses the same request key. A temporary settling wait in the check was removed again, so the check clicks immediately and proves the fix rather than masking it.

**Evidence.** After repackaging, the fast-click transfer check passed in four consecutive runs on two fresh processes. The verify, account and demo checks passed on the final build. Afterwards payments and demo ledgers showed zero issues and registered money was exactly 280,000,000 kobo across 28 fictional wallets. Only `account.js` and the check script changed, so the Maven suites were not rerun. They stood at 97 PostgreSQL-profile and 11 default tests.

**Next test.** Phase D starts with M3.9: one consumed hold and one balanced posting for a repeated confirmed success.

### 2026-12-23 · Phase D · Payments engine and electricity bills

**Purpose.** FR05, FR14, FR22, N01, N04, T05, T21 and the M3.9 guarantee. Customers pay simulated electricity bills through the real Go simulator. Money is held while the provider decides, settles exactly once or releases exactly once, and survives lost replies, logout and provider crashes.

**Scope decision.** M3.9 was planned against the demo's internal provider path, which no customer route can reach. Its guarantees, one consumed hold and one balanced posting for repeated confirmed success, release once on definitive failure and holds kept through uncertainty and restart, were built and proven on the registered bill path instead. The demo's M3.7–M3.8 internal path is unchanged.

**Go.** [`internal/service`](../services/pay/internal/service/service.go) and [`cmd/pay`](../services/pay/cmd/pay/main.go) serve the existing signed handler over TLS 1.3 on loopback with a self-signed certificate that Java pins, plus the durable journal. It binds before opening the journal to enforce one writer, refuses non-loopback addresses and never replaces existing keys. Service tests first failed to compile, then passed with vet and race detection.

**Database.** [finance V3](../services/core/src/main/resources/db/finance/V3__biller_account.sql) adds a BILLER system account. RegistrationTests, OpeningGrantTests and WalletOwnershipTests had their finance migration counts updated. [payments V2](../services/core/src/main/resources/db/payments/V2__bills_holds_settlement.sql) adds bills (see document 05). Available funds now exclude holds for transfers too, the daily check adds active holds, and the transfer evidence trigger refuses spending held funds. A new [bills-roles.sql](../infra/bills-roles.sql) prerequisite and a grant of `zk_bills_worker` to the runtime with INHERIT FALSE were added.

**Java.** [HttpProviderTransport](../services/core/src/postgres/java/ng/zubekobo/core/HttpProviderTransport.java) (pinned TLS 1.3, no redirects, 16 KiB cap), [PayConfig](../services/core/src/postgres/java/ng/zubekobo/core/PayConfig.java), [BillService](../services/core/src/postgres/java/ng/zubekobo/core/BillService.java) (claim, lock, Java limit decision including holds, record, one immediate attempt), [BillProcessor](../services/core/src/postgres/java/ng/zubekobo/core/BillProcessor.java) on its own worker pool and [BillWorker](../services/core/src/postgres/java/ng/zubekobo/core/BillWorker.java). Five customer routes are added, and `/me` available excludes holds. OpenAPI is 1.6.0 with 29 operations. Bills stay off unless `zubekobo.bills.enabled=true`. The page gains Pay a bill, review and confirm, Bills with pending polling, a token receipt, and on-hold lines on the balance and limits. All dialogs moved outside `<main>`, because the receipt print rule hid `<main>` and would have hidden the receipt.

**Observed problems.**
- `go build` failed on version-control stamping, because git refuses this drive's ownership. `-buildvcs=false` is now in Start-Pay.ps1.
- The first end-to-end run exited 0 without a verdict. After a failed simulator restart, cleanup awaited the exit of an already-dead process and Node quit with a pending promise. The crash helper now returns at once for exited processes and the script reports simulator stderr.
- A timing gap in the check, which counted bills before the list loaded, was fixed by waiting for the list.
- Bill badges overlapped amounts at 1440 px because a no-wrap rule applied to titles. It now applies only to amounts.

The database showed correct behaviour throughout: the crash test bill had one PUT, then UNKNOWN on every lookup while Go was down with the hold kept, then SUCCESS and one posting after restart.

**Evidence.** BillPaymentsHttpTests (7) passed on its first run. It was written before the code but not run red separately. `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 104, with zero failures, errors or skips. On a throwaway database (19 scripts, 20 migrations) with the real simulator, `bill-browser-check.cjs` passed. It covered an immediate success with a token, a definitive failure released, a limit refusal, a delayed success via hold, and the simulator killed and restarted while a bill was pending, settling once. The verify, transfer, account and demo checks passed with bills enabled. Reconciliation: no bill with more than one PUT, zero ledger issues, zero leftover holds, and customer plus biller balances exactly ₦100,000 per wallet. Throwaway database, keys and journal were removed.

**Remaining limits.** No backoff while the provider is down, so GETs repeat every two seconds. One worker instance. No airtime, data or TV. The fee is fixed at ₦0. Provider CONFLICT stops for investigation with the hold kept and no staff tool yet. Demo M3.9 is deliberately not built. Logout is still not serialized with confirmations.

**Next test.** With approval, run the setup script on the local volume, start the simulator with `Start-Pay.ps1` (which creates real local keys) and repeat the Chrome checks. Then phase E.

### 2026-12-23 · Phase D on the local machine

With the builder's approval, `Enable-CustomerAccounts.ps1` saved a new backup under `%USERPROFILE%\ZubeKobo-backups` and applied finance V3 and payments V2. It ran 5 scripts and skipped 14 present steps. Both ledgers showed zero issues and the existing 28 wallets still held exactly ₦2,800,000. The first `Start-Pay.ps1` run built the simulator with `-buildvcs=false`, created the signing key and pinned certificate in the ignored `infra/.secrets/pay`, and served on 127.0.0.1:8090.

With the core started with customers and bills enabled, `bill-browser-check.cjs` used the real local keys and journal under `infra/.pay-state`. It passed, including the simulator crash and restart while a bill was pending. The verify, transfer, account and demo checks also passed, the last three after a core restart for fresh signup counters. Reconciliation: no bill with more than one PUT, no active holds, zero issues in both ledgers, and customer plus biller balances exactly 340,000,000 kobo across 34 fictional wallets, ₦8,500 of it at the biller. No code changed. The simulator and core were left running for the builder. Next is phase E.

### 2026-12-23 · Phase E · Savings goals and simulated loans

**Purpose.** FR13, FR15, N01, T20 and T22. Customers set money aside in goals and take a fictional, fee-free loan with a visible schedule, one disbursement and oldest-first repayments. No automatic debit, penalties or real credit checks.

**Implementation.** [finance V4](../services/core/src/main/resources/db/finance/V4__savings_and_lender_accounts.sql) adds SAVINGS and LENDER account kinds. The finance migration counts in RegistrationTests, OpeningGrantTests, WalletOwnershipTests and ProvisionProfileTests were updated. [savings-grants.sql](../infra/savings-grants.sql) lets the payments owner create SAVINGS accounts through its functions. [payments V3](../services/core/src/main/resources/db/payments/V3__savings_and_loans.sql) is described in document 05. [LoanRules](../services/core/src/postgres/java/ng/zubekobo/core/LoanRules.java) decides eligibility and builds the schedule with an injectable clock in the Lagos calendar. [SavingsLoans](../services/core/src/postgres/java/ng/zubekobo/core/SavingsLoans.java) calls atomic PostgreSQL functions that lock, check balances, claim keys and post balanced movements. CustomerApi gained ten routes. OpenAPI is 1.7.0 with 39 operations. The page gained Savings goals and Loans panels and a plan dialog.

**Decisions.** Savings deposits take the same wallet advisory lock as transfers and bills, so a deposit racing a transfer is serialized. Loan acceptance uses a per-customer lock and a partial unique index, so concurrent acceptances on two devices give one loan. Eligibility is decided in Java and the tier is re-checked in PostgreSQL. Savings and loan movements do not use the Verify daily pool. Lender balances may go negative by design. Customer and savings balances may not.

**Observed problem.** The full PostgreSQL run failed once in VerifyUpgradeHttpTests from phase C. That test used a zero-second simulated review and accepted either 409 or 200 for a second Tier 3 application, so a fast reviewer could leave a second application open and break the next step. The test now uses a two-second review delay and requires 409 APPLICATION_OPEN. It passed, then the full suite was rerun.

**Evidence.** LoanRulesTests first failed to compile without LoanRules, then passed. SavingsLoansHttpTests (4) passed on its first run. It was written before the code but not run red separately. See the history entry below for the full-suite and Chrome results.

**Full evidence.** From services/core, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 113 after the VerifyUpgradeHttpTests fix, with zero failures, errors or skips. On a throwaway database (20 scripts, 22 migrations, removed afterwards), `savings-loans-browser-check.cjs` passed through the real pages only. It covered the tier gate shown to an Unverified customer, Tier 1 and Tier 2 via samples, a goal at 20% then a withdrawal, close refused while not empty, no use of the daily allowance, a ₦30,000 three-month plan of three ₦10,000 installments, acceptance, overpayment refused, and repayment to zero with the quote form returning. The verify, transfer, account and demo checks also passed. Reconciliation: zero ledger issues, no active loans, and every non-opening account (customers, savings, biller, lender) summed exactly to the opening grants, 60,000,000 kobo.

**Remaining limits.** No interest, savings schedules, penalties or collections. Fee fixed at zero. Overdue is shown only, never acted on. One loan at a time. Loan due dates are computed from the Java clock at quote time. Activity lists transfers only, so a unified statement across transfers, bills, savings and loans remains P6 work.

**Next test.** With approval, run the setup script on the local volume and repeat the Chrome checks there. Then phase F, staff access and Command.

**Security check change.** Once phase D created real simulator keys in the git-ignored `infra/.secrets/pay`, `scripts/Guard.java` flagged them, because it walked every file without regard to `.gitignore`. Guard now skips only `./infra/.secrets/`, as it already skipped local `.env` files. It passed again and still flagged a deliberately misplaced `.pem` under docs/, which was removed. `git check-ignore` confirmed the secrets folder is ignored. Gitleaks staged and history scans are unchanged and passed.

### 2026-12-23 · Phase E on the local machine

With the builder's approval, `Enable-CustomerAccounts.ps1` saved a new backup under `%USERPROFILE%\ZubeKobo-backups` and applied finance V4 and payments V3. It ran 5 scripts and skipped 15 present steps. Before the checks: one LENDER account, zero issues in both ledgers, and non-opening accounts equal to the grants at 340,000,000 kobo. With the core running customers and bills, the savings-loans, bill (with simulator crash and restart), verify, transfer, account and demo Chrome checks all passed, with a core restart between batches for fresh signup counters. Afterwards: zero ledger issues, no active holds or loans, no bill with more than one PUT, and non-opening accounts equal to the grants at 410,000,000 kobo across 41 fictional wallets. No code changed. The simulator and core were left running for the builder. Next is phase F.

### 2026-12-23 · Phase F · Staff access and Command

**Purpose.** P1.4 and Command 1–5 with FR17, FR19, FR23, T17 and T27 (local subset). The founder gets a private, read-only view of the simulation and a person decides Tier 3 applications.

**Implementation.** [Totp](../services/core/src/postgres/java/ng/zubekobo/core/Totp.java) implements RFC 6238. [Staff V3](../services/core/src/main/resources/db/staff/V3__enrollment_and_mfa.sql), [verify V3](../services/core/src/main/resources/db/verify/V3__staff_review.sql) and the new [command V1](../services/core/src/main/resources/db/command/V1__command_reads.sql) are described in document 05. New infra scripts: `staff-auth-role.sql`, `command-roles.sql` and `command-runtime-grants.sql`, added to the provisioning order. [StaffBootstrap](../services/core/src/postgres/java/ng/zubekobo/core/StaffBootstrap.java) is the local admin tool, run through ProvisionRunner and `Enable-CustomerAccounts.ps1 -Staff`. [StaffDatabase](../services/core/src/postgres/java/ng/zubekobo/core/StaffDatabase.java) holds two pools. [StaffAuth](../services/core/src/postgres/java/ng/zubekobo/core/StaffAuth.java) and [CommandApi](../services/core/src/postgres/java/ng/zubekobo/core/CommandApi.java) serve 14 routes behind `zubekobo.command.enabled`. The pages are `command.html`, `command.css` and `command.js`. OpenAPI is 1.8.0 with 53 operations. The simulated reviewer runs only while Command is off. The customer page now says "reviewer (simulated)" so it fits both modes, and the phase C browser check was updated to match.

**Decisions.** TOTP instead of WebAuthn for now, recorded in document 04. Every Command request is authorized in its own committed transaction first, so denials stay audited even when the read fails, and every Command function re-checks the session and permission itself. Reads are audited too, so the audit grows with use. One Command session per person: a new sign-in ends the others. The owner starts with OVERVIEW_READ and AUDIT_READ, and VERIFY_REVIEW is a separate local grant. Queue items are addressed by request key, so no customer ID reaches staff. Usernames are masked to two letters.

**Observed problems.** PL/pgSQL ends an IF condition at the first THEN, so a CASE inside the condition gave "syntax error at end of input". It moved into a variable. The audit target check rejected digits in TIER3_REVIEW. Both were in migrations that had never been applied. Three older tests migrated the staff schema without the new role script and were updated. While checking against the security document, I found that a recovery code gave a full session, which the document forbids. Recovery sessions are now restricted to replacing the authenticator. When a second bootstrap was refused, the log said provisioning had failed. The staff step now reports its own outcome. The Chrome screenshots showed the reason dropdown stretching full width and an awkward "joined in today". Both were fixed and rechecked.

**Evidence.** TotpTests and CommandHttpTests were written before the code. TotpTests first failed to compile, then passed. CommandHttpTests (3) passed after the fixes above. On the final code, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 120, with zero failures, errors or skips. Guard passed. Throwaway upgrade run: a phase E build from commit d40213a provisioned a throwaway database (20 scripts, 22 migrations), and the phase E verify Chrome check created real phase E data. The new build then applied 3 migrations, ran 8 scripts and skipped 15. A second bootstrap was refused, and the grant succeeded. On a fresh throwaway database (23 scripts, 25 migrations), these Chrome checks passed: command, account, transfer, verify (Command off, simulated reviewer), savings-loans and demo. The command check covered the enrollment link removed from the address bar, single use, ten recovery codes cleared after saving, no data after the password alone, masked overview and activity, staff approval reaching the customer's page as Tier 3, the audit and server-side sign-out at 1440 and 390 px. Throwaway links went to the scratchpad, never to `infra/.secrets`. Both throwaway databases and the temporary worktree were removed.

**Remaining limits.** WebAuthn passkeys, encryption of the stored authenticator key, staff management beyond the founder, two-person approval, activity filters and signed cursors, trends, fraud, health and AI cost panels, the public sample preview, and a separate hosted staff origin. The bill browser check was not rerun, because bill code did not change.

**Next test.** With approval: stop the core, run `.\scripts\Enable-CustomerAccounts.ps1 -Staff Bootstrap` on the local volume, start the core with customers, bills and Command, and enroll the owner with a real authenticator app.

### 2026-12-23 · Phase F on the local machine, and a page fix

With the builder's approval, `Enable-CustomerAccounts.ps1 -Staff Bootstrap` saved a backup under `%USERPROFILE%\ZubeKobo-backups`, then ran 8 scripts, skipped 15 present steps and applied staff V3, verify V3 and command V1. It created the pending owner and wrote the single-use link to the ignored `infra/.secrets/command-enrollment.url`. Before the run: 41 customers, zero ledger faults, and non-opening accounts equal to the grants at 410,000,000 kobo. With Command off, these Chrome checks passed: account, transfer, verify, savings-loans and demo. Verify failed once at its second signup, after the earlier checks used the five-per-hour budget, and passed after a core restart. With customers, bills and Command on, the bill check passed with the real simulator crash and restart.

The automated Command check was not run locally, because it enrolls an owner itself and would use up the builder's one-time link. A separate non-consuming check confirmed the page headers, anonymous 401, demo 403, foreign-origin 403, the sign-in page, and that the link opens the setup screen without submitting it. That check found a bug: opening the link in a tab that already shows the Command page changes only the fragment, so the page did not reload and the setup screen never appeared. `command.js` now also handles `hashchange`. `command-browser-check.cjs` now opens the sign-in page before the link, and it passed again on a throwaway database, which was then removed. The non-consuming local check then passed. Afterwards the owner was still PENDING with one open link and nobody enrolled. There were 49 fictional customers, zero faults in both ledgers, no active holds or loans, no duplicate bill sends, and non-opening accounts equal to the grants at 490,000,000 kobo. The core (customers, bills and Command) and the simulator were left running for the builder.

### 2026-12-23 · Phase G · Everyday banking

**Purpose.** The rest of P2 (saved recipients, downloadable statements) and the P6 statement, search and notifications. The customer page showed transfers only, so bills, savings and loans were invisible in activity.

**Implementation.** [Payments V4](../services/core/src/main/resources/db/payments/V4__statement_recipients_inbox.sql), [verify V4](../services/core/src/main/resources/db/verify/V4__notice_list.sql), [command V2](../services/core/src/main/resources/db/command/V2__activity_filter.sql) and `infra/statement-grants.sql` are described in document 05. [CustomerRecords](../services/core/src/postgres/java/ng/zubekobo/core/CustomerRecords.java) serves seven new customer routes through CustomerApi. The Command activity route takes `group`. OpenAPI is 1.9.0 with 61 operations. The page replaces Activity with a Statement panel (filters, search, Print statement, Download CSV), adds Saved recipients under Send money and an Inbox button with an unread count. Command gained an activity type filter.

**Decisions.** Statement lines come from ledger entries on the customer's wallet, never from a separate copy, so the statement cannot drift from the balance. A typed amount such as 5,000 searches by exact amount, anything else is literal text. Period statements are capped at one year and 1,000 lines. CSV cells are quoted and formula-like cells prefixed. Notifications are written by database triggers in the same transaction as the event, and start from the upgrade without a backfill. Loan reminders are computed when read, so they disappear once paid. Saved recipients only fill the reference: review and confirmation stay mandatory.

**Observed problems.** All found by the Chrome checks. The account check found the statement filter row 4 px too wide at 768 px, because a date field would not shrink. Fixed with `min-width: 0` and rechecked at 1440, 768 and 360 px. Pressing Clear while an Apply was loading could mix two result lists, so only the latest statement request now updates the list. Three test mistakes were fixed: reading the list before the filtered result arrived, emulating print media before clicking a button that print media hides, and reading an element's own display value instead of whether it is rendered.

**Evidence.** StatementInboxHttpTests (4) were written before the code but not run red separately. They passed on their first run, with CommandHttpTests and ProvisionProfileTests (28 migrations). On the final code, `.\mvnw.cmd verify` passed 11 tests and `.\mvnw.cmd -Ppostgres verify` passed 124, with zero failures, errors or skips. Throwaway upgrade: a phase F build from commit 1d9d6c6 provisioned a throwaway database, and the phase F transfer and savings-loans Chrome checks created data through the old pages. The new build applied 3 migrations and ran 7 scripts. For every customer, the statement total equalled the posted balance. On throwaway databases the statement, account, transfer, verify, savings-loans, demo and Command checks passed. Both throwaway databases and the temporary worktree were removed.

**Remaining limits.** No backfill of notifications for events before the upgrade. No push or email notifications. The CSV and print view are simulated statements, not official documents. Spending analytics and AI explanations remain for M4. Search is per page of up to 50 items with a cursor, not a full-text index.

**Next test.** With approval: stop the core, run `.\scripts\Enable-CustomerAccounts.ps1` on the local volume, start the core with customers, bills and Command, rerun the Chrome checks except the Command one that enrolls an owner, and reconcile.

### 2026-12-23 · Phase G on the local machine

With the builder's approval, `Enable-CustomerAccounts.ps1` saved a backup under `%USERPROFILE%\ZubeKobo-backups` and applied payments V4, verify V4 and command V2 (7 scripts run, 17 present). Before: 50 customers, zero faults and non-opening accounts equal to the grants at 500,000,000 kobo. Straight after the upgrade, all 50 customers' statement totals equalled their posted balances. With Command off, the account, transfer, statement, savings-loans, verify and demo Chrome checks passed. The statement check needed one core restart for a fresh signup budget, as before. With customers, bills and Command on, the bill check passed with the real simulator crash and restart. A local Command check that signs nobody in passed: page headers, anonymous 401, demo 403, foreign-origin 403 and no data before sign-in. The automated Command enrollment check was not run, because the builder's owner is already enrolled. Afterwards: 60 fictional customers, all 60 statements equal to their balances, zero faults in both ledgers, no active holds or loans, no duplicate bill sends, and non-opening accounts equal to the grants at 600,000,000 kobo. The core (customers, bills and Command) and the simulator were left running for the builder.

### 2026-12-23 · Prompts for phases D–G and M5

`prompts/NEXT.md` gained prompts for phases D–G, written as records of what each phase required, so Claude and Codex share the same instructions. The standing instructions now require new migrations instead of edits to applied ones, an upgrade test from the previous commit with real data, and Chrome screenshots at three widths. The obsolete "Command · After P1" prompt was replaced by phase F. The M5 prompt was rewritten for the current state: a Next.js front end that only calls the verified customer routes through a same-origin proxy, with types generated from OpenAPI, one screen at a time behind the existing Chrome checks. No code changed.

### 2026-12-24 · M5 slice 1 · Brand, homepage, sign-up, sign-in and dashboard

**Request.** Build the first M5 slice from the approved [ZubeKobo-Brand](../ZubeKobo-Brand/ZubeKobo-Brand.md) handoff (Concept.png, tokens.css, SVG assets, the HTML reference and the storytelling copy), tailored to the project: brand assets, tokens, reusable components, responsive navigation, homepage, account creation and sign-in, dashboard.

**Decisions.** Next.js 16.5.3 (Pages Router), React 19.3.1, TypeScript 5.9.3 (openapi-typescript needs 5.x), Tailwind CSS 4.3.5, Fontsource fonts, all pinned exactly with a lockfile in [web](../web/README.md). Instead of a Node server and proxy, the app is a static export that Java serves at `/preview` ([WebPreview](../services/core/src/main/java/ng/zubekobo/core/WebPages.java) (WebPreview until the M5 switch), off unless `zubekobo.web.root` is set; the local profile points at ../../web/out). The pages therefore share the API's origin, and the cookies, exact Origin check, CSRF proof and CSP stay exactly as they were. A Next dev server on another port would have needed the Origin check loosened. Turbopack writes one inline bootstrap script per page, which `script-src 'self'` blocks: `externalize-inline.mjs` moves it into a same-origin file and `check-export.mjs` fails the build on any inline script, `<style>`, style attribute or other-origin URL. Webpack builds fail on this exFAT SSD (`EISDIR readlink`), so Turbopack stays. The brand guide replaced two earlier rules: fonts now ship with the site (never from a font service), and the simulation wording is discreet (entry line, sign-up confirmation, footer, sensitive steps and exports) instead of a label everywhere. guides/PRODUCT.md was updated. Dark mode is prepared through semantic tokens but not switched on.

**Implementation.** Components: brand mark, weave, icons, buttons, fields, status region, header with an accessible menu, footer, auth layout, app shell (sidebar on desktop, bottom bar on mobile), sample wallet and payday story. Homepage figures live in `src/lib/sample.ts` and are derived there, so the story always adds up and is never mixed with session data. Sign-up and sign-in port the current protocol exactly (fresh preauth proof, reused request ID on retry, the same password and error wording, sign-in after sign-up). The dashboard shows only API replies (`/me`, limits, savings, loans, statement, inbox, billers), with loading, empty, offline and ended-session states, hide balance, copy reference, activity renewal at most every five minutes and sign-out. Flows not yet moved open the current wallet at the right section: account.js gained an allowlisted hash jump (`#send`, `#bills`, `#savings`, `#loans`, `#statement`, `#limits`, `#setup`, `#inbox`). OpenAPI 1.9.1 documents the existing inbox reply (`Inbox`, `Message`) so its types are generated. No migration and no new API route.

**Problems found and fixed.** The bare `/preview` lost the first letter of index.html and missing files became 403 through the `/error` forward, so a small controller replaced the resource handler and answers 404 with the export's own page. The headline's line break made screen readers read "koboaccounted". Tailwind's reset made h2 and h3 light. At 360 px the header button and two buttons wrapped. A session ending while the dashboard is open now says so instead of showing a bare sign-in page.

**Evidence.** `npm install` reported 0 vulnerabilities. `npm run check` passed (5 pages, 68 files). From services/core, `.\mvnw.cmd verify` passed 14 tests, including WebPreviewTests (strict CSP, extensionless pages, 404 page, font types, plain and encoded traversal, POST/PUT/DELETE/PATCH refused) and preview-off-by-default, and `.\mvnw.cmd -Ppostgres verify` passed 127 with zero failures. On the local database with the core rebuilt and restarted, `web-browser-check.cjs` passed: 13 colour pairs at WCAG AA, Plus Jakarta Sans and Inter render headings, amounts and ₦ without fallback, the story maths, keyboard order and visible focus, every link, the 360 px menu with Escape, reduced motion, the 404 page, sign-up validation, dashboard figures equal to the API, hide balance, the hand-off to Send money, loading, offline and Try again, sign-out, login errors and an ended session, with no CSP report, page error or other-origin request, at 360, 768 and 1440 px. The account, transfer, statement, savings-loans and demo wallet checks passed. The Verify check passed with Command off (its simulated reviewer runs only then). With Command on, that run's Tier 3 application for a fictional test account waits in the Command review queue. The bill check was not rerun: it starts and crashes its own simulator, and no payment code changed.

### 2026-12-24 · M5 slice 2 · Send money in the new pages

**Built.** `/preview/send` follows the current protocol exactly: the server-held review (`transfer-intents`) shows the recipient's name, a masked reference, the amount, the ₦0.00 fee and the expiry in Lagos time, with the simulation note before confirming. Only **Confirm and send** moves money. One Idempotency-Key is created per confirmation and reused by **Retry safely** when no reply arrives, so a lost reply cannot pay twice. A decline shows a receipt that says no money moved and why, using the caller's limits. An expired review returns to the form with the details kept. Saved recipients fill the reference. Today's allowance and Recent transfers sit beside the form. Unverified customers see Finish setup instead of a form that would only be declined. `/preview/receipt?id=` reopens a receipt for the sender or recipient (others get not found), and printing shows only the receipt with its simulation line. The dashboard's transfer rows open their receipts. A shared `useSession` hook and AppShell now own `/me`, the CSRF proof, activity renewal, ended sessions, sign-out, the inbox count and the loading and offline states for every app screen. The amount parser moved into `money.ts` with Node unit tests (`npm test`, no new package). No Java, SQL or OpenAPI change.

**Found and fixed.** A declined receipt repeated the reason twice. Two test mistakes (Next links include the /preview prefix; the hourly sign-up limit, so the core was restarted between batches).

**Evidence.** `npm run check` passed (3 unit tests, 7 pages, 77 files). On the local database: `send-browser-check.cjs` passed (validation before and by Java, review and edit moving nothing, confirm and receipt with focus on each step, print, a per-payment decline with the balance unchanged, a reply dropped after Java posted with the retry carrying the same key and exactly one ₦1,000 payment, an expired review, a saved recipient, recent transfers, the recipient's Money received receipt opened from the statement with the same reference, not found for others, 360/768/1440 px, no CSP report or other-origin request). `web-browser-check.cjs`, `transfer-browser-check.cjs` and `statement-browser-check.cjs` passed.

### 2026-12-24 · M5 slice 3 · Verify in the new pages

**Built.** `/preview/verify` shows the tier, a four-step progress bar and the current limits from Java, unread decision notices with Dismiss, and the next step with the same fixtures, wording and outcomes as the current page: a sample identity for Tier 1, a sample selfie or the on-device camera for Tier 2, a fictional address and a watermarked sample bill for Tier 3, then a waiting card that polls every four seconds for up to three minutes. Instant decisions mark their notices read, as the current page does. History lists every event with Lagos times. The camera component starts only on Start camera, stops after Take picture, when the page is hidden or left and when the step closes, keeps the picture in a canvas that is never read or sent, and erases it on submit. Only the fixture code is posted. If the camera is unavailable or refused, a sample selfie is selected. Finish setup and View limits on the dashboard and the send screen now open this page; Verification is in the desktop sidebar. WebPreview now sends `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, the same as the current customer pages (WebPreviewTests updated). No SQL or API change.

**Found and fixed.** The camera preview filled the whole card on desktop; it is now capped at 360 px.

**Evidence.** `.\mvnw.cmd -Ppostgres verify` passed 127 tests. `npm run check` passed (8 pages). With Command off (the simulated reviewer runs only then): `verify-web-browser-check.cjs` passed twice (Tier 1 rejection then approval from the dashboard's Finish setup, the camera not starting by itself, capture, camera off after capture, retake, Tier 2 with the picture gone, Tier 3 stale-bill rejection notice dismissed then approval, history, 7 request bodies with no image data, nothing in browser storage, denied-camera fallback and a dark-selfie rejection at 360 px, no policy violation). `web-browser-check.cjs`, `send-browser-check.cjs` (now finishing Tier 1 through the new page) and the current page's `verify-browser-check.cjs` passed.

### 2026-12-24 · Phase H · Account numbers, Send and Receive (local upgrade pending approval)

**Request.** Implement [the account-number specification](ZubeKobo-Account-Numbers.md) from the ChatGPT prompt, tailored to the project. The prompt forbade touching the persistent database, pushing or deploying without separate approval.

**Trace.** A registered wallet has a public reference (`finance.wallet.reference`, `ZK-` + 32 hex) beside internal UUIDs. The reference was used to resolve a recipient (`payments.create_intent`), to save one (`payments.add_beneficiary`), on the dashboard, and masked as `ZK-…1A2B` in reviews, receipts and statements (`payments.lines`). Saved recipients store the internal account, not the typed text. Decision: the reference stays internal and keeps working for the current pages; customer screens in the new pages use the account number; nothing existing is rewritten.

**Built.** [Finance V5](../services/core/src/main/resources/db/finance/V5__account_numbers.sql) and [payments V5](../services/core/src/main/resources/db/payments/V5__account_numbers.sql) as described in [document 05](05-Database.md#phase-h--account-numbers), plus `infra/account-number-grants.sql`, which skips itself until finance V5 exists. RegisteredProvisioning can stop chosen histories at an earlier version for upgrade fixtures. CustomerApi: `/me` returns `wallet.accountNumber`; transfer review and saving a recipient take exactly one of reference or account number (ten ASCII digits as a string; JSON numbers, spaces and other digit forms are 400); an unknown number is a neutral 404; `ZKNUM` is 503. OpenAPI 1.10.0 with an `AccountNumber` schema. New pages: the wallet card shows the grouped number with Copy (clean digits, confirmed only after success, selectable text when blocked), Send money and Receive money. Receive is a native dialog (a bottom sheet on phones) with the name, number, a QR code (`ZK1:NGN:` + digits) drawn locally as SVG by qrcode-generator 2.0.4, a simulation line, Copy and Share (system share sheet, cancel is silent, otherwise copies the simulated share text). Send takes a number typed or pasted with grouping, a saved recipient (shown with its number, unavailable ones disabled) or a scan: the camera starts on request, jsQR 1.4.0 reads frames on the device, only the exact format is accepted, a scan only fills the number. The review shows the saved nickname beside the resolved name, the masked number and a total. Receipts say Account. Both libraries are pinned, dependency-free, bundled through `transpilePackages` (Turbopack cannot create junctions on exFAT), and `npm audit` reports 0 vulnerabilities. `accountNumber.ts` has unit tests.

**Found and fixed.** Seven older tests counted finance migrations through one shared helper, plus two direct counts; they now expect finance V5 (an exact count change, no behaviour change). The upgrade test met the two-hash password limit, which callers retry. A collision test assumed rolled-back queue deletions persisted. Chrome checks: Windows Chrome has a real share sheet (now tested three ways with stand-ins), the Windows clipboard returns CRLF, an OpenAPI brace, and the signup limit between batches.

**Evidence.** `.\mvnw.cmd -Ppostgres verify` passed 132 tests with zero failures, including AccountNumberTests (an upgrade from finance and payments V4 with six real registrations and a saved recipient: 2 migrations, fingerprint of balances, references, grants, recipients and tiers unchanged, every wallet numbered once, second backfill 0, provisioning again a no-op; eight concurrent sign-ups and a duplicate request with one opening grant each; a forced collision giving `0000000042`; exhaustion leaving no profile, wallet or grant; an empty generator raising instead of retrying; superuser update, delete and truncate refused) and AccountNumbersHttpTests (₦20,000 by number: ₦80,000 and ₦120,000, a same-key replay with the original reference, one payment, two opposite lines summing to zero, one notification, both statements and the receipt showing the masked number, statements equal to balances; ten malformed inputs and a JSON number refused; self, unknown, the 30-lookup budget per customer and another customer unaffected; saving by number, by reference and the duplicate; a stable own number). `npm run check` passed with 8 unit tests. Throwaway rehearsal on 127.0.0.1:15432: provisioned with today's build (24 scripts, 28 migrations), real data from the statement and transfer checks, upgraded with the new build (8 scripts, 17 present, 2 migrations), snapshot identical, every wallet numbered, second backfill 0. Today's build then started against the upgraded database and its transfer check passed, and its new sign-ups were numbered by the trigger. On the new build: account-number, web, send (now by number, including an entry saved by reference), verify-web, statement, account, transfer, savings-loans, demo and the current-page verify checks passed. Final reconciliation over 28 customers: every wallet numbered once, no duplicates or orphans, every saved recipient numbered, ledger sum 0, no unbalanced payment. The throwaway database and the temporary worktree were removed. The bill and Command checks were not rerun: no bill or staff code changed, and the Command check needs a fresh owner enrollment. The local core was restarted on today's build from build/preH; the local database was not touched. Not pushed.

**Rollback.** UI and code: start today's build from build/preH (proven against the upgraded schema). Data: restore the automatic pre-upgrade backup into a separate volume. Numbers are never reissued.

**Pending.** Your approval for the local upgrade and for pushing. Transaction PIN is not part of this phase (no cosmetic PIN was added). Native app testing waits for Expo. Optional narration is not supported by the transfer API, so none is shown.

### 2026-12-24 · Phase H on the local machine

With the owner's approval the core was stopped and `Enable-CustomerAccounts.ps1` ran. The first attempt used output redirection (`*>`), which turns Docker's status line into a fatal error; it stopped before the backup and changed nothing. The rerun without redirection saved `C:\Users\User\ZubeKobo-backups\zubekobo-20261224-022559.dump`, then ran 8 scripts, found 17 present and applied 2 migrations, as rehearsed. Verification: 94 customers, 94 numbers, no wallet without one, no duplicates or malformed numbers, every saved recipient numbered, ledger sum 0, no unbalanced payment, a second backfill numbering 0. The core was restarted on the Phase H build with customers, bills and Command enabled. On the local database `account-number-browser-check.cjs` (including the QR round trip and ₦20,000 between two new accounts) and `transfer-browser-check.cjs` passed. `build/preH` keeps the previous build for rollback. Phase H and this record were pushed.

### 2026-12-24 · M5 slice 4 · Bills in the new pages

**Built.** `/preview/bills` uses the existing bill routes exactly: the meter catalogue, a server-held review showing the biller, meter, holder, address, fee and total with a simulation note and expiry, and **Confirm and pay** with one Idempotency-Key per confirmation, kept for **Retry safely** when no reply arrives. Outcomes come from Java and the Go simulator: a printable receipt with the simulated token ("It won't work on a real meter"), a pending card that says the money is on hold and updates every three seconds for up to three minutes, a provider failure saying the hold was released, and declines explained with the caller's limits. Today's allowance shows money on hold. Bill history opens each bill; `/preview/bills?id=` and Home's bill rows reopen one; someone else's bill is not found. Pay bills is now an in-app destination, shown only when the catalogue answers. No Java, SQL or API change.

**Found and fixed.** At 360 px a long one-line history name widened the whole column (grid and flex items keep their content width): the shell, the bills and send grids and their side columns now let children shrink, so truncation works. The token now breaks only at its hyphens. The background payment simulator had stopped: a `curl` probe offering TLS 1.2 was correctly refused (TLS 1.3 only), and the refusal line on stderr ended the PowerShell-redirected launcher. No bill was pending (12 paid, 4 released, 4 declined). The simulator now runs as `build/pay.exe` directly, without PowerShell redirection.

**Evidence.** `npm run check` passed (9 pages). On the local database with the real simulator, `bills-web-browser-check.cjs` passed twice on the final build (unverified state, holder and address in review, edit keeping the amount, a paid bill with a `SIM-…-NOT-VALID` token and ₦95,000.00 left, printing only the receipt, a failure with the balance unchanged, a ₦25,000.01 decline naming the ₦25,000.00 limit, ₦2,000.00 pending with available ₦93,000.00 then paid by itself and settled once, a reply dropped after Java paid with the same key twice and exactly one ₦700 bill, five history entries, reopening from history and Home, another customer refused, 360/768/1440 px, no CSP report). `send-browser-check.cjs` and `web-browser-check.cjs` passed after the layout change. The current page's `bill-browser-check.cjs` was not rerun: it starts and crashes its own simulator and nothing it covers changed.

### 2026-12-24 · M5 slice 5 · Savings and loans in the new pages

**Built.** `/preview/savings` lists open goals with the target date, progress (a native `<progress>`), what is saved and what is left, a total across goals, and per-goal Add, Withdraw and Close, plus a Start a goal form with an optional date. `/preview/loans` shows the Tier 2 gate with a link to Verification, a quote form (₦5,000–₦100,000, 1–6 months), the quote with what you receive, the ₦0.00 fee, the total and every Lagos-dated installment before **Accept**, then the active loan with the next repayment (overdue marked), the schedule with paid, due and upcoming states, and Repay with next-installment and everything shortcuts; past loans are counted. `useKeyedCall` keeps one Idempotency-Key per set of details until Java answers definitely, so pressing again after a lost reply repeats the same request. Savings and Loans are in-app destinations and the dashboard cards link to them. Only the statement and inbox still open the current wallet. No Java, SQL or API change.

**Evidence.** `npm run check` passed (11 pages). On the local database, `savings-loans-web-browser-check.cjs` passed on its first full run (loans gated at Tier 1, Tier 2 by sample, a dated goal at 20% with ₦80,000.00 to go and the daily allowance unchanged, a withdrawal to 15%, close refused, a deposit reply dropped after Java saved it with the same key on the second press and ₦1,000 saved once, the goal emptied and closed, a ₦30,000 three-month quote of three ₦10,000.00 installments, Not now moving nothing, acceptance once, a repayment reply dropped with the same key and ₦10,000 repaid once, overpayment refused, repayment to zero with one past loan, dashboard links, 360/768/1440 px, no CSP report). `web-browser-check.cjs` passed with its hand-off test moved to the statement, the last screen still in the current wallet.

### 2026-12-24 · M5 slice 6 · Statement, inbox and saved recipients

**Built.** `/preview/statement` lists every wallet movement newest first from the existing statement route, with group, text or amount search and date filters, Apply and Clear, Load more with the keyset cursor and a guard so only the latest request changes the list. Transfer rows open their receipt and bill rows their bill. Print statement fetches the period (chosen dates, or this month so far) and prints only a statement that shows the account number and says it is simulated and not official; Download CSV builds a spreadsheet-safe file (`csv.ts`, unit-tested) that starts with the simulation line, carries the account number and never the internal reference. `/preview/inbox` shows reminders and messages in plain words with a link to the right screen, unread marking, Mark as read and Mark all as read; the bell in every app screen now opens it. Send money gains Saved recipients: add by account number with a nickname (one Idempotency-Key until a definite answer), use and remove. OpenAPI 1.10.1 documents the period statement reply (`StatementPeriod`, `StatementLine`) so its types are generated. Every destination is now an in-app page; nothing in the new pages links to the current wallet. No Java or SQL change.

**Found and fixed.** At 360 px Mark as read squeezed the message into a narrow column; it now wraps below.

**Evidence.** `npm run check` passed (10 unit tests, 13 pages). On the local database with the real simulator, `statement-inbox-web-browser-check.cjs` passed twice (a recipient saved by number, the duplicate, own and unknown refused, ₦5,000 sent from the list, a real bill, three statement lines newest first, the transfer filter, a "5,000" search, an empty search, Clear, receipt and bill opened from rows, the printout alone with the account number and simulation line, a CSV with the simulation line, account number, `'=Ada Statement` neutralised, the transfer reference and no internal reference, the bell's unread count, marking read, Mark all as read, removal, 360/768/1440 px). `send-browser-check.cjs` passed, and `web-browser-check.cjs` passed with a completeness check that no link leads back to the current wallet. Load more was not exercised in Chrome (the test accounts have three lines); the cursor itself is covered by StatementInboxHttpTests.

### 2026-12-24 · M5 switch · The new pages at `/`

**Request.** Switch `/` to the new pages.

**Built.** WebPreview became [WebPages](../services/core/src/main/java/ng/zubekobo/core/WebPages.java): the export is served at the root, built without a base path. Its security chain (order 0, before the current pages' chain, whose policy has no `font-src`) matches only the export's own pages, read from its top-level `*.html` files at startup (12), plus `/_next/**`, `/brand/**` and `/preview/**`, so `/api`, `/health`, `/wallet.html`, `/command.html` and everything else keep their own handlers; other top-level names stay refused (403). `/preview` and `/preview/...` answer 301 to the same path and query at the root, validated so it can only stay on this origin. CustomerApi serves the previous page at `/classic` with its own policy; with `zubekobo.web.root` empty, `/` shows the previous page as before. The export check now fails on any leftover `/preview/`. Chrome checks: the M5 checks use the root, the current-page checks open `/classic`.

**Found and fixed.** The first local start failed: the new chain bean was called `customerPages`, the same name as a CustomerApi bean, and no test ran the new pages and customer accounts together. It is now `webPagesChain`, and WebSwitchHttpTests runs exactly that combination (new home at `/` with the fonts policy, the previous page at `/classic` with its own, the 301, the API, sign-up with an account number, readiness). A 403 for an unknown address is checked with a request, since Chrome does not navigate to an empty error page.

**Evidence.** `.\mvnw.cmd verify` passed 15 tests (WebPagesTests: root pages, assets, fonts, HEAD, the 404 page, redirects that stay on this origin, traversal, refused methods, unshadowed readiness) and `.\mvnw.cmd -Ppostgres verify` passed 134 with zero failures. `npm run check` passed (13 pages, no `/preview` left). On the local core: `/`, `/login`, `/dashboard`, `/classic`, `/wallet.html`, `/command.html` and `/health/ready` answer 200, `/preview/send` 301 to `/send`, `/nowhere` 403. Chrome, in five batches: web, send, account-number, bills, savings-loans, statement-inbox and verify-web at the root; account, transfer, demo (`core`), statement, savings-loans and verify at `/classic` (verify checks with Command off). All passed. The bill and Command checks were not rerun: neither page changed and both need special setup (their own simulator, a fresh owner enrollment).

### 2026-12-24 · Phase I · Transaction approval (local upgrade pending approval)

**Request.** Implement transaction approval from the ChatGPT prompt and [the specification](ZubeKobo-Transaction-Security.md), with the [acceptance tests](ZubeKobo-Security-Tests.md), on disposable fixtures only. No default PIN, fake OTP or permissive fallback. Server-verified WebAuthn with user verification required. Shield in observation mode. No paid AI. Native approval only if a React Native app exists (none does). Upgrade tested twice, with a rollback that closes unsafe write paths. Decisions from the owner: PIN set-up after re-entering the password (a documented deviation from an OTP flow), Forgot PIN as a staff-reviewed reset in Command (staff never see or set a PIN), `/classic` read-only, all phases now.

**Built.**
- **Database.** [Security V1](../services/core/src/main/resources/db/security/V1__transaction_approval.sql) adds its own schema and Flyway history: PIN verifiers (Argon2id over an HMAC-SHA256 pepper digest, only one current PIN), durable attempts (PENDING counts as a failure), locks (warning at 3, 15 minutes at 5, staff reset after the third lock in a day), freeze, five-minute password re-checks per session, recovery requests, passkeys, single-use two-minute challenges bound to the operation and its subject, session labels, an append-only event log that feeds the inbox, and append-only Shield observations. [Staff V4](../services/core/src/main/resources/db/staff/V4__security_review.sql) adds `SECURITY_REVIEW`. Infra: `security-roles.sql`, `security-grants.sql`, and `customer-app-grants.sql` no longer grants `zk_payments_writer` to `zk_customer_app`.
- **Role fence.** Money functions moved to a new `zk_customer_approved` role, which only this build's customer pool uses. An older build switches into `zk_customer_app`, so it cannot move money on an upgraded database and refuses to start with customers on.
- **Java.** [TransactionSecurity](../services/core/src/postgres/java/ng/zubekobo/core/TransactionSecurity.java) checks, in order: frozen, locked, set-up, proof present, then verifies the PIN or the passkey (webauthn4j 0.32.1: RP ID `localhost`, origin, challenge, signature, UV and UP required) and records the attempt. CustomerApi requires exactly one proof (`pin` or `passkey`) on transfer and bill confirmation, savings deposits and withdrawals, loan acceptance and repayment, saving a recipient and unfreeze. The Security Centre routes cover status, reauth, PIN create and change, recovery, freeze, unfreeze, sign out everywhere, ending a session, passkey options, registration and removal, and approval options. A missing pepper fails closed (503). Command: `GET /command/security` and recovery decisions with a fresh code, audited.
- **Contract.** OpenAPI documents the proof schemas, the codes and the security routes. The web types are regenerated.
- **Pages.** `Approve` (PIN, passkey, Forgot PIN?, plus each page's own way back: Edit details, Not now, or Check recent transfers after a lost reply), `PinInput` (six boxes that shrink to fit), the Security page, a shield in the header, and security alerts in the inbox in plain words. Command gained **PIN resets and security**. `/classic` explains it is read-only. `scripts/New-PinPepper.ps1` creates the pepper once.

**Found and fixed during verification.**
- The unfreeze panel showed "payments are frozen", so a frozen customer could not unfreeze from the page.
- At 360 px the header (shield, bell, Sign out) and the six PIN boxes overflowed. Sign out is now icon-only on phones, and the boxes shrink.
- The PIN box stole focus from the quote heading.
- The approval panel had replaced Edit details, Not now and, after a lost reply, Check recent transfers with a generic Cancel, which dropped the retry key.
- The inbox showed raw kinds such as `PIN_CREATED`.
- Command had API routes for resets but no screen.
- Checks had races: they read the previous attempt's message.
- The first full suite showed 14 failures, all from migration and inbox counts.
- Shield's array mapping was fixed with `array_append` and `array_to_string`.

**Evidence.**
- **Test suites.** `.\mvnw.cmd -Ppostgres verify` passed 143 tests with no failures. That includes TransactionSecurityHttpTests (9 tests, among them the new olderBuildsCustomerRoleCannotMoveMoney) and the recovery flow in CommandHttpTests. `.\mvnw.cmd verify` passed 15. `npm run check` passed: 10 unit tests, 14 pages.
- **Upgrade rehearsal.** A throwaway database on 127.0.0.1:15432 was provisioned by the previous build (25 scripts, 30 migrations), and that build's own send, savings-loans, bills and account-number checks created real data. The Phase I build then upgraded it: 10 scripts, 17 present, 2 migrations. All 58 existing tables were identical row for row. A second run gave 9 scripts, 18 present, 0 migrations, still identical.
- **Rollback rehearsal.** The previous build with customers on refused to start ("permission denied for schema payments"). With customers off it served only the demo: customer routes and `/classic` answered 403, and its demo check passed. Customer data was unchanged throughout.
- **Chrome on the upgraded database, final build.** Security-web, send, account-number, bills-web, savings-loans-web, statement-inbox-web, web, classic-readonly, account, core (demo), verify-web and verify all passed. The command check passed on a fresh throwaway install (27 scripts, 32 migrations), with a throwaway owner whose link was written to the scratchpad.
- **Leak checks.** No PIN, verifier or pepper in any core log. All Shield records are `OBSERVED`.
- **Not touched.** The local database and the local secrets folder were not touched, and nothing was pushed.

**Retired.** The classic transfer, statement, savings-loans and bill Chrome checks drove money flows that `/classic` no longer has. `classic-readonly-browser-check.cjs` and the new-page checks replace them. The provider crash-and-restart in Chrome was only in the retired bill check.

**Rollback.** See [Phase I in the PostgreSQL guide](../guides/POSTGRES.md#phase-i--transaction-approval-done-24-december-2026): run the previous build from `build/preI` with customers off, or restore the pre-upgrade backup into a new volume. Never run the previous build's setup script on the upgraded database.

**Pending.** Your approval for the local upgrade and the push. Passkeys on a physical device. Screen-reader testing. Phase 9 (native approval): there is no React Native app yet, so the API is ready (the same proofs) and the work waits for M8; no native control is shown anywhere.

### 2026-12-24 · Phase I on the local machine

With the owner's approval the core was stopped. `New-PinPepper.ps1` first stopped with git's "dubious ownership" error: this exFAT drive records no ownership, so git would not confirm that the pepper path is ignored, and the script failed closed. It ran with a per-session `safe.directory` setting, created the pepper, and a copy went to `%USERPROFILE%\ZubeKobo-backups`. `Enable-CustomerAccounts.ps1`, run without redirection, saved `zubekobo-20261224-075624.dump`, then ran 10 scripts, found 17 present and applied 2 migrations (staff V4, security V1), exactly as rehearsed. `-Staff Grant -Permission SECURITY_REVIEW` saved `zubekobo-20261224-075712.dump` and granted the permission, which ended the owner's session.

Verification: the old role has no money functions and the new role has them; 142 customers, every wallet numbered, 0 ledger issues; security history at V1 and staff at V4; the owner holds AUDIT_READ, OVERVIEW_READ, SECURITY_REVIEW and VERIFY_REVIEW. The core restarted on the Phase I build with customers, bills and Command; the pepper loaded with no warning. On the local database `send-browser-check.cjs` (PIN set-up, approvals, a lost reply paying once) and `classic-readonly-browser-check.cjs` passed. `build/preI` keeps the previous build for rollback (customers off only). Phase I and this record were pushed.

### 2026-12-24 · Chrome checks on the local database after Phase I

On the local database with the Phase I build, the real payment simulator, and the core restarted before each check for a fresh sign-up limit, all 12 Chrome checks passed: security-web (including passkeys at localhost with Chrome's virtual authenticator), send, account-number, bills-web, savings-loans-web, statement-inbox-web, web, classic-readonly, account, core (demo), and verify-web and verify with Command off. The command check was not run: it enrols a brand-new owner, and the local owner is already enrolled (it passed on a fresh throwaway install the same day). The runs added about 30 fictional customers and one pending test PIN-reset request in the Command queue.

### 2026-12-24 · Chrome checks repeated after the documentation update

After the documentation update (no code change), the same 12 Chrome checks passed again on the local database with the Phase I build, in the same way: security-web, send, account-number, bills-web, savings-loans-web, statement-inbox-web, web, classic-readonly, account, core (demo), and verify-web and verify with Command off. The command check was again not run locally because the owner is already enrolled. About 30 more fictional customers and one more pending test PIN reset were added.

### 2026-12-24 · M4 · Shield holds, AI explanations and insights (local upgrade pending approval)

**Request.** Start M4. The owner's decisions:
- Review should **hold** a payment, and Shield becomes a full risk assessment, not observe-only.
- Insights are activated fully.
- OpenRouter is live with the owner's key (a $2 limit on the key itself), economical, well under $1, using cheap but good models.

**Built.** Details and deviations are in [document 07](07-AI.md#implementation--m4-24-december-2026).
- **Python service.** `services/intelligence`: FastAPI on 127.0.0.1:8095 with HMAC-signed requests and no database access. It holds the frozen JSON model, the explanation checker and the spending ledger, with 33 tests. The synthetic experiment picked a depth-4 decision tree: 93% recall at 10 false alerts per 1,000 on test, 92% on unseen customers. *Deviation:* fewest false alerts among the models meeting the target, rather than the simplest.
- **Database.** Payments V6 (`transfer_hold`, `active_holds` counting holds, `settle_hold` posting once with the original claim). Security V2 (review cases, Shield decisions with scores, insight cache, risk facts, staff review functions). Grants that skip themselves until payments V6 exists.
- **Java.** `RiskEngine` (facts from earlier activity, model score, written rules, rules-only when the service is off). `RegisteredTransfers` holds instead of posting when the policy says REVIEW, and a retry returns the same hold. Customer routes for holds, cancel and insights. Command routes for the risk queue and decisions. `IntelligenceClient`, `RiskReviews` (explanations written once, never holding a database connection during an AI call) and `Insights`.
- **Pages.** A held step in Send money, held transfers on Security, the Insights page (stat tiles, ranked bars and a day chart with keyboard readout and table, colour checked with the dataviz validator), a Command section for held transfers, and inbox words for four new alerts.
- **Scripts and contract.** `New-IntelligenceKey.ps1`, `Start-Intelligence.ps1`, `risk-web-browser-check.cjs`, and a held-transfer release added to `command-browser-check.cjs`. OpenAPI 1.11.0.

**Found and fixed.**
- **Bugs:**
  - The insights month query was refused, because query strings were allowlisted per route; the first test only tried bad months.
  - A staff summary was written inside a database row callback during an AI call, which exhausted Command's small pool and stalled a Tier 3 decision. Rows are now read first.
  - `deepseek/deepseek-v4-flash` returned non-JSON and was dropped. Model answers in a code fence are accepted.
  - The Insights page had no main heading, Command showed rule codes raw, and the Command screen still said "Shield never blocks".
- **Test and setup changes:**
  - A held retry ignored the review: the same key with another review now gets 409.
  - A failed packaging step left a thin jar in target, so the Phase I build was rebuilt from its commit into `build/preM4`.
  - The concurrency test now pays a small first payment, so the large-first-payment rule does not hold the race.
  - The Phase I Shield test now expects decisions.
  - Migration counts were updated.

**Evidence.**
- **Test suites.** `.\mvnw.cmd -Ppostgres verify` passed 147 tests with no failures, including RiskShieldHttpTests: rules and model holds, reserved funds, idempotent retries, cancellation, a release posting once, a decided hold refused, the service down, and insights. `.\mvnw.cmd verify` passed 15, `Start-Intelligence.ps1 -Test` passed 33, and `npm run check` passed with 15 pages.
- **Upgrade rehearsal.** The throwaway database was provisioned by the Phase I build and filled with that build's own send, savings-loans, bills and Security Centre checks. The upgrade ran 9 scripts, found 18 present and applied 2 migrations. All 69 existing tables were identical; on Shield records the original columns were identical and the three new ones empty. A second run applied nothing.
- **Chrome on the upgraded database** with the intelligence service live: risk-web, security-web, send, account-number, bills-web, savings-loans-web, statement-inbox-web, web, classic-readonly, account, core (demo), verify-web and verify all passed. The command check (Tier 3, PIN reset and a held transfer released once) passed on a fresh install.
- **Rollback.** The Phase I build passed its own send and Security Centre checks on the M4 database, with the three open holds (₦63,000) still reserved and no ledger issues.
- **Live AI.** 6 setup calls plus 18 rehearsal calls (10 customer explanations, 4 staff summaries, 4 insights), all shown after checks, **$0.0017 in total**. No PIN, verifier or OpenRouter key in any log.
- **Not touched.** The local database and the local `.env` (still `AI_ENABLED=false`) were not changed, and nothing was pushed.

**Rollback.** Run `build/preM4` (proven on the M4 database), or restore the pre-upgrade backup into a new volume. Held transfers stay reserved until the M4 build returns.

**Pending.** Your approval for the local upgrade, for setting `AI_ENABLED=true` and for the push. Holds cover transfers only. Held transfers do not expire. The model is synthetic-only. No physical-device or screen-reader testing.

### 2026-12-24 · M4 on the local machine, and AI wording moved to the background

With the owner's approval the core was stopped. `New-IntelligenceKey.ps1` created the service key (with the per-session `safe.directory` setting this exFAT drive needs). `Enable-CustomerAccounts.ps1` saved `zubekobo-20261224-120753.dump`, then ran 9 scripts, found 18 present and applied 2 migrations (payments V6, security V2), as rehearsed. Verification: payments at V6 and security at V2, the old role still without money functions, the security owner allowed to settle holds, 187 customers, 0 ledger issues, and all 44 older Shield records untouched. Only the `AI_ENABLED` line of the root `.env` was changed, to `true`, and `.env` stays ignored. The intelligence service and the core (M4 build) were started, and Shield reported using the service.

**Found and fixed.** On the first local run of `risk-web-browser-check.cjs`, three customer explanations met slow OpenRouter answers (over 8 seconds, `NETWORK` in the ledger). The customer saw the template, as designed, but the page had waited for them. Two minutes later the same call took 2 seconds. Fix (`AiBackground`, `RiskReviews`, `Insights`): no request waits on the AI. Pages answer with the template marked `updating`, a background writer saves only checked AI text, failures retry on the next view within the caps, and the pages and Command refresh a few times. OpenAPI documents `updating`, and RiskShieldHttpTests checks the immediate template and the later AI text.

**Evidence.** `.\mvnw.cmd -Ppostgres verify` passed 147 tests with no failures, and `npm run check` passed with 15 pages. On the local database `risk-web-browser-check.cjs` and `send-browser-check.cjs` passed. The second run's background calls took 0.8–1.5 seconds and every answer was shown; review cases and insights saved AI text. Local live spend so far is $0.0009, all within the caps; the three timed-out calls are counted at their worst case. Two open test holds remain in the Command queue. `build/preM4` keeps the previous build for rollback. M4 and this record were pushed.

### 2026-12-24 · M6 started · scans and the release register

**Request.** Start M6 (release checks): inventory T01–T27, close the highest-risk gap first, and verify scans, dependencies, rollback, budgets and memory, with no provisioning or publishing.

**Built.** [docs/M6-Release-Checks.md](M6-Release-Checks.md), a register of release blockers, scan results with actions, the T01–T27 status with evidence and gaps, the operations checks and the next steps. The scanners run from an ignored tools folder (`build/m6-tools`), so no project dependency changed for them.

**Found and fixed.**
- **Python service.** `pip-audit` found 5 Starlette 0.52.1 advisories (PYSEC-2026-161, -248, -249, -2280, -2281), including the request URL being rebuilt from an unvalidated Host header or path. The service's HMAC signed `request.url.path`. Exposure was low (loopback only, signed requests, no forms or static files). Fix: FastAPI 0.168.4 with Starlette 1.11.2, relocked, and the signature now covers `scope["path"]`. A new test proves a forged Host header cannot move a signature to another route.
- **Java core.** The OSV query over all 148 Maven artifacts found CVE-2026-118028 in embedded Tomcat 11.0.27: critical, but RewriteValve only, which is unused here. Fix: `tomcat.version` 11.0.30 in `pom.xml`.
- **Re-scans:** pip-audit and OSV report no known vulnerabilities.

**Evidence.**
- npm audit found 0 vulnerabilities in 154 packages; govulncheck found none.
- Bandit and Semgrep findings are recorded as false positives with reasons: `random` in the synthetic experiment, and test code concatenating fixed names.
- Gitleaks passes; Python tests pass (34).
- The inventory corrected one assumption: T09's 100-times races already exist.

**Open.** First is T10, the load measurement (N03: 20 users, 5 minutes, p95 under 750 ms, under 1% errors), which has never been measured. Then a restore drill, ZAP, a screen-reader pass, the lab re-run, the connected scenario and a hosting write-up.

### 2026-12-24 · M6 · T10 load measurement, and busy PIN checks no longer count as wrong PINs

**Found before running anything.** PIN approvals shared the two-slot Argon2 limiter, which refuses a third caller at once, and the approval recorded that "busy" refusal as a FAILED attempt. Under load, a customer typing the right PIN could be warned, then locked out; anyone who kept the hasher busy could lock others out. Fix (`PasswordWork.hold`, `TransactionSecurity.approve`): a PIN approval waits up to 3 seconds for one slot and holds it from recording the attempt to finishing it. A busy server answers 503 "retry" before anything is recorded. Ordinary password work still never queues. Test: `aBusyPinCheckerNeverCountsAsAWrongPinAndShortBurstsWait` (six busy refusals record nothing and never lock; a slot freed within the wait lets the approval through). PasswordWorkTests still pass.

**Measured.** k6 v2.4.0 (portable, checksum-verified) against a throwaway database with 40 fictional customers created through the real API (`scripts/perf/fixtures.cjs`). Each run: a 30-second warm-up, then 20 users for 5 minutes, with a 1-second pause per transfer (`scripts/perf/transfers.js`, `scripts/perf/demo-transfers.js`).
- **Demo internal transfer (N03's subject): passes.** p95 333 ms, 0% errors, 18 a second.
- **Registered transfer (review, PIN approval, Shield, posting) at 20 users:** p95 3.06 s and 1.93% errors, all "busy, retry"; 8.4 a second.
- **At 10 users:** 0% errors, p95 955 ms.
- **Unloaded:** confirm median 182 ms, of which the PIN hash is 65 ms by design.

The laptop has 4 cores shared by the database (95% average), the core (1.1 cores), the AI service and k6. Correctness: 5,033 transfers posted, `ledger_issue` 0, money conserved and 0 failed PIN attempts. Cold start was 22.8 s and the core used 380–670 MB.

**Found in the tooling.** k6 empties cookie jars every iteration by default, so the first demo run failed with 401 from the second request on; the script now sets `noCookiesReset`. The demo only supports Ada to Emeka (Emeka to Ada is a designed 404).

**Decision pending.** A separate target for registered transfers (for example p95 under 1.5 s at 10 users), optimisation of the confirmation's database round trips, or a re-measurement on hosting with more cores. Details are in the [register](M6-Release-Checks.md#t10--load-measurement--24-december-2026).

### 2026-12-24 · M6 · separate performance target for registered transfers (N03a)

**Decision by the owner.** A separate target rather than optimising or waiting for hosting. [Document 02](02-SRS.md) now has N03a: a registered transfer with PIN approval, Shield and posting, at 10 users for five minutes with a one-second pause, must have p95 under 1.5 s and under 1% unexpected errors, a clean ledger, and no busy refusal counted as a wrong PIN. The PIN hash is a security floor that is never weakened for time. N03 keeps its meaning for the demo's internal transfer.

**Result against it.** The 10-user run of 24 December passes: p95 955 ms, 0% errors, 6.8 transfers a second. The 20-user run (p95 3.06 s, 1.93% "busy, retry") is recorded as a stress result. `scripts/perf/transfers.js` now defaults to 10 users and a 1,500 ms threshold (`VUS` and `TARGET_MS` override them). The [register](M6-Release-Checks.md) marks T10 Pass for this local setup, to be re-measured on any hosting.

### 2026-12-24 · M6 · restore drill, and backups now carry their role definitions

**Drill, on throwaway databases only.** The live database was read, never written: a role export with `--no-role-passwords` and a fresh `pg_dump`.
- **Fresh backup:** the roles and then the dump went into a new PostgreSQL 17 cluster. It restored in 7.7 s and matched the live per-table fingerprints in **all 94 tables**. Ledger issues 0, migration histories equal, no application function owned by a superuser, the Phase I fence intact.
- **App on the restored copy:** with throwaway login passwords and the real pepper and AI key from the config tree, the core started and `send-browser-check` and `core-browser-check` passed, with ledger issues still 0.
- **Pre-M4 backup** (`zubekobo-20261224-120753.dump`): restored to payments V5, security V1 and 187 customers, then upgraded with the M4 build exactly as the live upgrade did (9 scripts, 18 present, 2 migrations).

**Found and fixed.**
- **Backups held no roles, so they could not be restored as documented.** Without roles, `pg_restore` either fails or leaves every object owned by the superuser, which would make the security-definer functions run as superuser. `Enable-CustomerAccounts.ps1` now saves `<backup>.roles.sql` (`pg_dumpall --roles-only --no-role-passwords`) beside each dump. Today's role file is saved as `zubekobo-20261224-roles.sql` for the older backups. The commands were checked under PowerShell's strict error mode: 34 roles, no passwords.
- **The new drill script nearly gave false confidence.** `scripts/Test-Restore.ps1` restores any backup into a throwaway container on 15433, checks it and removes it. The first version printed "passed" with an empty report on a pre-Phase-I backup (its version query named a missing schema). It now fails on any query error and reads only the migration histories that exist.
- **Results:** both of today's oldest and newest backups pass, and a half-truncated dump is refused.
- **PowerShell pitfall:** tools' error output is merged inside the container, because PowerShell's strict mode treats any stderr line as fatal.

**Docs.** The [PostgreSQL guide](../guides/POSTGRES.md#restore-a-backup-rehearsed-24-december-2026) now has the step-by-step restore, replacing the earlier one-line description.

### 2026-12-24 · M6 · ZAP baseline, canary redaction check and three fixes

**Run, on a throwaway app only.** ZAP 2.17.1 (`zaproxy/zap-stable`, digest recorded in the [register](M6-Release-Checks.md#zap-baseline--24-december-2026)) ran its baseline from Docker against a fresh PostgreSQL 17 container provisioned by the current build, with the core on 127.0.0.1:8080. The local core was stopped during the scans and the local database was not touched. Targets: `/`, `/command.html` and `/classic`, with the traditional and AJAX spiders and the passive and alpha rules.

**Fixed.**
- **Passwords in a URL without JavaScript.** The forms had no `method`, so ZAP's crawler (which runs no scripts) sent `/login?password=…`. Browsers already refuse this because of `form-action 'none'`. Every form in `web/src`, `/classic`, the demo wallet and Command now says `method="post"`, and the server refuses that POST.
- **Cross-origin isolation.** `WebPages.ISOLATION` adds COOP `same-origin`, COEP `require-corp` and CORP `same-origin` to the new-page, customer-page, Command-page and wallet chains.
- **Sessions from refused writes.** The second run showed an anonymous POST to `/wallet.html`, `/command.html`, `/classic` or an unknown path received a `JSESSIONID`: Spring's default CSRF filter stored a token in a new session before refusing. Those GET-only chains and the catch-all no longer keep CSRF tokens. The API chains are unchanged.

**Final run:** 0 failures, 65 passes, 6 informational or false-positive warnings on both targets, each explained in the register. Sanitized reports are in [docs/evidence/m6-zap](evidence/m6-zap).

**Canary redaction check.** Seven unique markers (password, wrong password, PIN, session cookie, CSRF token, query value, bearer value) went through registration, sign-in, re-authentication and PIN setup. None appeared in the core logs, the PostgreSQL log, a full `pg_dump` or the ZAP reports.

**Tests.** 150 PostgreSQL-profile tests (new: `everyPageIsIsolatedFromOtherOrigins`, `aRefusedPageWriteCreatesNoSession`) and 15 default tests pass; `npm run check` passes. One full run had a single lock timeout in `racesTwoBeneficiariesOnIndependentConnectionsOneHundredTimes` while the scan, a throwaway core and test containers shared the laptop; it passed 14/14 twice alone and in the next full run. The transfer's 2-second lock wait is deliberate.

**Pitfalls.** ZAP once hung on its own add-on update check; pass `-config start.checkAddonUpdates=false`. ZAP refuses `-silent` together with `-a`.

### 2026-12-24 · Story v2 · public homepage and typed fictional Verify

**Source.** The owner's brief in [docs/story](story/ZubeKobo-Story-Verify-v2.md), with the standalone [HTML preview](story/ZubeKobo-Homepage-v2.html) as art direction only. The preview was not pasted into the app: it has no login, camera or state, and its dialog and outcome buttons were not shipped.

**Homepage (integrated, `web/src/pages/index.tsx`, `components/home/*`).**
- **Header:** six section links (a disclosure called Explore below 1280 px), with Sign in and Create account always visible (they wrap to a second row on narrow phones), or Go to dashboard for a signed-in visitor (`useSignedIn`, a plain `/me` read that renews nothing).
- **Hero:** a CSS perspective phone (no WebGL) showing an example ₦65,000, two floating updates that become a caption below 420 px, and reduced motion keeping it flat. The actions are Create account, Try demo (`/wallet.html`), Follow a payday and Sign in.
- **Story:** five keyboard-selectable moments computed in `lib/story.ts` (100k → 90k → 65k → 45k with 20k held → 65k), with an "All five moments" list as the static fallback.
- **Sections:** six product cards with real routes; a prewritten Insights example with labelled bars and a matching table (no AI call); Shield showing available separately from held; Verify tier cards from the policy with an in-page practice walkthrough that sends nothing; a closing call to action; common questions (fictional funds, holds, limits, camera and practice data) and How it works.
- **Footer:** deep emerald with the inverse mark, lime headings, grouped real links, © year and Back to top.
- **Removed:** the old SampleWallet, PaydayStory and `lib/sample.ts`.

**Signed-in screens (copy only, navigation unchanged).**
- **Dashboard:** "Available now", with Set aside (open goals), Held for review (Shield holds) and On hold for pending bills shown separately and each counted once; "Your account number is ready. Finish Tier 1 to send." before Tier 1.
- **Other screens:** Send "Check the name before you send."; Receive "Share your number or QR."; pending bills "We’re waiting for confirmation. Don’t pay again."; each savings goal "₦… to go for <goal>."; loan quotes "See every repayment before you decide."; Statement and Inbox "follow each payment from review to receipt"; Insights "What changed since last month?" with the no-comparison case; Security "Choose how you approve payments."; held transfers "Your recipient hasn’t been paid. This amount is reserved…"; Command "Reserved funds awaiting review".

**Typed Verify (integrated).**
- **Path choice:** every tier starts with an explicit choice, **Enter fictional details** (first) or **Use a sample**. The typed form has constrained fields, exact correction guidance (`lib/practice.ts`), the existing camera step or sample portraits at Tier 2, and a watermarked practice bill drawn in the page at Tier 3. A review step masks the codes and offers Edit. Drafts live only in component memory and are discarded on Back, on submit, on leaving and on reload.
- **Server:** Java (`VerifyService.typedCodes`) re-checks the formats, refuses long digit runs as `REAL_ID_REFUSED`, maps the entry to an allowlisted code from [verify V5](../services/core/src/main/resources/db/verify/V5__typed_practice_entry.sql) and keeps nothing raw. Codes ending in 0000 and portrait B practise the rejection paths. Tier 3 still goes to Command review or the labelled simulated reviewer.
- **Contract:** OpenAPI 1.12.0 adds the `practice` object, and the web types were regenerated. [KYC.md](KYC.md) records the reconciliation with its earlier "no free-form input" rule.

**Evidence, all on throwaway databases.**
- **Java:** 155 PostgreSQL-profile tests (new TypedVerifyHttpTests: all eight typed/sample sequences reach Tier 3, server-side formats naming only the field, 0000 and portrait B rejections that never raise limits, the five-a-day cap, replay and key conflict, one open case, the exact cap allowed and one kobo above refused at every tier, and a sentinel searched across every table of every schema). CommandHttpTests adds a typed Tier 3 rejected by staff, labelled in the queue with no typed value. 153 passed in the full run; the two migration-count assertions (34→35, 31→32) were updated for V5 and passed on rerun. Default suite 15/0. `npm run check` with 14 unit tests (new `story.test.ts`).
- **Chrome:** `story-verify-browser-check.cjs` passed (homepage at 320–1440 px, account entry outside the menu, every link, no-script, reduced motion, 200% zoom, sign-up to onboarding, Go to dashboard, login error, sign out and Back, typed Verify through Tier 3, privacy). With Command off, these passed: verify-web, web, send, savings-loans, statement-inbox, security-web, account, account-number, core, classic-readonly and bills. With Command on: command and risk-web, the latter run against an AI-off intelligence instance (the spending ledger was unchanged at 16 calls). Eight older checks were updated for the path choice, plus the font and motion assertions on the new homepage.

**Found and fixed while testing.** The lime insights card covered the phone's amounts on desktop, so the phone content was reordered. The narrow-screen caption sat on the light glow, so it got a dark backing. The phone clipped at 768 px, so it now scales there. The Verify descriptions still said "sample" only, so they were reworded for both paths.

**Not done.**
- **Unverified:** a physical-device camera, a screen-reader pass and a human usability study.
- **One-off flake:** one command-check run failed once in its classic-page section before enrolment and did not recur in later runs.

### 2026-12-24 · Story v2 on the local machine

With the owner's approval, `Enable-CustomerAccounts.ps1` saved `zubekobo-20261224-191539.dump` and its role file, then applied verify V5 with the tested build (the jar's SHA-256 matched the one that passed the throwaway checks): 9 scripts run, 18 present, 1 migration. After it: 10 typed fixtures, verify at V5, `payments.ledger_issue` empty, 198 customers with their tiers unchanged (88 Unverified, 66 Tier 1, 26 Tier 2, 18 Tier 3). The local core runs the new build with the new pages; the homepage, the 401 for an anonymous Verify read and the isolation headers were checked without creating any account.


### 2026-12-24 · Documentation sweep after Story v2

A check of every guide against what shipped found two gaps, now closed. [web/README.md](../web/README.md) still described the removed sample wallet, payday story and `sample.ts`; it now lists the homepage sections, `VerifyTyped`, `story.ts`, `practice.ts`, `useSignedIn`, the wider unit tests and the story check. [POSTGRES.md](../guides/POSTGRES.md) gained a Story v2 upgrade record with a read-only verification query (run on the local database: verify V5, 10 typed fixtures, 0 ledger issues). [PRODUCT.md](../guides/PRODUCT.md) notes the new homepage and typed Verify. No code or data changed.

### 2026-12-24 · M8.0–M8.1 · Expo Go preview of the payday story

**Request.** The owner's M8 kit ([01](m8-claude/01-Claude-Code.md), [02](m8-claude/02-Windows-Start.md), [03](m8-claude/03-Design-and-Tests.md)): build M8.0 and M8.1 with React Native, Expo and TypeScript, preserve the web app, backend, database, security and brand, and guide a first run on a physical Android phone with Expo Go. M8 starts ahead of the optional M7 with the owner's approval; M6 stays open. [Mobile.md](Mobile.md) had said not to build the app yet, so its header now records the approval.

**Setup.** Node 24.18.0 and npm 11.5.2 were already installed; no root package.json or workspace exists, so mobile/ is its own npm project beside web/ in the same repository. npm listed Expo SDK 58 (expo 58.1.5) as the current stable release, with 59 a pre-release, so the app uses `create-expo-app` with the `default@sdk-58` template (Expo Router, React Native 0.88.2, React 19.3, TypeScript 6). The template created an empty `mobile/.git`, a Claude plugin setting, VS Code save actions, an MIT licence file, an AGENTS.md recommending paid cloud builds and starter screens; all were removed before any commit, and the useful Expo rules moved into [mobile/CLAUDE.md](../mobile/CLAUDE.md). Unused template packages (Expo UI, glass effect, symbols, device, web browser, image, gesture handler, Reanimated, worklets) were removed; react-native-svg 15.16.0 (SDK-matched) and the three `@expo-google-fonts` families were added. The first `npm install` failed after 24 minutes on a network reset (react-native's archive alone took 19 minutes); the cached retry took 17 minutes.

**Built (mobile/).**
- **Journey:** Welcome (ZK mark, "Every kobo accounted for.", **Explore a payday**, "Sample funds. No real money moves.") and five tabs: Home, Payments, Savings, Insights and Profile. The receipt and the read-only Shield walkthrough sit above the tabs, so Back returns to where you came from; Back from a tab returns to Home, then Welcome.
- **State:** one pure reducer (`src/fixtures/preview.ts`) behind one provider. **Preview hold** reserves ₦20,000 once (₦45,000 available, ₦20,000 held, ₦25,000 saved); duplicate taps change nothing; **Cancel hold** restores ₦65,000; Hide masks amounts and the account number in text and TalkBack labels; loading, empty and error states and Retry (development builds only); Exit and every new **Explore** reset it.
- **Brand and access:** brand tokens, the ZK mark drawn from its SVG paths, icon, adaptive icon and splash rendered from the same paths with local Chrome, the web app's stroke icons, bundled fonts (only the six weights used), integer kobo formatted by hand, 48 dp targets, naira read in words, font scaling with a tab bar that grows with it, reduced motion and safe areas.

**Evidence (no phone yet).**
- **Checks:** `npm run check` (both type checks, 13 unit tests, lint, `expo install --check`) passed; `expo-doctor` 20/20.
- **Android:** `expo export --platform android` produced one 2.8 MB Hermes bundle; Metro in Expo Go mode served the Android manifest (SDK 58.0.0) and bundled 1,461 modules for Android.
- **Layout review:** a Playwright run through the web export at 412 × 915 and 360 × 740 passed every assertion in the acceptance log that a browser can check, with no request leaving the local server. The development states passed against live Metro and are absent from the production export. This is not phone evidence.
- **Repository:** no nested Git repository; nothing outside mobile/ and the docs changed. `npm audit` reports 7 transitive advisories in Expo build tooling and react-native-svg's unused SVG-text parser, with only a forced SDK change offered; recorded as accepted for the fixture-only preview.

**Found and fixed while testing.** The tab bar's fixed height clipped its labels, so it now sizes itself from the text scale and the bottom inset. react-native-svg passed accessibility props through to the DOM on web, so the mark and icons now carry them on a wrapping view, and hiding uses React Native's cross-platform `aria-hidden`.

**Not done.**
- **Phone:** every check in the [acceptance log](Mobile.md#acceptance-log) is untested on a phone. The Windows Wi-Fi profile is Public, which usually blocks Expo Go; the [installation guide](../guides/INSTALLATION.md#m8-mobile-preview-expo-go) explains the Private-network step, which is the owner's choice.
- **Builds:** no standalone build, so the icon and splash are configured but unseen. No iOS work.
- **Scope:** M8.2 has not started. The USB-to-loopback proposal and the native authentication considerations are in [Mobile.md](Mobile.md#proposal-the-phone-talking-to-the-local-spring-service-over-usb-later).

### 2026-12-24 · M8.1 · first run on the owner's Android phone

The owner opened the M8.1 preview (revision 51ef2d8) in Expo Go on their Android phone over Wi-Fi and sent screenshots of Home, Payments, Savings, Insights and Profile. Compared with the [acceptance log](Mobile.md#acceptance-log): the figures are right (₦65,000.00 available, ₦25,000.00 saved, Tier 1, the account number, the 25% goal and allocation), all five tabs open, nothing is clipped at normal text size and the development controls appear in Expo Go. No app defect was seen, so nothing was changed. Expo Go's own floating tools button covers a little content; it is not part of the app. Still to check on the phone: Welcome and Back, Hide with TalkBack, the hold and cancel with rapid taps, the screen states and Exit, large text, and screenshots of Welcome and a held transfer. The phone model and Expo Go version are still to be recorded.

### 2026-12-24 · M8.1 · full phone run and a large-text fix

The owner completed the phone checks on a Samsung Galaxy Note 10+ 5G (Android 12, Expo Go SDK 58.0.0) and sent screenshots. Passed: Welcome, all five tabs, ₦65,000 and ₦25,000, Hide, Preview hold (₦45,000 / ₦20,000 / ₦25,000 with the second hold blocked) and Cancel back to ₦65,000, and the four requested screenshots; the owner reported the screen states, Retry and Exit working. TalkBack was not tried.

**Found at the largest font size and fixed.** Welcome did not scroll (the mark slid under the status bar, the lead text sat behind the button and "accounted" split); the two-column Home shortcuts and the activity rows split words and amounts; tab labels were cut ("Pay…"). Welcome now scrolls; a `useLargeText` hook (font scale 1.3 or more) switches the shortcuts to one column and moves activity amounts under their descriptions; `AppText` caps only the display and title sizes (1.3× and 1.5×); tab labels grow to 1.3× and then shrink to fit, and the tab bar height follows. Body text still scales fully. `npm run check`, the Android export and the phone-size layout review passed again at normal size. A phone retest at the largest font size is still needed, and the [acceptance log](Mobile.md#acceptance-log) says so.

### 2026-12-25 · M8.2 · practice Create account and Sign in

**Request.** "Start M8.2", following the [plan](Mobile.md#plan-for-m82-and-m83-proposed-25-december-2026).

**Built (mobile only).** `src/lib/auth`: `types.ts` (the `AuthClient` interface, the session and the API's failure kinds), `rules.ts` (field checks mirroring `Registration` and login, and the web app's wording), `practice.ts` (the practice client: no network, no storage, display names in memory, development outcomes), `AuthProvider.tsx` (session in memory; one module-level practice client) and `navigation.ts` (signed-in wallet as the only screen; return to Welcome or the session-ended screen). New screens Create account, Sign in and Session ended; `Field` (hidden password with Show, autofill hints, spoken errors) and `Checkbox`; Welcome, Home and Profile updated. Development-only Practice outcome picker and Simulate the session ending.

**Evidence.** `npm run check` (20 unit tests, 7 new), the Android export, and the browser layout review in production and development builds, as recorded in [Mobile.md](Mobile.md#m82--practice-sign-in-built-25-december-2026). React Compiler's lint refused a ref read inside a client factory, so the practice client became a module-level singleton. After a refused attempt the message was off screen above the form, so it moved beside the button.

**Not done.** The M8.2 phone run, the M8.1 large-text retest and TalkBack. No backend, contract or database change; M8.3 still needs the owner's decisions on the native prefix and token lifetimes, and approval to install Android platform tools.

### 2026-12-25 · M8.3 · app sign-in in Java, devices and connected mode

**Decisions.** The owner approved `/api/v1/app`, 15-minute access tokens, 30-day single-use refresh tokens and adding Android platform tools.

**Platform tools.** r37.0.4 for Windows downloaded from Google and checked against the SHA-1 in Google's repository index, unpacked into `build\android-tools` (ignored; nothing system-wide). `adb version` reports 37.0.4. Installation guide updated.

**Java.** `NativeApi` (new) on its own chain; `CustomerApi` refuses any `Authorization` header and shares its password check, profile read, limits and session labels with the app routes. Identity V7 and `infra/native-session-grants.sql` (added to provisioning after the session grants). Design: an app access token is an ordinary login session linked to a device, so existing reads and controls need no change; a trigger ends a device when any of its sessions is revoked, so a refresh token cannot outlive a Security Centre revocation; refresh tokens carry `auth_version`, so password changes and "sign out everywhere" end them; lock order customer → device → token.

**App.** Native client, secure token store, provider choosing the client from `EXPO_PUBLIC_ZUBEKOBO_API` (loopback only) and restoring a stored sign-in behind the splash, connected Welcome, Sign in, Home wallet and Profile device list, and the session-ended path for reads. Generated API types. React Compiler's lint refused a ref written during render, so connected loaders became module-level functions.

**Evidence.** As listed in [Mobile.md](Mobile.md#m83--app-sign-in-in-java-and-connected-mode-built-25-december-2026-on-your-database-the-same-day): NativeAppHttpTests 9/9; PostgreSQL suite 164 (15 identity-count assertions updated from 6 to 7 migrations, then passing); default 15; web check; mobile check with 28 unit tests; Android exports in both modes; practice journey in Chrome.

**Not done.** Identity V7 on the local database (needs approval and a backup) and therefore any connected phone run; app registration; connected activity, savings and insights; per-device limits; money (M8.4).

### 2026-12-25 · M8.3 on the local machine

With the owner's approval: the running core was stopped and its build kept in `build/preM83`; `Enable-CustomerAccounts.ps1` saved `zubekobo-20261225-010757.dump` and its role file, then applied identity V7 with the M8.3 build (10 scripts run, 18 present, 1 migration). Verified: identity at V7, no devices, `payments.ledger_issue` empty, 198 customers, execute grants on the new functions. The core restarted on the M8.3 build with customers, bills, Command and `--zubekobo.app.enabled=true`. Read-only smoke checks only (no account created): app routes 401 without a valid token and 403 with a cookie, a bearer token refused on `/customer/me`, the homepage 200.

### 2026-12-25 · M8.3 · first connected run on the phone, and a navigation warning fixed

The owner ran connected mode on the Galaxy Note 10+ over USB (`adb devices` listed the phone; ports 8080 and 8081 reversed) and signed in with their web account: Home showed their display name, Tier 3, the available balance, the amount left to send today and the account number from the local core. After signing in, Expo showed a development-only warning, "The action 'POP_TO_TOP' was not handled by any navigator". Cause: the Welcome screen, still mounted under Sign in, also called `enterWallet()` when the session changed, so the second `dismissAll()` had nothing to pop. Fix: Welcome remembers whether a session existed when it first rendered (a sign-in restored at launch) and redirects only then. `npm run check` and the development journey in Chrome pass with no navigation warning, and the owner's retest on the phone confirmed the warning is gone.

### 2026-12-25 · M8.3 · real activity, savings and insights in the app

**Request.** "Bring my real activity, savings and insights into the app."

**Built.** `GET /app/statement`, `/app/savings` and `/app/insights` in `NativeApi`, calling new shared `CustomerApi` methods (`statementFor`, `goalsFor`, `insightsFor`) that the web routes now also use, so parameters are checked once; query strings allowed only on those two app routes. OpenAPI 1.14.0 with the statement page extracted as `StatementPage`; web and mobile types regenerated. In the app: `lib/records.ts` (statement line words, icons and Lagos time; months), `ConnectedActivity`, `ConnectedSavings`, `ConnectedInsights`, the connected branches of Home, Payments (now titled Activity), Savings and Insights, and icon paths moved to `iconNames.ts` so plain TypeScript can use them. The spoken label for a line that did not post now says "not moved".

**Evidence.** NativeAppHttpTests 10/10 (the new test compares the app's JSON with the web's after a goal and a deposit), PostgreSQL suite 165/0, web check, mobile check with 33 unit tests, Android export, practice journey. Two of my test expectations were wrong at first (a deposit answers 201; `/app/statement` was the old example of an unknown route) and were corrected. The local core was rebuilt and restarted with the same settings; no database change.

**Not done.** The phone run of the connected records; app registration; money actions (M8.4).

### 2026-12-25 · M8.4 · transfers and bills from the phone with the PIN

**Request.** "Yes, start M8.4 money actions with the PIN."

**Decisions (mine, recorded for the owner).** PIN approval only on the phone (passkeys are origin-bound); PIN set-up, change, reset, freeze and unfreeze stay on the web; transfers by account number and electricity bills only; saved recipients read-only. Details in [Mobile.md](Mobile.md#m84--money-with-the-pin-built-25-december-2026).

**Built.** `CustomerApi` now exposes `reviewTransferFor`, `confirmTransferFor`, `billersFor`, `reviewBillFor`, `confirmBillFor`, `billFor` and `recipientsFor`, called by both its own routes and seven new `NativeApi` routes, so approval, Shield, limits and the ledger run the same code for web and app. App confirmations take exactly `{"pin"}` and one Idempotency-Key. Side effect for both: the key's format and whether bills are on are checked before the PIN, so neither can cost an attempt. `NativeApi` also maps an expired review (422 `INTENT_EXPIRED`). OpenAPI 1.15.0 with shared request and response schemas extracted; web and mobile types regenerated. In the app: `lib/pay.ts` (amount parsing, account numbers, refusal and decline wording, `readConfirm`, the stored reminder and key format), `lib/pending.ts` (secure-storage reminder, `expo-crypto` keys), `lib/usePayment.ts` (the shared confirmation flow), `PinApproval` (PIN field with screenshots blocked via `expo-screen-capture`), `PendingReminder`, `SendScreen`, `BillsScreen`, routes `/send` and `/bills`, and Send money and Pay bills on Home and Activity. `NativeAuth.post` returns status 0 for a lost reply or a 30-second timeout and never guesses.

**Evidence.** NativeMoneyHttpTests 4/4 (new) and NativeAppHttpTests 10/10 on throwaway databases; PostgreSQL suite 169/0; web check; mobile check with 43 unit tests; Android export (2.9 MB); practice journey in Chrome at two sizes with no outside requests. Two new mobile packages from Expo's SDK 58 set: `expo-crypto` ~58.0.9 and `expo-screen-capture` ~58.0.6 (both bundled in Expo Go). No database change.

**On the local machine.** The core was restarted on the M8.4 build with the same settings (no database change); read-only checks: the new routes answer 401 without a token and 403 with a cookie, the homepage 200.

**Not done.** No payment made from a phone yet; savings, loans and saving recipients in the app; biometric unlock; push; app registration; per-device limits.

### 2026-12-25 · M8.5–M8.6 · the whole website on the phone, and phone features

**Request.** "I want everything that works on the web app to also work on the mobile app, if all are okay and ideal", with ChatGPT research on navigation, Home and phone features, free technology only.

**Built.** Java: `CustomerApi.APP_TOKEN` (a request attribute set only by `NativeApi` after `identity.session_actor` accepts the bearer token) makes `token()` and `authorizedWrite()` return the phone's session, and `approve()` refuse passkey proofs for it; 34 `NativeApi` routes delegate to the existing web handlers (Verify, payments, bills list, savings, loans, holds, statement period, recipients, inbox, Security Centre without passkeys); `registerFromApp` reuses `CustomerSignup` without the browser proof. OpenAPI 1.16.0 generates the app paths from their `/customer` twins. App: native registration, `useAction` (keyed writes, haptics), `pay.ts` additions (`readAction`, `problemText`, QR and share text), `messages.ts`, Receive, Scan, transfer receipts, recent transfers, Shield holds, recipients, savings actions, Loans, Verify, Inbox, Security, Profile menu, app lock (`appLock.tsx`, `LockOverlay`), connected Home and Payments hub, pull-to-refresh in `Screen`, a `mint` token, six icons from the web set. Five Expo-set packages (camera, local authentication, haptics, clipboard, the web's QR generator).

**Evidence.** NativeParityHttpTests 3/3, NativeAppHttpTests 10/10, NativeMoneyHttpTests 4/4; PostgreSQL suite 172/0; web check; the local core restarted on this build (no database change; read-only checks: new routes 401 without a token, 403 with a cookie or a bearer token on registration, homepage 200); mobile check with 46 unit tests; web check; Android export 3.1 MB; practice journey. Two test expectations of mine were wrong at first (loans need Tier 2; `/app/payments` was the old example of an unknown route), and the statement period is compared without its generation time.

**Not done.** Phone runs. Push (Expo Go lacks remote push on Android and the laptop server is not reachable), passkeys and device signing on the phone (need a hosted domain and a standalone build), dark mode (needs an approved palette), the camera selfie on the phone, per-device limits.

### 2026-12-25 · M8.7 · dark mode in the app

**Request.** "Propose a dark mode palette for the app", then "yes, use that palette and build dark mode". The proposal was a private design canvas with contrast figures for every pair.

**Built.** `theme/palettes.ts` (light and dark by role), `theme/ThemeProvider.tsx` (`useColors`, `useStyles` with a per-palette cache, `useThemeChoice`; the choice in secure storage, the window colour through `expo-system-ui`). A one-off script turned each component's static `StyleSheet` into `makeStyles(colors)` and added the hooks; then by hand: Button tones, the Icon default, chart colours, the fixed QR colours, text on lime (`onLime`), the wallet surface (`wallet`, `onWallet`), raised rows, field outlines, the status bar and `userInterfaceStyle: automatic`. `AppearanceSetting` in Profile for both modes.

**Evidence.** Mobile check (46 tests, lint), Android export 3.2 MB, practice journey in Chrome in light and dark at two sizes; screenshots compared. No Java, web, contract or database change.

**Not done.** The phone run in dark, connected screens in dark on the phone, the website (still light only).

### 2026-12-25 · M8.7 · dark mode on the owner's phone

The owner chose Dark in Profile › Appearance on the Galaxy Note 10+ (Expo Go, connected mode) and sent screenshots of Home, Payments, Savings, Insights and Profile: all readable and as approved ("they are working well"). Two small findings, fixed at the owner's request: the development screen-state controls now show only in practice mode, and calendar dates read "31 Aug 2027" (`dayLabel` in `lib/records.ts`, with a test) on savings goals and loan schedules. Mobile check (47 tests), lint and the practice journey pass. Send with PIN, Bills, Loans, Verify, Inbox, Security, the lock screen and large text in dark remain to be seen.

### 2026-12-25 · Bills explained, typed meters and a branded start

**Request.** Bill payments failing on the phone and the web; a way to enter one's own meter details; the white launch screen.

**Found.** Read-only query of `payments.bill`: every failed bill was on ZKM-1000-0003 (Sample Shop C, scenario `IMMEDIATE_FAILURE` in payments V2) and every bill on A and B posted, so payments work and the practice scenarios were simply never explained. The phone's replay sentence showed on a first FAILED bill (Java answers 200 for both).

**Changed.** `meterScenario` and `normalizeMeter` in `web/src/lib/meters.ts` and `mobile/src/lib/pay.ts` (with tests); the web Bills select and the app's meter list show each scenario and offer "Type a meter number" (an unknown number is Java's 404); `usePayment` marks a receipt as a replay only after a retry; `LaunchScreen` (emerald, ZK mark) while fonts load and the saved sign-in is checked, with the native splash released on the first render. Expo Go's own loading screen cannot be changed (Expo docs, SDK 52 onward); the configured splash shows in a standalone build. Evidence in [Mobile.md](Mobile.md#m87--bills-explained-typed-meters-and-a-branded-start-25-december-2026). The owner retested on the phone the same day: bills work.

### 2026-12-25 · M8.8 · share statement and the camera selfie

**Request.** "Yes, build share statement and the verify camera step."

**Built.** `ShareStatement` on the Payments tab (month picker, `GET /app/statement/period`, `lib/csv.ts` copied from the web with its tests, a cache file shared through `expo-sharing` and deleted after), `monthRange` and `lagosDay` in `lib/records.ts` (tested), and `SelfieCamera` for Verify Tier 2 (front camera, Take picture freezes the preview with `pausePreview`, no file made; the request sends `selfie: CAMERA` as the web does). Packages: `expo-sharing`, `expo-file-system` (Expo SDK 58 set).

**Evidence.** Mobile check (51 tests), lint, dependency check, Android export, practice journey. No Java, web, contract or database change. Phone checks in [Mobile.md](Mobile.md#m88--share-statement-and-the-camera-selfie-25-december-2026). The owner tested Share statement on the phone the same day: it works. The camera selfie was missed: a read-only look at the owner's new account showed Tier 2 done with a sample portrait, because the camera appeared only after its option was tapped. Verify was then reworked: a tier ladder with limits and "you are here", numbered steps, Fill in practice examples, and the camera as the default selfie choice (mobile check 51 tests, lint). The owner retested with another new account the same day: the camera works.

### 2026-12-25 · M8.9 · installable app and emulator

**Request.** An installable APK with the app's own icon and splash, and an emulator for recording a demo.

**Built.** `scripts/Build-Android.ps1`, `scripts/Open-Android.ps1`, `mobile/plugins/with-loopback-http.js` (plain http to loopback only), and in `app.json` the package `ng.zubekobo.app` and three blocked permissions. Setup in the [installation guide](../guides/INSTALLATION.md#installable-android-app-and-emulator-m89).

**Evidence.** Type check, 51 unit tests, lint and dependency check pass. First build failed on the Windows path limit after 78 minutes; with `expo.android.cmakeObjectPathMax=240` the second passed in 47 minutes (66.5 MB). On the Pixel 7 emulator (Android 14) it installed, showed the icon, splash and first screen, and a made-up sign-in got Java's refusal from the local core. No database, Java or contract change.

`scripts/Start-ZubeKobo.ps1` starts the database, simulator, AI service and core in one step. The APK also installed and opened on the owner's Galaxy Note 10+ over USB.

The owner then signed in, made a transaction and paid a bill in the installed app: all worked on the phone, and the owner also tested it on the emulator.

**Not done.** Camera, QR and app lock in the installed app, and a release signing key. Build work was done in an NTFS copy because Windows reports the project's exFAT SSD as needing repair; `mobile/node_modules` there is unreadable. Tracked files read correctly and matched GitHub.

**Documentation corrected the same day.** The README gained a start-and-demo section and the presenter guide an Android walkthrough. Statements that app money actions, registration, bills or AI were still planned were corrected in PHASES, the presenter guide, the mobile plan, the architecture and the roadmap.

### 2026-12-25 · Everyday start guide and clean stop

**Request.** A very simple step-by-step guide for starting ZubeKobo each time.

**Built.** [How to start ZubeKobo](../START-ZUBEKOBO.md), linked at the top of the README, and `scripts/Stop-ZubeKobo.ps1`, which stops the core, simulator, AI service and database and leaves any other program alone.

**Evidence.** On the owner's laptop the stop script closed all four services and `Start-ZubeKobo.ps1` then started all four from stopped. A start after a full laptop restart, with Docker Desktop opened by hand, is still untested. No app, Java, contract or database change.

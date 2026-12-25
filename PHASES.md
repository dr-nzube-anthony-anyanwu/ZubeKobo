# ZubeKobo build sequence

**24 December 2026 · Simulation only · Phases A–I, M4 and M5 complete and on your machine: accounts, Verify, transfers with PIN or passkey approval, account numbers, bills, savings, loans, statement and inbox, Command, Shield risk holds with AI explanations, and Insights, all in the new pages at `/` · Now: M6 release checks ([register](docs/M6-Release-Checks.md))**


| Where we are | What that means for you |
|---|---|
| **Available today** | [Create an account](README.md#create-an-account), finish setup to Tier 1 with a sample identity, send money to another account by wallet reference within ₦25,000 per payment and ₦50,000 per Lagos day, and see receipts and activity. **Try demo** still opens the Ada and Emeka walkthrough. |
| **Verified** | 127 PostgreSQL-profile tests and 14 default tests (24 Dec 2026), including two-device races for the last allowance and for funds, the Lagos midnight boundary, forged-posting refusal and the phase F staff security tests. Chrome at 1440, 768, 390 and 360 px on throwaway databases, including an upgrade from phase E. |
| **Your local machine** | Database upgraded to phase G on 23 December 2026 and every Chrome check passed. Your Command owner is enrolled with review access. |
| **Also available** | Phase C: upgrade to Tier 2 with a camera step that never leaves your device, or a sample selfie, and to Tier 3 with a sample address and bill and a simulated review. Notices and verification history. |
| **Also available** | Phase D: pay a simulated electricity bill. The Go simulator runs as a real local service. Pending bills hold your money and count against your daily limit, then settle exactly once or release exactly once, even across a provider crash. |
| **Also available** | Phase E: savings goals with progress, deposits, withdrawals and close-when-empty, and simulated fee-free loans for Tier 2 and above with a Lagos-dated schedule, one disbursement and oldest-first repayments. |
| **Also available** | Phase F: private [Command](README.md#open-command) for staff. One-time owner setup, password plus authenticator code, read-only overview in Lagos time, masked activity, Tier 3 review by a person with a fresh code, and an append-only staff audit. |
| **Also available** | Phase G: one statement for transfers, bills, savings and loans, with filters, search, print and CSV download for any period; saved recipients; and an inbox for money received, bill results, verification decisions and loan reminders. Command activity can be filtered by type. |
| **New look, slice 1** | M5: the ZubeKobo brand in Next.js at [the root](README.md#the-customer-pages-m5). Homepage with the payday story, create account, sign in and a dashboard built from your real wallet data. 127 PostgreSQL-profile tests and 14 default tests pass; the new Chrome check passed at 360, 768 and 1440 px. |
| **New look, slice 2** | Send money in the new design: saved recipients, review, confirm, receipt, print and reopen, declines explained, and Retry safely after a lost reply, proven to pay once. |
| **New look, slice 3** | Verification in the new design: tier progress and limits, sample identity, the on-device camera step, Tier 3 review, notices and history. |
| **Account numbers** | Phase H: a permanent ten-digit number per wallet, Send by number, Receive with share card and QR, scanning. Verified on throwaway databases, including an upgrade with real data, then applied to your database with a backup on 24 December 2026. |
| **New look, slice 4** | Bills in the new design: meter review, receipt with simulated token, pending holds that settle by themselves, failures and declines explained, bill history. |
| **New look, slice 5** | Savings and loans in the new design: named goals with progress, Add, Withdraw and Close; loan quotes with the full schedule, acceptance, next repayment and Repay. |
| **New look, slice 6** | Statement, inbox and saved recipients in the new design. Every customer screen is now in the new pages. |
| **New pages are the main site** | Since 24 December 2026 http://127.0.0.1:8080 shows the new design; the previous pages stay at `/classic` and old `/preview` links redirect. |
| **Transaction approval** | Phase I: a six-digit PIN or a passkey approves every payment, bill, savings move, loan, repayment and saved recipient, one action at a time. Lock after five wrong tries, freeze, sign out everywhere, a staff-reviewed PIN reset in Command, a Security Centre and Shield observations. Verified on throwaway databases on 24 December 2026, including an upgrade from today's build run twice and a rollback, then applied to your database with a backup the same day. All 12 Chrome checks then passed on your database. |
| **Shield and insights** | M4: unusual transfers are held for a person to check (released once or rejected in Command, or cancelled by the customer), explained in plain words; a monthly Insights page. A decision-tree model trained on synthetic data plus written rules; AI wording through OpenRouter, checked against the facts and capped at $0.50. Verified on throwaway databases on 24 December 2026, including an upgrade from today's build run twice and a rollback, then applied to your database with a backup the same day, live AI on. |
| **Latest** | An installable Android app (M8.9, 25 Dec 2026) with its own icon and splash, built on the laptop and checked on the emulator; installed on the owner's phone, journeys there untested. Before that: Share statement and the Verify camera step are in the app too (M8.8, 25 Dec 2026). The mobile app (M8.0–M8.7, 24–25 Dec 2026) in [`mobile/`](mobile/README.md): practice mode, and connected mode over USB with everything the website does, the PIN for every money action, a fingerprint app lock and dark mode. Bills now explain each practice meter (Sample Shop C always fails by design) and accept a typed meter number, on the web too; you retested bills on your phone and they work. Before that, Story v2: the new public homepage and typed fictional Verify entry at every tier. |
| **Building next** | Dark mode is in the app too (25 Dec 2026, your approved palette; Profile › Appearance). M8.5–M8.6 are built (25 Dec 2026): everything the website does now works in the app (Create account, Verify, receipts, savings, loans, recipients, inbox, Security), plus Receive and QR scanning, fingerprint app lock, pull-to-refresh, haptics and sharing; tested on throwaway databases. Push and phone passkeys wait (reasons in the mobile plan). Before that, M8.4: Send money and Pay bills in the app, approved with your transaction PIN and safe to retry. Your core runs the new build. Next: try them on the phone, with your real activity, savings and insights. Still to try in connected mode: revocation and a wrong password. M6 release checks stay open: a screen-reader pass, the lab and connected-scenario re-runs, and a hosting write-up (no deployment). Optional depth (M7) later. |

**How to follow the plan.** Work now moves in [delivery phases](#delivery-phases). Each phase ends with something you can open and use. P stages describe what customers can do, Command stages describe private staff tools and M milestones cover the supporting technology. A phase groups several of them.

## Delivery phases

| Phase | Status | What you will be able to do |
|---|---|---|
| A · Accounts | **Complete** 23 Dec 2026 | Create account, log in, log out and return to your own wallet. Try demo stays separate. Finishes P1.3. |
| B · Personal banking | **Complete** 23 Dec 2026 | Finish setup to Tier 1, then send money to another registered user by wallet reference within daily and per-payment limits. Review and confirm, receipts, activity, statements and a dashboard showing what you can still send today. P2 and the core of [Verify](docs/KYC.md). |
| C · Verify | **Complete** 23 Dec 2026 | Upgrade to Tier 2 with a selfie step (your camera stays on your device, or use a sample) and to Tier 3 with sample address and bill. Application status, history and decision notices. |
| D · Payments engine | **Complete** 23 Dec 2026 | Holds settle or release correctly, the Go simulator runs as a service and you can pay a simulated electricity bill. Bill holds count towards daily limits. Rest of M3, then P4. |
| E · Savings and loans | **Complete** 23 Dec 2026 | Savings goals, then loan application, disbursement and repayment. P3 and P5. |
| F · Staff and Command | **Complete** 23 Dec 2026 | Separate staff login with MFA and the private owner dashboard, including verification reviews and tier analytics. P1.4 and Command 1–5. Authenticator codes stand in for passkeys until a later security milestone. |
| G · Everyday banking | **Complete** 23 Dec 2026 | Unified statement with filters and search, period statements to print or download, saved recipients and a notifications inbox. Rest of P2 and most of P6. |
| H · Account numbers | **Complete** 24 Dec 2026 | Ten-digit account numbers ([specification](docs/ZubeKobo-Account-Numbers.md)): Send by number, Receive with a share card and QR code, scanning, masked numbers on receipts and statements. |
| I · Transaction approval | **Complete** 24 Dec 2026 | Transaction PIN and passkeys for every money action ([specification](docs/ZubeKobo-Transaction-Security.md), [acceptance tests](docs/ZubeKobo-Security-Tests.md), [results](docs/09-Testing.md#phase-i--transaction-approval-acceptance-matrix)), lockout, freeze, sessions, staff PIN reset review, Security Centre, Shield in observation mode. Native app approval waits for the mobile app (M8). |
| M5 · New customer pages | **Complete** 24 Dec 2026, live at `/` | Every customer screen in Next.js: homepage, sign-up, sign-in, dashboard, send money, Verify, bills, savings, loans, statement, inbox and saved recipients. Each remaining screen moves in its own slice. |
| M4 · Shield and insights | **Complete** 24 Dec 2026 | Risk model on synthetic data ([report](services/intelligence/reports/m4-experiment.md)), Java review policy with real holds, Command review queue, checked AI explanations and monthly insights ([design and deviations](docs/07-AI.md#implementation--m4-24-december-2026), [results](docs/09-Testing.md#m4--shield-holds-ai-explanations-and-insights)). |
| M6 · Release checks | **In progress** since 24 Dec 2026 | [Release register](docs/M6-Release-Checks.md): scans clean after two fixes, T01–T27 inventory, performance targets met locally, restore drill passed, ZAP baseline clean after three fixes; next a screen-reader pass. No hosting or publication. |
| M8 · Mobile app | **M8.0–M8.3 built** 24–25 Dec 2026, started ahead of M7 with approval | [Expo Go preview](docs/Mobile.md#m80m81--expo-go-preview-24-december-2026) of the payday story with fixture data only: checks, Android bundle and layout review pass; first phone run in Expo Go showed all five tabs correctly, remaining phone checks open. M8.2 adds practice sign-in screens. M8.3 adds app sign-in in Java (`/api/v1/app`, identity V7, OpenAPI 1.13.0) and a connected mode over USB, tested on throwaway databases and applied to your database on 25 Dec 2026 (backup first). Biometrics, push and money actions are not built. |
| Later | Planned | Optional depth (M7). |

[Delivery phases](#delivery-phases) · [Customer stages](#customer-stages) · [Command stages](#command-stages) · [Engineering milestones](#engineering-milestones) · [Test evidence](#test-evidence) · [Latest handoff](docs/implementation.md#resume-here)

## Customer stages

| Stage | Status | What will work when complete |
|---|---|---|
| P1.0 · Ownership design | Complete | [Ownership rules](docs/P1-Ownership.md) separate temporary logins, durable records and disposable demo data. |
| P1.1 · Identity boundaries | Foundation verified locally | Customer and staff records survive cleanup. Database checks require recorded MFA and reject expired or revoked sessions. Command paths stay closed. T13 and part of T17. |
| P1.2 · Registration | Internal transaction and restart verified | One fictional profile, unique simulated account reference, individual NGN wallet and one balanced opening credit. Test duplicate requests, rollback and restart. T13–T14. |
| P1.3 · Customer access | Complete locally (phase A) | Create account, log in, resume a valid session, log out and return safely. Try demo stays separate. T15 local subset. Hosted TLS, proxy-aware limits and shared keys remain for M6. |
| P1.4 · Staff access | Complete on throwaway databases (phase F) | Local one-time owner bootstrap, single-use invitation, password plus authenticator code, recovery codes that only allow replacing the authenticator, deny-by-default permissions and revocation on the next request. T17. WebAuthn passkeys remain open. |
| P2 · Personal banking | Complete on throwaway databases (phases B and G) | Personal dashboard, beneficiaries, recipient review, transaction authorization, customer transfers, receipts and private statements. T16. |
| P3 · Savings | Complete locally (phase E). Schedules and interest deferred | Create goals, deposit, withdraw and follow progress without double spending. T20. |
| P4 · Bill payments | Electricity complete locally (phase D). Airtime, data and TV later | Confirm a fictional electricity meter and fees, track pending payments and get a simulated receipt. Later add airtime, data and TV. T05 and T21. |
| P5 · Loans | Complete locally (phase E). Fictional eligibility, no penalties or automatic debit | Apply, review a quote, accept, receive one simulated disbursement and track repayments against a schedule. T22. |
| P6 · Insights | Statements, search and notifications complete on throwaway databases (phase G). Analytics and AI explanations remain | Search receipts, see unified statements, notifications and financial analytics. Add evidence-based AI explanations after M4. T23. |

## Command stages

| Stage | Status | What the founder and authorized staff will see |
|---|---|---|
| 1 · Secure access | Complete (phase F) | Separate staff identity, audited access and server-checked permissions on every request. |
| 2 · Overview | Complete (phase F) | Read-only figures for today, 7 days or 30 days in Lagos time. An unavailable source shows Not connected, never zero. |
| 3 · Activity | Complete (phase F) | Masked events, newest first, with a time cursor and access rechecked on every page. Filters remain open. |
| 4 · Dashboard and preview | Dashboard complete (phase F). Public sample preview, fraud, health and AI cost panels remain | Private customer growth, payments, reconciliation, fraud, security, service health and AI cost monitoring as data becomes available. Add savings, bills and loans when each module passes. Public presentations use isolated sample data. |
| 5 · Verification | Partly complete (phase F) | Revocation, masking, logout, single-use links and codes, step-up and phone layout tested. Screen-reader and keyboard review and T18–T19 remain. |
| Later extensions | Conditional | Scoped staff management, assigned investigations, executive reports and optional read-only AI assistance after T23. |

## Engineering milestones

Read [the current handoff and implementation history](docs/implementation.md) before continuing. These phases map directly to docs/10-Roadmap.md. Work in small changes. For each change identify the relevant test from docs/09-Testing.md, write a failing case, implement, verify and record the outcome. Keep the laptop on a light profile. A phase is complete only when its exit checks pass on your machine.

| Phase | Current state | Deliverable and exit check |
|---|---|---|
| M0 • Foundation | Local Git, Guard and Gitleaks verified | Check tools and paths, ignore secrets, review threat record, run Guard, initialize local Git and add a full secret scanner before sharing |
| M1 • Pure Java | Local regression suite passed | Run both test groups, complete the browser checklist and explain duplicate handling. Explain the exact-balance regression |
| M2 • Spring Boot and SQL | M2B.6 local exit checks passed | Run PostgreSQL locally, add Flyway, sessions, transfers, read-only history and reconciliation. Pass T01–T04 and internal T09 on PostgreSQL |
| M3 • Go | Complete locally for registered bills (phase D): real TLS service, settlement and release exactly once, worker recovery across provider crash | Add settlement, release, Java transport and outbox delivery. Complete T05 and restart checks |
| M4 • Python and AI | Planned | Introduce FastAPI, synthetic scoring, review decisions, offline templates and gated OpenRouter. T06–T07 must pass without model credits |
| M5 • Next.js | **Complete locally** 24 Dec 2026: every customer screen served by Java at `/`, previous pages at `/classic`. T08 and T11 to record with real people (usability target) | Build customer views and isolated Lab scenarios against verified APIs. Keep private Command separately gated. Pass T08 and T11 |
| M6 • Release | Planned | Verify all tests, resource limits, security and rollback. Only then consider Vercel, Render and Neon. Measure T10 and T12. No automatic deployment |
| M7 • Optional depth | Planned | Add Kafka for a second consumer, tracing and local Kind independently. Demonstrate one recovery test per addition |
| M8 • Mobile | M8.0–M8.8 built 24–25 Dec 2026 (practice mode and connected sign-in checked on a phone; everything else tested on throwaway databases) | Phone runs of the connected features; later, with approval: push and phone passkeys once there is a hosted domain. See [the mobile plan](docs/Mobile.md). T24 |

### Engineering steps

| Milestone | Verified locally | Still open |
|---|---|---|
| M0–M1 | Development tools and secret checks, Java wallet, transfer review, receipts, history and demo reset | Broader accessibility and user studies |
| M2A and M2B.1–3 | Spring Boot startup, PostgreSQL migrations, isolated demo sessions and balanced transfers | Registered ownership follows P1 |
| M2B.4–6 | Receipt history, API checks, browser wallet, retry safety and reconciliation | Release-level compatibility and security checks |
| M3.1–2 | Go simulator and restart recovery | Integration with the Java worker |
| M3.3–6 | Signed requests, bounded concurrency, Java and Go compatibility and Java client tests | End-to-end local transport |
| M3.7–8 | Reserve funds and recover a lost reply across database restart | A final provider result still needs to settle or release the hold |
| M3.9 and remaining M3 | Pending | First consume a confirmed hold exactly once. Then prove release on definitive failure, retry safety, restart races and full T05 before P4. |

For the full scope, see the [product roadmap](docs/10-Roadmap.md#product-workstreams) and [acceptance tests](docs/09-Testing.md#expansion-acceptance-catalogue). P1 and M3 are both open. Finish one tested change at a time. M6 requires separate deployment authorization.

## Test evidence

The dated entries below describe what was known at each step. See the [current implementation history](docs/implementation.md#resume-here) for the latest results.

### Local verification · 18 December 2026

Windows 10.0.19045 on Transcend D, Temurin 21.0.13.1, Node 24.18.0, Chrome 158.0.8127.109 with playwright-core 1.58.2. Local main initialized. Guard, Build test, ui-smoke and browser-check passed on the synthetic Ada and Emeka fixture. See [commands and limitations](guides/CHECKS.md).

- T01/T12 local subset. A paused send that completed after reset returned 200 before the fix and 401 after it. Noncanonical UUIDs now return 422. A simulated 401 clears stale activity.
- T02/T03/T09 local subset. Exact balance plus one kobo, conflicts, 100 single-process races, ten concurrent retries and lost-response recovery passed. One ₦20,000 payment left ₦80,000 and ₦50,000 with one receipt.
- T11 local subset. Chrome at 360, 768, 1024 and 1440 px passed keyboard flows, repeated Enter protection, layout checks and print CSS. Native print preview, physical projector, screen reader and user sessions remain unverified.
- T01 / FR01 / N02. An HTTP test clock verified access at 29:59, denial at 30:00, no late posting, cleanup on next session creation and continued access for a younger session.
- T12. Gitleaks 8.30.1 blocked a synthetic credential in an isolated Git index. The downloaded scanner README produced two findings, duplicated inside its ZIP. Both files stay outside the source checkpoint. The 12 untracked Word snapshots were scanned separately as XML and text.
- Repeat the staged and history scans before sharing. Full release acceptance tests remain future work.

### M2A · 18 December 2026

- Preserved the Java lab from checkpoint 1d7111f in examples/java-lab. Its two Java test groups, Node smoke and Chrome regressions passed after relocation. Root launch commands remain unchanged.
- JDK 21, Spring Boot 4.1.3 and Maven 3.10.2. The first HTTP tests observed 401 for readiness and denied paths before the custom policy. Maven verify passed all three tests for readiness, refusal and access control (N02 / T12 local subset). Packaged core bound to 127.0.0.1:8080. No lab classes or UI files were packaged.
### M2B.1 · 18 December 2026

- Docker 29.8.2, Compose 5.6.0 and PostgreSQL 17.11 on Windows. The [bootstrap and recovery guide](guides/POSTGRES.md) covers local startup, credential handling and rollback.
- The first Testcontainers run found zero migrations. After V1, the offline postgres profile passed four tests. The temporary V9999 failure verified transactional rollback and preservation of the original row. Only V1 ships.
- The packaged local core returned UP on loopback after migrating. The named volume retained one successful V1 after a database restart. No session rows were created there. The runtime has no schema creation or session table privileges.
### M2B.2 · 18 December 2026

- FR01 / N02 and local subsets of T01 and T12. The pre-implementation test returned 403 instead of 201. Offline Maven verification passed nine postgres profile tests and three default tests. See [API](docs/06-Contracts.md), [setup and recovery](guides/POSTGRES.md) and [remaining limits](guides/THREATS.md).
- V2 applied on top of V1. Two independent sessions on port 8080 retained access across a Spring process restart. A foreign account returned 404. Reset invalidated the prior cookie and preserved access for the second session. Testcontainers covered expiry and cascading purge, concurrent resets, CSRF, role restrictions and cross-session entries.
### M2B.3 · 18 December 2026

- FR02, FR03, N01 and the posting and reconciliation parts of FR04. POST /api/v1/transfers initially returned 403. After V3, the offline postgres build passed 16 tests. See [request rules](docs/06-Contracts.md) and [migration recovery](guides/POSTGRES.md).
- T02 checks exact kobo, ownership, amount validation, insufficient funds and spending the last kobo. T03 resolves ten requests to one decision and rejects key conflicts. T04 injects a failure before the credit, verifies rollback and detects an uncommitted malformed journal. Internal T09 runs 100 races with distinct beneficiaries on two verified PostgreSQL connections. Provider reservations remain M3.

### M2B.4 · 18 December 2026

- The PostgreSQL API exposes simulated payment receipts, signed ledger lines and paginated customer history. HistoryTests covers T01 and FR04, including timestamp ties, a newer posting between pages and replay of a cursor under another account or session.
- Both Maven builds passed locally (22 tests with PostgreSQL, 3 readiness tests in the default build). A simulated NGN 20,000 transfer retained the same receipt reference, two signed lines, one sender history item and unchanged balances after Java restarted and the request was replayed.

### M2B.5 · 18 December 2026

The local PostgreSQL build passed 24 tests with no skips. The default build passed its three readiness tests. The [versioned API](contracts/openapi.yaml) covers the eight local /api/v1 operations with synthetic transfer examples. Local checks parsed YAML and verified paths, methods, operation IDs, selected statuses and references. Full client compatibility testing remains open.

| M2 check | Local evidence |
|---|---|
| T01 / FR01 / N02 | SessionTests, HistoryTests and TransferTests verify foreign objects, reset, expiry and whole-session cleanup. Downtime can delay physical cleanup. |
| T02 / FR02 / N01 | TransferTests checks exact balances, validation, insufficient funds and ownership. |
| T03 / FR03 | Ten concurrent identical requests resolve to one payment. After discarding a reply, the retry matches the single debit in history. A changed amount returns 409. |
| T04 / FR04 | A forced credit insert failure rolls back the instruction and event. Reconciliation detects a malformed journal in a rolled-back fixture. |
| Internal T09 | 100 races on two distinct PostgreSQL connections each produced one posting and one decline. Provider reservations remain M3. |
| T12 subset | Duplicate CSRF headers initially allowed a transfer with HTTP 201. Transfer and reset now reject both orders of conflicting values with 403. Shared rate limiting remains open. |

### M2B.6 · 18 December 2026

- The [persistent wallet](guides/POSTGRES.md) is served by the local PostgreSQL core. GET /api/v1/sessions/current resumes without extending the original lifetime. The independent M1 example is unchanged.
- T01–T04 and internal T09 passed locally with 25 PostgreSQL profile tests and 3 default readiness tests. Chrome checked 1440, 768 and 360 px layouts, keyboard review, validation, insufficient funds, a simulated NGN 20,000 posting, printable receipt, reload, history and journal. The browser blocked submission when tab storage failed. A lost reply followed by reload and retry produced one debit of one kobo. Reconciliation reported zero discrepancies.
- Separate contexts, reset across tabs, the UI expiry timer and missing cookies were checked in Chrome. A PostgreSQL fixture separately verified expired-session denial. Native printer preview, broader accessibility testing and the five-person product study remain open.
- The next milestone starts with the Go simulator contract. No provider, AI, Next.js or hosted deployment was added.

### M3.1 · 18 December 2026

- FR05 / N04 and the provider portion of T05. [The simulator contract](contracts/provider-v1.md) covers immediate and delayed decisions, stable retries, payload conflicts, missing references, cancelled calls and capacity. Go uses a bounded in-memory map and an injected clock. The package exposes no HTTP listener and never accesses the ledger.
- Go unit tests, 50 repeated runs and vet passed. See [the history](docs/implementation.md) for toolchain limitations. No signed calls, Java holds, worker integration or restart guarantee yet.
- Windows setup is documented in the [installation guide](guides/INSTALLATION.md). Run `.\scripts\Test-Go.ps1` from the root or the **ZubeKobo - Verify Go** task. The optional race detector requires a compatible C compiler.

### M3.2 · 18 December 2026

- FR05 / N04, provider portion of T05. [Restart tests](services/pay/internal/provider/journal_test.go) passed with a single local writer, including abrupt exit after acceptance, original deadlines, payload conflicts and final status replay. Vet and race detection passed.

### M3.3 · 18 December 2026

- FR05 / N04 and service checks from T12. [Go handler tests](services/pay/internal/paymenthttp/handler_test.go) cover signed requests, strict parsing, deadline propagation and concurrent replay rejection without opening a port.

### M3.4 · 18 December 2026

- FR05 / N04, provider prerequisite for T05 and G3. [Dispatch tests](services/pay/internal/paymenthttp/dispatch_test.go) verified four active calls across GET and PUT, immediate overload rejection, cancellation and slot recovery. Go tests, vet and race detection passed.

### M3.5 · 18 December 2026

- FR05 / N04 and service checks from T12. [Java-signed fixtures](contracts/provider-v1.md#java-signing-fixture) passed the Go handler through a private pipe. A fresh retry preserved the original payment. Replay and tampering failed.

### M3.6 · 18 December 2026

- FR05 / N04, provider prerequisite for T05. [Java tests](services/core/src/test/java/ng/zubekobo/core/ProviderClientTests.java) verified the signed deadline, uncertain and malformed replies, conflict handling and explicit recovery on the same reference. The default Maven build passed 11 tests.

### M3.7 · 18 December 2026

- FR05 / N01, T05 prerequisite and T09. [V4](services/core/src/main/resources/db/migration/V4__provider_reservations.sql) introduces session-scoped holds. Java reads posted funds less active holds after account locks. [Transfer tests](services/core/src/postgres-test/java/ng/zubekobo/core/TransferTests.java) cover rollback, replay, expiry and 100 races against reservations.

### M3.8 · 18 December 2026

- FR05 / N01 / N04, recovery portion of T05. [V5](services/core/src/main/resources/db/migration/V5__provider_recovery.sql) records provider attempts and observations. [Restart verification](services/core/src/postgres-test/java/ng/zubekobo/core/ProviderRecoveryTests.java) preserved UNKNOWN and the hold while recovering the original reference. The PostgreSQL profile passed 39 tests.
- Next consume a hold and post exactly once after confirmed success. Definitive failure, live delivery and full T05 remain open.

## Planned file locations

Do not create empty services simply to fill this list. Create files as their tests need them.

- **examples/java-lab/** holds the standalone wallet and tests. Run scripts/Build.java from the repository root.
- **services/core/pom.xml**, Maven wrapper and **src/main/java/ng/zubekobo/core/** for controllers, application services, domain and persistence. Put migration scripts under **src/main/resources/db/migration/**.
- **infra/compose.yaml** for local Postgres. Use a named volume and bind only to loopback. Keep backups separate from the SSD.
- **contracts/openapi.yaml** for public request and response schemas. Version internal contracts and event envelopes separately.
- **services/pay/go.mod**, **cmd/pay/main.go**, **internal/provider/** and **internal/worker/** for Go.
- **services/intelligence/pyproject.toml**, **app/** and **tests/** for Python. Keep datasets and model credentials out of Git.
- **web/package.json**, **app/** and **tests/** for Next.js. Commit the selected package lockfile.
- **evidence/** for sanitized benchmark and release records. Never attach tokens or personal records.

## Handoff

Use the [first prompt](prompts/FIRST.md) for a new installation. For resumed work, read [the handoff](docs/implementation.md) and use one [phase prompt](prompts/NEXT.md) at a time. Update README.md and docs/implementation.md after each completed part, along with this checklist and affected guides. Record pending work separately from completed tests.

## Presentation build 0.2

M1 now includes a public-facing wallet design running on localhost, review and confirmation, reprintable receipts, Activity and a separate How it works section. Read [product goals](guides/PRODUCT.md) before any UI change. Check [the demo script](guides/PRESENT.md) before M2 and preserve it through M5. Cloud publication is still future work.

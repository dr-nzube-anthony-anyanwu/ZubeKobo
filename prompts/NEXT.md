# Implementation prompts for later sessions

Copy the standing instructions and one phase section below. Work through the phase until its visible result works and its checks pass. Start a new session at phase boundaries. Keep only one coding assistant editing at a time.

**Status, 23 December 2026.** Phases A–G are complete and applied to the local database. Their sections stay as a record of what each phase required and as a template for similar work. **Next is [M5 · Next.js](#m5--nextjs-customer-experience).** M4, M6 and M8 follow in that order unless the builder chooses otherwise.

## Standing instructions

Read AGENTS.md, README.md, docs/implementation.md, PHASES.md and applicable contracts and tests. Never edit an applied migration: add the next version. Prove each phase on throwaway PostgreSQL, including an upgrade from a build of the previous commit with data created through its pages, before asking to upgrade the local volume. Check every page in Chrome at 1440, 768 and 360 or 390 px and look at the screenshots. Inspect the actual repository and Git state. Find the first unfinished part of the named phase. Explain the phase with a concrete example and list the affected files. Build each behaviour test-first, then continue to the next behaviour in the same phase without waiting, until the phase's visible result works. Run all relevant checks, inspect the diff, commit at safe checkpoints and update README.md, PHASES.md and docs/implementation.md at the end of the phase. Preserve unrelated files. Do not invent results. Explain the Java or Go syntax I need to understand. Finish with one practical exercise. Never print secrets, provision paid resources, publish remotely, deploy or change the persistent database without separate authorization. Keep money simulated and all assistant tests offline from LLM providers. Respect the [mobile plan](../docs/Mobile.md) when touching authentication or APIs.

## Phase A · Accounts (complete)

Read [Personal Banking](../docs/Personal-Banking.md), [ownership](../docs/P1-Ownership.md), document 04 and the [mobile plan](../docs/Mobile.md). Finish T15. Screen new passwords against an offline blocklist before hashing, then open the customer HTTP routes for pre-authentication, registration, login, current profile and wallet, activity renewal and logout behind disabled-by-default configuration. Use exact Origin, one-use browser proofs, HttpOnly cookies and session-bound CSRF. Add welcome, create account, log in and wallet pages in the existing static style, with Try demo kept separate. Provide a tested privileged provisioning step for the identity, finance, registration and throttle schemas. Apply it to the persistent database only after explicit approval and a backup. Test the full flow over HTTP on disposable PostgreSQL, including restart and return visits.

## Phase B · Personal banking with Verify limits (complete)

Read T16, T25, the transfer boundary in the ownership decision and [Verify](../docs/KYC.md), including its repository mapping. First add the `verify` history with the versioned limit policy, Unverified state at registration plus an additive backfill, the Tier 1 sample check and `GET /customer/limits`. Write failing T25 limit tests before any transfer code. Then add registered transfers by wallet reference with a server-held review, confirmation proof, per-payment and Lagos-day limit checks inside the posting transaction, scoped receipts, activity and statements, plus a dashboard showing what remains today. Reuse ordered locks, idempotency and reconciliation. Repeat T03, T04 and T09 on the registered ledger. No cosmetic upgrade button without server enforcement.

## Phase C · Verify (complete)

Read [Verify](../docs/KYC.md), T26 and N08. Add Tier 2 and Tier 3 applications with allowlisted fixtures only, the optional on-device camera step with a sample alternative, sample address and bills, status, history, notices and the labelled simulated review. Prove that no image bytes leave the page and that customers cannot approve, skip or replay decisions.

## Phase D · Payments engine and bills (complete)

Read docs 03, 05 and 06, the [provider contract](../contracts/provider-v1.md), T05, T21 and the Verify daily-pool rules. Run the Go simulator as a real local service over pinned TLS 1.3 with signed requests and a durable single-writer journal. Add registered electricity bills with fictional meters: a server-held review, a hold that counts towards the Lagos daily limit, and a worker that settles or releases each hold exactly once, including after a lost reply or a provider crash and restart. Keep the hold through any uncertainty. Write failing tests first for double settlement, definitive failure, limit refusal, delayed outcomes and crash recovery, using a stub provider in Java and the real binary in Chrome. Never contact a real provider or biller.

## Phase E · Savings and loans (complete)

Read T20, T22, FR13 and FR15. Add savings goals as separate accounts with deposits, withdrawals, progress and close-only-when-empty, posted as balanced movements under the same customer locks as payments. Add simulated fee-free loans for Tier 2 and above: a quote with a Lagos-dated schedule, one disbursement under a per-customer lock and a unique active-loan index, and oldest-first repayments that close the loan at zero. Prove two devices accepting the same quote give one loan. No interest, penalties, automatic debit or real credit checks. Savings and loan movements stay outside the payment daily pool.

## Phase F · Staff and Command (complete)

Read document 04 (owner provisioning, MFA and Command permissions), [Command](../docs/Command.md), the private Command contract in document 06, T17 and T27. Write failing authorization tests first: anonymous 401, customer and demo 403, no data after the password alone, revocation on the next request. Bootstrap the founder only through a local admin tool with a singleton record and a single-use, digest-stored invitation written to the ignored secrets folder. Never print or paste that link. Staff sign in with a password and a second factor, and a recovery code only allows replacing the factor. Check status, grant version and permission in PostgreSQL on every request, and audit append-only. Build the read-only overview in Lagos ranges with unavailable sources shown as Not connected, masked activity, and a Tier 3 review queue that needs a fresh code to decide. The founder starts read-only. Never enroll the builder's owner from an automated check. Record any deviation from WebAuthn plainly.

## Phase G · Everyday banking (complete)

Read the rest of P2 and P6, FR04 and guides/PRODUCT.md. Build one statement for everything that touched the wallet, from the wallet's own ledger lines so it always agrees with the balance: opening credit, transfers, bills, savings and loans, with status for pending, failed and declined items. Add filters, literal text search, exact naira amount search and a keyset cursor. Add period statements with opening and closing balances to print or download as CSV, marked as a simulation and not an official statement, with formula-safe cells. Add saved recipients that only fill the reference, and an inbox written by database triggers in the event's transaction, plus computed loan reminders. Prove on an upgraded copy that every customer's statement total equals their balance.

## M3.9 · Separate provider track

Verify M3.8 before editing. Start with a confirmed success for the same payment twice. Require one consumed hold, one balanced journal and one debit. Preserve the original reference across restart and stop before definitive failure handling. Keep provider traffic stubbed. Never apply migrations to persistent storage.

## M2A • Preserve the lab and start Spring Boot

Read docs 02, 03, 04, 05, 06 and 09. Verify a local checkpoint. Preserve this runnable M1 application under examples/java-lab, updating paths, CI, VS Code tasks and README so the lab still runs. Rerun both lab test groups after moving it. Do not overwrite files. Generate a Java 21 Maven Spring Boot core with pinned wrapper and compatible dependencies listed in guides/ACCOUNTS.md. Review generated files before merging. Start with a tested generic readiness route and deny access elsewhere. Keep the API loopback only. Provide exact PowerShell commands and explain constructor injection. If dependency downloads are unavailable, preserve the existing lab and report the precise missing dependency.

## M2B • PostgreSQL ledger and session security

Implement one slice per turn in this order. First add local Compose, a health check, ignored credentials and Flyway migrations with a disposable Testcontainers database. Then build FR01 session creation, reset and object isolation. Next implement FR02–FR04 using a unique key claim, normalized hash, ascending account locks, immutable balanced journal entries and reconciliation. Then add the versioned API, CSRF checks, receipt/history and error contract. Use actual PostgreSQL for T01–T04 and T09. Never claim a single-JVM lock proves multi-instance safety. Test a crash between debit and credit. Document migration recovery and clean startup.

## M3 • Go provider and Java reservations

Use docs 02, 03, 05, 06, 09 and 11. First write Go contract tests for a deterministic provider using only synthetic fixtures and an injectable clock. Then implement submit and lookup with stable references, bounded goroutines, context deadlines and authenticated service calls. Integrate Java holds, outbox retry leases and UNKNOWN recovery. Simulate lost replies and duplicate confirmations. Run go test ./..., go vet ./..., the race detector where supported and the Java reservation race. Show evidence of one posting after restart.

## M4 • Risk engine and OpenRouter

Follow doc 07. Generate reproducible synthetic data, compare a rule baseline with a small model using chronological splits and report measured limitations. Add typed FastAPI scoring, authenticated requests, REVIEW policy in Java and scoped reviewer rejection. Test deterministic templates first. Add a disabled OpenRouter adapter with allowlisted configurable models, mocked cost accounting, strict evidence validation and a hard budget fallback. No financial tools for the model. Pass T06 and T07 with no paid calls. Label synthetic metrics clearly.

**Built 24 December 2026 (M4).** See [document 07's implementation section](../docs/07-AI.md#implementation--m4-24-december-2026): synthetic experiment (decision tree chosen), Java review policy with real holds released or rejected in Command, checked AI explanations and monthly insights through OpenRouter with a hard spending ledger. Spending analytics beyond the monthly view and executive assistance remain later work.

## Phase H • Account numbers (built 24 December 2026)

Follow [the specification](../docs/ZubeKobo-Account-Numbers.md) and [the original prompt](../docs/ZubeKobo-Claude-Prompt.md). Built and verified on throwaway databases; see the implementation history. The local upgrade and the push wait for the owner's approval. Remaining: transaction PIN as a separate protected change, native testing once Expo exists.

## Phase I • Transaction approval (built 24 December 2026)

Follow [the specification](../docs/ZubeKobo-Transaction-Security.md), [the acceptance tests](../docs/ZubeKobo-Security-Tests.md) and [the original prompt](../docs/ZubeKobo-Security-Prompt.md). Built and verified on throwaway databases; the local upgrade awaits approval. See the implementation history and the [acceptance matrix](../docs/09-Testing.md#phase-i--transaction-approval-acceptance-matrix).

## M5 • Next.js customer experience

**All six slices complete (24 December 2026):** every customer screen in web/, served by Java at /preview (see web/README.md for how and why there is no proxy). `/` serves the new pages since 24 December 2026 (previous pages at `/classic`). Remaining: record T08, T11 and the usability target, and later retire `/classic`.

**Original prompt.** Read guides/PRODUCT.md, guides/PRESENT.md, guides/STACK.md, the [mobile plan](../docs/Mobile.md) and [OpenAPI](../contracts/openapi.yaml), which describes every verified route. Before installing anything, check the existing Node version and update guides/INSTALLATION.md with exact, pinned steps. Put the app in its own folder with its own package manager lockfile. Java stays the only writer of money: the new front end only calls the existing `/api/v1/customer` routes through an allowlisted same-origin proxy that forwards cookies, Origin and the CSRF proof unchanged and never adds credentials. Keep the static pages working until each Next.js screen passes its checks, then switch one screen at a time in this order: welcome, sign-up and log in, dashboard and wallet, send money with review and receipt, Verify, bills, savings and loans, statement and inbox. Generate TypeScript types from OpenAPI rather than hand-writing them, as the mobile plan expects. Keep Try demo and the lab separate, keep Command on its own pages and gates, and keep the simulation label visible everywhere. Rerun the existing Chrome checks against each new screen, and test keyboard use, empty, loading, offline and expired states at 360, 768 and 1440 px. Record T08, T11 and the usability target. No hosting, analytics, web fonts or third-party scripts.

## M6 • Verify before release

Read docs 04, 08 and 09. Inventory T01–T12 and applicable T13–T23 checks. Close the highest-risk gap first. Run isolated checks with no cloud load. Verify secret scans, dependencies, rollback, budgets and memory. Document the candidate topology and fallback without provisioning or publishing. Separate blockers from measured evidence.

## M7 • Optional systems work

Pick one proven bottleneck. Demonstrate baseline behaviour, add one bounded change and compare measurements. Introduce Kafka only after a second real consumer, preserve outbox idempotency and rehearse duplicate delivery. Use local Kind and tracing separately to respect 16 GB RAM. Keep all cloud changes as proposals.

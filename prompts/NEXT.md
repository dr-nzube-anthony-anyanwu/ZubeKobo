# Implementation prompts for later sessions

Copy the standing instructions and one phase section below. Work through the phase until its visible result works and its checks pass. Start a new session at phase boundaries. Keep only one coding assistant editing at a time.

## Standing instructions

Read AGENTS.md, README.md, docs/implementation.md, PHASES.md and applicable contracts and tests. Inspect the actual repository and Git state. Find the first unfinished part of the named phase. Explain the phase with a concrete example and list the affected files. Build each behaviour test-first, then continue to the next behaviour in the same phase without waiting, until the phase's visible result works. Run all relevant checks, inspect the diff, commit at safe checkpoints and update README.md, PHASES.md and docs/implementation.md at the end of the phase. Preserve unrelated files. Do not invent results. Explain the Java or Go syntax I need to understand. Finish with one practical exercise. Never print secrets, provision paid resources, publish remotely, deploy or change the persistent database without separate authorization. Keep money simulated and all assistant tests offline from LLM providers. Respect the [mobile plan](../docs/Mobile.md) when touching authentication or APIs.

## Phase A · Accounts

Read [Personal Banking](../docs/Personal-Banking.md), [ownership](../docs/P1-Ownership.md), document 04 and the [mobile plan](../docs/Mobile.md). Finish T15. Screen new passwords against an offline blocklist before hashing, then open the customer HTTP routes for pre-authentication, registration, login, current profile and wallet, activity renewal and logout behind disabled-by-default configuration. Use exact Origin, one-use browser proofs, HttpOnly cookies and session-bound CSRF. Add welcome, create account, log in and wallet pages in the existing static style, with Try demo kept separate. Provide a tested privileged provisioning step for the identity, finance, registration and throttle schemas. Apply it to the persistent database only after explicit approval and a backup. Test the full flow over HTTP on disposable PostgreSQL, including restart and return visits.

## Phase B · Personal banking with Verify limits

Read T16, T25, the transfer boundary in the ownership decision and [Verify](../docs/KYC.md), including its repository mapping. First add the `verify` history with the versioned limit policy, Unverified state at registration plus an additive backfill, the Tier 1 sample check and `GET /customer/limits`. Write failing T25 limit tests before any transfer code. Then add registered transfers by wallet reference with a server-held review, confirmation proof, per-payment and Lagos-day limit checks inside the posting transaction, scoped receipts, activity and statements, plus a dashboard showing what remains today. Reuse ordered locks, idempotency and reconciliation. Repeat T03, T04 and T09 on the registered ledger. No cosmetic upgrade button without server enforcement.

## Phase C · Verify

Read [Verify](../docs/KYC.md), T26 and N08. Add Tier 2 and Tier 3 applications with allowlisted fixtures only, the optional on-device camera step with a sample alternative, sample address and bills, status, history, notices and the labelled simulated review. Prove that no image bytes leave the page and that customers cannot approve, skip or replay decisions.

## Command · After P1

Verify T13–T15 and T17 against actual code. If a prerequisite is absent, address only the first missing access control. Once verified, start with failing authorization, masking and counting tests for GET /api/v1/command/overview. Use T18, committed records and explicit unavailable states. Stop before the feed or UI. Never create real staff credentials, provision an owner, enable sensitive actions or connect preview data to private APIs.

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

## M5 • Next.js public banking experience

Follow guides/PRODUCT.md and guides/PRESENT.md. Build one verified customer flow at a time. Keep no-registration sessions behind Try demo. Use an allowlisted same-origin proxy. Private Command has separate staff gates. Public presentations use isolated samples only. Test keyboard, empty and failure paths at 360, 768 and 1440 px. Record T08, T11 and applicable expansion evidence.

## M6 • Verify before release

Read docs 04, 08 and 09. Inventory T01–T12 and applicable T13–T23 checks. Close the highest-risk gap first. Run isolated checks with no cloud load. Verify secret scans, dependencies, rollback, budgets and memory. Document the candidate topology and fallback without provisioning or publishing. Separate blockers from measured evidence.

## M7 • Optional systems work

Pick one proven bottleneck. Demonstrate baseline behaviour, add one bounded change and compare measurements. Introduce Kafka only after a second real consumer, preserve outbox idempotency and rehearse duplicate delivery. Use local Kind and tracing separately to respect 16 GB RAM. Keep all cloud changes as proposals.

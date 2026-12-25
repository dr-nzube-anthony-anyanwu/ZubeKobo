# ZubeKobo | Implementation roadmap

**10 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Delivery phases

**23 December 2026 · Planning decision.** Work is delivered in larger phases, each ending in something a person can open and use in a browser. P stages and M milestones below still define scope and gates. A phase groups them. Inside a phase, every behaviour still starts with a failing test, and all ledger and access invariants stay unchanged. Commit at safe checkpoints during a phase. Update README, PHASES and the implementation history fully at the end of each phase.

| Phase | Groups | Visible result |
|---|---|---|
| A · Accounts | Rest of P1.3 | Create account, log in, log out and return to your own wallet with its ₦100,000 opening balance. Try demo stays separate. |
| B · Personal banking | P2, Verify core | Reach Tier 1, then send to another registered wallet within per-payment and Lagos-day limits, with review and confirm, receipts, activity, statements and a dashboard. |
| C · Verify | [KYC](KYC.md) Tiers 2–3 | Selfie step on the device or a sample, sample address and bill, status, history, notices and a simulated review. |
| D · Payments engine | Rest of M3, then P4 | Settle or release holds, run the Go simulator as a service and pay simulated electricity bills. Bill holds join the daily pool. |
| E · Savings and loans | P3, P5 | Savings goals, loan application, disbursement and repayments. |
| G · Everyday banking | Rest of P2, P6 statements and notifications | **Complete 23 Dec 2026.** Unified statement, period statements, saved recipients and inbox. |
| F · Staff and Command | P1.4, Command 1–5 | **Complete 23 Dec 2026.** Separate staff login with MFA and the private owner dashboard, including verification review. Authenticator codes now, passkeys at release. |
| H · Account numbers | [Specification](ZubeKobo-Account-Numbers.md) | **Complete 24 Dec 2026.** Ten-digit account numbers, Send by number, Receive with share card and QR. |
| M5 · New customer pages | M5 | **Complete 24 Dec 2026.** Every customer screen in Next.js at `/`; previous pages at `/classic`. |
| I · Transaction approval | [Specification](ZubeKobo-Transaction-Security.md) | **Complete 24 Dec 2026.** PIN or passkey for every money action, lockout, freeze, sessions, staff PIN reset review, Security Centre, Shield observing only. |
| M4 · Shield and insights | M4, P6 | **Complete 24 Dec 2026.** Risk model on synthetic data, Java review policy with real holds released or rejected in Command, checked AI explanations and monthly insights (OpenRouter, capped spend). |
| M6 · Release checks | M6 | **In progress since 24 Dec 2026.** Scans clean after fixes, T01–T27 register, performance targets N03 and N03a met locally. See the [release register](M6-Release-Checks.md). |
| Later | M7, M8 | Optional depth and the [mobile app](Mobile.md). |

## Product workstreams

**18 December 2026 · Planning decision.** Keep M0–M7 as engineering milestones. P1–P6 describe product delivery and replace the old catch-all P1 label. Week estimates below are historical planning aids. The private Command sequence follows [the founder brief](Command.md#implementation-slices). See [the stage tracker](../PHASES.md#customer-stages) for current verification. P1.1 isolation and P1.2 internal registration have local evidence. Customer-facing access remains pending.

| Order | Smallest useful delivery | Gate |
|---|---|---|
| P1.0–P1.1 | First write T13 on the real prior schema. Separate customer, demo and staff roots, privileged provisioning, grants, audit and session lifecycle. No new public surface. | Demonstrate purge isolation, bounded cleanup and deny-by-default policies on disposable PostgreSQL. |
| P1.2 | Fictional signup, normalized username, persistent profile, one ZK wallet and one proposed ₦100,000 balanced opening credit. | T13–T14 including concurrent collision, rollback and restart. |
| P1.3 | Customer login, resume, logout, personal account read, expiry, CSRF, throttling and safe recovery policy. Keep Try demo independently accessible. | T15 and existing demo regressions. |
| P1.4 / Command 1 | Exercise controlled staff bootstrap, MFA enrollment and recovery, revocation, explicit permissions and access audit. No staff data widgets. | T17 and isolation tests before any overview. |
| P2 | Personal dashboard, beneficiary book, review, authorization, customer transfers, scoped receipts, activity filters and statements. | T16 plus registered concurrency and reconciliation. |
| P3 | Dedicated savings subaccounts, deposits, flexible withdrawals, optional target dates, progress and history. Celebrate without spending. Defer schedules and interest. | T20 and P2 spending race. |
| P4 | Prepaid simulated electricity, catalogue, fictional meter confirmation, fee, pending tracking, receipt and unusable token. Later airtime, data and TV. | M3 settlement, release, restart and T05 before bill settlement. Then T21. |
| P5 | Fictional eligibility and reason, application, explicit quote acceptance, loan receivable, one disbursement, schedule, repayment and monitoring. | T22, including concurrency and no silent debit. |
| P6 | Unified statement, receipt search, notification inbox, personal analytics, deterministic alerts and evidence-based summaries. | T23, M4 gates before AI and T12 privacy checks. |

The initial loan is fee-free. Show principal, fees, total, installments and due dates before acceptance. Persist terms, disbursement, amount paid, outstanding, repayment history and next amount due. Allocate partial and early payments oldest first in the same transaction as the debit. Place integer rounding remainder in the final installment. Use an injected Africa/Lagos clock. No real bureau, penalties, collections, automatic debit or AI approval.

### Command delivery after P1

1. Complete the staff foundation in P1. No hidden admin shortcuts.
2. Write failing denial and redaction tests for [overview](06-Contracts.md#private-command-api), then implement a read-only Spring projection. Require T17 and the available T18 fixtures before UI. Mark unconnected modules explicitly.
3. Add authorized, masked, cursor-paginated activity using committed events, stable IDs and deduplication. Verify revocation during pagination.
4. Build the private overview and separate read-only sample preview. Add domain widgets only after their modules pass. Use the source and freshness rules in the contract.
5. Verify T18–T19, cleanup, accessibility and cache clearing. Later consider separate staff management, assigned investigations and executive reports. Require scoped exports, independent approval where necessary and T23 before read-only assistance.

**Scheduling.** P1 planning and isolation tests can proceed before bill settlement. Coordinate migration numbers at implementation time. M3.9 remains the next provider task. Neither P1 nor Command makes the existing M3 exit complete.

## First working release

Plan around 8–12 hours per week. The week ranges are estimates for a learner. Move forward on demonstrated behaviour. Each milestone produces a reviewable change, a failing-then-passing test and a short explanation in Dr. Tony’s own words.

### M0 · Week 1 · Repository and security

Open the project root in VS Code. Read AGENTS.md and documents 01–04. Inventory tools. Initialize source control if needed. Add scoped ignore rules, placeholder configuration, a synthetic data policy, first threat record and secret scanning. Record why Java owns balances.

**Exit.** Review staged paths, run a local secret check and verify a clean Windows setup guide. No cloud accounts, credentials or live APIs needed.

### M1 · Weeks 2–3 · Java fundamentals

Build a pure Java Money value and an in-memory two-account exercise. Represent kobo exactly. Test invalid amounts, overflow, insufficient funds and replay. Separate domain rules from Spring annotations. Replace the in-memory implementation at M2.

**Exit.** Explain the ₦20,000 example, write one extra test unaided and show why an in-memory map cannot protect multiple application instances.

### M2 · Weeks 4–6 · Persistent core

Add Spring Boot, Flyway, PostgreSQL and Testcontainers. Build sessions, authorization, journal constraints, idempotency and reconciliation. Implement the internal transfer contract and API fixtures. Add a minimal web flow for the normal receipt.

**Exit.** Demonstrate T01–T04 and T09 for internal payments. Verify access controls before exposing any network-facing demo.

### M3 · Weeks 7–9 · Go payments

Define a simulator contract first. Build Go handlers, cancellation, bounded concurrency and a deterministic delayed provider. Add Java reservations, outbox leases and status recovery. Protect all internal requests.

**Exit.** T05 and the reservation race pass after a restart. Explain why a timeout cannot be treated as a decline.

## From prototype to portfolio

### M4 · Weeks 10–12 · Intelligence

Build the synthetic dataset, rule baseline and Python scoring contract. Implement the risk fixture and reviewer rejection. Add evidence-based templates before enabling OpenRouter. Run the bounded model comparison and retain the evaluation report.

**Exit.** T06 and T07 pass with live inference disabled. Demonstrate model and rule outputs separately. Document model limitations.

### M5 · Weeks 13–16 · Public product experience

Build responsive customer views against verified APIs. Keep the no-registration Lab behind Try demo. Private Command follows its own authorization gates. Only a clearly labelled sample preview belongs in public demonstrations. Ask five first-time visitors to attempt the guided path.

**Exit.** Review T08, T11 and the product usability target. Capture a short walkthrough showing actual receipt and reconciliation evidence.

### M6 · Weeks 17–20 · Release candidate

Run performance and security gates. Build reproducible images. Rehearse migrations, rollback and budget cutoff. After authorization, test the candidate free topology. Measure memory, cold starts and monthly usage projections.

**Exit.** Complete document 09, publish only verified results and keep a private issue list for limitations. If hosting exceeds limits, reduce the live scope openly.

### M7 · Weeks 21–28 · Optional depth

Add one independent consumer before Kafka. Compare outbox-only and streaming recovery. Instrument Go and Java traces. Run a local Kind deployment with manifests and resource limits. Add an OpenTofu plan only for a specific supported target. Create a read-only LangGraph investigation after the basic explanation passes.

### M8 · Mobile application

Requirements live in [the mobile plan](Mobile.md). Start after phases A–E and the M6 release checks. On 24 December 2026 the owner approved starting early, with M6 still open: M8.0–M8.1, a fixture-only Expo Go preview, is built ([record](Mobile.md#m80m81--expo-go-preview-24-december-2026)); M8.2–M8.3 added sign-in, devices and connected reads, M8.4 transfers and bills approved with the PIN ([record](Mobile.md#m84--money-with-the-pin-built-25-december-2026)), M8.5–M8.8 the rest of the website and dark mode, and M8.9 an installable APK ([record](Mobile.md#m89--installable-app-and-emulator-25-december-2026)). Push, phone passkeys and iOS remain. The original scope: Add an Expo, React Native and TypeScript app under `mobile/` with a client generated from the OpenAPI file. Add native sign-in on its own Spring Security chain, device registration and revocation, refresh-token rotation, secure storage, biometric unlock and push delivery from the outbox. Never relax browser CSRF or Origin checks to serve the app. No secrets in the bundle.

**Exit.** T24 passes on an Android emulator and an iOS simulator. The same customer sees the same records on web and phone. Revoking a device denies its next call.

### Defer first if time slips

Defer savings, bills, PDF statements, extra payment routes and complex agents before cutting ledger tests, authorization, accessible demo states or recovery checks. Record any scope change in the PRD and affected tests.

[Project index and coding instructions](../AGENTS.md)

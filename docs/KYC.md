# ZubeKobo Verify | Tiered KYC simulation and transaction limits

23 December 2026 • Proposed addition to personal banking and Command • No real identity verification or funds

## Scope and sequence

Check the current repository before implementing. Link this document from AGENTS.md, PHASES.md and the PRD. Design ownership alongside persistent registration (P1). Implement a server-side limit check before exposing registered customer payments (P2). Preserve any ongoing payment recovery work. Extend bills at P4 and reuse the contracts for React Native at M8. No requirement for an AI model or paid identity provider.

## Customer journey

Registration opens the personal dashboard. Display “Finish setup” until the basic check passes. Allow browsing and viewing the proposed one-time fictional opening grant. Disable outgoing payments until Tier 1. The opening grant must not repeat on upgrade. No repeated verification at each login.

| Approved tier | Simulation requirement | Per payment | Daily outgoing |
|---|---|---:|---:|
| 1 · Basic | Confirm a prefilled synthetic identity and complete a simulated identity check | ₦25,000 | ₦50,000 |
| 2 · Plus | Complete a guided selfie step or use a sample, then run a mock identity match | ₦100,000 | ₦200,000 |
| 3 · Enhanced | Select a fictional address and a sample utility bill, then obtain simulated review approval | ₦500,000 | ₦1,000,000 |

These are proposed demo limits, not Nigerian regulatory limits. Tier affects the amount permitted, never the actual wallet balance, interest, credit eligibility or administrative privileges. Use a separately seeded high-balance test account to demonstrate Tier 3.

Home → Profile → Verification & limits. Show approved tier, per-payment cap, daily cap, used, reserved, remaining and reset time. Explain the next benefit before asking for any action. Show “Highest tier reached” at Tier 3. Keep the old tier while a request is pending or rejected. Give a specific fictional reason and allow correction. Never silently resubmit a previously rejected transfer after approval.

## Privacy by design

- Use fictional records such as DEMO-ID-01 and SAMPLE-BILL-01. Do not offer free-form BVN/NIN, document or home address input. Bundle watermarked mock bills and a sample avatar. No external verification service.
- Default to “Use sample”. Offer “Try camera” only after a plain-language explanation and an explicit click. Show a live front-camera preview, frame, capture, retake, cancel and continue. Render the captured image only in temporary local memory. Stop camera tracks after capture, cancel, navigation or backgrounding. Clear buffers, object references and temporary URLs when done. Test on localhost or HTTPS.
- Offer the sample route on denial, missing camera or unsupported devices. Never upload media, store selfies, create face templates, log image content or send it to analytics, OpenRouter, Codex or Command. Exclude the screen from session recording. Disable real capture on clients that cannot guarantee the stated behaviour.
- A selfie preview is not liveness detection or proof of identity. Label all decisions simulated. Use server-owned sample outcomes. The camera is optional UX and confers no trust. Never accept a browser claim that a person is verified.

## Server model and workflow

Java Spring Boot owns the approved tier and all authorization. PostgreSQL stores the durable customer relationship, approved tier, versioned policy, application ID, requested tier, fixture references, state, timestamps, reason code and redacted audit trail. Never attach durable tiers to a short-lived login session.

Only the next tier can be requested. Enforce one open application per customer and target tier. Allow DRAFT → SUBMITTED → IN_REVIEW → APPROVED or REJECTED. Allow deterministic auto-review of synthetic Tiers 1 and 2. For Tier 3 provide a simulated review queue and a clearly labelled deterministic review for unattended demonstrations. Keep deliberate mismatch cases for rejection tests. Make the approval and tier change atomic and idempotent. Prevent stale approvals and duplicate updates.

Proposed contracts, subject to current API conventions:

- GET /api/v1/me/limits returns tier, currency, perPaymentKobo, dailyKobo, postedTodayKobo, activeHoldsKobo, remainingKobo, resetsAt and policyVersion.
- POST /api/v1/me/verification-applications accepts the next requested tier and allowlisted fixture IDs only. Require idempotency. GET by ID checks ownership. Never trust a supplied owner, approved tier or reviewer role.
- POST /api/v1/command/verification-applications/{id}/decision requires an explicit reviewer permission, staff MFA, a reason and audit record. Forbid self-approval. Platform owner remains read-only by default. Public Command preview has no private reviewer capability.

## Financial rules

Use integer kobo and checked arithmetic. Start with one daily outgoing pool for customer transfers and bill payments across web and mobile. Exclude opening grants, incoming payments, own savings movements and loan flows. Apply separate controls to those flows. Do not permit a savings or loan endpoint to transfer directly to another customer.

Use Africa/Lagos calendar days, with UTC timestamps and a server clock. Remaining = max(0, daily cap minus qualifying posted payments today minus all active qualifying holds, including unresolved earlier holds). Available wallet already excludes held funds. Maximum new payment = min(available wallet, remaining, per-payment cap). Show the binding reason when a request fails.

Claim the idempotency key and validate its payload before quota evaluation. Return the original decision on retry. Serialize all relevant writes per customer across instances with PostgreSQL, following a consistent lock order with existing account locks. Re-read approval, available funds and daily usage after locking. Include reservations, final settlement, release and tier changes in the locking design. Never hold locks across provider calls. Commit the limit decision, hold or posted amount, journal and audit effects atomically as applicable.

UNKNOWN keeps its hold across midnight. Upon success atomically replace the hold with one posting on the settlement day. A definitive failure releases it once. Do not block completion of an already authorized hold because the day changed. Reversals do not replenish daily quota in this first policy. A declined payment uses no quota. Never auto-split payments.

## Command and security

Show tier distribution, upgrade backlog, review time, rejection reasons and limit declines. Use masked references only. Preserve scoped access, session rotation, CSRF, rate limits, generic errors for foreign IDs, audit integrity and revocation. No direct tier edits through the dashboard. Keep test fixtures separate from aggregate registered metrics.

## Acceptance tests

1. New signup reaches setup. Completing Tier 1 twice creates only one approval and one initial wallet grant. Logout and restart preserve the tier.
2. Tier 1 accepts ₦25,000 and refuses ₦25,000.01. Two ₦25,000 payments consume the day. One further kobo fails. An identical retry returns its original receipt.
3. Spend ₦40,000 in two transfers. Request ₦15,000. Show ₦10,000 remaining. Approve Tier 2 and verify ₦160,000 daily headroom before wallet constraints. No balance change on approval.
4. With ₦10,000 remaining, race two ₦8,000 payments on different connections. At most one succeeds. Repeat with a transfer versus a bill hold.
5. At 23:59 Lagos time reserve ₦8,000. Simulate a lost response, midnight and restart. Hold counts exactly once. Test late success and definitive failure separately.
6. Reject skipped tiers, customer-forged approval, unauthorized staff decisions, foreign applications, repeated decisions and stale review versions. Test rejected and resubmitted upgrades.
7. Camera denial, cancellation, retake and sample flow work. Verify no photo bytes in network traffic, persistent browser storage, logs, database, telemetry or Command. Check keyboard and phone layouts.
8. Web and mobile read the same tier and daily pool. Until mobile exists, use two API clients and mark native testing pending.

## Paste into Claude Code

Read AGENTS.md, README.md, PHASES.md, docs/implementation.md, docs/ZubeKobo-Personal-Banking.md, docs/ZubeKobo-Command.md and docs/ZubeKobo-KYC.md. Inspect Git status and actual source before assuming a milestone. Preserve all existing work, authentication checks, ledger invariants and recovery tests.

Integrate this simulated tier system into the roadmap and affected PRD, API, data model, threat model and testing documents. If durable identity is missing, document the dependency and prepare pure Java policy tests in isolation. If available, implement the first verified slice covering Tier 1, authenticated limits readout and atomic payment limits with disposable PostgreSQL tests. Do not expose a cosmetic upgrade button without server enforcement. Then proceed in later slices through Tier 2 local preview, Tier 3 sample bills and scoped Command review. Preserve continuity with the current milestone.

Use synthetic data only. No real documents, external identity services, biometric processing, paid calls, live payment providers, destructive migrations or deployment. Run relevant tests. Explain actual changes, test evidence, remaining gaps and next step in plain English. Keep planned work separate from verified functionality.

## Repository mapping · 23 December 2026

Added after reviewing this brief against the working tree at phase A. The sections above remain the requirement. This section records how they fit the code.

- **File names.** This file is `docs/KYC.md`. The personal banking and Command briefs are `docs/Personal-Banking.md` and `docs/Command.md`.
- **States.** A new account is **Unverified** ("Finish setup") with outgoing payments disabled. Registration inserts that state in the same transaction that creates the wallet. A one-time additive migration gives the same state to customers created before Verify, including the local phase A accounts.
- **Routes.** These follow the existing `/api/v1/customer` browser chain, with exact origin, session-bound CSRF and strict JSON: `GET /customer/limits`, `GET /customer/verification`, `POST /customer/verification-applications`, `GET /customer/verification-applications/{id}` and `GET /customer/verification/history`. The future native chain in the [mobile plan](Mobile.md) serves the same resources. Command decisions use `POST /api/v1/command/verification-applications/{id}/decision` under the staff chain.
- **Data.** A separate `verify` schema and Flyway history added by the existing provisioning sequence. Tables: `limit_policy` (versioned), `customer_tier`, `application`, `event` (append-only) and `notice`. Only fixture IDs are stored. The customer role submits and reads its own rows through functions. Only `zk_verify_decider` records decisions and changes tiers. Approval and tier change commit together, guarded by the application's state and version.
- **Locking.** The registered transfer locks the sender's customer tier row for share, then the two ledger accounts in ascending UUID order. Approvals lock the same tier row for update, so a payment and an approval never interleave. The daily sum is read in a fresh statement after the locks.
- **Phases.** [Phase B](10-Roadmap.md#delivery-phases) delivers Unverified and Tier 1, the policy table, `GET /customer/limits` and enforcement in registered transfers. Phase C delivers Tiers 2 and 3, the camera and sample selfie, sample bills, status, history, notices and the simulated review queue. Phase D adds bill holds to the daily pool and the midnight UNKNOWN cases. Phase F adds Command review and analytics.
- **Browser.** Only the account page sends `Permissions-Policy: camera=(self)`. Every other page sends `camera=()`. The content security policy stays `connect-src 'self'`.
- **Status 23 December 2026.** Phase B is implemented and verified on disposable PostgreSQL and in Chrome: Unverified, Tier 1 with DEMO-ID-01 to 03, the version 1 policy, `GET /customer/limits`, `GET /customer/verification`, `POST /customer/verification-applications` and enforcement in registered transfers. Active holds count as zero until registered provider holds exist in phase D. Phase C added Tiers 2 and 3 on the same day. SELFIE fixtures DEMO-SELFIE-00 (on-device camera step), 01 and 02. ADDRESS fixtures DEMO-ADDR-01 and 02. BILL fixtures DEMO-BILL-01 to 03. IN_REVIEW with the labelled simulated reviewer (`zubekobo.verify.review-delay-seconds`, default 20). Notices, history and `Permissions-Policy` camera rules.
- **Phase D.** Bill holds now count: remaining is the daily limit minus posted transfers and settled bills today minus every active hold, whatever day it was placed. Available funds exclude holds. A hold placed before midnight still counts until it settles (as an outflow on the settlement day) or is released.
- **Phase E.** Loan quotes and acceptance require Tier 2 or higher, checked in Java and re-checked in PostgreSQL at acceptance. Savings movements, loan disbursements and repayments are excluded from the daily payment pool.
- **Traceability.** FR21–FR23 and N08 in [document 02](02-SRS.md). The eight acceptance tests above are grouped as [T25–T27](09-Testing.md#expansion-acceptance-catalogue).

- **Phase F.** With `zubekobo.command.enabled=true`, Tier 3 applications wait for a person holding VERIFY_REVIEW in Command, who must enter an authenticator code within five minutes of the decision. The decision is recorded as STAFF with the reviewer's ID and audited. The route is `POST /api/v1/command/reviews/{requestKey}/decision`, not the path planned above. With Command off, the labelled simulated reviewer still decides. Command shows tier counts, applications in review, and decisions in the range.

- **Story v2 · typed practice entry (24 December 2026, owner request in [docs/story](story/ZubeKobo-Story-Verify-v2.md)).** This replaces the earlier rule "do not offer free-form BVN/NIN, document or home address input" with a narrower one: no real-world identity input of any kind, and only constrained fictional formats. At every tier the customer can choose **Enter fictional details** (offered first) or **Use a sample**; the samples and their rejection paths are unchanged. Formats: alias `Demo-` plus 2–18 letters and practice NIN code `ZK-NIN-####` (Tier 1); practice passport or licence, `ZK-ID-####`, and the on-device camera step or sample portrait A or B (Tier 2); `Unit 1–999, Demo <3–18 letters>`, electricity or water, `ZK-BILL-####` (Tier 3). Java checks the formats again, refuses eleven-digit or other long digit runs as `REAL_ID_REFUSED`, maps each entry to one allowlisted `DEMO-TYPED*` code ([verify V5](../services/core/src/main/resources/db/verify/V5__typed_practice_entry.sql)) and keeps no raw value: not in the database, logs, errors, URLs, browser storage, Command or prompts. A browser can never submit a `DEMO-TYPED*` code directly. A practice code ending in 0000 deliberately simulates a failure (expired document, or an out-of-date bill), and sample portrait B the retake case, so the rejection paths can be practised on both paths. Tier 3 still waits for a Command reviewer (or the labelled simulated reviewer when Command is off). Limits, the tier sequence, one open application, five applications per Lagos day and idempotent replay are unchanged. Evidence: TypedVerifyHttpTests (all eight typed/sample sequences), CommandHttpTests (a typed Tier 3 rejected by staff), `story-verify-browser-check.cjs`.

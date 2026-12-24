# ZubeKobo | Software requirements

**02 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Functional contract

These requirements describe the target system. The identifiers connect product behaviour to tests in document 09. All amounts in service contracts are integer kobo. Display amounts in naira only at the UI boundary.

### Original requirements · implementation varies by milestone

FR01–FR03 describe the existing demo scope. Registered operations use FR09–FR12 below with the same ledger guarantees. FR04–FR08 apply within their authorized scope. The paired entry inspector and Lab grants stay demo-only.

- **FR01 · Session.** Issue a random session with a 30-minute absolute lifetime. Seed a fresh ledger. Bind each object to that session. Reset revokes access to old references and creates a new session.
- **FR02 · Transfer.** Accept only positive whole kobo between distinct, active, same-session NGN accounts. Verify source ownership and funds inside the posting transaction. Reject fractions, excess amounts and unknown fields.
- **FR03 · Replay.** Scope each command key to session and operation. A retry with identical normalized fields returns the same resource. A changed payload under that key produces a conflict.
- **FR04 · Evidence.** A posted transfer has one immutable journal, balanced entries, a timestamp and a receipt. History supports stable cursor pagination. Reconciliation reports discrepancies without altering records.
- **FR05 · Provider.** Reserve funds before simulated dispatch. Resolve ambiguous results against the original provider reference. Never release or redirect solely because of a timeout.
- **FR06 · Review.** Hold a suspicious request before dispatch. Show reason codes and allow a separate sandbox reviewer to reject it. No reviewer may post money directly.
- **FR07 · Explanation.** Provide a short summary grounded in authorized evidence for the current audience. An unavailable model returns a labelled template. No generated text changes financial state.
- **FR08 · Lab.** Run only predefined scenarios on fresh fixtures. Provide observed results, correlation IDs and safe reset. Disallow arbitrary fault parameters.

### Expansion requirements · planned

| ID | Required result | Proof |
|---|---|---|
| FR09 · Identity | Real sandbox registration, login, session rotation, logout and return to a persistent fictional profile. No promotion from demo or public staff enrollment. | T13–T15 |
| FR10 · Ownership | Exactly one primary NGN wallet and opening grant per customer, unique non-bank reference, persistent history, dashboard, available and held kobo. | T13–T16 |
| FR11 · Transfers | Resolve a registered recipient by full reference or an owned beneficiary. Confirm exact details with a single-use authorization. Derive source from the principal. Deduplicate across logins. | T16 |
| FR12 · Privacy | Both participants can retrieve their authorized receipt and activity. Statements, downloads, saved beneficiaries and notifications remain owner-scoped. | T15–T16, T23 |
| FR13 · Savings | Dedicated subaccounts, goals, progress, optional target dates, deposit and withdrawal history. Close only when empty. | T20 |
| FR14 · Bills | Synthetic catalogues, prepaid electricity first, validated review, hold, status, one unusable token on success and a reprintable receipt. | T05, T21 |
| FR15 · Loans | Fictional eligibility and application, quote, acceptance, one disbursement, persistent schedule, partial and early repayment, arrears and closure at zero. No automatic debit. | T22 |
| FR16 · Intelligence | Personal analytics, fraud signals, notifications and evidence-constrained explanations. No model authority over access, lending or money. | T06–T07, T23 |
| FR17 · Command access | Separate staff identities, controlled first owner, mandatory MFA, explicit grants and immediate revocation. No implicit privileges or self-assignment. | T17 |
| FR18 · Command oversight | Authorized aggregates, masked activity, service health, reconciliation, security and cost monitoring, audit and executive reports. Isolated presentation preview. | T18–T19 |
| FR19 · Staff operations | Future scoped staff administration and time-limited investigations require distinct permissions and audit. High-impact actions need independent approval. No direct financial edits. | T17–T19 |
| FR20 · Executive assistance | Future read-only answers use only authorized projections and cite their sources. No private conversations, unrestricted search, actions or invented figures. | T19, T23 |
| FR21 · Verification | Every registered customer has a durable [Verify](KYC.md) state: Unverified, Tier 1 Basic, Tier 2 Plus or Tier 3 Enhanced. Customers request only the next tier using allowlisted synthetic fixtures. A server-side simulated verifier or authorized staff decides. Approval and tier change are atomic, idempotent and audited. | T26 |
| FR22 · Transaction limits | Java enforces per-payment and Africa/Lagos daily outgoing limits for the approved tier inside the posting transaction. Count posted transfers, posted bills and active holds. Claim the key before evaluating quota. Serialize per customer across devices and instances. A decline uses no quota. Report used, reserved, remaining and reset time. | T25 |
| FR23 · Verification oversight | Command shows tier distribution, backlog, review time, rejection reasons and limit declines with masked references. Decisions need `verify.review`, staff MFA, a reason and audit. No self-approval or direct tier edits. | T27 |

**N06 · Durability.** Login expiry, logout, revocation, restart, demo reset and cleanup must not change registered profiles, money, holds, goals, loans or audit evidence. A durable worker can complete previously authorized work after logout.

**N08 · Identity data minimization.** Never request, store or transmit a real BVN, NIN, identity document, address, utility bill or facial image. Offer no free-text identity or upload fields. A camera preview stays in local memory, stops after use and confers no trust. Store only fixture IDs, states, reasons and timestamps.

**N07 · Least privilege.** Enforce realm, current permissions, MFA and resource scope at the server on each request. Minimize returned fields, cap requests and page sizes, clear private caches and audit access. Deny access when authorization state is unavailable.

## State and quality rules

### Transfer lifecycle

Internal transfers post or decline in a single database transaction. A validated provider request starts in RECEIVED. Only Java changes the stored financial state.

- RECEIVED → DECLINED on invalid business conditions, REVIEW on risk or missing risk evidence, or RESERVED after funds checks and an approved risk decision.
- REVIEW → DECLINED on reviewer rejection. The first release has no manual approval path. REVIEW takes no reservation and cannot dispatch.
- RESERVED → POSTED on confirmed success, DECLINED on definitive failure, or UNKNOWN on an uncertain outcome. Keep the reservation in UNKNOWN.
- UNKNOWN → POSTED or DECLINED only after verified final status. Repeated identical confirmations have no additional effect. Quarantine conflicting results for investigation.
- POSTED and DECLINED are terminal. A future reversal posts a separate linked journal. Never edit the original.

### Non-functional acceptance targets

- **N01 · Consistency.** Available funds equal posted balance less active reservations. Customer availability never drops below zero. Every posted journal sums to zero.
- **N02 · Access.** Deny foreign IDs consistently. Expired or revoked sessions lose access immediately. The 24-hour whole-world purge target applies only to expired disposable demos. Registered data follows N06.
- **N03 · Performance.** On a documented warm local run with 20 virtual users for five minutes, target p95 under 750 ms for internal transfers and under 1% unexpected errors. Exclude deliberate declines and report cold starts separately.
- **N03a · Approved transfers (added 24 December 2026).** A registered transfer with PIN approval, Shield and posting, on a documented warm local run with 10 virtual users for five minutes and a one-second pause per transfer, targets p95 under 1.5 s and under 1% unexpected errors, with zero ledger issues and no busy refusal counted as a failed PIN. The PIN hash (Argon2id, 19 MiB, 2 iterations) is a security floor and is never weakened to meet a time. Report the 20-user figure as a stress result.
- **N04 · Resilience.** A model timeout within the eight-second explanation budget returns a template. A provider timeout after three seconds returns a pending status. No indefinite browser spinner.
- **N05 · Usability.** At 360 px width, show amounts and actions without clipping. Complete the guided flow using the keyboard. Pair colour with text and announce status changes to assistive technology.

These are proposed engineering targets. Record measured results before making portfolio claims.

[Project index and coding instructions](../AGENTS.md)

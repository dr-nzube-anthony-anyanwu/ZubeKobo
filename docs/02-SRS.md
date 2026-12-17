# ZubeKobo | Software requirements

**02 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Functional contract

These requirements describe the target system. The identifiers connect product behaviour to tests in document 09. All amounts in service contracts are integer kobo. Display amounts in naira only at the UI boundary.

### Required behaviours

- **FR01 · Session.** Issue a random session with a 30-minute absolute lifetime. Seed a fresh ledger. Bind each object to that session. Reset revokes access to old references and creates a new session.
- **FR02 · Transfer.** Accept only positive whole kobo between distinct, active, same-session NGN accounts. Verify source ownership and funds inside the posting transaction. Reject fractions, excess amounts and unknown fields.
- **FR03 · Replay.** Scope each command key to session and operation. A retry with identical normalized fields returns the same resource. A changed payload under that key produces a conflict.
- **FR04 · Evidence.** A posted transfer has one immutable journal, balanced entries, a timestamp and a receipt. History supports stable cursor pagination. Reconciliation reports discrepancies without altering records.
- **FR05 · Provider.** Reserve funds before simulated dispatch. Resolve ambiguous results against the original provider reference. Never release or redirect solely because of a timeout.
- **FR06 · Review.** Hold a suspicious request before dispatch. Show reason codes and allow a separate sandbox reviewer to reject it. No reviewer may post money directly.
- **FR07 · Explanation.** Provide a short summary grounded in session evidence. An unavailable model returns a labelled template. No generated text changes financial state.
- **FR08 · Lab.** Run only predefined scenarios on fresh fixtures. Provide observed results, correlation IDs and safe reset. Disallow arbitrary fault parameters.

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
- **N02 · Access.** Deny foreign IDs consistently. Expired or reset sessions lose access immediately. Delete expired synthetic records within 24 hours as a complete session, preserving no partial ledger.
- **N03 · Performance.** On a documented warm local run with 20 virtual users for five minutes, target p95 under 750 ms for internal transfers and under 1% unexpected errors. Exclude deliberate declines and report cold starts separately.
- **N04 · Resilience.** A model timeout within the eight-second explanation budget returns a template. A provider timeout after three seconds returns a pending status. No indefinite browser spinner.
- **N05 · Usability.** At 360 px width, show amounts and actions without clipping. Complete the guided flow using the keyboard. Pair colour with text and announce status changes to assistive technology.

These are proposed engineering targets. Record measured results before making portfolio claims.

[Project index and coding instructions](../AGENTS.md)

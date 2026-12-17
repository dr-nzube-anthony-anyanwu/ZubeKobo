# ZubeKobo | Testing and quality assurance

**09 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Release acceptance suite

Each test starts from its own committed fixture. Run core integration tests on real PostgreSQL with Testcontainers. Keep time and provider outcomes controllable. Use JUnit for Java, Go testing with the race detector, pytest for Python and Playwright for browser flows.

### Required cases

- **T01 · FR01 / N02.** Open A and B. Request A’s receipt, statements and ledger using B. Expect 404 and no data. Reset A, then replay its old cookie. Expect 401. Advance time past expiry and verify cleanup.
- **T02 · FR02 / N01.** Start with ₦100,000 and ₦30,000. Transfer ₦20,000. Assert ₦80,000 and ₦50,000, one POSTED payment and two balanced entries. Reject zero, fractional kobo, overflow, self-transfer, wrong currency and insufficient funds.
- **T03 · FR03.** Submit ten simultaneous identical requests with a shared key. All successful reads resolve to one ID and one debit. Change amount with that key and expect 409. Repeat after discarding the first response.
- **T04 · FR04 / N01.** Fail after the debit insert before credit. Expect rollback of both entries, state and event. Run reconciliation. In an isolated test schema present a malformed fixture to the checker and confirm detection.
- **T05 · FR05 / N04.** Simulate provider success with a lost reply. Assert UNKNOWN retains the hold. Poll the original reference, confirm success twice and see one journal. Repeat with definitive failure and verify release without posting.
- **T06 · FR06.** Trigger the RISK fixture. Expect REVIEW with no debit or dispatch. Customer rejection is denied. A valid sandbox reviewer can reject once. Repeated rejection has no financial effect.
- **T07 · FR07.** Mock missing keys, provider timeout, unsupported evidence, hostile descriptions and exhausted budget. Require TEMPLATE or explicit quota response. Verify no extra provider call.
- **T08 · FR08.** Run each allowlisted scenario. Reject arbitrary actions and verify the original session’s accounts remain unchanged.

## Concurrency, performance and evidence

### T09 · Race two real transactions

Use a fresh ₦100,000 source and two independent ₦70,000 requests with distinct keys and beneficiaries. Use separate database connections. Hold both workers behind a barrier until both are ready. Release simultaneously. Wait for both with a timeout.

Expect exactly one POSTED and one insufficient-funds decline, a ₦30,000 source balance, ₦70,000 total beneficiary increase and no stranded hold. Repeat 100 times with fresh fixtures. Repeat against a simultaneous provider reservation to test available funds. Fail on a deadlock that exhausts bounded retries.

### T10–T12 · Operational checks

- **T10 · N03.** Run k6 locally at 20 virtual users for five minutes after warm-up. Use independent funded fixtures and unique keys. Record p50, p95, p99, throughput, CPU, memory and unexpected error ratio. Reconcile afterward. Separate cold startup measurements.
- **T11 · N05.** At 360 px and desktop width complete the full path using keyboard navigation. Check focus order, screen reader status text, visible simulation labels, currency formatting and the offline preview.
- **T12 · Security.** Reject unsigned, expired and replayed service calls. Check CSRF, reviewer scope, rate limits, secret scanning and redaction. Verify that a provider outage never enables a direct client bypass.

### Release evidence

Pull requests run lint, unit, integration, contract and security checks. Before release add browser, fault, performance and AI evaluations. Use fake LLM responses in automation. Do not load-test public free endpoints.

Record commit, date, environment, fixture seed, command, expected outcome, observed outcome, evidence link and owner for every case. Mark skipped checks as unverified. Require all applicable tests and the thresholds in documents 02 and 07. Never publish estimates as benchmarks.

[Project index and coding instructions](../AGENTS.md)

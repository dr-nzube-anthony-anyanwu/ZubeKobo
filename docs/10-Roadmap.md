# ZubeKobo | Implementation roadmap

**10 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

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

Complete the responsive Next.js banking, Command and Lab views. Add the four scenario cards, a trace timeline, onboarding, no-registration reset and labelled fallback. Ask five first-time visitors to attempt the guided path.

**Exit.** Review T08, T11 and the product usability target. Capture a short walkthrough showing actual receipt and reconciliation evidence.

### M6 · Weeks 17–20 · Release candidate

Run performance and security gates. Build reproducible images. Rehearse migrations, rollback and budget cutoff. After authorization, test the candidate free topology. Measure memory, cold starts and monthly usage projections.

**Exit.** Complete document 09, publish only verified results and keep a private issue list for limitations. If hosting exceeds limits, reduce the live scope openly.

### M7 · Weeks 21–28 · Optional depth

Add one independent consumer before Kafka. Compare outbox-only and streaming recovery. Instrument Go and Java traces. Run a local Kind deployment with manifests and resource limits. Add an OpenTofu plan only for a specific supported target. Create a read-only LangGraph investigation after the basic explanation passes.

### Defer first if time slips

Defer savings, bills, PDF statements, extra payment routes and complex agents before cutting ledger tests, authorization, accessible demo states or recovery checks. Record any scope change in the PRD and affected tests.

[Project index and coding instructions](../AGENTS.md)

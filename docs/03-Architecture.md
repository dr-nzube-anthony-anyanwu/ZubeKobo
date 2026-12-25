# ZubeKobo | Technical architecture

**03 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Responsibilities and boundaries

Use one repository and a modular Spring Boot core. The M3.8 wallet uses static HTML and a PostgreSQL demo. Go runs in isolated tests. Python and Next.js remain planned. The [P1 ownership decision](P1-Ownership.md) separates access from money and inventories every affected store and handler.

### Planned access boundaries

~~~text
Customer origin → customer chain → active login → own resources → Java ledger transaction
Try demo        → demo chain     → demo_session → existing demo tables and reset
Private origin  → staff chain    → MFA + grants → masked read models + append-only audit
Sample preview  → sample API     → separate fixture store with no private connection
~~~

Route each host and exact path to one Spring Security chain. Reject ambiguous host, cookie or principal combinations. Protect pages, APIs, downloads, workers and nested resources independently. Keep a final deny-all chain. The future Next.js server forwards only allowlisted requests for its own audience. No browser talks directly to a database, Go, Python or the staff bootstrap process.

The registered ledger supports transfers between owners. The initiator owns the debit account. The counterparty is eligible to receive a credit without granting the initiator access to that wallet. A saved beneficiary is a private pointer. Resolve the target again at confirmation. Java authorizes both the command and subsequent participant-specific reads.

A durable provider worker accepts committed payment work under a service grant. Customer cookies, sessions and CSRF tokens cannot become queue credentials. Commit first, release locks, call the bounded Go simulator and then re-lock the payment to apply evidence. Keep M3.8's no-second-PUT rule and retain the hold through uncertainty. Go has no database or user administration authority.

Phase I puts a transaction-approval step between the customer chain and the ledger: `TransactionSecurity` verifies a PIN or passkey proof for each money request and records the attempt in the `security` schema, and only the approval-checking pool role (`zk_customer_approved`) can execute the money functions.

Command uses separate staff authentication and read-only projections from committed registered business records. Aggregate without account locks. Mask before serialization, audit accesses through a separate append-only writer and deny sensitive reads when required audit cannot be recorded. Exports and AI inherit the same restrictions. See [Command requirements](Command.md) and [planned APIs](06-Contracts.md#private-command-api).

### Clients

Today the browser pages are served by Spring. Later the Next.js web app, private Command and an Expo mobile app ([mobile plan](Mobile.md)) all call the same versioned `/api/v1` Java routes. Browser chains use HttpOnly cookies, exact Origin checks and CSRF proofs. A future native chain uses bearer tokens bound to an enrolled device. Both resolve to the same customer identity, and each session is revoked independently. No client computes balances or holds a backend secret.

### Ownership

- **mobile/** (M8) holds the Expo app. It talks to the Java API with its own native authentication and no database or service credentials: today over USB to the local core on loopback, and over TLS once hosted.
- **web/** will render the customer and Lab screens. The private Command entry point has a separate staff origin. Each uses its own same-origin proxy and no database credentials. The browser never chooses an upstream host.
- **services/core/** contains Spring Boot modules for sessions, accounts, transfers, ledger, review and reconciliation. Java owns the database, financial decisions, authorization and outbox. Keep HTTP controllers thin and make amounts explicit domain types.
- **services/pay/** implements the Go provider adapter, timeout handling, bounded workers and deterministic provider simulator. It cannot write balances. The first simulator derives status reproducibly from a signed scenario and stable reference so restarts cannot erase a result.
- **services/intelligence/** implements FastAPI scoring, evidence validation and optional OpenRouter calls. Pass a minimal feature snapshot. No database login or transfer execution tool.
- **infra/** holds Compose profiles and later deployment manifests. **tests/** holds cross-service fixtures and contract tests. Put Flyway migrations in the Java service.

### Why these boundaries matter

An internal transfer needs no network call beyond PostgreSQL. One transaction commits both entries, the receipt reference and the outbox event. A crash before commit changes nothing. A crash after commit is recovered by key lookup.

A provider payment crosses a service boundary. Use a reservation and a durable state machine so a lost reply cannot be mistaken for a failed payment. Do not hold account locks while waiting for AI or Go.

## Two journeys through the system

### Provider payment sequence

1. Java checks session, payload and command key. Persist RECEIVED and a payment ID. A competing caller can read that resource but cannot start a second dispatch.
2. Python evaluates the feature snapshot. Java applies policy and rechecks current funds under account locks. Persist REVIEW, DECLINED or a reservation and dispatch event atomically.
3. A Java worker claims the event with an expiring lease. Call authenticated Go with a stable provider reference. Go returns a final or uncertain result. A retry reuses the original reference.
4. Under a payment lock, Java consumes or releases the hold only for a definitive result. On uncertainty schedule a status lookup. A stale lease can be reclaimed safely.
5. The UI polls the Java status endpoint with bounded backoff. Stop after 30 seconds and show **Check again**. Resume pending work on the next wake-up.

### Events and visibility

Start with a PostgreSQL outbox and an in-process Java dispatcher. For a later Kafka profile, publish the same event envelope. Consumers deduplicate by event ID. Expect redelivery. Avoid claims of exactly-once network delivery.

Propagate a server-generated trace ID through every call. Log status, duration, operation and model version. Count pending payments, oldest pending age, unbalanced journals, denied access and template fallbacks. Keep identifiers out of metric labels.

### Decisions to revisit

Retain the outbox when free services sleep. No deadline relies on a sleeping worker. Add Kafka only after demonstrating a second independent consumer. Add Keycloak only if persistent human accounts become necessary. Keep local Kubernetes and monitoring separate from the public demo.

[Project index and coding instructions](../AGENTS.md)

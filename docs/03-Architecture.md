# ZubeKobo | Technical architecture

**03 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Responsibilities and boundaries

Use one repository and three backend applications. Start with a modular Java application. Add Go and Python at the milestones where they provide visible behaviour. The Next.js interface exposes one public entry point.

### Ownership

- **web/** renders the customer, Command and Lab screens. A same-origin server route forwards allowlisted calls to Java. It holds no database credentials. The browser never chooses an upstream host.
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

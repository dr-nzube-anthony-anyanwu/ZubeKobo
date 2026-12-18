# ZubeKobo | Database design and ERD

**05 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## PostgreSQL data model

Use a local PostgreSQL instance and a separate Neon database for the public demo. Java owns Flyway migrations. Use UUID primary keys, timestamptz in UTC, NGN currency and signed BIGINT kobo. Each child carries session_id and composite foreign keys to prevent cross-session references.

### Implemented through M2B.3

[V1](../services/core/src/main/resources/db/migration/V1__demo_session.sql) establishes demo_session with a UUID key, a unique 32-byte digest, a fixed 30-minute lifetime and an index for expiry cleanup. [V2](../services/core/src/main/resources/db/migration/V2__session_accounts.sql) adds accounts and opening journals. Composite keys bind both ends of each entry to one session. A deferred constraint verifies two distinct lines with net zero at commit. Runtime journal and entry privileges are limited to INSERT and SELECT. Reset marks a session revoked. Scheduled cleanup can remove only expired sessions and cascades to their accounts and journals. [V3](../services/core/src/main/resources/db/migration/V3__internal_transfers.sql) adds internal payments. transfer_claim owns the normalized SHA-256 digest and unique (session_id,kind,idempotency_key). Deferred and immediate foreign keys pair each claim with exactly one immutable payment at commit. The Java writer locks both accounts in ascending UUID order through a database function, then reads the latest committed sums. The function grants no account update rights.

A posted payment requires its exact pair of entries. A decline has no journal. Both decisions require a payment_audit row and one outbox event. The read-only ledger_issue view reports mismatched payments, unbalanced journals and negative customer balances. Future work includes holds, clearing accounts and actual outbox delivery. The V3 account check allows a third synthetic customer, Ife, for T09 fixtures. Ordinary sessions still create only Ada and Emeka. See [local recovery](../guides/POSTGRES.md) before changing the schema.

### Entity relationships

~~~mermaid
erDiagram
    SESSION ||--o{ ACCOUNT : owns
    SESSION ||--o{ PAYMENT : scopes
    ACCOUNT ||--o{ PAYMENT : funds
    PAYMENT ||--o| HOLD : reserves
    PAYMENT |o--o| JOURNAL : posts
    JOURNAL ||--|{ ENTRY : contains
    ACCOUNT ||--o{ ENTRY : receives
    PAYMENT ||--o{ RISK_CHECK : records
    PAYMENT ||--o{ OUTBOX : emits
~~~

### Keys and constraints

- **demo_session** stores token_hash UNIQUE, expires_at and revoked_at. **account** stores owner_ref, kind, status and currency. Unique (session_id, id) on scoped parents. Use separate CUSTOMER, OPENING and CLEARING accounts.
- **payment** stores source_id, target_id, kind, amount_kobo, state, request_hash, idempotency_key and provider_ref. Require positive amount, unequal endpoints and unique (session_id, kind, idempotency_key). Provider references are unique when present.
- **hold** has one row per provider payment with status ACTIVE, CONSUMED or RELEASED. **journal** has a unique payment_id when present. Opening journals use a distinct seed reference. **entry** has journal_id, account_id, line_no and nonzero signed delta_kobo. Unique (journal_id, line_no).
- **risk_check** stores score, model_version and reason codes. **outbox** stores event_id, payment_id, type, next_attempt_at, lease_until, attempts and delivered_at. Add scoped audit records and a separate short-lived nonce store. Opening journals have no payment.

## Posting and reconciliation

### Worked example

Create opening entries of +10,000,000 for Ada and +3,000,000 for Emeka against −13,000,000 on OPENING. For a ₦20,000 transfer post −2,000,000 to Ada and +2,000,000 to Emeka. The two customer balances become 8,000,000 and 5,000,000 kobo. The sum across all accounts remains zero.

### Posting protocol

1. In READ COMMITTED, claim the key using a unique insert. On conflict load the committed command and compare the canonical hash. Lock a provider payment before changing its hold.
2. Lock affected account rows in ascending UUID order with SELECT FOR UPDATE. Every money writer follows this rule. After acquiring locks, use a new statement to sum entries and subtract active holds. Recheck ownership and currency.
3. Use checked arithmetic. Decline insufficient funds without entries. For provider success consume the matching hold once and credit CLEARING. Insert journal, lines, state, audit and outbox together. Roll back on any error.
4. Enforce exactly two opposite lines for current journal types with a deferred constraint trigger on journal and entry changes. Reject empty journals. Prevent direct runtime changes to posted rows. Retry transient lock failures at most twice with the original key.

### Reconciliation query

~~~sql
SELECT j.id, count(e.line_no) AS lines,
       coalesce(sum(e.delta_kobo), 0) AS net
FROM journal j LEFT JOIN entry e
  ON e.session_id = j.session_id AND e.journal_id = j.id
GROUP BY j.id
HAVING count(e.line_no) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0;
~~~

Expect no rows. Also flag POSTED without a journal, terminal active holds and negative customer availability. Index entries by session and account, payment history by session, created_at and id, and pending outbox by next_attempt_at. Test migrations on empty and prior-version fixtures. See [PostgreSQL locking](https://www.postgresql.org/docs/current/sql-select.html).

[Project index and coding instructions](../AGENTS.md)

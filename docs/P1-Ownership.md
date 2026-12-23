# P1 decision · Who owns a wallet after logout?

**18 December 2026 · Proposed architecture with [customer isolation DDL](05-Database.md#p11-customer-isolation) under disposable test only**

[Personal banking](Personal-Banking.md) and [Command](Command.md) describe the target. Their M3.7 baseline predates [M3.8 recovery](implementation.md#resume-here). Preserve the verified demo and finish provider settlement as a separate engineering task.

## Decision

A login grants temporary access. A customer owns a wallet even with no active login. A ledger groups accounts that can transact together. Two customers need different owners in the **same registered ledger**. Giving each customer a private ledger would prevent a single balanced transfer. Sharing a login or authorizing everybody in that ledger would expose other customers.

Keep the existing PostgreSQL demo graph intact. Add separate schemas for customer identity, registered finance and staff security in the same PostgreSQL database. Use a restricted reporting schema for Command. Keep the modular Spring Boot core, JDBC transactions, Flyway and Testcontainers. Do not copy demo rows into registered tables, prolong demo expiry, make session keys nullable or introduce an interchangeable customer-or-staff identifier. No changes to applied migrations.

| Boundary | Authority | Lifetime and cleanup |
|---|---|---|
| Try demo | Existing opaque capability and demo CSRF proof | One 30-minute world. Reset revokes that world. The current purge may remove only expired synthetic worlds. |
| Customer | Active customer login → customer ID → owned wallet or explicit payment participation | Many simultaneous logins. Expiry, logout and password reset invalidate access. They cannot delete the profile, grant, ledger, obligations or evidence. |
| Command | Active staff session → completed MFA → explicit current permission and scope | Separate principal, credentials, session, revocation and audit. No customer authority even if the same person has a customer account. |
| Presentation | Isolated sample dataset and read-only preview API | No production or private data source, session bridge or shared cache. Reset only its fixtures. |
| Provider worker | Restricted service identity, committed event, payment and current lease | Can finish authorized work after logout. Cannot originate a new customer instruction or impersonate the owner. |

## Repository impact map

These are the current paths to protect. Proposed counterparts use separate tables and grants. Reuse Java money, lock ordering, evidence checks and provider contracts through tested adapters. Do not weaken a demo predicate to accept both identity types.

| Existing dependency | Change for registered activity |
|---|---|
| V1 `demo_session`, V2 `purge_expired_sessions()`, [SessionStore](../services/core/src/postgres/java/ng/zubekobo/core/SessionStore.java) | Keep create, seed, activeSession, current, reset, shared locks and scheduled purge demo-only. Separate login revocation and expired-token cleanup with no financial DELETE privileges. Test the entire cascade after V5. |
| V2 `account`, V4 `customer_funds` | Replace fixture names as authority with durable wallet ownership. Use a non-bank reference for discovery only. Model OPENING, CLEARING and loan receivables as restricted system accounts. Calculate posted and held independently. |
| V2 `journal`, `entry`, opening pair check | Require a ledger-scoped parent for both legs. Create a unique grant and paired journal against OPENING during registration. Keep exact debit, credit, currency, zero-sum and append-only checks. |
| V3 `transfer_claim`, `payment`, [TransferStore](../services/core/src/postgres/java/ng/zubekobo/core/TransferStore.java), [TransferInput](../services/core/src/postgres/java/ng/zubekobo/core/TransferInput.java) | Scope claims to ledger, authenticated customer, operation and key across logins. Preserve canonical hashes, terminal decisions, checked arithmetic and rejection of malformed commands. Remove Ada and caller-selected debit sources from the registered path. |
| V3 `payment_audit`, `outbox`, `inconsistent_payment`, `ledger_issue`, posting and evidence triggers | Use durable payment IDs, actor type, versioned event IDs, trace, transition and outcome. Preserve atomic commit, deduplication, exact journal evidence and reconciliation. Permit multiple distinct events per lifecycle, unique per payment and transition. |
| V3 `lock_transfer_accounts`, V4 `lock_reservation_accounts`, `hold` and hold checks | New scoped functions verify an owned active source and eligible destination. Lock both in ascending UUID order. Associate holds with the durable payment. Restrict transitions, never release on access expiry. |
| V5 `provider_attempt`, `provider_observation`, `provider_progress`, `lock_provider_payment`, [ProviderRecovery](../services/core/src/postgres/java/ng/zubekobo/core/ProviderRecovery.java) | Current worker rechecks a demo capability and proof in both transactions. Future worker obtains scoped authority from committed outbox work. Keep stable reference, lease fencing, one submission, subsequent GETs and append-only observations. Reconcile unfinished work after restart. |
| [TransferReads](../services/core/src/postgres/java/ng/zubekobo/core/TransferReads.java), [HistoryCursor](../services/core/src/postgres/java/ng/zubekobo/core/HistoryCursor.java) | The current paired ledger and customer list belong only to the demo. Use separate sender and recipient projections, owner-scoped statements and server-keyed cursors bound to actor, wallet, filters, position and expiry. Reauthorize every page, receipt and download. |
| [WebSecurity](../services/core/src/main/java/ng/zubekobo/core/WebSecurity.java), [SessionApi](../services/core/src/postgres/java/ng/zubekobo/core/SessionApi.java) | Preserve deny-by-default fallback, loopback checks and exact demo matchers. Add separate Spring Security chains for customer and staff, including sign-in CSRF and object authorization. Never inherit demo permit rules or trust client roles. |
| [wallet.js](../services/core/src/main/resources/static/wallet.js), nine [OpenAPI operations](../contracts/openapi.yaml), M1 Java lab | Keep auto-seeding, Ada/Emeka, combined totals, paired lines, sessionStorage retry and reset in demo only. New app resumes a valid login or shows Welcome. Partition and clear local state on logout or account switch. Never replay another person's tab state. |
| Future savings, bills, loans, reviews, alerts, analytics and AI | Store owner and durable ledger references, enforce composite foreign keys and recheck grants before every read or job. No job depends on an active customer's cookie. AI receives only server-selected evidence. |

## Proposed keys and relationships

The following names are design choices. All dependent IDs must be foreign keys, with ledger scope included where appropriate. Deny DELETE cascades from identities or login tables into finance.

~~~mermaid
erDiagram
    CUSTOMER ||--|| CUSTOMER_CREDENTIAL : authenticates
    CUSTOMER ||--o{ LOGIN_SESSION : opens
    CUSTOMER ||--|| WALLET_OWNER : owns
    WALLET_OWNER ||--o{ WALLET : controls
    LEDGER ||--o{ ACCOUNT : groups
    WALLET |o--|| ACCOUNT : maps
    WALLET ||--o| OPENING_GRANT : receives
    ACCOUNT ||--o{ PAYMENT : debits
    ACCOUNT ||--o{ PAYMENT : credits
    PAYMENT ||--o| HOLD : reserves
    PAYMENT |o--o| JOURNAL : posts
    JOURNAL ||--|{ ENTRY : contains
    STAFF_PRINCIPAL ||--o{ STAFF_SESSION : opens
    STAFF_PRINCIPAL ||--o{ STAFF_GRANT : receives
    STAFF_PRINCIPAL ||--o{ STAFF_AUDIT : generates
~~~

- **identity** — customer UUID, unique normalized sandbox username, fictional display name, status and version. Limit usernames to an explicit ASCII alphabet, trim and lowercase consistently, enforce uniqueness in PostgreSQL. Store versioned password hashes separately. Login rows contain a unique token digest, customer FK, issue, idle and absolute deadlines, authentication version and revocation time. No credential or login ID is a wallet key.
- **finance** — unique owner per customer and ledger. One primary wallet per owner and currency, unique random nonsequential ZK reference, one backing account per wallet. Unique opening grant per owner and currency with one journal. Shared system accounts cannot sign in. Restrict initial customer accounts to NGN. Enforce same-ledger FKs for source, destination, journal, entries, holds and provider records. Composite source and owner checks prevent forged debits. Index both participant histories by wallet, time and payment ID.
- **staff** — independent staff principal, credential, enrolled MFA factors, restricted enrollment challenges, sessions, permission definitions, scoped expiring grants and append-only access audit. No staff FK confers customer ownership. Roles and permissions live on the server. See [permission matrix](04-Security.md#command-permissions).
- **reporting** — allowlisted aggregate views and masked activity only. No direct access to raw identity, credential or entry tables for the reporting role. Use separate database roles for migrations, demo, registered operations, token cleanup, staff security, reporting and append-only auditing. Explicit grants and fixed schema search paths. Test actual role privileges, including default PUBLIC grants.

## Two transaction boundaries

**Signup.** Validate fictional input, throttle, hash the password outside the money transaction and never store plaintext. One transaction creates the normalized identity, credential, owner, NGN wallet, unique grant, balanced opening journal, audit and event. Proposed fixture credit is ₦100,000 against OPENING. An insert conflict cannot mint a second grant. Bind a registration request ID to normalized non-secret fields without using it as login proof. Replaying returns a generic acknowledgement, never a cookie or another person's details. Authenticate separately. Inject a failure between journal lines and verify full rollback.

**Transfer.** Java derives the source from the authenticated customer. Resolve a full reference or customer-owned beneficiary to an eligible wallet in the same registered ledger. Show only the confirmation name and masked reference. Review a server-held instruction with amount, fee, currency, destination and expiry. Confirm with fresh proof bound to that exact instruction. Use the following order in a READ COMMITTED transaction.

1. Recheck the active login under a shared lock so logout and revocation serialize with confirmation. Bind a durable command key to initiator, operation and canonical business fields. A retry from a new login may retrieve its own committed result. Never re-execute an expired proof to create a new posting. Changed details conflict.
2. Lock and validate the unconsumed authorization, ownership and beneficiary snapshot. Lock both ledger accounts by ascending UUID. Recheck current eligibility, recipient, available funds and currency in a fresh statement. Reject self, foreign-source, demo and system destinations.
3. Consume the authorization once and atomically persist the decision, exact pair of opposite entries for a posting, receipt reference, audit and outbox event. A decline has no journal. Roll back all effects together. Use bounded retries with the original key. Never call an external service under locks.
4. The sender sees an outgoing line and receipt. The recipient sees only the incoming posted line and a limited receipt. Neither can read the other's balance, private identifiers, unrelated transactions or full journal. A third party sees a generic 404. Derive the signed amounts from one payment, never two independent transfers.

## Additive rollout and recovery

| Step | Change and proof before proceeding |
|---|---|
| P1.0 · Before DDL | Inventory the actual Flyway head again because M3.9 may land first. Freeze demo regressions. Start T13 on disposable PostgreSQL with the preceding schema and a fresh build. Record row counts, balances, outstanding holds, attempts and zero ledger issues. |
| P1.1 · Identity boundary | Add isolated schemas and minimal roles. Add customer, login and staff roots, independent session expiry, MFA and access audit boundaries. Prove no cleanup path crosses these boundaries. Deny protected routes by default. |
| P1.2 · Ownership and grant | Add the registered ledger, owner, wallet, account, grant and paired evidence constraints. No legacy backfill. Test atomic signup, duplicates, rollback, concurrent grants and restart. |
| P1.3–P1.4 · Authentication | Enable customer signup, login, logout and self reads behind disabled-by-default configuration. Rehearse one-time staff enrollment and MFA with synthetic principals. Verify denial and revocation before Command data queries. |
| P2 onward | Add confirmation, beneficiary, claim, payment, history and durable worker structures only as needed. Run the same ledger invariant suite against both paths. Release registered writes only after isolation, reconciliation, concurrent spending and backup restore checks. |

No migration number is reserved. Never edit V1–V5, dual-write demo money, convert Ada into a customer or reuse the demo cleanup role. For a separately authorized persistent upgrade, stop incompatible writers, take an independent encrypted backup, rehearse restoration in isolation and compare Flyway checksums, constraints, grants and financial evidence. Use transactional additions and retain compatible readers. If a step fails, disable the new routes and workers, verify rollback and keep existing data intact. After commit prefer a forward fix. Revert application code only to a compatible reader that cannot bypass holds or delete durable records. Restore into a separate volume only after reconciling every later write, unresolved reference and audit record. Never clean, drop, truncate or replace the live volume. Require explicit approval before cutover.

**Learning check.** A customer logs out with a bill still pending. Which key lets the worker find the hold tomorrow? The durable payment and provider reference survive. The expired session cannot authorize another debit.

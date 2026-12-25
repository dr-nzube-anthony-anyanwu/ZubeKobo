# ZubeKobo | Database design and ERD

**05 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## PostgreSQL data model

Use local PostgreSQL and a separate isolated candidate demo database. Java owns Flyway migrations. Use UUID keys, timestamptz in UTC, NGN and signed BIGINT kobo. In the existing demo each child carries session_id and composite foreign keys. For registered customers use the [P1 ownership decision, proposed ERD and additive rollout](P1-Ownership.md). Login sessions cannot own financial rows.

### Implemented through M3.8

[V1](../services/core/src/main/resources/db/migration/V1__demo_session.sql) establishes demo_session with a UUID key, a unique 32-byte digest, a fixed 30-minute lifetime and an index for expiry cleanup. [V2](../services/core/src/main/resources/db/migration/V2__session_accounts.sql) adds accounts and opening journals. Composite keys bind both ends of each entry to one session. A deferred constraint verifies two distinct lines with net zero at commit. Runtime journal and entry privileges are limited to INSERT and SELECT. Reset marks a session revoked. Scheduled cleanup can remove only expired sessions and cascades to their accounts and journals. [V3](../services/core/src/main/resources/db/migration/V3__internal_transfers.sql) adds internal payments. transfer_claim owns the normalized SHA-256 digest and unique (session_id,kind,idempotency_key). Deferred and immediate foreign keys pair each claim with exactly one immutable payment at commit. The Java writer locks both accounts in ascending UUID order through a database function, then reads the latest committed sums. The function grants no account update rights.

A posted payment requires its exact pair of entries. A decline has no journal. Both decisions require a payment_audit row and one outbox event. The V3 account check allows a third synthetic customer, Ife, for T09 fixtures. Ordinary sessions expose only Ada and Emeka.

[V4](../services/core/src/main/resources/db/migration/V4__provider_reservations.sql) adds a private CLEARING account to existing sessions. Java creates one for each new session. Provider claims use their own kind and the payment UUID doubles as the stable provider reference. A RESERVED payment requires one ACTIVE hold, one audit row, a payment.reserved outbox event and no journal. A provider decline has no hold. The runtime can insert and read holds. Session expiry cascades through the payment and hold.

The customer_funds view sums entries separately from active holds. The held amount and source are read from the matching immutable payment. After ordered locks, both writers read posted less held in a new statement. The ledger_issue view reports inconsistent payment evidence, unbalanced journals and negative availability.

[V5](../services/core/src/main/resources/db/migration/V5__provider_recovery.sql) adds append-only provider_attempt and provider_observation tables. Each attempt belongs to a hold through its session and payment. Each observation belongs to exactly one attempt. The original payment and outbox event remain immutable. The provider_progress view reports RESERVED before the first attempt and UNKNOWN after it, even if the process stopped before saving a reply. The latest observation is separate from the financial state. Replaying the reservation reads this view. Settlement and release remain future work. See [migration recovery](../guides/POSTGRES.md#recovery).

### Demo relationships and planned extensions

~~~mermaid
erDiagram
    SESSION ||--o{ ACCOUNT : owns
    SESSION ||--o{ PAYMENT : scopes
    ACCOUNT ||--o{ PAYMENT : funds
    PAYMENT ||--o| HOLD : reserves
    HOLD ||--o{ PROVIDER_ATTEMPT : scopes
    PROVIDER_ATTEMPT ||--o| PROVIDER_OBSERVATION : records
    PAYMENT |o--o| JOURNAL : posts
    JOURNAL ||--|{ ENTRY : contains
    ACCOUNT ||--o{ ENTRY : receives
    PAYMENT ||--o{ RISK_CHECK : records
    PAYMENT ||--o{ OUTBOX : emits
~~~

### Target keys and constraints

The following list includes later settlement and risk requirements. V5 currently stores only ACTIVE holds, separates claims from payments and records worker leases on provider_attempt. The registered design adds durable identity, staff and ledger roots alongside these demo tables.

- **demo_session** stores token_hash UNIQUE, expires_at and revoked_at. **account** stores owner_ref, kind, status and currency. Unique (session_id, id) on scoped parents. Use separate CUSTOMER, OPENING and CLEARING accounts.
- **payment** stores source_id, target_id, kind, amount_kobo, state, request_hash, idempotency_key and provider_ref. Require positive amount, unequal endpoints and unique (session_id, kind, idempotency_key). Provider references are unique when present.
- **hold** has one row per provider payment with status ACTIVE, CONSUMED or RELEASED. **journal** has a unique payment_id when present. Opening journals use a distinct seed reference. **entry** has journal_id, account_id, line_no and nonzero signed delta_kobo. Unique (journal_id, line_no).
- **risk_check** stores score, model_version and reason codes. **outbox** stores event_id, payment_id, type, next_attempt_at, lease_until, attempts and delivered_at. Add scoped audit records and a separate short-lived nonce store. Opening journals have no payment.

## P1.1 customer isolation

The [privileged prerequisite](../infra/identity-roles.sql) creates two NOLOGIN roles and an empty schema. The [identity migration](../services/core/src/main/resources/db/identity/V1__customer_logins.sql) runs as zk_identity_owner with its own identity.flyway_schema_history. Public V1–V5 remain separate. A UUID customer can have zero or many login rows. The foreign key points from login to customer with restricted parent deletion. Login rows hold a unique 32-byte digest, finite issue time, ordered idle and absolute deadlines capped at 12 hours from issue, and optional revocation time.

Only zk_login_cleanup receives the explicit purge grant. The owner-defined function uses a fixed search path and locks up to 100 expired rows per call, skipping busy rows. Retry on later sweeps. Expiry is independent of physical cleanup. Future authentication must check both deadlines, revocation and customer status on every request. Scheduled cleanup and registered transfers remain pending.

## P1.2 customer profiles

[Identity V2](../services/core/src/main/resources/db/identity/V2__customer_profiles.sql) adds a profile keyed by the durable customer UUID. Existing V1 identities retain their IDs and login rows without receiving invented names. No staff, demo or wallet record is created. The username column requires 3–32 lowercase ASCII letters, digits or underscores, unique under the C collation. The fictional display name is case-preserving, 1–60 characters after trimming outer spaces, with control characters and whitespace-only names rejected.

The internal identity.create_profile function trims outer ASCII whitespace and lowercases the username under the C collation. It inserts the customer and profile in one statement with the caller's privileges. PostgreSQL enforces uniqueness across connections. A duplicate fails with SQLSTATE 23505 and leaves no additional customer. Production roles have no new grants. The registration transaction includes credentials, wallet, opening journal, audit and event before commit. Keep the duplicate result private.

## P1.2 customer credentials

[Identity V3](../services/core/src/main/resources/db/identity/V3__customer_credentials.sql) permits one encoded Argon2id value per profile, with a database timestamp. Existing profiles receive no password. The [optional role grants](../infra/credential-roles.sql) run after V3. The writer may insert the profile ID and encoded value. The reader may call a fixed-search-path function for one UUID. Neither has direct table reads or a login. Only a trusted authentication service may later receive the reader privilege. A caller with that privilege can retrieve a hash for any known customer UUID.

[CustomerPassword](../services/core/src/postgres/java/ng/zubekobo/core/CustomerPassword.java) performs CPU and memory intensive work before the registration transaction. [CustomerCredentials](../services/core/src/postgres/java/ng/zubekobo/core/CustomerCredentials.java) inserts only the encoded value inside a Spring transaction. New encoding parameters require an additive compatibility migration and an updated verifier before use.

## P1.2 wallet ownership

The [finance role](../infra/finance-roles.sql) is a NOLOGIN schema owner. It can reference the identity V2 profile key without reading profile rows. [Finance V1](../services/core/src/main/resources/db/finance/V1__wallet_ownership.sql) creates one registered ledger. Each profile may have at most one owner on that ledger. Each owner may have one primary NGN wallet. The wallet must reference a backing account with the same ledger and owner, and an account cannot back two wallets. The customer relationship uses restricted deletion and has no dependency on login rows.

The public reference defaults to ZK- plus 32 uppercase hexadecimal characters from an independent random UUID. A unique constraint guards collisions. The reference is a lookup label only. Registration creates these rows together. There is no mutable balance field or public lookup.

## P1.2 opening grant

[Finance V2](../services/core/src/main/resources/db/finance/V2__opening_grants.sql) adds one unowned OPENING account per registered ledger. Existing wallets receive no automatic credit. Each opening_grant row is the journal header for one owner and currency. The unique owner constraint prevents duplicate grants. The two signed slots in opening_entry allow exactly −10,000,000 kobo on OPENING and +10,000,000 kobo on the owner's NGN wallet. A deferred trigger verifies both accounts and amounts at commit. There is no third slot. Opening grants stay separate from transfer volume and income.

[OpeningGrant](../services/core/src/postgres/java/ng/zubekobo/core/OpeningGrant.java) takes a server-resolved customer UUID and joins the enclosing Spring transaction. PostgreSQL locks the two accounts in UUID order and checks for an existing journal in a fresh READ COMMITTED snapshot. A retry returns the same internal journal ID. The shared OPENING lock serializes grants. The [NOLOGIN writer](../infra/opening-role.sql) can execute the lock function and insert selected columns only. No application login receives this role. Internal registration derives a new owner and commits credentials, audit and event together with the grant.

## P1.2 registration transaction

[Registration](../services/core/src/postgres/java/ng/zubekobo/core/Registration.java) validates the simulation acknowledgement and profile inputs and hashes a synthetic password before starting a READ COMMITTED transaction. A restricted [registration writer](../infra/registration-roles.sql) uses the existing credential and grant writers, selects the registered ledger ID and inserts owner, account and wallet columns. It has no role in staff administration.

[Registration V1](../services/core/src/main/resources/db/registration/V1__registration.sql) binds the request UUID to a fingerprint of the normalized username and trimmed display name. No password or password hash enters this fingerprint. A new key that loses a username race retains only its request binding. A repeated key cannot replace credentials or create a different profile. The internal method returns no account or session information for any of these outcomes. Do not count requests as registrations.

A successful registration records a unique audit row linking the request, customer and opening journal and one CUSTOMER_REGISTERED outbox event with a stable UUID. The outbox stores the request reference only. Event delivery is pending. A failed write rolls the whole operation back, including the request binding. Future cleanup and retention rules must preserve retry safety.

## P1.3 customer login limits

[Throttle V1](../services/core/src/main/resources/db/throttle/V1__customer_login.sql) uses an independent schema and history. Each slot stores a random UUID, scope, pseudonymous tag and database expiry. No raw address, username or credential is stored. The [limiter role](../infra/throttle-roles.sql) can execute only the reservation, success and expired-slot cleanup functions in this schema.

Use auto-commit READ COMMITTED calls outside Spring transactions. The reservation function takes transaction-scoped advisory locks for client then account. A hash collision can serialize unrelated attempts but the full tags determine counts. A fresh count under each lock prevents two callers from taking the final slot. Locks end before the verifier runs. Only an unguessable account ticket can release its reservation. Expired slots stop counting immediately. Each reservation prunes up to 100 expired rows, skipping busy rows. A scheduled sweep is still needed to remove stale rows during idle periods.

## P1.3 customer signup limits

[Throttle V2](../services/core/src/main/resources/db/throttle/V2__customer_signup.sql) adds a separate signup table with a random row ID, 32-byte client tag and expiry. The [signup grant](../infra/signup-throttle-grants.sql) lets the registration writer execute the reservation function without direct table access. Leave existing login slots and login permissions intact.

Java commits the READ COMMITTED reservation before validation, Argon2id or wallet work. The function locks the client for the transaction, reads database time after waiting and counts unexpired rows by full tag. Below five attempts it inserts one hour of quota usage and returns zero. Otherwise it rounds up the seconds until the earliest slot expires and leaves the deadline unchanged. Each call removes up to 100 expired signup rows, skipping locks. Idle periods can delay physical cleanup. The limit applies across instances sharing the database and key.

## P1.3 username verification

[Identity V4](../services/core/src/main/resources/db/identity/V4__customer_login_lookup.sql) adds login_enabled, initially true. Eligibility still requires a profile and enrolled credential. The fixed-search-path lookup returns at most one matching UUID and encoded credential for an enabled customer. The separate [NOLOGIN verifier](../infra/login-verifier-role.sql) inherits throttle execution and can invoke this function. It has no direct profile, credential, session or staff table privileges. Do not grant it to an untrusted caller. The database function by itself does not enforce throttling.

[CustomerLogin](../services/core/src/postgres/java/ng/zubekobo/core/CustomerLogin.java) uses the normalized name supplied by the limiter, compares the exact password outside transactions and returns a server-only customer ID on success. Failure returns no ID. A blocked attempt has a cooldown.

## P1.3 customer sessions

[Identity V5](../services/core/src/main/resources/db/identity/V5__customer_sessions.sql) gives each customer an authentication version. The credential lookup reads it with the eligible password hash in a single snapshot. A credential write or login status change rotates the version. Version mismatch invalidates all older sessions even after re-enabling a customer. Existing rows without a verified version remain stored but cannot resume.

[CustomerSessions](../services/core/src/postgres/java/ng/zubekobo/core/CustomerSessions.java) verifies through the throttle before generating 32 random bytes. A single database statement locks the customer row, rechecks status and version, and inserts only the token digest with database time and deadlines. A stale check yields no token. The [NOLOGIN issuer](../infra/session-issuer-role.sql) inherits verification privileges and can call the issue and lookup functions. Treat this as trusted authentication service authority. Keep it separate from customer callers, demo, staff and ordinary application roles.

Read-only resolution rejects unknown, revoked, expired, disabled and stale tokens. It does not extend the initial 30-minute idle deadline or the 12-hour absolute deadline. It grants no wallet or transaction permission.

[Identity V6](../services/core/src/main/resources/db/identity/V6__session_activity.sql) adds two routines. The [activity grants](../infra/session-activity-grants.sql) allow the issuer to execute them without table access. Repeated logout leaves the original revocation time intact. Renewal locks the customer for shared access and then the matching login for update. It checks database time after waiting and returns the new idle deadline or null. Activity grants up to 30 more minutes from the check, capped at 12 hours from issuance. A committed logout prevents further renewal even if an earlier request was waiting.

[Identity V7](../services/core/src/main/resources/db/identity/V7__native_devices.sql) (M8.3) adds phones as devices, additively. `customer_device` records each signed-in phone (label, created, last seen, revoked); `device_refresh` keeps single-use refresh-token digests with the customer's `auth_version`; `login_session.device_id` links a phone's 15-minute access session, which is otherwise an ordinary login row, so `session_actor`, "sign out everywhere", password changes and every read work unchanged. `issue_device` keeps at most five active phones, `refresh_device` rotates a token once and ends the device on reuse, and a trigger ends a phone when any of its sessions is revoked (for example in the Security Centre). [native-session-grants.sql](../infra/native-session-grants.sql) lets the session issuer run the five public functions. Web logins keep `device_id` NULL.

## Phase A portal and provisioning

[Portal V1](../services/core/src/main/resources/db/portal/V1__customer_self.sql) is a sixth separate Flyway history, in schema `portal`, owned by `zk_portal_owner` ([prerequisite](../infra/portal-roles.sql)). `portal.customer_self(digest)` resolves the session inside the database through `identity.session_actor` and returns only that customer's username, display name, wallet reference, currency and posted kobo. Today the posted balance is the opening grant. P2 extends it with transfer entries. The owner has column-level SELECT on the four tables it reads and nothing else. `zk_portal_reader` may only execute the function.

[customer-app-role.sql](../infra/customer-app-role.sql) creates `zk_customer_app` with `zk_registration_writer`, `zk_session_issuer` and `zk_portal_reader`. It grants it to `zk_runtime` **WITH INHERIT FALSE, SET TRUE**. The runtime login can switch into it, which the separate [customer pool](../services/core/src/postgres/java/ng/zubekobo/core/CustomerDatabase.java) does on every connection. The demo pool never inherits these privileges. [RegisteredProvisioning](../services/core/src/postgres/java/ng/zubekobo/core/RegisteredProvisioning.java) applies the role scripts and the identity, finance, staff, registration, throttle and portal histories in the tested order with administrator rights. It skips a role script whose roles already exist and reruns idempotent grant scripts. It is used by the tests and by [Enable-CustomerAccounts.ps1](../scripts/Enable-CustomerAccounts.ps1), never by normal startup.

## Verify and registered payments schemas

**Phase B implemented 23 December 2026:** [verify V1](../services/core/src/main/resources/db/verify/V1__tiers_and_limits.sql), [payments V1](../services/core/src/main/resources/db/payments/V1__registered_transfers.sql) and [portal V2](../services/core/src/main/resources/db/portal/V2__balance_with_transfers.sql). `payments` holds `intent` (server-held review, 5 minutes), `claim` (one key per customer, one confirmation per review), `payment`, `entry`, `audit` and `outbox`. A deferred trigger checks that each payment matches its claimed review, has evidence, and that a posting has exactly the two opposite lines and leaves the sender at or above zero. `payments.ledger_issue` reports unbalanced postings and negative balances. Locks are transaction-scoped advisory locks: 7401 per customer (shared for payments, exclusive for Verify decisions), then 7402 per account in ascending UUID order. Advisory locks avoid granting the payment role update rights on identity or finance tables. A 32-bit hash collision only serializes unrelated work. [verify V2](../services/core/src/main/resources/db/verify/V2__upgrades_review_notices.sql) adds fixture kinds, Tier 2 and 3 fixtures, `extra_fixture`, the IN_REVIEW event, `notice` filled by a trigger on decisions, `submit2` with a NULL-safe kind check, `pending_reviews` for the decider, `history`, `read_notice` and a wider `status`. No verify column can hold binary, JSON or XML content. [finance V3](../services/core/src/main/resources/db/finance/V3__biller_account.sql) adds one BILLER system account per ledger. [payments V2](../services/core/src/main/resources/db/payments/V2__bills_holds_settlement.sql) adds fictional billers and meters, bill reviews, claims, bills with an explicit hold state, provider attempts and observations with lease fencing, bill entries, outbox, `settle_bill` and `release_bill` (idempotent under the account lock and a row lock), hold-aware `posted_balance`, `active_holds`, `used_today`, `lock_for_confirm`, `limits`, `check_payment` and reconciliation. Worker functions run only as `zk_bills_worker`. [finance V4](../services/core/src/main/resources/db/finance/V4__savings_and_lender_accounts.sql) adds customer-owned SAVINGS accounts and one LENDER system account. [payments V3](../services/core/src/main/resources/db/payments/V3__savings_and_loans.sql) adds savings goals, loan quotes with stored schedules, loans with a partial unique index allowing one ACTIVE loan per customer, installments, oldest-first allocations, and a generic `movement` with exactly two entries checked at commit. Customer and savings accounts can never go below zero. Movement balances join `posted_balance`, and reconciliation covers movements and loan allocations. Planned detail follows.

Phase B adds a separate `verify` history through the existing provisioning sequence. It holds a versioned `limit_policy`, one `customer_tier` row per customer and append-only `event` rows. Phase C adds `application` and `notice`. Registration inserts Unverified in its own transaction. An additive migration backfills Unverified for earlier customers. Registered transfers lock the sender's tier row for share before the ordered account locks, then sum the Lagos-day outflows and active holds in a fresh statement. Decisions run only as `zk_verify_decider`, and approvals lock the tier row for update. See the [Verify repository mapping](KYC.md#repository-mapping--23-december-2026).

## P1.1 staff isolation

The [staff prerequisite](../infra/staff-roles.sql) creates two NOLOGIN roles and the staff schema. The [staff migration](../services/core/src/main/resources/db/staff/V1__staff_access.sql) runs as zk_staff_owner with separate Flyway history. V1 starts with an empty principal table and only pending and revoked states. It has no link to a customer, login or disposable demo. A restricted foreign key preserves the actor behind each access audit event.

The writer can execute only the dedicated staff function within this schema. The function accepts an actor UUID and trace UUID and records a fixed overview denial for missing MFA with database time. Future Java integration must derive both IDs on the server and check authorization independently. More event types require forward migrations.

### Staff session checks

[Staff V2](../services/core/src/main/resources/db/staff/V2__staff_sessions.sql) adds ACTIVE, a grant version and digest-only session lookup. Status changes advance the version, including activation. Earlier sessions cannot become valid on activation. Permission changes must advance the version in the same transaction. A decrease is rejected.

Only the dedicated [NOLOGIN reader](../infra/staff-session-role.sql) receives an explicit grant to execute staff.current_actor. It has no table access. A valid digest resolves to an actor UUID only with active status, matching version, MFA recorded at issuance, no revocation, and valid idle and absolute lifetimes. Otherwise the result is null. Use a fresh READ COMMITTED statement for every check. The function neither issues nor extends sessions. Application login, actual factor verification and permission decisions are pending.

### Phase F · staff enrollment, MFA and Command

[Staff V3](../services/core/src/main/resources/db/staff/V3__enrollment_and_mfa.sql) adds a singleton `bootstrap` row, digest-only `invitation`, `credential` (username, Argon2id hash, authenticator key and last accepted step), `recovery_code` with used and revoked markers, `permission` rows that are revoked rather than deleted, `challenge` for the password stage and `login_failure` keyed by a digest of the typed name. Sessions gain `step_up_at` and `restricted`. Permission changes advance the grant version through a trigger. The audit vocabulary widens and the table becomes append-only through triggers. Every function is SECURITY DEFINER and granted only to `zk_staff_auth`, except `actor_with` and `append_audit`, which the command owner may call.

[Verify V3](../services/core/src/main/resources/db/verify/V3__staff_review.sql) adds `decided_by`, required exactly when the actor is STAFF, and `staff_decision`, which uses the same customer advisory lock as payments.

[Command V1](../services/core/src/main/resources/db/command/V1__command_reads.sql) is a new schema owned by `zk_command_owner` with column-level reads on identity, verify, payments and staff audit. Its functions re-check the staff session and permission themselves. `zk_command_staff` may only execute them. The runtime login may switch into `zk_staff_auth` and `zk_command_staff` but inherits neither.

### Phase G · statement, saved recipients and inbox

[Payments V4](../services/core/src/main/resources/db/payments/V4__statement_recipients_inbox.sql) adds `statement_lines`, one internal view of every item that touched a customer's wallet, built from the wallet's own ledger lines (opening, transfer, bill and movement entries). The posted changes therefore always sum to the balance. `statement` pages it with a keyset cursor and filters, and `statement_period` adds opening and closing balances. `beneficiary` holds saved recipients, removed by marking, under advisory lock 7404 per customer. `notification` is filled by triggers on posted transfers (for the recipient) and final bill states, and `inbox` adds computed loan reminders. The grant-only [statement-grants.sql](../infra/statement-grants.sql) lets the payments owner read when opening credits were posted. [Verify V4](../services/core/src/main/resources/db/verify/V4__notice_list.sql) lists notices for the inbox. [Verify V5](../services/core/src/main/resources/db/verify/V5__typed_practice_entry.sql) (story v2) only inserts ten allowlisted `DEMO-TYPED*` fixture rows for typed practice entry. No table, column or function changes, and no raw typed value is ever stored. [Command V2](../services/core/src/main/resources/db/command/V2__activity_filter.sql) replaces `command.activity` with a version that takes a type filter.

### Phase H · account numbers

[Finance V5](../services/core/src/main/resources/db/finance/V5__account_numbers.sql) adds `finance.account_number`: one row per registered primary NGN wallet (every `finance.wallet` row; savings, loan, biller and lender accounts are `finance.account` rows and get none), keyed by the wallet's `(ledger_id, account_id)`, with a `UNIQUE` ten-character `number` checked against `^[0-9]{10}$` in the C collation, so only ASCII digits and leading zeros are kept. Triggers refuse every update, delete and truncate: a number is permanent and never reassigned. `finance.random_account_number()` takes ten decimal digits from the 60 random bits of a version 4 UUID, independent of any personal detail or sequence. `finance.assign_account_number(ledger, account)` returns the existing number or inserts a new one with `ON CONFLICT DO NOTHING`, so a taken number or a concurrent assignment to the same wallet simply loops; any other error is raised. After twenty taken numbers it raises `ZKNUM`. An `AFTER INSERT` trigger on `finance.wallet` numbers each wallet in the transaction that creates it, so registration needs no code change and a failure rolls back the profile, wallet and opening grant together. `finance.backfill_account_numbers(batch)` numbers wallets that have none and returns how many; the migration loops it to zero, and a second run returns 0. The trigger and allocation functions are `SECURITY DEFINER` owned by `zk_finance_owner`; `PUBLIC` has no execute right.

[Payments V5](../services/core/src/main/resources/db/payments/V5__account_numbers.sql), with the grant-only `infra/account-number-grants.sql` (column `SELECT` for `zk_payments_owner`), adds `own_account_number(digest)`, `create_intent_by_number(digest, number, amount)` and `add_beneficiary_by_number(...)`, which resolve a complete number in the caller's ledger and then call the existing `create_intent` and `add_beneficiary`, so review, limits, holds, confirmation, idempotency and receipts are unchanged. An unknown number returns no row (HTTP 404) rather than raising, so the lookup still counts: `payments.number_lookup` allows 30 lookups per customer in ten minutes, found or not (`ZKLIM`, HTTP 429). `payments.recipients(digest)` lists saved recipients with their number; saved recipients store the internal account, so entries made before the upgrade lead to the same wallet. `payments.lines` is replaced with the same signature so receipts, history and statements show the counterpart as `•••• 5193`. No ledger row, reference or opening grant is rewritten. Staff Command reads none of this.

### Phase I · transaction approval

[Security V1](../services/core/src/main/resources/db/security/V1__transaction_approval.sql) is a new schema owned by `zk_security_owner`, with its own Flyway history. Its tables are `account` (credential version, lock window, lock, freeze, reset permission), `pin` (only an `$argon2id$` verifier and the pepper version; one current PIN), `attempt`, `reauth`, `recovery`, `passkey`, `challenge` (single use, two minutes, bound to a SHA-256 of the operation and subject), `session_label`, `event` and `shield`; the last two are append-only. Customers reach it only through SECURITY DEFINER functions granted to `zk_security_app`. Staff reach it through `recovery_queue`, `decide_recovery`, `activity_feed` and `shield_summary`, granted to `zk_security_staff`, and each checks `SECURITY_REVIEW` and audits. [Staff V4](../services/core/src/main/resources/db/staff/V4__security_review.sql) widens the permission checks. `infra/security-grants.sql` moves `zk_payments_writer` from `zk_customer_app` to `zk_customer_approved`, the role this build's customer pool uses, so builds that never check approval cannot move money.

### M4 · Shield holds and insights

[Payments V6](../services/core/src/main/resources/db/payments/V6__review_holds.sql) adds `payments.transfer_hold`, one row per transfer Shield held, keyed by the claim's payment id. It moves once, from HELD to POSTED (released) or RELEASED (rejected or cancelled), and a trigger refuses any other update, delete or truncate, even by the owner. `active_holds` now adds held transfers to pending bills, so every available-funds and daily-allowance check excludes them. Payments V6 also adds four functions:
- `hold_transfer` runs inside the confirmation, after the claim, locks and limit checks.
- `hold_for_key` makes a retry answer "held", and the same key with another review is a conflict.
- `holds` lists the customer's own holds.
- `settle_hold`, granted only to the security owner, marks the hold, then writes the ordinary payment row, audit, outbox and two entries with the original claim, so the unchanged evidence and balance checks run at commit.

[Security V2](../services/core/src/main/resources/db/security/V2__risk_reviews.sql):
- **Shield records** gain `score`, `model_version` and `payment_id`, and decisions ALLOW and REVIEW. Old rows stay OBSERVED.
- **Review cases** (`review_case`) store the facts as JSON, never names, together with the rules, score and threshold. A case is decided once; its facts never change and its explanations are written once.
- **The insight cache** (`insight`) keeps one summary per customer, month, Lagos day and facts fingerprint.
- **Customer functions:** `risk_facts`, `record_risk`, `open_review`, `my_reviews`, `set_customer_text`, `cancel_review`, `insight_get` and `insight_put`.
- **Staff functions** check `SECURITY_REVIEW` and audit: `review_queue`, `set_staff_text`, `decide_review` (with a fresh code) and `risk_summary`.

## Planned registered and reporting data

Use [the impact map](P1-Ownership.md#repository-impact-map) for V1–V5 dependencies. Additional owner-scoped tables arrive only with their workstreams.

| Domain | Durable ownership and integrity |
|---|---|
| Pay | Beneficiary belongs to its creator and references a permitted registered wallet. Persist review intent, proof consumption, normalized command claim and payment separately. Each participant projection exposes only that wallet's side. |
| Save | One goal owns a savings subaccount of the same customer. Transfers between it and the primary account are balanced, idempotent and lock both accounts. Derive saved amounts from posted entries. |
| Bills | Bind one bill to its payment, synthetic catalogue record and unique reference. Enforce at most one simulated token per posted bill. Never include tokens in Command. |
| Loans | Keep applications, quote versions, accepted terms, disbursement, dated installments, repayment allocations and receipts. Enforce one outstanding loan per owner and one disbursement journal per accepted loan. Lock loan and accounts in consistent order. |
| Customer records | Scope notification inbox, risk evidence, statement snapshots and short-lived download permissions to the durable owner. Validate owner again when rendering. Do not cascade from a login. |
| Command | Join eligible registered business events, logins, risk cases, service readings and usage records through bounded views. Separate assignments and expiry from staff grants. Use UTC event time and immutable source IDs. Keep a private audit trail of access and decisions. |

Keep all demo object references in their original schema. No financial foreign key crosses demo and registered schemas. Registry and fixture populations require separate environments or trusted server-side classification. Reports use only eligible registered data. Reconcile each ledger independently.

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

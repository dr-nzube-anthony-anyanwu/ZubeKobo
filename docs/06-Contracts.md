# ZubeKobo | API and service contracts

**06 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## M2A local readiness

In the default build on 127.0.0.1:8080 only GET /health/ready is permitted. This unversioned probe returns HTTP 200 with `{"status":"UP"}` when Spring accepts traffic or HTTP 503 with `{"status":"DOWN"}` when it refuses traffic while reachable. Responses are uncached and carry no session or component details. Other application routes are denied. The independent M1 example on port 8068 retains its teaching routes.

## M2B.2 · PostgreSQL session API

The postgres Maven build with the local Spring profile adds four operations on 127.0.0.1:8080. All use no-store and a server-generated X-Trace-Id. No request bodies or query strings are accepted. Both POST operations require the exact local Origin header. Reset and transfer submission require exactly one X-CSRF-Token header. Missing, invalid or repeated proofs on otherwise valid requests return 403. Session creation is the bootstrap operation, so it has no prior CSRF token.

| Operation | Result |
|---|---|
| POST /api/v1/sessions | 201 with expiresAt, csrfToken and accounts, plus an opaque HttpOnly host-only SameSite=Lax cookie scoped to /api/v1 |
| GET /api/v1/accounts | 200 with the two customer accounts, each with id, owner, currency, postedKobo and availableKobo |
| GET /api/v1/accounts/{id} | 200 for a customer account in this session, generic 404 otherwise |
| POST /api/v1/sessions/reset | Requires the cookie and matching X-CSRF-Token. Returns a fresh 201 result and revokes the prior session atomically |

Use separate browser contexts for independent sessions. Tabs in a single context share the cookie. A new POST /sessions creates a separate simulation. Only reset revokes the prior session. Invalid or expired cookies return 401 on reads. Invalid origins or reset proofs return 403. Local HTTP cookies lack Secure. Deployment requires HTTPS and Secure cookies. Keep credentials in memory and out of logs. The session and account routes still reject request bodies. See the separate write contract below.

## M3.7 · Available funds

All session and account reads report postedKobo from journal entries and availableKobo after subtracting active holds. A reservation creates no posted activity. The private clearing account and provider payment details stay outside customer routes. Only the internal PostgreSQL fixture can reserve an already approved synthetic instruction. The browser transfer route still accepts INTERNAL only.

## M2B.6 · browser session recovery

GET /api/v1/sessions/current returns the original expiresAt, csrfToken and current accounts for the active cookie. It never sets a cookie or extends the session. Missing, expired and revoked sessions return 401. As with account reads, no query or body is allowed. Keep the response private and uncached. The local wallet is served from the same origin at /wallet.html.

## M2B.3 · internal transfer submission

POST /api/v1/transfers accepts only the internal body below, at most 16 KiB of application/json. Supply the session cookie, exact local Origin, X-CSRF-Token and one Idempotency-Key UUID. The customer is Ada. Both IDs must belong to this simulation. Self-transfers, unknown or repeated fields, fractional and out-of-range kobo, currencies other than NGN and provider commands are rejected. The allowed range is 1 through 100,000,000 kobo.

A new posting returns 201. An invalid amount returns 422 with an error code and no payment ID. Clients must distinguish this from a saved decline by checking the response shape. Insufficient funds returns 422 with a saved DECLINED decision and reason INSUFFICIENT_FUNDS. Both return id, sourceId, targetId, amountKobo, currency, state, createdAt and reason. A posted payment has a null reason. Retrying an identical command returns 200 with the same decision, including a prior decline. UUID case and JSON field order do not change the claim. A changed valid payload returns 409 KEY_CONFLICT. After an uncertain reply or 503 reuse the same key and body. A new key is a separate payment.

## M2B.4 · transfer reads

The [OpenAPI contract](../contracts/openapi.yaml) covers all nine local /api/v1 operations, including these three GET routes. All require an active session and reject request bodies.

- GET /transfers/{id} returns the saved decision with a receipt for POSTED only. The reference is the payment ID. Internal transfers have zero fees and simulated is always true. A DECLINED decision has a reason and a null receipt.
- GET /transfers/{id}/ledger returns the decision state and lines ordered by lineNo. Debits are negative and credits positive. Declines return an empty list.
- GET /accounts/{id}/history returns posted customer transfers only, newest first by (createdAt, id). Each item has a signed deltaKobo and counterparty. Pass nextCursor unchanged as cursor for the same account and session. A null nextCursor ends paging. Newer postings appear on refresh. This is a live list, without a frozen snapshot.

Only history accepts query parameters. Supply limit (1–50, default 20) and cursor at most once each. Invalid parameters return 400. An absent, revoked or expired session returns 401. Missing and foreign resources share a generic 404. Application errors include code, retryable and traceId matching X-Trace-Id. A database failure returns 503 with retryable true.

The broader design below includes future routes.

## Demo browser to banking core

All paths below use /api/v1. Accept JSON, UUID identifiers, UTC ISO 8601 timestamps and integer kobo up to 100,000,000 per transfer. Reject unknown fields. Return Cache-Control no-store, a trace ID and no stack traces. Except session creation, require the scoped cookie. Authenticate writes with CSRF and origin checks.

### Routes

- POST /sessions → 201 with expiresAt, csrfToken, account IDs and cookie. POST /sessions/reset → 201 with a new session and credentials. GET /accounts → 200 with postedKobo and availableKobo.
- POST /transfers → 201 for a new posted internal transfer, 202 for pending provider work, 422 for business decline. Require Idempotency-Key UUID. Hash validated canonical fields. Retry returns the same ID and current state with 200. A changed body returns 409.
- GET /transfers/{id} → 200 with state, amountKobo, reasons and optional receipt. GET /transfers/{id}/ledger → 200 with scoped lines. GET /accounts/{id}/history?limit=20 uses opaque nextCursor ordered by createdAt and ID.
- POST /lab/runs accepts scenario from REPLAY, RACE, DELAY or RISK. Return 201 with runId and isolated fixture references. GET /lab/runs/{id} returns expected and observed outcomes. POST /lab/runs/{id}/reviewer issues a case-only grant for RISK.
- POST /reviews/{id}/reject requires a matching reviewer grant. POST /transfers/{id}/explanation returns text, evidenceIds and mode MODEL or TEMPLATE. Require command keys on lab runs, reviews and explanations too.

### Internal transfer body

~~~json
{
  "sourceId": "00000000-0000-4000-8000-000000000001",
  "targetId": "00000000-0000-4000-8000-000000000002",
  "amountKobo": 2000000,
  "currency": "NGN",
  "kind": "INTERNAL"
}
~~~

Substitute IDs returned by demo session creation for INTERNAL only. The current route rejects PROVIDER. Future provider destinations are resolved by Java from a validated synthetic catalogue. No client selects a clearing account.

## Phase A · customer access

**Implemented 23 December 2026** behind `zubekobo.customers.enabled`. Six operations are in [OpenAPI](../contracts/openapi.yaml) under the `customer` tag: `POST /customer/preauth`, `POST /customer/registrations`, `POST /customer/login`, `GET /customer/me`, `POST /customer/activity` and `POST /customer/logout`. Every response is no-store with a trace. Every POST needs one exact Origin. The design below planned `GET /auth/context`. It became a POST because it sets a cookie and should meet the same origin rule as other writes. `GET /session` became `GET /me`, which returns the profile, own wallet and the session-bound CSRF proof without renewing the login.

Sign-in and signup each consume a one-use proof and its binding cookie. Authenticated writes need the customer cookie and exactly one `X-CSRF-Token`, an HMAC of the session token under the service key. Cookies are HttpOnly and SameSite=Strict. On loopback they are `zk-preauth` and `zk_customer` on path `/api/v1/customer`. Over HTTPS they are `__Host-` prefixed, Secure and on path `/`. A taken username, a replay and a new account all return the same 202. A weak password returns 422 `PASSWORD_REJECTED` with a reason and creates nothing. The [mobile plan](Mobile.md) adds a separate native chain later. These browser rules stay as they are.

## Verify API and registered transfers

**Phase B implemented:** seven operations in [OpenAPI](../contracts/openapi.yaml) 1.4.0, which has 22 in total. `POST /customer/transfer-intents` creates a review, and `POST /customer/transfer-intents/{id}/confirm` with one `Idempotency-Key` decides it. `GET /customer/payments` and `GET /customer/payments/{id}` return participant projections. The cursor is only a position, because the database function re-applies ownership on every page. Phase C adds `GET /customer/verification/history` and `POST /customer/verification/notices/{id}/read`, an optional `extraFixture` and the IN_REVIEW outcome. Phase D adds five bill operations. OpenAPI is now 1.6.0 with 29 operations. Bill confirmation returns 201 paid, 202 pending, 200 failed or replay, and 422 declined. Phase E adds ten savings and loan operations, bringing OpenAPI to 1.7.0 with 39 operations. Money movements need an `Idempotency-Key`: 201 for new, 200 for replay, 409 for the same key with other details. New errors are INSUFFICIENT_FUNDS, GOAL_NOT_EMPTY, NOT_AVAILABLE, OVERPAYMENT, LOAN_OUTSTANDING and LOAN_INELIGIBLE with a reason. Database business errors use `ZK*` SQLSTATEs that Java maps to 401, 404, 409, 422 or 429.

Phase B adds `GET /customer/limits`, which returns tier, currency, perPaymentKobo, dailyKobo, postedTodayKobo, activeHoldsKobo, remainingKobo, resetsAt and policyVersion. Registered transfer declines add `LIMIT_UNVERIFIED`, `LIMIT_SINGLE` and `LIMIT_DAILY`, each stored as the decision for its key. Phase C adds `GET /customer/verification`, `POST /customer/verification-applications` with the next tier and allowlisted fixture IDs only, `GET /customer/verification-applications/{id}` and `GET /customer/verification/history`. Phase F adds `POST /api/v1/command/verification-applications/{id}/decision`. See [Verify](KYC.md).

## Proposed customer API

**Design only** except the phase A routes above. Keep the nine implemented demo operations and their [OpenAPI](../contracts/openapi.yaml) contract intact. Use separate versioned namespaces for customers and staff. Do not add public routes until matching authorization, replay, redaction and contract tests pass. No generic public role, staff signup, financial adjustment or provider dispatch endpoint.

All customer paths below start at `/api/v1/customer`. Require a customer session except for pre-authentication, signup and login. Return no-store and a trace. Bind unsafe requests to an exact Origin and a single CSRF token. Pre-authentication tokens grant no account access. Reject unknown or duplicate fields, owner overrides, roles, arbitrary source IDs and endpoint choices. Use 401 for unauthenticated, 403 for forbidden, 404 for absent or foreign objects, 409 for key conflicts, 422 for invalid business input and 429 for throttling.

For login or registration send one `X-CSRF-Token` header with the proof returned by the context request. The browser must send exactly one matching binding cookie. Reject invalid or reused pairs with a generic 403 before processing credentials. A valid attempt consumes the pair even when credentials fail. Fetch a new context before retrying and preserve the registration key. Clear the pre-authentication cookie after use.

When both password slots are busy, the planned login and signup handlers return a generic 503 without account details. A throttle denial still returns 429 with Retry-After. Retry signup with the same registration key and a new browser proof. These responses remain unexposed.

| Candidate operation | Input and result |
|---|---|
| GET /auth/context | Planned no-store response with a one-use CSRF proof and a separate five-minute `__Host-zk-preauth` cookie. Never include the cookie value in JSON. |
| POST /registrations | [Fictional display name and sandbox username](05-Database.md#p12-customer-profiles), password, simulation acknowledgment and [registration key](05-Database.md#p12-registration-transaction). Key reuse cannot change profile fields or passwords. Allow five attempts per trusted client per rolling hour, including retries. Return generic 429 with Retry-After in whole seconds when exhausted. Generic 202 for accepted or duplicate requests. Never return a credential or grant a second credit. |
| POST /login, GET /session, POST /logout | A throttled login must return generic 429 with Retry-After in seconds and no account details. Login rotates the customer session and CSRF token. Resume returns a minimal self projection and expiry without renewal. Logout revokes the current login only, expires its cookie and returns 204. No wallet reset. |
| GET /me, GET /wallet, GET /dashboard | Return only the authenticated profile, own reference, posted, held and available kobo and authorized module summaries. No combined customer totals. |
| POST /recipients/resolve, GET or POST /beneficiaries, DELETE /beneficiaries/{id} | Exact registered reference lookup only, minimal confirmation name, masked reference and temporary recipient handle. No searchable directory. Saved relationships belong to the caller. |
| POST /transfer-intents | Accept recipient handle or owned beneficiary, integer amountKobo and NGN. Return an expiring intent, masked review details, fee and challenge. The server resolves both accounts. |
| POST /transfer-intents/{id}/confirm | Require one command key and transaction-specific proof. Return 201 posted, 422 declined or 202 unresolved. Replay of a committed identical instruction returns 200 and the same payment. Changed business details conflict. Never retry an unknown payment as a fresh command. |
| GET /payments/{id}, /activity, /statements/{id}, /receipts/{id} | Require participation or ownership, including file retrieval. Only the relevant debit or credit appears. No full customer journal. Bound cursors to actor, wallet and filter. |
| Later /goals, /bills, /loans, /notifications, /insights | Owner-scoped resources with narrowly defined actions. Require fresh authorization and idempotency for money movement. No model-initiated action. |

## M5 • customer pages and generated types

OpenAPI 1.9.1 adds no route. It documents the existing inbox reply as `Inbox` and `Message` schemas, exactly as CustomerRecords returns them (reminders have a null id and source REMINDER). The Next.js pages in [web](../web/README.md) generate their TypeScript types from this file with `npm run types`, so a contract change shows up as a type error in the build. The pages are files served by Java at `/preview`, which is not an API: GET and HEAD only, no cookies set, the same Content-Security-Policy as the customer pages.

## Phase H • account numbers

OpenAPI 1.10.0 adds the `AccountNumber` schema: ten ASCII digits as a JSON string, never a number. `GET /customer/me` returns `wallet.accountNumber`. `POST /customer/transfer-intents` takes exactly one of `recipientReference` or `recipientAccountNumber`; `POST /customer/beneficiaries` exactly one of `reference` or `accountNumber`. Both answer 400 for any other shape, a plain 404 for an unknown number and 429 after 30 number lookups per customer in ten minutes. `GET /customer/beneficiaries` items carry `accountNumber`. Reviews, receipts and statements show the counterpart as `•••• 5193`. Confirmation, idempotency keys and replays are unchanged. The personal QR payload is `ZK1:NGN:` plus the ten digits, with no name, amount or URL.

## Phase I • transaction approval

Every money route (transfer and bill confirmation, savings deposits and withdrawals, loan acceptance and repayment, saving a recipient, unfreeze) takes exactly one proof in its JSON body: `pin` (six ASCII digits as a string) or `passkey` (`challengeId` from `POST /customer/security/approval-options` plus the WebAuthn credential JSON). A proof approves only its own request. A retry after a lost reply sends the same Idempotency-Key and a proof again. Refusals: 403 `APPROVAL_REQUIRED`, 428 `PIN_SETUP_REQUIRED`, 403 `INVALID_PIN` or `INVALID_PASSKEY` with `attemptsRemaining` and `warning`, 423 `TEMPORARILY_LOCKED` or `FROZEN`, 403 `REAUTH_REQUIRED`, 409 `PASSKEY_UNAVAILABLE`, 503 `SECURITY_UNAVAILABLE`. The Security Centre lives under `/customer/security`. Inbox messages may have source `SECURITY`. Command adds `GET /command/security` and `POST /command/security/recoveries/{id}/decision`.

## M4 • Shield holds and insights

OpenAPI 1.12.0 (story v2). `POST /customer/verification-applications` takes either the sample fields (`fixture`, `extraFixture`) or a `practice` object with exactly the typed fields for the target tier, never both. The server answers 422 `PRACTICE_FORMAT` or `REAL_ID_REFUSED` with only the field name, maps a valid entry to an allowlisted `DEMO-TYPED*` code and keeps no raw value. `DEMO-TYPED*` codes are refused on the sample path and are not listed in `GET /customer/verification`. Regenerate the web types with `npm run types`.

OpenAPI 1.13.0 (M8.3, mobile app). A separate `/api/v1/app` prefix on its own Spring Security chain, switched on with `zubekobo.app.enabled=true`: `POST /app/sessions` (username, password, device name) returns a 15-minute access token and a single-use 30-day refresh token with a device ID; `POST /app/sessions/refresh` rotates both (a reused refresh token ends the device); `POST /app/sessions/logout` ends this phone; `GET /app/me` and `GET /app/limits` return the same data as their `/customer` twins from the same Java code; `GET /app/devices` and `POST /app/devices/{id}/revoke` manage phones. App routes accept only `Authorization: Bearer` and refuse Cookie, Origin and X-CSRF-Token headers; every `/customer` route refuses an `Authorization` header. The mobile app generates its types with `npm run types` in mobile/.

OpenAPI 1.14.0 (M8.3, connected records). `GET /app/statement`, `GET /app/savings` and `GET /app/insights` return exactly what `GET /customer/statement`, `/customer/savings` and `/customer/insights` return, from the same Java methods, with the same parameter checks. They are the only app routes that accept query parameters (statement: `group`, `q`, `from`, `to`, `limit`, `cursor`; insights: `month`). The statement page is now the named schema `StatementPage`.

OpenAPI 1.15.0 (M8.4, money from the phone). `POST /app/transfer-intents` and `/app/transfer-intents/{id}/confirm`, `GET /app/billers`, `POST /app/bill-intents` and `/app/bill-intents/{id}/confirm`, `GET /app/bills/{id}` and `GET /app/beneficiaries` answer exactly as their `/customer` twins, from the same Java methods. App confirmations need one `Idempotency-Key` and the body `AppPinProof` (exactly `{"pin"}`; passkeys stay on the website) and add 423 (locked or frozen) and 428 (no PIN yet) to the documented answers. Shared shapes are now named schemas used by both prefixes: `TransferIntentRequest`, `BillIntentRequest`, `BillCatalogue`, `BillReview` and `BeneficiaryList`.

OpenAPI 1.16.0 (M8.5, the rest of the website). 34 more `/app` routes, generated from their `/customer` twins and served by the same Java handlers: registration (no browser proof; a bearer token there is refused), Verify (status, applications, history, notices), payments and receipts, the bill list, savings (create, deposit, withdraw, close, history), loans (quote, accept, repay, list), held transfers (list, cancel), the statement period, saved recipients (save, remove), the inbox (list, read, read all) and the Security Centre without passkeys (status, password check, PIN create and change, recovery, freeze, unfreeze, sign out everywhere, end a session). Approvals take the PIN only. Query strings are accepted only on statement, insights, payments and the statement period.

OpenAPI 1.11.0. `POST /customer/transfer-intents/{id}/confirm` may answer **202** with state `HELD`, and no reference, when Shield holds the transfer for a review. A retry with the same key and review answers 200 with the same hold; the same key with another review is 409. `GET /customer/holds` lists the caller's holds with their reasons and an explanation (`source` MODEL or TEMPLATE). `POST /customer/holds/{id}/cancel` cancels a held one (409 `ALREADY_DECIDED` afterwards). `GET /customer/insights?month=YYYY-MM` returns money in and out by category and by day, last month's money out, and a summary; it covers this month and at most 12 months back. Command adds `GET /command/risk` and `POST /command/risk/{id}/decision` (`RELEASE` or `REJECT`, fresh code, audited). Java and the intelligence service talk over a private signed loopback API (`/v1/score`, `/v1/explain`, `/v1/status`) that is not part of the public contract.

## Private Command API

Use a separate staff origin and session for `/command` and `/api/v1/command`. Check the page and API independently. Only designated authentication endpoints may issue a restricted sign-in or enrollment challenge. POST /login and POST /mfa/verify establish access in two stages. POST /logout revokes it. No public owner creation. Apply the [permission matrix](04-Security.md#command-permissions) at route, object and field level. Anonymous calls return 401, recognized customer, demo and insufficiently privileged principals return 403, revoked credentials lose access immediately.

1. **Overview first.** GET /api/v1/command/overview takes an allowlisted range of today, 7 days (default) or 30 days. Use Africa/Lagos calendar boundaries including today, converted to UTC with an inclusive start and exclusive end. Cap observations at asOf. Return environment, simulation label, timezone, scope, start, end, asOf, refreshedAt, per-source availability, count fields and integer amountKobo fields. Scope comes from grants. Never accept a requested role. Use no-store. Missing or stale sources carry an explicit status and timestamp. Display “Not connected” for unavailable data and zero only for a measured zero.
2. **Masked activity second.** GET /api/v1/command/activity accepts authorized event filters and a server-authenticated cursor with stable time and ID ordering, limit 1–50. Recheck permissions for every page. Expose only event type, time, status and masked reference. Drill-down requires its own permission and the same population filters. Later case access also requires assignment, purpose, reason, expiry and fresh MFA.
3. **Private UI and preview later.** The private page consumes only permitted projections. The isolated /demo/command uses its own fixture-only API with no private session, proxy or database access. Neither surface initiates retries, approvals, settlement or ledger edits. Staff management and exports require later independent contracts and tests.

**Phase F implementation.** Built on the same 127.0.0.1 origin with separate `zk_staff` and `zk_staff_mfa` cookies scoped to `/api/v1/command`, a separate CSRF derivation and exact Origin on every POST. A hosted release needs its own staff origin (`zubekobo.command.origin`, which switches to `__Host-` cookies). Routes are listed in [OpenAPI 1.8.0](../contracts/openapi.yaml), 14 Command operations. Activity uses a time cursor (`before`), not a signed cursor, and has no filters yet. The overview reports `database`-backed sources as CONNECTED or NOT_CONNECTED and the bill provider as CONFIGURED or NOT_CONNECTED. The isolated public preview is not built.

### Counting contract

Exclude staff, tests and demo users. Count registrations and distinct customers with successful logins in the interval separately. Count first transfers by each sender's earliest posted outgoing internal transfer across all history. Deduplicate internal POSTED payments by payment ID before counting or summing. Exclude openings, savings, bills, loans, repayments and ledger lines. Show reversals separately. Unresolved payment counts, active holds, savings balances, principal outstanding and arrears are snapshots as of the stated time. Purchases, deposits, withdrawals, repayments and disbursements are separate flows. Never count a hold as spending. Reconcile source totals without financial locks. Show estimated AI expense separately from verified expenditure and never infer a free call from missing usage data.

### Command data sources and limits

| Report | Authorized source and scope |
|---|---|
| Customers and payments | Registration and successful login events, payment transitions and active holds. Show masked summaries and age of unresolved work. No unrestricted profile search. |
| Savings, loans and bills | Goal subaccounts, applications, repayments, schedules and settled bill records. Aggregate balances, completions, arrears, overdue counts, purchases and failures. Omit goal names, personal histories, meters and tokens. |
| Fraud, security and audit | Structured alerts, permission denials and append-only staff audit. Show counts, severity, masked actions and age. Opening a sensitive investigation requires a separate case grant. |
| Operations and reconciliation | Generic readiness, oldest outstanding event, unresolved provider age and ledger discrepancy counts. No shell, raw logs or repair action. |
| AI and executive reporting | Authorized usage counts, model budget, measured cost and currency separate from simulated NGN. Show period and source for every report. Require a separate permission, scope and audit for future exports. |

No report may infer spending from a hold, show an absent feed as zero or treat an opening grant or disbursement as income. Expose the authorized user's own statistics through customer projections only.

## Service calls and failure semantics

### Internal HTTP v1

M3.8 connects [Java reply handling](../contracts/provider-v1.md#java-reply-handling) to [durable reservation recovery](../contracts/provider-v1.md#reservation-recovery) with a stub transport. The [Java signer](../contracts/provider-v1.md#java-signing-fixture) is tested against the Go handler through a private pipe. GET and PUT share [four provider slots](../contracts/provider-v1.md#bounded-dispatch) per handler. A 503 leaves the payment unresolved. No payment network listener or Java HTTP transport is active. Python routes remain planned.

Only Java may call the following authenticated service routes. Propagate trace ID and deadline. Reject invalid signatures before business work. The browser cannot provide scenario overrides. Only Lab provisioning assigns a scenario.

- **Python POST /internal/v1/score** takes paymentId, amountKobo, medianKobo, newDevice, newPayee and count10m. Returns score in [0,1], modelVersion and reasons. Allow two seconds. Route missing or invalid evidence to REVIEW.
- **Go PUT /internal/v1/payments/{providerRef}** takes paymentId, amountKobo, currency and signed scenario. Same reference and payload returns the same result. Changed fields return 409. GET on the same path returns status SUCCESS, FAILED or PENDING. A lookup miss does not prove failure.
- **Python POST /internal/v1/explain** takes evidenceIds, reasonCodes, permitted facts and model budget. Return mode, text and cited evidence IDs. Enforce eight seconds total. No command execution.
- **Events** carry eventId, type, schemaVersion, occurredAt, sessionId, paymentId and traceId. Publish payment.reserved, payment.posted and payment.declined after commit via outbox. Consumers persist eventId with their effect. Add fields compatibly and version breaking changes.

### Response examples

~~~json
{
  "id": "00000000-0000-4000-8000-000000000003",
  "state": "POSTED",
  "amountKobo": 2000000,
  "currency": "NGN"
}
~~~

~~~json
{"code":"KEY_CONFLICT","retryable":false,"traceId":"demo-42"}
~~~

400 malformed input, 401 expired session, 403 invalid grant or CSRF, 404 missing or foreign object, 409 conflicting key, 422 invalid amount or funds, 429 budget exceeded and 503 unavailable dependency. For lost replies reuse the original key. For UNKNOWN poll status. Never create a fresh payment automatically.

Maintain a versioned OpenAPI spec and producer/consumer fixtures alongside implementation. Reject changes that invalidate the above cases without a version change.

[Project index and coding instructions](../AGENTS.md)

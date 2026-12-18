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

## Browser to banking core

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

Substitute IDs returned by session creation. For PROVIDER, targetId must identify the session’s simulated clearing destination.

## Service calls and failure semantics

### Internal HTTP v1

M3.1 implements the [Go provider contract](../contracts/provider-v1.md) as an isolated in-process package. The service routes below remain planned.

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

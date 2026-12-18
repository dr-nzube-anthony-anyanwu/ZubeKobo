# M0 threat record • local lab

Owner: Dr. Tony. Trust boundary: browser tab → loopback Java process. Only seeded fictional people. Never collect user identities.

| Risk | Current control | Evidence and remaining work |
|---|---|---|
| Two withdrawals spend the same funds | One synchronized ledger per session | LedgerTest races. Replace with SQL concurrency tests before multiple instances |
| Retry after lost reply | Stable command key and replay button | Duplicate, changed-body and lost-response checks. Only a retry of an unresolved payment reopens its receipt automatically. Refresh loses state |
| Foreign page sends a form | Exact Host and Origin, custom header, no CORS | HttpTest wrong origin. Local software can still access loopback |
| Another tab guesses a session | Random 32-byte bearer held in tab memory | HttpTest checks revocation again before posting, including a handler that already obtained the old session. No public identity, TLS or hardened session store yet |
| Resource exhaustion | 64 sessions, 100 commands each, 32-byte send body | Not a rate limiter. Add shared quotas before deployment |
| Key accidentally committed | No runtime keys, ignored env files and limited local scan | Run [the staged and history scans](CHECKS.md) before sharing |

## M2A · local readiness (N02 / T12 subset)

Owner Dr. Tony. The core accepts requests on 127.0.0.1:8080. Only GET /health/ready is allowed. ReadinessTests checks generic responses, no login challenge and rejection of other paths. This default build has no user accounts, financial routes or database. Keep the demo server and its tab credentials separate.

## M2B.1 · database bootstrap (FR01, N02 and T12 subset)

Owner Dr. Tony. PostgreSQL binds to 127.0.0.1:5432 on the Docker host. The administrator initializes separate non-superuser Flyway and runtime roles. At V1 the runtime could not create objects in public or access demo_session. Keep the Docker socket and SSD private. Compose file secrets are unencrypted on disk. A privileged local user can access them. Never publish this setup. MigrationTests checks digest and expiry constraints and rollback on a disposable database. See [recovery](POSTGRES.md).

## M2B.2 · persistent demo sessions

Owner Dr. Tony. The local Spring profile adds the session and account [routes](../docs/06-Contracts.md). Only the random capability digest is stored. Never log cookies or reset proofs. The cookie is host-only, HttpOnly and SameSite=Lax with a path of /api/v1. Cookies are shared across ports on the same host. Keep other loopback services trusted. Use HTTPS and Secure cookies before any hosted deployment.

- A missing or expired cookie cannot list accounts. Query results are restricted by session before customer account IDs are matched. Reset requires the exact Origin and a proof derived from the cookie. The core always issues fresh credentials.
- PostgreSQL locks the session during reads. Reset updates only an active session and recreates the opening journals in the same transaction. Composite keys reject foreign accounts. The runtime can read and insert ledger rows but cannot change or delete them.
- Cleanup runs on startup and every 15 minutes while running. The database cleanup function can only purge expired sessions. Downtime may delay physical deletion beyond 24 hours. Expired credentials are refused regardless of cleanup.
- SessionTests covers account isolation, revocation, expiry, concurrency, denial of invalid writes and journal integrity. Shared rate limiting, broader T01 resource coverage and release hardening remain pending.

## M2B.3 · internal transfers (FR02–FR04, N01)

Owner Dr. Tony. SessionApi restricts transfer submission to the local origin, the session cookie and its CSRF proof. TransferInput bounds JSON to 16 KiB and rejects duplicate fields. TransferStore limits retries to two additional lock attempts and preserves the key. SQL parameters bind customer data. The lock function runs under the migration owner with a fixed search path. The runtime has no UPDATE or DELETE on payment evidence. Reconciliation remains operator-only.

TransferTests exercises replay, owner validation, rollback between debit and credit, foreign references, expired-session deletion and concurrent spending. The API still needs shared rate limits and deployment controls. No outbox dispatch or external payments are enabled.

## M2B.4 · transfer reads (T01, FR04)

A payment ID or cursor is never authorization. The service checks the active session under a shared lock and scopes every object lookup to it. Missing and foreign objects return the same 404 code. Only customer accounts have history.

The cursor contains a payment ID and a tag computed with the session capability for that account. This detects changes by callers without the capability. A session holder can construct a cursor, so database ownership checks remain mandatory. Keep request URLs and cookies out of logs. HistoryTests checks session boundaries, expiry, reset and invalid paging inputs.

## M2B.5 · ambiguous request headers (N02, T12 subset)

The first-value header lookup accepted a valid CSRF proof followed by a conflicting one. An otherwise authorized simulation transfer returned 201 in the regression test. Both transfer and reset now require one proof before invoking the service. TransferTests sends conflicting proofs in both orders and checks the original session, balances and subsequent use of the key. A valid proof is still checked against the active session by the service.

## M2B.6 · local browser wallet

The browser page and API share the numeric loopback origin. The cookie stays HttpOnly and scoped to /api/v1. GET /sessions/current returns the CSRF proof only to the active session. Keep CORS disabled. The UI keeps that proof in memory. The wallet content policy restricts connections and scripts to the same origin and prohibits framing.

Only the confirmed synthetic command and its idempotency key go in tab-scoped sessionStorage during recovery. They do not authorize a transfer. The server validates ownership, proof, amount and key on every submission. If the browser cannot save the command, submission stops before sending. Closing the tab may lose the retry key. Check Activity before creating another payment. Reset signals other open tabs to clear stale displays. Database authorization remains authoritative regardless of browser timers or tab signals.

## Safety decision

Do not use a public tunnel. No public release of this server. A production-like sandbox requires the authorization, isolation, monitoring, data deletion and security gates in design documents 04 and 09. If unexpected balances appear, stop the process, keep a sanitized reproduction and write a failing test before changing logic.

## M3.1 · simulator boundary (FR05 / N04)

Only isolated Go tests call the simulator. Each reference binds one immutable typed request. Duplicate submissions preserve the original start time. A cap prevents unbounded reference growth and refuses new work without evicting known decisions. The map is volatile. Never interpret a lookup miss or context error as a definitive failure. The simulator has no public endpoint, service credentials or database privileges. Require durable recovery, authenticated calls, strict request validation and bounded execution before integration.

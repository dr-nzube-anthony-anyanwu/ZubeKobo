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

Owner Dr. Tony. The core accepts requests on 127.0.0.1:8080. Only GET /health/ready is allowed. ReadinessTests checks generic responses, no login challenge and rejection of other paths. The core has no user accounts, financial routes or database. Keep the demo server and its tab credentials separate.

## M2B.1 · database bootstrap (FR01, N02 and T12 subset)

Owner Dr. Tony. PostgreSQL binds to 127.0.0.1:5432 on the Docker host. The administrator initializes separate non-superuser Flyway and runtime roles. The runtime cannot create objects in public or access demo_session. Keep the Docker socket and SSD private. Compose file secrets are unencrypted on disk. A privileged local user can access them. Never publish this setup. MigrationTests checks digest and expiry constraints and rollback on a disposable database. See [recovery](POSTGRES.md).

## Safety decision

Do not use a public tunnel. No public release of this server. A production-like sandbox requires the authorization, isolation, monitoring, data deletion and security gates in design documents 04 and 09. If unexpected balances appear, stop the process, keep a sanitized reproduction and write a failing test before changing logic.

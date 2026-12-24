# ZubeKobo | Security and privacy plan

**04 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Threat model from the first commit

Protect session boundaries, ledger integrity, build credentials, OpenRouter credits and the reputation of the demo. Treat every browser input, model response and provider message as untrusted. The following controls cover the STRIDE threat categories.

### Threats and controls

- **Spoofing.** Java issues opaque random tokens with at least 256 bits of entropy. Store only token hashes. The web tier sets a Secure, HttpOnly, SameSite=Lax host-only cookie in deployment. Require CSRF tokens and origin checks for writes.
- **Tampering.** Reconstruct amounts and permissions server-side. Validate signed service messages over TLS using a distinct secret per service pair, timestamp, nonce, HTTP method, path and body digest. Reject expired messages and reused nonces. Sign retries afresh with the same business key.
- **Repudiation.** Record actor scope, action, time, result and trace in an append-only audit table. Deny runtime UPDATE and DELETE. Keep the privileged session cleanup role separate.
- **Information disclosure.** Check session and resource ownership on every lookup, including nested ledger entries and exports. Use generic 404 for foreign objects. Scrub cookies, prompts, credentials and raw identifiers from logs.
- **Denial of service.** Start with 10 session creations per minute per trusted client address, 30 writes per minute per session and five explanations per session. Use shared counters with TTL. Restrict payloads to 16 KiB and cap pagination at 50.
- **Privilege escalation.** A reviewer receives a separate, narrowly scoped sandbox grant for the seeded Lab case only. Derive rights from server state. Ignore client role claims. No public infrastructure or shell controls.

Maintain a separate threat record per feature with asset, entry point, mitigation, test ID and owner. Review it whenever data crosses a new boundary.

## P1 authentication design

**Proposed controls, pending T13–T19.** The existing demo capability remains valid only on its original routes. No real personal information, reused financial credentials, bank PIN, BVN, NIN, phone number, card or identity document. Customers choose fictional details and a dedicated sandbox passphrase. Synthetic financial data still needs real access control.

### Customer access

**P1.3 internal signup guard.** Use [CustomerSignup](../services/core/src/postgres/java/ng/zubekobo/core/CustomerSignup.java) after browser checks. Never expose the underlying registration transaction directly. Each instance must use the same protected key of at least 32 bytes and a server-resolved client address. The signup-specific HMAC domain keeps signup tags separate from login tags. Never accept client-selected tags or untrusted forwarding headers.

The [shared budget](05-Database.md#p13-customer-signup-limits) counts five attempts per client in a rolling hour. Admitted attempts include retries, validation failures and password capacity errors. Throttle failures stop signup. Reuse the registration key after cooldown. Before public release test trusted proxy handling, shared network fairness, key rotation and denial monitoring.

**P1.3 internal login guard.** [LoginThrottle](../services/core/src/postgres/java/ng/zubekobo/core/LoginThrottle.java) accepts a server-resolved peer address, a syntactically valid sandbox username and a verifier. It normalizes the username before both counting and verification. Clients may attempt ten checks per rolling ten minutes. Each normalized account allows five failed or in-progress checks in that interval. Successful verification releases only that account reservation. A blocked account still consumes a client attempt. A denial does not extend an exhausted window. Interruptions fail closed until expiry. Cooldowns can be shorter in practice if an in-progress attempt succeeds.

Use the same server-managed random key of at least 32 bytes on each instance. Derive separate HMAC-SHA-256 tags for address and account. Do not log tags, tickets or inputs. Trust proxy headers only after configuring the trusted path. The test uses generated keys. No persistent key or route is configured. Before rollout address key rotation, shared-network fairness, deliberate lockouts, overall hashing capacity and response timing under load. See [OWASP on login throttling](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#login-throttling).

**P1.2 implementation boundary.** The internal encoder uses a random 16-byte salt and 32-byte Argon2id output with the [OWASP baseline](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Java validates 15–128 Unicode code points without trimming and rejects unpaired surrogates. The verifier accepts only the configured format and cost. [Storage and role separation](05-Database.md#p12-customer-credentials) are under disposable test. The UUID lookup is for internal checks and skips comparison when no credential exists. Do not use it for interactive login.

**P1.3 credential check.** For valid inputs the [username verifier](05-Database.md#p13-username-verification) performs one Argon2id comparison when both the throttle and password worker admit the attempt. Unknown, disabled and unenrolled customers use an independent dummy hash generated once per service instance. Keep the service long-lived. A match against the dummy can never return a customer ID. The tests count comparisons and compare generic failure results. They do not establish equal response times. Before public use add offline compromised password screening, load testing, timing checks, generic HTTP errors and CSRF-bound browser sessions.

**P1.3 password capacity.** [PasswordWork](../services/core/src/postgres/java/ng/zubekobo/core/PasswordWork.java) shares two slots across customer password encoding and comparison within a JVM, including the dummy path. This initial local setting accommodates the two simultaneous registration writers in the retry tests. Benchmark memory and latency before rollout. Each JVM has its own limit.

Acquire a slot immediately before the encoder call and release it on every exit. With both slots occupied the service returns a generic busy error without queuing the password. Registration has not opened its transaction and can retry with the same key. A login has already reserved its throttle attempt, which remains counted until expiry. Repeated capacity failures can therefore trigger a cooldown. Keep this behaviour visible in load tests and monitor availability before opening routes.

**P1.3 session issuance.** The [internal session service](05-Database.md#p13-customer-sessions) accepts credentials through the guarded verifier. Never accept a client-selected customer ID or authentication version. A new opaque capability is returned only after the database recheck. Treat its value as a secret. Do not serialize service results directly or use read-only session resolution alone to authorize writes.

**P1.3 logout and renewal.** A logout revokes the presented login across all tabs that share it. Separate logins remain valid. Only verified user activity may request a new idle deadline. Polling and read-only resolution never extend it. Check the authentication version under lock and measure expiry after lock waits. Browser origin and CSRF enforcement remain prerequisites for exposing either action.

**P1.3 browser checks before credentials.** [CustomerPreAuth](../services/core/src/postgres/java/ng/zubekobo/core/CustomerPreAuth.java) is an internal Java guard for the two customer authentication POST paths. It checks secure transport and compares the single Origin header with a configured HTTPS origin. It ignores forwarded host claims. The future HTTP adapter must establish transport and peer identity through trusted infrastructure. Keep demo and staff requests separate.

Issue two independent 32-byte random values. Deliver one only in a Secure, HttpOnly, host-only SameSite=Lax cookie with Path=/ and the other in a no-store response for the CSRF header. Never serialize the internal context. Keep only a digest of the pair and a monotonic issue time. Consume the pair atomically before credential processing, including failed attempts. A pre-authentication context cannot authorize session actions.

The internal store accepts up to 4,096 outstanding pairs per instance for five minutes. Issuance removes expired entries before checking capacity. A restart or different instance requires a fresh context. Before public exposure add issuance throttling, shared atomic consumption for multiple instances, secure cookie delivery and clearing, and fresh session-bound proofs. Do not use this guard alone to authorize customer operations.

The [internal registration path](05-Database.md#p12-registration-transaction) creates a fresh customer ID on the server. It accepts no account, grant amount or role. The restricted writer can insert credentials, create financial records and append registration evidence. Keep this authority isolated from browser and staff sessions. A request key never grants access. Its fingerprint is sensitive metadata and excludes credentials. Retention limits, abuse controls and failure redaction at the HTTP boundary must precede public use.

1. Accept only allowlisted fields. Normalize the username before checking collisions. Never trim or case-fold a password. Propose 15–128 characters, allow spaces and password managers, reject common compromised choices using an offline list. Enforce reasonable input sizes before hashing. Use Spring Security's versioned password encoder with salted Argon2id, initially at least 19 MiB, two iterations and parallelism one. Benchmark under bounded concurrency on the 16 GB profile before rollout. Upgrade hashes on successful authentication. No plaintext, reversible storage, client-side hash substitute or password-derived idempotency key.
2. Use generic responses and comparable verification work for unknown, locked and incorrect credentials. Throttle before expensive work. Proposed starting budgets per trusted client are five registrations per hour and ten login attempts per ten minutes, with five failures per normalized account per ten minutes. For authenticated principals limit recipient resolution to ten per minute and confirmation to five per minute, with three failed proofs per challenge. Apply separate staff, MFA and recovery limits. Key shared expiring counters with server-protected pseudonyms, trust only configured proxy addresses, return 429 with cooldown, monitor abuse and avoid permanent attacker-triggered lockout.
3. Issue an opaque server-managed session with 256 bits of randomness and only its digest stored. Rotate session and CSRF material at authentication, MFA and privilege changes. Proposed customer idle and absolute limits are 30 minutes and 12 hours. A bounded persistent cookie may resume a still-valid customer session after browser restart. Returning after expiry requires login. Lock and check status and revocation before protected writes. Revoke the current session on logout, all affected sessions on recovery, disablement or password change. A registered 401 returns to Welcome, never to an auto-seeded wallet.
4. Use separate host-only, HttpOnly, Secure cookies per realm, SameSite=Lax for customers and Strict for staff. Prefer dedicated staff and demo origins. Different ports do not isolate cookies. Reserve any HTTP exception for the existing loopback demo. Validate the exact origin and one session-bound CSRF proof on every unsafe request, including logout and MFA. Issue a short-lived pre-authentication proof before login or registration. No broad CORS, URL tokens or client-stored credentials. Set no-store, deny framing, constrain scripts and clear private state across tabs, service workers and back navigation on logout.
5. Bind a one-use server challenge to the current actor, session, source, resolved recipient, kobo, fee, currency, purpose, command key and expiry. Show the same details at review. Require explicit confirmation and fresh reauthentication using an enrolled factor or dedicated sandbox password. Recheck ownership, status, limits and funds under locks. Any edit invalidates authorization. A retry can retrieve an authorized committed outcome without approving a new payment. A static PIN alone is insufficient. No PIN or OTP is retained in analytics or audit.
6. No password recovery by profile knowledge, sample-account reset or unverified link. Keep self-service recovery disabled until a pre-enrolled recovery factor, one-use expiry, replay controls and revocation tests exist. Never rotate a wallet or recreate its grant to recover access.

### Customer transaction approval · phase I, 24 December 2026

Built as the challenge-binding design above, with two recorded deviations. First, PIN set-up and reset need a fresh password check instead of an OTP, because there is no SMS or email channel. Second, Forgot PIN is a staff-reviewed reset request: staff never see or set a PIN. Every money action carries one proof in the same request: a six-digit PIN, stored only as an Argon2id verifier of an HMAC-SHA256 digest with a pepper kept outside the database, or a WebAuthn assertion verified on the server with user verification required. A passkey challenge is single-use, lasts two minutes and is bound to the operation and its subject. Attempts are durable; locks cover every method; freeze blocks outgoing money only. Money functions are reachable only through `zk_customer_approved`, so older builds cannot debit. Shield records observations and never blocks. See [the specification](ZubeKobo-Transaction-Security.md), [THREATS](../guides/THREATS.md#phase-i--transaction-approval-and-the-security-centre-t16-t17-security-tests-0116) and [the acceptance matrix](09-Testing.md#phase-i--transaction-approval-acceptance-matrix).

### Owner provisioning and MFA

- Start with no enabled staff. A trusted operator invokes a local, separately authorized, audited provisioning tool against the intended environment. No public registration, HTTP bootstrap endpoint, seeded password or username match. Use a dedicated one-time database privilege and a locked singleton bootstrap record. Concurrent attempts create at most one pending founder and permanently consume bootstrap on success.
- Issue a short-lived, single-use enrollment invitation through a private channel, store only its digest, and never emit it in logs, arguments or chat. Enrollment creates a dedicated staff password and registers a phishing-resistant WebAuthn factor with verified origin, relying party, challenge and user verification. Require a backup factor or securely stored one-use recovery codes. Pending staff can reach enrollment only. Grant the initial read permissions after successful enrollment and MFA. Remove provisioning access and record each step.
- Every staff login requires password and MFA before any Command data. Bind the session to the staff principal, MFA time and grant version. Proposed limits are 10 minutes idle, four hours absolute and fresh MFA within five minutes for sensitive actions. Check current status, permission, assignment and scope on **every request**, including pagination and downloads. Revoke sessions and challenges on factor reset or grant change. No cached permission can survive revocation.
- A lost factor requires a pre-enrolled backup plus credential verification. A recovery code alone may start restricted re-enrollment only. Revoke old factors and sessions, audit and alert, then require new MFA. If all factors are lost, fail closed pending independently verified offline recovery with two authorized custodians. Never reopen bootstrap or permit a sole owner to self-approve. Rehearse founder recovery before granting private access.

**Phase F implementation · 23 December 2026.** Built as above with one recorded deviation: the second factor is a time-based authenticator code (RFC 6238, six digits, 30 seconds, one step of drift, each step accepted once) instead of WebAuthn. Passkeys need origin-bound browser ceremonies and a verified relying party, which belong with the hosted release work. Until then, Command stays local only. Ten recovery codes are issued at enrollment. A recovery code opens only a restricted session that must replace the authenticator, which revokes the old key, the unused codes and every session. The founder starts with OVERVIEW_READ and AUDIT_READ. VERIFY_REVIEW is granted separately by the same local tool. The authenticator key is stored where the staff functions can read it, because the server must check codes. Encrypting it with a separate key is open.

### Command permissions

| Principal | Explicit server permissions and limits |
|---|---|
| Anonymous | Public welcome and sign-in only. Private resource request returns 401. |
| DEMO | Own temporary world, never a registered account or Command. Isolated sample preview uses only its fixture API. |
| CUSTOMER | Own profile, wallet, beneficiary, products, notifications and participant views. No staff claims. |
| PLATFORM_OWNER | Initially overview, masked activity, health, reconciliation summaries and redacted audit read only. No implicit case, export, grant or executive AI privilege. |
| Support / risk, later | Distinct assigned-case permissions, purpose, reason, time limit, fresh MFA and access audit. No unrestricted browsing, impersonation or loan approval. |
| Finance / auditor, later | Separate reconciliation, bounded report or redacted audit grants. No settlement, direct retries, overrides or unrestricted exports. |
| Staff administrator / approver, later | Separate invitation, scoped grant, revocation and approval duties. No self-grant or self-approval. Invitations require controlled enrollment. High-impact actions stay disabled without an independent authorized reviewer. |

Enforce deny by default. A valid customer or demo principal receives 403 for Command. Staff with incomplete MFA or missing permission receive no data. Use 404 for inaccessible case objects after route authorization. No principal may edit balances, alter journals, delete audits, reveal credentials or browse private conversations. Future suspension or reversal requests must pass a separate authorized Java workflow, independent approval and audit.

### Audit and privacy

The [first staff audit test](../services/core/src/postgres-test/java/ng/zubekobo/core/StaffBoundaryTests.java) exercises a synthetic denial only. The writer cannot directly insert, read, update, delete or truncate evidence. Database owners remain privileged and must stay outside all runtime roles. The test does not authenticate a staff member or enforce MFA on a request.

[Staff V2](05-Database.md#staff-session-checks) checks database evidence of MFA at session issuance. The test supplies that evidence synthetically. Future trusted sign-in code must verify the password and factor, rotate the token and store the new digest. Never accept a client-supplied MFA timestamp. Resolve the actor again on every request, then independently check current permissions, scope and any stricter freshness rule. No application role can issue or refresh these sessions yet.

Record structured actor scope, operation, permission, masked target, reason code, trace, UTC time and outcome for sign-ins, denials, provisioning, MFA, grant changes, sensitive reads, finance commands and export requests. Restrict runtime roles to append-only audit writes. Use distinct redacted read views. No keystrokes, screen capture, raw addresses, device fingerprints, request bodies, raw prompts, private goals, meter details, credentials, hashes, OTPs, recovery codes, tokens or full identifiers in Command output, logs, caches or errors. Never expose privileged audit data to customer analytics.

Proposed retention for minimized activity telemetry is 30 days and for rate counters only their enforcement window. Keep financial and security audit evidence separate from ephemeral telemetry. Define and approve archival periods, legal holds and restore controls before any production-like release. No demo cleanup or routine job may delete durable evidence. Disclose collection and purpose on the relevant surface.

Design references include OWASP guidance on [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [transaction authorization](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html), [MFA](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html) and [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). Timing and rate budgets above are local proposals.

## Security gates and incident response

### Data and secrets

Use generated names, references and payment records exclusively. Never ask for BVN, NIN, phone numbers or real bank details. Treat visitor metadata as sensitive. Use short-lived keyed hashes for rate limiting. Disclose that minimized synthetic evidence may reach an AI provider.

Keep placeholder names in .env.example. Ignore actual env files and generated credentials. Inject keys through platform secret settings. Use separate development and demo keys. Keep OpenRouter credentials in Python only. Rotate on suspected exposure. Do not transmit secrets to a coding assistant.

### Automated checks

1. Before the first commit add ignore rules, secret scanning and fixture validation. Check the staged diff for sensitive values.
2. On pull requests run Gitleaks, applicable language tests, Semgrep, govulncheck and Bandit. Scan dependencies, images and infrastructure with Trivy as they appear. Use read-only CI permissions by default. Never share deployment secrets with untrusted builds.
3. Block a release for any exposed credential, failing isolation or ledger test, or unresolved exploitable high or critical defect. Record false-positive rationale and review date. Test authorization after fixing findings.
**M6 status (24 December 2026):** npm audit, pip-audit, Bandit, an OSV query over every Maven artifact, govulncheck, Semgrep and Gitleaks have run; results, fixes and false positives are in the [release register](M6-Release-Checks.md). The ZAP baseline ran against a throwaway app with a canary redaction check, and three findings were fixed ([ZAP results](M6-Release-Checks.md#zap-baseline--24-december-2026)). Trivy waits for container images.
4. Run controlled ZAP baseline checks only against the local disposable app. Validate redaction using synthetic canary values. Archive sanitized reports and an image inventory.

### Incident drill

If a visitor sees a foreign receipt, disable demo writes and session issuance, revoke sessions, preserve sanitized trace evidence and isolate the affected build. Reproduce locally with two sessions. Patch the ownership check and add the failing test to CI. Reopen only after a clean reconciliation and repeat test. For unexpected AI spend, disable the feature and revoke its key independently.

Reference controls against [OWASP ASVS](https://asvs.owasp.org/) and [OWASP API object authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/). This plan does not certify compliance.

[Project index and coding instructions](../AGENTS.md)

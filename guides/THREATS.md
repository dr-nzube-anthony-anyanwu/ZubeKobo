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

## Expansion threat register · planned

Owner Dr. Tony. Use [P1 controls](../docs/04-Security.md#p1-authentication-design) and [planned tests](../docs/09-Testing.md#expansion-acceptance-catalogue).

| Asset and entry point | Failure to prevent | Control and test |
|---|---|---|
| Wallet at logout or demo cleanup | Lost durable records | Separate roots, restricted cleanup grants and purge rehearsal. T13. |
| Registration and recovery | Duplicate grant or takeover | Normalized unique claim, atomic grant, throttling and verified recovery only. T14–T15. |
| Review, beneficiary, history and exports | Redirected payment or foreign data | Server-derived source, one-use confirmation and participant projections. T16. |
| Staff enrollment and case lookup | Founder takeover, stale grants or excessive access | One-time bootstrap, mandatory MFA, deny by default, fresh grant check and append-only audit. T17–T19. |
| Reporting, preview and AI | Leaks, inflated metrics or privileged actions | Separate fixtures, masked authorized projections, deduplicated totals and no command tools. T18–T19, T23. |
| [Verify](../docs/KYC.md) limits across tabs, devices and retries | Daily limit exceeded by racing, splitting or replaying payments, or quota used twice | Key claimed before quota. Tier row locked for share, then accounts in UUID order. Daily sum in a fresh statement after locks. Declines use no quota. Lagos day computed in PostgreSQL. T25. |
| Verify applications and decisions | Self-approval, skipped tiers, forged or stale approvals | No customer route or role can set a tier. Only `zk_verify_decider` or staff with `verify.review` decide. State and version guards, atomic approval and append-only events. T26–T27. |
| Bill payments and the Go simulator | Double payment, release on timeout, forged provider replies, a rogue second simulator | One PUT per bill, GET under leases, settlement and release idempotent in PostgreSQL, holds kept through PENDING, UNKNOWN and outages, HMAC-signed requests over TLS 1.3 to a pinned certificate on loopback, port-first single instance, worker role separate from customer role. T05, T21. |
| Savings and loans | Saving the same kobo twice, double disbursement, overpayment, silent debits, hidden debt | Wallet and goal accounts locked like transfers, per-customer movement keys, balanced movement trigger, one ACTIVE loan enforced by a unique index, quote accepted once, oldest-first allocation in the same transaction, Tier 2 re-checked at acceptance, no automatic debit. T20, T22. |
| Verify identity and selfie steps | Real BVN, NIN, documents or photos collected, uploaded or leaked | Fixture choices only, no free-text identity or file inputs, strict JSON, camera frames kept in page memory and stopped after use, `Permissions-Policy` camera only on the account page, nothing sent to OpenRouter. N08, T26. |

## Safety decision

Do not use a public tunnel. No public release of this server. A production-like sandbox requires the authorization, isolation, monitoring, data deletion and security gates in design documents 04 and 09. If unexpected balances appear, stop the process, keep a sanitized reproduction and write a failing test before changing logic.

## M3.4 · simulator boundary (FR05 / N04 / T12)

Only isolated Go tests call the simulator. The optional single-writer file preserves references, typed requests and observed decisions across restart. A lookup miss, storage error or cancellation leaves the payment uncertain.

The [signed handler](../contracts/provider-v1.md#signed-request-contract) rejects altered or expired requests before dispatch. It retains a bounded set of one-use nonces in memory. Reusing the key with a new handler loses replay protection. Before exposing any listener, address shared replay state or key rotation, TLS verification, clock synchronization, request timeouts and Java-side scenario authorization. Keep synthetic test keys ephemeral.

The four-call cap applies per handler after validation. It does not limit incoming connections or body reads. A stuck provider can occupy all slots even after callers cancel. Bound ingress and monitor saturation before network integration. Never release a reservation based on a 503.

## M3.7 · Reservation integrity

Only the internal test fixture calls the approved reservation method. The customer route rejects provider commands. Bind a hold to a session and payment, verify Ada and the private clearing account, and lock in UUID order before reading available funds. Old writers ignore holds and must remain stopped after V4. A later dispatch path must verify risk approval and commit the reservation before making any provider call.

## M3.8 · Lost replies and expired claims

Commit the first submission intent before calling the provider. A crash immediately afterward can leave delivery uncertain. Recover by lookup using the persisted reference. Reject foreign or revoked sessions and ignore replies from superseded claims. The five-second lease limits worker ownership only. Expiry never frees funds. Keep attempt and observation history append-only and restrict provider calls to isolated tests.

## Phase F · Staff access and Command (FR17, FR19, FR23, T17, T27)

| Threat | Control | Evidence |
|---|---|---|
| Public or repeated owner creation | No HTTP bootstrap. A local admin tool, one locked singleton row, refused on a second run. Invitation stored as a digest, single use, 24 hours, written only to the ignored secrets folder | CommandHttpTests, throwaway upgrade run |
| Stolen password | Password alone gives a five-minute challenge and no data. Authenticator code required. Five failures per typed name in 15 minutes lock that name, unknown names included | CommandHttpTests |
| Replayed or shared code | Each 30-second step is accepted once per person. Recovery codes are single use and only open a restricted session that must replace the authenticator, revoking old codes and every session | TotpTests, CommandHttpTests |
| Customer or demo session reaching Command | Separate cookies, path, CSRF derivation and database roles. Customer or demo cookies get 403. Command roles are never inherited by the runtime login | CommandHttpTests |
| Stale permission | Every request is authorized in PostgreSQL against status, grant version and permission. Grant or revocation advances the version and ends sessions at once | CommandHttpTests |
| Unreviewed or replayed verification decision | VERIFY_REVIEW plus a code within five minutes. Allowlisted reasons. Same decision replays, a different one is 409. Decision names the staff member. Customers cannot reach the function | CommandHttpTests |
| Data exposure in Command | Aggregates and masked usernames (two letters). No customer IDs, names, credentials or session digests. The command owner has column grants only | CommandHttpTests |
| Audit tampering | Append-only trigger on update, delete and truncate, including for the owner | CommandHttpTests |

**Accepted for now.** The factor is TOTP, not phishing-resistant WebAuthn. The authenticator key is stored readable by the staff functions, because the server must check codes. Both stay open for the release security milestone. A single owner cannot approve high-impact actions, because none exist yet.

## Phase G · statement, saved recipients and inbox (FR04, P2, P6)

| Threat | Control | Evidence |
|---|---|---|
| Statement disagreeing with the balance | Built only from the wallet's own ledger lines; pending, failed and declined items carry a zero change | StatementInboxHttpTests, throwaway upgrade comparison |
| Reading another customer's history or saved recipients | Every function resolves the customer from the session digest; ids from someone else give 404 | StatementInboxHttpTests |
| Search used as a pattern attack | Text is length-limited and `%`, `_` and `\` are escaped, so search is literal | StatementInboxHttpTests |
| Spreadsheet formula injection from names in CSV | Cells starting with = + - @ or a control character are prefixed with a quote; every cell is quoted | statement-inbox-web-browser-check (statement-browser-check until phase I) |
| Forged notifications or recipients | Customers have no table privileges; only owner-defined triggers and functions write | StatementInboxHttpTests |
| Saved recipient used to skip review | Choosing a saved recipient only fills the reference; review and confirmation are unchanged | statement-inbox-web-browser-check (statement-browser-check until phase I) |

## M5 slice 1 · Next.js customer pages at /preview (T08, T11)

| Threat | Control | Evidence |
|---|---|---|
| A new front end weakens browser protections | Static export served by Java from the same origin: the existing HttpOnly SameSite=Strict cookie, exact Origin check, session-bound CSRF proof and CSP apply unchanged. No proxy, no Node server, no new API route | WebPreviewTests, web-browser-check |
| Inline or third-party script runs in the page | CSP `script-src 'self'; style-src 'self'`; the build moves Turbopack's inline bootstrap into a same-origin file and `check-export.mjs` fails on any inline script, `<style>`, style attribute or other-origin URL. Fonts ship with the site | check-export, web-browser-check (no CSP reports, no other-origin requests) |
| Reading files outside the export through /preview | GET and HEAD only, file-name allowlist, normalised path must stay inside the folder (symbolic links resolved), every other method 403 | WebPreviewTests (encoded and plain traversal, POST/PUT/DELETE/PATCH) |
| The client decides money or shows invented figures | The pages only display Java replies; the dashboard figures are checked against the API in Chrome. Homepage numbers are a labelled example kept in `sample.ts`, never mixed with session data | web-browser-check |
| Staff routes exposed to customers | Command is not linked from the new pages and keeps its own chains | Homepage link audit in web-browser-check |
| Supply chain of npm packages | Exact versions and a committed lockfile, `npm ci`, `npm audit` reported 0 vulnerabilities at install, build-time only (nothing from npm runs on the server) | web/package-lock.json |

## M5 slice 2 · Send money in the new pages (T01, T08)

| Threat | Control | Evidence |
|---|---|---|
| A lost reply leads to paying twice | One Idempotency-Key per confirmation, kept until a definite answer; Retry safely resends the same key and Java replays the original decision | send-browser-check drops the reply after Java posts: same key twice, one payment |
| The page decides or invents an outcome | The receipt is Java's reply; no answer shows "We're checking the payment", never success or failure | send-browser-check |
| Paying the wrong person | Review shows the recipient's name from Java and a masked reference before Confirm; saved recipients only fill the reference | send-browser-check |
| Reading someone else's receipt | `/payments/{id}` answers only the sender or recipient; the page shows not found otherwise | send-browser-check |

## M5 slice 3 · Verify in the new pages (FR17, T17)

| Threat | Control | Evidence |
|---|---|---|
| Face images leave the device | The picture stays in a canvas that is never read; only the fixture code is posted; the canvas is erased on submit | verify-web-browser-check inspects every request body and browser storage |
| The camera stays on | Starts only on an explicit click; tracks stop after capture, on hide, on leaving and when the step closes | verify-web-browser-check (srcObject null after capture, step gone after submit) |
| Wider device access than needed | `/preview` allows only `camera=(self)`, no microphone or location, matching the current pages | WebPreviewTests |
| Customers approving themselves | Decisions come only from the server's simulated verifier or a staff reviewer; the page sends a fixture code and shows the reply | verify-web-browser-check |

## Phase H · account numbers, Send and Receive (T01, T08, T12)

| Threat | Control | Evidence |
|---|---|---|
| A number treated as proof of identity or access | Numbers are routing aliases only: no route signs in, reads or pays with a number alone; review still shows the resolved name and needs Confirm | AccountNumbersHttpTests, account-number-browser-check |
| Enumerating accounts by trying numbers | Complete numbers only, no partial match or directory; 30 lookups per customer per ten minutes whether found or not (429); an unknown number is a plain 404 that echoes nothing | AccountNumbersHttpTests |
| Duplicate or reassigned numbers | `UNIQUE` number, one per wallet, conflict-safe allocation, triggers refuse update, delete and truncate | AccountNumberTests (concurrent sign-ups, forced collision, exhaustion, superuser update refused) |
| Lost leading zeros or look-alike digits | Stored, sent and copied as text; ASCII digits only in SQL, Java and the page; a JSON number or full-width digits are refused | AccountNumbersHttpTests, accountNumber.test.ts |
| Upgrade changes balances or recipients | Additive migrations; backfill touches only the new table; balances, references, grants, tiers and recipients fingerprinted before and after | AccountNumberTests, throwaway upgrade rehearsal |
| A QR code that opens links or pays | Only `ZK1:NGN:` + ten digits is accepted; anything else is refused and nothing is opened; a scan only fills the number and review is still required; camera only on request | account-number-browser-check (URL code refused) |
| Private data on shared artifacts | The Receive card and share text carry the name, number and a simulation line only: no balance, tier, username or internal reference | account-number-browser-check |

## M5 slice 4 · Bills in the new pages (T05, T08)

| Threat | Control | Evidence |
|---|---|---|
| A lost reply pays a bill twice | One Idempotency-Key per confirmation, reused by Retry safely; Java and the simulator settle once | bills-web-browser-check drops the reply after Java paid: same key twice, one bill |
| A pending bill shown as paid or failed | The page shows Java's state; pending keeps saying the money is on hold and updates from the server | bills-web-browser-check |
| The simulated token mistaken for a real one | The token reads `…-NOT-VALID` and the receipt says it won't work on a real meter | bills-web-browser-check |
| Reading someone else's bill | `/bills/{id}` answers only its owner | bills-web-browser-check |

## M5 slice 6 · Statement, inbox and saved recipients (P2, P6)

| Threat | Control | Evidence |
|---|---|---|
| Spreadsheet formula injection from names in the CSV | Cells starting with = + - @ or a control character get a quote prefix; every cell is quoted | csv.test.ts, statement-inbox-web-browser-check (a display name starting with =) |
| Exported files mistaken for official statements | The printout and CSV say they are simulated and not official, and show the account number rather than internal references | statement-inbox-web-browser-check |
| A saved recipient used to skip review | Choosing one only fills the number; review and Confirm are unchanged | statement-inbox-web-browser-check, send-browser-check |
| A retried save creating duplicates | One Idempotency-Key until a definite answer; the server returns the existing entry for a saved person | statement-inbox-web-browser-check |

## M5 switch · The new pages at `/`

| Threat | Control | Evidence |
|---|---|---|
| The new pages shadow API, demo or staff routes | Only the export's own page names (read from its files), `/_next/**` and `/brand/**` are routed to it; everything else keeps its handlers or is refused | WebPagesTests, WebSwitchHttpTests |
| Old `/preview` links used as an open redirect | The 301 target is the validated path on this origin only; `//host` and encoded tricks never redirect off-site | WebPagesTests |
| Weaker headers at `/` | The new pages' chain runs first at `/` with the same strict policy plus `font-src 'self'`; `/classic` keeps the previous policy | WebSwitchHttpTests |

## Phase I · transaction approval and the Security Centre (T16, T17, security tests 01–16)

| Threat | Control | Evidence |
|---|---|---|
| A stolen session sends money | Every money action needs its own proof in the same request: the six-digit PIN or a passkey assertion. No "verified for five minutes" window. A missing proof is 403 `APPROVAL_REQUIRED` at the service boundary | TransactionSecurityHttpTests (every protected route), security-web-browser-check |
| A default, fake or skipped PIN | No PIN exists until the customer creates one after re-entering the password. Without one, money actions are 428 `PIN_SETUP_REQUIRED`. No OTP or fallback code exists. Without the pepper, PIN actions fail closed (503) | TransactionSecurityHttpTests |
| Guessable PINs | Server screening refuses repeated digits, runs, repeating pairs and triples, and common PINs (422 `PIN_INVALID`) | TransactionSecurityHttpTests, security-web-browser-check |
| PIN theft from the database or logs | Only an Argon2id verifier of an HMAC-SHA256(pepper) digest is stored. The pepper lives outside the database. PINs never appear in logs, URLs, browser storage, events, inbox or Command | log scan, storage assertion in security-web-browser-check, Shield and event record checks |
| Guessing by retries, parallel requests or switching method | Durable attempts: PENDING counts as a failure, so parallel guesses cannot dodge the count. Warning at 3, a 15-minute lock at 5, staff recovery after the third lock in a day. The lock covers PIN and passkeys alike | TransactionSecurityHttpTests (parallel guesses), security-web-browser-check |
| A proof reused for another action | A passkey challenge is single-use, expires in 2 minutes and is bound to the operation and its subject (review id, goal and amount, loan and amount, recipient). Changing any detail needs a new review and a new proof. A PIN approves only the request it travels in | TransactionSecurityHttpTests |
| Trusting a browser success flag | The server verifies every WebAuthn response with webauthn4j: RP ID `localhost`, origin, challenge, signature, counter and user verification. A browser `true` is never accepted | security-web-browser-check (a tampered page's real unverified assertion and a bad signature both refused) |
| Lost reply leads to double payment | A retry re-sends a proof with the same Idempotency-Key. The existing idempotent SQL replays the original result, so money moves once | TransactionSecurityHttpTests, savings-loans-web and bills-web checks |
| A thief with the phone | Freeze blocks every outgoing action at once while incoming money still arrives. Unfreeze needs a fresh password and a proof. Sign out everywhere rotates the customer's auth version | TransactionSecurityHttpTests, security-web-browser-check |
| Staff approving payments or learning PINs | Staff with `SECURITY_REVIEW` and a fresh authenticator code can only approve a reset request. Approval ends the customer's sessions, and the customer then sets a new PIN after a password check. Staff never see or set a PIN. Audited | CommandHttpTests |
| An older build reopens unguarded debits after the upgrade | Money functions moved to `zk_customer_approved`. Older builds use `zk_customer_app`, cannot move money and refuse to start with customers on | olderBuildsCustomerRoleCannotMoveMoney, throwaway rollback rehearsal |
| The previous pages bypass approval | `/classic` sends no proof, so Java refuses every money action there and the page says it is read-only | classic-readonly-browser-check |
| Risk scoring blocks or leaks | Shield only observes: append-only records with decision `OBSERVED`, reasons from simple rules, no AI and no outbound calls | TransactionSecurityHttpTests (Shield) |

Open: passkeys tested only with Chrome's virtual authenticator, not physical devices. No hosted origin, so passkeys work only at http://localhost:8080. Running the previous version's setup script would grant the money functions back to the old role (documented in [Phase I rollback](POSTGRES.md#phase-i--transaction-approval-done-24-december-2026)). Shield never blocks yet.

## M4 · Shield risk holds, AI explanations and insights (T06, T07, T19, T23)

| Threat | Control | Evidence |
|---|---|---|
| A model or AI moves, blocks or reverses money | The model only scores. Java's documented policy decides ALLOW or REVIEW before posting. A REVIEW holds the money (a reservation) until a person releases or rejects it or the customer cancels. The AI writes text only, with no tools | RiskShieldHttpTests, CommandHttpTests, risk-web and command checks |
| A held transfer posts twice or spends reserved money | Release inserts the ordinary payment row with its original claim exactly once. A hold changes once, from held to decided, and nobody (not even the owner) can edit or delete it. Held money counts in `active_holds`, so every available-funds check excludes it. The existing payment checks run unchanged at commit | RiskShieldHttpTests (double release, decided hold refused, savings refused), ledger_issue 0 |
| An older build bypasses Shield | Older builds cannot reach the money functions at all (Phase I role fence). A Phase I build on an M4 database still sees held money as reserved | rehearsal rollback |
| Fail-open when the service is down | The rules apply without the model (900 ms timeout). Every explanation falls back to a template | whenTheServiceIsDownRulesStillApplyAndTemplatesExplain |
| A forged scoring service | Java signs every request with HMAC-SHA256 over timestamp, path and body, and the service refuses stale or unsigned requests. Java accepts only a loopback URL and checks the answer's shape and ranges | Python signature tests, IntelligenceClient |
| AI invents facts, gives advice or leaks data | Only the reader's own non-identifying facts are sent (no names, references or account numbers; insights send totals only). An answer is refused unless it is JSON citing known facts, with every number taken from the facts and no links, phone numbers, money instructions or fraud claims. `data_collection: deny`. Text is rendered as text | 20 fixed cases plus fenced and poisoned facts (Python tests) |
| Runaway AI spend | A local ledger reserves each call's worst case first, with caps of $0.50 total and $0.10 a day (never above $1.00 and $0.25), five calls per subject a day, and token ceilings. A failed call keeps its reservation. Allowlisted models with fixed prices. Answers are cached | ledger tests (caps, parallel reservations), live setup spend $0.0005 |
| The OpenRouter key leaks | Read from the ignored root .env by the Python service only, never logged, never sent to a host other than openrouter.ai (a custom base URL disables AI), never in Java, the pages or Git | config tests, secret scans |
| Reviewer sees customer identities | The queue shows masked names; decisions need SECURITY_REVIEW plus a fresh code and are audited (`RISK_REVIEW`) | CommandHttpTests, command check |

Open: the model is trained on synthetic data only, and real fraud differs. Holds cover transfers, not bills, savings or loans. Held transfers do not expire on their own. Explanations are checked for facts, not for tone.

## Story v2 · typed practice entry and the public homepage

| Threat | Control | Evidence |
|---|---|---|
| A customer types a real NIN, BVN, phone number or address | Only fixed fictional formats are accepted; long digit runs are refused as `REAL_ID_REFUSED` without echoing them; a warning sits at every entry point | TypedVerifyHttpTests, practice-format unit tests, story check |
| Typed values retained or leaked | Java maps them to an allowlisted code and drops them; never logged, stored, echoed in errors, put in URLs or browser storage | A sentinel searched across every table of every schema; the story check's URL, storage, cookie and reply checks |
| Forging approval with a typed code | `DEMO-TYPED*` codes are refused on the sample path; tier, approval, limits and reviewer stay server-side | `typedFormatsAreCheckedOnTheServerAndNameOnlyTheField` |
| Duplicate cases from retries or two tabs | One request key per reviewed draft, replay returns the original decision, one open application, five a day | `failedTypedAttemptsNeverRaiseLimitsAndRetriesAreSafe` |
| The public page leaking customer data or collecting credentials | Static export with example figures only; no forms for credentials, no AI call; a signed-in visitor only changes link labels from a plain `/me` read | Story check: no personal data in the public HTML, practice walkthrough sends nothing |

## M6 · release checks (T10, T12)

| Threat | Control | Evidence |
|---|---|---|
| Locking customers out by keeping the server busy | A PIN approval takes a hashing slot before its attempt is recorded (waiting up to 3 s). A busy server answers 503 "retry" and records nothing, so only real wrong PINs count toward the lock. Found while preparing the load test | aBusyPinCheckerNeverCountsAsAWrongPinAndShortBurstsWait; 5,033 transfers under load with 0 failed attempts |
| A forged Host header moving a signed request to another route | The intelligence service signs over the routed path, not the URL rebuilt from headers. Starlette was upgraded past its advisories | test_a_forged_host_header_cannot_change_the_signed_path; pip-audit clean |
| Known-vulnerable dependencies | npm audit, pip-audit, OSV over all Maven artifacts, govulncheck, Semgrep and Gitleaks, with findings fixed or recorded as false positives | [M6 register](../docs/M6-Release-Checks.md) |
| Passwords in URLs, browser history or logs when JavaScript fails | Every form says `method="post"` and the policy says `form-action 'none'`; the server refuses such a POST. Found by ZAP | ZAP baseline (rule 10024 gone), export check |
| Other windows or origins reaching the pages (cross-origin leaks) | Pages send COOP `same-origin`, COEP `require-corp` and CORP `same-origin` | WebPagesTests, `everyPageIsIsolatedFromOtherOrigins` |
| Anonymous requests filling server memory with sessions | Read-only page chains keep no CSRF token, so a refused write creates no session. Found by ZAP | `aRefusedPageWriteCreatesNoSession` |
| Secrets written to logs or the database | Canary markers in password, PIN, cookie, CSRF token, query and Authorization header | None found in logs, `pg_dump` or reports ([M6 register](../docs/M6-Release-Checks.md#zap-baseline--24-december-2026)) |

## M8.3 · app sign-in and devices (T24, first part)

| Threat | Control | Evidence |
|---|---|---|
| A browser page uses the app routes with the customer's cookie | `/api/v1/app` refuses any Cookie, Origin or X-CSRF-Token header and accepts only `Authorization: Bearer` | NativeAppHttpTests: browser credentials refused |
| A stolen app token used on browser routes | Every `/api/v1/customer` request carrying an `Authorization` header is refused (403) | Same test: bearer refused on read and write browser routes |
| A copied refresh token | Single use: each refresh replaces it, and presenting a used one ends the whole device; it also carries the customer's credential version | `refreshRotatesOnceAndAReusedTokenEndsTheDevice` |
| A lost or sold phone | Revoke it from another phone, or end its session in the web Security Centre (a trigger ends the device with it); "sign out everywhere" and a password change end every phone; at most five active phones | `revokingAPhoneDeniesItsNextCallWhileTheWebLoginContinues`, `signingOutEverywhereOrOnThePhoneEndsIt`, `aSixthPhoneSignsOutTheOneUnusedLongest` |
| Tokens readable in the database or logs | Only SHA-256 digests are stored; responses redact in `toString`; the app keeps the access token in memory and the refresh token in Android's secure storage | `tokensAreNeverStoredAsTheyWereIssued`, native client unit tests |
| Two refreshes at once ending the device by mistake | The app runs one refresh at a time and every caller waits for it | `parallel reads share one refresh` unit test |
| Guessing passwords through the app | The same password check and the same per-address and per-username limits as the web login | Shared `CustomerLogin`; wrong and unknown usernames give the same 401 |
| Reaching the laptop's service from the network | The service stays on 127.0.0.1; the phone reaches it over USB with `adb reverse`; the app accepts only a loopback address | `apiBase` unit test |

## M8.4 · money from the phone (T24, second part)

| Threat | Control | Evidence |
|---|---|---|
| A stolen access token used to move money | Every confirmation also needs the transaction PIN, checked by the same `TransactionSecurity` as the web: five wrong tries lock approvals for 15 minutes, and a frozen account refuses outgoing payments | `aPhoneTransferNeedsThePinAndMovesMoneyOnce`, `phoneMoneyKeepsTheWebsLimitsAndRefusals` |
| A lost reply leading to a double payment | One `Idempotency-Key` per confirmation, saved in secure storage before sending and reused by every retry, even after the app is closed; Java answers a repeated key with the first outcome, and a new key on a used review is 409 | Replay and 409 assertions in the same test; `only a definite answer settles a confirmation` unit test |
| The app deciding or inventing an outcome | The app shows only what Java answered; no answer is shown as "Checking your payment", never as success or failure | `readConfirm` unit tests |
| The PIN leaking from the phone | Held only in the form until Approve, cleared at once, never stored or logged; screenshots and the recent-apps preview are blocked while it can be typed; the reminder in secure storage holds the review and key, never the PIN or a token | Code review of `PinApproval` and `pending.ts`; `parsePending` unit test |
| A malformed request costing a PIN attempt or bypassing a check | The body must be exactly `{"pin"}` with one well-formed key, checked before the PIN; switched-off bills are refused before the PIN on web and app | Malformed-request assertions in `aPhoneTransferNeedsThePinAndMovesMoneyOnce` |
| Phone and web disagreeing about money | The app routes call the same Java methods as the web routes (review, approval, Shield, limits, ledger) | Receipts, statements, catalogue and saved recipients equal the web's in NativeMoneyHttpTests |

## M8.5–M8.6 · the rest of the website and phone features (T24, third part)

| Threat | Control | Evidence |
|---|---|---|
| A forged "already authenticated" request reaching a web handler | The phone's session reaches the web handlers only as a request attribute, which a client cannot set; `NativeApi` sets it after the bearer token is a live session, and browser routes still refuse any `Authorization` header | NativeParityHttpTests (browser credentials refused beside a token; sign out everywhere then 401) |
| Passkey proofs replayed from the phone | Phone approvals accept the PIN only; a passkey proof is refused as malformed | `savingsLoansRecipientsAndInboxWorkFromThePhone` |
| Mass account creation from the app | The web's signup screening and per-address budget apply unchanged; the answer is the same for new, replayed and taken usernames; a bearer token on registration is refused | `anAccountMadeOnThePhoneSignsInAndSetsUpItsPinThere` |
| Security settings changed with a stolen token | Creating or changing the PIN and unfreezing need the password again within five minutes, plus the PIN where the web asks for it | Same tests (REAUTH_REQUIRED, REAUTH_FAILED) |
| A fingerprint mistaken for payment approval | The app lock is only a local gate; the server never sees biometrics; every money action still needs the PIN; "Sign out instead" means a broken sensor never traps anyone | Code review of `appLock.tsx`; acceptance log |
| A malicious QR code | Only the exact `ZK1:NGN:<ten digits>` text is read; links and anything else are ignored; scanning only fills the number, then the server review shows the name and the PIN approves | `QR codes use the web's exact ZK1 format` unit test |
| Shared receipts or details leaking a balance | Shared text holds only the receipt lines or the account number and says it is simulated; never a balance | `receiptText` and `shareText` unit tests |


# ZubeKobo | M6 release checks

**Started 24 December 2026 · Simulation only · Nothing is provisioned, published or deployed.**

This is the release evidence register that documents [04](04-Security.md#security-gates-and-incident-response), [08](08-Deployment.md#release-and-recovery-runbook) and [09](09-Testing.md#release-evidence) ask for. Each check has its status, its evidence and the gap that remains. "Pass" means a repeatable test or recorded run exists in this repository. "Partial" means some of the case is proven and the rest is listed. "Open" means not yet done. Statuses apply to the local loopback installation only.

## Release blockers (document 04, gate 3)

A release is blocked by any exposed credential, a failing isolation or ledger test, or an unresolved exploitable high or critical defect.

| Gate | Status on 24 Dec 2026 |
|---|---|
| Exposed credentials | None. Gitleaks passes on staged changes and the full history. `.env`, `infra/.secrets/` and the AI spending ledger are ignored by Git |
| Isolation and ledger tests | 150 PostgreSQL-profile tests, 15 default tests and 34 Python tests pass (after the ZAP fixes). `payments.ledger_issue` is empty on the local database |
| Exploitable high or critical defects | None known after the scans below and the ZAP baseline. Two dependency findings and three ZAP findings were fixed today (see below) |

## Dependency and code scans · 24 December 2026

| Area | Tool | Result | Action |
|---|---|---|---|
| Web pages (154 npm packages) | `npm audit` | 0 vulnerabilities | None |
| Intelligence service (Python) | `pip-audit` against `requirements.lock` | Starlette 0.52.1 had 5 advisories (PYSEC-2026-161, -248, -249, -2280, -2281): URL rebuilt from an unvalidated Host header or path, unbounded url-encoded forms, a Windows static-files issue and method lookup. Exposure was low (loopback only, every request signed, no forms or static files), but the request signature used the rebuilt URL | **Fixed:** FastAPI 0.168.4 with Starlette 1.11.2, relocked. The signature now covers the routed path (`scope["path"]`), with a test proving a forged Host header cannot move a signature to another route. Re-audit: no known vulnerabilities |
| Intelligence service code | Bandit | 2 low: `random` in the synthetic experiment | False positive: reproducible fictional data, not security. Recorded |
| Java core (148 Maven artifacts, all scopes) | OSV batch query (osv.dev) | Embedded Tomcat 11.0.27: CVE-2026-118028 (GHSA-hjgg-fgrg-v37h, critical), RewriteValve flags only | Not exploitable here (no RewriteValve). **Fixed anyway:** `tomcat.version` 11.0.30 in `pom.xml`. Re-check: 0 known vulnerabilities |
| Go simulator | `govulncheck` | No vulnerabilities found | None |
| Java, TypeScript, Python, pages, scripts | Semgrep 1.190 (`p/java`, `p/typescript`, `p/python`, `p/secrets`, metrics off) | 2 findings, both `formatted-sql-string` in `RegistrationTests` | False positives: test code concatenating the repository's own SQL file names and fixed table names. Recorded, review again at the next scan |
| Secrets | Gitleaks (`scripts/Scan-Secrets.ps1`) | Staged and history scans pass | None |
| Running app (dynamic) | ZAP 2.17.1 baseline, passive and alpha rules, traditional and AJAX spiders, against a throwaway app only | First run: 0 failures, 7 warnings, one of them real. Final: 0 failures, 65 passes, 6 informational or false-positive warnings | **Fixed three findings** (see [ZAP baseline](#zap-baseline--24-december-2026)). Reports archived in [docs/evidence/m6-zap](evidence/m6-zap) |

The scanners run from an ignored tools folder (`build/m6-tools`: pip-audit 2.10.1, Bandit 1.9.4, Semgrep 1.190.0 and govulncheck), so no project dependency changed for them. Trivy (images) waits for container images.

## Release acceptance suite (document 09)

| Case | Status | Evidence | Gap |
|---|---|---|---|
| T01 demo isolation, reset, expiry | Pass | SessionTests, HistoryTests, TransferTests (`purgeRemovesThePaymentGraphForAnExpiredSession`), core-browser-check | None for the local demo |
| T02 demo transfer and input rules | Pass | TransferTests, TransferInput tests | None |
| T03 ten identical requests, one debit | Pass | TransferTests (`tenRequestsResolveToOnePayment`, `retryAfterDiscardedResponseRecoversTheOnlyPayment`) | None |
| T04 rollback and reconciliation | Pass | TransferTests (`creditFailureRollsBackTheWholeInstructionAndReconciliationDetectsDamage`), `ledger_issue` view | None |
| T05 provider lost reply, hold kept | Pass | Go service tests, BillPaymentsHttpTests | Chrome crash and restart retired with `/classic` money flows (Go and Java cover it) |
| T06 review before debit | Pass | RiskShieldHttpTests, CommandHttpTests, risk-web and command checks (M4) | Model trained on synthetic data only |
| T07 AI fallback and quotas | Pass | 34 Python tests with a fake OpenRouter, RiskShieldHttpTests | None |
| T08 lab scenarios | Partial | Lab tests (`java scripts/Build.java test`), core-browser-check | Re-run the lab checks for this release |
| T09 race two transactions | Pass | TransferTests (`racesTwoBeneficiariesOnIndependentConnectionsOneHundredTimes`, `racesTransferAgainstReservationOneHundredTimes`), RegisteredTransfersHttpTests | None locally |
| T10 load (N03 demo transfers; N03a registered transfers) | **Pass (local)** | [T10 results](#t10--load-measurement--24-december-2026) | N03: p95 333 ms, 0%. N03a (decided 24 Dec 2026): p95 955 ms at 10 users, 0%. The 20-user registered figure (p95 3.06 s) is recorded as a stress result. Re-measure on hosting |
| T11 keyboard and screen reader (N05) | Partial | Keyboard order and 360/768/1440 px in every web check | No screen-reader run |
| T12 service-call security | **Pass (local)** | Go handler and Java-to-Go signing tests, HMAC tests for the intelligence service, CSRF and origin tests, the [ZAP baseline](#zap-baseline--24-december-2026) and the canary redaction check | Repeat ZAP on any hosting, with its TLS and proxy |
| T13 durable identity boundaries | Partial | IdentityBoundaryTests, StaffBoundaryTests, upgrade rehearsals | Restart with holds, savings and loans in one run |
| T14 signup races | Pass | CustomerProfileTests, CustomerSignupTests, RegistrationRestartTests | None locally |
| T15 sessions, throttling, foreign objects | Partial | Login, logout, session and pre-auth tests; HTTP 429 tests | Trusted-proxy handling waits for hosting |
| T16 registered transfers | Pass | RegisteredTransfersHttpTests, TransactionSecurityHttpTests, AccountNumbersHttpTests | None locally |
| T17 staff access | Partial | CommandHttpTests, StaffSessionTests, TotpTests | Two-person rule waits for high-impact staff actions |
| T18 Command figures | Partial | CommandHttpTests overview | Disconnected-source and reversal cases |
| T19 Command privacy and layout | Partial | Masking tests, command check at 1440 and 390 px | Export and cache redaction review |
| T20 savings | Pass | SavingsLoansHttpTests, savings-loans-web check | None |
| T21 bills | Pass | BillPaymentsHttpTests, bills-web check with the real simulator | None |
| T22 loans | Pass | SavingsLoansHttpTests, LoanRulesTests | None |
| T23 connected scenario and AI evidence | Partial | Insights tests, Python fixed cases | The full connected-scenario script |
| T24 mobile | Open (M8) | None | Waits for the app |
| T25 tier limits | Pass | TransferLimitsTests, RegisteredTransfersHttpTests | None |
| T26 verification | Pass | VerifyUpgradeHttpTests, TypedVerifyHttpTests (story v2: all eight typed/sample sequences, formats, retries, limits), verify and story checks | Native testing waits for M8 |
| T27 verification oversight | Pass | CommandHttpTests | None |

## Operations (document 08)

| Check | Status | Note |
|---|---|---|
| Upgrade rehearsal on a copy, twice | Pass | Done for phases H, I and M4 |
| Rollback to the previous build | Pass | Proven for phases H, I and M4 |
| Restore a backup into a separate volume and verify it | **Pass** | Rehearsed 24 Dec 2026: a fresh backup restored identical to live in all 94 tables, the app ran on it with Chrome checks passing, and the pre-M4 backup restored and upgraded. Found and fixed: backups lacked role definitions. `scripts/Test-Restore.ps1` repeats the drill |
| Resource measurements (memory, cold start) | Pass (local) | See T10: cold start 22.8 s, core 380–670 MB under load |
| Candidate hosting topology and costs | Open | Write-up only; no accounts or deployment |

## T10 · load measurement · 24 December 2026

**Setup.** k6 v2.4.0 (portable, checksum-verified, in `build/m6-tools`) on the same laptop: 4 logical cores and 15.8 GB, Windows 10. The test ran against a throwaway PostgreSQL 17 in Docker, with the M6 core build and the intelligence service live (scores only). Each test: a 30-second warm-up, then 20 virtual users for 5 minutes, separate customers for warm-up and measurement, unique Idempotency-Keys, and a 1-second pause after each transfer. Scripts: [scripts/perf](../scripts/perf). Everything ran on one machine (database, core, AI service and load generator), so these are local figures, not a benchmark.

| Run | Transfers | p50 | p95 | p99 | Unexpected errors | Throughput | N03 (p95 < 750 ms, < 1%) |
|---|---|---|---|---|---|---|---|
| Demo internal transfer (N03's subject), 20 users | 5,976 | 53 ms | **333 ms** | 672 ms | **0%** | 18 per second | **Pass** |
| Registered transfer (review + PIN approval + Shield + posting), 20 users | 2,526 | 1.14 s | **3.06 s** | 6.28 s | **1.93%** (49 "busy, retry") | 8.4 per second | Fail |
| Registered transfer, 10 users | 2,269 | 393 ms | 955 ms | 1.26 s | 0% | 6.8 per second | Fail on p95 |
| Registered transfer, 1 user, unloaded | 25 | review 16 ms + confirm 182 ms | confirm 240 ms (p90) | — | 0% | — | — |

**Correctness under load: perfect.** Across all runs, 5,033 registered transfers posted, with no duplicates and nothing held. `ledger_issue` stayed empty, total customer money was unchanged at ₦4,000,000, and no PIN attempt was recorded as failed. The 49 errors were all "busy, retry" refusals after the PIN check's 3-second wait.

**Why registered transfers are slower.** Each confirmation runs a memory-hard Argon2id PIN check (65 ms on its own, by design: OWASP's minimum of 19 MiB and 2 iterations, at most two at a time), then Shield's risk facts and model score, then the posting. On 4 cores shared by the database (95% average, 156% peak), the core (1.1 cores), the AI service and k6, capacity is about 7–8 approved transfers a second. The core's memory stayed at 380–670 MB; cold start was 22.8 s.

**Bug found and fixed while preparing this.** A busy PIN checker used to record a failed attempt. Under load, a customer who typed the right PIN could be warned, then locked out, and anyone who kept the checker busy could lock other customers out. Now the PIN approval takes a checking slot before the attempt is recorded, waiting up to 3 seconds. A busy server answers "unavailable, retry" (503) and counts nothing. Test: `aBusyPinCheckerNeverCountsAsAWrongPinAndShortBurstsWait`.

**Decision (24 December 2026, the owner).** A separate target for registered transfers: **N03a, p95 under 1.5 s at 10 users for five minutes, under 1% unexpected errors**, with a clean ledger and no busy refusal counted as a wrong PIN ([document 02](02-SRS.md)). The measured 10-user run meets it: p95 955 ms, 0% errors. N03 keeps its meaning for the demo's internal transfer, which passes at 20 users. The 20-user registered run is recorded as a stress result. Re-measure both on any hosting before release.

## ZAP baseline · 24 December 2026

**Setup.** The official `zaproxy/zap-stable` image (ZAP 2.17.1) ran `zap-baseline.py` from Docker against a **throwaway** app: a fresh PostgreSQL 17 container on 127.0.0.1:15432 provisioned by the current build (27 scripts, 34 migrations), with the core on 127.0.0.1:8080, Command switched on and your local core stopped for the scan. The baseline crawls (traditional spider for 3 minutes plus the AJAX spider in Firefox) and checks every response with the passive and alpha rules. It sends no attacks. Targets: `/` (the new pages), `/command.html` and `/classic`. Your local database was not touched.

**Findings fixed.**

| Finding (ZAP rule) | What it meant | Fix |
|---|---|---|
| Sensitive information in URL (10024) | The sign-in and sign-up forms had no `method`. ZAP's crawler fills in forms without running JavaScript and sent `/login?password=…`. A real browser already refuses such a submit, because the pages' policy says `form-action 'none'` | Every form in the new pages, `/classic`, the demo wallet and Command now says `method="post"`, so a submit without JavaScript can never put a field in a URL. The server refuses that POST (403). JavaScript users see no change |
| Cross-origin isolation headers missing (90004) | The pages did not send `Cross-Origin-Opener-Policy`, `-Embedder-Policy` or `-Resource-Policy` | All four page groups send `same-origin`, `require-corp` and `same-origin`. Everything they load is from the same origin. Tests: WebPagesTests, `everyPageIsIsolatedFromOtherOrigins` |
| Session cookie without SameSite (10054) and session response (10112) | Found on the second run: an anonymous POST to `/wallet.html`, `/command.html`, `/classic` or an unknown path got a `JSESSIONID`. The refused write still stored a CSRF token in a new server session, so anyone could create server sessions | The read-only page chains and the catch-all (GET only, everything else denied) no longer keep CSRF tokens. The API chains keep their own CSRF checks unchanged. Test: `aRefusedPageWriteCreatesNoSession` |

**Final run (all fixes in).** Root and Command each: 0 failures, 65 passes, 6 warnings, all recorded as acceptable:

| Warning | Why it stays |
|---|---|
| Absence of anti-CSRF tokens (10202, Medium risk, Low confidence) | False positive. The forms never submit natively (`form-action 'none'`, and the POST is refused). Every write is a JSON request with a session-bound `X-CSRF-Token` header and an exact `Origin` check |
| Non-storable content (10049) | Deliberate: every page and answer is `no-store` for a banking app |
| Base64 disclosure (10094) | Next.js build file names and the brand icons |
| Modern web application (10109), authentication request identified (10111) | Informational only |
| Sec-Fetch-* headers missing (90005) | About ZAP's own requests, not the app's responses |

**Redaction check with canary values (document 04).** On the same throwaway app a script registered a customer and signed in, then made a deliberately wrong sign-in, re-authenticated and set a PIN. It also sent a query-string value and an Authorization header. Every secret carried a unique marker. **None of the seven markers** (password, wrong password, PIN, session cookie, CSRF token, query value, bearer value) appeared in the core logs, the PostgreSQL log, a full `pg_dump` of the database or the ZAP reports.

**Image inventory for this run.**

| Image | Digest | Used for |
|---|---|---|
| `zaproxy/zap-stable` (ZAP 2.17.1) | `sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c` | Baseline scan, run with `--rm` |
| `postgres:17-alpine` | `sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24` | Throwaway database (same image as the local database) |

**Notes.** One run hung inside ZAP on its own add-on update check. Later runs pass `-config start.checkAddonUpdates=false`. Sanitized Markdown reports (no cookies, tokens or markers) are in [docs/evidence/m6-zap](evidence/m6-zap). While this was tested, one race test hit a database lock timeout once under full laptop load (scan, throwaway core and test containers at once). It passed 14/14 twice on its own and in the next full run (150/150). The money path gives up after a 2-second lock wait by design, so nothing was posted twice.

## Next steps, in order

1. Screen-reader pass (Windows Narrator) on the main journeys.
2. Lab re-run (T08) and the connected scenario (T23).
3. Hosting write-up (document 08), with no provisioning.

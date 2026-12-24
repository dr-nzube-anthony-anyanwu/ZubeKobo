# ZubeKobo | M6 release checks

**Started 24 December 2026 · Simulation only · Nothing is provisioned, published or deployed.**

This is the release evidence register that documents [04](04-Security.md#security-gates-and-incident-response), [08](08-Deployment.md#release-and-recovery-runbook) and [09](09-Testing.md#release-evidence) ask for. Each check has its status, its evidence and the gap that remains. "Pass" means a repeatable test or recorded run exists in this repository. "Partial" means some of the case is proven and the rest is listed. "Open" means not yet done. Statuses apply to the local loopback installation only.

## Release blockers (document 04, gate 3)

A release is blocked by any exposed credential, a failing isolation or ledger test, or an unresolved exploitable high or critical defect.

| Gate | Status on 24 Dec 2026 |
|---|---|
| Exposed credentials | None. Gitleaks passes on staged changes and the full history. `.env`, `infra/.secrets/` and the AI spending ledger are ignored by Git |
| Isolation and ledger tests | 147 PostgreSQL-profile tests, 15 default tests and 34 Python tests pass. `payments.ledger_issue` is empty on the local database |
| Exploitable high or critical defects | None known after the scans below. Two dependency findings were fixed today (see below) |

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

The scanners run from an ignored tools folder (`build/m6-tools`: pip-audit 2.10.1, Bandit 1.9.4, Semgrep 1.190.0 and govulncheck), so no project dependency changed for them. Trivy (images) and ZAP (dynamic scan) wait for container images and the disposable dynamic-scan run respectively.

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
| **T10 load: 20 users, 5 minutes, p95 < 750 ms, < 1% errors (N03)** | **Open** | None | **No measurement exists. First M6 gap to close** |
| T11 keyboard and screen reader (N05) | Partial | Keyboard order and 360/768/1440 px in every web check | No screen-reader run |
| T12 service-call security | Partial | Go handler and Java-to-Go signing tests, HMAC tests for the intelligence service, CSRF and origin tests | ZAP baseline not run |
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
| T26 verification | Pass | VerifyUpgradeHttpTests, verify checks | Native testing waits for M8 |
| T27 verification oversight | Pass | CommandHttpTests | None |

## Operations (document 08)

| Check | Status | Note |
|---|---|---|
| Upgrade rehearsal on a copy, twice | Pass | Done for phases H, I and M4 |
| Rollback to the previous build | Pass | Proven for phases H, I and M4 |
| Restore a backup into a separate volume and verify it | Open | Backups are taken before every upgrade, but no restore has been rehearsed |
| Resource measurements (memory, cold start) | Open | Measured with T10 |
| Candidate hosting topology and costs | Open | Write-up only; no accounts or deployment |

## Next steps, in order

1. T10 load measurement on a throwaway database (Docker `grafana/k6`, no install, no public endpoint).
2. Restore drill: the latest backup into a separate throwaway volume, with reconciliation.
3. ZAP baseline against the local throwaway app.
4. Screen-reader pass (Windows Narrator) on the main journeys.
5. Lab re-run (T08) and the connected scenario (T23).
6. Hosting write-up (document 08), with no provisioning.

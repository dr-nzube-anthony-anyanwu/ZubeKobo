# Local PostgreSQL • M3.8

Use fictional data only. Docker Desktop must be running in Linux container mode. The wallet on port 8068 still has its own in-memory ledger. This database serves the separate Spring core on port 8080.

## Start from the project root in PowerShell

```powershell
.\scripts\Initialize-LocalDb.ps1
docker compose -f infra/compose.yaml up -d --wait db
docker compose -f infra/compose.yaml port db 5432
docker compose -f infra/compose.yaml ps
```

Expect a healthy service at 127.0.0.1:5432. The PostgreSQL 17 image is pinned by digest and the container has a 512 MiB memory limit. The health check confirms that PostgreSQL accepts connections. Spring applies schema migrations during the next step.

The setup script creates three random local credentials under ignored `infra/.secrets/`. It preserves existing files. Keep them private and protect the SSD. Docker Compose mounts these files, which are plaintext on disk. The initial database administrator is separate from the Flyway schema owner and the Spring runtime. Only the latter two credentials are imported by Spring. Database roles are provisioned once on an empty volume by `infra/roles.sql`. V2 grants the runtime scoped application operations. Java checks ownership before serving customer data. Only the migration owner can alter tables.

## Test, then start the core

```powershell
Set-Location services/core
.\mvnw.cmd -Ppostgres verify
java -jar target/postgres/core-0.0.1-SNAPSHOT.jar --spring.profiles.active=local
```

The Maven profile adds database dependencies and runs MigrationTests in an independent Testcontainers database. No local password files are needed for those tests. The Spring profile selects loopback PostgreSQL and imports private credentials relative to services/core. The standard `.\mvnw.cmd verify` remains independent of Docker.

In a second terminal from the project root, check readiness and the applied migration.

```powershell
Invoke-RestMethod http://127.0.0.1:8080/health/ready
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -c "SELECT version, success FROM flyway_schema_history ORDER BY installed_rank"
```

Expect UP and successful V1 through V5 rows. Check reconciliation locally with the read-only query below. A healthy ledger has zero issues.

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -c "SELECT issue, count(*) FROM ledger_issue GROUP BY issue"
```

Readiness reports Spring's traffic state. It does not continuously probe PostgreSQL. The [session API](../docs/06-Contracts.md) uses a cookie shared across tabs in a browser profile. Do not print cookies or CSRF values. Use SessionTests for access checks and TransferTests for simulated payments, duplicate requests, races and rollback. HistoryTests checks receipt amounts, ledger signs, decline visibility, pagination and session boundaries. Run `.\mvnw.cmd -o -Ppostgres -Dtest=HistoryTests test` in services/core when Maven dependencies and container images are cached.

Open [the wallet](http://127.0.0.1:8080/wallet.html) using the exact numeric host. Only the session-enabled core serves it. Review a simulated transfer, confirm and open its receipt again from Activity after reloading. Tabs share a session. Use a separate browser profile for an independent wallet.

From the repository root with Chrome and playwright-core available to Node, run `node scripts/core-browser-check.cjs`. If using a local installation in build/browser-tools, set `$env:NODE_PATH=(Resolve-Path build/browser-tools/node_modules).Path` in that terminal. The test creates isolated browser contexts and synthetic sessions, writes screenshots and a receipt PDF to ignored build/, and simulates a dropped response after a real local commit. It advances a browser clock for the UI timer. SessionTests checks expiry separately in a disposable database.

Stop Java with Ctrl+C, then run `docker compose -f infra/compose.yaml stop db` from the root. The named volume stays in Docker storage. Stop before ejecting the SSD. Keep an independent secure backup of the volume data and matching credentials before any storage change.

## Future identity migrations

The [identity migration](../docs/05-Database.md#p11-customer-isolation) is outside the default Flyway location. Verify from services/core with `.\mvnw.cmd -Ppostgres "-Dtest=IdentityBoundaryTests,CustomerProfileTests" test`. Only disposable containers receive the privileged setup and separate identity history. Do not run the prerequisite on the persistent volume. A future authorized rollout needs a tested backup and restore, controlled role assumption and explicit migration configuration. If DDL fails, verify transactional rollback and both histories. Leave the separate prerequisite intact and keep identity disabled. After commit use a forward correction. See [recovery](../docs/P1-Ownership.md#additive-rollout-and-recovery). [Identity V2](../docs/05-Database.md#p12-customer-profiles) needs no additional setup. If the upgrade fails, verify the V1 history and customer and login counts before retrying in isolation. Keep signup closed. After commit retain all profiles and use a forward migration to correct issues.

For [staff isolation](../docs/05-Database.md#p11-staff-isolation), run `.\mvnw.cmd -Ppostgres "-Dtest=StaffBoundaryTests,StaffSessionTests" test` in services/core. The test uses disposable roles and a third history in staff. It needs no new installation. Leave staff setup off the persistent database. After any failure, keep private access disabled, check the prerequisite and all three histories, and rehearse a forward correction in isolation. The separate staff V2 prerequisite creates only a NOLOGIN reader. Tests cover a fresh staff schema and a populated V1 upgrade. If V2 fails, verify staff V1 history, principal status and audit rows. After commit retain V2 and correct forward. Avoid older readers that ignore revocation or grant versions.

### Disposable customer credentials

[Identity V3](../docs/05-Database.md#p12-customer-credentials) runs after V2. CustomerCredentialTests applies the separate role grants only in its disposable database. See [verification](INSTALLATION.md#p1-customer-credentials-and-command). Leave persistent databases untouched. On failure disable enrollment, verify identity history and existing profile counts, and check grants separately. Preserve committed credentials and correct forward. Never print hashes or reset passwords during migration.

### Disposable registered wallets

Run `.\mvnw.cmd -Ppostgres "-Dtest=WalletOwnershipTests,OpeningGrantTests" test` in services/core. The test applies identity V1–V6 before the finance prerequisite and [finance V1](../docs/05-Database.md#p12-wallet-ownership). Finance has a separate Flyway history. No additional installation is needed. Leave the persistent database untouched. After a failure, keep signup disabled, verify both histories and existing profiles, then retry in isolation. After commit retain the ledger and references, reconcile owners and backing accounts, and correct forward. Never recreate the ledger as a retry.

[Finance V2](../docs/05-Database.md#p12-opening-grant) requires the separate opening writer role. Both tests set up disposable roles automatically. No persistent upgrade is authorized. On failure keep registration disabled, verify the finance history and compare wallet and grant counts against the pre-upgrade snapshot. V2 itself creates no grants. After commit preserve journals, reconcile both signed legs to the owner and OPENING account, and correct forward. Never reissue credit based on a lost response.

### Disposable registration

In services/core run `.\mvnw.cmd -Ppostgres "-Dtest=RegistrationTests,RegistrationRestartTests" test`. The test provisions [registration](../docs/05-Database.md#p12-registration-transaction) after identity V6, credential roles, opening writer and finance V2. Staff fixtures verify isolation. No global setup is required. Never run these prerequisites on the persistent database without explicit approval. The restart test launches two short-lived JVMs in sequence using the installed JDK and passes synthetic inputs through a private pipe. It restarts only its own disposable database. The test resolves the new loopback port before reconnecting. A failed readiness check is a test failure. Check Docker capacity and retry on a new disposable fixture. Never restart the persistent service for this check.

On failure keep signup disabled, verify all Flyway histories and separate role grants, and reconcile successful audits against profiles, credentials, wallet owners, balanced grants and outbox events without exposing credential data. Duplicate usernames may retain request rows only. After commit preserve keys and journal IDs and correct forward. Rehearse restore in isolation before cutover.

### Disposable login throttling

In services/core run `.\mvnw.cmd -Ppostgres "-Dtest=LoginThrottleTests,CustomerSignupTests" test`. The test creates isolated [throttle roles and history](../docs/05-Database.md#p13-customer-login-limits) and generates a temporary shared key. No additional install or persistent configuration is needed. Keep login disabled if setup fails. Check the role grants and migration history and retry on a disposable instance. After commit use a forward correction. Do not reset live counters to recover an unavailable limiter.

[Signup throttling](../docs/05-Database.md#p13-customer-signup-limits) uses throttle V2 and [separate grants](../infra/signup-throttle-grants.sql) after registration roles exist. On migration failure keep signup closed, check V1 history and existing login counters, and rehearse on a fresh disposable instance. If only the grant fails, verify V2 and role ownership before retrying the grant. After commit retain counters and correct forward. Never fall back to unguarded signup or reset the persistent volume.

### Disposable username verification

From services/core run `.\mvnw.cmd -Ppostgres "-Dtest=PasswordWorkTests,CustomerLoginTests,CustomerSessionTests,CustomerLogoutTests,RegistrationRestartTests" test`. The fixtures apply [identity V6](../docs/05-Database.md#p13-customer-sessions) and throttle V2 before the verifier and session issuer grants. Apply [activity grants](../infra/session-activity-grants.sql) last. No persistent setup is needed. If V5 fails, leave login disabled and verify V4 history, credentials, enablement flags and session counts. After commit retain versions and use a forward correction. Require fresh authentication for old sessions. Never revert to readers that skip version checks.

On identity V6 failure keep customer access disabled, confirm transactional rollback against V5 history and check existing session deadlines, revocations and customer versions. Retry in a disposable database. For a grant failure verify both functions and issuer membership before retrying the grant. After commit preserve revocations and correct forward. Never restore an older login state to undo logout.

## Customer accounts

Phase A turns on Create account and Log in. It needs one privileged setup on your local database. That setup creates the identity, finance, staff, registration, throttle and portal schemas, their NOLOGIN roles and their separate Flyway histories. It runs the same ordered steps that the disposable tests prove in [CustomerAccountsHttpTests](../services/core/src/postgres-test/java/ng/zubekobo/core/CustomerAccountsHttpTests.java). It also lets the runtime login switch into `zk_customer_app` without inheriting it.

From the repository root, with Docker running and the core stopped:

```powershell
Set-Location services/core
.\mvnw.cmd -Ppostgres verify
Set-Location ../..
.\scripts\Enable-CustomerAccounts.ps1
Set-Location services/core
java -jar target/postgres/core-0.0.1-SNAPSHOT.jar --spring.profiles.active=local --zubekobo.customers.enabled=true
```

Open [127.0.0.1:8080](http://127.0.0.1:8080). Stop the core before rebuilding: on Windows the running JAR is locked, so the tests pass but Maven's final repackage step fails. The script first writes a `pg_dump` backup to `%USERPROFILE%\ZubeKobo-backups`, which is off the external drive. It refuses to run while port 8080 is in use. It can be run again: existing roles are skipped and only pending migrations apply. Startup with customers enabled fails with a clear message if setup has not run. Without the flag the demo behaves exactly as before.

**Recovery.** Every migration is transactional. If setup fails, nothing from the failed step remains. Leave customers disabled, read the logged step, fix the cause and run the script again. Never delete schemas or roles to retry. After success, correct problems with forward migrations only. To return to the previous state, restore the backup into a **separate** volume with `pg_restore`, verify demo balances, `ledger_issue` and Flyway histories there, and switch only after reconciling any later writes. The backup holds tables, not roles. The original `roles.sql` roles must exist, and the setup script recreates the customer roles. Registered customers and their wallets are durable. Do not remove them to undo a test.

**Phase B upgrade.** Run the same script again. It adds the verify and payments histories and portal V2, gives every existing customer an Unverified tier and grants the new capabilities. Earlier steps are skipped.

**Phase G upgrade.** With the core stopped, run `.\scripts\Enable-CustomerAccounts.ps1` again. It backs up, then adds payments V4, verify V4 and command V2 and the statement grants. Notifications start from the upgrade: earlier transfers and bills appear in the statement but not in the inbox.

**Phase F upgrade and Command owner.** With the core stopped, run `.\scripts\Enable-CustomerAccounts.ps1 -Staff Bootstrap`. It backs up, applies staff V3, verify V3 and the new command history, creates `zk_staff_auth`, `zk_command_owner` and `zk_command_staff`, and lets the runtime login switch into the two staff roles without inheriting them. It then creates the one pending owner and writes a single-use, 24-hour enrollment link to `infra/.secrets/command-enrollment.url`. A second bootstrap is refused and changes nothing. If the link expires before you use it, run `-Staff Reissue`. Grant or revoke a permission with `-Staff Grant -Permission VERIFY_REVIEW` or `-Staff Revoke -Permission VERIFY_REVIEW`. Each takes a backup first. Start the core with `--zubekobo.command.enabled=true` as well as customers. Staff audit rows cannot be updated or deleted, even by the schema owner, so never try to tidy them.

Signup allows five attempts per address per hour and login ten per ten minutes. On localhost every attempt comes from 127.0.0.1, so repeated experiments can reach the limit. Wait for the time shown. Restarting the local core also starts fresh counters, because without `zubekobo.customers.key` each process uses its own key.

## Restore a backup (rehearsed 24 December 2026)

Each run of `Enable-CustomerAccounts.ps1` saves `zubekobo-<date>-<time>.dump` and, since M6, `zubekobo-<date>-<time>.roles.sql` beside it in `%USERPROFILE%\ZubeKobo-backups`. A dump holds tables, functions, owners and grants, but not the roles themselves. The roles file holds their definitions, **never passwords**. For backups made before M6, use `zubekobo-20261224-roles.sql` in the same folder: no roles were added between Phase I and M4, and extra roles do no harm to older backups.

**Check a backup any time (safe, never touches your database):** `.\scripts\Test-Restore.ps1` restores the newest backup into a throwaway container on 127.0.0.1:15433. It applies the roles, restores with `pg_restore --exit-on-error` and reports customers, transfers, ledger issues, the journal sum, superuser-owned functions and every schema version. Then it removes the container (`-Keep` leaves it for inspection). It fails loudly on a damaged backup or any failed check. Give `-Backup <file>` for another backup.

**Rehearsed results.**
- A fresh backup restored into a new cluster in 7.7 seconds and matched the live database in all 94 tables, row for row.
- No function was owned by a superuser, and the Phase I role fence was intact.
- The core started on the restored copy with the real pepper, and the send and demo Chrome checks passed.
- The real pre-M4 backup (12:07) restored and then upgraded with the M4 build exactly like the live upgrade (9 scripts, 18 present, 2 migrations).
- The 02:25 backup (before Phase H) and the 12:07 backup both pass `Test-Restore.ps1`, and a deliberately damaged copy is refused.

**To actually replace your database** (only after a failure, and only with your decision):
1. Stop the core and the intelligence service. Keep the current volume; never delete it before the restored copy is proven.
2. Start a **new** PostgreSQL volume and container with new admin credentials.
3. Apply the roles file with `psql -f <roles.sql>`. The only expected message is `role "postgres" already exists`.
4. Restore the dump with `pg_restore -d zubekobo --exit-on-error`.
5. Set the login passwords of `zk_migrator` and `zk_runtime` to the values in `infra/.secrets/core/`, since roles files carry none.
6. Run the checks `Test-Restore.ps1` reports, then point `spring.datasource.url` at the new volume.
7. Keep the same `infra/.secrets/core/zubekobo.security.pin-pepper`. Without it, every PIN needs a staff reset. Its copy is in the backup folder.
8. Reconcile anything done after the backup was taken before reopening.

## Recovery

- If port 5432 is busy, identify its owner before starting. Never point the app at another project.
- If credentials are missing, restore the original files for the existing volume before initialization. Generating new ones cannot rotate existing database passwords.
- If a migration fails, stop the core. PostgreSQL rolls back transactional DDL. Inspect the migration version and Flyway history. Rehearse the correction on a disposable database. Only correct an unapplied migration when it has never succeeded in any environment. For committed V1 through V5 migrations, keep checksums intact and add a forward migration.
- Before V5, stop writers and back up the entire database. If V5 fails, verify V4 history, balances, active holds and reservation events. After success, verify ledger_issue is empty and provider_progress shows existing unattempted holds as RESERVED. Keep claims and observations with their original holds and references. Rehearse a forward correction on a disposable copy. If restoring an older backup into an isolated volume, reconcile missing attempts before allowing dispatch. An absent reply never authorizes another submission or release.
- Before V4, stop all writers and back up the V3 database. On failure verify V3 history, original balances and absence of partial holds or clearing accounts. After V4, verify one CLEARING account per session, zero ledger issues and one active hold per RESERVED payment. Keep payment, hold, claim, audit and outbox together. Earlier writers ignore holds, so keep them stopped. Rehearse a forward fix on a disposable copy or restore the matching backup into an isolated volume before switching. Never clear holds to repair a timeout.
- For a V2 failure, verify V1 is still intact and no partial accounts or journals remain. Restore the pre-upgrade backup into an isolated volume if verification fails. Never downgrade the live schema.
- For V3, first stop writes and preserve an independent backup. On failure verify V2 checksums and the existing opening journals. After a successful V3 keep payment records and their claims together. Check ledger_issue and audit/outbox counts before reopening. Rehearse any corrective migration on a disposable copy. Never retry a payment with a fresh key to repair an uncertain result.
- To revert application behaviour, stop the database-enabled process and run the default core without the postgres profile. This leaves the volume intact. For data recovery, restore a backup into a separate volume and verify it before switching. Never run Flyway clean, delete the volume or edit migration history to bypass a failure.

## Phase H · account numbers (done 24 December 2026)

**Done on 24 December 2026** with your approval: backup `zubekobo-20261224-022559.dump`, 8 scripts run, 17 already present, 2 migrations applied, all 94 wallets numbered. The steps below remain as the record and for other machines. `build/preH` keeps the previous build for rollback.

**What it changes.** Finance V5 adds a permanent ten-digit number for every registered wallet (a new table, a trigger that numbers new wallets at sign-up, and a one-time backfill). Payments V5 adds the functions that send to a number, save a recipient by number and show masked numbers. One grant-only script, `infra/account-number-grants.sql`. Nothing existing is edited or deleted: balances, journals, references, opening grants, tiers and saved recipients stay exactly as they are. See [document 05](../docs/05-Database.md#phase-h--account-numbers).

**Until you approve,** keep running today's version, which was copied to `build/preH` (ignored by Git). From services/core:

```powershell
java -jar ../../build/preH/core-preH.jar --spring.profiles.active=local --zubekobo.customers.enabled=true --zubekobo.bills.enabled=true --zubekobo.command.enabled=true --zubekobo.web.root=../../build/preH/web-out
```

Do not start `target/postgres/core-0.0.1-SNAPSHOT.jar` (the Phase H build) against the local database before the upgrade: its account-number routes need the new migrations.

**Upgrade, once approved.** Rehearsed on 24 December 2026 on a throwaway database built with today's version and real data from the statement and transfer checks: 8 scripts run, 17 already present, 2 migrations applied, the before and after snapshot identical, every wallet numbered once, and a second backfill numbering nothing.

1. Stop the core (close its window or press Ctrl+C). The setup script refuses to run while port 8080 is in use.
2. From the repository root run `.\scripts\Enable-CustomerAccounts.ps1`. Do not add `2>&1`. It backs up the whole database to `%USERPROFILE%\ZubeKobo-backups\zubekobo-<date>-<time>.dump` first, then applies only what is missing. Expected: the last line ends with `2 migrations applied` (the rehearsal showed `8 scripts run, 17 already present, 2 migrations applied`; script counts can differ slightly on your database).
3. Verify. Every line should end in 0 except `numbers`, which should equal your number of customers:

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -At -c "SELECT count(*) FILTER (WHERE n.number IS NULL) AS without_number, count(n.number) AS numbers, count(n.number) - count(DISTINCT n.number) AS duplicates FROM finance.wallet w LEFT JOIN finance.account_number n ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id)"
```

4. Start the core as usual with the Phase H build (the README command plus `--zubekobo.bills.enabled=true --zubekobo.command.enabled=true`) and open http://127.0.0.1:8080/dashboard. Your account number is on the wallet card.

**If something goes wrong.**

- *The script stops with an error:* each migration runs in a transaction, so nothing from the failed step remains. Start today's version again (the command above). Your data is unchanged.
- *After a successful upgrade you want the old application back:* stop the core and start today's version with the command above. The rehearsal showed it starts and works against the upgraded database (its transfer check passed), and new sign-ups still get a number because the trigger lives in the database. The numbers stay assigned and are never reissued.
- *You want the database exactly as it was:* restore the backup from step 2 into a separate volume with `pg_restore` as described in [Recovery](#customer-accounts), check it there, and switch only after accounting for anything done since the upgrade.

## Phase I · transaction approval (done 24 December 2026)

**Done on 24 December 2026** with your approval: pepper created (copy in `%USERPROFILE%\ZubeKobo-backups`), backup `zubekobo-20261224-075624.dump`, 10 scripts run, 17 already present, 2 migrations applied, then `SECURITY_REVIEW` granted (backup `zubekobo-20261224-075712.dump`). The steps below remain as the record and for other machines. `build/preI` keeps the previous build for rollback.

**On this exFAT drive** git cannot record file ownership, so `New-PinPepper.ps1` stops with "dubious ownership" and "The pepper path must be ignored by Git" unless git trusts the folder. Either run `git config --global --add safe.directory D:/technologies/ZubeKobo` once, or for one session: `$env:GIT_CONFIG_COUNT='1'; $env:GIT_CONFIG_KEY_0='safe.directory'; $env:GIT_CONFIG_VALUE_0='D:/technologies/ZubeKobo'`.

**What it changes.** A new `security` schema with its own Flyway history (security V1): transaction PINs (only a peppered Argon2id verifier is stored), passkeys, attempts and locks, freeze, password re-checks, recovery requests, session labels, security events and Shield observations. Staff V4 adds the `SECURITY_REVIEW` permission. Three infra scripts: `security-roles.sql` (run once), `security-grants.sql` and a changed `customer-app-grants.sql` (both grant-only and repeatable). Nothing existing is edited or deleted: balances, journals, account numbers, saved recipients, tiers, sessions and staff records stay exactly as they are.

**The role change.** Money functions move from `zk_customer_app` to a new role, `zk_customer_approved`. Only Phase I builds switch into the new role, and they check an approval before every money action. A build from before Phase I switches into `zk_customer_app`, so on an upgraded database it can no longer move money. Started with customer accounts on, it refuses to start ("permission denied for schema payments"). This is deliberate: an old build would otherwise send money without a PIN.

**The PIN pepper.** Phase I needs one more local secret, `infra/.secrets/core/zubekobo.security.pin-pepper` (ignored by Git). `.\scripts\New-PinPepper.ps1` creates it once, never prints it and never replaces it. It is **not** inside database backups. Keep a copy with your backups: if it is lost or changed, every PIN stops working and each customer needs a staff PIN reset. Without the file the core still starts, but setting or using a PIN fails closed (503 `SECURITY_UNAVAILABLE`).

**Until you approve,** keep running today's version, copied to `build/preI` (ignored by Git). From services/core:

```powershell
java -jar ../../build/preI/core-preI.jar --spring.profiles.active=local --zubekobo.customers.enabled=true --zubekobo.bills.enabled=true --zubekobo.command.enabled=true --zubekobo.web.root=../../build/preI/web-out
```

Do not start the Phase I build (`target/postgres/core-0.0.1-SNAPSHOT.jar`) against the local database before the upgrade. Its customer pool needs the new role.

**Upgrade, once approved.** Rehearsed on 24 December 2026 on a throwaway database provisioned by today's version, with real data from today's send, savings and loans, bills and account-number checks. Results: 10 scripts run, 17 already present, 2 migrations applied; all 58 existing tables identical row for row; a second run applied nothing (9 scripts, 18 present, 0 migrations).

1. Stop the core. The setup script refuses to run while port 8080 is in use.
2. From the repository root run `.\scripts\New-PinPepper.ps1`, then copy `infra\.secrets\core\zubekobo.security.pin-pepper` somewhere safe off the external drive, next to your backups.
3. Run `.\scripts\Enable-CustomerAccounts.ps1`. Do not add `2>&1` or `*>`. It backs up the whole database to `%USERPROFILE%\ZubeKobo-backups` first. Expected last line: `... 2 migrations applied` (script counts may differ slightly).
4. Optional, to review PIN resets in Command: `.\scripts\Enable-CustomerAccounts.ps1 -Staff Grant -Permission SECURITY_REVIEW`.
5. Verify. The first line must be `f`, the second `t`, the third your number of customers:

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -At -c "SELECT pg_has_role('zk_customer_app','zk_payments_writer','MEMBER')" -c "SELECT pg_has_role('zk_customer_approved','zk_payments_writer','USAGE')" -c "SELECT count(*) FROM identity.customer_profile"
```

6. Start the core as usual with the Phase I build (the README command). Open http://127.0.0.1:8080/security: it should offer **Create your transaction PIN**. For passkeys, open http://localhost:8080 instead. Passkeys need a name, not an IP address.

**If something goes wrong.**

- *The script stops with an error:* each migration runs in a transaction, so nothing from the failed step remains. If it stopped before `security-grants.sql`, today's version still works: start it with the command above. If it got further, use the next point.
- *After a successful upgrade you want the old application back:* the old version cannot move money on the upgraded database (see the role change above). Start it **with customer accounts off**, so only Try demo runs and every customer page and route is closed (403). The rehearsal checked this, and the old demo check passed:

```powershell
java -jar ../../build/preI/core-preI.jar --spring.profiles.active=local
```

- *You want the database exactly as it was:* restore the backup from step 3 into a separate volume with `pg_restore`, as described in [Recovery](#customer-accounts). Check it there, and switch only after accounting for anything done since the upgrade. Backups hold tables, not roles: in the new volume, today's setup recreates today's roles, so today's version works there normally.
- **Never** run the previous version's `Enable-CustomerAccounts.ps1` (or its provisioning) against the upgraded database. Its grant script gives the money functions back to `zk_customer_app` and would reopen payments without a PIN. Running the Phase I setup again moves them back.

## M4 · Shield holds and insights (done 24 December 2026)

**Done on 24 December 2026** with your approval: intelligence key created, backup `zubekobo-20261224-120753.dump`, 9 scripts run, 18 already present, 2 migrations applied, `AI_ENABLED=true` set in the root `.env`. `build/preM4` keeps the previous build for rollback.

**What it changes.** Payments V6 adds `payments.transfer_hold`: a transfer Shield holds for review reserves the money, like a pending bill, without posting anything. It also adds the functions that hold, list and settle a hold exactly once. Nothing in the existing payment, entry or claim tables changes. Security V2 does three things:
- adds review cases, the monthly insight cache and three columns on Shield records (score, model version, payment), empty for every older row
- widens two checks, the Shield decision (adding ALLOW and REVIEW) and the event kinds (adding four review alerts)
- adds the risk, review and insight functions

The grant script gains a block that lets the security functions read earlier payments and settle holds. It skips itself until payments V6 exists.

**Until you approve,** keep running today's version, copied to `build/preM4` (ignored by Git). From services/core:

```powershell
java -jar ../../build/preM4/core-preM4.jar --spring.profiles.active=local --zubekobo.customers.enabled=true --zubekobo.bills.enabled=true --zubekobo.command.enabled=true --zubekobo.web.root=../../build/preM4/web-out
```

**Upgrade, once approved.** Rehearsed on 24 December 2026 on a throwaway database provisioned by today's version, with real data from today's send, savings and loans, bills and Security Centre checks (PINs, a lock, a freeze, a passkey and Shield records). Results:
- 9 scripts run, 18 already present, 2 migrations applied.
- All 69 existing tables identical row for row. On Shield records, the original columns are identical and the three new ones empty.
- A second run applied nothing.

1. Stop the core.
2. Set up the intelligence service once: [M4 intelligence service](INSTALLATION.md#m4-intelligence-service). This covers the Python environment, `.\scripts\New-IntelligenceKey.ps1` and `.\scripts\Start-Intelligence.ps1 -Test`.
3. Run `.\scripts\Enable-CustomerAccounts.ps1` without `2>&1` or `*>`. It backs up first. Expected last line: `... 2 migrations applied`.
4. Verify. Expect `6`, then `2`, then `f`:

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -At -c "SELECT max(version) FROM payments.flyway_schema_history" -c "SELECT max(version) FROM security.flyway_schema_history" -c "SELECT pg_has_role('zk_customer_app','zk_payments_writer','MEMBER')"
```

5. In one terminal run `.\scripts\Start-Intelligence.ps1`. In another, start the core as usual with the M4 build. Shield works without the service, using its rules and templates, so the order does not matter.
6. For live AI wording, set `AI_ENABLED=true` in the root `.env` and restart the service. Spending is capped as described in the installation guide.

**If something goes wrong.**

- *The script stops with an error:* each migration is transactional. Start today's version again with the command above.
- *After a successful upgrade you want today's version back:* stop the core and start the `build/preM4` command above. The rehearsal showed it starts on the upgraded database and its send and Security Centre checks pass. Transfers held at that moment stay reserved: today's version cannot release them, and they wait for the M4 version to come back.
- *You want the database exactly as it was:* restore the step 3 backup into a separate volume, as described in [Recovery](#customer-accounts).
- As before, never run an older version's setup script on an upgraded database.

## Story v2 · typed practice codes (done 24 December 2026)

**Done on 24 December 2026** with your approval: backup `zubekobo-20261224-191539.dump` with its role file, 9 scripts run, 18 already present, 1 migration applied, using the build whose SHA-256 matched the one that passed the throwaway checks.

**What it changes.** Verify V5 only inserts ten allowlisted `DEMO-TYPED*` fixture rows, so typed fictional entry maps onto codes the existing checks already accept. No table, column, function or grant changes, and no typed value is ever stored. Balances, tiers, applications and staff records are untouched.

**Verify.** Expect `5`, then `10`, then `0`:

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -At -c "SELECT max(version) FROM verify.flyway_schema_history" -c "SELECT count(*) FROM verify.fixture WHERE code LIKE 'DEMO-TYPED%'" -c "SELECT count(*) FROM payments.ledger_issue"
```

The result on 24 December 2026: verify at V5, 10 typed fixtures, no ledger issues, 198 customers with their tiers unchanged.

**If something goes wrong.** For a clean return, restore the backup above into a separate volume, as described in [Recovery](#customer-accounts). Running the previous build on the upgraded database was not rehearsed this time, so do not rely on it. As before, never run an older version's setup script on an upgraded database.

## M8.3 · app devices (done 25 December 2026)

**Done on 25 December 2026** with your approval: backup `zubekobo-20261225-010757.dump` with its role file, 10 scripts run, 18 already present, 1 migration applied. Afterwards identity is at V7, no devices, no ledger issues, all 198 customers present and the session issuer can run the new functions. The core now runs the M8.3 build with `--zubekobo.app.enabled=true`; `build/preM83` keeps the previous build for rollback.

**What it changes.** Identity V7 adds `identity.customer_device` and `identity.device_refresh`, a nullable `device_id` on `identity.login_session`, six functions and one trigger; `infra/native-session-grants.sql` lets the session issuer run five of them. Nothing existing is edited or deleted, and web sessions are untouched. The app routes stay off until the core is started with `--zubekobo.app.enabled=true`.

**Upgrade, once approved.** Stop the core and run `.\scripts\Enable-CustomerAccounts.ps1` without `2>&1`. It backs up first and should end with `1 migrations applied`. Verify, expecting `7`, then `0`, then `0`:

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -At -c "SELECT max(version) FROM identity.flyway_schema_history" -c "SELECT count(*) FROM identity.customer_device" -c "SELECT count(*) FROM payments.ledger_issue"
```

Then start the core as usual and add `--zubekobo.app.enabled=true`.

**If something goes wrong.** The migration is one transaction. A build from before M8.3 ignores the new tables and column, but running it on the upgraded database has not been rehearsed. For a clean return, restore the backup into a separate volume as described in [Recovery](#customer-accounts).


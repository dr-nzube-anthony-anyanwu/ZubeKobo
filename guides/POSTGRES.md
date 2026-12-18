# Local PostgreSQL • M2B.6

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

Expect UP and successful V1, V2 and V3 rows. Check reconciliation locally with the read-only query below. A healthy ledger has zero issues.

```powershell
docker compose -f infra/compose.yaml exec -T db psql -U postgres -d zubekobo -c "SELECT issue, count(*) FROM ledger_issue GROUP BY issue"
```

Readiness reports Spring's traffic state. It does not continuously probe PostgreSQL. The [session API](../docs/06-Contracts.md) uses a cookie shared across tabs in a browser profile. Do not print cookies or CSRF values. Use SessionTests for access checks and TransferTests for simulated payments, duplicate requests, races and rollback. HistoryTests checks receipt amounts, ledger signs, decline visibility, pagination and session boundaries. Run `.\mvnw.cmd -o -Ppostgres -Dtest=HistoryTests test` in services/core when Maven dependencies and container images are cached.

Open [the wallet](http://127.0.0.1:8080/wallet.html) using the exact numeric host. Only the session-enabled core serves it. Review a simulated transfer, confirm and open its receipt again from Activity after reloading. Tabs share a session. Use a separate browser profile for an independent wallet.

From the repository root with Chrome and playwright-core available to Node, run `node scripts/core-browser-check.cjs`. If using a local installation in build/browser-tools, set `$env:NODE_PATH=(Resolve-Path build/browser-tools/node_modules).Path` in that terminal. The test creates isolated browser contexts and synthetic sessions, writes screenshots and a receipt PDF to ignored build/, and simulates a dropped response after a real local commit. It advances a browser clock for the UI timer. SessionTests checks expiry separately in a disposable database.

Stop Java with Ctrl+C, then run `docker compose -f infra/compose.yaml stop db` from the root. The named volume stays in Docker storage. Stop before ejecting the SSD. Keep an independent secure backup of the volume data and matching credentials before any storage change.

## Recovery

- If port 5432 is busy, identify its owner before starting. Never point the app at another project.
- If credentials are missing, restore the original files for the existing volume before initialization. Generating new ones cannot rotate existing database passwords.
- If a migration fails, stop the core. PostgreSQL rolls back transactional DDL. Inspect the migration version and Flyway history. Rehearse the correction on a disposable database. Only correct an unapplied migration when it has never succeeded in any environment. For committed V1 through V3 migrations, keep its checksum intact and add a forward migration.
- For a V2 failure, verify V1 is still intact and no partial accounts or journals remain. Restore the pre-upgrade backup into an isolated volume if verification fails. Never downgrade the live schema.
- For V3, first stop writes and preserve an independent backup. On failure verify V2 checksums and the existing opening journals. After a successful V3 keep payment records and their claims together. Check ledger_issue and audit/outbox counts before reopening. Rehearse any corrective migration on a disposable copy. Never retry a payment with a fresh key to repair an uncertain result.
- To revert application behaviour, stop the database-enabled process and run the default core without the postgres profile. This leaves the volume intact. For data recovery, restore a backup into a separate volume and verify it before switching. Never run Flyway clean, delete the volume or edit migration history to bypass a failure.

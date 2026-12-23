# Turn on registered customer accounts in the LOCAL database. Safe to run again.
# Takes a full backup first, outside the repository and off the external drive by default.
# Never deletes, resets or rewrites existing data. Fictional data only.
[CmdletBinding()]
param([string]$BackupDirectory = (Join-Path $env:USERPROFILE 'ZubeKobo-backups'))

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compose = Join-Path $root 'infra/compose.yaml'
$jar = Join-Path $root 'services/core/target/postgres/core-0.0.1-SNAPSHOT.jar'

if (!(Test-Path -LiteralPath $jar -PathType Leaf)) {
    throw 'Build first: in services/core run .\mvnw.cmd -Ppostgres verify'
}
foreach ($name in 'admin', 'core/spring.flyway.password', 'core/spring.datasource.password') {
    if (!(Test-Path -LiteralPath (Join-Path $root "infra/.secrets/$name") -PathType Leaf)) {
        throw 'Local database credentials are missing. Restore the original files before continuing.'
    }
}
if (Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Stop the running ZubeKobo core on port 8080 first, so no older writer is active during the upgrade.'
}

docker compose -f $compose up -d --wait db
if ($LASTEXITCODE) { throw 'PostgreSQL did not start. Nothing was changed.' }

# Dump inside the container and copy the file out, so PowerShell never re-encodes binary output.
New-Item -ItemType Directory -Force -Path $BackupDirectory | Out-Null
$backup = Join-Path $BackupDirectory ("zubekobo-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
docker compose -f $compose exec -T db pg_dump -U postgres -d zubekobo -Fc -f /tmp/zk-backup.dump
if ($LASTEXITCODE) { throw 'Backup failed. Nothing was changed.' }
$container = docker compose -f $compose ps -q db
docker cp "${container}:/tmp/zk-backup.dump" $backup
if ($LASTEXITCODE) { throw 'Copying the backup failed. Nothing was changed.' }
docker compose -f $compose exec -T db rm -f /tmp/zk-backup.dump | Out-Null
if ((Get-Item -LiteralPath $backup).Length -le 0) { throw 'The backup is empty. Nothing was changed.' }
Write-Output "Backup saved: $backup"

Push-Location (Join-Path $root 'services/core')
try {
    java -jar $jar --spring.profiles.active=local,provision
    if ($LASTEXITCODE) { throw 'Provisioning failed. See the message above and guides/POSTGRES.md#customer-accounts.' }
} finally {
    Pop-Location
}
Write-Output 'Customer accounts are ready. Start the core with --zubekobo.customers.enabled=true'

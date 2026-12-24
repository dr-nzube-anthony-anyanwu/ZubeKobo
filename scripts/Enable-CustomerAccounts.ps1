# Turn on registered customer accounts in the LOCAL database. Safe to run again.
# Takes a full backup first, outside the repository and off the external drive by default.
# Never deletes, resets or rewrites existing data. Fictional data only.
#
# Optional Command staff administration (phase F), after the same backup and provisioning:
#   -Staff Bootstrap               create the pending owner once and write a 24-hour, single-use
#                                  enrollment link to infra/.secrets/command-enrollment.url
#   -Staff Reissue                 replace an unused link while the owner has not enrolled yet
#   -Staff Grant  -Permission X    give the owner VERIFY_REVIEW, SECURITY_REVIEW, OVERVIEW_READ or AUDIT_READ
#   -Staff Revoke -Permission X    take one away; the owner's current session ends at once
[CmdletBinding()]
param(
    [string]$BackupDirectory = (Join-Path $env:USERPROFILE 'ZubeKobo-backups'),
    [ValidateSet('None', 'Bootstrap', 'Reissue', 'Grant', 'Revoke')][string]$Staff = 'None',
    [ValidateSet('', 'OVERVIEW_READ', 'AUDIT_READ', 'VERIFY_REVIEW', 'SECURITY_REVIEW')][string]$Permission = ''
)
if (($Staff -in 'Grant', 'Revoke') -ne [bool]$Permission) {
    throw 'Use -Permission with -Staff Grant or -Staff Revoke, and only then.'
}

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
# M6: a backup holds tables, not roles, and owners and grants need the roles to exist. Save the role
# definitions beside it (never passwords: --no-role-passwords), so the backup can be restored on its own.
$roles = [IO.Path]::ChangeExtension($backup, '.roles.sql')
docker compose -f $compose exec -T db pg_dumpall -U postgres --roles-only --no-role-passwords -f /tmp/zk-roles.sql
if ($LASTEXITCODE) { throw 'Saving the role definitions failed. Nothing was changed.' }
docker cp "${container}:/tmp/zk-roles.sql" $roles
if ($LASTEXITCODE) { throw 'Copying the role definitions failed. Nothing was changed.' }
docker compose -f $compose exec -T db rm -f /tmp/zk-roles.sql | Out-Null
Write-Output "Backup saved: $backup (roles: $(Split-Path -Leaf $roles))"

Push-Location (Join-Path $root 'services/core')
try {
    $staffArgs = @("--zubekobo.provision.staff=$($Staff.ToLowerInvariant())")
    if ($Permission) { $staffArgs += "--zubekobo.provision.permission=$Permission" }
    java -jar $jar --spring.profiles.active=local,provision @staffArgs
    if ($LASTEXITCODE) { throw 'Provisioning failed. See the message above and guides/POSTGRES.md#customer-accounts.' }
} finally {
    Pop-Location
}
Write-Output 'Customer accounts are ready. Start the core with --zubekobo.customers.enabled=true'
if ($Staff -in 'Bootstrap', 'Reissue') {
    Write-Output 'Command owner link saved to infra/.secrets/command-enrollment.url. Open it yourself; do not share it.'
    Write-Output 'Start the core with --zubekobo.command.enabled=true as well before opening the link.'
}

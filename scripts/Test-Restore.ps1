# M6 restore drill: restores a backup into a THROWAWAY PostgreSQL container (127.0.0.1:15433) and checks it.
# Never touches the live database or its volume. Removes the throwaway container afterwards unless -Keep.
#   .\scripts\Test-Restore.ps1                                   # the newest backup in %USERPROFILE%\ZubeKobo-backups
#   .\scripts\Test-Restore.ps1 -Backup <file.dump> [-Roles <file.roles.sql>] [-Keep]
# A backup holds tables, not roles, so the role definitions (no passwords) are applied first: the
# file saved beside the backup, or the newest *roles.sql in the backup folder for older backups.
param([string]$Backup = '', [string]$Roles = '', [switch]$Keep)
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:USERPROFILE 'ZubeKobo-backups'
if (!$Backup) {
    $Backup = (Get-ChildItem -LiteralPath $folder -Filter 'zubekobo-*.dump' | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
}
if (!$Backup -or !(Test-Path -LiteralPath $Backup)) { throw 'No backup found. Give -Backup <file.dump>.' }
if (!$Roles) {
    $beside = [IO.Path]::ChangeExtension($Backup, '.roles.sql')
    $Roles = if (Test-Path -LiteralPath $beside) { $beside } else {
        (Get-ChildItem -LiteralPath (Split-Path -Parent $Backup) -Filter '*roles.sql' | Sort-Object LastWriteTime | Select-Object -Last 1).FullName }
}
if (!$Roles -or !(Test-Path -LiteralPath $Roles)) { throw 'No role definitions found. Give -Roles <file.roles.sql>.' }
if (Select-String -LiteralPath $Roles -Pattern "PASSWORD '|SCRAM-SHA-256\$" -Quiet) { throw 'The role file contains passwords; refusing to use it.' }

$name = 'zk-restore-check'
docker ps -aq --filter "name=^$name$" | ForEach-Object { docker rm -f $_ | Out-Null }
$admin = [guid]::NewGuid().ToString('N')
docker run -d --name $name -p 127.0.0.1:15433:5432 -e POSTGRES_DB=zubekobo -e "POSTGRES_PASSWORD=$admin" `
    postgres@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24 | Out-Null
if ($LASTEXITCODE) { throw 'Could not start the throwaway database.' }
try {
    for ($i = 0; $i -lt 60; $i++) { docker exec $name pg_isready -q -U postgres; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 1 }
    Start-Sleep 2
    docker cp $Roles "${name}:/tmp/roles.sql" | Out-Null
    # Merge each tool's error output inside the container: PowerShell would treat any stderr line as fatal.
    $roleErrors = docker exec $name sh -c 'psql -q -U postgres -d postgres -f /tmp/roles.sql 2>&1' | Where-Object { $_ -match 'ERROR' -and $_ -notmatch 'role "postgres" already exists' }
    if ($roleErrors) { throw "Role definitions failed: $roleErrors" }
    docker cp $Backup "${name}:/tmp/backup.dump" | Out-Null
    $started = Get-Date
    $restoreOutput = docker exec $name sh -c 'pg_restore -U postgres -d zubekobo --exit-on-error /tmp/backup.dump 2>&1'
    if ($LASTEXITCODE) { throw "pg_restore failed: the backup did not restore cleanly. $restoreOutput" }
    $seconds = [math]::Round(((Get-Date) - $started).TotalSeconds, 1)
    $checks = Join-Path ([IO.Path]::GetTempPath()) ("zk-restore-checks-{0}.sql" -f [guid]::NewGuid().ToString('N'))
    @"
SELECT 'customers', count(*)::text FROM identity.customer_profile
UNION ALL SELECT 'registered transfers', count(*)::text FROM payments.payment
UNION ALL SELECT 'ledger issues (must be 0)', count(*)::text FROM payments.ledger_issue
UNION ALL SELECT 'journal sum (must be 0)', coalesce(sum(delta_kobo), 0)::text FROM payments.entry
UNION ALL SELECT 'app functions owned by a superuser (must be 0)', count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND r.rolsuper;
"@ | Set-Content -Encoding ascii -LiteralPath $checks
    docker cp $checks "${name}:/tmp/checks.sql" | Out-Null
    Remove-Item -LiteralPath $checks
    $report = docker exec $name sh -c 'psql -v ON_ERROR_STOP=1 -At -U postgres -d zubekobo -f /tmp/checks.sql 2>&1'
    if ($LASTEXITCODE -or -not $report) { throw "The checks could not run on the restored copy: $report" }
    # Schema versions from whichever migration histories exist (older backups predate some schemas).
    $histories = docker exec $name psql -At -U postgres -d zubekobo -c "SELECT table_schema FROM information_schema.tables WHERE table_name = 'flyway_schema_history' AND table_schema <> 'public' ORDER BY 1"
    if ($LASTEXITCODE) { throw 'Could not list the migration histories.' }
    $versions = foreach ($h in $histories) {
        "$h V" + (docker exec $name psql -At -U postgres -d zubekobo -c "SELECT max(version) FROM $h.flyway_schema_history")
    }
    $report = @($report) + ('schema versions|' + ($versions -join ', '))
    Write-Output "Restored $(Split-Path -Leaf $Backup) with $(Split-Path -Leaf $Roles) in $seconds s:"
    $report | ForEach-Object { '  ' + ($_ -replace '\|', ': ') }
    $bad = $report | Where-Object { $_ -match '\(must be 0\)\|(?!0$)' }
    if ($bad) { throw 'The restored copy failed a check above.' }
    Write-Output 'Restore drill passed.'
    if ($Keep) { Write-Output "Kept on 127.0.0.1:15433 (container $name). Remove it with: docker rm -f $name" }
} finally {
    if (!$Keep) { docker ps -aq --filter "name=^$name$" | ForEach-Object { docker rm -f $_ | Out-Null } }
}

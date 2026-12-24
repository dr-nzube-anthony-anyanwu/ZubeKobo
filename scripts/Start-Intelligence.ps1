# M4: run the intelligence service (risk scores and checked AI explanations) on 127.0.0.1:8095.
# Leave it running in its own terminal; stop it with Ctrl+C. The Java core works without it: Shield then
# uses its rules alone and every explanation is a template.
# Live AI calls happen only when the root .env has AI_ENABLED=true and OPENROUTER_API_KEY. Spending is capped
# by the service's own ledger (services/intelligence/state, ignored by Git): $0.50 in total and $0.10 a day
# unless AI_TOTAL_BUDGET_USD / AI_DAILY_BUDGET_USD are set lower (never above $1.00 / $0.25).
param([switch]$Test)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$service = Join-Path $root 'services/intelligence'
$python = Join-Path $service '.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $python)) {
    throw 'Create the Python environment first: see guides/INSTALLATION.md, M4 intelligence service.'
}
Push-Location $service
try {
    if ($Test) {
        & $python -m pytest -q tests
        exit $LASTEXITCODE
    }
    if (!(Test-Path -LiteralPath (Join-Path $root 'infra/.secrets/core/zubekobo.intelligence.key'))) {
        throw 'Run scripts/New-IntelligenceKey.ps1 first.'
    }
    Write-Output 'Intelligence service on http://127.0.0.1:8095 (Ctrl+C to stop).'
    & $python -m uvicorn zk_intelligence.app:app --host 127.0.0.1 --port 8095 --no-access-log
} finally {
    Pop-Location
}

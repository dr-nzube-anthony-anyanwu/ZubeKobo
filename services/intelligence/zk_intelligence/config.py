"""Settings for the intelligence service. Secrets are read here and never logged or returned.

Sources, later ones winning: the repository's root .env (ignored by Git), then real environment variables.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]
OPENROUTER = "https://openrouter.ai/api/v1"  # the only place the key is ever sent

# Allowlisted models with their prices in US dollars per token, checked on OpenRouter's public model list
# on 24 December 2026. A model without a known price is refused: spend must be bounded before dispatch.
MODELS = {
    "google/gemini-2.5-flash-lite": {"input": 0.10e-6, "output": 0.40e-6},
}
TASK_MODEL = {
    "review_customer": "google/gemini-2.5-flash-lite",
    "insight": "google/gemini-2.5-flash-lite",
    "review_staff": "google/gemini-2.5-flash-lite",  # deepseek-v4-flash was tried and returned non-JSON
}
MAX_INPUT_TOKENS = 3000
MAX_OUTPUT_TOKENS = {"review_customer": 300, "insight": 400, "review_staff": 500}


def _dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
        if m and not line.lstrip().startswith("#"):
            values[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return values


@dataclass(frozen=True)
class Settings:
    service_key: bytes
    model_path: Path
    ledger_path: Path
    ai_enabled: bool
    api_key: str | None = None
    total_budget_usd: float = 0.50
    daily_budget_usd: float = 0.10
    per_subject_daily: int = 5

    def __repr__(self) -> str:  # never print the key or the service secret
        return f"Settings(ai_enabled={self.ai_enabled}, model={self.model_path.name})"


def load() -> Settings:
    env = {**_dotenv(REPO_ROOT / ".env"), **os.environ}
    key_file = Path(env.get("ZK_INTELLIGENCE_KEY_FILE",
                            REPO_ROOT / "infra" / ".secrets" / "core" / "zubekobo.intelligence.key"))
    raw = key_file.read_text(encoding="ascii").strip() if key_file.is_file() else ""
    if len(raw) < 32:
        raise RuntimeError("Missing service key: run scripts/New-IntelligenceKey.ps1")
    api_key = env.get("OPENROUTER_API_KEY") or None
    enabled = env.get("AI_ENABLED", "false").strip().lower() in ("1", "true", "yes", "on")
    base = env.get("AI_BASE_URL", OPENROUTER).rstrip("/")
    if base not in ("", OPENROUTER):
        enabled = False  # never send the key to a host other than OpenRouter
    return Settings(
        service_key=raw.encode("ascii"),
        model_path=Path(env.get("ZK_RISK_MODEL", SERVICE_ROOT / "model" / "risk-model.json")),
        ledger_path=Path(env.get("ZK_AI_LEDGER", SERVICE_ROOT / "state" / "usage.sqlite3")),
        ai_enabled=enabled and bool(api_key),
        api_key=api_key,
        total_budget_usd=min(float(env.get("AI_TOTAL_BUDGET_USD", "0.50")), 1.00),
        daily_budget_usd=min(float(env.get("AI_DAILY_BUDGET_USD", "0.10")), 0.25),
        per_subject_daily=int(env.get("AI_PER_SUBJECT_DAILY", "5")),
    )

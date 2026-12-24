"""ZubeKobo intelligence service: risk scores and checked explanations for the Java core.

Runs on 127.0.0.1 only. Every request except /health must be signed by Java with the shared service key:
  X-ZK-Timestamp: unix seconds        X-ZK-Signature: hex HMAC-SHA256(key, timestamp + "\n" + path + "\n" + body)
Requests older than 60 seconds or with a wrong signature are refused. The service has no database access
and cannot move money; Java decides everything and treats this service as advice it can do without.

  .venv\\Scripts\\python.exe -m uvicorn zk_intelligence.app:app --host 127.0.0.1 --port 8095
"""
from __future__ import annotations

import hashlib
import hmac
import time
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from . import config, features
from .budget import Caps, Ledger
from .explain import Explainer, Fact
from .model import RiskModel


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ScoreRequest(Strict):
    amountKobo: int = Field(ge=1, le=10**13)
    medianKobo: int = Field(ge=0, le=10**13)
    priorCount: int = Field(ge=0, le=100_000)
    newRecipient: bool
    newDevice: bool
    lagosHour: int = Field(ge=0, le=23)
    paymentsLastHour: int = Field(ge=0, le=100_000)
    recentFailures: bool
    recentRecovery: bool
    accountAgeDays: int = Field(ge=0, le=100_000)


class ScoreResponse(BaseModel):
    score: float
    threshold: float
    modelVersion: str
    reasons: list[str]


Id = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,31}$")]
Short = Annotated[str, StringConstraints(min_length=1, max_length=80)]


class FactIn(Strict):
    id: Id
    label: Short
    value: Short


class ExplainRequest(Strict):
    task: Literal["review_customer", "review_staff", "insight"]
    subject: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{16,64}$")]
    evidence: list[FactIn] = Field(min_length=1, max_length=16)


class ExplainResponse(BaseModel):
    source: Literal["model", "unavailable"]
    text: str | None = None
    evidenceIds: list[str] = []
    model: str | None = None
    reason: str | None = None


def create(settings: config.Settings | None = None, transport=None) -> FastAPI:
    settings = settings or config.load()
    risk = RiskModel.load(settings.model_path)
    ledger = Ledger(settings.ledger_path, Caps(settings.total_budget_usd, settings.daily_budget_usd,
                                               settings.per_subject_daily))
    explainer = Explainer(settings, ledger, transport)
    app = FastAPI(title="ZubeKobo intelligence", docs_url=None, redoc_url=None, openapi_url=None)

    async def signed(request: Request) -> None:
        ts = request.headers.get("x-zk-timestamp", "")
        sig = request.headers.get("x-zk-signature", "")
        body = await request.body()
        if not ts.isdigit() or abs(time.time() - int(ts)) > 60:
            raise HTTPException(401, "stale or missing timestamp")
        # Sign over the path the router used (scope["path"]), never request.url, which is rebuilt from the
        # Host header and could differ from the route (M6: Starlette advisories PYSEC-2026-161 and -248).
        path = request.scope.get("path", "")
        expected = hmac.new(settings.service_key, f"{ts}\n{path}\n".encode() + body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, sig):
            raise HTTPException(401, "bad signature")

    @app.get("/health")
    def health():
        return {"ready": True, "modelVersion": risk.version}

    @app.get("/v1/status", dependencies=[Depends(signed)])
    def status():
        return {"modelVersion": risk.version, "threshold": risk.threshold, "aiEnabled": settings.ai_enabled,
                "models": config.TASK_MODEL, "budget": ledger.spent()}

    @app.post("/v1/score", response_model=ScoreResponse, dependencies=[Depends(signed)])
    def score(req: ScoreRequest):
        s = risk.score(features.Facts(
            amount_kobo=req.amountKobo, median_kobo=req.medianKobo, prior_count=req.priorCount,
            new_recipient=req.newRecipient, new_device=req.newDevice, lagos_hour=req.lagosHour,
            payments_last_hour=req.paymentsLastHour, recent_failures=req.recentFailures,
            recent_recovery=req.recentRecovery, account_age_days=req.accountAgeDays))
        return ScoreResponse(score=round(s.score, 6), threshold=s.threshold, modelVersion=s.model_version,
                             reasons=s.top)

    @app.post("/v1/explain", response_model=ExplainResponse, dependencies=[Depends(signed)])
    def explain(req: ExplainRequest):
        r = explainer.explain(req.task, req.subject, [Fact(f.id, f.label, f.value) for f in req.evidence])
        if not r.ok:
            return ExplainResponse(source="unavailable", reason=r.reason)
        return ExplainResponse(source="model", text=r.text, evidenceIds=list(r.evidence_ids), model=r.model)

    return app


def __getattr__(name: str):
    # `uvicorn zk_intelligence.app:app` builds the app on first use, so importing this module in tests
    # never needs the real key file.
    if name == "app":
        globals()["app"] = create()
        return globals()["app"]
    raise AttributeError(name)

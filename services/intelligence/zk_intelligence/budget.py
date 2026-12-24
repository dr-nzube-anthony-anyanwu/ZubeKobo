"""A hard spending ledger for model calls, kept in a local SQLite file (state/usage.sqlite3, ignored by Git).

Before each call the worst-case cost is *reserved*; the call is refused if the reservation would cross the
total or daily cap, or if this subject (a customer, a case) already used its daily calls. After the call
the reservation is replaced by the real cost reported by OpenRouter (or by tokens times price). A call
that fails keeps its reservation, so retries can never sneak past the cap. Nothing personal is stored:
subjects are opaque hashes from Java.
"""
from __future__ import annotations

import sqlite3
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


@dataclass(frozen=True)
class Caps:
    total_usd: float
    daily_usd: float
    per_subject_daily: int


class BudgetExceeded(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


class Ledger:
    def __init__(self, path: Path, caps: Caps):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.caps = caps
        self._lock = threading.Lock()
        with self._db() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS call (
                id INTEGER PRIMARY KEY, at REAL NOT NULL, day TEXT NOT NULL, subject TEXT NOT NULL,
                task TEXT NOT NULL, model TEXT NOT NULL, reserved_usd REAL NOT NULL, actual_usd REAL,
                status TEXT NOT NULL CHECK (status IN ('RESERVED','DONE','FAILED')),
                input_tokens INTEGER, output_tokens INTEGER, latency_ms INTEGER, prompt_version TEXT,
                verdict TEXT)""")

    def _db(self):
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.execute("PRAGMA journal_mode=WAL")
        return db

    @staticmethod
    def _today() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def spent(self) -> dict:
        with self._db() as db:
            total, today = db.execute(
                "SELECT coalesce(sum(coalesce(actual_usd, reserved_usd)),0),"
                " coalesce(sum(CASE WHEN day=? THEN coalesce(actual_usd, reserved_usd) END),0) FROM call",
                (self._today(),)).fetchone()
            calls = db.execute("SELECT count(*) FROM call").fetchone()[0]
        return {"spentUsd": round(total, 6), "todayUsd": round(today, 6), "calls": calls,
                "totalCapUsd": self.caps.total_usd, "dailyCapUsd": self.caps.daily_usd}

    def reserve(self, subject: str, task: str, model: str, worst_usd: float, prompt_version: str) -> int:
        with self._lock, self._db() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                day = self._today()
                total, today = db.execute(
                    "SELECT coalesce(sum(coalesce(actual_usd, reserved_usd)),0),"
                    " coalesce(sum(CASE WHEN day=? THEN coalesce(actual_usd, reserved_usd) END),0) FROM call",
                    (day,)).fetchone()
                used = db.execute("SELECT count(*) FROM call WHERE day=? AND subject=?", (day, subject)).fetchone()[0]
                if total + worst_usd > self.caps.total_usd + 1e-12:
                    raise BudgetExceeded("TOTAL_CAP")
                if today + worst_usd > self.caps.daily_usd + 1e-12:
                    raise BudgetExceeded("DAILY_CAP")
                if used >= self.caps.per_subject_daily:
                    raise BudgetExceeded("SUBJECT_CAP")
                cur = db.execute(
                    "INSERT INTO call(at,day,subject,task,model,reserved_usd,status,prompt_version)"
                    " VALUES (?,?,?,?,?,?,'RESERVED',?)",
                    (time.time(), day, subject, task, model, worst_usd, prompt_version))
                db.execute("COMMIT")
                return cur.lastrowid
            except BaseException:
                db.execute("ROLLBACK")
                raise

    def settle(self, call_id: int, actual_usd: float | None, input_tokens: int | None,
               output_tokens: int | None, latency_ms: int, verdict: str) -> None:
        # A failed call keeps its reservation as its cost: unknown spend is assumed to be the worst case.
        with self._lock, self._db() as db:
            if actual_usd is None:
                db.execute("UPDATE call SET status='FAILED', latency_ms=?, verdict=? WHERE id=?",
                           (latency_ms, verdict, call_id))
            else:
                db.execute("UPDATE call SET status='DONE', actual_usd=?, input_tokens=?, output_tokens=?,"
                           " latency_ms=?, verdict=? WHERE id=?",
                           (actual_usd, input_tokens, output_tokens, latency_ms, verdict, call_id))

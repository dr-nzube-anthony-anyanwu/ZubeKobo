"""The risk features, defined once.

Java computes these facts in PostgreSQL from the customer's *earlier* activity only, at the moment a
transfer is confirmed, and sends them here. The synthetic experiment computes the same facts from its
generated history. No identifier, name, reference or label is ever a feature.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

# Order matters: models store one weight per name in this order.
NAMES = (
    "log_amount",       # ln(1 + amount in naira)
    "amount_ratio",     # amount / median of earlier outgoing payments (90 days), capped at 50; 0 without history
    "has_history",      # 1 when the customer has at least one earlier outgoing payment
    "prior_count",      # earlier outgoing payments in 90 days, capped at 50, scaled to 0..1
    "new_recipient",    # 1 when this customer never paid this recipient before
    "new_device",       # 1 when this sign-in's device label was never used before by this customer
    "night",            # 1 between 00:00 and 05:59 Lagos time
    "velocity_1h",      # earlier outgoing payments in the last hour, capped at 10, scaled to 0..1
    "recent_failures",  # 1 when a wrong PIN or passkey was entered in the last hour
    "recent_recovery",  # 1 when a PIN reset was approved in the last 24 hours
    "account_age",      # days since sign-up, capped at 365, scaled to 0..1
)


@dataclass(frozen=True)
class Facts:
    """Raw facts as Java sends them. Validated and bounded by the API layer."""

    amount_kobo: int
    median_kobo: int        # 0 when there is no history
    prior_count: int
    new_recipient: bool
    new_device: bool
    lagos_hour: int
    payments_last_hour: int
    recent_failures: bool
    recent_recovery: bool
    account_age_days: int


def vector(f: Facts) -> list[float]:
    naira = f.amount_kobo / 100.0
    ratio = min(f.amount_kobo / f.median_kobo, 50.0) if f.median_kobo > 0 else 0.0
    return [
        math.log1p(naira),
        ratio,
        1.0 if f.prior_count > 0 else 0.0,
        min(f.prior_count, 50) / 50.0,
        1.0 if f.new_recipient else 0.0,
        1.0 if f.new_device else 0.0,
        1.0 if 0 <= f.lagos_hour <= 5 else 0.0,
        min(f.payments_last_hour, 10) / 10.0,
        1.0 if f.recent_failures else 0.0,
        1.0 if f.recent_recovery else 0.0,
        min(f.account_age_days, 365) / 365.0,
    ]

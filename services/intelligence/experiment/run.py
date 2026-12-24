"""M4 risk experiment on synthetic data (docs/07-AI.md). Reproducible: one recorded seed.

  .venv\\Scripts\\python.exe -m experiment.run      (from services/intelligence)

1. Generate 500 fictional customers and 20,000 chronological transfers. Normal behaviour varies amount,
   time of day, recipients and devices, including legitimate large payments (rent, school fees). Unusual
   scenarios: account takeover (new device, new recipient, large amount), small fast bursts to new
   recipients, and social-engineering payments (known device, new recipient, large amount).
2. Compute features from each customer's *earlier* events only. Labels and scenario names stay outside
   the model inputs. Split by time 70/15/15, and hold back 50 customers as an unseen-customer challenge.
3. Compare an amount rule, logistic regression and a small tree. Freeze each threshold on validation
   (at most 50 false alerts per 1,000 normal payments, as much recall as possible), evaluate on test once.
4. Of the models that reach 80% recall within that alert budget, choose the one with the fewest false
   alerts (ties to the simpler); otherwise keep the rule.
Writes model/risk-model.json and reports/m4-experiment.md. All numbers are synthetic.
"""
from __future__ import annotations

import json
import math
import random
import statistics
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from zk_intelligence import features
from zk_intelligence.model import RiskModel

SEED = 20261224
GENERATOR = "zk-synthetic-1"
CUSTOMERS = 500
EVENTS = 20_000
DAYS = 120
CHALLENGE = 50
TARGET_RECALL = 0.80
MAX_FALSE_ALERTS = 50  # per 1,000 normal payments
ROOT = Path(__file__).resolve().parents[1]


@dataclass
class Customer:
    cid: int
    median: float          # naira
    hour: float            # preferred hour of day
    signup_day: float      # days before the start (negative)
    recipients: list[int]
    devices: set[int] = field(default_factory=set)
    paid: set[int] = field(default_factory=set)
    history: list[tuple[float, float]] = field(default_factory=list)  # (time in days, amount naira)
    failures: list[float] = field(default_factory=list)
    recoveries: list[float] = field(default_factory=list)


def generate(rng: random.Random):
    customers = []
    for cid in range(CUSTOMERS):
        median = min(max(math.exp(rng.gauss(math.log(8_000), 0.8)), 500), 80_000)
        pool = [rng.randrange(1, 10**9) for _ in range(rng.randint(3, 10))]
        c = Customer(cid, median, rng.gauss(13, 4) % 24, -rng.uniform(1, 200), pool)
        c.devices.add(rng.randrange(1, 10**9))
        customers.append(c)
    weights = [rng.expovariate(1.0) + 0.2 for _ in customers]

    # Plan events: (time, customer, kind). Bursts expand into several events close together.
    plan = []
    while len(plan) < EVENTS:
        c = rng.choices(customers, weights)[0]
        t = rng.uniform(0, DAYS)
        roll = rng.random()
        if roll < 0.011:
            plan.append((t, c, "takeover"))
        elif roll < 0.018:
            for k in range(rng.randint(4, 7)):
                plan.append((t + k * rng.uniform(2, 9) / 1440, c, "burst"))
        elif roll < 0.025:
            plan.append((t, c, "scam"))
        else:
            plan.append((t, c, "normal"))
    plan = sorted(plan[:EVENTS], key=lambda e: e[0])

    rows = []
    burst_device: dict[int, int] = {}
    for t, c, kind in plan:
        day = math.floor(t)
        hour = c.hour
        new_device_id = None
        if kind == "normal":
            amount = c.median * math.exp(rng.gauss(0, 0.5))
            if rng.random() < 0.03:
                amount *= rng.uniform(5, 15)  # rent, school fees: large but legitimate
            recipient = rng.randrange(1, 10**9) if rng.random() < 0.12 else rng.choice(c.recipients)
            if rng.random() < 0.02:
                new_device_id = rng.randrange(1, 10**9)  # a new phone
            hour = (c.hour + rng.gauss(0, 2.5)) % 24
            if rng.random() < 0.02:
                c.failures.append(t - rng.uniform(0, 0.02))  # a typo shortly before
            if rng.random() < 0.004:
                c.recoveries.append(t - rng.uniform(0, 0.8))
        elif kind == "takeover":
            amount = c.median * rng.uniform(8, 40)
            recipient = rng.randrange(1, 10**9)
            new_device_id = rng.randrange(1, 10**9)
            hour = rng.uniform(0, 6) if rng.random() < 0.5 else rng.uniform(6, 24)
            if rng.random() < 0.4:
                c.failures.append(t - rng.uniform(0, 0.03))
            if rng.random() < 0.25:
                c.recoveries.append(t - rng.uniform(0, 0.9))
        elif kind == "burst":
            amount = c.median * rng.uniform(0.5, 2)
            recipient = rng.randrange(1, 10**9)
            if c.cid not in burst_device or rng.random() < 0.1:
                burst_device[c.cid] = rng.randrange(1, 10**9) if rng.random() < 0.5 else next(iter(c.devices))
            new_device_id = burst_device[c.cid] if burst_device[c.cid] not in c.devices else None
            hour = (t - day) * 24  # keep the planned minutes: a burst is several payments close together
        else:  # scam: the customer is persuaded to pay a stranger from their own phone
            amount = c.median * rng.uniform(6, 20)
            recipient = rng.randrange(1, 10**9)
            hour = rng.uniform(8, 20)
        t_exact = day + hour / 24

        recent = [a for (s, a) in c.history if t_exact - 90 <= s < t_exact]
        facts = features.Facts(
            amount_kobo=int(round(amount * 100)),
            median_kobo=int(round(statistics.median(recent) * 100)) if recent else 0,
            prior_count=len(recent),
            new_recipient=recipient not in c.paid,
            new_device=new_device_id is not None and new_device_id not in c.devices,
            lagos_hour=int(hour) % 24,
            payments_last_hour=sum(1 for (s, _) in c.history if t_exact - 1 / 24 <= s < t_exact),
            recent_failures=any(t_exact - 1 / 24 <= f <= t_exact for f in c.failures),
            recent_recovery=any(t_exact - 1 <= r <= t_exact for r in c.recoveries),
            account_age_days=int(t_exact - c.signup_day),
        )
        rows.append({"t": t_exact, "customer": c.cid, "scenario": kind, "label": int(kind != "normal"),
                     "x": features.vector(facts), "facts": facts})
        c.history.append((t_exact, amount))
        c.paid.add(recipient)
        if new_device_id is not None:
            c.devices.add(new_device_id)
    return rows


def false_alerts_per_1000(y, alert):
    normal = sum(1 for a in y if a == 0)
    return 1000 * sum(1 for a, b in zip(y, alert) if a == 0 and b) / max(normal, 1)


def recall(y, alert):
    pos = sum(y)
    return sum(1 for a, b in zip(y, alert) if a == 1 and b) / max(pos, 1)


def precision(y, alert):
    flagged = sum(1 for b in alert if b)
    return sum(1 for a, b in zip(y, alert) if a == 1 and b) / max(flagged, 1)


def freeze_threshold(y, scores):
    """The lowest threshold whose false alerts stay within budget; that keeps as much recall as possible."""
    best = None
    for th in sorted(set(scores), reverse=True):
        alert = [s >= th for s in scores]
        if false_alerts_per_1000(y, alert) <= MAX_FALSE_ALERTS:
            best = th
        else:
            break
    return best if best is not None else max(scores) + 1e-9


def evaluate(name, y, scores, th):
    alert = [s >= th for s in scores]
    tp = sum(1 for a, b in zip(y, alert) if a and b)
    fp = sum(1 for a, b in zip(y, alert) if not a and b)
    fn = sum(1 for a, b in zip(y, alert) if a and not b)
    tn = len(y) - tp - fp - fn
    return {
        "model": name, "rows": len(y), "unusual": sum(y), "threshold": th,
        "precision": precision(y, alert), "recall": recall(y, alert),
        "average_precision": float(average_precision_score(y, scores)) if 0 < sum(y) < len(y) else float("nan"),
        "false_alerts_per_1000": false_alerts_per_1000(y, alert),
        "brier": float(brier_score_loss(y, [min(max(s, 0.0), 1.0) for s in scores])),
        "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn},
    }


def rule_scores(rows):
    # Amount rule from document 07: more than ten times the usual median to a new recipient,
    # or, with no history, a large first payment (over ₦50,000) to a new recipient.
    out = []
    for r in rows:
        f = r["facts"]
        hit = (f.median_kobo > 0 and f.amount_kobo > 10 * f.median_kobo and f.new_recipient) or \
              (f.median_kobo == 0 and f.amount_kobo > 5_000_000 and f.new_recipient)
        out.append(1.0 if hit else 0.0)
    return out


def tree_spec(tree: DecisionTreeClassifier):
    t = tree.tree_
    nodes = []
    for i in range(t.node_count):
        counts = t.value[i][0]
        p = float(counts[1] / counts.sum()) if counts.sum() > 0 else 0.0
        if t.children_left[i] == -1:
            nodes.append({"leaf": True, "p": p})
        else:
            nodes.append({"feature": int(t.feature[i]), "threshold": float(t.threshold[i]), "p": p,
                          "left": int(t.children_left[i]), "right": int(t.children_right[i])})
    return nodes


def main():
    rng = random.Random(SEED)
    np.random.seed(SEED)
    rows = generate(rng)
    challenge_ids = set(random.Random(SEED + 1).sample(range(CUSTOMERS), CHALLENGE))
    challenge = [r for r in rows if r["customer"] in challenge_ids]
    pool = [r for r in rows if r["customer"] not in challenge_ids]
    n = len(pool)
    train, val, test = pool[: int(n * 0.70)], pool[int(n * 0.70): int(n * 0.85)], pool[int(n * 0.85):]

    def xy(rs):
        return np.array([r["x"] for r in rs]), np.array([r["label"] for r in rs])

    xtr, ytr = xy(train)
    xva, yva = xy(val)
    xte, yte = xy(test)
    xch, ych = xy(challenge)

    scaler = StandardScaler().fit(xtr)  # fitted on training rows only
    logistic = LogisticRegression(max_iter=2000, class_weight="balanced").fit(scaler.transform(xtr), ytr)
    tree = DecisionTreeClassifier(max_depth=4, min_samples_leaf=40, class_weight="balanced",
                                  random_state=SEED).fit(xtr, ytr)

    candidates = {
        "amount rule": (lambda rs, X: rule_scores(rs)),
        "logistic regression": (lambda rs, X: list(logistic.predict_proba(scaler.transform(X))[:, 1])),
        "decision tree (depth 4)": (lambda rs, X: list(tree.predict_proba(X)[:, 1])),
    }
    results = {}
    for name, fn in candidates.items():
        th = freeze_threshold(list(yva), fn(val, xva))
        results[name] = {
            "validation": evaluate(name, list(yva), fn(val, xva), th),
            "test": evaluate(name, list(yte), fn(test, xte), th),
            "challenge": evaluate(name, list(ych), fn(challenge, xch), th),
        }

    # Among the models that meet the target on validation, take the one with the fewest false alerts
    # (a held payment costs a customer time and a reviewer's attention); ties go to the simpler one.
    # Recorded deviation from document 07, which says "the simplest model meeting the target": both
    # learned models are small, and holding one normal payment in twenty would swamp Command.
    meeting = [name for name in candidates
               if results[name]["validation"]["recall"] >= TARGET_RECALL
               and results[name]["validation"]["false_alerts_per_1000"] <= MAX_FALSE_ALERTS]
    chosen = min(meeting, key=lambda k: (results[k]["validation"]["false_alerts_per_1000"],
                                         list(candidates).index(k))) if meeting else None

    version = f"m4-{date.today().isoformat()}-seed{SEED}"
    model_dir, report_dir = ROOT / "model", ROOT / "reports"
    model_dir.mkdir(exist_ok=True)
    report_dir.mkdir(exist_ok=True)
    spec = None
    if chosen == "logistic regression":
        spec = {"kind": "logistic", "mean": list(scaler.mean_), "scale": list(scaler.scale_),
                "coef": list(logistic.coef_[0]), "intercept": float(logistic.intercept_[0])}
    elif chosen == "decision tree (depth 4)":
        spec = {"kind": "tree", "nodes": tree_spec(tree)}
    if spec is None:
        # Nothing beat the target, or the rule did: export the better learned model anyway, labelled,
        # and Java keeps applying the rule as its primary review trigger.
        better = max(("logistic regression", "decision tree (depth 4)"),
                     key=lambda k: results[k]["validation"]["recall"])
        spec = ({"kind": "logistic", "mean": list(scaler.mean_), "scale": list(scaler.scale_),
                 "coef": list(logistic.coef_[0]), "intercept": float(logistic.intercept_[0])}
                if better == "logistic regression" else {"kind": "tree", "nodes": tree_spec(tree)})
        spec_name = better
    else:
        spec_name = chosen
    spec.update({"version": version, "features": list(features.NAMES),
                 "threshold": results[spec_name]["validation"]["threshold"],
                 "generator": GENERATOR, "seed": SEED, "chosen": chosen or "amount rule (no model met the target)",
                 "synthetic": True})
    (model_dir / "risk-model.json").write_text(json.dumps(spec, indent=2), encoding="utf-8")

    # p95 scoring time of the exported model, as the service runs it (pure Python, one CPU core).
    runtime = RiskModel(spec)
    times = []
    for r in test[:2000]:
        start = time.perf_counter()
        runtime.score(r["facts"])
        times.append((time.perf_counter() - start) * 1000)
    p95 = sorted(times)[int(len(times) * 0.95)]
    sklearn_scores = candidates[spec_name](test, xte)
    drift = max(abs(runtime.score(r["facts"]).score - s) for r, s in zip(test[:500], sklearn_scores[:500]))

    def counts(rs):
        out = {}
        for r in rs:
            out[r["scenario"]] = out.get(r["scenario"], 0) + 1
        return out

    lines = [
        "# M4 risk experiment · synthetic data only",
        "",
        f"Generated by `experiment/run.py` · generator `{GENERATOR}` · seed {SEED} · model version `{version}`.",
        "**Every number here comes from fictional, generated data. It says nothing about real-world fraud.**",
        "",
        "## Data",
        "",
        f"{CUSTOMERS} customers, {len(rows)} transfers over {DAYS} days. Split by time: {len(train)} training, "
        f"{len(val)} validation, {len(test)} test; {len(challenge)} transfers from {CHALLENGE} customers never "
        "seen in training (challenge set). Features use earlier events only; labels and scenario names are "
        "not model inputs.",
        "",
        "| Set | Scenario counts |", "|---|---|",
        f"| Training | {counts(train)} |", f"| Validation | {counts(val)} |", f"| Test | {counts(test)} |",
        f"| Challenge | {counts(challenge)} |",
        "",
        f"Target: recall of at least {TARGET_RECALL:.0%} with at most {MAX_FALSE_ALERTS} false alerts per 1,000 "
        "normal payments, threshold frozen on validation, test evaluated once.",
        "",
        "## Results",
        "",
        "| Model | Set | Threshold | Precision | Recall | Avg precision | False alerts / 1,000 | Brier | TP / FP / FN / TN |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for name, sets in results.items():
        for set_name in ("validation", "test", "challenge"):
            m = sets[set_name]
            c = m["confusion"]
            lines.append(f"| {name} | {set_name} | {m['threshold']:.3f} | {m['precision']:.3f} | {m['recall']:.3f} | "
                         f"{m['average_precision']:.3f} | {m['false_alerts_per_1000']:.1f} | {m['brier']:.3f} | "
                         f"{c['tp']} / {c['fp']} / {c['fn']} / {c['tn']} |")
    lines += [
        "",
        "## Decision",
        "",
        f"Chosen: **{spec['chosen']}**. Exported to `model/risk-model.json`: {spec_name} ({spec['kind']}), "
        f"threshold {spec['threshold']:.3f}. Rule: of the models meeting the target on validation, the one "
        "with the fewest false alerts (a recorded deviation from document 07's \"simplest model\": both "
        "learned models are small, and false alerts hold real customers' payments).",
        f"Scoring time in the service (pure Python, p95 over 2,000 test rows): {p95:.3f} ms. "
        f"Largest difference between the exported model and scikit-learn on 500 test rows: {drift:.2e}.",
        "",
        "## Limitations",
        "",
        "- The scenarios are invented, so the model learns the generator's patterns. Real fraud differs and drifts.",
        "- Social-engineering payments from the customer's own phone look like legitimate large payments; they are "
        "the hardest scenario by design.",
        "- Probabilities are not calibrated to any real rate (class weights balance the classes). Treat the score "
        "as a ranking, never as \"the chance this is fraud\".",
        "- Java holds a transfer when the model score reaches the threshold **or** a documented rule fires, and a "
        "person decides. No model output can post, reverse or block money by itself.",
    ]
    (report_dir / "m4-experiment.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("chosen:", spec["chosen"], "| exported:", spec_name, "| threshold", round(spec["threshold"], 4))
    for name, sets in results.items():
        v, t = sets["validation"], sets["test"]
        print(f"{name}: val recall {v['recall']:.3f} fa/1000 {v['false_alerts_per_1000']:.1f} | "
              f"test recall {t['recall']:.3f} fa/1000 {t['false_alerts_per_1000']:.1f} | "
              f"challenge recall {sets['challenge']['recall']:.3f}")
    print(f"p95 {p95:.3f} ms, drift {drift:.2e}")


if __name__ == "__main__":
    main()

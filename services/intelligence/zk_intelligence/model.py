"""Scores a transfer with the frozen model exported by the experiment.

The model file is plain JSON (weights or tree nodes), so loading it never executes code. Two kinds are
supported because the experiment picks the simplest one that meets its target:
  * "logistic": standardised features, one weight each, and an intercept
  * "tree":     a small decision tree, every node holding the fraction of unusual training rows
Both return a score between 0 and 1 and the features that pushed it up the most.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

from . import features


@dataclass(frozen=True)
class Score:
    score: float
    threshold: float
    model_version: str
    top: list[str]  # feature names that raised the score, strongest first (at most three)


class RiskModel:
    def __init__(self, spec: dict):
        if spec.get("features") != list(features.NAMES):
            raise ValueError("model was trained on different features")
        self.kind = spec["kind"]
        self.version = spec["version"]
        self.threshold = float(spec["threshold"])
        if self.kind == "logistic":
            self.mean = [float(x) for x in spec["mean"]]
            self.scale = [float(x) if float(x) > 0 else 1.0 for x in spec["scale"]]
            self.coef = [float(x) for x in spec["coef"]]
            self.intercept = float(spec["intercept"])
        elif self.kind == "tree":
            self.nodes = spec["nodes"]
        else:
            raise ValueError("unknown model kind")

    @classmethod
    def load(cls, path: Path) -> "RiskModel":
        return cls(json.loads(path.read_text(encoding="utf-8")))

    def score(self, facts: features.Facts) -> Score:
        x = features.vector(facts)
        if self.kind == "logistic":
            z = [(v - m) / s for v, m, s in zip(x, self.mean, self.scale)]
            parts = [w * v for w, v in zip(self.coef, z)]
            logit = self.intercept + sum(parts)
            p = 1.0 / (1.0 + math.exp(-max(min(logit, 40.0), -40.0)))
            ranked = sorted(((c, n) for c, n in zip(parts, features.NAMES) if c > 0), reverse=True)
            top = [n for _, n in ranked[:3]]
        else:
            # Every node holds "p", the unusual rate of the training rows that reached it. A step counts
            # as a reason only when it raised that rate.
            i, raised = 0, []
            while True:
                node = self.nodes[i]
                if node.get("leaf"):
                    p = float(node["p"])
                    break
                f = node["feature"]
                nxt = node["right"] if x[f] > node["threshold"] else node["left"]
                gain = float(self.nodes[nxt]["p"]) - float(node["p"])
                if gain > 0:
                    raised.append((gain, features.NAMES[f]))
                i = nxt
            top = list(dict.fromkeys(n for _, n in sorted(raised, reverse=True)))[:3]
        return Score(score=p, threshold=self.threshold, model_version=self.version, top=top)

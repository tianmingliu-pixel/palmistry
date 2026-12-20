"""Recognition core for the desktop edition.

Mirrors web/js/core.js line for line, so gesture packs (gestures.json) move
freely between the browser and the desktop. Both are tested against the
same synthetic poses in tests/fixtures/poses.json.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from urllib.parse import urlparse

BUILTIN = ["open", "fist", "L", "O", "V", "up", "point", "rock", "shaka"]
TIPS, PIPS = [4, 8, 12, 16, 20], [2, 6, 10, 14, 18]


def _xyz(p):
    if isinstance(p, dict):
        return p["x"], p["y"], p.get("z", 0.0) or 0.0
    if hasattr(p, "x"):
        return p.x, p.y, getattr(p, "z", 0.0) or 0.0
    return p[0], p[1], (p[2] if len(p) > 2 else 0.0)


def _sub(a, b):
    ax, ay, az = _xyz(a)
    bx, by, bz = _xyz(b)
    return (ax - bx, ay - by, az - bz)


def _norm(v):
    return math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)


def _dist(a, b):
    return _norm(_sub(a, b))


def _sig(x):
    if x < -60:
        return 0.0
    return 1.0 / (1.0 + math.exp(-x))


def _between(u, v):
    d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((_norm(u) * _norm(v)) or 1.0)
    return math.degrees(math.acos(max(-1.0, min(1.0, d))))


def _angle(a, b, c):
    return _between(_sub(a, b), _sub(c, b))


def palm_size(lm) -> float:
    return _dist(lm[0], lm[9]) or 1e-6


def extension(lm) -> list[float]:
    """How extended each finger is, 0 (folded) .. 1 (straight), thumb first."""
    palm = palm_size(lm)
    tr = _dist(lm[0], lm[4]) / palm
    ts = (_angle(lm[1], lm[2], lm[3]) + _angle(lm[2], lm[3], lm[4])) / 2
    out = [_sig((tr - 1.05) * 12) * _sig((ts - 135) / 8)]
    for f in range(1, 5):
        r = _dist(lm[0], lm[TIPS[f]]) / (_dist(lm[0], lm[PIPS[f]]) or 1e-6)
        out.append(_sig((r - 1.1) * 14))
    return out


PATTERN = {
    "open": [1, 1, 1, 1, 1],
    "fist": [0, 0, 0, 0, 0],
    "L": [1, 1, 0, 0, 0],
    "V": [0, 1, 1, 0, 0],
    "up": [1, 0, 0, 0, 0],
    "point": [0, 1, 0, 0, 0],
    "rock": [None, 1, 0, 0, 1],
    "shaka": [1, 0, 0, 0, 1],
}


def _pattern_score(e, pat):
    logp, n = 0.0, 0
    for want, v in zip(pat, e):
        if want is None:
            continue
        p = v if want else 1 - v
        logp += math.log(max(p, 1e-4))
        n += 1
    return math.exp(logp / n)


def score_builtin(lm) -> dict[str, float]:
    e, palm = extension(lm), palm_size(lm)
    s = {k: _pattern_score(e, pat) for k, pat in PATTERN.items()}
    th = _between(_sub(lm[4], lm[2]), _sub(lm[8], lm[5]))
    s["L"] *= _sig((th - 45) / 6)
    touch = _dist(lm[4], lm[8]) / palm
    opened = _dist(lm[0], lm[8]) / palm
    curve = (_angle(lm[5], lm[6], lm[7]) + _angle(lm[6], lm[7], lm[8])) / 2
    s["O"] = _sig((0.45 - touch) * 14) * _sig((opened - 0.95) * 10) * _sig((165 - curve) / 8)
    s["fist"] *= 1 - s["O"]
    return s


def features(lm, handedness: str = "Right") -> list[float]:
    """Pose-normalised vector for custom gestures (68 numbers)."""
    ox, oy, oz = _xyz(lm[0])
    palm = palm_size(lm)
    mx_, my_, _ = _xyz(lm[9])
    t = math.atan2(mx_ - ox, -(my_ - oy))
    c, s = math.cos(-t), math.sin(-t)
    mirror = -1 if handedness == "Left" else 1
    v: list[float] = []
    for p in lm:
        px, py, pz = _xyz(p)
        x, y, z = (px - ox) / palm, (py - oy) / palm, (pz - oz) / palm
        v += [mirror * (x * c - y * s), x * s + y * c, z * 0.5]
    v += [e * 2 for e in extension(lm)]
    return v


def score_custom(feat, library, sigma: float = 0.55) -> dict[str, float]:
    out = {}
    for g in library:
        best = min(sum((a - b) ** 2 for a, b in zip(feat, smp)) for smp in g["samples"])
        out[g["name"]] = math.exp(-best / (len(feat) * sigma * sigma) * 8)
    return out


def classify(lm, handedness="Right", library=(), thr: float = 0.75):
    scores = score_builtin(lm)
    if library:
        scores.update(score_custom(features(lm, handedness), library))
    label, best = max(scores.items(), key=lambda kv: kv[1])
    return {"label": label if best >= thr else None, "score": best, "scores": scores}


def summarise(frames, keep: int = 12):
    if len(frames) <= keep:
        return list(frames)
    step = len(frames) / keep
    return [frames[int(i * step)] for i in range(keep)]


@dataclass
class Stabilizer:
    """A gesture counts after it is held; it fires once until released."""
    hold_ms: float = 200
    release_ms: float = 250
    cur: str | None = None
    since: float = 0
    fired: str | None = None
    lost_at: float = 0

    def reset(self):
        self.cur, self.since, self.fired, self.lost_at = None, 0, None, 0

    def update(self, label, t):
        if label != self.cur:
            if label is None and self.cur is not None and not self.lost_at:
                self.lost_at = t
            if label is None and self.lost_at and t - self.lost_at < self.release_ms:
                return {"label": self.cur, "progress": 1.0, "fire": None}
            self.cur, self.since, self.lost_at = label, t, 0
            if label != self.fired:
                self.fired = None
        else:
            self.lost_at = 0
        if label is None:
            self.fired = None
            return {"label": None, "progress": 0.0, "fire": None}
        progress = min(1.0, (t - self.since) / self.hold_ms)
        if progress >= 1 and self.fired != label:
            self.fired = label
            return {"label": label, "progress": progress, "fire": label}
        return {"label": label, "progress": progress, "fire": None}


@dataclass
class Sequencer:
    """Walks the combo tree in config.json, e.g. L → O → V."""
    cfg: dict
    path: list = field(default_factory=list)

    def __post_init__(self):
        self.reset()

    def reset(self):
        self.path, self.node, self.t = [], self.cfg["combo"], 0

    def feed(self, g, t):
        if self.path and t - self.t > self.cfg.get("comboTimeoutMs", 4000):
            self.reset()
        nxt = (self.node.get("next") or {}).get(g)
        if nxt:
            self.path.append(g)
            self.node, self.t = nxt, t
            done = not nxt.get("next")
            res = {"action": nxt["action"], "combo": True, "step": len(self.path), "done": done}
            if done:
                self.reset()
            return res
        if self.path and g in self.cfg["combo"].get("next", {}):
            self.reset()
            return self.feed(g, t)
        single = self.cfg.get("bindings", {}).get(g)
        if single:
            if self.path:
                self.reset()
            return {"action": single, "combo": False}
        return None

    def expected(self):
        return list((self.node.get("next") or {}).keys())


def safe_url(u) -> str | None:
    """Only web addresses may be opened; never file:, javascript:, data: …"""
    try:
        p = urlparse(str(u).strip())
    except ValueError:
        return None
    if p.scheme in ("http", "https") and p.netloc:
        return p.geturl()
    return None


class Kalman1D:
    def __init__(self, q=0.02, r=0.6):
        self.q, self.r, self.x, self.p = q, r, None, 1.0

    def update(self, z):
        if self.x is None:
            self.x = z
            return z
        self.p += self.q
        k = self.p / (self.p + self.r)
        self.x += k * (z - self.x)
        self.p *= 1 - k
        return self.x

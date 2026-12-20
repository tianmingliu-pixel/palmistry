import json
import math
from pathlib import Path

import pytest

from palmistry.core import (
    BUILTIN, Kalman1D, Sequencer, Stabilizer, classify, features, safe_url,
    score_builtin, score_custom, summarise,
)
from palmistry.config import DEFAULT_CONFIG

FIX = json.loads((Path(__file__).parent / "fixtures" / "poses.json").read_text())["cases"]


@pytest.mark.parametrize("case", FIX, ids=lambda c: f"{c['name']}-{c['variant']}")
def test_builtin_recognition(case):
    res = classify(case["landmarks"], case["handedness"])
    expected = None if case["name"] == "rest" else case["name"]
    assert res["label"] == expected


@pytest.mark.parametrize("case", FIX, ids=lambda c: f"{c['name']}-{c['variant']}")
def test_python_matches_browser(case):
    """Desktop and web must compute the same numbers, or gesture packs break."""
    py = score_builtin(case["landmarks"])
    for k, v in case["scores"].items():
        assert py[k] == pytest.approx(v, abs=1e-6)
    f = features(case["landmarks"], case["handedness"])
    assert len(f) == 68
    assert f == pytest.approx(case["features"], abs=1e-6)


def test_custom_gesture_is_learned_and_does_not_steal_builtins():
    open_ = next(c for c in FIX if c["name"] == "open" and c["variant"] == 0)
    # "three fingers": the open hand with thumb and pinky folded onto the palm.
    lm = [list(p) for p in open_["landmarks"]]
    for i, src in ((4, 1), (3, 1), (20, 17), (19, 17)):
        lm[i] = [lm[src][0] + 0.004, lm[src][1] + 0.004, lm[src][2]]
    lib = [{"name": "three", "samples": [features(lm)]}]
    assert classify(lm, "Right", lib)["label"] == "three"
    for c in FIX:
        if c["name"] in BUILTIN:
            assert classify(c["landmarks"], c["handedness"], lib)["label"] == c["name"]


def test_score_custom_is_one_for_identical_sample():
    f = FIX[0]["features"]
    assert score_custom(f, [{"name": "x", "samples": [f]}])["x"] == pytest.approx(1.0)


def test_stabilizer_needs_hold_and_fires_once():
    s = Stabilizer(hold_ms=200, release_ms=250)
    assert s.update("L", 0)["fire"] is None
    assert s.update("L", 150)["fire"] is None
    assert s.update("L", 210)["fire"] == "L"
    assert s.update("L", 400)["fire"] is None          # still held: no repeat
    assert s.update(None, 420)["label"] == "L"          # brief dropout is bridged
    assert s.update(None, 800)["label"] is None         # released
    s.update("L", 900)
    assert s.update("L", 1110)["fire"] == "L"           # can fire again


def test_stabilizer_ignores_flicker():
    s = Stabilizer(hold_ms=200)
    fired = [s.update(g, t)["fire"] for t, g in enumerate(["L", "V"] * 50)]
    assert not any(fired)


def test_combo_walks_l_o_v_then_resets():
    q = Sequencer(DEFAULT_CONFIG)
    a = q.feed("L", 0)
    assert a["combo"] and a["step"] == 1
    assert q.expected() == ["O"]
    assert q.feed("O", 1000)["step"] == 2
    last = q.feed("V", 2000)
    assert last["done"] and last["action"] == "combo_playlist"
    assert q.path == []


def test_combo_times_out():
    q = Sequencer(DEFAULT_CONFIG)
    q.feed("L", 0)
    assert q.feed("O", 10_000) is None        # too late: O alone has no binding
    assert q.path == []


def test_single_binding_and_unbound_gesture():
    q = Sequencer(DEFAULT_CONFIG)
    assert q.feed("open", 0)["action"] == DEFAULT_CONFIG["bindings"]["open"]
    assert q.feed("V", 10) is None            # V only means something inside the combo


@pytest.mark.parametrize("u,ok", [
    ("https://youtube.com", True), ("http://a.b/c?d=1", True),
    ("javascript:alert(1)", False), ("file:///C:/Windows/system32/calc.exe", False),
    ("data:text/html,hi", False), ("ftp://x.y", False), ("", False), ("https://", False),
])
def test_safe_url(u, ok):
    assert (safe_url(u) is not None) == ok


def test_kalman_smooths_noise():
    k = Kalman1D()
    xs = [10 + (3 if i % 2 else -3) for i in range(60)]
    ys = [k.update(x) for x in xs]
    assert max(ys[-10:]) - min(ys[-10:]) < 2.5


def test_summarise_keeps_order_and_size():
    frames = list(range(60))
    out = summarise(frames, 12)
    assert len(out) == 12 and out == sorted(out)

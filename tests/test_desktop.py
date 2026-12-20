import json
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np
import pytest

from palmistry import actions as actions_mod
from palmistry.actions import ActionRunner, Context
from palmistry.app import App
from palmistry.config import DEFAULT_CONFIG, load_library, save_library
from palmistry.plugins import load_plugins
from palmistry.vision import FaceTracker

FIX = json.loads((Path(__file__).parent / "fixtures" / "poses.json").read_text())["cases"]
ROOT = Path(__file__).resolve().parent.parent


def pts(name):
    c = next(c for c in FIX if c["name"] == name and c["variant"] == 0)
    return [SimpleNamespace(x=p[0], y=p[1], z=p[2]) for p in c["landmarks"]]


@pytest.fixture
def opened(monkeypatch):
    seen = []
    monkeypatch.setattr(actions_mod.webbrowser, "open", lambda u, new=0: seen.append(u))
    monkeypatch.setattr(actions_mod, "pyautogui", None)
    return seen


def make_app(tmp_path, monkeypatch):
    monkeypatch.setattr("palmistry.app.load_library", lambda: [])
    app = App(SimpleNamespace(camera=None))
    app.events = tmp_path / "events.jsonl"
    return app


def hold(app, name, t0):
    for dt in range(0, 330, 33):
        app.on_hand(pts(name), "Right", 1.0, t0 + dt)
    for dt in range(330, 700, 33):
        app.on_hand(None, None, 1.0, t0 + dt)


def test_combo_opens_browser_youtube_playlist(tmp_path, monkeypatch, opened):
    app = make_app(tmp_path, monkeypatch)
    hold(app, "L", 0); hold(app, "O", 1000); hold(app, "V", 2000)
    assert opened == [DEFAULT_CONFIG["browser"]["home"], DEFAULT_CONFIG["urls"]["youtube"], DEFAULT_CONFIG["urls"]["playlist"]]
    log = [json.loads(l) for l in app.events.read_text().splitlines()]
    assert [e["gesture"] for e in log] == ["L", "O", "V"]
    assert all(set(e) == {"t", "gesture", "action"} for e in log)   # no images, nothing else


def test_single_gestures(tmp_path, monkeypatch, opened):
    app = make_app(tmp_path, monkeypatch)
    hold(app, "up", 0); hold(app, "rock", 1000)
    assert app.runner.state["likes"] == 1 and app.runner.state["theme"] == "light"


def test_blocked_urls_and_unlisted_apps(opened):
    msgs = []
    r = ActionRunner(DEFAULT_CONFIG, notify=msgs.append)
    r.run({"type": "url", "param": "file:///C:/Windows/System32/cmd.exe"}, Context("x"))
    r.run({"type": "app", "param": "calc"}, Context("x"))
    assert opened == []
    assert any("blocked" in m for m in msgs) and any("not listed" in m for m in msgs)


def test_plugins_load_and_run(tmp_path):
    msgs = []
    r = ActionRunner(DEFAULT_CONFIG, notify=msgs.append)
    r.notify = msgs.append
    (tmp_path / "broken.py").write_text("raise RuntimeError('boom')")
    (tmp_path / "_skip.py").write_text("def register(api): raise SystemExit")
    (tmp_path / "ok.py").write_text((ROOT / "plugins" / "hello.py").read_text())
    loaded = load_plugins(r, tmp_path, notify=msgs.append)
    assert loaded == ["ok"]
    r.run("say_hello", Context("rock"))
    assert any("Hello from the 'rock'" in m for m in msgs)
    assert any("broken.py" in m for m in msgs)


def test_gesture_pack_roundtrip(tmp_path):
    f = tmp_path / "gestures.json"
    lib = [{"name": "three", "action": {"type": "text", "param": "hi"}, "samples": [FIX[0]["features"]], "preview": [[0, 0]] * 21}]
    save_library(lib, f)
    assert load_library(f) == lib
    f.write_text(json.dumps({"gestures": [{"name": "bad", "samples": [[1, 2, 3]]}]}))
    assert load_library(f) == []


def test_klt_follows_moving_face_points():
    rng = np.random.default_rng(0)
    base = (rng.random((240, 320)) * 255).astype(np.uint8)
    base = cv2.GaussianBlur(base, (5, 5), 0)
    a = cv2.cvtColor(base, cv2.COLOR_GRAY2BGR)
    b = cv2.cvtColor(np.roll(base, 6, axis=1), cv2.COLOR_GRAY2BGR)
    ft = FaceTracker()
    face = [SimpleNamespace(x=0.3 + 0.002 * i, y=0.4 + 0.001 * (i % 50)) for i in range(478)]
    ft.update(a, face)
    before = ft.pts.copy()
    ft.update(b, None)                       # detector missed this frame
    shift = float(np.median(ft.pts[:, 0, 0] - before[:, 0, 0]))
    assert abs(shift - 6) < 1.0
    assert ft.pose is not None

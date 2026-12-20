"""Loads config.json (gesture tree + bindings) and gestures.json (your gestures)."""
from __future__ import annotations

import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

DEFAULT_CONFIG = {
    "comboTimeoutMs": 4000,
    "combo": {"next": {"L": {"action": "combo_browser", "next": {
        "O": {"action": "combo_youtube", "next": {
            "V": {"action": "combo_playlist"}}}}}}},
    "bindings": {"open": "play_pause", "fist": "confirm", "up": "like",
                 "point": "pointer", "rock": "theme", "shaka": "mute"},
    "browser": {"path": "", "home": "https://www.google.com/"},
    "urls": {"youtube": "https://www.youtube.com/",
             "playlist": "https://www.youtube.com/feed/playlists"},
    "pointer": {"control_mouse": False, "dwell_ms": 1000},
    "camera": {"index": 0, "width": 1280, "height": 720},
    "hold_ms": 200,
}


def _merge(base, extra):
    out = copy.deepcopy(base)
    for k, v in (extra or {}).items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def load_config(path: Path | None = None) -> dict:
    path = path or ROOT / "config.json"
    if path.exists():
        return _merge(DEFAULT_CONFIG, json.loads(path.read_text(encoding="utf-8")))
    return copy.deepcopy(DEFAULT_CONFIG)


def load_library(path: Path | None = None) -> list[dict]:
    path = path or ROOT / "gestures.json"
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    good = []
    for g in data.get("gestures", []):
        if (isinstance(g.get("name"), str) and g.get("samples")
                and all(len(s) == 68 for s in g["samples"])):
            good.append(g)
    return good


def save_library(lib: list[dict], path: Path | None = None) -> None:
    path = path or ROOT / "gestures.json"
    path.write_text(json.dumps({"format": "palmistry-gestures", "version": 1, "gestures": lib},
                               ensure_ascii=False, indent=1), encoding="utf-8")

"""What gestures do on the desktop. Add your own in plugins/ (see plugins/hello.py)."""
from __future__ import annotations

import shutil
import subprocess
import webbrowser
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from .core import safe_url

try:  # optional: media keys and mouse control
    import pyautogui
    pyautogui.FAILSAFE = True
except Exception:  # pragma: no cover - not installed or no display
    pyautogui = None


@dataclass
class Context:
    gesture: str
    app: object = None


@dataclass
class ActionRunner:
    cfg: dict
    notify: Callable[[str], None] = print
    registry: dict = field(default_factory=dict)
    state: dict = field(default_factory=lambda: {"theme": "dark", "likes": 0})

    def __post_init__(self):
        r = self.registry
        r.setdefault("combo_browser", lambda c: self._browse(self.cfg["browser"]["home"], "① browser"))
        r.setdefault("combo_youtube", lambda c: self._browse(self.cfg["urls"]["youtube"], "② YouTube"))
        r.setdefault("combo_playlist", lambda c: self._browse(self.cfg["urls"]["playlist"], "③ playlist"))
        r.setdefault("play_pause", lambda c: self._key("playpause", "⏯ play / pause"))
        r.setdefault("mute", lambda c: self._key("volumemute", "🔇 mute"))
        r.setdefault("like", self._like)
        r.setdefault("confirm", self._confirm)
        r.setdefault("theme", self._theme)
        r.setdefault("pointer", lambda c: self.notify("☝ pointer"))

    def action(self, name: str):
        """Decorator used by plugins: @api.action("my_action")."""
        def deco(fn):
            self.registry[name] = fn
            return fn
        return deco

    def run(self, spec, ctx: Context):
        """spec is an action id ("mute") or a custom action {"type": "url", "param": …}."""
        if isinstance(spec, dict):
            t, p = spec.get("type"), spec.get("param", "")
            if t == "url":
                return self._browse(p, f"↗ {p}")
            if t == "text":
                return self.notify(str(p))
            if t == "app":
                return self._launch(p)
            if t == "hotkey":
                return self._hotkey(p)
            spec = t
        fn = self.registry.get(spec)
        if fn is None:
            return self.notify(f"? unknown action {spec}")
        return fn(ctx)

    # --- built-ins -------------------------------------------------------
    def _browse(self, url, label):
        u = safe_url(url)
        if not u:
            return self.notify(f"✕ blocked address: {url}")
        exe = (self.cfg.get("browser") or {}).get("path") or ""
        if exe and Path(exe).exists():
            subprocess.Popen([exe, u])          # e.g. the ZERO browser, set in config.json
        else:
            webbrowser.open(u, new=2)
        self.notify(label)

    def _launch(self, key):
        # Only programs listed in config.json "apps" can be launched by name.
        exe = (self.cfg.get("apps") or {}).get(key)
        if not exe or not (Path(exe).exists() or shutil.which(exe)):
            return self.notify(f"✕ app '{key}' is not listed in config.json")
        subprocess.Popen([exe])
        self.notify(f"▶ {key}")

    def _key(self, key, label):
        if pyautogui:
            pyautogui.press(key)
        self.notify(label)

    def _hotkey(self, combo):
        keys = [k.strip().lower() for k in str(combo).split("+") if k.strip()]
        if pyautogui and keys:
            pyautogui.hotkey(*keys)
        self.notify("⌨ " + "+".join(keys))

    def _like(self, ctx):
        self.state["likes"] += 1
        self.notify(f"♥ {self.state['likes']}")

    def _confirm(self, ctx):
        if pyautogui and self.cfg["pointer"]["control_mouse"]:
            pyautogui.click()
        self.notify("✓ confirm")

    def _theme(self, ctx):
        self.state["theme"] = "light" if self.state["theme"] == "dark" else "dark"
        self.notify("◐ " + self.state["theme"])

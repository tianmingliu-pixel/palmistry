"""Loads every plugins/*.py that defines register(api). Files starting with "_" are skipped."""
from __future__ import annotations

import importlib.util
from pathlib import Path

from .config import ROOT


def load_plugins(api, folder: Path | None = None, notify=print) -> list[str]:
    folder = folder or ROOT / "plugins"
    loaded = []
    for f in sorted(folder.glob("*.py")) if folder.exists() else []:
        if f.name.startswith("_"):
            continue
        try:
            spec = importlib.util.spec_from_file_location(f"palmistry_plugin_{f.stem}", f)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            if hasattr(mod, "register"):
                mod.register(api)
                loaded.append(f.stem)
        except Exception as e:  # a broken plugin must not stop the app
            notify(f"✕ plugin {f.name}: {e}")
    return loaded

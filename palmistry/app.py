"""Palmistry desktop app.

Window layout: face tracking on the left, gesture capture and triggered
functions on the right.

Keys:  q / Esc quit · v record a new gesture · 1–7 lab modes · r reload config
"""
from __future__ import annotations

import argparse
import json
import time
from collections import deque
from pathlib import Path

import cv2
import numpy as np

from .actions import ActionRunner, Context
from .config import ROOT, load_config, load_library, save_library
from .core import Sequencer, Stabilizer, classify, extension, features, safe_url, summarise
from .plugins import load_plugins

NAMES = {"open": "Open palm", "fist": "Fist", "L": "L", "O": "O", "V": "V", "up": "Thumbs up",
         "point": "Index finger", "rock": "Rock on", "shaka": "Shaka"}
LAB = {1: "normal", 2: "landmarks", 3: "finger extension", 4: "stabilizer + combo",
       5: "head pose axes", 6: "optical flow", 7: "event log"}
BONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11),
         (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
GOLD, TEAL, WHITE, MUTED = (106, 180, 216), (165, 202, 93), (240, 240, 240), (150, 150, 160)


def text(img, s, org, scale=0.6, color=WHITE, thick=1):
    cv2.putText(img, s, org, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), thick + 3, cv2.LINE_AA)
    cv2.putText(img, s, org, cv2.FONT_HERSHEY_SIMPLEX, scale, color, thick, cv2.LINE_AA)


class App:
    def __init__(self, args):
        self.cfg = load_config()
        self.lib = load_library()
        self.stab = Stabilizer(self.cfg["hold_ms"])
        self.seq = Sequencer(self.cfg)
        self.msgs: deque = deque(maxlen=8)
        self.events = ROOT / "events.jsonl"
        self.runner = ActionRunner(self.cfg, notify=self.say)
        self.plugins = load_plugins(self.runner, notify=self.say)
        self.lab = 1
        self.rec = None
        self.args = args

    def say(self, s):
        print("[palmistry]", s)
        self.msgs.appendleft((time.time(), s))

    def log_event(self, gesture, action):
        # Only the gesture name, action and time are stored: never images.
        with self.events.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"t": round(time.time(), 3), "gesture": gesture, "action": str(action)}) + "\n")

    # ------------------------------------------------------------------
    def run(self):
        from .vision import FaceTracker, Landmarkers
        cam = self.cfg["camera"]
        cap = cv2.VideoCapture(self.args.camera if self.args.camera is not None else cam["index"])
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, cam["width"])
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, cam["height"])
        if not cap.isOpened():
            raise SystemExit("Camera not available. Try: python -m palmistry --camera 1")
        lm_det, face = Landmarkers(), FaceTracker()
        self.say("plugins: " + (", ".join(self.plugins) or "none"))
        t0, n = time.time(), 0
        cv2.namedWindow("Palmistry", cv2.WINDOW_NORMAL)
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            frame = cv2.flip(frame, 1)   # mirror, like a looking-glass
            h, w = frame.shape[:2]
            now_ms = int((time.time() - t0) * 1000)
            hand, handed, face_lm = lm_det.detect(frame, now_ms, want_face=(n % 2 == 0))
            pose = face.update(frame, face_lm)
            res, st = self.on_hand(hand, handed, w / h, now_ms)
            view = self.draw(frame, hand, res, st, face, pose)
            cv2.imshow("Palmistry", view)
            n += 1
            k = cv2.waitKey(1) & 0xFF
            if k in (27, ord("q")):
                break
            if k == ord("v"):
                self.rec = {"start": time.time() + 3, "frames": [], "previews": []}
            if k == ord("r"):
                self.cfg, self.lib = load_config(), load_library()
                self.seq, self.runner.cfg = Sequencer(self.cfg), self.cfg
                self.say("config reloaded")
            if ord("1") <= k <= ord("7"):
                self.lab = k - ord("0")
        cap.release()
        cv2.destroyAllWindows()

    def on_hand(self, hand, handed, aspect, now_ms):
        if hand is None:
            self.stab.update(None, now_ms)
            return None, None
        lm = [{"x": p.x * aspect, "y": p.y, "z": p.z * aspect} for p in hand]
        res = classify(lm, handed, self.lib)
        st = self.stab.update(res["label"], now_ms)
        self._record(lm, handed)
        if st["fire"] and not self.rec:
            g = st["fire"]
            custom = next((x for x in self.lib if x["name"] == g), None)
            if custom:
                self.seq.reset()
                self.runner.run(custom["action"], Context(g, self))
                self.log_event(g, custom["action"])
            else:
                r = self.seq.feed(g, now_ms)
                if r:
                    self.runner.run(r["action"], Context(g, self))
                    self.log_event(g, r["action"])
        res["lm"] = lm
        return res, st

    # --- recording a new gesture --------------------------------------
    def _record(self, lm, handed):
        if not self.rec or time.time() < self.rec["start"]:
            return
        if time.time() < self.rec["start"] + 2:
            f = features(lm, handed)
            self.rec["frames"].append(f)
            self.rec["previews"].append([[f[i * 3], f[i * 3 + 1]] for i in range(21)])
            return
        frames, previews = self.rec["frames"], self.rec["previews"]
        self.rec = None
        if len(frames) < 15:
            return self.say("recording too short: keep your hand in view")
        print("\n=== New gesture recorded ===")
        name = input("Name: ").strip()[:24]
        if not name or name in NAMES or any(g["name"] == name for g in self.lib):
            return self.say("cancelled: empty or duplicate name")
        print("Action types: url, text, app, hotkey, play_pause, mute, like, theme, confirm, or a plugin action")
        kind = input("Action: ").strip() or "text"
        param = ""
        if kind in ("url", "text", "app", "hotkey"):
            param = input("Value (address / text / app name from config.json / e.g. ctrl+shift+s): ").strip()
            if kind == "url" and not safe_url(param):
                return self.say("cancelled: only http:// or https:// addresses")
        action = {"type": kind, "param": param} if param or kind in ("url", "text", "app", "hotkey") else kind
        self.lib.append({"name": name, "action": action if isinstance(action, dict) else {"type": action, "param": ""},
                         "samples": summarise(frames, 16), "preview": previews[len(previews) // 2]})
        save_library(self.lib)
        self.say(f"saved gesture '{name}'")

    # --- drawing --------------------------------------------------------
    def draw(self, frame, hand, res, st, face, pose):
        h, w = frame.shape[:2]
        left, right = frame.copy(), frame.copy()
        if face.pts is not None:
            for i, p in enumerate(face.pts.reshape(-1, 2)[::2]):
                cv2.circle(left, (int(p[0]), int(p[1])), 1, TEAL, -1, cv2.LINE_AA)
        if self.lab == 6 and face.flow is not None:
            for a, b in zip(*[x.reshape(-1, 2) for x in face.flow]):
                cv2.arrowedLine(left, tuple(map(int, a)), tuple(map(int, b)), GOLD, 1, tipLength=0.4)
        if pose:
            text(left, f"pitch {pose['pitch']:+.0f}  yaw {pose['yaw']:+.0f}  roll {pose['roll']:+.0f}", (14, h - 18))
            if self.lab == 5:
                axes = np.float32([[60, 0, 0], [0, 60, 0], [0, 0, 60], [0, 0, 0]])
                pts, _ = cv2.projectPoints(axes, pose["rvec"], pose["tvec"], pose["cam"], np.zeros(4))
                o = tuple(map(int, pts[3].ravel()))
                for p, c in zip(pts[:3], [(80, 80, 255), (80, 255, 80), (255, 140, 80)]):
                    cv2.line(left, o, tuple(map(int, p.ravel())), c, 3, cv2.LINE_AA)
        text(left, "FACE TRACKING", (14, 30), 0.7, GOLD, 2)

        if hand is not None:
            P = [(int(p.x * w), int(p.y * h)) for p in hand]
            for a, b in BONES:
                cv2.line(right, P[a], P[b], GOLD, 3, cv2.LINE_AA)
            for i, p in enumerate(P):
                cv2.circle(right, p, 6 if i in (4, 8, 12, 16, 20) else 4, TEAL, -1, cv2.LINE_AA)
                if self.lab == 2:
                    text(right, str(i), (p[0] + 6, p[1] - 6), 0.4)
        text(right, "GESTURE CAPTURE", (14, 30), 0.7, GOLD, 2)
        y = 62
        if res:
            lab = st["label"]
            text(right, f"{NAMES.get(lab, lab) if lab else '-'}   {res['score']:.2f}", (14, y), 0.8, WHITE, 2)
            if lab:
                cv2.ellipse(right, (w - 40, 50), (18, 18), -90, 0, 360 * st["progress"], TEAL, 3, cv2.LINE_AA)
            if self.lab == 3:
                for i, (nm, e) in enumerate(zip(["thumb", "index", "middle", "ring", "pinky"], extension(res["lm"]))):
                    yy = y + 30 + i * 24
                    text(right, nm, (14, yy), 0.5)
                    cv2.rectangle(right, (90, yy - 12), (90 + int(160 * e), yy - 2), TEAL, -1)
            if self.lab == 4:
                top = sorted(res["scores"].items(), key=lambda kv: -kv[1])[:5]
                for i, (k, v) in enumerate(top):
                    yy = y + 30 + i * 24
                    text(right, f"{NAMES.get(k, k):<12} {v:.2f}", (14, yy), 0.5)
        steps = ["L", "O", "V"]
        done = len(self.seq.path)
        x = 14
        for i, s in enumerate(steps):
            col = TEAL if i < done else (GOLD if i == done else MUTED)
            text(right, s + (" ok" if i < done else ""), (x, h - 20), 0.7, col, 2)
            x += 70
        if self.rec:
            left_s = self.rec["start"] - time.time()
            msg = f"get ready... {left_s:.0f}" if left_s > 0 else "HOLD THE GESTURE"
            text(right, msg, (w // 2 - 150, h // 2), 1.0, GOLD, 2)
        recent = [m for ts, m in self.msgs if self.lab == 7 or time.time() - ts < 6]
        for i, m in enumerate(recent[:8 if self.lab == 7 else 4]):
            text(right, m, (w - 360, 90 + i * 24), 0.55, WHITE)
        bar = np.full((36, w * 2, 3), 22, np.uint8)
        text(bar, f"Palmistry  |  lab mode {self.lab}: {LAB[self.lab]}  |  q quit  v record  1-7 lab  r reload",
             (12, 24), 0.55, MUTED)
        return np.vstack([np.hstack([left, right]), bar])


def main():
    ap = argparse.ArgumentParser(prog="palmistry", description="Conduct your computer with your hands.")
    ap.add_argument("--camera", type=int, default=None, help="camera index (default from config.json)")
    App(ap.parse_args()).run()


if __name__ == "__main__":
    main()

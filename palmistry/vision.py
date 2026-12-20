"""Camera-side vision: MediaPipe hand + face landmarks, solvePnP head pose,
KLT optical flow to carry face points between detections, Kalman smoothing."""
from __future__ import annotations

import math
import urllib.request
from pathlib import Path

import cv2
import numpy as np

from .core import Kalman1D

MODEL_DIR = Path.home() / ".palmistry" / "models"
MODELS = {
    "hand": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    "face": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
}


def model_path(kind: str) -> str:
    """Download a MediaPipe model once and reuse it."""
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    p = MODEL_DIR / f"{kind}_landmarker.task"
    if not p.exists():
        print(f"[palmistry] downloading {kind} model …")
        urllib.request.urlretrieve(MODELS[kind], p)
    return str(p)


class Landmarkers:
    def __init__(self):
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
        self._mp = mp
        video = vision.RunningMode.VIDEO
        self.hands = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=model_path("hand")), running_mode=video, num_hands=1))
        self.faces = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=model_path("face")), running_mode=video, num_faces=1))

    def detect(self, frame_bgr, ts_ms: int, want_face: bool):
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        img = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        hr = self.hands.detect_for_video(img, ts_ms)
        hand = handed = None
        if hr.hand_landmarks:
            hand = hr.hand_landmarks[0]
            handed = hr.handedness[0][0].category_name if hr.handedness else "Right"
        face = None
        if want_face:
            fr = self.faces.detect_for_video(img, ts_ms)
            face = fr.face_landmarks[0] if fr.face_landmarks else None
        return hand, handed, face


# Six face points and a generic 3D head model (millimetres) for solvePnP.
PNP_IDX = [1, 152, 33, 263, 61, 291]          # nose tip, chin, eye corners, mouth corners
PNP_3D = np.array([[0, 0, 0], [0, -63.6, -12.5], [-43.3, 32.7, -26], [43.3, 32.7, -26],
                   [-28.9, -28.9, -24.1], [28.9, -28.9, -24.1]], dtype=np.float64)


class FaceTracker:
    """Head pose from 2D landmarks. When the detector skips a frame, KLT
    optical flow moves the last known points so the pose stays continuous."""

    def __init__(self):
        self.prev_gray = None
        self.pts = None             # (N,1,2) float32 pixel points being tracked
        self.flow = None            # last flow vectors, for the lab overlay
        self.k = {n: Kalman1D() for n in ("pitch", "yaw", "roll")}
        self.pose = None

    def update(self, frame_bgr, face):
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        h, w = gray.shape
        if face is not None:
            self.pts = np.array([[[p.x * w, p.y * h]] for p in face], dtype=np.float32)
            self.flow = None
        elif self.pts is not None and self.prev_gray is not None:
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(self.prev_gray, gray, self.pts, None,
                                                 winSize=(21, 21), maxLevel=3)
            ok = st.reshape(-1) == 1
            if ok.mean() < 0.6:
                self.pts = None
            else:
                self.flow = (self.pts[ok], nxt[ok])
                self.pts = nxt
        self.prev_gray = gray
        if self.pts is not None and len(self.pts) > max(PNP_IDX):
            self.pose = self._solve(w, h)
        return self.pose

    def _solve(self, w, h):
        img = self.pts[PNP_IDX].reshape(-1, 2).astype(np.float64)
        f = w  # focal length ≈ image width (see tools/calibrate_camera.py for a real value)
        cam = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]], dtype=np.float64)
        ok, rvec, tvec = cv2.solvePnP(PNP_3D, img, cam, np.zeros(4), flags=cv2.SOLVEPNP_ITERATIVE)
        if not ok:
            return self.pose
        R, _ = cv2.Rodrigues(rvec)
        sy = math.hypot(R[0, 0], R[1, 0])
        pitch = math.degrees(math.atan2(R[2, 1], R[2, 2]))
        yaw = math.degrees(math.atan2(-R[2, 0], sy))
        roll = math.degrees(math.atan2(R[1, 0], R[0, 0]))
        pitch = (pitch + 180) % 360 - 180
        pitch = pitch - 180 if pitch > 90 else pitch + 180 if pitch < -90 else pitch
        return {"pitch": self.k["pitch"].update(pitch), "yaw": self.k["yaw"].update(yaw),
                "roll": self.k["roll"].update(roll), "rvec": rvec, "tvec": tvec, "cam": cam}

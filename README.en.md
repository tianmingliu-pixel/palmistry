# ✋ Palmistry

<div align="center">

<details>
<summary>🌐 <b>Choose language · Language</b> — 🇺🇸 English ▾</summary>
<br>

| 🇨🇳 [简体中文](README.md) | 🇺🇸 **English** | 🇰🇷 [한국어](README.ko.md) | 🇩🇪 [Deutsch](README.de.md) |
|:---:|:---:|:---:|:---:|

</details>

**Turn an ordinary webcam into a command surface.**<br>
Make an **L** and the browser opens; then **O** jumps to YouTube; then **V** plays your playlist.<br>
**Record gestures of your own** and bind them to **any function**.

[![Live demo](https://img.shields.io/badge/Live%20demo-GitHub%20Pages-2ea44f)](https://tianmingliu-pixel.github.io/palmistry/)
[![tests](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml/badge.svg)](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB)
![MediaPipe](https://img.shields.io/badge/MediaPipe-1.5-0097A7)
![License](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/demo.gif" alt="Palmistry demo: face tracking on the left, gesture recognition on the right, guide cards light up" width="860">

CSE612 Computer Vision · final project (Gesture Hub) · Tianming Liu

</div>

---

## Get going in three minutes

| You want to… | Do this |
|---|---|
| **See it** | Watch the GIF: the left side follows your face, the right reads your hand, and the matching guide card lights up |
| **Try it** (nothing to install) | Open the **[live demo](https://tianmingliu-pixel.github.io/palmistry/)** and press "Start camera". No camera? Press "Demo mode" and watch a virtual hand |
| **Control your computer** | Download the repo and double-click `启动桌面版.bat` (Windows) or run `python -m palmistry`. L → O → V really opens your browser and playlist |
| **Teach it a gesture** | Press "Record a gesture" on the web, or `v` on the desktop. Hold it for 2 s, name it, pick a function. It works at once |
| **Add a function** | Drop a `.py` file into `plugins/`, see [`plugins/hello.py`](plugins/hello.py) |

## The gesture guide

<img src="docs/screenshot.png" alt="Web edition" width="860">

| Gesture | Function | Kind |
|---|---|---|
| **L** → **O** → **V** | ① open the browser → ② open YouTube → ③ play my playlist | Combo, each within 4 s |
| ✋ Open palm | Pause / resume | Playback |
| 🤙 Shaka | Mute / unmute | Playback |
| ✊ Fist | Confirm / select | Action |
| 👍 Thumbs up | Save the current item | Action |
| ☝️ Index finger | Becomes an air pointer (rest on a button for 1 s to click) | Pointer |
| 🤘 Rock on | Toggle dark / light theme | Interface |
| ✨ Your gestures | Open an address, show a message, like, playback… on the desktop also launch apps, send hotkeys, call plugins | Custom |

V only means something inside the combo, so making it on its own does nothing and the two uses never collide.

## How it works

```mermaid
flowchart LR
    CAM[Camera frame] --> FACE[Face mesh 478 pts]
    CAM --> HAND[Hand 21 pts]
    FACE --> POSE[Head pose<br/>pitch / yaw / roll<br/>+ Kalman smoothing]
    HAND --> FEAT[Finger extension<br/>joint angles + distance ratios]
    FEAT --> RULE[9 built-in gestures scored 0–1]
    HAND --> NORM[Pose-normalised 68-D features]
    NORM --> KNN[Your recorded gestures<br/>nearest neighbour]
    RULE --> STAB[Stabilizer<br/>hold 0.2 s]
    KNN --> STAB
    STAB --> SEQ[Combo state machine<br/>L → O → V]
    SEQ --> ACT[Action]
```

- **Finger extension.**
  - The thumb is judged by how far its tip is from the wrist and how straight its two joints are.
  - The other fingers by the ratio of tip-to-wrist and middle-joint-to-wrist distances.
  - Each finger scores 0–1. A gesture's confidence is the geometric mean over the fingers it needs straight or folded.
- **Extra checks for L and O.** L needs the thumb at more than about 45° to the index finger. O needs the thumb and index tips to touch while the fingers stay rounded, so it is never mistaken for a fist.
- **No accidental triggers.** A result must hold for about 0.2 s, and it fires once until you change gesture. The in-between shapes while you move from one gesture to the next never fire; an automated test checks exactly this.
- **Custom gestures.**
  - Each frame is normalised: the wrist becomes the origin, the palm size becomes 1, the palm axis points up, and left hands are mirrored to right.
  - The five extension scores are added, giving 68 numbers.
  - About 16 samples are stored per gesture, and recognition finds the nearest one.
  - Built-in and custom gestures share the same features.

### Record a gesture → bind a function

```mermaid
sequenceDiagram
    participant You
    participant R as Recorder
    participant L as Library (browser / gestures.json)
    You->>R: Press "Record a gesture" or v
    R->>R: 3 s countdown, 2 s capture (~60 frames, coordinates only, no images)
    R-->>You: Warns if it looks too much like an existing gesture
    You->>L: Name it, choose a function, save
    L-->>You: Live immediately
```

Gesture packs use the same format on the web and the desktop, so you can export from one and import into the other.

## Devices and cameras

The web edition adapts to whatever the visitor has:

| Device / camera | What the page does |
|---|---|
| Built-in laptop camera | Used by default |
| USB cameras, several cameras, virtual cameras (OBS…) | A 📷 menu appears top right to switch; the choice is remembered |
| Phones and tablets | Front and rear cameras selectable; the rear camera is not mirrored; phone layout |
| Old or low-resolution cameras | Asks for HD first, then steps down until one works |
| Camera unplugged or plugged in mid-session | The list refreshes and you are asked to pick again |
| In-app browsers (WeChat, Instagram…) | Usually cannot use cameras: the page says so and offers a "Copy link" button for Chrome, Edge or Safari |
| No camera at all | "Demo mode" shows a virtual hand |

If the camera cannot start, the **🛠 Camera helper** opens:
- It checks browser support, HTTPS, camera permission and how many cameras it sees.
- It shows the steps for the visitor's own OS and browser. On Windows and Mac, one-click buttons open the system camera settings.
- It retries automatically once a setting changes or a camera is plugged in.

If the camera cannot start, the page explains why: no camera found, permission denied, camera busy, or the model download failed. Each case comes with a fix.

## Two editions

| | 🌐 Web `web/` | 💻 Desktop `palmistry/` |
|---|---|---|
| Start | Open the link | `启动桌面版.bat` or `python -m palmistry` |
| Face | 478-point mesh, head pose + Kalman smoothing | The same, plus solvePnP head pose and **KLT optical flow** that carries face points over missed detections |
| Actions | Simulated browser and player, theme, air pointer; opening an address needs one click from you | Really opens your browser (e.g. ZERO), media keys, hotkeys, launches apps, plugins |
| Recording | A button | Key `v`, then name it in the terminal |
| Extras | Auto-detects 4 languages, demo mode, onboarding | Lab modes `1`–`7`: landmark ids, finger extension, score ranking, head axes, optical flow, event log |

Browsers are not allowed to control your computer, so hotkeys and app launches exist only on the desktop.

## Desktop edition

```bash
git clone https://github.com/tianmingliu-pixel/palmistry.git
cd palmistry
pip install -r requirements.txt
python -m palmistry            # q quit · v record · 1–7 lab modes · r reload config
```

The first run downloads the MediaPipe models to `~/.palmistry/models`.

**Customise in `config.json`:**
- `browser.path`: path to a browser executable (such as the ZERO browser) for the combo. Leave it empty for the system default.
- `urls.youtube` / `urls.playlist`: what O and V open, for example your own playlist.
- `bindings`: any gesture to any action, plugin actions included.
- `apps`: programs a custom gesture may launch by name. Only programs listed here can be launched.
- `pointer.control_mouse`: set to `true` to move the real mouse with the index finger. Off by default.

### Write a plugin

```python
# plugins/hello.py
def register(api):
    @api.action("say_hello")
    def say_hello(ctx):
        api.notify(f"Hello from the '{ctx.gesture}' gesture!")
```

Then add `"bindings": { "rock": "say_hello" }` to `config.json`. Files starting with `_` are skipped, and a broken plugin never stops the app.

## Project layout

```
palmistry/
├── web/                     web edition (deployed to GitHub Pages)
│   ├── index.html · style.css
│   └── js/
│       ├── core.js          recognition: extension, built-ins, custom gestures, stabilizer, combos
│       ├── hands.js         gesture poses: drive the guide art, demo mode and test data
│       ├── i18n.js          Chinese / English / Korean / German
│       └── app.js           camera, interface, recording, actions
├── palmistry/               desktop edition
│   ├── core.py              mirrors core.js (tests check both compute the same numbers)
│   ├── vision.py            MediaPipe, solvePnP, KLT optical flow, Kalman
│   ├── actions.py           actions (addresses: http/https only)
│   ├── plugins.py           plugin loader
│   ├── config.py            reads config.json / gestures.json
│   └── app.py               main program
├── plugins/                 your plugins
├── config.json              gesture ↔ function map
├── tests/                   83 Python tests + 7 web tests
├── tools/export_fixtures.mjs  regenerate the test data
├── 一键部署.bat              one-click deploy: tests, commit, push
└── 启动桌面版.bat            run the desktop edition
```

## Develop & deploy

```bash
pip install -r requirements-dev.txt && python -m pytest -q     # desktop tests
node --test tests/web/*.test.mjs                               # web tests
node tools/export_fixtures.mjs                                 # after changing hands.js
```

Every push runs the tests on GitHub Actions and redeploys the web edition. On Windows, double-click `一键部署.bat` after editing. It runs the tests first and only commits and pushes if they pass.

## Privacy & safety

- Camera frames are processed in your browser or on your computer and never uploaded.
- Recording stores joint coordinates only, never images.
- Only `http://` and `https://` addresses can be opened. `javascript:`, `file:` and the like are refused, and imported gesture packs are validated item by item.
- The desktop edition only launches programs you list in `config.json`.
- Your event log `events.jsonl` and gesture library `gestures.json` are not committed by default.

## Roadmap

- [ ] Wake the screen by looking at the camera / sticking out your tongue (needs a tongue-out dataset)
- [ ] Two-hand gestures
- [ ] Dynamic gestures (wave, circle)
- [ ] Windows installer

## License

[MIT](LICENSE) © 2026 Tianming Liu

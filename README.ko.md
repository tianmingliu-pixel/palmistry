# ✋ Palmistry · 손금술

<div align="center">

<details>
<summary>🌐 <b>언어 선택 · Language</b> — 🇰🇷 한국어 ▾</summary>
<br>

| 🇨🇳 [简体中文](README.md) | 🇺🇸 [English](README.en.md) | 🇰🇷 **한국어** | 🇩🇪 [Deutsch](README.de.md) |
|:---:|:---:|:---:|:---:|

</details>

**평범한 웹캠으로 손짓을 명령으로 바꿉니다.**<br>
**L**을 만들면 브라우저가 열리고, **O**로 YouTube, **V**로 재생목록을 엽니다.<br>
**나만의 제스처를 녹화**해 **어떤 기능에든** 연결할 수 있습니다.

[![라이브 데모](https://img.shields.io/badge/라이브%20데모-GitHub%20Pages-2ea44f)](https://tianmingliu-pixel.github.io/palmistry/)
[![tests](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml/badge.svg)](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB)
![MediaPipe](https://img.shields.io/badge/MediaPipe-1.5-0097A7)
![License](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/demo.gif" alt="Palmistry 데모: 왼쪽은 얼굴 추적, 오른쪽은 제스처 인식" width="860">

CSE612 컴퓨터 비전 · 기말 프로젝트 (Gesture Hub) · Tianming Liu

</div>

---

## 3분 만에 시작하기

| 하고 싶은 것 | 방법 |
|---|---|
| **구경하기** | 위 GIF: 왼쪽은 얼굴을, 오른쪽은 손을 읽고, 설명서의 해당 카드가 켜집니다 |
| **체험하기** (설치 불필요) | **[라이브 데모](https://tianmingliu-pixel.github.io/palmistry/)**를 열고 "카메라 켜기"를 누르세요. 카메라가 없으면 "데모 모드" |
| **실제 컴퓨터 제어** | 저장소를 받아 `启动桌面版.bat`(Windows)을 더블클릭하거나 `python -m palmistry`. L → O → V가 실제로 브라우저와 재생목록을 엽니다 |
| **새 제스처 가르치기** | 웹에서는 "새 제스처 녹화", 데스크톱에서는 `v`. 2초 유지, 이름, 기능 선택 후 바로 적용 |
| **기능 추가** | `plugins/`에 `.py` 파일 하나. [`plugins/hello.py`](plugins/hello.py) 참고 |

## 제스처 설명서

<img src="docs/screenshot.png" alt="웹 버전 화면" width="860">

| 제스처 | 기능 | 종류 |
|---|---|---|
| **L** → **O** → **V** | ① 브라우저 열기 → ② YouTube 열기 → ③ 내 재생목록 재생 | 연속 동작, 각 4초 이내 |
| ✋ 손바닥 펴기 | 일시 정지 / 계속 | 재생 |
| 🤙 샤카 | 음소거 / 해제 | 재생 |
| ✊ 주먹 | 확인 / 선택 | 조작 |
| 👍 엄지 척 | 현재 항목 저장 | 조작 |
| ☝️ 검지 | 공중 포인터 (버튼 위 1초 머물면 클릭) | 포인터 |
| 🤘 락 손 | 다크 / 라이트 테마 전환 | 화면 |
| ✨ 내 제스처 | 주소 열기, 메시지 표시, 좋아요, 재생 제어… 데스크톱에서는 앱 실행, 단축키, 플러그인까지 | 사용자 |

V는 연속 동작 안에서만 의미가 있어 단독으로는 아무 것도 실행하지 않습니다.

## 작동 원리

```mermaid
flowchart LR
    CAM[카메라 프레임] --> FACE[얼굴 메시 478점]
    CAM --> HAND[손 21점]
    FACE --> POSE[머리 자세<br/>피치 / 요 / 롤<br/>+ 칼만 평활화]
    HAND --> FEAT[손가락 펴짐 정도<br/>관절 각도 + 거리 비율]
    FEAT --> RULE[기본 제스처 9개 0–1 점수]
    HAND --> NORM[자세 정규화 68차원 특징]
    NORM --> KNN[녹화한 제스처<br/>최근접 이웃]
    RULE --> STAB[안정화기<br/>0.2초 유지]
    KNN --> STAB
    STAB --> SEQ[연속 동작 상태 머신<br/>L → O → V]
    SEQ --> ACT[동작]
```

- **손가락 펴짐 정도:**
  - 엄지는 손끝이 손목에서 얼마나 먼지, 두 관절이 얼마나 곧은지로 판단합니다.
  - 나머지 손가락은 "손끝–손목"과 "가운데 관절–손목" 거리의 비율로 판단합니다.
  - 손가락마다 0–1 점수를 얻고, 제스처의 조건에 맞춰 기하평균한 값이 신뢰도입니다.
- **L과 O의 추가 조건:** L은 엄지와 검지가 약 45° 이상 벌어져야 하고, O는 엄지 끝과 검지 끝이 닿으면서 손가락이 둥글게 유지되어야 합니다. 그래서 주먹과 헷갈리지 않습니다.
- **오작동 방지:** 약 0.2초 유지해야 실행되고, 제스처를 바꿀 때까지 한 번만 실행됩니다. 제스처 사이의 중간 모양은 실행되지 않으며, 자동 테스트로 확인합니다.
- **사용자 제스처:**
  - 손목을 원점으로, 손바닥 크기를 1로 맞추고, 손바닥 축을 위로 정렬합니다. 왼손은 오른손으로 뒤집습니다.
  - 여기에 손가락 펴짐 정도 5개를 더해 68개의 숫자를 만듭니다.
  - 제스처마다 약 16개 샘플을 저장하고, 인식할 때 가장 가까운 샘플을 찾습니다.

### 제스처 녹화 → 기능 연결

```mermaid
sequenceDiagram
    participant 나
    participant R as 녹화기
    participant L as 제스처 라이브러리
    나->>R: "새 제스처 녹화" 또는 v
    R->>R: 3초 카운트다운, 2초 캡처 (약 60프레임, 좌표만 저장)
    R-->>나: 기존 제스처와 너무 비슷하면 경고
    나->>L: 이름, 기능 선택, 저장
    L-->>나: 즉시 적용
```

웹과 데스크톱의 제스처 팩은 형식이 같아 서로 가져오고 내보낼 수 있습니다.

## 지원 기기와 카메라

웹 버전은 방문자의 기기에 맞춰 자동으로 조정됩니다.
- **카메라 선택:** 노트북 내장, USB, 여러 대, 가상 카메라(OBS 등)는 오른쪽 위 📷 메뉴에서 고를 수 있고, 선택한 카메라를 기억합니다.
- **휴대폰·태블릿:** 전면과 후면 카메라를 모두 고를 수 있고, 후면 카메라는 좌우 반전하지 않으며, 화면이 모바일 배치로 바뀝니다.
- **오래된 카메라:** 고해상도부터 시도하고, 안 되면 해상도를 자동으로 낮춥니다.
- **연결·해제:** 사용 중에 카메라를 꽂거나 빼면 목록이 자동으로 새로고침됩니다.
- **앱 내장 브라우저(위챗 등):** 보통 카메라를 쓸 수 없어서, Chrome·Edge·Safari에서 열라고 안내하고 "링크 복사" 버튼을 보여 줍니다.
- **카메라가 없을 때:** 데모 모드로 체험할 수 있습니다.

카메라를 켤 수 없으면 **🛠 카메라 도우미**가 열립니다.
- 브라우저 지원, HTTPS, 권한, 카메라 개수를 확인합니다.
- 방문자의 OS와 브라우저에 맞는 단계를 보여 주고, Windows·Mac에서는 시스템 카메라 설정을 바로 여는 버튼도 있습니다.
- 설정이 바뀌거나 카메라를 연결하면 자동으로 다시 시작합니다.

카메라를 켤 수 없으면 원인(카메라 없음, 권한 거부, 다른 프로그램이 사용 중, 모델 다운로드 실패)과 해결 방법을 함께 보여 줍니다.

## 두 가지 버전

| | 🌐 웹 `web/` | 💻 데스크톱 `palmistry/` |
|---|---|---|
| 실행 | 링크 열기 | `启动桌面版.bat` 또는 `python -m palmistry` |
| 얼굴 | 478점 메시, 머리 자세 + 칼만 평활화 | 동일 + solvePnP 머리 자세, 검출이 빠진 프레임은 **KLT 옵티컬 플로**로 연결 |
| 동작 | 가상 브라우저·플레이어, 테마, 공중 포인터. 주소 열기는 한 번 클릭 필요 | 실제 브라우저(예: ZERO), 미디어 키, 단축키, 앱 실행, 플러그인 |
| 녹화 | 버튼 | `v` 키 후 터미널에서 이름 입력 |
| 기타 | 4개 언어 자동 인식, 데모 모드, 안내 | 실험 모드 `1`–`7`: 랜드마크 번호, 펴짐 정도, 점수 순위, 머리 축, 옵티컬 플로, 이벤트 로그 |

## 데스크톱 버전

```bash
git clone https://github.com/tianmingliu-pixel/palmistry.git
cd palmistry
pip install -r requirements.txt
python -m palmistry            # q 종료 · v 녹화 · 1–7 실험 모드 · r 설정 다시 읽기
```

`config.json`에서 다음을 바꿀 수 있습니다.
- 브라우저 경로 `browser.path` (예: ZERO 브라우저)
- O와 V가 여는 주소 `urls`
- 제스처와 기능의 연결 `bindings`
- 실행을 허용할 프로그램 `apps` (여기 적힌 프로그램만 실행됩니다)
- 실제 마우스 제어 `pointer.control_mouse` (기본값은 꺼짐)

### 플러그인 만들기

```python
# plugins/hello.py
def register(api):
    @api.action("say_hello")
    def say_hello(ctx):
        api.notify(f"Hello from the '{ctx.gesture}' gesture!")
```

`config.json`에 `"bindings": { "rock": "say_hello" }`를 추가하세요. 프로젝트 구조는 [English](README.en.md#project-layout) 문서를 참고하세요.

## 개발과 배포

```bash
pip install -r requirements-dev.txt && python -m pytest -q     # 데스크톱 테스트 (83개)
node --test tests/web/*.test.mjs                               # 웹 테스트 (7개)
```

푸시할 때마다 GitHub Actions가 테스트를 돌리고 웹 버전을 다시 배포합니다. Windows에서는 `一键部署.bat`을 더블클릭하면 됩니다. 테스트를 먼저 실행하고, 통과해야만 커밋하고 푸시합니다.

## 개인정보와 안전

- 카메라 영상은 브라우저나 컴퓨터 안에서만 처리되며 업로드되지 않습니다.
- 녹화는 관절 좌표만 저장하고 영상은 저장하지 않습니다.
- `http://`, `https://` 주소만 열 수 있으며, 가져온 제스처 팩도 항목별로 검사합니다.
- `events.jsonl`과 `gestures.json`은 기본적으로 커밋되지 않습니다.

## 로드맵

- [ ] 카메라 응시 / 혀 내밀기로 화면 깨우기
- [ ] 양손 제스처
- [ ] 동적 제스처 (손 흔들기, 원 그리기)
- [ ] Windows 설치 파일

## 라이선스

[MIT](LICENSE) © 2026 Tianming Liu

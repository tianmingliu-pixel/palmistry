# ✋ Palmistry · 掌中术

<div align="center">

<details>
<summary>🌐 <b>选择语言 · Language</b> — 🇨🇳 简体中文 ▾</summary>
<br>

| 🇨🇳 **简体中文** | 🇺🇸 [English](README.en.md) | 🇰🇷 [한국어](README.ko.md) | 🇩🇪 [Deutsch](README.de.md) |
|:---:|:---:|:---:|:---:|

</details>

**用一台普通摄像头，把手势变成命令。**<br>
比一个 **L**，浏览器打开；再比 **O**，跳到 YouTube；再比 **V**，播放你的歌单。<br>
还可以**录入你自己的手势**，绑定到**任何功能**。

[![在线体验](https://img.shields.io/badge/在线体验-GitHub%20Pages-2ea44f)](https://tianmingliu-pixel.github.io/palmistry/)
[![tests](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml/badge.svg)](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB)
![MediaPipe](https://img.shields.io/badge/MediaPipe-1.5-0097A7)
![License](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/demo.gif" alt="Palmistry 演示：左边人脸追踪，右边手势识别，说明书卡片随手势亮起" width="860">

CSE612 计算机视觉 · 期末项目（Gesture Hub）· 刘天明

</div>

---

## 三分钟上手

| 你想… | 怎么做 |
|---|---|
| **看一眼** | 上面的动图：左边追踪人脸，右边识别手势，右侧说明书里对应的卡片会亮起 |
| **试一试**（不用安装） | 打开 **[在线体验](https://tianmingliu-pixel.github.io/palmistry/)**，点"打开摄像头"。没有摄像头就点"演示模式"，看一只虚拟的手比划 |
| **真正控制电脑** | 下载本仓库，双击 `启动桌面版.bat`（Windows）。比 L → O → V 会真的打开浏览器和歌单 |
| **教它新手势** | 网页上点"录制新手势"，桌面版按 `v`。比 2 秒，起个名字，选一个功能，马上生效 |
| **加新功能** | 在 `plugins/` 里放一个 `.py` 文件，参考 [`plugins/hello.py`](plugins/hello.py) |

## 手势说明书

<img src="docs/screenshot.png" alt="网页版界面" width="860">

| 手势 | 功能 | 类型 |
|---|---|---|
| **L** → **O** → **V** | ① 打开浏览器 → ② 打开 YouTube → ③ 播放我的歌单 | 连招，4 秒内依次比出 |
| ✋ 张开手掌 | 暂停 / 继续播放 | 播放 |
| 🤙 打电话手 | 静音 / 取消静音 | 播放 |
| ✊ 握拳 | 确认 / 选中 | 操作 |
| 👍 点赞 | 收藏当前内容 | 操作 |
| ☝️ 食指 | 变成空中鼠标指针（指向按钮停留 1 秒即点击） | 指针 |
| 🤘 摇滚手 | 切换深色 / 浅色主题 | 界面 |
| ✨ 你录的手势 | 打开网址、显示文字、点赞、播放控制……桌面版还能启动程序、按快捷键、调用插件 | 自定义 |

V 只在连招里有意义，单独比不会触发任何功能，这样两种用法不会互相干扰。

## 工作原理

```mermaid
flowchart LR
    CAM[摄像头帧] --> FACE[人脸网格 478 点]
    CAM --> HAND[手部 21 点]
    FACE --> POSE[头部姿态<br/>俯仰 / 偏航 / 翻滚<br/>+ 卡尔曼平滑]
    HAND --> FEAT[每根手指的伸展度<br/>关节角度 + 距离比]
    FEAT --> RULE[9 个内置手势打分 0–1]
    HAND --> NORM[姿态归一化 68 维特征]
    NORM --> KNN[你录的手势<br/>最近邻匹配]
    RULE --> STAB[稳定器<br/>保持 0.2 秒才算]
    KNN --> STAB
    STAB --> SEQ[连招状态机<br/>L → O → V]
    SEQ --> ACT[动作]
```

- **手指伸展度**：拇指看指尖离手腕多远、两个关节有多直；其余四指看"指尖到手腕"和"第二关节到手腕"的距离比。每根手指得到 0–1 的分数，再按每个手势的要求（哪些伸直、哪些弯曲）取几何平均，就是这个手势的置信度。
- **L、O 的额外条件**：L 要求拇指和食指夹角大于约 45°；O 要求拇指尖和食指尖相碰，同时手指保持圆弧形，这样不会和握拳混淆。
- **抗干扰**：识别结果必须保持约 0.2 秒才触发，并且只触发一次，直到你换一个手势。从一个手势过渡到另一个的中间形态不会误触发（有自动测试专门验证）。
- **自定义手势**：以手腕为原点、手掌大小为 1、手掌朝上做归一化，左手镜像成右手，再加上 5 根手指的伸展度，组成 68 个数。录制时保存约 16 组样本，识别时找最近的样本。内置手势和自定义手势用的是同一套特征。

### 录入新手势 → 绑定功能

```mermaid
sequenceDiagram
    participant 你
    participant 录制器
    participant 手势库 as 手势库（浏览器 / gestures.json）
    你->>录制器: 点"录制新手势"或按 v
    录制器->>录制器: 倒数 3 秒，采集 2 秒（约 60 帧，只存坐标，不存画面）
    录制器-->>你: 如果和已有手势太像，会提醒你换一个
    你->>手势库: 起名字，选功能，保存
    手势库-->>你: 立即生效
```

网页版和桌面版的手势包格式相同，可以互相导入导出。

## 支持的设备与摄像头

网页版会自动适配访客自己的设备：

| 设备 / 摄像头 | 网页的处理方式 |
|---|---|
| 笔记本自带摄像头 | 默认使用 |
| 外接 USB 摄像头、多个摄像头、虚拟摄像头（OBS 等） | 右上角出现 📷 菜单，可以切换，选择会被记住 |
| 手机、平板 | 前后摄像头都能在菜单里选择；后置摄像头不做镜像翻转；界面自动改为手机布局 |
| 老旧或低分辨率摄像头 | 先请求高清，失败就自动降级，直到能用为止 |
| 用到一半拔掉或插上摄像头 | 自动刷新列表，并提示重新选择 |
| 微信、QQ 等应用内置的浏览器 | 通常无法使用摄像头，页面会提示改用 Chrome、Edge 或 Safari 打开，并提供"复制链接"按钮 |
| 没有摄像头 | 用"演示模式"看一只虚拟的手比划 |

打不开摄像头时会自动弹出 **🛠 摄像头助手**：逐项检查（浏览器支持、HTTPS、摄像头权限、找到几个摄像头），按访客的系统和浏览器给出对应步骤，Windows 和 Mac 上还有一键打开系统摄像头设置的按钮。访客改好设置或插上摄像头后，助手会自动重新检测并启动。也可以随时点"摄像头助手"按钮打开。

打不开摄像头时，页面会直接说明原因：没找到摄像头、权限被拒、被其他程序占用，或者模型下载失败。每种情况都附有解决方法。

## 两个版本

| | 🌐 网页版 `web/` | 💻 桌面版 `palmistry/` |
|---|---|---|
| 运行 | 打开链接即可 | `启动桌面版.bat`，或 `python -m palmistry` |
| 人脸 | 478 点网格，头部姿态 + 卡尔曼平滑 | 同左，另外用 solvePnP 算头部姿态；检测跳帧时用 **KLT 光流**把人脸点接上 |
| 动作 | 模拟浏览器、播放器、主题、空中指针；打开网址需要你点一下确认 | 真的打开浏览器（可以指定 ZERO 等浏览器）、媒体键、快捷键、启动程序、插件 |
| 录手势 | 点按钮 | 按 `v`，然后在终端里命名 |
| 其他 | 4 种语言自动识别、演示模式、新手引导 | 实验室模式 `1`–`7`：关键点编号、手指伸展度、得分排行、头部坐标轴、光流、事件日志 |

浏览器出于安全原因不能控制你的电脑，所以快捷键、启动程序这类动作只在桌面版里有。

## 桌面版

```bash
git clone https://github.com/tianmingliu-pixel/palmistry.git
cd palmistry
pip install -r requirements.txt
python -m palmistry            # q 退出 · v 录手势 · 1–7 实验室模式 · r 重新载入配置
```

第一次运行会自动下载 MediaPipe 模型到 `~/.palmistry/models`。

**用 `config.json` 自定义：**
- `browser.path`：填浏览器的程序路径（比如 ZERO 浏览器），连招就用它打开网页；留空则用系统默认浏览器。
- `urls.youtube` / `urls.playlist`：O 和 V 打开的地址，比如换成你自己的歌单。
- `bindings`：把任何手势绑定到任何动作，包括插件提供的动作。
- `apps`：允许自定义手势按名字启动的程序。只有列在这里的程序才能被启动。
- `pointer.control_mouse`：设为 `true` 后，食指手势会移动真正的鼠标。默认关闭。

### 写一个插件

```python
# plugins/hello.py
def register(api):
    @api.action("say_hello")
    def say_hello(ctx):
        api.notify(f"Hello from the '{ctx.gesture}' gesture!")
```

然后在 `config.json` 里写 `"bindings": { "rock": "say_hello" }`。文件名以 `_` 开头的插件会被跳过；某个插件出错也不会影响程序运行。

## 项目结构

```
palmistry/
├── web/                     网页版（自动部署到 GitHub Pages）
│   ├── index.html · style.css
│   └── js/
│       ├── core.js          识别核心：伸展度、内置手势、自定义手势、稳定器、连招
│       ├── hands.js         手势姿态：说明书插图、演示模式、测试数据都由它生成
│       ├── i18n.js          中 / 英 / 韩 / 德
│       └── app.js           摄像头、界面、录制、动作
├── palmistry/               桌面版
│   ├── core.py              与 core.js 逐行对应（测试保证两边算出的数一致）
│   ├── vision.py            MediaPipe、solvePnP、KLT 光流、卡尔曼
│   ├── actions.py           动作（网址只允许 http/https）
│   ├── plugins.py           插件加载
│   ├── config.py            读取 config.json / gestures.json
│   └── app.py               主程序
├── plugins/                 你的插件
├── config.json              手势 ↔ 功能对应表
├── tests/                   83 个 Python 测试 + 7 个网页测试
├── tools/export_fixtures.mjs  重新生成测试数据
├── 一键部署.bat              改完双击，自动测试并推送到 GitHub
└── 启动桌面版.bat            双击运行桌面版
```

## 开发与部署

```bash
pip install -r requirements-dev.txt && python -m pytest -q     # 桌面版测试
node --test tests/web/*.test.mjs                               # 网页版测试
node tools/export_fixtures.mjs                                 # 改了 hands.js 之后重新生成测试数据
```

每次推送，GitHub Actions 都会自动跑测试并重新部署网页版。在 Windows 上改完代码，双击 `一键部署.bat` 就行：它会先跑测试，不通过就停下；通过了才提交和推送。

## 隐私与安全

- 摄像头画面只在你的浏览器或电脑里处理，从不上传。
- 录手势只存关节点坐标，不存画面。
- 打开网址只接受 `http://` 和 `https://`，`javascript:`、`file:` 等地址一律拒绝；导入手势包时也会逐项检查。
- 桌面版只会启动你在 `config.json` 里列出的程序。
- 你的事件日志 `events.jsonl` 和手势库 `gestures.json` 默认不会被提交到 GitHub。

## 路线图

- [ ] 看向摄像头 / 吐舌头唤醒屏幕（需要采集吐舌数据集）
- [ ] 双手手势
- [ ] 动态手势（挥手、画圈）
- [ ] Windows 安装包

## 许可证

[MIT](LICENSE) © 2026 Tianming Liu

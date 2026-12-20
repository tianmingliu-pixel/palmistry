@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul || (echo [!] 需要先安装 Python 3.10 以上：https://www.python.org/downloads/ & pause & exit /b)
if not exist ".venv" (
  echo 第一次运行：正在准备环境（只需一次，大约 1-3 分钟）…
  python -m venv .venv
  .venv\Scripts\python -m pip install -q --upgrade pip
  .venv\Scripts\python -m pip install -q -r requirements.txt
)
echo 启动 Palmistry 桌面版：q 退出 · v 录制新手势 · 1-7 实验室模式
.venv\Scripts\python -m palmistry %*
pause

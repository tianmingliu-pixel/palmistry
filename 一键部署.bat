@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
set "REPO=https://github.com/tianmingliu-pixel/palmistry.git"
echo.
echo   Palmistry · 掌中术  —  一键部署到 GitHub
echo   ========================================
echo.

where git >nul 2>nul || (echo [!] 没有找到 git，请先安装：https://git-scm.com/download/win & goto :end)

rem --- 第一次：把这个文件夹连到 GitHub 仓库 ---
if not exist ".git" (
  echo [1/5] 第一次使用：连接到 %REPO%
  git init -b main >nul
  git remote add origin %REPO%
  git fetch origin main >nul 2>nul && git reset origin/main >nul
) else (
  echo [1/5] 已连接 GitHub，同步远端最新状态
  git fetch origin main >nul 2>nul
)

rem --- 有没有改动 ---
git add -A
git diff --cached --quiet && (echo [2/5] 没有新内容，不需要部署。 & goto :end)
echo [2/5] 这次的改动：
git diff --cached --stat
echo.

rem --- 运行测试，不通过就停下 ---
echo [3/5] 运行测试…
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
%PY% -c "import pytest, cv2, numpy" >nul 2>nul && (
  %PY% -m pytest -q || (echo. & echo [!] 桌面版测试没通过，已停止部署。 & git reset >nul & goto :end)
) || echo     （本机没有 pytest，跳过桌面版测试；GitHub 会在线自动测试）
where node >nul 2>nul && (
  node --test tests\web\core.test.mjs >nul || (echo. & echo [!] 网页版测试没通过，已停止部署。 & git reset >nul & goto :end)
) || echo     （没装 Node.js，网页版测试交给 GitHub 自动运行）

rem --- 提交说明 ---
echo.
set "MSG="
set /p "MSG=[4/5] 这次改了什么？（直接回车＝用日期）: "
if "%MSG%"=="" set "MSG=更新 %date% %time:~0,5%"
git commit -q -m "%MSG%" || goto :end

rem --- 推送；第一次会弹出 GitHub 登录窗口，在浏览器里自己登录即可 ---
echo [5/5] 推送到 GitHub…
git push -u origin main || (echo. & echo [!] 推送失败：检查网络，或在弹出的窗口里登录 GitHub 后再双击一次。 & goto :end)
echo.
echo   ✓ 完成！大约 1 分钟后网页版自动更新：
echo     https://tianmingliu-pixel.github.io/palmistry/
echo     仓库：https://github.com/tianmingliu-pixel/palmistry
:end
echo.
pause

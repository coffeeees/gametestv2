@echo off
rem Double-click to update and run the game (Windows).
rem Requires: Git, Node.js (one-time install). Folder must be a git clone of this repository.
cd /d "%~dp0"
set BRANCH=claude/great-pascal-x1zuxe

echo [1/3] Downloading latest code (%BRANCH%)...
git fetch origin %BRANCH% || goto :fail
git checkout %BRANCH% || goto :fail
git pull --ff-only origin %BRANCH% || goto :fail

echo [2/3] Installing packages...
call npm install --no-audit --no-fund || goto :fail

echo [3/3] Starting game. Browser opens automatically. Close this window to stop.
call npm run dev -- --open
goto :eof

:fail
echo.
echo Failed. If you edited files in this folder, those changes may block the update.
pause

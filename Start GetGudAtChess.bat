@echo off
title GetGudAtChess
cd /d "%~dp0app"

where node >nul 2>nul
if errorlevel 1 goto nonode

if exist "node_modules\" goto run
echo First start: installing the libraries. This takes a few minutes.
call npm install
if errorlevel 1 goto installfailed

:run
echo Starting GetGudAtChess. Keep this window open while you use the app.
echo Close this window to stop it.
start "" cmd /c "timeout /t 4 /nobreak >nul & start "" http://localhost:5173"
call npm run dev -- --port 5173 --strictPort
echo.
echo The app has stopped. If it says the port is already in use, the app is already open in another window.
pause
exit /b

:nonode
echo Node.js is missing. Install it from nodejs.org, then start this file again.
pause
exit /b 1

:installfailed
echo The libraries could not be installed. Check your internet connection, then start this file again.
pause
exit /b 1

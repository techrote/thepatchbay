@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo PATCHBAY needs Node.js 22 or newer. Install it from https://nodejs.org/
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4173 after the server starts.
node tools\serve.mjs
pause

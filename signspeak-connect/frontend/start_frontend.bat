@echo off
REM SignSpeak Connect frontend - double-click to install and run. Keep the backend window open too.
cd /d "%~dp0"
echo Folder: %CD%

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  pause & exit /b 1
)
for /f %%v in ('node -v') do echo Node %%v

if not exist node_modules (
  echo [1/2] Installing packages (first time takes a few minutes)...
  call npm install > npm_install_log.txt 2>&1
  if errorlevel 1 (
    type npm_install_log.txt
    echo ERROR: npm install failed. Full log: %CD%\npm_install_log.txt
    pause & exit /b 1
  )
)

echo [2/2] Starting app. Open http://localhost:5173/#/translator  (keep this window open)
start "" "http://localhost:5173/#/translator"
call npm run dev > dev_log.txt 2>&1
type dev_log.txt
echo.
echo APP STOPPED. If this was unexpected, the error is above and in %CD%\dev_log.txt
pause

@echo off
REM SignSpeak Connect backend - double-click to set up and run. Uses Python 3.11.
cd /d "%~dp0"
echo Folder: %CD%

if not exist .venv\Scripts\python.exe (
  echo [1/3] Creating Python 3.11 environment...
  py -3.11 -m venv .venv
  if errorlevel 1 (
    echo ERROR: "py -3.11" failed. Is Python 3.11 installed? Try: py --list
    pause & exit /b 1
  )
)

echo [2/3] Installing packages (first time takes a few minutes)...
".venv\Scripts\python.exe" -m pip install --upgrade pip > install_log.txt 2>&1
".venv\Scripts\python.exe" -m pip install -r requirements.txt >> install_log.txt 2>&1
if errorlevel 1 (
  type install_log.txt
  echo ERROR: package install failed. Full log: %CD%\install_log.txt
  pause & exit /b 1
)

echo [3/3] Starting server on http://127.0.0.1:8000  (keep this window open)
echo Check: http://127.0.0.1:8000/api/health
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 > server_log.txt 2>&1
type server_log.txt
echo.
echo SERVER STOPPED. If this was unexpected, the error is above and in %CD%\server_log.txt
pause

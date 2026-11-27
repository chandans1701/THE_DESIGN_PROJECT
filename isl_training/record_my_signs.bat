@echo off
REM Record your own clips. Default signs: YOU I FEMALE GOOD_MORNING GOOD_AFTERNOON GOOD_EVENING GOOD_NIGHT.
REM For other signs, run from a terminal, e.g.:  record_my_signs.bat YOU I FEMALE HE SHE SON DAUGHTER
REM Close the browser translator tab first (only one app can use the camera).
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )
if "%~1"=="" (
  ".venv\Scripts\python.exe" record_signs.py --signs YOU I FEMALE GOOD_MORNING GOOD_AFTERNOON GOOD_EVENING GOOD_NIGHT
) else (
  ".venv\Scripts\python.exe" record_signs.py --signs %*
)
pause

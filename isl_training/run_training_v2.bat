@echo off
REM Retrain with the v2 face/finger/timing features. Reuses the saved landmarks (fast).
REM The previous model in runs\isl_v1 is kept unchanged.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )
if not exist runs\isl_v2 mkdir runs\isl_v2
if exist runs\isl_v1\landmark_cache if not exist runs\isl_v2\landmark_cache (
  echo Copying saved landmarks from isl_v1 so videos are not processed again...
  xcopy /E /I /Q runs\isl_v1\landmark_cache runs\isl_v2\landmark_cache >nul
)
echo Training v2 (compares feature sets E, F and the old A). Progress is saved to runs_log_v2.txt
".venv\Scripts\python.exe" -u train_isl_video.py --zip "..\ISL_ds1.zip" --out runs\isl_v2 --variants E,F,A > runs_log_v2.txt 2>&1
set ERR=%errorlevel%
findstr /V /C:"inference_feedback" /C:"feedback tensors" runs_log_v2.txt
if not "%ERR%"=="0" ( echo. & echo TRAINING FAILED - tell me and I will read runs_log_v2.txt & pause & exit /b 1 )
echo.
echo Done. New model: %~dp0runs\isl_v2\best_model.joblib   (old model untouched in runs\isl_v1)
pause

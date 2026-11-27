@echo off
REM Unified ISL model: ALL 9 datasets (Adjectives, Pronouns, Greetings, People).
REM Writes ONLY to runs\isl_all9. Never touches runs\isl_v1, isl_v2, isl_all41 or existing backups.
REM FAST: no tuning, uses last run's best settings (Extra Trees n=493, mf=0.05, leaf=3; LogReg C=0.0315).
REM KEEP THIS WINDOW OPEN and keep the laptop awake.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )

for %%f in (ISL_ds1 ISL_ds2 ISL_ds3 ISL_ds4 ISL_ds5 ISL_ds6 ISL_ds7 ISL_ds8 ISL_ds9) do (
  if not exist "..\%%f.zip" ( echo MISSING: ..\%%f.zip & pause & exit /b 1 )
)
echo All 9 dataset zips found.

if not exist fixed_params_all9.json ( echo MISSING fixed_params_all9.json & pause & exit /b 1 )
if not exist runs\isl_all9 mkdir runs\isl_all9
if not exist runs\isl_all9\landmark_cache mkdir runs\isl_all9\landmark_cache
if exist runs\isl_all41\landmark_cache (
  echo Copying saved landmarks from isl_all41 (413 videos from ISL_ds1-4 will not be re-extracted^)...
  xcopy /E /I /Q /D runs\isl_all41\landmark_cache runs\isl_all9\landmark_cache >nul
)

echo Started %date% %time%
echo Extracting landmarks for the NEW videos in ISL_ds5-9 (about 20 min), then training.
echo Live progress: %~dp0runs_log_all9.txt
powershell -NoProfile -Command "& '.venv\Scripts\python.exe' -W ignore -u train_isl_video.py --zip '..\ISL_ds1.zip' '..\ISL_ds2.zip' '..\ISL_ds3.zip' '..\ISL_ds4.zip' '..\ISL_ds5.zip' '..\ISL_ds6.zip' '..\ISL_ds7.zip' '..\ISL_ds8.zip' '..\ISL_ds9.zip' --out 'runs\isl_all9' --grouping session --variants F --models logreg,extra_trees --trials 8 --session-folds 10 --fixed-params 'fixed_params_all9.json' 2>&1 | Where-Object { $_ -notmatch 'inference_feedback|feedback tensors' } | Tee-Object -FilePath 'runs_log_all9.txt'; exit $LASTEXITCODE"
set ERR=%errorlevel%
echo Finished %date% %time%
if not "%ERR%"=="0" ( echo. & echo TRAINING FAILED - nothing was deployed. Tell me and I will read runs_log_all9.txt & pause & exit /b 1 )
if not exist runs\isl_all9\best_model.joblib ( echo No model file produced - nothing deployed. & pause & exit /b 1 )

set BE=..\signspeak-connect\backend\models
if not exist "%BE%\isl_video_model_41signs_backup.joblib" (
  echo 41-sign backup missing - creating it before deploying...
  copy /Y "%BE%\isl_video_model.joblib" "%BE%\isl_video_model_41signs_backup.joblib" >nul
)
echo Deploying unified model to the app...
copy /Y runs\isl_all9\best_model.joblib "%BE%\isl_video_model.joblib" >nul
echo.
echo Done. Model: %~dp0runs\isl_all9\best_model.joblib  (also copied to the app)
echo Restart the backend (start_backend.bat) to load it.
pause

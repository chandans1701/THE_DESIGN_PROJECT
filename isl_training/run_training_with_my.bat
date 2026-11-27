@echo off
REM Retrain the unified model on ISL_ds1-9 PLUS your own recordings (ISL_my.zip).
REM Writes ONLY to runs\isl_all9_my. Earlier runs (isl_v1, isl_v2, isl_all41, isl_all9) are not touched.
REM FAST: no tuning, same settings as isl_all9. KEEP THIS WINDOW OPEN and the laptop awake.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )
for %%f in (ISL_ds1 ISL_ds2 ISL_ds3 ISL_ds4 ISL_ds5 ISL_ds6 ISL_ds7 ISL_ds8 ISL_ds9) do (
  if not exist "..\%%f.zip" ( echo MISSING: ..\%%f.zip & pause & exit /b 1 )
)
if not exist fixed_params_all9.json ( echo MISSING fixed_params_all9.json & pause & exit /b 1 )

echo Packing your recordings into ..\ISL_my.zip ...
".venv\Scripts\python.exe" make_my_zip.py
if errorlevel 1 ( pause & exit /b 1 )

if not exist runs\isl_all9_my\landmark_cache mkdir runs\isl_all9_my\landmark_cache
if exist runs\isl_all9\landmark_cache (
  echo Copying saved landmarks from isl_all9 (the 871 dataset videos will not be re-extracted^)...
  xcopy /E /I /Q /D runs\isl_all9\landmark_cache runs\isl_all9_my\landmark_cache >nul
)

echo Started %date% %time%
echo Live progress: %~dp0runs_log_all9_my.txt
powershell -NoProfile -Command "& '.venv\Scripts\python.exe' -W ignore -u train_isl_video.py --zip '..\ISL_ds1.zip' '..\ISL_ds2.zip' '..\ISL_ds3.zip' '..\ISL_ds4.zip' '..\ISL_ds5.zip' '..\ISL_ds6.zip' '..\ISL_ds7.zip' '..\ISL_ds8.zip' '..\ISL_ds9.zip' '..\ISL_my.zip' --out 'runs\isl_all9_my' --grouping session --variants F --models logreg,extra_trees --trials 8 --session-folds 10 --fixed-params 'fixed_params_all9.json' 2>&1 | Where-Object { $_ -notmatch 'inference_feedback|feedback tensors' } | Tee-Object -FilePath 'runs_log_all9_my.txt'; exit $LASTEXITCODE"
set ERR=%errorlevel%
echo Finished %date% %time%
if not "%ERR%"=="0" ( echo. & echo TRAINING FAILED - nothing was deployed. Tell me and I will read runs_log_all9_my.txt & pause & exit /b 1 )
if not exist runs\isl_all9_my\best_model.joblib ( echo No model file produced - nothing deployed. & pause & exit /b 1 )

echo.
echo Training finished. The new model is in runs\isl_all9_my\best_model.joblib
echo It is NOT copied into the app automatically - tell me "Done" and I will compare it with the current model first.
pause

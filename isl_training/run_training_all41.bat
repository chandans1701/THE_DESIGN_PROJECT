@echo off
REM Train on ALL 4 datasets (ISL_ds1-4, 413 clips, 41 signs).
REM Older models in runs\isl_v1 and runs\isl_v2 are kept unchanged. KEEP THIS WINDOW OPEN.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )
for %%f in (ISL_ds1 ISL_ds2 ISL_ds3 ISL_ds4) do if not exist "..\%%f.zip" ( echo Missing ..\%%f.zip & pause & exit /b 1 )
if not exist runs\isl_all41 mkdir runs\isl_all41
if exist runs\isl_v1\landmark_cache if not exist runs\isl_all41\landmark_cache (
  echo Copying saved ISL_ds1 landmarks so those 104 videos are not processed again...
  xcopy /E /I /Q runs\isl_v1\landmark_cache runs\isl_all41\landmark_cache >nul
)
echo Started %time%
echo Step 1 reads 309 new videos (about 15 minutes), then trains. Progress: runs_log_all41.txt
".venv\Scripts\python.exe" -W ignore -u train_isl_video.py --zip "..\ISL_ds1.zip" "..\ISL_ds2.zip" "..\ISL_ds3.zip" "..\ISL_ds4.zip" --out runs\isl_all41 --variants A,F --models logreg,extra_trees --trials 8 > runs_log_all41.txt 2>&1
set ERR=%errorlevel%
findstr /V /C:"inference_feedback" /C:"feedback tensors" runs_log_all41.txt
echo Finished %time%
if not "%ERR%"=="0" ( echo. & echo TRAINING FAILED - tell me and I will read runs_log_all41.txt & pause & exit /b 1 )
echo.
echo Done. Model: %~dp0runs\isl_all41\best_model.joblib
pause

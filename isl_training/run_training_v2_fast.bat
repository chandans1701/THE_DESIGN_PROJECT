@echo off
REM Faster v2 run: same features/labels/split, skips the 3 slowest models (SVM, HistGB, LightGBM).
REM Reuses saved landmarks. Old model in runs\isl_v1 is untouched. KEEP THIS WINDOW OPEN.
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe ( echo Run run_training.bat once first. & pause & exit /b 1 )
if not exist runs\isl_v2\landmark_cache (
  echo Copying saved landmarks from isl_v1...
  xcopy /E /I /Q runs\isl_v1\landmark_cache runs\isl_v2\landmark_cache >nul
)
echo Started %time%. Training v2 fast (variants E, F, A; models logreg, knn, random forest, extra trees)...
echo Progress is written to runs_log_v2.txt - do not close this window.
".venv\Scripts\python.exe" -W ignore -u train_isl_video.py --zip "..\ISL_ds1.zip" --out runs\isl_v2 --variants E,F,A --models logreg,knn_pca,random_forest,extra_trees > runs_log_v2.txt 2>&1
set ERR=%errorlevel%
findstr /V /C:"inference_feedback" /C:"feedback tensors" runs_log_v2.txt
echo Finished %time%
if not "%ERR%"=="0" ( echo. & echo TRAINING FAILED - tell me and I will read runs_log_v2.txt & pause & exit /b 1 )
echo.
echo Done. New model: %~dp0runs\isl_v2\best_model.joblib   (old model untouched in runs\isl_v1)
pause

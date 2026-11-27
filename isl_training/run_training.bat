@echo off
REM SignSpeak ISL training. Requires Python 3.11 (do not use 3.13).
cd /d "%~dp0"

if not exist .venv\Scripts\python.exe (
  echo [1/4] Creating Python 3.11 virtual environment...
  py -3.11 -m venv .venv
  if errorlevel 1 ( echo ERROR: Python 3.11 not found via "py -3.11". & pause & exit /b 1 )
)
call .venv\Scripts\activate

echo [2/4] Installing dependencies...
python -m pip install --upgrade pip
pip install -r requirements.txt
if errorlevel 1 ( echo ERROR: dependency install failed. & pause & exit /b 1 )

echo [3/4] Verifying imports...
python -c "import sys; assert sys.version_info[:2]==(3,11), sys.version; import cv2, mediapipe, numpy, sklearn, lightgbm, optuna, pandas, joblib; print('Python', sys.version.split()[0]); print('OpenCV', cv2.__version__); print('MediaPipe', mediapipe.__version__); print('NumPy', numpy.__version__); print('scikit-learn', sklearn.__version__); print('LightGBM', lightgbm.__version__); print('Optuna', optuna.__version__); print('mp.solutions.holistic OK' if hasattr(mediapipe.solutions,'holistic') else 'MISSING holistic')" > verify_imports.txt 2>&1
type verify_imports.txt
if errorlevel 1 ( echo ERROR: import check failed, see verify_imports.txt & pause & exit /b 1 )

echo [4/4] Training (progress is shown live and saved to runs_log.txt)...
if not exist runs mkdir runs
powershell -NoProfile -Command "& '.venv\Scripts\python.exe' -u train_isl_video.py --zip '..\ISL_ds1.zip' --out 'runs\isl_v1' 2>&1 | Tee-Object -FilePath 'runs_log.txt'; exit $LASTEXITCODE"
if errorlevel 1 ( echo. & echo TRAINING FAILED - send me runs_log.txt & pause & exit /b 1 )

echo.
echo Training finished. Model and reports: %~dp0runs\isl_v1
pause

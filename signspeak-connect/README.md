# SignSpeak Connect

Real-time Indian Sign Language (ISL) → English and Kannada text and speech.

```
signspeak-connect/
├── frontend/   React 18 + Vite. Landing page (Three.js) and live translator (MediaPipe in the browser)
├── backend/    FastAPI. Sign classifier, sentence formation, EN/KN output, history (SQLite)
├── ml/         Record your own ISL landmark data and train the classifier
└── docs/       ARCHITECTURE.md
```

## Video ISL model (8 signs, trained on ISL_ds1)
`isl_training/train_isl_video.py` trains a clip-level model (Extra Trees on MediaPipe Holistic
pose + hand landmarks) for LOUD, QUIET, HAPPY, SAD, BEAUTIFUL, UGLY, DEAF, BLIND.
Measured on 15 held-out clips: 15/15 (95% CI 80–100%), but the split could not keep recording
sessions apart, so expect lower accuracy on new signers/cameras.

To use it in the app:
```
copy ..\isl_training\runs\isl_v1\best_model.joblib backend\models\isl_video_model.joblib
```
(or set `VIDEO_MODEL_PATH`). scikit-learn must be **1.9.1** (the training version).
When loaded, the translator switches to video mode automatically: it tracks body + hands in the
browser, captures one sign per hands-up period (max 2.5 s), and calls `POST /api/predict_sequence`.
Sign one word at a time: raise hands, sign, lower hands.

## Frame model (optional)
No trained ISL model ships with this project. Until you train one, the translator shows
**ISL model: Not loaded** and recognises nothing. Camera, hand tracking, landmarks, sentence
formation, translation, speech and history all work without it.

## Requirements
- Python 3.10–3.12 (MediaPipe for Python does not support every newer version)
- Node.js 18+
- A webcam, and Chrome or Edge (best support for MediaPipe and speech)

## 1. Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-dev.txt
copy .env.example .env           # optional (macOS/Linux: cp)
uvicorn app.main:app --reload --port 8000
```
Check http://127.0.0.1:8000/api/health

## 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. The translator is at http://localhost:5173/#/translator.
In development, Vite forwards `/api` to the backend on port 8000.

## 3. Train your ISL model
```bash
pip install -r ml/requirements.txt
python ml/collect_landmarks.py --labels HELLO THANK_YOU I NEED WATER HELP
#   1–9 = pick a sign, SPACE = start/stop recording, Q = quit
#   Aim for 200+ samples per sign, from several people, distances and lighting
python ml/train.py              # or: python ml/train.py --model mlp
```
This writes `backend/models/isl_model.joblib` and prints held-out accuracy. Then click
**Reload model** in the translator (or restart the backend).

Labels must match keys in `backend/data/vocabulary.json`. Add new signs and phrases there.
**Have a native speaker check the Kannada text before real use.**

## Tests
```bash
cd backend && pytest
cd frontend && npm test && npm run lint && npm run build
```

## API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Backend, model status, labels, confidence threshold |
| POST | `/api/model/reload` | Reload model file |
| POST | `/api/predict` | `{hands:[{handedness, landmarks:[[x,y,z]×21]}], aspect}` → `{label, confidence, hands_detected}`; returns 503 if no model |
| POST | `/api/predict_sequence` | `{frames:[{pose:[[x,y,z]×25], left:[[x,y,z]×21]|null, right:…}], aspect}` → `{label, confidence, top, frames, hand_frames}`; 503 if no video model |
| POST | `/api/compose` | `{signs:[...]}` → `{english, kannada, method, untranslated}` |
| GET/POST/DELETE | `/api/history`, `/api/history/{id}` | Saved translations |

## Environment variables (backend/.env)
`MODEL_PATH`, `CONFIDENCE_THRESHOLD` (default 0.6), `FRONTEND_ORIGINS`, `HISTORY_DB`, `VOCAB_PATH`.
Frontend: `VITE_API_URL` (leave empty in development). No secrets are needed.

## Known limitations
- Recognition is per-frame on hand shape (static signs). Signs that depend on movement over time need a sequence model (e.g. an LSTM on landmark windows). The feature code is ready for that, but it isn't built.
- MediaPipe's WASM files and hand model load from Google/jsDelivr on first use, so an internet connection is needed.
- Kannada speech needs a Kannada voice on the device; if none is installed, the text is still shown and you get a message.
- The 3D hand is built from code (no external model), so there is no asset licence to track. It can be swapped for a realistic GLB later.
- Accuracy depends entirely on your training data. Don't quote a number unless `ml/train.py` measured it on a different person or session.

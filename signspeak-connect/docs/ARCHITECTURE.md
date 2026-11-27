# Architecture

```
Browser                                                     Backend (FastAPI)
camera ─► <video> ─► MediaPipe HandLandmarker (WASM/GPU)
                       │ 21×3 points per hand (≤2 hands)
                       ├─► LandmarkOverlay (draws the real points)
                       └─► POST /api/predict  (≤1 request in flight, ~8/s) ─► features.build_features → 126 floats
                                                                              └► Recognizer (scikit-learn, joblib) → label, probability
                       ◄─ {label, confidence} ───────────────────────────────┘
                     stabilizer (N agreeing frames ≥ threshold) → committed sign
                     POST /api/compose {signs} ─────────────────────────────► language.compose (phrases → word by word)
                       ◄─ {english, kannada, method, untranslated}
                     Web Speech API (on button press)          POST /api/history → SQLite
```

## Why these choices
- **Landmarks in the browser, classifier on the server:** video never leaves the device, requests are tiny, and the Python model trained with `ml/train.py` is used as-is.
- **Single feature function** (`backend/app/features.py`) is imported by the collector, the trainer and the API, so training and inference can't drift apart. `FEATURE_VERSION` guards against stale models.
- **No invented output:** without a model `/api/predict` returns 503 and the UI says "Not loaded". Confidence is shown only when the model provides `predict_proba`.
- **Decorative vs real:** the landing page's landmarks and "HELLO" particles are labelled demonstrations. The translator page loads no Three.js at all, so the camera and tracker get the GPU.

## Frontend map
- `pages/Landing.jsx`: hero, six-chapter story, technology, features, about
- `components/landing/sceneEngine.js`: Three.js hand, shader background, particles (lazy-loaded, disposed on leave)
- `pages/Translator.jsx`: workspace that wires the hooks together
- `hooks/useCamera`, `useHandTracker`, `useRecognition`, `useBackend`, `useSettings`
- `lib/api.js` (timeouts, errors), `lib/stabilizer.js`, `lib/speech.js`

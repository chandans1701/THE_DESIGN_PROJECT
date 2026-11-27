# Model folder
`ml/train.py` writes `isl_model.joblib` here. The API loads it on startup (or via `POST /api/model/reload`).
No model ships with the project: the app shows **Model not loaded** until you train one.

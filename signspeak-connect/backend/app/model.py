"""Loads the trained ISL classifier (created by ml/train.py). Never invents output:
if no model file exists the API reports model_loaded=false and refuses to predict."""
import os
import threading
from pathlib import Path

from .features import FEATURE_SIZE, FEATURE_VERSION

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "models" / "isl_model.joblib"


class Recognizer:
    def __init__(self, path=None):
        self.path = Path(path or os.getenv("MODEL_PATH") or DEFAULT_PATH)
        self.model = None
        self.labels = []
        self.error = None
        self._lock = threading.Lock()
        self.load()

    def load(self):
        self.model, self.labels = None, []
        if not self.path.exists():
            self.error = f"No model file at {self.path.name}. Record data and run ml/train.py."
            return
        try:
            import joblib
            bundle = joblib.load(self.path)
            if bundle.get("feature_version") != FEATURE_VERSION:
                raise ValueError("model was trained with a different feature version; retrain it")
            if bundle.get("feature_size") != FEATURE_SIZE:
                raise ValueError("model feature size does not match")
            self.model = bundle["model"]
            self.labels = [str(c) for c in bundle["labels"]]
            self.error = None
        except Exception as exc:  # report, never crash the API
            self.model = None
            self.error = f"Could not load model: {exc}"

    @property
    def ready(self):
        return self.model is not None

    def predict(self, features):
        """Returns (label, confidence). confidence is None when the model has no
        probability output, so the UI never shows a made-up number."""
        if not self.ready:
            raise RuntimeError(self.error or "model not loaded")
        import numpy as np
        X = np.asarray([features], dtype=np.float32)
        with self._lock:
            if hasattr(self.model, "predict_proba"):
                probs = self.model.predict_proba(X)[0]
                i = int(probs.argmax())
                return str(self.model.classes_[i]), float(probs[i])
            return str(self.model.predict(X)[0]), None

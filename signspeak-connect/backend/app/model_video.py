"""Clip-level ISL model trained by isl_training/train_isl_video.py (best_model.joblib).
Input: a ~2.5 s window of per-frame landmarks (25 pose + left/right hand x 21 points),
in the same layout MediaPipe Holistic produced during training. Nothing is invented:
without a model file the API reports video_model_loaded=false and refuses to predict."""
import os
import threading
import warnings
from pathlib import Path

import numpy as np

from .sequence_features import SUPPORTED_FEATURE_VERSIONS, N_POSE, FeatCfg, normalise, trim_idle, video_features

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "models" / "isl_video_model.joblib"
MIN_FRAMES = 8


def frames_to_record(frames, aspect):
    """frames: [{"pose": [[x,y,z]*>=25] | None, "left": [[x,y,z]*21] | None, "right": ...}]
    -> dict shaped like the training extractor output (NaN where a part was not detected).
    "left"/"right" are the SIGNER's hands (Holistic convention), not the screen side."""
    F = len(frames)
    pose = np.full((F, N_POSE, 3), np.nan, dtype=np.float32)
    lh = np.full((F, 21, 3), np.nan, dtype=np.float32)
    rh = np.full((F, 21, 3), np.nan, dtype=np.float32)
    for i, fr in enumerate(frames):
        if fr.get("pose"):
            pose[i] = np.asarray(fr["pose"], dtype=np.float32)[:N_POSE, :3]
        if fr.get("left"):
            lh[i] = np.asarray(fr["left"], dtype=np.float32)[:21, :3]
        if fr.get("right"):
            rh[i] = np.asarray(fr["right"], dtype=np.float32)[:21, :3]
    return {"pose": pose, "lh": lh, "rh": rh, "aspect": np.float32(aspect)}


class VideoRecognizer:
    def __init__(self, path=None):
        self.path = Path(path or os.getenv("VIDEO_MODEL_PATH") or DEFAULT_PATH)
        self.window_s = float(os.getenv("VIDEO_WINDOW_S", "2.5"))
        self.model, self.labels, self.cfg, self.error, self.info = None, [], None, None, {}
        self._lock = threading.Lock()
        self.load()

    def load(self):
        self.model, self.labels, self.cfg = None, [], None
        if not self.path.exists():
            self.error = f"No video model at {self.path}. Copy isl_training/runs/isl_v1/best_model.joblib there."
            return
        try:
            import joblib
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                bundle = joblib.load(self.path)
            if bundle.get("feature_version") not in SUPPORTED_FEATURE_VERSIONS:
                raise ValueError(f"unsupported model feature version {bundle.get('feature_version')!r}")
            self.cfg = FeatCfg(**bundle["feature_config"])
            self.model = bundle["model"]
            self.labels = [str(c) for c in bundle["labels"]]
            self.info = {"trained_at": bundle.get("trained_at"), "feature_variant": self.cfg.name,
                         "estimator": type(self.model).__name__,
                         "feature_version": bundle.get("feature_version")}
            ver = [str(c.message) for c in caught if "version" in str(c.message).lower()]
            self.error = ("Loaded, but scikit-learn version differs from training: " + ver[0][:160]) if ver else None
        except Exception as exc:
            self.model = None
            self.error = f"Could not load video model: {exc}"

    @property
    def ready(self):
        return self.model is not None

    def predict(self, frames, aspect):
        """Returns dict(label, confidence, top, frames, hand_frames). confidence is the
        model's real predict_proba value (share of trees voting), never a made-up number."""
        if not self.ready:
            raise RuntimeError(self.error or "video model not loaded")
        rec = frames_to_record(frames, aspect)
        hand_frames = int(np.sum(np.isfinite(rec["lh"][:, 0, 0]) | np.isfinite(rec["rh"][:, 0, 0])))
        base = {"frames": len(frames), "hand_frames": hand_frames}
        if len(frames) < MIN_FRAMES or hand_frames == 0:
            return {**base, "label": None, "confidence": None, "top": []}
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            X, pres = normalise(rec)
            if self.cfg.trim:
                X, pres = trim_idle(X, pres)
            f = video_features(X, pres, self.cfg)[None]
        with self._lock:
            if hasattr(self.model, "predict_proba"):
                p = self.model.predict_proba(f)[0]
                order = np.argsort(p)[::-1][:3]
                top = [{"label": str(self.model.classes_[i]), "prob": float(p[i])} for i in order]
                return {**base, "label": top[0]["label"], "confidence": top[0]["prob"], "top": top}
            return {**base, "label": str(self.model.predict(f)[0]), "confidence": None, "top": []}

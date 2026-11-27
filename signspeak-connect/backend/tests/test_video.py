import numpy as np
import pytest

from app.model_video import VideoRecognizer, frames_to_record

POSE = [[0.5 + 0.01 * i, 0.3 + 0.02 * i, 0.0] for i in range(25)]
HAND = [[0.55 + 0.005 * i, 0.6 - 0.01 * i, 0.0] for i in range(21)]


def test_frames_to_record_shapes_and_nan():
    r = frames_to_record([{"pose": POSE, "left": HAND, "right": None}] * 10, 1.78)
    assert r["pose"].shape == (10, 25, 3) and r["lh"].shape == (10, 21, 3)
    assert np.isnan(r["rh"]).all() and np.isfinite(r["lh"]).all()


def test_missing_model_reports_error(tmp_path):
    v = VideoRecognizer(tmp_path / "none.joblib")
    assert not v.ready and "No video model" in v.error
    with pytest.raises(RuntimeError):
        v.predict([{"pose": POSE, "left": HAND}] * 20, 1.0)


def test_real_model_if_installed():
    v = VideoRecognizer()
    if not v.ready:
        pytest.skip("copy isl_training/runs/isl_v1/best_model.joblib to backend/models/isl_video_model.joblib")
    out = v.predict([{"pose": POSE, "left": HAND, "right": None}] * 40, 1.78)
    assert out["label"] in v.labels and 0.0 <= out["confidence"] <= 1.0
    assert v.predict([{"pose": POSE}] * 40, 1.78)["label"] is None  # no hands -> no prediction

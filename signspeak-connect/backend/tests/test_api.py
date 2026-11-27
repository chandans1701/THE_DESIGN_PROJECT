import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
from fastapi.testclient import TestClient  # noqa: E402

from app import main  # noqa: E402
from app.history import History  # noqa: E402

main.history = History(":memory:")
client = TestClient(main.app)
HAND = [[0.5 + 0.01 * i, 0.8 - 0.02 * i, 0.0] for i in range(21)]


def test_health_reports_real_model_state():
    r = client.get("/api/health").json()
    assert r["model_loaded"] == main.recognizer.ready


def test_predict_no_hands():
    assert client.post("/api/predict", json={"hands": []}).json()["label"] is None


def test_predict_without_model_is_503_not_fake():
    if main.recognizer.ready:
        pytest.skip("a model is installed")
    r = client.post("/api/predict", json={"hands": [{"handedness": "Right", "landmarks": HAND}]})
    assert r.status_code == 503


def test_predict_validates_shape():
    r = client.post("/api/predict", json={"hands": [{"landmarks": HAND[:5]}]})
    assert r.status_code == 422


def test_compose_and_history():
    c = client.post("/api/compose", json={"signs": ["HELLO"]}).json()
    assert c["english"] == "Hello."
    r = client.post("/api/history", json={"signs": c["signs"], "english": c["english"], "kannada": c["kannada"], "language": "en"})
    assert r.status_code == 201
    item_id = r.json()["id"]
    assert client.delete(f"/api/history/{item_id}").status_code == 200
    assert client.delete(f"/api/history/{item_id}").status_code == 404

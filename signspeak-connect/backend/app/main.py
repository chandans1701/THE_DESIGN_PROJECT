"""SignSpeak Connect API (FastAPI).
Run: uvicorn app.main:app --reload --port 8000   (from the backend/ folder)"""
import os
from pathlib import Path
from typing import List, Literal, Optional

try:  # load backend/.env (GEMINI_API_KEY etc.) before anything reads the environment
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:
    pass

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .features import FEATURE_VERSION, N_POINTS, build_features
from .history import History
from .language import Vocabulary, compose
from .model import Recognizer
from .model_video import VideoRecognizer
from .sentence import SentenceBuilder

CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.6"))
# 63-class Extra Trees probabilities are spread out, so the clip model needs a lower bar
VIDEO_CONFIDENCE_THRESHOLD = float(os.getenv("VIDEO_CONFIDENCE_THRESHOLD", "0.25"))
origins = [o.strip() for o in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]

app = FastAPI(title="SignSpeak Connect API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type"])

recognizer = Recognizer()
video_recognizer = VideoRecognizer()
vocab = Vocabulary()
history = History()
sentence_builder = SentenceBuilder(vocab)


class Hand(BaseModel):
    handedness: Optional[str] = None
    landmarks: List[List[float]] = Field(..., min_length=N_POINTS, max_length=N_POINTS)


class PredictRequest(BaseModel):
    hands: List[Hand] = Field(default_factory=list, max_length=2)
    aspect: float = Field(1.0, gt=0.1, lt=10)


class Frame(BaseModel):
    pose: Optional[List[List[float]]] = Field(None, min_length=25, max_length=33)
    left: Optional[List[List[float]]] = Field(None, min_length=21, max_length=21)
    right: Optional[List[List[float]]] = Field(None, min_length=21, max_length=21)


class SequenceRequest(BaseModel):
    frames: List[Frame] = Field(..., min_length=1, max_length=300)
    aspect: float = Field(1.0, gt=0.1, lt=10)


class ComposeRequest(BaseModel):
    signs: List[str] = Field(default_factory=list, max_length=200)


class SentenceRequest(BaseModel):
    signs: List[str] = Field(default_factory=list, max_length=50)


class HistoryCreate(BaseModel):
    signs: List[str] = Field(default_factory=list, max_length=200)
    english: str = Field("", max_length=5000)
    kannada: str = Field("", max_length=5000)
    language: Literal["en", "kn"] = "en"


@app.get("/api/health")
def health():
    return {"status": "ok", "model_loaded": recognizer.ready, "model_error": recognizer.error,
            "labels": recognizer.labels, "feature_version": FEATURE_VERSION,
            "confidence_threshold": CONFIDENCE_THRESHOLD,
            "video_model_loaded": video_recognizer.ready, "video_model_error": video_recognizer.error,
            "video_labels": video_recognizer.labels, "video_window_s": video_recognizer.window_s,
            "video_model_info": video_recognizer.info,
            "sentence_ai_configured": sentence_builder.ai_configured,
            "video_confidence_threshold": VIDEO_CONFIDENCE_THRESHOLD}


@app.post("/api/model/reload")
def reload_model():
    recognizer.load()
    video_recognizer.load()
    return health()


@app.post("/api/predict")
def predict(req: PredictRequest):
    if not req.hands:
        return {"label": None, "confidence": None, "hands_detected": 0}
    if not recognizer.ready:
        raise HTTPException(503, detail=recognizer.error or "model not loaded")
    try:
        feats = build_features([h.model_dump() for h in req.hands], req.aspect)
    except ValueError as exc:
        raise HTTPException(422, detail=str(exc))
    label, conf = recognizer.predict(feats)
    return {"label": label, "confidence": conf, "hands_detected": len(req.hands)}


@app.post("/api/predict_sequence")
def predict_sequence(req: SequenceRequest):
    if not video_recognizer.ready:
        raise HTTPException(503, detail=video_recognizer.error or "video model not loaded")
    for fr in req.frames:
        for part in (fr.pose, fr.left, fr.right):
            if part is not None and any(len(p) < 3 for p in part):
                raise HTTPException(422, detail="each landmark needs x, y, z")
    try:
        return video_recognizer.predict([f.model_dump() for f in req.frames], req.aspect)
    except ValueError as exc:
        raise HTTPException(422, detail=str(exc))


@app.post("/api/sentence")
def build_sentence(req: SentenceRequest):
    """Ordered ISL glosses -> natural English sentence + Kannada translation.
    mode = "ai" (Gemini) or "fallback" (offline rules from vocabulary.json). Never fails."""
    signs = [s for s in req.signs if isinstance(s, str) and 0 < len(s.strip()) <= 40]
    return sentence_builder.build(signs)


@app.post("/api/compose")
def compose_sentence(req: ComposeRequest):
    return compose(req.signs, vocab)


@app.get("/api/vocabulary")
def vocabulary():
    return {"signs": vocab.signs, "phrases": vocab.phrases}


@app.get("/api/history")
def list_history(limit: int = 100):
    return {"items": history.list(max(1, min(limit, 500)))}


@app.post("/api/history", status_code=201)
def add_history(item: HistoryCreate):
    if not (item.english.strip() or item.kannada.strip()):
        raise HTTPException(422, detail="nothing to save")
    return history.add(item.signs, item.english, item.kannada, item.language)


@app.delete("/api/history/{item_id}")
def delete_history(item_id: int):
    if not history.delete(item_id):
        raise HTTPException(404, detail="not found")
    return {"deleted": item_id}


@app.delete("/api/history")
def clear_history():
    history.clear()
    return {"cleared": True}

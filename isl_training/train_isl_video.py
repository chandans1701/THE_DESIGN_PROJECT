#!/usr/bin/env python
"""
SignSpeak Connect - ISL video sign classifier: end-to-end training pipeline.

Expected data: a zip of videos laid out as  <Category>/<N. Sign>/[Extra/]<clip>.MOV
(e.g. "Adjectives/1. loud/MVI_5177.MOV"). Label = folder name without the number.

Pipeline
  1. Index + EDA: counts per class, imbalance, durations, fps, exact duplicates (MD5)
  2. Leakage-safe split at VIDEO level, done before anything is fitted:
     stratified ~70/15/15. By default clips are grouped into recording sessions
     (consecutive file numbers in the same class, e.g. MVI_5177-5179) and a whole
     session goes to one split, so near-identical takes can't sit in train and test.
  3. MediaPipe Holistic landmarks per frame (upper-body pose + both hands), cached.
  4. Deterministic per-video normalisation (shoulder-centred, shoulder-width scaled,
     plus wrist-relative hand shape), idle-frame trimming, time resampling,
     interpolation of missing hands. No fitted parameters -> no leakage.
  5. Train-only augmentation in landmark space (rotation, scale, jitter, time crop
     and warp), also used to balance classes. Applied only to the training part of
     each CV fold, never to validation or test.
  6. Model zoo (LogReg, RBF-SVM, kNN, RandomForest, ExtraTrees, HistGradientBoosting,
     LightGBM if installed) tuned with Optuna (seeded random search if Optuna is
     missing) using stratified (group) k-fold CV on the training set.
  7. Refinement loop over feature variants + soft-voting ensemble of the top models,
     selected using CV and the validation set only. Stops early once both > 97%.
  8. Final fit on train+val, ONE evaluation on the untouched test set.
  9. Saves best_model.joblib and full reports.

Usage
  python train_isl_video.py --zip "C:\\path\\ISL_ds1.zip" --out runs\\isl_v1
  python train_isl_video.py --predict clip.mov --model runs\\isl_v1\\best_model.joblib
"""
import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
import time
import warnings
import zipfile
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42
TARGET = 0.97
VIDEO_EXT = (".mov", ".mp4", ".avi", ".mkv", ".m4v", ".webm")
FEATURE_VERSION = "isl-video-v2"  # v2 = v1 + optional face/hand-shape/timing features
SUPPORTED_FEATURE_VERSIONS = ("isl-video-v1", "isl-video-v2")
FPS = 25.0  # training clips are 25 fps and frames are kept 1:1 (step=1); the app samples at 25 fps too
N_POSE = 25  # MediaPipe pose points 0-24 = face + upper body (no legs)

warnings.filterwarnings("ignore", category=RuntimeWarning)
warnings.filterwarnings("ignore", category=UserWarning)


def set_seed(seed=SEED):
    import random
    random.seed(seed)
    np.random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)


def log(msg=""):
    print(msg, flush=True)


# ----------------------------------------------------------------------------------
# 1. Index + grouping
# ----------------------------------------------------------------------------------
def label_from_parts(folders):
    for p in reversed(folders):
        if p.strip().lower() in {"extra", "extras"}:
            continue
        m = re.match(r"^\s*\d+\s*[.)_-]\s*(.+?)\s*$", p)
        name = m.group(1) if m else p
        return re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_").upper()
    return "UNKNOWN"


def index_zip(zip_paths):
    """Indexes one or more dataset zips. Each row remembers which zip it came from."""
    if isinstance(zip_paths, (str, Path)):
        zip_paths = [zip_paths]
    rows = []
    for zip_path in zip_paths:
        rows += _index_one_zip(str(zip_path))
    if not rows:
        sys.exit("No video files found in the zip(s).")
    df = pd.DataFrame(rows).sort_values(["zip", "member"]).reset_index(drop=True)
    dupe = df.duplicated("member", keep=False)
    if dupe.any():  # same path inside two zips: make the cache key unique
        df.loc[dupe, "member"] = df.loc[dupe, "zip_name"] + "::" + df.loc[dupe, "member"]
    return df


def _index_one_zip(zip_path):
    rows = []
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            if info.is_dir() or not info.filename.lower().endswith(VIDEO_EXT):
                continue
            parts = info.filename.replace("\\", "/").split("/")
            folders = [p for p in parts[:-1] if p]
            rows.append({
                "zip": zip_path, "zip_name": Path(zip_path).stem, "inner": info.filename,
                "member": info.filename, "file": parts[-1],
                "category": folders[0] if folders else "",
                "label": label_from_parts(folders) if folders else "UNKNOWN",
                "is_extra": any(f.lower().startswith("extra") for f in folders),
                "bytes": info.file_size,
            })
    return rows


def session_groups(df, max_gap=1):
    """Consecutive clip numbers within a class = one recording session."""
    g = np.empty(len(df), dtype=object)
    for lab, sub in df.groupby("label"):
        nums = pd.to_numeric(sub["file"].str.extract(r"(\d+)")[0], errors="coerce")
        order = nums.sort_values(na_position="last")
        gid, prev = 0, None
        for i, n in order.items():
            if prev is None or pd.isna(n) or pd.isna(prev) or n - prev > max_gap:
                gid += 1
            g[i] = f"{lab}#{gid}"
            prev = n
    return g


# ----------------------------------------------------------------------------------
# 2. Landmark extraction (MediaPipe Holistic)
# ----------------------------------------------------------------------------------
def _lm_array(landmarks, n):
    a = np.full((n, 3), np.nan, dtype=np.float32)
    if landmarks is not None:
        for i, p in enumerate(list(landmarks.landmark)[:n]):
            a[i] = (p.x, p.y, p.z)
    return a


def extract_video(path, max_frames=64, width=640):
    import cv2
    import mediapipe as mp

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise RuntimeError(f"cannot open {path}")
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
    step = max(1, n // max_frames) if n > 0 else 1
    pose, lh, rh, aspect, i = [], [], [], 1.0, 0
    with mp.solutions.holistic.Holistic(static_image_mode=False, model_complexity=1, smooth_landmarks=True,
                                        min_detection_confidence=0.5, min_tracking_confidence=0.5) as hol:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if i % step == 0:
                h, w = frame.shape[:2]
                if w > width:
                    frame = cv2.resize(frame, (width, int(round(h * width / w))))
                    h, w = frame.shape[:2]
                aspect = w / h
                res = hol.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                pose.append(_lm_array(res.pose_landmarks, N_POSE))
                lh.append(_lm_array(res.left_hand_landmarks, 21))
                rh.append(_lm_array(res.right_hand_landmarks, 21))
            i += 1
    cap.release()
    if not pose:
        raise RuntimeError(f"no frames decoded from {path}")
    total = n or i
    return {"pose": np.stack(pose), "lh": np.stack(lh), "rh": np.stack(rh), "aspect": np.float32(aspect),
            "n_frames": np.int32(total), "fps": np.float32(fps),
            "duration": np.float32(total / fps if fps else np.nan)}


def extract_all(df, _zip_unused, cache_dir, max_frames):
    """Extracts landmarks for every clip (cached). Returns records + per-clip metadata."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    recs, meta = [None] * len(df), []
    t0 = time.time()
    zips = {p: zipfile.ZipFile(p) for p in df["zip"].unique()}
    with tempfile.TemporaryDirectory() as tmp:
        for k, row in df.iterrows():
            z = zips[row.zip]
            key = hashlib.sha1(row.member.encode("utf-8")).hexdigest()[:16]
            npz = cache_dir / f"{key}_{max_frames}.npz"
            err = ""
            if npz.exists():
                d = dict(np.load(npz, allow_pickle=False))
            else:
                data = z.read(row.inner)
                md5 = hashlib.md5(data).hexdigest()
                tmpf = Path(tmp) / ("clip" + Path(row.file).suffix.lower())
                tmpf.write_bytes(data)
                try:
                    d = extract_video(tmpf, max_frames)
                    d["md5"] = np.array(md5)
                    np.savez_compressed(npz, **d)
                except Exception as e:  # keep going, report later
                    d, err = {"md5": np.array(md5)}, str(e)
                finally:
                    tmpf.unlink(missing_ok=True)
            ok = "pose" in d
            if ok:
                recs[k] = d
            hand_rate = float(np.mean(np.isfinite(d["lh"][:, 0, 0]) | np.isfinite(d["rh"][:, 0, 0]))) if ok else np.nan
            meta.append({"md5": str(d["md5"]), "ok": ok, "error": err,
                         "frames_used": int(d["pose"].shape[0]) if ok else 0,
                         "n_frames": int(d.get("n_frames", 0)) if ok else 0,
                         "fps": float(d.get("fps", np.nan)) if ok else np.nan,
                         "duration_s": float(d.get("duration", np.nan)) if ok else np.nan,
                         "hand_detect_rate": hand_rate})
            if err:
                log(f"  FAILED: {row.zip_name}/{row.inner}: {err}")
            if (k + 1) % 10 == 0 or k + 1 == len(df):
                log(f"  landmarks: {k + 1}/{len(df)} clips  ({time.time() - t0:.0f}s)")
    for zz in zips.values():
        zz.close()
    return recs, pd.DataFrame(meta)


# ----------------------------------------------------------------------------------
# 3. Normalisation, augmentation, features
# ----------------------------------------------------------------------------------
# Column layout of the per-frame vector (302 values)
BLOCKS = {"pose": (0, 25, 2), "lh": (50, 21, 3), "rh": (113, 21, 3), "lhs": (176, 21, 3), "rhs": (239, 21, 3)}
N_COLS = 302


def xy_cols(name):
    start, n, d = BLOCKS[name]
    xs = start + np.arange(n) * d
    return xs, xs + 1


def interp_nan(a):
    a = a.copy()
    t = np.arange(a.shape[0])
    for j in range(a.shape[1]):
        col = a[:, j]
        ok = np.isfinite(col)
        if ok.all():
            continue
        a[:, j] = np.interp(t, t[ok], col[ok]) if ok.any() else 0.0
    return a


def normalise(rec):
    """Raw landmarks -> (frames x 302) body-relative + hand-shape matrix, and hand presence."""
    asp = float(rec["aspect"])
    pose, lh, rh = (rec[k].astype(np.float32).copy() for k in ("pose", "lh", "rh"))
    for a in (pose, lh, rh):
        a[..., 0] *= asp
        a[..., 2] *= asp
    ls, rs = pose[:, 11, :2], pose[:, 12, :2]
    c = np.nanmedian((ls + rs) / 2, axis=0)
    w = np.nanmedian(np.linalg.norm(ls - rs, axis=1))
    if not (np.all(np.isfinite(c)) and np.isfinite(w) and w > 1e-6):
        c, w = np.array([asp / 2, 0.5], dtype=np.float32), 0.3  # no body found

    def body_rel(a):
        out = a.copy()
        out[..., :2] = (a[..., :2] - c) / w
        out[..., 2] = a[..., 2] / w
        return out

    def shape(h):
        rel = h - h[:, :1]
        size = np.nanmax(np.linalg.norm(rel[..., :2], axis=2), axis=1)
        size = np.where(np.isfinite(size) & (size > 1e-6), size, 1.0)
        return rel / size[:, None, None]

    P, L, R = body_rel(pose)[..., :2], body_rel(lh), body_rel(rh)
    F = P.shape[0]
    X = np.concatenate([P.reshape(F, -1), L.reshape(F, -1), R.reshape(F, -1),
                        shape(L).reshape(F, -1), shape(R).reshape(F, -1)], axis=1)
    pres = np.stack([np.isfinite(lh[:, 0, 0]), np.isfinite(rh[:, 0, 0])], axis=1).astype(np.float32)
    return interp_nan(X).astype(np.float32), pres


def trim_idle(X, pres, margin=2):
    any_h = pres.max(axis=1) > 0
    if not any_h.any():
        return X, pres
    i0 = max(0, int(np.argmax(any_h)) - margin)
    i1 = min(len(any_h), len(any_h) - int(np.argmax(any_h[::-1])) + margin)
    return (X[i0:i1], pres[i0:i1]) if i1 - i0 >= 2 else (X, pres)


def resample(X, T):
    F = X.shape[0]
    if F == 1:
        return np.repeat(X, T, axis=0)
    pos = np.linspace(0, F - 1, T)
    i0 = np.floor(pos).astype(int)
    i1 = np.minimum(i0 + 1, F - 1)
    w = (pos - i0)[:, None]
    return X[i0] * (1 - w) + X[i1] * w


def _rot_scale(X, name, th, sc):
    xc, yc = xy_cols(name)
    x, y = X[:, xc].copy(), X[:, yc].copy()
    c, s = np.cos(th), np.sin(th)
    X[:, xc] = sc * (c * x - s * y)
    X[:, yc] = sc * (s * x + c * y)


def augment(X, pres, rng):
    """Label-preserving landmark augmentation (training data only)."""
    F = X.shape[0]
    if F >= 4:
        L_ = max(3, int(round(F * rng.uniform(0.85, 1.0))))
        s = int(rng.integers(0, F - L_ + 1))
        X, pres = X[s:s + L_], pres[s:s + L_]
        F = X.shape[0]
        warped = np.linspace(0, 1, F) ** rng.uniform(0.8, 1.25) * (F - 1)
        i0 = np.floor(warped).astype(int)
        i1 = np.minimum(i0 + 1, F - 1)
        w = (warped - i0)[:, None]
        X = X[i0] * (1 - w) + X[i1] * w
        pres = np.round(pres[i0] * (1 - w) + pres[i1] * w)
    X = X.copy()
    th, sc = np.deg2rad(rng.uniform(-8, 8)), rng.uniform(0.92, 1.08)
    for name in ("pose", "lh", "rh"):
        _rot_scale(X, name, th, sc)
    th2 = np.deg2rad(rng.uniform(-8, 8))
    for name in ("lhs", "rhs"):
        _rot_scale(X, name, th2, 1.0)
    X += (rng.normal(0, 0.008, X.shape) * (np.abs(X) > 0)).astype(np.float32)
    return X.astype(np.float32), pres


@dataclass(frozen=True)
class FeatCfg:
    name: str = "A_t32_k8_trim"
    T: int = 32
    keyframes: int = 8
    trim: bool = True
    use_shape: bool = True
    use_pose: bool = True
    extra: bool = False     # v2: add face-contact, finger-extension and timing features
    compact: bool = False   # v2: drop raw keyframes, keep summary stats (+ extra)


VARIANTS = [
    FeatCfg("E_t32_k8_trim_face", 32, 8, True, True, True, True, False),
    FeatCfg("F_compact_face", 32, 8, True, True, True, True, True),
    FeatCfg("A_t32_k8_trim", 32, 8, True, True, True),
    FeatCfg("B_t32_k12_trim", 32, 12, True, True, True),
    FeatCfg("C_t24_k6_notrim", 24, 6, False, True, True),
    FeatCfg("D_t32_k8_trim_handsonly", 32, 8, True, True, False),
]
VARIANT_BY_KEY = {v.name[0]: v for v in VARIANTS}

# hand blocks in the per-frame vector: (body-relative start, wrist-relative shape start, presence column)
_HANDS = ((50, 176, 0), (113, 239, 1))
_EXT_PAIRS = ((4, 2), (8, 5), (12, 9), (16, 13), (20, 17))  # (tip, base) for thumb..pinky
NEAR_FACE = 0.35  # shoulder-widths
N_HAND_EXTRA = 28


def _pt(X, start, j):
    return X[:, start + 3 * j: start + 3 * j + 2]


def face_hand_features(X, pres, fps=FPS):
    """Per hand (signer's left, then right), 28 numbers describing WHERE the hand touches the
    face, WHICH fingers are extended while it does, and FOR HOW LONG / IN WHAT ORDER.
    Built to separate signs like DEAF (ear -> mouth, brief) and QUIET (finger held on lips)."""
    F = X.shape[0]
    P = lambda i: X[:, 2 * i: 2 * i + 2]
    mouth, nose, ear_l, ear_r = (P(9) + P(10)) / 2, P(0), P(7), P(8)
    out = []
    for body, shape, pc in _HANDS:
        present = pres[:, pc] > 0.5
        if present.sum() < 2:
            out.append(np.zeros(N_HAND_EXTRA, np.float32))
            continue
        idx = np.where(present)[0]
        tip = _pt(X, body, 8)[idx]
        dm = np.linalg.norm(tip - mouth[idx], axis=1)
        de = np.minimum(np.linalg.norm(tip - ear_l[idx], axis=1), np.linalg.norm(tip - ear_r[idx], axis=1))
        dn = np.linalg.norm(tip - nose[idx], axis=1)
        near = (dm < NEAR_FACE) | (de < NEAR_FACE)
        sel = near if near.any() else np.ones_like(near)
        S = lambda j: X[idx, shape + 3 * j: shape + 3 * j + 2]
        ext = np.stack([np.linalg.norm(S(t), axis=1) / (np.linalg.norm(S(b), axis=1) + 1e-6) for t, b in _EXT_PAIRS], 1)
        f = []
        for e in ext.T:
            f += [np.median(e), np.median(e[sel]), e.max()]
        f.append(np.median((ext[sel, 1:] > 1.5).sum(1)))               # extended fingers near face
        f.append(np.median(np.linalg.norm(S(8) - S(12), axis=1)[sel]))  # index-middle spread
        f += [near.sum() / fps, near.mean()]                            # dwell time (s), share
        f += [dm.min(), de.min(), dn.min(), np.median(dm[sel])]
        t_m, t_e = idx[np.argmin(dm)], idx[np.argmin(de)]
        f += [(t_m - t_e) / max(F, 1), t_m / max(F, 1)]                  # ear->mouth order, timing
        path = np.linalg.norm(np.diff(tip[near], axis=0), axis=1).sum() if near.sum() > 1 else 0.0
        f += [path, np.median(tip[:, 1]), 1.0]
        out.append(np.nan_to_num(np.asarray(f, np.float32), nan=0.0, posinf=0.0, neginf=0.0))
    return np.concatenate(out)


def select_cols(cfg):
    cols = list(range(0, 50)) if cfg.use_pose else []
    cols += list(range(50, 176))
    if cfg.use_shape:
        cols += list(range(176, 302))
    return np.array(cols)


def video_features(X, pres, cfg):
    S = resample(X, cfg.T)[:, select_cols(cfg)]
    Pp = resample(pres, cfg.T)
    V = np.diff(S, axis=0)
    k = np.linspace(0, cfg.T - 1, cfg.keyframes).round().astype(int)
    parts = [] if cfg.compact else [S[k].ravel()]
    parts += [S.mean(0), S.std(0), S.min(0), S.max(0), np.abs(V).mean(0), V.std(0), Pp.mean(0)]
    if not cfg.compact:
        parts.append(Pp[k].ravel())
    if cfg.extra:
        parts.append(face_hand_features(X, pres))  # uses the real (un-resampled) frames for timing
    return np.concatenate(parts).astype(np.float32)


def prepare(norm, cfg):
    return [trim_idle(*n) if (n is not None and cfg.trim) else n for n in norm]


def make_set(prep, ids, y, cfg, n_aug, rng, balance=True):
    """Features for the given videos. n_aug>0 adds augmented copies (train only),
    with more copies for smaller classes so every class ends up roughly equal."""
    feats, labels, src = [], [], []
    counts = pd.Series(y[ids]).value_counts()
    target = counts.max() * (1 + n_aug)
    for i in ids:
        X, pr = prep[i]
        feats.append(video_features(X, pr, cfg))
        labels.append(y[i])
        src.append(i)
        reps = (int(round(target / counts[y[i]])) - 1 if balance else n_aug) if n_aug else 0
        for _ in range(reps):
            Xa, pa = augment(X, pr, rng)
            feats.append(video_features(Xa, pa, cfg))
            labels.append(y[i])
            src.append(i)
    return np.stack(feats), np.array(labels), np.array(src)


# ----------------------------------------------------------------------------------
# 4. Models + search
# ----------------------------------------------------------------------------------
def model_zoo():
    from sklearn.decomposition import PCA
    from sklearn.ensemble import ExtraTreesClassifier, HistGradientBoostingClassifier, RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    from sklearn.svm import SVC

    zoo = {
        "logreg": (lambda p: make_pipeline(StandardScaler(), LogisticRegression(
            C=p["C"], max_iter=5000, class_weight="balanced", random_state=SEED)),
            {"C": ("log", 1e-3, 10.0)}, False),
        "svm_rbf": (lambda p: make_pipeline(StandardScaler(), SVC(
            C=p["C"], gamma=p["gamma"], probability=True, class_weight="balanced", random_state=SEED)),
            {"C": ("log", 0.1, 300.0), "gamma": ("cat", ["scale", 1e-4, 3e-4, 1e-3])}, False),
        "knn_pca": (lambda p: make_pipeline(StandardScaler(), PCA(n_components=p["pca"], random_state=SEED),
                                            KNeighborsClassifier(n_neighbors=p["k"], weights="distance")),
                    {"k": ("int", 1, 7), "pca": ("cat", [16, 32, 64])}, False),
        "random_forest": (lambda p: RandomForestClassifier(
            n_estimators=p["n"], max_features=p["mf"], min_samples_leaf=p["leaf"],
            class_weight="balanced", n_jobs=-1, random_state=SEED),
            {"n": ("int", 300, 800), "mf": ("cat", ["sqrt", 0.05, 0.1]), "leaf": ("int", 1, 3)}, False),
        "extra_trees": (lambda p: ExtraTreesClassifier(
            n_estimators=p["n"], max_features=p["mf"], min_samples_leaf=p["leaf"],
            class_weight="balanced", n_jobs=-1, random_state=SEED),
            {"n": ("int", 400, 1000), "mf": ("cat", ["sqrt", 0.05, 0.1]), "leaf": ("int", 1, 3)}, False),
        "hist_gb": (lambda p: HistGradientBoostingClassifier(
            learning_rate=p["lr"], max_iter=p["it"], max_leaf_nodes=p["leaves"], l2_regularization=p["l2"],
            class_weight="balanced", random_state=SEED),
            {"lr": ("log", 0.03, 0.2), "it": ("int", 100, 300), "leaves": ("int", 8, 31), "l2": ("log", 1e-3, 1.0)}, True),
    }
    try:
        from lightgbm import LGBMClassifier
        zoo["lightgbm"] = (lambda p: LGBMClassifier(
            n_estimators=p["n"], learning_rate=p["lr"], num_leaves=p["leaves"], colsample_bytree=p["col"],
            subsample=0.8, subsample_freq=1, class_weight="balanced", random_state=SEED, verbose=-1),
            {"n": ("int", 150, 500), "lr": ("log", 0.02, 0.2), "leaves": ("int", 8, 31), "col": ("cat", [0.1, 0.2, 0.4])}, True)
    except ImportError:
        pass
    return zoo


def sample_params(space, trial=None, rng=None):
    p = {}
    for k, spec in space.items():
        kind, a = spec[0], spec[1:]
        if trial is not None:
            if kind == "log":
                p[k] = trial.suggest_float(k, a[0], a[1], log=True)
            elif kind == "int":
                p[k] = trial.suggest_int(k, a[0], a[1])
            else:
                p[k] = trial.suggest_categorical(k, a[0])
        else:
            if kind == "log":
                p[k] = float(np.exp(rng.uniform(np.log(a[0]), np.log(a[1]))))
            elif kind == "int":
                p[k] = int(rng.integers(a[0], a[1] + 1))
            else:
                p[k] = a[0][int(rng.integers(len(a[0])))]
    return p


def cv_score(make, folds):
    from sklearn.metrics import accuracy_score
    accs = []
    for Xtr, ytr, Xva, yva in folds:
        m = make()
        m.fit(Xtr, ytr)
        accs.append(accuracy_score(yva, m.predict(Xva)))
    return float(np.mean(accs)), float(np.std(accs))


def tune(name, build, space, folds, n_trials):
    results = []

    def objective(params):
        mean, std = cv_score(lambda: build(params), folds)
        results.append({"model": name, "params": params, "cv_mean": mean, "cv_std": std})
        return mean

    try:
        import optuna
        optuna.logging.set_verbosity(optuna.logging.WARNING)
        study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=SEED))
        study.optimize(lambda tr: objective(sample_params(space, trial=tr)), n_trials=n_trials)
    except ImportError:
        rng = np.random.default_rng(SEED)
        for _ in range(n_trials):
            objective(sample_params(space, rng=rng))
    return sorted(results, key=lambda r: (-r["cv_mean"], r["cv_std"]))


def make_estimator(cand, zoo):
    if cand["kind"] == "single":
        name, params = cand["members"][0]
        return zoo[name][0](params)
    from sklearn.ensemble import VotingClassifier
    return VotingClassifier([(f"{n}_{i}", zoo[n][0](p)) for i, (n, p) in enumerate(cand["members"])], voting="soft")


def splitter(k, grouped):
    from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold
    if grouped:
        return StratifiedGroupKFold(n_splits=k, shuffle=True, random_state=SEED)
    return StratifiedKFold(n_splits=k, shuffle=True, random_state=SEED)


def build_folds(prep, y, groups, train_ids, cfg, n_aug, k, grouped):
    folds = []
    sp = splitter(k, grouped)
    args = (train_ids, y[train_ids], groups[train_ids]) if grouped else (train_ids, y[train_ids])
    for f, (a, b) in enumerate(sp.split(*args)):
        rng = np.random.default_rng(SEED + 1000 * f)
        Xtr, ytr, _ = make_set(prep, train_ids[a], y, cfg, n_aug, rng)
        Xva, yva, _ = make_set(prep, train_ids[b], y, cfg, 0, rng)
        folds.append((Xtr, ytr, Xva, yva))
    return folds


def loso_eval(prep, y, groups, ids, cfg, cand, zoo, n_aug, max_folds=0):
    """Leave-one-recording-session-out on the given clips (never the test set).
    Each session is predicted by a model that has seen no clip from that session,
    which is the honest check for signs like DEAF vs QUIET."""
    pred = np.empty(len(ids), dtype=object)
    sessions = pd.unique(groups[ids])
    if max_folds and len(sessions) > max_folds:
        # Grouped version: every session is still held out once and predicted by a model that
        # never saw it; sessions are just held out several at a time (seeded, deterministic).
        order = np.random.default_rng(SEED).permutation(len(sessions))
        fold_of = {sessions[j]: k % max_folds for k, j in enumerate(order)}
        folds = [[s for s in sessions if fold_of[s] == f] for f in range(max_folds)]
    else:
        folds = [[s] for s in sessions]
    for s_i, fold in enumerate(folds):
        te_mask = np.isin(groups[ids], fold)
        tr_ids, te_ids = ids[~te_mask], ids[te_mask]
        rng = np.random.default_rng(SEED + 500 + s_i)
        Xtr, ytr, _ = make_set(prep, tr_ids, y, cfg, n_aug, rng)
        Xte, _, _ = make_set(prep, te_ids, y, cfg, 0, rng)
        m = make_estimator(cand, zoo)
        m.fit(Xtr, ytr)
        pred[te_mask] = m.predict(Xte)
    true = y[ids]
    return float((pred == true).mean()), true, pred, len(sessions), len(folds)


# ----------------------------------------------------------------------------------
# 5. Split + evaluation helpers
# ----------------------------------------------------------------------------------
def split_data(y, groups, grouped, test_frac=0.15, val_frac=0.15):
    idx = np.arange(len(y))
    n1 = int(round(1 / test_frac))
    sp1 = splitter(n1, grouped)
    rest, test = next(sp1.split(idx, y, groups) if grouped else sp1.split(idx, y))
    n2 = int(round((1 - test_frac) / val_frac))
    sp2 = splitter(n2, grouped)
    a, b = next(sp2.split(rest, y[rest], groups[rest]) if grouped else sp2.split(rest, y[rest]))
    return rest[a], rest[b], test


def wilson(acc, n, z=1.96):
    if n == 0:
        return (np.nan, np.nan)
    d = 1 + z * z / n
    c = (acc + z * z / (2 * n)) / d
    h = z * np.sqrt(acc * (1 - acc) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def evaluate(model, X, y, labels, files, out, tag):
    from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
    pred = model.predict(X)
    acc = accuracy_score(y, pred)
    rep = classification_report(y, pred, labels=labels, zero_division=0)
    cm = pd.DataFrame(confusion_matrix(y, pred, labels=labels), index=[f"true_{l}" for l in labels],
                      columns=[f"pred_{l}" for l in labels])
    conf = model.predict_proba(X).max(1) if hasattr(model, "predict_proba") else np.full(len(y), np.nan)
    mis = pd.DataFrame({"file": files, "true": y, "pred": pred, "confidence": conf})
    mis = mis[mis.true != mis.pred]
    (out / f"classification_report_{tag}.txt").write_text(rep)
    cm.to_csv(out / f"confusion_matrix_{tag}.csv")
    mis.to_csv(out / f"misclassified_{tag}.csv", index=False)
    return acc, rep, cm, mis


def near_duplicates(Xa, Xb, thr=0.995):
    A = Xa / (np.linalg.norm(Xa, axis=1, keepdims=True) + 1e-9)
    B = Xb / (np.linalg.norm(Xb, axis=1, keepdims=True) + 1e-9)
    s = A @ B.T
    return np.argwhere(s > thr), s


# ----------------------------------------------------------------------------------
# 6. Main training flow
# ----------------------------------------------------------------------------------
def run(args):
    set_seed()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    log(f"== SignSpeak ISL video training  (seed={SEED}, target>{TARGET:.0%}) ==")

    # ---- EDA ----
    df = index_zip(args.zip)
    log(f"\n[1] EDA\nClips found: {len(df)}  |  classes: {df.label.nunique()}  |  categories: {sorted(df.category.unique())}")
    log("Clips per zip: " + ", ".join(f"{k}={v}" for k, v in df.zip_name.value_counts().sort_index().items()))
    recs, meta = extract_all(df, args.zip, out / "landmark_cache", args.max_frames)
    df = pd.concat([df, meta], axis=1)
    dup = df.duplicated("md5", keep="first")
    bad = ~df.ok
    log(f"Exact duplicate clips (same MD5): {int(dup.sum())}  -> dropped")
    log(f"Clips that failed to decode: {int(bad.sum())}  -> dropped")
    if bad.any():
        log(df.loc[bad, ["member", "error"]].to_string(index=False))
    keep = ~(dup | bad)
    recs = [r for r, k in zip(recs, keep) if k]
    df = df[keep].reset_index(drop=True)
    counts = df.label.value_counts().sort_index()
    eda = df.groupby("label").agg(clips=("file", "size"), extra=("is_extra", "sum"),
                                  mean_duration_s=("duration_s", "mean"), mean_fps=("fps", "mean"),
                                  hand_detect_rate=("hand_detect_rate", "mean")).round(3)
    log("\nPer-class summary:\n" + eda.to_string())
    log(f"Imbalance ratio (max/min clips): {counts.max() / counts.min():.2f}  -> handled with stratified splits, "
        "class_weight='balanced' and class-balanced train-only augmentation")
    eda.to_csv(out / "eda_per_class.csv")

    y = df.label.to_numpy()
    labels = sorted(counts.index)
    grouped = args.grouping == "session"
    groups = session_groups(df) if grouped else np.arange(len(df)).astype(object)
    if grouped:
        gpc = pd.Series(groups).groupby(y).nunique()
        log(f"\nRecording sessions per class:\n{gpc.to_string()}")
        if gpc.min() < 3:
            log("WARNING: a class has fewer than 3 sessions; falling back to ungrouped stratified split "
                "(results may be optimistic because similar takes can be split apart).")
            grouped, groups = False, np.arange(len(df)).astype(object)
    df["group"] = groups

    # ---- Split (before any fitting) ----
    tr, va, te = split_data(y, groups, grouped)
    split = np.array(["train"] * len(df), dtype=object)
    split[va], split[te] = "val", "test"
    df["split"] = split
    df[["zip_name", "member", "label", "group", "split", "md5"]].to_csv(out / "splits.csv", index=False)
    log(f"\n[2] Split ({'grouped by session' if grouped else 'stratified, ungrouped'}): "
        f"train={len(tr)}  val={len(va)}  test={len(te)}")
    log(pd.crosstab(df.label, df.split)[["train", "val", "test"]].to_string())
    for name, ids in (("val", va), ("test", te)):
        missing = sorted(set(labels) - set(y[ids]))
        if missing:
            log(f"WARNING: no {name} clips for {missing} (too few sessions)")

    # ---- Landmarks -> normalised sequences ----
    norm = [normalise(r) for r in recs]
    zoo = model_zoo()
    if args.models:
        zoo = {k: v for k, v in zoo.items() if k in args.models.split(",")}
    log(f"\n[3] Models: {list(zoo)}  |  search: "
        f"{'Optuna TPE' if _has('optuna') else 'seeded random search (pip install optuna for TPE)'}")

    # folds limited by the smallest class (or session count) inside the TRAIN split, not the full dataset
    k = int(max(2, min(5, pd.Series(groups[tr]).groupby(y[tr]).nunique().min() if grouped else pd.Series(y[tr]).value_counts().min())))
    from sklearn.base import clone
    history, best_overall = [], None
    fixed = {}
    if args.fixed_params:
        fp = Path(args.fixed_params)
        fixed = json.loads(fp.read_text(encoding="utf-8") if fp.suffix.lower() == ".json" and fp.exists() else args.fixed_params)
    if fixed:
        log(f"  fixed hyper-parameters (no tuning) for: {fixed}")
    keys = [k.strip().upper() for k in args.variants.split(",") if k.strip()]
    variants = [VARIANT_BY_KEY[k] for k in keys][: args.max_iterations]
    sess_ids = np.concatenate([tr, va])
    sess_groups = session_groups(df)  # real recording sessions, used only for the LOSO check
    focus = [l for l in ("DEAF", "QUIET") if l in labels]

    # ---- Refinement loop: CV + validation only ----
    for it, cfg in enumerate(variants, 1):
        log(f"\n[4.{it}] Iteration {it}: feature variant {cfg.name}  (k={k} folds, {args.aug}x train augmentation)")
        prep = prepare(norm, cfg)
        folds = build_folds(prep, y, groups, tr, cfg, args.aug, k, grouped)
        log(f"  fold train size ~{len(folds[0][1])} rows (augmented), features={folds[0][0].shape[1]}")
        tuned = []
        for name, (build, space, heavy) in zoo.items():
            t0 = time.time()
            n_trials = max(4, args.trials // 4) if heavy else args.trials
            if name in fixed:
                p = fixed[name]
                mean, std = cv_score(lambda: build(p), folds)
                res, n_trials = [{"model": name, "params": p, "cv_mean": mean, "cv_std": std}], "fixed"
            else:
                res = tune(name, build, space, folds, n_trials)
            tuned.append(res[0])
            log(f"  {name:14s} best CV acc {res[0]['cv_mean']:.4f} ± {res[0]['cv_std']:.4f}  "
                f"({n_trials} trials, {time.time() - t0:.0f}s)  params={res[0]['params']}")
        tuned.sort(key=lambda r: (-r["cv_mean"], r["cv_std"]))
        cands = [{"kind": "single", "members": [(r["model"], r["params"])], "cv_mean": r["cv_mean"], "cv_std": r["cv_std"]}
                 for r in tuned]
        if len(tuned) >= 3:
            ens = {"kind": "ensemble", "members": [(r["model"], r["params"]) for r in tuned[:3]]}
            ens["cv_mean"], ens["cv_std"] = cv_score(lambda: make_estimator(ens, zoo), folds)
            log(f"  soft-vote ensemble of {[m[0] for m in ens['members']]}: CV acc {ens['cv_mean']:.4f} ± {ens['cv_std']:.4f}")
            cands.append(ens)
        best = max(cands, key=lambda c: (c["cv_mean"], -c["cv_std"]))

        # validation check
        rng = np.random.default_rng(SEED + 7)
        Xtr, ytr, _ = make_set(prep, tr, y, cfg, args.aug, rng)
        Xva, yva, _ = make_set(prep, va, y, cfg, 0, rng)
        model = make_estimator(best, zoo)
        model.fit(Xtr, ytr)
        Xtr0, ytr0, _ = make_set(prep, tr, y, cfg, 0, rng)
        tr_acc = float((model.predict(Xtr0) == ytr0).mean())
        val_acc, rep, cm, mis = evaluate(model, Xva, yva, labels, df.member.to_numpy()[va], out, f"val_iter{it}")
        desc = "+".join(m[0] for m in best["members"])
        log(f"  -> selected {best['kind']} [{desc}]  train acc {tr_acc:.4f} | CV {best['cv_mean']:.4f} | "
            f"validation {val_acc:.4f} ({int(round(val_acc * len(va)))}/{len(va)})")
        log("  validation classification report:\n" + rep)
        log("  validation confusion matrix:\n" + cm.to_string())
        if len(mis):
            log("  misclassified validation clips:\n" + mis.to_string(index=False))
        diag = ("overfitting (train >> CV)" if tr_acc - best["cv_mean"] > 0.15 else
                "underfitting / weak features" if tr_acc < 0.95 else "generalisation gap is moderate")
        log(f"  diagnosis: {diag}")
        t_lo = time.time()
        log(f"  running leave-session-out check ({len(pd.unique(sess_groups[sess_ids]))} sessions"
            f"{f', grouped into {args.session_folds} folds' if args.session_folds else ', one at a time'})...")
        lo_acc, lo_true, lo_pred, n_sess, n_lo_folds = loso_eval(prep, y, sess_groups, sess_ids, cfg, best, zoo, args.aug,
                                                                args.session_folds)
        log(f"  (session check took {time.time() - t_lo:.0f}s)")
        lo_lab = sorted(set(lo_true))
        from sklearn.metrics import confusion_matrix as _cm
        lo_cm = pd.DataFrame(_cm(lo_true, lo_pred, labels=lo_lab), index=[f"true_{l}" for l in lo_lab],
                             columns=[f"pred_{l}" for l in lo_lab])
        lo_cm.to_csv(out / f"confusion_matrix_loso_iter{it}.csv")
        per_sign = pd.DataFrame({"true": lo_true, "pred": lo_pred}).assign(ok=lambda d: d.true == d.pred)
        per_sign = per_sign.groupby("true").ok.agg(["sum", "count", "mean"]).rename(
            columns={"sum": "correct", "count": "clips", "mean": "session_accuracy"}).sort_values("session_accuracy")
        per_sign.to_csv(out / f"per_sign_session_accuracy_iter{it}.csv")
        log("  per-sign session accuracy (weakest first):\n" + per_sign.head(20).round(2).to_string())
        fmask = np.isin(lo_true, focus)
        f_acc = float((lo_true[fmask] == lo_pred[fmask]).mean()) if fmask.any() else float("nan")
        log(f"  leave-SESSION-out ({n_sess} sessions in {n_lo_folds} folds, train+val clips): accuracy {lo_acc:.4f}"
            f"  |  {'/'.join(focus)} clips: {f_acc:.4f}")
        log("  LOSO confusion matrix:\n" + lo_cm.to_string())
        rec = {"iteration": it, "cfg": asdict(cfg), "candidate": best, "train_acc": tr_acc, "val_acc": val_acc,
               "loso_acc": lo_acc, "loso_focus_acc": f_acc, "diagnosis": diag, "all_models": tuned}
        history.append(rec)
        key = lambda r: (r["loso_focus_acc"], r["loso_acc"], r["val_acc"], r["candidate"]["cv_mean"])
        if best_overall is None or key(rec) > key(best_overall):
            best_overall = rec
        # CV/validation share recording sessions with training and saturate at 100%, so they
        # cannot rank variants; every requested variant is run and ranked by the LOSO check.

    (out / "refinement_log.json").write_text(json.dumps(history, indent=2, default=str))

    # ---- Final model: train+val, single test evaluation ----
    cfg = FeatCfg(**best_overall["cfg"])
    cand = best_overall["candidate"]
    prep = prepare(norm, cfg)
    trva = np.concatenate([tr, va])
    rng = np.random.default_rng(SEED + 99)
    Xall, yall, _ = make_set(prep, trva, y, cfg, args.aug, rng)
    final = make_estimator(cand, zoo)
    final.fit(Xall, yall)
    Xfit0, yfit0, _ = make_set(prep, trva, y, cfg, 0, rng)
    fit_acc = float((final.predict(Xfit0) == yfit0).mean())
    Xte, yte, _ = make_set(prep, te, y, cfg, 0, rng)

    # leakage check: near-identical feature vectors across splits
    pairs, _ = near_duplicates(Xte, Xfit0)
    if len(pairs):
        log(f"\nWARNING: {len(pairs)} test clip(s) are near-identical (cosine>0.995) to training clips:")
        for a, b in pairs[:10]:
            log(f"  {df.member[te[a]]}  ~  {df.member[trva[b]]}")

    test_acc, rep, cm, mis = evaluate(final, Xte, yte, labels, df.member.to_numpy()[te], out, "test")
    lo, hi = wilson(test_acc, len(te))

    import joblib
    bundle = {"model": final, "labels": labels, "feature_config": asdict(cfg), "feature_version": FEATURE_VERSION,
              "max_frames": args.max_frames, "candidate": cand, "seed": SEED,
              "trained_at": time.strftime("%Y-%m-%d %H:%M:%S")}
    joblib.dump(bundle, out / "best_model.joblib")
    summary = {"model": [m[0] for m in cand["members"]], "kind": cand["kind"], "feature_variant": cfg.name,
               "loso_accuracy": best_overall["loso_acc"], "loso_deaf_quiet_accuracy": best_overall["loso_focus_acc"],
               "variants_compared": {h["cfg"]["name"]: {"loso": h["loso_acc"], "loso_deaf_quiet": h["loso_focus_acc"],
                                                        "val": h["val_acc"]} for h in history},
               "split": "session-grouped" if grouped else "stratified", "n_train": int(len(tr)), "n_val": int(len(va)),
               "n_test": int(len(te)), "train_accuracy_final_fit": fit_acc,
               "train_accuracy_train_only_model": best_overall["train_acc"],
               "cv_accuracy": cand["cv_mean"], "cv_std": cand["cv_std"], "validation_accuracy": best_overall["val_acc"],
               "test_accuracy": test_acc, "test_accuracy_95ci": [lo, hi], "target_met": bool(test_acc > TARGET)}
    (out / "summary.json").write_text(json.dumps(summary, indent=2))

    log("\n" + "=" * 70 + "\nFINAL EVALUATION SUMMARY\n" + "=" * 70)
    log(f"Model            : {cand['kind']} [{' + '.join(m[0] for m in cand['members'])}]  features={cfg.name}")
    log(f"Train accuracy   : {fit_acc:.4f}  (final model on its own train+val clips)")
    log(f"CV accuracy      : {cand['cv_mean']:.4f} ± {cand['cv_std']:.4f}  ({k}-fold on train)")
    log(f"Validation acc.  : {best_overall['val_acc']:.4f}  ({len(va)} clips, model trained on train only)")
    log(f"LOSO accuracy    : {best_overall['loso_acc']:.4f}  (each recording session predicted by a model that never saw it)")
    log(f"LOSO DEAF/QUIET  : {best_overall['loso_focus_acc']:.4f}")
    log("Variants compared (LOSO all / DEAF+QUIET / val):")
    for h in history:
        log(f"  {h['cfg']['name']:26s} {h['loso_acc']:.4f} / {h['loso_focus_acc']:.4f} / {h['val_acc']:.4f}")
    log(f"TEST accuracy    : {test_acc:.4f}  ({int(round(test_acc * len(te)))}/{len(te)} clips, 95% CI {lo:.3f}-{hi:.3f})")
    log("Test classification report:\n" + rep)
    log("Test confusion matrix:\n" + cm.to_string())
    if len(mis):
        log("Misclassified test clips:\n" + mis.to_string(index=False))
    if test_acc > TARGET:
        log(f"\nTarget met: test accuracy {test_acc:.2%} > {TARGET:.0%}.")
    else:
        log(f"\nTarget NOT met on the untouched test set ({test_acc:.2%}). The test set was used once and "
            "not tuned on. Most likely limits: few clips per class / few signers. Record more varied clips.")
    if len(te) < 50:
        log(f"Note: with only {len(te)} test clips, one error changes accuracy by {1 / len(te):.1%}; "
            "treat the number as a rough estimate.")
    log(f"\nSaved: {out / 'best_model.joblib'}  and reports in {out}")


def _has(mod):
    try:
        __import__(mod)
        return True
    except ImportError:
        return False


def predict(args):
    import joblib
    b = joblib.load(args.model)
    if b.get("feature_version") not in SUPPORTED_FEATURE_VERSIONS:
        sys.exit(f"unsupported feature version {b.get('feature_version')}")
    cfg = FeatCfg(**b["feature_config"])
    X, pres = normalise(extract_video(args.predict, b["max_frames"]))
    if cfg.trim:
        X, pres = trim_idle(X, pres)
    f = video_features(X, pres, cfg)[None]
    m = b["model"]
    if hasattr(m, "predict_proba"):
        p = m.predict_proba(f)[0]
        order = np.argsort(p)[::-1][:3]
        for i in order:
            print(f"{m.classes_[i]:15s} {p[i]:.3f}")
    else:
        print(m.predict(f)[0])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--zip", nargs="+", help="one or more dataset zips")
    ap.add_argument("--out", default="runs/isl_video")
    ap.add_argument("--grouping", choices=["session", "none"], default="session")
    ap.add_argument("--max-frames", type=int, default=64)
    ap.add_argument("--aug", type=int, default=4, help="augmentation multiplier for training data")
    ap.add_argument("--trials", type=int, default=20, help="search trials per model (heavy models use 1/4)")
    ap.add_argument("--max-iterations", type=int, default=len(VARIANTS))
    ap.add_argument("--variants", default="E,F,A", help="feature variants to compare, by first letter (E,F = v2 face features; A = v1 baseline)")
    ap.add_argument("--fixed-params", default="",
                    help='path to a .json file (or a JSON string) of fixed params per model; skips tuning for those models')
    ap.add_argument("--session-folds", type=int, default=0,
                    help="0 = hold out one session at a time; N = hold out sessions in N groups (faster)")
    ap.add_argument("--models", default="", help="comma list to restrict models")
    ap.add_argument("--predict", help="video to classify with a saved model")
    ap.add_argument("--model", help="path to best_model.joblib for --predict")
    args = ap.parse_args()
    if args.predict:
        return predict(args)
    if not args.zip:
        ap.error("--zip is required for training")
    run(args)


if __name__ == "__main__":
    main()

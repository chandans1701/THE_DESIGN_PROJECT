"""Feature code for the video (clip-level) ISL model.

COPIED VERBATIM from isl_training/train_isl_video.py (supports isl-video-v1 and isl-video-v2).
Do not edit one without the other: a saved model only works with these exact features.
"""
from dataclasses import dataclass

import numpy as np

FEATURE_VERSION = "isl-video-v2"


SUPPORTED_FEATURE_VERSIONS = ("isl-video-v1", "isl-video-v2")


FPS = 25.0


N_POSE = 25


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


@dataclass(frozen=True)
class FeatCfg:
    name: str = "A_t32_k8_trim"
    T: int = 32
    keyframes: int = 8
    trim: bool = True
    use_shape: bool = True
    use_pose: bool = True
    extra: bool = False     # v2: add face-contact, finger-extension and timing features
    compact: bool = False


_HANDS = ((50, 176, 0), (113, 239, 1))


_EXT_PAIRS = ((4, 2), (8, 5), (12, 9), (16, 13), (20, 17))


NEAR_FACE = 0.35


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

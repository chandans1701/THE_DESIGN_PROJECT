"""Shared feature extraction. Used by the API AND by ml/ scripts so training
and inference always see identical inputs. Change FEATURE_VERSION if you edit it."""
import math

FEATURE_VERSION = 1
N_POINTS = 21
HAND_ORDER = ("Left", "Right")
HAND_SIZE = N_POINTS * 3
FEATURE_SIZE = HAND_SIZE * len(HAND_ORDER)  # 126


def normalize_hand(points, aspect=1.0):
    """21 MediaPipe landmarks [x, y, z] (normalised image coords) -> 63 floats.
    x and z are multiplied by the frame aspect ratio (width/height) so cameras with
    different shapes give the same geometry. Points are made relative to the wrist
    and scaled so the farthest point is at distance 1 (position/size invariant)."""
    if len(points) != N_POINTS:
        raise ValueError(f"expected {N_POINTS} landmarks, got {len(points)}")
    pts = []
    for p in points:
        if len(p) < 3:
            raise ValueError("each landmark needs x, y, z")
        x, y, z = (float(p[0]), float(p[1]), float(p[2]))
        if not all(math.isfinite(v) for v in (x, y, z)):
            raise ValueError("landmark values must be finite numbers")
        pts.append((x * aspect, y, z * aspect))
    wx, wy, wz = pts[0]
    rel = [(x - wx, y - wy, z - wz) for x, y, z in pts]
    scale = max(math.hypot(x, y) for x, y, _ in rel) or 1.0
    out = []
    for x, y, z in rel:
        out += [x / scale, y / scale, z / scale]
    return out


def build_features(hands, aspect=1.0):
    """hands: list of {"handedness": "Left"|"Right"|None, "landmarks": [[x,y,z]*21]}.
    Returns 126 floats: Left hand slot then Right hand slot, zeros when absent."""
    slots = {h: [0.0] * HAND_SIZE for h in HAND_ORDER}
    used = set()
    for hand in list(hands)[:2]:
        side = hand.get("handedness")
        if side not in HAND_ORDER or side in used:
            side = next(h for h in HAND_ORDER if h not in used)
        used.add(side)
        slots[side] = normalize_hand(hand["landmarks"], aspect)
    return slots["Left"] + slots["Right"]

"""Record your own ISL training data from a webcam.
Each saved row = label + 126 landmark features (same extraction as the API).
Only landmark numbers are saved, never images.

Usage (from the project root):
    python ml/collect_landmarks.py --labels HELLO THANK_YOU I NEED WATER
Keys: 1-9 choose a label, SPACE toggles recording, Q quits.
Record each sign many times, from different angles, distances and people."""
import argparse
import csv
import sys
from pathlib import Path

import cv2
import mediapipe as mp

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from app.features import FEATURE_SIZE, build_features  # noqa: E402

DATA = ROOT / "ml" / "dataset" / "landmarks.csv"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--labels", nargs="+", required=True, help="sign labels, e.g. HELLO THANK_YOU")
    ap.add_argument("--camera", type=int, default=0)
    ap.add_argument("--every", type=int, default=2, help="save every Nth frame while recording")
    args = ap.parse_args()
    labels = [l.upper() for l in args.labels][:9]

    DATA.parent.mkdir(parents=True, exist_ok=True)
    new = not DATA.exists()
    f = open(DATA, "a", newline="", encoding="utf-8")
    writer = csv.writer(f)
    if new:
        writer.writerow(["label"] + [f"f{i}" for i in range(FEATURE_SIZE)])

    cap = cv2.VideoCapture(args.camera)
    hands = mp.solutions.hands.Hands(max_num_hands=2, min_detection_confidence=0.6, min_tracking_confidence=0.5)
    draw = mp.solutions.drawing_utils
    current, recording, frame_i, saved = 0, False, 0, {l: 0 for l in labels}
    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break
        h, w = frame.shape[:2]
        res = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        found = []
        if res.multi_hand_landmarks:
            for lm, hd in zip(res.multi_hand_landmarks, res.multi_handedness):
                draw.draw_landmarks(frame, lm, mp.solutions.hands.HAND_CONNECTIONS)
                found.append({"handedness": hd.classification[0].label,
                              "landmarks": [[p.x, p.y, p.z] for p in lm.landmark]})
        frame_i += 1
        if recording and found and frame_i % args.every == 0:
            writer.writerow([labels[current]] + build_features(found, w / h))
            saved[labels[current]] += 1
        view = cv2.flip(frame, 1)
        status = f"[{current + 1}] {labels[current]}  {'REC' if recording else 'paused'}  saved={saved[labels[current]]}"
        cv2.putText(view, status, (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 229, 0) if recording else (200, 200, 200), 2)
        cv2.putText(view, "1-9 label | SPACE record | Q quit", (12, h - 16), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (200, 200, 200), 1)
        cv2.imshow("SignSpeak data collection", view)
        k = cv2.waitKey(1) & 0xFF
        if k == ord("q"):
            break
        if k == ord(" "):
            recording = not recording
        if ord("1") <= k <= ord(str(len(labels))):
            current, recording = k - ord("1"), False
    f.close()
    cap.release()
    cv2.destroyAllWindows()
    print("Saved rows:", saved, "->", DATA)


if __name__ == "__main__":
    main()

"""Record your own ISL clips for retraining. Videos are saved only on this PC.

Usage (from isl_training):
    .venv\\Scripts\\python record_signs.py --signs YOU I FEMALE

Keys in the window:
    1-9    choose which sign to record
    SPACE  record one clip (1.5 s countdown, then 3 s of recording)
    N      start a new recording session (change position/lighting first)
    Q/ESC  quit

Each clip is saved as  my_recordings/MyRecordings/<sign>/MVI_<session><take>.mp4
(e.g. MVI_0103 = session 1, take 3), the same numbering style as the datasets,
so the training script treats each session as its own recording session.
Clips are written at 25 fps, the frame rate of the training videos.
"""
import argparse
import csv
import re
import sys
import time
from pathlib import Path

import cv2

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "my_recordings" / "MyRecordings"
FPS = 25.0
CLIP_S = 3.0
COUNTDOWN_S = 1.5
CYAN = (255, 229, 0)      # BGR of #00E5FF
ICE = (255, 255, 240)     # BGR of #F0FFFF
GREY = (170, 170, 170)


def known_labels():
    for run in ("isl_all9", "isl_all41", "isl_v1"):
        p = HERE / "runs" / run / "eda_per_class.csv"
        if p.exists():
            with open(p, encoding="utf-8") as f:
                return {r["label"] for r in csv.DictReader(f)}
    return set()


def folder_for(sign):
    # "GOOD_MORNING" -> "good morning"; the training script turns it back into GOOD_MORNING
    return OUT / sign.lower().replace("_", " ")


def last_session():
    s = 0
    if OUT.exists():
        for f in OUT.rglob("MVI_*.mp4"):
            m = re.match(r"MVI_(\d+)", f.stem)
            if m:
                s = max(s, int(m.group(1)) // 100)
    return s


def n_clips(folder):
    return len(list(folder.glob("MVI_*.mp4"))) if folder.exists() else 0


def put(img, text, y, color=ICE, scale=0.7, thick=2):
    cv2.putText(img, text, (16, y), cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), thick + 3)
    cv2.putText(img, text, (16, y), cv2.FONT_HERSHEY_SIMPLEX, scale, color, thick)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--signs", nargs="+", default=["YOU", "I", "FEMALE"])
    ap.add_argument("--camera", type=int, default=0)
    args = ap.parse_args()
    signs = [s.upper() for s in args.signs][:9]
    known = known_labels()
    new = [s for s in signs if known and s not in known]
    if new:
        print("WARNING: these are NOT signs the model knows yet; they would be added as new signs:", new)
    folders = [folder_for(s) for s in signs]

    cap = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW)
    if not cap.isOpened():
        cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        sys.exit("Cannot open the camera. Close the browser translator tab and any other camera app, then try again.")
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    session = last_session() + 1
    takes = {s: 0 for s in signs}
    cur, state, t0, writer, written, msg, path = 0, "idle", 0.0, None, 0, "", None
    total_frames = int(CLIP_S * FPS)
    print(f"Recording session {session}. Clips go to {OUT}")

    while True:
        ok, frame = cap.read()
        if not ok:
            print("The camera stopped sending frames.")
            break
        now = time.time()

        if state == "countdown" and now - t0 >= COUNTDOWN_S:
            take = takes[signs[cur]] + 1
            if take > 99:
                state, msg = "idle", "99 takes in this session - press N for a new session"
            else:
                folders[cur].mkdir(parents=True, exist_ok=True)
                path = folders[cur] / f"MVI_{session * 100 + take:04d}.mp4"
                h, w = frame.shape[:2]
                writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (w, h))
                if not writer.isOpened():
                    state, msg, writer = "idle", "ERROR: could not create the video file", None
                else:
                    state, t0, written = "rec", now, 0

        if state == "rec":
            due = min(total_frames, int((now - t0) * FPS) + 1)  # real-time pacing at 25 fps
            while written < due:
                writer.write(frame)
                written += 1
            if written >= total_frames:
                writer.release()
                writer, state = None, "idle"
                if path.exists() and path.stat().st_size > 0:
                    takes[signs[cur]] += 1
                    msg = f"saved {signs[cur]} take {takes[signs[cur]]} ({path.name})"
                else:
                    msg = "ERROR: clip was not saved"
                print(msg)

        view = cv2.flip(frame, 1)  # mirror for display only; the saved video is not mirrored
        put(view, f"Session {session}   |   1-9 pick sign   SPACE record   N new session   Q quit", 30, GREY, 0.55, 1)
        for i, s in enumerate(signs):
            mark = ">" if i == cur else " "
            put(view, f"{mark} {i + 1}. {s:14s} this session: {takes[s]:2d}   total: {n_clips(folders[i]):3d}",
                62 + 28 * i, CYAN if i == cur else ICE, 0.6, 2 if i == cur else 1)
        hh = view.shape[0]
        if state == "countdown":
            put(view, f"GET READY: hands DOWN ... {COUNTDOWN_S - (now - t0):.1f}", hh - 60, CYAN, 1.0, 2)
        elif state == "rec":
            put(view, f"RECORDING {signs[cur]}: raise hands, sign, lower hands  {CLIP_S - (now - t0):.1f}s",
                hh - 60, CYAN, 0.9, 2)
            cv2.rectangle(view, (4, 4), (view.shape[1] - 4, hh - 4), CYAN, 4)
        if msg:
            put(view, msg, hh - 22, ICE, 0.6, 1)
        cv2.imshow("SignSpeak recorder", view)

        k = cv2.waitKey(1) & 0xFF
        if k in (ord("q"), 27):
            break
        if state == "idle":
            if ord("1") <= k < ord("1") + len(signs):
                cur = k - ord("1")
            elif k == ord(" "):
                state, t0, msg = "countdown", now, ""
            elif k == ord("n"):
                session += 1
                takes = {s: 0 for s in signs}
                msg = f"new session {session}: change position or lighting a little"

    if writer is not None:
        writer.release()
        if path is not None and path.exists():
            path.unlink()  # incomplete clip
    cap.release()
    cv2.destroyAllWindows()
    print("\nClips saved per sign (all sessions):")
    for s, f in zip(signs, folders):
        print(f"  {s:14s} {n_clips(f)}")


if __name__ == "__main__":
    main()

"""Packs my_recordings into ..\\ISL_my.zip so the training script can read it like the other datasets."""
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "my_recordings"
DST = HERE.parent / "ISL_my.zip"

clips = sorted(p for p in SRC.rglob("*.mp4") if p.stat().st_size > 0) if SRC.exists() else []
if not clips:
    sys.exit("No recorded clips found in my_recordings. Run record_my_signs.bat first.")
counts = {}
with zipfile.ZipFile(DST, "w", zipfile.ZIP_STORED) as z:
    for p in clips:
        arc = p.relative_to(SRC).as_posix()  # e.g. MyRecordings/you/MVI_0101.mp4
        z.write(p, arc)
        counts[p.parent.name] = counts.get(p.parent.name, 0) + 1
print(f"Wrote {DST} with {len(clips)} clips:")
for k, v in sorted(counts.items()):
    print(f"  {k:16s} {v}")

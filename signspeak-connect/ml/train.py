"""Train the ISL classifier from ml/dataset/landmarks.csv and save
backend/models/isl_model.joblib. Prints REAL held-out accuracy; no number in the
UI or docs should be quoted unless it comes from this report.

    python ml/train.py            # default: RandomForest
    python ml/train.py --model mlp"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from app.features import FEATURE_SIZE, FEATURE_VERSION  # noqa: E402

DATA = ROOT / "ml" / "dataset" / "landmarks.csv"
OUT = ROOT / "backend" / "models" / "isl_model.joblib"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DATA))
    ap.add_argument("--model", choices=["rf", "mlp"], default="rf")
    ap.add_argument("--min-per-class", type=int, default=30)
    args = ap.parse_args()

    df = pd.read_csv(args.data)
    if df.shape[1] != FEATURE_SIZE + 1:
        sys.exit(f"expected {FEATURE_SIZE} feature columns, found {df.shape[1] - 1}")
    counts = df["label"].value_counts()
    print("Samples per label:\n", counts.to_string())
    small = counts[counts < args.min_per_class]
    if len(small):
        print(f"WARNING: labels with < {args.min_per_class} samples: {list(small.index)}")
    if len(counts) < 2:
        sys.exit("need at least 2 labels to train a classifier")

    X, y = df.drop(columns=["label"]).values.astype("float32"), df["label"].values
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    if args.model == "rf":
        clf = RandomForestClassifier(n_estimators=300, random_state=42, n_jobs=-1, class_weight="balanced")
    else:
        clf = make_pipeline(StandardScaler(), MLPClassifier(hidden_layer_sizes=(256, 128), max_iter=600, random_state=42))
    clf.fit(Xtr, ytr)
    pred = clf.predict(Xte)
    report = classification_report(yte, pred, output_dict=True, zero_division=0)
    print(classification_report(yte, pred, zero_division=0))
    print("Confusion matrix (rows=true):\n", confusion_matrix(yte, pred, labels=sorted(counts.index)))
    print("NOTE: this split is random rows from the same recordings. Test on a different person/session for an honest estimate.")

    classes = list(clf.classes_) if hasattr(clf, "classes_") else sorted(counts.index)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": clf, "labels": classes, "feature_version": FEATURE_VERSION, "feature_size": FEATURE_SIZE}, OUT)
    meta = {"trained_at": datetime.now(timezone.utc).isoformat(), "model": args.model, "labels": classes,
            "samples": int(len(df)), "test_accuracy": report["accuracy"], "feature_version": FEATURE_VERSION}
    (OUT.parent / "isl_model.meta.json").write_text(json.dumps(meta, indent=2))
    print(f"Saved {OUT}  (held-out accuracy {report['accuracy']:.3f})")


if __name__ == "__main__":
    main()

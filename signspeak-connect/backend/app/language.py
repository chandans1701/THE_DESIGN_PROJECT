"""Sentence formation and English/Kannada output from recognised sign glosses.
Rules: (1) consecutive duplicates collapse, (2) known multi-sign phrases from
vocabulary.json are matched longest-first, (3) anything else is joined word by word
and flagged as such. Signs without a Kannada entry are reported in `untranslated`."""
import json
import os
from pathlib import Path

VOCAB_PATH = Path(os.getenv("VOCAB_PATH") or Path(__file__).resolve().parent.parent / "data" / "vocabulary.json")
QUESTION_SIGNS = {"WHAT", "WHERE", "WHO", "WHEN", "WHY", "HOW", "WHICH"}


class Vocabulary:
    def __init__(self, path=VOCAB_PATH):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        self.signs = {k.upper(): v for k, v in data.get("signs", {}).items()}
        self.phrases = sorted(
            [dict(p, signs=[s.upper() for s in p["signs"]]) for p in data.get("phrases", [])],
            key=lambda p: -len(p["signs"]),
        )

    def match(self, seq, i):
        for p in self.phrases:
            n = len(p["signs"])
            if seq[i:i + n] == p["signs"]:
                return p
        return None


def _clean(signs):
    seq = [str(s).strip().upper() for s in signs if s and str(s).strip()]
    return [s for i, s in enumerate(seq) if i == 0 or s != seq[i - 1]]


def compose(signs, vocab):
    seq = _clean(signs)
    if not seq:
        return {"signs": [], "english": "", "kannada": "", "method": "empty", "untranslated": []}
    en, kn, kinds, missing, buf = [], [], set(), [], []

    def flush():
        if not buf:
            return
        words_en, words_kn = [], []
        for g in buf:
            entry = vocab.signs.get(g, {})
            words_en.append(entry.get("en") or g.lower().replace("_", " "))
            if entry.get("kn"):
                words_kn.append(entry["kn"])
            else:
                words_kn.append(g)
                if g not in missing:
                    missing.append(g)
        end = "?" if buf[0] in QUESTION_SIGNS else "."
        text = " ".join(words_en)
        en.append(text[:1].upper() + text[1:] + end)
        kn.append(" ".join(words_kn) + end)
        kinds.add("word_by_word")
        buf.clear()

    i = 0
    while i < len(seq):
        p = vocab.match(seq, i)
        if p:
            flush()
            en.append(p["en"])
            kn.append(p["kn"])
            kinds.add("phrase")
            i += len(p["signs"])
        else:
            buf.append(seq[i])
            i += 1
    flush()
    method = kinds.pop() if len(kinds) == 1 else "mixed"
    return {"signs": seq, "english": " ".join(en), "kannada": " ".join(kn),
            "method": method, "untranslated": missing}

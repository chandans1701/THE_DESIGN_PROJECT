"""Sentence reconstruction for recognised ISL glosses.

POST /api/sentence uses Gemini (google-genai SDK) to turn an ordered list of ISL gloss tokens
into a natural English sentence and a grammatically correct Kannada translation.
If GEMINI_API_KEY is missing, invalid, or the network is down, a rule-based fallback built on
data/vocabulary.json is used instead, so the endpoint always answers.
"""
import json
import logging
import os
import threading
from pathlib import Path
from typing import List

from pydantic import BaseModel

from .language import Vocabulary, compose

log = logging.getLogger("signspeak.sentence")
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
TIMEOUT_MS = int(float(os.getenv("GEMINI_TIMEOUT_S", "12")) * 1000)


class SentenceOut(BaseModel):
    english_sentence: str
    kannada_sentence: str


SYSTEM_INSTRUCTION = """You convert Indian Sign Language (ISL) gloss sequences into natural sentences.

Input: an ordered list of ISL gloss tokens recognised from a signer, in signing order
(e.g. ["MOTHER", "TALL", "STRONG"]). Multi-word tokens use underscores (GOOD_MORNING, THANK_YOU,
HOW_ARE_YOU, YOU_PLURAL = "you" plural).

Task:
1. english_sentence: reconstruct ONE natural, grammatically complete English utterance that a signer
   most likely meant. ISL often uses topic-comment order and omits linking verbs, articles and
   conjunctions: insert am/is/are, articles, "and", commas and final punctuation as needed.
   Keep greetings as greetings (HELLO -> "Hello", GOOD_MORNING -> "Good morning").
   Use every content token; do not invent new facts, names, tenses or emotions that are not signed.
   Collapse obvious redundancy (["YOU", "HOW_ARE_YOU"] -> "How are you?").
2. kannada_sentence: translate english_sentence into natural, conversational, grammatically accurate
   Kannada in Kannada script, with correct gender, number and honorific agreement on verbs
   (respectful -ಾರೆ for mother/father/parents, -ಾಳೆ for she/daughter, -ಾನೆ for he/son,
   -ೇನೆ for I, -ೀರಿ for you, -ೇವೆ for we, -ಾರೆ for they, -ದೆ for it).
   Examples: "Mother is tall and strong." -> "ಅಮ್ಮ ಎತ್ತರವಾಗಿದ್ದಾರೆ ಮತ್ತು ಬಲಶಾಲಿಯಾಗಿದ್ದಾರೆ."
             "She is happy." -> "ಅವಳು ಸಂತೋಷವಾಗಿದ್ದಾಳೆ."
             "Hello, I am happy." -> "ನಮಸ್ಕಾರ, ನಾನು ಸಂತೋಷವಾಗಿದ್ದೇನೆ."

Return only JSON matching the schema."""

# ----------------------------------------------------------------------------------------------
# Offline rule-based fallback
# ----------------------------------------------------------------------------------------------
SUBJECTS = {  # token: (English subject, English copula, Kannada subject, Kannada verb suffix)
    "I": ("I", "am", "ನಾನು", "ದ್ದೇನೆ"),
    "YOU": ("You", "are", "ನೀವು", "ದ್ದೀರಿ"),
    "HE": ("He", "is", "ಅವನು", "ದ್ದಾನೆ"),
    "SHE": ("She", "is", "ಅವಳು", "ದ್ದಾಳೆ"),
    "IT": ("It", "is", "ಅದು", "ದೆ"),
    "WE": ("We", "are", "ನಾವು", "ದ್ದೇವೆ"),
    "YOU_PLURAL": ("You all", "are", "ನೀವೆಲ್ಲರೂ", "ದ್ದೀರಿ"),
    "THEY": ("They", "are", "ಅವರು", "ದ್ದಾರೆ"),
    "MOTHER": ("Mother", "is", "ಅಮ್ಮ", "ದ್ದಾರೆ"),
    "FATHER": ("Father", "is", "ಅಪ್ಪ", "ದ್ದಾರೆ"),
    "PARENT": ("The parent", "is", "ಪೋಷಕರು", "ದ್ದಾರೆ"),
    "SON": ("My son", "is", "ನನ್ನ ಮಗ", "ದ್ದಾನೆ"),
    "DAUGHTER": ("My daughter", "is", "ನನ್ನ ಮಗಳು", "ದ್ದಾಳೆ"),
}
# Kannada predicate stems: stem + subject suffix -> full verb (e.g. ಎತ್ತರವಾಗಿ + ದ್ದಾರೆ = ಎತ್ತರವಾಗಿದ್ದಾರೆ)
KN_PRED = {
    "LOUD": "ಜೋರಾಗಿ", "QUIET": "ಶಾಂತವಾಗಿ", "HAPPY": "ಸಂತೋಷವಾಗಿ", "SAD": "ದುಃಖದಲ್ಲಿ",
    "BEAUTIFUL": "ಸುಂದರವಾಗಿ", "UGLY": "ಕುರೂಪಿಯಾಗಿ", "DEAF": "ಕಿವುಡರಾಗಿ", "BLIND": "ಕುರುಡರಾಗಿ",
    "NICE": "ಒಳ್ಳೆಯವರಾಗಿ", "MEAN": "ಕೆಟ್ಟವರಾಗಿ", "RICH": "ಶ್ರೀಮಂತರಾಗಿ", "POOR": "ಬಡವರಾಗಿ",
    "THICK": "ದಪ್ಪವಾಗಿ", "THIN": "ತೆಳ್ಳಗಿ", "EXPENSIVE": "ದುಬಾರಿಯಾಗಿ", "CHEAP": "ಅಗ್ಗವಾಗಿ",
    "FLAT": "ಚಪ್ಪಟೆಯಾಗಿ", "CURVED": "ಬಾಗಿ", "MALE": "ಗಂಡಾಗಿ", "FEMALE": "ಹೆಣ್ಣಾಗಿ",
    "TIGHT": "ಬಿಗಿಯಾಗಿ", "LOOSE": "ಸಡಿಲವಾಗಿ", "HIGH": "ಎತ್ತರದಲ್ಲಿ", "LOW": "ತಗ್ಗಿನಲ್ಲಿ",
    "SOFT": "ಮೃದುವಾಗಿ", "HARD": "ಗಟ್ಟಿಯಾಗಿ", "DEEP": "ಆಳವಾಗಿ", "SHALLOW": "ಕಡಿಮೆ ಆಳವಾಗಿ",
    "CLEAN": "ಸ್ವಚ್ಛವಾಗಿ", "DIRTY": "ಕೊಳಕಾಗಿ", "STRONG": "ಬಲಶಾಲಿಯಾಗಿ", "WEAK": "ದುರ್ಬಲರಾಗಿ",
    "DEAD": "ಸತ್ತಿ", "ALIVE": "ಜೀವಂತವಾಗಿ", "HEAVY": "ಭಾರವಾಗಿ", "LIGHT": "ಹಗುರವಾಗಿ",
    "FAMOUS": "ಪ್ರಸಿದ್ಧರಾಗಿ", "LONG": "ಉದ್ದವಾಗಿ", "SHORT": "ಗಿಡ್ಡವಾಗಿ", "TALL": "ಎತ್ತರವಾಗಿ",
    "WIDE": "ಅಗಲವಾಗಿ", "PLEASED": "ಸಂತಸವಾಗಿ",
}
GREETINGS = {  # token: (English, Kannada, joins the next clause with a comma)
    "HELLO": ("Hello", "ನಮಸ್ಕಾರ", True),
    "GOOD_MORNING": ("Good morning", "ಶುಭೋದಯ", True),
    "GOOD_AFTERNOON": ("Good afternoon", "ಶುಭ ಮಧ್ಯಾಹ್ನ", True),
    "GOOD_EVENING": ("Good evening", "ಶುಭ ಸಂಜೆ", True),
    "GOOD_NIGHT": ("Good night", "ಶುಭ ರಾತ್ರಿ", False),
    "THANK_YOU": ("Thank you", "ಧನ್ಯವಾದಗಳು", False),
    "ALRIGHT": ("Alright", "ಸರಿ", True),
    "PLEASED": ("Pleased to meet you", "ನಿಮ್ಮನ್ನು ಭೇಟಿಯಾಗಿ ಸಂತೋಷವಾಯಿತು", False),
}
QUESTION = {"HOW_ARE_YOU": ("How are you?", "ನೀವು ಹೇಗಿದ್ದೀರಿ?")}


def _en_join(words):
    words = [w for w in words if w]
    if len(words) <= 1:
        return "".join(words)
    return ", ".join(words[:-1]) + " and " + words[-1]


def _kn_join(parts):
    return " ಮತ್ತು ".join(p for p in parts if p)


def rule_based(signs: List[str], vocab: Vocabulary):
    """Grammar-aware offline fallback for the 63-sign vocabulary (pronouns, people,
    adjectives, greetings). Falls back to the word-by-word composer for anything else."""
    seq = [s for i, s in enumerate(signs) if i == 0 or s != signs[i - 1]]
    known = set(SUBJECTS) | set(KN_PRED) | set(GREETINGS) | set(QUESTION)
    if any(s not in known for s in seq):
        r = compose(seq, vocab)
        return r["english"], r["kannada"]

    items = []  # (position, english, kannada, kind) kind: greet | greet_comma | clause | question
    subj, subj_pos, adjs, adj_pos = None, None, [], None

    def flush():
        nonlocal subj, subj_pos, adjs, adj_pos
        if subj and adjs:
            en_s, cop, kn_s, suf = SUBJECTS[subj]
            en = f"{en_s} {cop} {_en_join([vocab.signs.get(a, {}).get('en', a.lower()) if a != 'PLEASED' else 'pleased' for a in adjs])}."
            kn = f"{kn_s} " + _kn_join([KN_PRED[a] + suf for a in adjs]) + "."
            items.append((adj_pos, en, kn, "clause"))
        elif subj:
            en_s, _, kn_s, _ = SUBJECTS[subj]
            items.append((subj_pos, en_s + ".", kn_s + ".", "clause"))
        elif adjs:
            en = _en_join([vocab.signs.get(a, {}).get("en", a.lower()) for a in adjs])
            kn = _kn_join([vocab.signs.get(a, {}).get("kn", a) for a in adjs])
            items.append((adj_pos, en[:1].upper() + en[1:] + ".", kn + ".", "clause"))
        subj, subj_pos, adjs, adj_pos = None, None, [], None

    for i, tok in enumerate(seq):
        if tok in QUESTION:
            if subj in ("YOU", "YOU_PLURAL") and not adjs:  # YOU + HOW_ARE_YOU -> How are you?
                subj = None
            flush()
            items.append((i, *QUESTION[tok], "question"))
        elif tok == "PLEASED" and subj:
            adjs.append(tok)
            adj_pos = i if adj_pos is None else adj_pos
        elif tok in GREETINGS:
            en, kn, comma = GREETINGS[tok]
            items.append((i, en, kn, "greet_comma" if comma else "greet"))
        elif tok in SUBJECTS:
            flush()
            subj, subj_pos = tok, i
        else:  # adjective
            adjs.append(tok)
            adj_pos = i if adj_pos is None else adj_pos
    flush()
    items.sort(key=lambda x: x[0])

    en_out, kn_out = [], []
    k = 0
    while k < len(items):
        _, en, kn, kind = items[k]
        nxt = items[k + 1] if k + 1 < len(items) else None
        is_greet = kind in ("greet", "greet_comma")
        # greeting + following clause/question/addressee -> one sentence joined by a comma
        if is_greet and nxt is not None and nxt[3] in ("clause", "question") and (
                kind == "greet_comma" or nxt[1].rstrip(".") in {v[0] for v in SUBJECTS.values()}):
            e2 = nxt[1]
            if not (e2.startswith("I ") or e2 in ("I.",)):
                e2 = e2[:1].lower() + e2[1:]
            en_out.append(f"{en}, {e2}")
            kn_out.append(f"{kn}, {nxt[2]}")
            k += 2
            continue
        en_out.append(en + "." if is_greet else en)
        kn_out.append(kn + "." if is_greet else kn)
        k += 1
    return " ".join(en_out), " ".join(kn_out)


# ----------------------------------------------------------------------------------------------
# Gemini
# ----------------------------------------------------------------------------------------------
class SentenceBuilder:
    def __init__(self, vocab: Vocabulary):
        self.vocab = vocab
        self._client = None
        self._client_err = None
        self._cache = {}
        self._lock = threading.Lock()

    @property
    def ai_configured(self):
        k = os.getenv("GEMINI_API_KEY", "").strip()
        return bool(k) and k != "your_gemini_api_key_here"

    def _get_client(self):
        if self._client is None and self._client_err is None:
            try:
                from google import genai
                from google.genai import types
                self._client = genai.Client(api_key=os.environ["GEMINI_API_KEY"].strip(),
                                            http_options=types.HttpOptions(timeout=TIMEOUT_MS))
            except Exception as exc:  # SDK missing or bad config: stay on fallback
                self._client_err = f"{type(exc).__name__}"
                log.warning("Gemini client unavailable (%s); using offline fallback", self._client_err)
        return self._client

    def _call_gemini(self, signs):
        """Returns the raw SDK response. Kept separate so it can be replaced in tests."""
        from google.genai import types
        client = self._get_client()
        if client is None:
            return None
        return client.models.generate_content(
            model=MODEL,
            contents=json.dumps({"isl_gloss_sequence": signs}),
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                response_schema=SentenceOut,
                temperature=0.2,
            ),
        )

    def _ai(self, signs):
        resp = self._call_gemini(signs)
        if resp is None:
            return None
        parsed = getattr(resp, "parsed", None)
        out = parsed if isinstance(parsed, SentenceOut) else SentenceOut.model_validate_json(resp.text)
        en, kn = out.english_sentence.strip(), out.kannada_sentence.strip()
        if not en or not any("\u0C80" <= ch <= "\u0CFF" for ch in kn):  # must contain Kannada script
            raise ValueError("AI output missing English or Kannada text")
        return en, kn

    def build(self, signs: List[str]):
        signs = [s.strip().upper() for s in signs if s and s.strip()]
        if not signs:
            return {"signs": [], "english_sentence": "", "kannada_sentence": "", "mode": "fallback"}
        key = tuple(signs)
        with self._lock:
            if key in self._cache:
                return self._cache[key]
        result = None
        if self.ai_configured:
            try:
                r = self._ai(signs)
                if r:
                    result = {"signs": signs, "english_sentence": r[0], "kannada_sentence": r[1], "mode": "ai"}
            except Exception as exc:  # invalid key, quota, offline, timeout, bad JSON
                key = os.getenv("GEMINI_API_KEY", "")
                detail = str(exc).replace(key, "<key>") if key else str(exc)
                log.warning("Gemini call failed (%s: %s); using offline fallback", type(exc).__name__, detail[:300])
        if result is None:
            en, kn = rule_based(signs, self.vocab)
            result = {"signs": signs, "english_sentence": en, "kannada_sentence": kn, "mode": "fallback"}
        else:
            with self._lock:
                self._cache[key] = result  # only cache AI answers; fallback is instant anyway
        return result

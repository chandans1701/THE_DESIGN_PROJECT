import pytest

from app.language import Vocabulary
from app.sentence import SentenceBuilder, SentenceOut, rule_based

V = Vocabulary()


@pytest.mark.parametrize("signs,en,kn", [
    (["HELLO", "I", "HAPPY"], "Hello, I am happy.", "ನಮಸ್ಕಾರ, ನಾನು ಸಂತೋಷವಾಗಿದ್ದೇನೆ."),
    (["MOTHER", "TALL", "STRONG"], "Mother is tall and strong.", "ಅಮ್ಮ ಎತ್ತರವಾಗಿದ್ದಾರೆ ಮತ್ತು ಬಲಶಾಲಿಯಾಗಿದ್ದಾರೆ."),
    (["SHE", "HAPPY"], "She is happy.", "ಅವಳು ಸಂತೋಷವಾಗಿದ್ದಾಳೆ."),
    (["YOU", "HOW_ARE_YOU"], "How are you?", "ನೀವು ಹೇಗಿದ್ದೀರಿ?"),
])
def test_fallback_examples(signs, en, kn):
    assert rule_based(signs, V) == (en, kn)


def test_no_key_uses_fallback(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    r = SentenceBuilder(V).build(["HELLO", "I", "HAPPY"])
    assert r["mode"] == "fallback" and r["english_sentence"] == "Hello, I am happy."


class _Resp:
    def __init__(self, parsed=None, text=""):
        self.parsed, self.text = parsed, text


def test_ai_path_and_failure(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    b = SentenceBuilder(V)
    b._call_gemini = lambda s: _Resp(SentenceOut(english_sentence="She is happy.", kannada_sentence="ಅವಳು ಸಂತೋಷವಾಗಿದ್ದಾಳೆ."))
    assert b.build(["SHE", "HAPPY"])["mode"] == "ai"
    b2 = SentenceBuilder(V)
    def boom(s):
        raise ConnectionError("offline")
    b2._call_gemini = boom
    r = b2.build(["SHE", "HAPPY"])
    assert r["mode"] == "fallback" and r["kannada_sentence"] == "ಅವಳು ಸಂತೋಷವಾಗಿದ್ದಾಳೆ."

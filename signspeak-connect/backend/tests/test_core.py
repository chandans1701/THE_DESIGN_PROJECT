import math
from pathlib import Path

import pytest

from app.features import FEATURE_SIZE, build_features, normalize_hand
from app.history import History
from app.language import Vocabulary, compose

HAND = [[0.5 + 0.01 * i, 0.8 - 0.02 * i, 0.001 * i] for i in range(21)]


def test_feature_size_and_zero_padding():
    f = build_features([{"handedness": "Right", "landmarks": HAND}])
    assert len(f) == FEATURE_SIZE
    assert all(v == 0.0 for v in f[:63])  # left slot empty
    assert f[63:66] == [0.0, 0.0, 0.0]    # wrist is origin


def test_normalisation_is_position_and_scale_invariant():
    moved = [[x * 0.5 + 0.2, y * 0.5 + 0.1, z * 0.5] for x, y, z in HAND]
    a, b = normalize_hand(HAND), normalize_hand(moved)
    assert all(math.isclose(x, y, abs_tol=1e-9) for x, y in zip(a, b))
    assert max(math.hypot(a[i], a[i + 1]) for i in range(0, 63, 3)) == pytest.approx(1.0)


def test_bad_landmarks_rejected():
    with pytest.raises(ValueError):
        normalize_hand(HAND[:20])
    with pytest.raises(ValueError):
        normalize_hand([[float("nan"), 0, 0]] * 21)


def test_two_hands_same_label_fill_both_slots():
    f = build_features([{"handedness": "Left", "landmarks": HAND}, {"handedness": "Left", "landmarks": HAND}])
    assert any(f[:63]) and any(f[63:])


@pytest.fixture(scope="module")
def vocab():
    return Vocabulary()


def test_phrase_match(vocab):
    r = compose(["I", "NEED", "WATER"], vocab)
    assert r["english"] == "I need water." and r["kannada"] == "ನನಗೆ ನೀರು ಬೇಕು." and r["method"] == "phrase"


def test_duplicates_collapse_and_question(vocab):
    r = compose(["HOW", "HOW", "YOU"], vocab)
    assert r["english"] == "How are you?"


def test_word_by_word_and_untranslated(vocab):
    r = compose(["GOOD", "FRIEND", "ZEBRA"], vocab)
    assert r["method"] == "word_by_word"
    assert r["english"] == "Good friend zebra."
    assert r["untranslated"] == ["ZEBRA"]


def test_mixed_and_empty(vocab):
    assert compose(["HELLO", "GOOD"], vocab)["method"] == "mixed"
    assert compose([], vocab)["method"] == "empty"


def test_history_crud():
    h = History(":memory:")
    item = h.add(["HELLO"], "Hello.", "ನಮಸ್ಕಾರ.", "kn")
    assert h.list()[0]["kannada"] == "ನಮಸ್ಕಾರ."
    assert h.delete(item["id"]) and not h.list()

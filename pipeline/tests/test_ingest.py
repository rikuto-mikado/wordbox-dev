from corpus_stats import Lemmatiser
from ingest_ejdict import clean_entry, is_uk, pick_primary


def test_uk_spelling_leads() -> None:
    assert pick_primary(["analyze", "analyse"]) == ("analyse", ["analyze"])
    assert pick_primary(["color", "colour"]) == ("colour", ["color"])
    assert is_uk("centre", "center")


def test_clean_entry_parses_key_gloss() -> None:
    c = clean_entry("crucial", [], ["『重大な』,決定的な"])
    assert c is not None
    assert c.primaryPos == "adjective"
    assert c.coreJa == "重大な"


def test_lemmatiser_folds_inflections() -> None:
    lem = Lemmatiser({"study", "analyse", "run"}, {"ran": "run"})
    assert lem("studies") == "study"
    assert lem("ran") == "run"
    assert lem("analysed") == "analyse"
    assert lem("zzzz") is None

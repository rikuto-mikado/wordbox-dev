import pytest
from pydantic import ValidationError

from conftest import make_entry
from models import CurationItem, EnrichedFields, WordEntry


def test_base_entry_needs_no_enriched_fields() -> None:
    assert make_entry(1).enriched is False


def test_band_float_is_normalised() -> None:
    assert make_entry(1, band=7.0).band == 7


@pytest.mark.parametrize("over", [
    {"coreJa": "あ" * 13},
    {"coreJa": ""},
    {"word": "Mitigate"},
    {"word": "ab"},
    {"unit": 6},
    {"band": 9},
    {"topics": []},
    {"topics": ["environment", "environment"]},
    {"primaryPos": "verb"},  # no matching sense
    {"senses": []},
    {"altSpellings": []},
    {"surprise": 1},
])
def test_invalid_entries_are_rejected(over: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        make_entry(1, **over)


def test_enriched_entries_need_full_fields() -> None:
    with pytest.raises(ValidationError):
        make_entry(1, enriched=True, paraphrases=["a b", "c d"])
    ok = make_entry(
        1, enriched=True, paraphrases=["lessen", "ease"],
        collocations=[{"phrase": "mitigate risk", "ja": "リスクを軽減"}, {"phrase": "mitigate harm", "ja": "害を軽減"}],
        examples=[{"en": "Trees mitigate heat.", "ja": "木は暑さを和らげる。"}],
    )
    assert ok.enriched


def test_paraphrase_cannot_be_headword() -> None:
    with pytest.raises(ValidationError):
        make_entry(1, word="mitigate", paraphrases=["Mitigate"])


def test_to_json_omits_absent_optionals() -> None:
    j = make_entry(1).to_json()
    assert "altSpellings" not in j and "ipa" not in j
    assert WordEntry.model_validate(j) == make_entry(1)


def test_kept_curation_item_needs_short_core() -> None:
    base = {"word": "assess", "primaryPos": "verb", "band": 6, "track": "academic-core", "topics": ["education"]}
    CurationItem.model_validate({**base, "keep": False, "coreJa": ""})
    with pytest.raises(ValidationError):
        CurationItem.model_validate({**base, "keep": True, "coreJa": "あ" * 13})


def test_enriched_fields_reject_duplicates() -> None:
    with pytest.raises(ValidationError):
        EnrichedFields.model_validate({
            "word": "assess", "coreJa": "評価する", "senses": [{"pos": "verb", "ja": "評価する", "nuanceJa": "x"}],
            "paraphrases": ["evaluate", "Evaluate"],
            "collocations": [{"phrase": "assess risk", "ja": "a"}, {"phrase": "assess need", "ja": "b"}],
            "examples": [{"en": "We assess it.", "ja": "評価する。"}],
        })

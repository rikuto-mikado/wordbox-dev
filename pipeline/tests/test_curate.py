from collections import Counter

from build_chunks import validate
from conftest import make_entry
from filter_curate import pack_units, reslice, senses_for
from models import CurationItem


def item(**over: object) -> CurationItem:
    base: dict[str, object] = {"word": "portable", "keep": True, "coreJa": "携帯用の", "primaryPos": "adjective",
                               "band": 7, "track": "academic-core", "topics": ["technology"]}
    base.update(over)
    return CurationItem.model_validate(base)


def test_pack_units_full_and_short_sections() -> None:
    assert Counter(pack_units(100)) == {1: 20, 2: 20, 3: 20, 4: 20, 5: 20}
    short = pack_units(38)
    assert short == sorted(short)
    counts = Counter(short)
    assert set(counts) == {1, 2, 3, 4, 5} and max(counts.values()) - min(counts.values()) <= 1


def test_senses_lead_with_curated_gloss() -> None:
    clean = {"portable": {"senses": [
        {"pos": "adjective", "ja": "持ち運びのできる", "nuanceJa": "持ち運びのできる,携帯用の"},
        {"pos": "noun", "ja": "携帯用器具", "nuanceJa": "携帯用器具"},
    ]}}
    s = senses_for(item(), clean)
    assert (s[0].pos, s[0].ja) == ("adjective", "携帯用の")
    assert [x.pos for x in s] == ["adjective", "noun"]


def test_curator_pos_override_relabels_wrong_ejdict_sense() -> None:
    clean = {"portable": {"senses": [
        {"pos": "verb", "ja": "持ち運びのできる", "nuanceJa": "持ち運びのできる,携帯用の"},
        {"pos": "noun", "ja": "携帯用器具", "nuanceJa": "携帯用器具"},
    ]}}
    s = senses_for(item(), clean)
    assert [x.pos for x in s] == ["adjective", "noun"]
    assert s[0].nuanceJa == "持ち運びのできる,携帯用の"


def test_curator_senses_win() -> None:
    own = [{"pos": "noun", "ja": "持続可能性", "nuanceJa": "将来も維持できる性質"}]
    s = senses_for(item(word="sustainability", primaryPos="noun", coreJa="持続可能性", senses=own), {})
    assert s[0].nuanceJa == "将来も維持できる性質"


def _mixed_track() -> list:
    """150 core words in a deliberately mixed order + 10 topic words with interleaved ids."""
    entries = []
    for n in range(1, 151):
        band = (8, 6, 7)[n % 3]  # mixed levels in id order
        enriched = n % 5 == 0
        extra = (
            {"paraphrases": ["aa", "bb"], "collocations": [{"phrase": "aaa", "ja": "あ"}, {"phrase": "bbb", "ja": "い"}],
             "examples": [{"en": "An example.", "ja": "例。"}]}
            if enriched else {}
        )
        sid = "sec-001" if n <= 100 else "sec-002"
        unit = pack_units(100 if n <= 100 else 50)[(n - 1) % 100]
        entries.append(make_entry(n, band=band, enriched=enriched, sectionId=sid, unit=unit, **extra))
    topics = [make_entry(200 + i, track="ielts-topics", sectionId="sec-003", unit=u) for i, u in enumerate(pack_units(10))]
    return [*entries, *topics]


def test_reslice_orders_by_level_then_enriched_and_preserves_content() -> None:
    before = _mixed_track()
    out, changed = reslice(before, "academic-core")
    assert changed > 0
    assert validate(out, None) == []  # ordering, section sizes and unit packing all pass the build gates
    core = [e for e in out if e.track == "academic-core"]
    keys = [(e.band, not e.enriched) for e in core]
    assert keys == sorted(keys)  # B2 -> C1 -> C2, enriched first within each level
    assert [e.sectionId for e in core] == ["sec-001"] * 100 + ["sec-002"] * 50
    # every word keeps all of its content; only id / sectionId / unit move
    strip = lambda e: {k: v for k, v in e.to_json().items() if k not in ("id", "sectionId", "unit")}
    assert sorted(map(str, map(strip, core))) == sorted(str(strip(e)) for e in before if e.track == "academic-core")
    assert {e.id for e in core} == {e.id for e in before if e.track == "academic-core"}
    # the other track is untouched
    assert [e for e in out if e.track == "ielts-topics"] == [e for e in before if e.track == "ielts-topics"]


def test_reslice_is_idempotent() -> None:
    once, _ = reslice(_mixed_track(), "academic-core")
    twice, changed = reslice(once, "academic-core")
    assert changed == 0
    assert twice == once


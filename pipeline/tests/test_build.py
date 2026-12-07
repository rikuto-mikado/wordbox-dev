import json

from build_chunks import build, validate
from conftest import make_entry, make_section


def test_valid_corpus_passes_with_partial_final_section_per_track() -> None:
    entries = [*make_section("sec-001", 100, 1), *make_section("sec-002", 38, 101),
               *make_section("sec-003", 42, 139, track="ielts-topics")]
    assert validate(entries, None) == []


def test_short_section_mid_track_fails() -> None:
    entries = [*make_section("sec-001", 99, 1), *make_section("sec-002", 100, 100)]
    assert any("[structure] sec-001" in e for e in validate(entries, None))


def test_uneven_units_fail() -> None:
    entries = make_section("sec-001", 100, 1)
    entries[0] = entries[0].model_copy(update={"unit": 2})
    assert any("unit 2 (expected 1)" in e for e in validate(entries, None))


def test_uniqueness_covers_alt_spellings() -> None:
    entries = make_section("sec-001", 2, 1)
    entries[1] = make_entry(2, word="analyze", sectionId="sec-001", unit=entries[1].unit)
    entries[0] = make_entry(1, word="analyse", altSpellings=["analyze"], sectionId="sec-001", unit=entries[0].unit)
    assert any("'analyze' already used" in e for e in validate(entries, None))


def test_ordering_gate() -> None:
    entries = make_section("sec-001", 3, 1)
    assert any("[ordering]" in e for e in validate(list(reversed(entries)), None))


def test_dictionary_gate_accepts_any_spelling() -> None:
    e = make_entry(1, word="prioritise", altSpellings=["prioritize"], unit=1)
    assert validate([e], {"prioritize"}) == []
    assert validate([make_entry(1, word="qwzx")], {"prioritize"}) != []


def test_wording_gate_rejects_exam_trademarks_in_display_text_only() -> None:
    entries = make_section("sec-001", 100, 1)
    entries[3] = make_entry(4, unit=1, coreJa="影響", word=entries[3].word,
                            senses=[{"pos": "noun", "ja": "影響", "nuanceJa": "IELTS 頻出"}])
    errors = validate(entries, None)
    assert any(e.startswith("[wording] wb-0004") and "senses[0].nuanceJa" in e for e in errors)
    for bad in ("Writing Task 1のグラフ描写", "Task 2 の導入", "Speaking Part 2", "Band 7.5 を目指す", "バンド7"):
        entries[3] = make_entry(4, unit=1, coreJa="影響", word=entries[3].word,
                                senses=[{"pos": "noun", "ja": "影響", "nuanceJa": bad}])
        assert any(e.startswith("[wording] wb-0004") for e in validate(entries, None)), bad
    # Ordinary words that merely contain "band"/"task" stay legal.
    for ok in ("ブロードバンド", "a band of 6 volunteers", "the task at hand", "task 12"):
        entries[3] = make_entry(4, unit=1, coreJa="影響", word=entries[3].word,
                                senses=[{"pos": "noun", "ja": "影響", "nuanceJa": ok}])
        assert validate(entries, None) == [], ok
    # Track ids are data keys, not display text: the topics track id never trips the gate.
    assert validate(make_section("sec-001", 100, 1, track="ielts-topics"), None) == []


def test_manifest_counts_enriched_and_titles_per_track() -> None:
    a = make_section("sec-001", 100, 1)
    a[0] = make_entry(1, unit=1, enriched=True, paraphrases=["x y", "z w"],
                      collocations=[{"phrase": "abc", "ja": "a"}, {"phrase": "def", "ja": "b"}],
                      examples=[{"en": "e", "ja": "j"}], word=a[0].word)
    b = make_section("sec-002", 10, 101, track="ielts-topics")
    manifest, chunks = build([*a, *b])
    s1, s2 = manifest["sections"]
    assert (s1["title"], s2["title"]) == ("Core 01", "Topics 01")
    assert s1["enrichedCount"] == 1 and s1["units"][0]["enrichedCount"] == 1
    assert manifest["enrichedWords"] == 1 and manifest["totalWords"] == 110
    chunk = json.loads(chunks["sec-001"])
    assert chunk["schemaVersion"] == manifest["schemaVersion"] and len(chunk["words"]) == 100
    # deterministic
    assert build([*a, *b]) == (manifest, chunks)

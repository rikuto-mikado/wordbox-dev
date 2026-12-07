from csv_review import apply_csv, render_csv
from conftest import make_entry


def test_round_trip_is_lossless() -> None:
    master = [make_entry(1, word="analyse", altSpellings=["analyze"]), make_entry(2, word="assess")]
    new, changed, errors = apply_csv(render_csv(master), master)
    assert (new, changed, errors) == (master, 0, [])


def test_edit_applies_and_validates() -> None:
    master = [make_entry(1, word="assess")]
    text = render_csv(master).replace(",語,", ",評価する,", 1)
    new, changed, errors = apply_csv(text, master)
    assert errors == [] and changed == 1 and new[0].coreJa == "評価する"
    too_long = render_csv(master).replace(",語,", "," + "あ" * 13 + ",", 1)
    assert apply_csv(too_long, master)[2]


def test_structural_columns_are_read_only() -> None:
    master = [make_entry(1, word="assess")]
    text = render_csv(master).replace("sec-001", "sec-002")
    assert any("read-only" in e for e in apply_csv(text, master)[2])

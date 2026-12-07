import json
from typing import Any

from conftest import make_entry
from enrich_section import draft_for, generate, merge
from models import EnrichmentFile

FILLED: dict[str, Any] = {
    "paraphrases": ["alleviate", "lessen"],
    "collocations": [{"phrase": "mitigate the impact", "ja": "影響を緩和する"}, {"phrase": "mitigate risks", "ja": "リスクを軽減する"}],
    "examples": [{"en": "Trees mitigate urban heat.", "ja": "木は都市の暑さを和らげる。"}],
}


def sheet(rows: list[dict[str, Any]]) -> EnrichmentFile:
    return EnrichmentFile.model_validate({"sectionId": "sec-001", "instructions": "", "entries": rows})


def test_merge_flips_enriched_and_leaves_untouched_rows(entry: Any) -> None:
    other = make_entry(2, word="assess")
    row = {**draft_for(entry).model_dump(mode="json"), **FILLED}
    out, n, errors = merge([entry, other], sheet([row, draft_for(other).model_dump(mode="json")]))
    assert errors == [] and n == 1
    assert out[0].enriched and out[0].paraphrases == ["alleviate", "lessen"]
    assert out[1] == other


def test_merge_rejects_incomplete_or_mismatched_rows(entry: Any) -> None:
    partial = {**draft_for(entry).model_dump(mode="json"), "paraphrases": ["alleviate", "lessen"]}
    _, n, errors = merge([entry], sheet([partial]))
    assert n == 0 and errors
    wrong = {**draft_for(entry).model_dump(mode="json"), **FILLED, "word": "assess"}
    assert merge([entry], sheet([wrong]))[2]


def test_merge_is_idempotent(entry: Any) -> None:
    row = {**draft_for(entry).model_dump(mode="json"), **FILLED}
    once, _, _ = merge([entry], sheet([row]))
    twice, _, _ = merge(once, sheet([row]))
    assert once == twice


def test_generate_retries_until_schema_valid(entry: Any) -> None:
    good = {"word": "mitigate", "coreJa": "緩和する", "senses": [{"pos": "verb", "ja": "緩和する", "nuanceJa": "和らげる"}], **FILLED}
    replies = iter([
        {"message": {"content": "not json"}},
        {"message": {"content": json.dumps({**good, "paraphrases": ["mitigate", "ease"]})}},  # headword: rejected
        {"message": {"content": json.dumps(good)}},
    ])
    seen: list[dict[str, Any]] = []

    def transport(url: str, payload: dict[str, Any]) -> dict[str, Any]:
        seen.append(payload)
        return next(replies)

    fields = generate(draft_for(entry), model="m", url="u", transport=transport)
    assert fields is not None and fields.paraphrases == ["alleviate", "lessen"]
    assert len(seen) == 3 and seen[0]["format"]["title"] == "EnrichedFields"


def test_generate_gives_up(entry: Any) -> None:
    assert generate(draft_for(entry), model="m", url="u", transport=lambda u, p: {"message": {"content": "{}"}}) is None

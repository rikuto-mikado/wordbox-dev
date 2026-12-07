"""Shared factories for pipeline tests (pure: never touches data/)."""

from __future__ import annotations

from typing import Any

import pytest

from models import WordEntry


def make_entry(n: int, **over: Any) -> WordEntry:
    base: dict[str, Any] = {
        "id": f"wb-{n:04d}",
        "word": over.pop("word", "word" + "abcdefghijklmnopqrstuvwxyz"[n % 26] * (1 + n // 26)),
        "track": "academic-core",
        "sectionId": "sec-001",
        "unit": 1,
        "band": 6,
        "topics": ["science-research"],
        "primaryPos": "noun",
        "coreJa": "語",
        "senses": [{"pos": "noun", "ja": "語", "nuanceJa": "語"}],
        "paraphrases": [],
        "collocations": [],
        "examples": [],
        "enriched": False,
    }
    base.update(over)
    return WordEntry.model_validate(base)


def make_section(sid: str, n: int, start: int, track: str = "academic-core") -> list[WordEntry]:
    from filter_curate import pack_units

    return [
        make_entry(start + i, sectionId=sid, track=track, unit=u)
        for i, u in enumerate(pack_units(n))
    ]


@pytest.fixture
def entry() -> WordEntry:
    return make_entry(1, word="mitigate", primaryPos="verb", coreJa="緩和する",
                      senses=[{"pos": "verb", "ja": "緩和する", "nuanceJa": "和らげる"}])

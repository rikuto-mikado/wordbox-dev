"""Pydantic v2 strict models — the single executable definition of docs/DATA_PIPELINE.md §3.

Every stage that writes `data/master/words.jsonl` (curation import, enrichment
import, CSV import) and the chunk compiler validate through these models, so a
malformed or overly long entry can never reach the frontend.
"""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

PartOfSpeech = Literal["noun", "verb", "adjective", "adverb"]
TrackId = Literal["academic-core", "ielts-topics"]
IeltsTopicId = Literal[
    "environment", "education", "urbanization", "healthcare", "economy",
    "technology", "media", "crime-law", "work-career", "culture-arts",
    "science-research", "government-policy", "globalization", "transportation",
    "demographics", "agriculture-food", "energy", "psychology", "ethics",
    "communication",
]
TOPIC_IDS: tuple[str, ...] = IeltsTopicId.__args__  # type: ignore[attr-defined]
POS_IDS: tuple[str, ...] = PartOfSpeech.__args__  # type: ignore[attr-defined]

CORE_JA_MAX = 12
SECTION_SIZE = 100
UNITS_PER_SECTION = 5
UNIT_SIZE = SECTION_SIZE // UNITS_PER_SECTION

HEADWORD_RE = re.compile(r"^[a-z]{3,}$")
ID_RE = re.compile(r"^wb-\d{4,}$")
SECTION_RE = re.compile(r"^sec-\d{3,}$")

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
EnText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=220)]
Headword = Annotated[str, StringConstraints(pattern=HEADWORD_RE.pattern)]
CoreJa = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=CORE_JA_MAX)]


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True)


class WordSense(Strict):
    pos: PartOfSpeech
    ja: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    nuanceJa: Text


class WordCollocation(Strict):
    phrase: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=60)]
    ja: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class WordExample(Strict):
    en: EnText
    ja: Text


class Ipa(Strict):
    uk: str | None = None
    us: str | None = None


class Audio(Strict):
    ukUrl: str | None = None
    usUrl: str | None = None


class WordEntry(Strict):
    id: Annotated[str, StringConstraints(pattern=ID_RE.pattern)]
    word: Headword
    altSpellings: list[Headword] | None = None
    track: TrackId
    sectionId: Annotated[str, StringConstraints(pattern=SECTION_RE.pattern)]
    unit: Literal[1, 2, 3, 4, 5]
    band: Literal[6, 7, 8]
    topics: Annotated[list[IeltsTopicId], Field(min_length=1, max_length=2)]
    primaryPos: PartOfSpeech
    coreJa: CoreJa
    senses: Annotated[list[WordSense], Field(min_length=1, max_length=6)]
    paraphrases: Annotated[list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]], Field(max_length=4)]
    collocations: Annotated[list[WordCollocation], Field(max_length=3)]
    examples: Annotated[list[WordExample], Field(max_length=2)]
    enriched: bool
    ipa: Ipa | None = None
    audio: Audio | None = None

    @field_validator("band", mode="before")
    @classmethod
    def _band(cls, v: object) -> object:
        # JSON has no int/float distinction worth keeping: 6.0 → 6.
        if isinstance(v, float) and v.is_integer():
            return int(v)
        return v

    @model_validator(mode="after")
    def _invariants(self) -> WordEntry:
        if self.altSpellings is not None and (not self.altSpellings or self.word in self.altSpellings):
            raise ValueError("altSpellings must be omitted or a non-empty list excluding the headword")
        if len(set(self.topics)) != len(self.topics):
            raise ValueError("topics must be unique")
        if self.primaryPos not in {s.pos for s in self.senses}:
            raise ValueError("primaryPos must have a matching sense")
        if self.word in {p.lower() for p in self.paraphrases}:
            raise ValueError("paraphrases must not contain the headword")
        if self.enriched:
            if len(self.paraphrases) < 2:
                raise ValueError("enriched entries need >= 2 paraphrases")
            if len(self.collocations) < 2:
                raise ValueError("enriched entries need >= 2 collocations")
            if len(self.examples) < 1:
                raise ValueError("enriched entries need >= 1 example")
        return self

    def to_json(self) -> dict[str, object]:
        return self.model_dump(mode="json", exclude_none=True)


# --- Curation (Stage 2) -------------------------------------------------------


class CurationItem(Strict):
    """One candidate in a curation batch. The curator edits `keep` and any suggested field."""

    word: Headword
    keep: bool | None
    coreJa: str
    primaryPos: PartOfSpeech
    band: Literal[6, 7, 8]
    track: TrackId
    topics: Annotated[list[IeltsTopicId], Field(min_length=1, max_length=2)]
    altSpellings: list[Headword] = []
    # Optional curator-written senses (required for words ejdict-hand lacks; overrides ejdict otherwise)
    senses: Annotated[list[WordSense], Field(min_length=1, max_length=4)] | None = None
    # Read-only context for the curator (ignored on import)
    score: float = 0.0
    glosses: list[str] = []
    note: str = ""

    @field_validator("band", mode="before")
    @classmethod
    def _band(cls, v: object) -> object:
        if isinstance(v, float) and v.is_integer():
            return int(v)
        return v

    @model_validator(mode="after")
    def _kept_is_valid(self) -> CurationItem:
        if self.keep:
            core = self.coreJa.strip()
            if not core or len(core) > CORE_JA_MAX:
                raise ValueError(f"{self.word}: coreJa must be 1..{CORE_JA_MAX} chars (got {len(core)})")
        return self


class CurationBatch(Strict):
    batch: Annotated[str, StringConstraints(pattern=r"^batch-\d{3}$")]
    instructions: str
    items: list[CurationItem]


# --- Enrichment (Stage 3) -----------------------------------------------------


class EnrichedFields(Strict):
    """What enrichment adds to a base entry (strict: the shape an LLM / curator must return)."""

    word: Headword
    coreJa: CoreJa
    senses: Annotated[list[WordSense], Field(min_length=1, max_length=4)]
    paraphrases: Annotated[list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]], Field(min_length=2, max_length=4)]
    collocations: Annotated[list[WordCollocation], Field(min_length=2, max_length=3)]
    examples: Annotated[list[WordExample], Field(min_length=1, max_length=2)]

    @model_validator(mode="after")
    def _checks(self) -> EnrichedFields:
        if self.word in {p.lower() for p in self.paraphrases}:
            raise ValueError(f"{self.word}: paraphrases must not contain the headword")
        if len({p.lower() for p in self.paraphrases}) != len(self.paraphrases):
            raise ValueError(f"{self.word}: duplicate paraphrases")
        return self


class EnrichmentDraft(Strict):
    """One worksheet row. Lists start empty; a row is imported once any enriched list is filled."""

    id: Annotated[str, StringConstraints(pattern=ID_RE.pattern)]
    word: Headword
    primaryPos: PartOfSpeech
    coreJa: str
    senses: list[WordSense]
    paraphrases: list[str] = []
    collocations: list[WordCollocation] = []
    examples: list[WordExample] = []
    # Read-only context for the writer (ignored on import)
    context: str = ""

    def touched(self) -> bool:
        return bool(self.paraphrases or self.collocations or self.examples)

    def to_fields(self) -> EnrichedFields:
        """Strictly validate a filled row (raises ValidationError on any gap or overlong field)."""
        return EnrichedFields.model_validate({
            "word": self.word, "coreJa": self.coreJa, "senses": [s.model_dump() for s in self.senses],
            "paraphrases": self.paraphrases, "collocations": [c.model_dump() for c in self.collocations],
            "examples": [x.model_dump() for x in self.examples],
        })


class EnrichmentFile(Strict):
    sectionId: Annotated[str, StringConstraints(pattern=SECTION_RE.pattern)]
    instructions: str
    entries: list[EnrichmentDraft]

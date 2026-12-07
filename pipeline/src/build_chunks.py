"""Stage 4 — validate data/master/words.jsonl and compile the frontend's static chunks.

Outputs (minified, deterministic, idempotent):
  frontend/public/data/manifest.json
  frontend/public/data/sections/<sectionId>.json

Fails fast (exit 1, nothing written) on any quality-gate violation from
docs/DATA_PIPELINE.md §4:

  1. uniqueness      — no duplicate id, headword or alt spelling
  2. readability     — coreJa 1..12 chars (enforced by the WordEntry model)
  3. base            — every entry validates as a strict WordEntry
  4. enriched        — enriched entries carry paraphrases/collocations/examples
  5. structure       — 100-word sections (each track's final section may be short),
                       units spread evenly in id order, one track per section,
                       sections numbered contiguously per track
  +  dictionary      — headwords exist in the PD/Unlicense wordlists (skipped if absent)
  +  ordering        — words.jsonl sorted by id
  +  wording         — no exam brand, section name ("Task 1") or score band in learner-facing text

Usage:  uv run src/build_chunks.py [--check]
  --check   validate only; do not write outputs
"""

from __future__ import annotations

import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from common import FRONTEND_DATA, MASTER, WORDLIST_DIR, atomic_write, digest, dumps, read_jsonl, rel
from models import SECTION_SIZE, WordEntry
from filter_curate import pack_units

# Bump together with DATA_SCHEMA_VERSION in frontend/src/types/manifest.ts.
SCHEMA_VERSION = 2

TRACKS: dict[str, dict[str, str]] = {
    "academic-core": {"title": "Academic Core", "titleJa": "アカデミック基礎", "short": "Core"},
    # The id is a frozen data key (words.jsonl); only the display titles are trademark-free.
    "ielts-topics": {"title": "Core Topics", "titleJa": "コアトピック", "short": "Topics"},
}
# Learner-facing text must never name a test brand, its section names ("Writing Task 1",
# "Speaking Part 2") or score bands ("Band 7.5"). Ids/keys (track, sectionId, …) are exempt.
# ASCII-only boundaries: Python's \b treats kana/kanji as word characters ("Task 1の").
_L, _R = r"(?<![A-Za-z0-9])", r"(?![A-Za-z0-9])"
TRADEMARK_RE = re.compile(
    rf"{_L}(?:ielts{_R}"
    rf"|(?:(?:writing|speaking|listening|reading)\s+)?task\s*[12]{_R}"
    rf"|speaking\s+part\s*[123]{_R}"
    rf"|band\s*(?:score\s*)?[4-9](?:\.[05])?{_R})"
    r"|バンド\s*[4-9]",
    re.IGNORECASE,
)
DISPLAY_EXEMPT_KEYS = {"id", "track", "sectionId", "topics", "audio"}
# Headwords knowingly absent from words_alpha (modern compounds). Keep this list tiny.
DICTIONARY_ALLOW = {"biodiversity", "sustainability", "wellbeing"}


class GateError(Exception):
    pass


def load_entries(path: Path = MASTER) -> list[WordEntry]:
    if not path.exists():
        raise GateError(f"master file not found: {rel(path)}")
    entries: list[WordEntry] = []
    errors: list[str] = []
    for n, row in enumerate(read_jsonl(path), 1):
        try:
            entries.append(WordEntry.model_validate(row))
        except ValidationError as e:
            first = e.errors()[0]
            loc = ".".join(str(p) for p in first["loc"]) or "entry"
            errors.append(f"[base] line {n} ({row.get('id', '?')} {row.get('word', '?')}): {loc}: {first['msg']}")
    if errors:
        raise GateError("\n".join(errors))
    return entries


def load_dictionary(directory: Path = WORDLIST_DIR) -> set[str] | None:
    if not directory.is_dir():
        return None
    words: set[str] = set()
    for f in sorted(directory.glob("*.txt")):
        words.update(w.strip().lower() for w in f.read_text(encoding="utf-8", errors="ignore").splitlines() if w.strip())
    return words or None


def validate(entries: list[WordEntry], dictionary: set[str] | None) -> list[str]:
    """Cross-entry gates (per-entry gates already ran in the model)."""
    errors: list[str] = []
    nums = [int(e.id[3:]) for e in entries]
    if nums != sorted(nums):
        errors.append("[ordering] words.jsonl must be sorted by id")

    ids = Counter(e.id for e in entries)
    errors += [f"[uniqueness] duplicate id {i!r}" for i, c in ids.items() if c > 1]
    owner: dict[str, str] = {}
    for e in entries:
        for spelling in (e.word, *(e.altSpellings or [])):
            if spelling in owner:
                errors.append(f"[uniqueness] {e.id}: {spelling!r} already used by {owner[spelling]}")
            else:
                owner[spelling] = e.id

    if dictionary is not None:
        for e in entries:
            # words_alpha leans US: a UK headword passes when any of its spellings is listed.
            spellings = {e.word, *(e.altSpellings or [])}
            if not spellings & dictionary and e.word not in DICTIONARY_ALLOW:
                errors.append(f"[dictionary] {e.id}: {e.word!r} not found in PD wordlists")

    for e in entries:
        for path, text in display_strings(e.model_dump(mode="json")):
            if TRADEMARK_RE.search(text):
                errors.append(f"[wording] {e.id} {e.word}: {path} names an exam brand, section or score band: {text!r}")

    by_section: dict[str, list[WordEntry]] = defaultdict(list)
    for e in entries:
        by_section[e.sectionId].append(e)
    by_track: dict[str, list[str]] = defaultdict(list)
    for sid in sorted(by_section):
        words = by_section[sid]
        tracks = {w.track for w in words}
        if len(tracks) > 1:
            errors.append(f"[structure] {sid}: mixes tracks {sorted(tracks)}")
            continue
        by_track[words[0].track].append(sid)

    for track, sids in by_track.items():
        for idx, sid in enumerate(sids):
            words = by_section[sid]
            final = idx == len(sids) - 1
            if len(words) > SECTION_SIZE or (len(words) < SECTION_SIZE and not final):
                errors.append(f"[structure] {sid} ({track}): {len(words)} words (expected {SECTION_SIZE}; only a track's final section may be short)")
                continue
            for w, unit in zip(words, pack_units(len(words)), strict=True):
                if w.unit != unit:
                    errors.append(f"[structure] {w.id} {w.word}: unit {w.unit} (expected {unit})")
    return errors


def display_strings(value: Any, path: str = "") -> list[tuple[str, str]]:
    """Every learner-facing string in a dumped entry, with its JSON path."""
    if isinstance(value, str):
        return [(path, value)]
    if isinstance(value, list):
        return [hit for i, v in enumerate(value) for hit in display_strings(v, f"{path}[{i}]")]
    if isinstance(value, dict):
        return [
            hit
            for k, v in value.items()
            if k not in DISPLAY_EXEMPT_KEYS
            for hit in display_strings(v, f"{path}.{k}" if path else k)
        ]
    return []


def section_title(track: str, n: int) -> str:
    return f"{TRACKS[track]['short']} {n:02d}"


def build(entries: list[WordEntry]) -> tuple[dict[str, Any], dict[str, str]]:
    by_section: dict[str, list[WordEntry]] = defaultdict(list)
    for e in entries:
        by_section[e.sectionId].append(e)

    chunks: dict[str, str] = {}
    sections: list[dict[str, Any]] = []
    per_track: Counter[str] = Counter()
    for index, sid in enumerate(sorted(by_section), 1):
        words = by_section[sid]
        rows = [w.to_json() for w in words]
        h = digest(dumps(rows))
        chunks[sid] = dumps({"schemaVersion": SCHEMA_VERSION, "sectionId": sid, "hash": h, "words": rows})
        track = words[0].track
        per_track[track] += 1
        bands = Counter(f"{w.band:.1f}" for w in words)
        topics = Counter(t for w in words for t in w.topics)
        units = sorted({w.unit for w in words})
        sections.append({
            "id": sid,
            "index": index,
            "track": track,
            "title": section_title(track, per_track[track]),
            "wordCount": len(words),
            "enrichedCount": sum(w.enriched for w in words),
            "units": [
                {
                    "unit": u,
                    "wordCount": sum(w.unit == u for w in words),
                    "enrichedCount": sum(w.unit == u and w.enriched for w in words),
                }
                for u in units
            ],
            "bands": {b: bands.get(b, 0) for b in ("6.0", "7.0", "8.0")},
            "topics": [t for t, _ in sorted(topics.items(), key=lambda kv: (-kv[1], kv[0]))],
            "path": f"sections/{sid}.json",
            "hash": h,
        })

    tracks = []
    for tid, meta in TRACKS.items():
        secs = [s for s in sections if s["track"] == tid]
        tracks.append({
            "id": tid,
            "title": meta["title"],
            "titleJa": meta["titleJa"],
            "sectionIds": [s["id"] for s in secs],
            "wordCount": sum(s["wordCount"] for s in secs),
            "enrichedCount": sum(s["enrichedCount"] for s in secs),
        })

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "datasetVersion": digest("".join(s["hash"] for s in sections)),
        "totalWords": len(entries),
        "enrichedWords": sum(e.enriched for e in entries),
        "tracks": tracks,
        "sections": sections,
    }
    return manifest, chunks


def write(manifest: dict[str, Any], chunks: dict[str, str], out_dir: Path = FRONTEND_DATA) -> None:
    sections_dir = out_dir / "sections"
    sections_dir.mkdir(parents=True, exist_ok=True)
    expected = {f"{sid}.json" for sid in chunks}
    for stale in sections_dir.glob("*.json"):
        if stale.name not in expected:
            stale.unlink()
    for sid, body in chunks.items():
        path = sections_dir / f"{sid}.json"
        if not path.exists() or path.read_text(encoding="utf-8") != body:
            atomic_write(path, body)
    atomic_write(out_dir / "manifest.json", dumps(manifest))


def main(argv: list[str]) -> int:
    check_only = "--check" in argv
    try:
        entries = load_entries()
        dictionary = load_dictionary()
        errors = validate(entries, dictionary)
    except GateError as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1
    if dictionary is None:
        print("· dictionary gate skipped (no PD wordlists in data/raw/wordlists/)")
    if errors:
        for err in errors[:200]:
            print(f"✗ {err}", file=sys.stderr)
        print(f"\n{len(errors)} quality-gate violation(s). Nothing written.", file=sys.stderr)
        return 1
    enriched = sum(e.enriched for e in entries)
    print(f"✓ {len(entries)} entries passed quality gates ({enriched} enriched, {len(entries) - enriched} base)")
    if check_only:
        return 0
    manifest, chunks = build(entries)
    write(manifest, chunks)
    print(f"✓ wrote manifest ({manifest['datasetVersion']}) + {len(chunks)} section chunk(s) -> {rel(FRONTEND_DATA)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

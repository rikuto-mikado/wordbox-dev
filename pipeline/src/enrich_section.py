"""Stage 3 — incremental, section-by-section academic-English enrichment (zero mandatory cost).

Base entries (`enriched: false`) are fully playable on day 1. This stage upgrades
them one section (or one unit) at a time with paraphrases, collocations,
examples and polished senses, then flips `enriched: true`.

Workflow (all files under data/intermediate/enrichment/):

  export <sec>        write <sec>.json — a worksheet with one row per word of the
                      section (base data prefilled, enriched lists empty). Never
                      overwrites a worksheet that already has filled rows
                      unless --force.
  fill <sec>          OPTIONAL: fill empty rows with a free local LLM through
                      Ollama's structured-output API (no paid API, stdlib only).
                      Saves after every word, so it resumes after interruption.
  import <sec>        strictly validate every filled row (EnrichedFields) and
                      merge it into data/master/words.jsonl. Untouched rows stay
                      base entries; any invalid row aborts with nothing written.
  status              enriched / total per section.

Rows can equally be written by hand or in-session by Claude: edit the worksheet,
then import. Re-running import is idempotent.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from common import ENRICHMENT_DIR, MASTER, atomic_write, dumps, read_jsonl, rel, write_jsonl
from models import EnrichedFields, EnrichmentDraft, EnrichmentFile, WordEntry

INSTRUCTIONS = (
    "Fill paraphrases (2-4 academic-register synonyms, never the headword), collocations (2-3 "
    "high-frequency academic phrases + Japanese), examples (1-2 natural academic English "
    "sentences <= 220 chars + natural Japanese). You may polish coreJa (2-8 chars ideal, "
    "<= 12 hard limit) and senses (1-4; keep a sense for primaryPos). Leave a row's lists "
    "empty to keep it as a base entry. Do not change id, word or primaryPos. Never mention any exam, "
    "its section names (e.g. Task 1/2) or score bands in any text."
)


def worksheet_path(section: str) -> Path:
    return ENRICHMENT_DIR / f"{section}.json"


def load_master() -> list[WordEntry]:
    return [WordEntry.model_validate(r) for r in read_jsonl(MASTER)]


def render(sheet: EnrichmentFile) -> str:
    """Pretty enough to edit by hand, compact enough to diff: one row per line."""
    rows = ",\n    ".join(dumps(r.model_dump(mode="json")) for r in sheet.entries)
    head = dumps(sheet.sectionId)
    return f'{{\n  "sectionId": {head},\n  "instructions": {dumps(sheet.instructions)},\n  "entries": [\n    {rows}\n  ]\n}}\n'


def load_sheet(section: str) -> EnrichmentFile:
    path = worksheet_path(section)
    if not path.exists():
        raise SystemExit(f"no worksheet {rel(path)} — run `export {section}` first")
    return EnrichmentFile.model_validate_json(path.read_text(encoding="utf-8"))


def draft_for(entry: WordEntry) -> EnrichmentDraft:
    context = " / ".join(s.nuanceJa for s in entry.senses)[:240]
    return EnrichmentDraft(
        id=entry.id, word=entry.word, primaryPos=entry.primaryPos, coreJa=entry.coreJa,
        senses=list(entry.senses), paraphrases=list(entry.paraphrases),
        collocations=list(entry.collocations), examples=list(entry.examples), context=context,
    )


def export(section: str, force: bool, unit: int | None) -> int:
    words = [e for e in load_master() if e.sectionId == section and (unit is None or e.unit == unit)]
    if not words:
        raise SystemExit(f"no words in {section}" + (f" unit {unit}" if unit else ""))
    path = worksheet_path(section)
    if path.exists() and not force:
        existing = EnrichmentFile.model_validate_json(path.read_text(encoding="utf-8"))
        if any(r.touched() for r in existing.entries):
            print(f"· {rel(path)} already has filled rows — kept (use --force to regenerate)")
            return 0
    sheet = EnrichmentFile(sectionId=section, instructions=INSTRUCTIONS, entries=[draft_for(e) for e in words])
    atomic_write(path, render(sheet))
    print(f"✓ {len(words)} row(s) -> {rel(path)}")
    return 0


def merge(master: list[WordEntry], sheet: EnrichmentFile) -> tuple[list[WordEntry], int, list[str]]:
    """Pure merge: returns (new master, enriched count, errors). Errors mean nothing should be written."""
    by_id = {e.id: e for e in master}
    errors: list[str] = []
    updates: dict[str, WordEntry] = {}
    for row in sheet.entries:
        if not row.touched():
            continue
        base = by_id.get(row.id)
        if base is None or base.word != row.word or base.sectionId != sheet.sectionId:
            errors.append(f"{row.id} {row.word}: does not match a master entry in {sheet.sectionId}")
            continue
        if row.primaryPos != base.primaryPos:
            errors.append(f"{row.id} {row.word}: primaryPos is read-only here")
            continue
        try:
            fields = row.to_fields()
            updated = WordEntry.model_validate({
                **base.to_json(),
                **fields.model_dump(mode="json"),
                "enriched": True,
            })
        except ValidationError as e:
            first = e.errors()[0]
            loc = ".".join(str(p) for p in first["loc"]) or "row"
            errors.append(f"{row.id} {row.word}: {loc}: {first['msg']}")
            continue
        updates[row.id] = updated
    out = [updates.get(e.id, e) for e in master]
    return out, len(updates), errors


def import_(section: str) -> int:
    sheet = load_sheet(section)
    master = load_master()
    out, n, errors = merge(master, sheet)
    if errors:
        for err in errors:
            print(f"✗ {err}", file=sys.stderr)
        print(f"\n{len(errors)} invalid row(s). Nothing written.", file=sys.stderr)
        return 1
    write_jsonl(MASTER, (e.to_json() for e in out))
    total = sum(e.sectionId == section for e in out)
    done = sum(e.sectionId == section and e.enriched for e in out)
    print(f"✓ merged {n} enriched row(s); {section} is {done}/{total} enriched -> {rel(MASTER)}")
    return 0


# --- Optional free local LLM provider (Ollama) ----------------------------------------------

Transport = Callable[[str, dict[str, Any]], dict[str, Any]]


def http_transport(url: str, payload: dict[str, Any]) -> dict[str, Any]:
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        data: dict[str, Any] = json.loads(resp.read())
        return data


def prompt_for(row: EnrichmentDraft) -> str:
    return (
        "You write study data for Japanese learners studying academic English (B2–C2).\n"
        f"Headword: {row.word} ({row.primaryPos})\nCurrent Japanese gloss: {row.coreJa}\n"
        f"Dictionary notes: {row.context}\n\n{INSTRUCTIONS}\nReturn only JSON matching the schema; "
        f'"word" must be "{row.word}".'
    )


def generate(row: EnrichmentDraft, *, model: str, url: str, transport: Transport, attempts: int = 3) -> EnrichedFields | None:
    schema = EnrichedFields.model_json_schema()
    for _ in range(attempts):
        payload = {
            "model": model, "stream": False, "format": schema, "options": {"temperature": 0.3},
            "messages": [{"role": "user", "content": prompt_for(row)}],
        }
        try:
            reply = transport(url, payload)
            content = reply.get("message", {}).get("content", "")
            fields = EnrichedFields.model_validate_json(content)
        except (ValidationError, ValueError, urllib.error.URLError, TimeoutError):
            continue
        if fields.word != row.word or row.primaryPos not in {s.pos for s in fields.senses}:
            continue
        return fields
    return None


def fill(section: str, model: str, url: str, limit: int | None, transport: Transport = http_transport) -> int:
    sheet = load_sheet(section)
    rows = list(sheet.entries)
    done = failed = 0
    for i, row in enumerate(rows):
        if row.touched():
            continue
        if limit is not None and done >= limit:
            break
        fields = generate(row, model=model, url=url, transport=transport)
        if fields is None:
            failed += 1
            print(f"  ✗ {row.word}: no valid output after retries — left empty")
            continue
        rows[i] = row.model_copy(update={
            "coreJa": fields.coreJa, "senses": list(fields.senses), "paraphrases": list(fields.paraphrases),
            "collocations": list(fields.collocations), "examples": list(fields.examples),
        })
        sheet = sheet.model_copy(update={"entries": rows})
        atomic_write(worksheet_path(section), render(sheet))  # resumable: persist every word
        done += 1
        print(f"  ✓ {row.word}")
    print(f"✓ filled {done} row(s), {failed} failed — review, then `import {section}`")
    return 0 if failed == 0 else 1


def status() -> int:
    master = load_master()
    total = Counter(e.sectionId for e in master)
    enriched = Counter(e.sectionId for e in master if e.enriched)
    for sid in sorted(total):
        bar = "█" * (enriched[sid] * 20 // total[sid])
        print(f"{sid}  {enriched[sid]:>3}/{total[sid]:<3} {bar}")
    print(f"total {sum(enriched.values())}/{len(master)} enriched")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="enrich_section", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("export")
    ex.add_argument("section")
    ex.add_argument("--unit", type=int, choices=range(1, 6))
    ex.add_argument("--force", action="store_true")
    im = sub.add_parser("import")
    im.add_argument("section")
    fl = sub.add_parser("fill")
    fl.add_argument("section")
    fl.add_argument("--model", default="llama3.1")
    fl.add_argument("--url", default="http://127.0.0.1:11434/api/chat")
    fl.add_argument("--limit", type=int)
    sub.add_parser("status")
    a = ap.parse_args(argv)
    if a.cmd == "export":
        return export(a.section, a.force, a.unit)
    if a.cmd == "import":
        return import_(a.section)
    if a.cmd == "fill":
        return fill(a.section, a.model, a.url, a.limit)
    return status()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

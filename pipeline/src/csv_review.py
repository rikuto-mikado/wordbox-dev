"""Optional spreadsheet review of data/master/words.jsonl (Stage 3 helper).

  export [--section sec-001] [--out path.csv]   UTF-8 (with BOM, so Excel / Numbers
                                                 open Japanese correctly) CSV, one row
                                                 per word
  import path.csv [--dry-run]                    apply edited cells back to master

Editable columns: altSpellings, band, topics, primaryPos, coreJa, senses,
paraphrases, collocations, examples, enriched. Structural columns (id, word,
track, sectionId, unit) are read-only: changing them is rejected, because
sections and units are assigned by the curation import.

Cell formats: lists of strings are "a | b | c"; senses / collocations / examples
are JSON arrays (the same shape as words.jsonl). Every changed row is re-validated
as a strict WordEntry; any invalid row aborts the import with nothing written.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from common import INTERMEDIATE, MASTER, atomic_write, read_jsonl, rel, write_jsonl
from models import WordEntry

COLUMNS = (
    "id", "word", "track", "sectionId", "unit", "band", "primaryPos", "coreJa", "altSpellings", "topics",
    "enriched", "paraphrases", "senses", "collocations", "examples",
)
READ_ONLY = ("id", "word", "track", "sectionId", "unit")
SEP = " | "


def to_row(e: WordEntry) -> dict[str, str]:
    j = e.to_json()
    return {
        "id": e.id, "word": e.word, "track": e.track, "sectionId": e.sectionId, "unit": str(e.unit),
        "band": str(e.band), "primaryPos": e.primaryPos, "coreJa": e.coreJa,
        "altSpellings": SEP.join(e.altSpellings or []), "topics": SEP.join(e.topics),
        "enriched": "TRUE" if e.enriched else "FALSE", "paraphrases": SEP.join(e.paraphrases),
        "senses": json.dumps(j["senses"], ensure_ascii=False),
        "collocations": json.dumps(j["collocations"], ensure_ascii=False),
        "examples": json.dumps(j["examples"], ensure_ascii=False),
    }


def split_list(cell: str) -> list[str]:
    return [p.strip() for p in cell.split("|") if p.strip()]


def parse_bool(cell: str) -> bool:
    v = cell.strip().lower()
    if v in {"true", "1", "yes"}:
        return True
    if v in {"false", "0", "no", ""}:
        return False
    raise ValueError(f"enriched must be TRUE/FALSE (got {cell!r})")


def from_row(row: dict[str, str], base: WordEntry) -> WordEntry:
    for col in READ_ONLY:
        if row.get(col, "").strip() != str(getattr(base, col)):
            raise ValueError(f"{col} is read-only (was {getattr(base, col)!r})")
    band = row["band"].strip()
    data: dict[str, Any] = {
        **base.to_json(),
        "band": int(float(band)) if band else base.band,
        "primaryPos": row["primaryPos"].strip(),
        "coreJa": row["coreJa"].strip(),
        "topics": split_list(row["topics"]),
        "enriched": parse_bool(row["enriched"]),
        "paraphrases": split_list(row["paraphrases"]),
        "senses": json.loads(row["senses"] or "[]"),
        "collocations": json.loads(row["collocations"] or "[]"),
        "examples": json.loads(row["examples"] or "[]"),
    }
    alts = split_list(row["altSpellings"])
    if alts:
        data["altSpellings"] = alts
    else:
        data.pop("altSpellings", None)
    return WordEntry.model_validate(data)


def render_csv(entries: list[WordEntry]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=COLUMNS, lineterminator="\n")
    w.writeheader()
    for e in entries:
        w.writerow(to_row(e))
    return "﻿" + buf.getvalue()


def apply_csv(text: str, master: list[WordEntry]) -> tuple[list[WordEntry], int, list[str]]:
    """Pure: returns (new master, changed count, errors)."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    missing = [c for c in COLUMNS if c not in (reader.fieldnames or [])]
    if missing:
        return master, 0, [f"missing column(s): {missing}"]
    by_id = {e.id: e for e in master}
    updates: dict[str, WordEntry] = {}
    errors: list[str] = []
    for n, row in enumerate(reader, 2):
        base = by_id.get(row.get("id", "").strip())
        if base is None:
            errors.append(f"line {n}: unknown id {row.get('id')!r}")
            continue
        try:
            new = from_row(row, base)
        except ValidationError as e:
            first = e.errors()[0]
            errors.append(f"line {n} {base.id} {base.word}: {'.'.join(map(str, first['loc']))}: {first['msg']}")
            continue
        except (ValueError, json.JSONDecodeError) as e:
            errors.append(f"line {n} {base.id} {base.word}: {e}")
            continue
        if new != base:
            updates[base.id] = new
    return [updates.get(e.id, e) for e in master], len(updates), errors


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="csv_review", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("export")
    ex.add_argument("--section")
    ex.add_argument("--out", type=Path)
    im = sub.add_parser("import")
    im.add_argument("path", type=Path)
    im.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)

    master = [WordEntry.model_validate(r) for r in read_jsonl(MASTER)]
    if a.cmd == "export":
        rows = [e for e in master if a.section is None or e.sectionId == a.section]
        if not rows:
            raise SystemExit(f"no words in {a.section}")
        out = a.out or INTERMEDIATE / "review" / f"{a.section or 'all'}.csv"
        atomic_write(out, render_csv(rows))
        print(f"✓ {len(rows)} row(s) -> {rel(out)}")
        return 0

    new, changed, errors = apply_csv(a.path.read_text(encoding="utf-8-sig"), master)
    if errors:
        for err in errors:
            print(f"✗ {err}", file=sys.stderr)
        print(f"\n{len(errors)} invalid row(s). Nothing written.", file=sys.stderr)
        return 1
    if a.dry_run:
        print(f"· {changed} row(s) would change (dry run)")
        return 0
    write_jsonl(MASTER, (e.to_json() for e in new))
    print(f"✓ applied {changed} changed row(s) -> {rel(MASTER)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

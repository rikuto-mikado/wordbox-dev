"""Shared paths, deterministic JSON I/O and small text helpers for every pipeline stage."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
import urllib.request
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
RAW = DATA / "raw"
INTERMEDIATE = DATA / "intermediate"
CURATION_DIR = INTERMEDIATE / "curation"
ENRICHMENT_DIR = INTERMEDIATE / "enrichment"
MASTER = DATA / "master" / "words.jsonl"
FRONTEND_DATA = ROOT / "frontend" / "public" / "data"

# ejdict-hand (kujirahand/EJDict) — Public Domain / CC0. Pinned for reproducible builds.
EJDICT_REPO = "kujirahand/EJDict"
EJDICT_COMMIT = "d4b521ef23575eab18dc2b5fb40e12ae12a5fc9b"
EJDICT_DIR = RAW / "ejdict" / EJDICT_COMMIT[:12]
EJDICT_CLEAN = INTERMEDIATE / "ejdict_clean.jsonl"
INFLECTIONS = INTERMEDIATE / "inflections.json"

# Validation wordlists (PD / Unlicense)
WORDLIST_DIR = RAW / "wordlists"

CORPUS_DIR = RAW / "corpora"
CORPUS_STATS = INTERMEDIATE / "corpus_stats.json"
CANDIDATES = INTERMEDIATE / "candidates.jsonl"

USER_AGENT = "wordbox-pipeline/0.2 (offline vocabulary build)"


def dumps(obj: Any, *, pretty: bool = False) -> str:
    if pretty:
        return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=False) + "\n"
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def digest(text: str, n: int = 12) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:n]


def atomic_write(path: Path, text: str) -> None:
    """Write via a temp file + rename so an interrupted stage never leaves a torn file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def read_jsonl(path: Path) -> Iterator[dict[str, Any]]:
    with path.open(encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            if line.strip():
                try:
                    yield json.loads(line)
                except json.JSONDecodeError as e:
                    raise ValueError(f"{path.name}:{n}: invalid JSON ({e})") from e


def write_jsonl(path: Path, rows: Iterable[dict[str, Any]]) -> int:
    lines = [dumps(r) for r in rows]
    atomic_write(path, "".join(f"{line}\n" for line in lines))
    return len(lines)


def fetch(url: str, dest: Path, *, timeout: int = 60) -> Path:
    """Download once (resumable: an existing file is reused, partial downloads are never kept)."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 — fixed https URLs only
        body = res.read()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    tmp.write_bytes(body)
    os.replace(tmp, dest)
    return dest


def rel(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)

"""Stage 1 — ingest & mechanically clean ejdict-hand (Public Domain / CC0).

    uv run src/ingest_ejdict.py            # fetch (once) + clean
    uv run src/ingest_ejdict.py --offline  # never touch the network

Inputs   data/raw/ejdict/<commit>/{a..z}.txt  (downloaded at a pinned commit)
Outputs  data/intermediate/ejdict_clean.jsonl  one lemma per line, sorted by word
         data/intermediate/inflections.json    inflected form -> lemma (corpus lemmatiser)

Idempotent: the download is cached, and outputs are rewritten atomically from scratch.
"""

from __future__ import annotations

import string
import sys
from collections import Counter
from dataclasses import dataclass, field

import jatext
from common import EJDICT_CLEAN, EJDICT_COMMIT, EJDICT_DIR, EJDICT_REPO, INFLECTIONS, atomic_write, dumps, fetch, rel, write_jsonl

LETTERS = string.ascii_lowercase
MIN_LEN = 3
NUANCE_MAX = 160
SENSE_JA_MAX = 40

# Rule-based UK/US pairs. ejdict usually lists both spellings in one headword; these catch the rest.
UK_US_RULES: tuple[tuple[str, str], ...] = (
    ("isation", "ization"), ("ise", "ize"), ("ised", "ized"), ("ising", "izing"),
    ("yse", "yze"), ("our", "or"), ("tre", "ter"), ("ogue", "og"), ("ence", "ense"),
    ("ll", "l"), ("mme", "m"),
)


def is_uk(spelling: str, other: str) -> bool:
    """True when `spelling` is the British member of a UK/US pair (Wordbox headwords are UK-primary)."""
    for uk, us in UK_US_RULES:
        if spelling.endswith(uk) and other.endswith(us) and spelling[: -len(uk)] == other[: -len(us)]:
            return True
        # internal -our-/-or- (behaviour/behavior, favourite/favorite), -tre-/-ter- (centre/center)
        for a, b in (("our", "or"), ("tre", "ter")):
            if a in spelling and spelling.replace(a, b, 1) == other:
                return True
    return False


@dataclass
class Clean:
    word: str
    alts: list[str]
    senses: list[dict[str, str]]  # {pos, ja, nuanceJa}
    coreJa: str
    primaryPos: str
    glosses: list[str] = field(default_factory=list)

    def to_json(self) -> dict[str, object]:
        out: dict[str, object] = {"word": self.word}
        if self.alts:
            out["altSpellings"] = self.alts
        out |= {"primaryPos": self.primaryPos, "coreJa": self.coreJa, "senses": self.senses, "glosses": self.glosses}
        return out


def source_files() -> list[str]:
    return [f"{c}.txt" for c in LETTERS]


def download() -> None:
    base = f"https://raw.githubusercontent.com/{EJDICT_REPO}/{EJDICT_COMMIT}"
    for name in source_files():
        fetch(f"{base}/src/{name}", EJDICT_DIR / name)
    fetch(f"{base}/frequency/2000.txt", EJDICT_DIR / "frequency-2000.txt")


def read_raw() -> list[tuple[list[str], str]]:
    rows: list[tuple[list[str], str]] = []
    for name in source_files():
        path = EJDICT_DIR / name
        if not path.exists():
            raise SystemExit(f"missing {rel(path)} — run without --offline to download ejdict-hand")
        for line in path.read_text(encoding="utf-8").splitlines():
            if "\t" not in line:
                continue
            heads, definition = line.split("\t", 1)
            rows.append(([h.strip() for h in heads.split(",") if h.strip()], definition.strip()))
    return rows


def pick_primary(heads: list[str]) -> tuple[str, list[str]]:
    """UK spelling first (project convention); the others become altSpellings."""
    ordered = list(dict.fromkeys(heads))
    for h in ordered:
        if any(is_uk(h, o) for o in ordered if o != h):
            return h, [o for o in ordered if o != h]
    return ordered[0], ordered[1:]


def clean_entry(word: str, alts: list[str], senses_raw: list[str]) -> Clean | None:
    usable = [s for s in senses_raw if not jatext.is_dropped_sense(s) and jatext.reference(s) is None]
    if not usable:
        return None
    tagged = [(jatext.guess_pos_ja(s), s) for s in usable]
    present = list(dict.fromkeys(p for p, _ in tagged))
    hint = jatext.suffix_pos(word)
    primary = hint if hint in present else present[0]

    senses: list[dict[str, str]] = []
    for pos in [primary, *[p for p in present if p != primary]]:
        group = [s for p, s in tagged if p == pos]
        options = [o for s in group for o in jatext.gloss_options(s)]
        ja = jatext.best_core(options, SENSE_JA_MAX)
        if not ja:
            continue
        nuance = " / ".join(jatext.dedupe_gloss(g) for s in group if (g := jatext.clean_gloss(s)))
        senses.append({"pos": pos, "ja": ja, "nuanceJa": (nuance[: NUANCE_MAX - 1] + "…") if len(nuance) > NUANCE_MAX else nuance})
    if not senses or senses[0]["pos"] != primary:
        return None

    primary_opts = [o for p, s in tagged if p == primary for o in jatext.gloss_options(s)]
    core = jatext.best_core(primary_opts)
    if not core:
        return None
    return Clean(word, alts, senses, core, primary, glosses=[jatext.clean_gloss(s) for s in usable[:4]])


def run(offline: bool) -> int:
    if not offline:
        download()
    rows = read_raw()
    stats: Counter[str] = Counter()
    by_word: dict[str, tuple[list[str], list[str]]] = {}
    inflections: dict[str, str] = {}

    for heads, definition in rows:
        stats["raw"] += 1
        if any(not h.isascii() or not h.isalpha() for h in heads):
            stats["non-alphabetic / multi-word"] += 1
            continue
        if any(h != h.lower() for h in heads):
            stats["proper noun / acronym"] += 1
            continue
        heads = [h for h in heads if len(h) >= MIN_LEN]
        if not heads:
            stats["too short"] += 1
            continue
        lemma = jatext.inflection_of(definition)
        if lemma:
            for h in heads:
                inflections[h] = lemma
            stats["inflected form"] += 1
            continue
        word, alts = pick_primary(heads)
        senses = jatext.split_senses(definition)
        if word in by_word:  # duplicate headword rows: merge senses
            prev_alts, prev_senses = by_word[word]
            by_word[word] = (sorted(set(prev_alts) | set(alts)), prev_senses + senses)
        else:
            by_word[word] = (alts, senses)

    # Resolve pure cross-references (academia → =academe) one hop.
    resolved: dict[str, list[str]] = {}
    for word, (_, senses) in by_word.items():
        out: list[str] = []
        for s in senses:
            ref = jatext.reference(s)
            if ref and ref in by_word and ref != word:
                out.extend(x for x in by_word[ref][1] if jatext.reference(x) is None)
            else:
                out.append(s)
        resolved[word] = out

    cleaned: list[Clean] = []
    for word in sorted(by_word):
        entry = clean_entry(word, by_word[word][0], resolved[word])
        if entry is None:
            stats["archaic / abbreviation / no usable gloss"] += 1
            continue
        cleaned.append(entry)

    n = write_jsonl(EJDICT_CLEAN, (c.to_json() for c in cleaned))
    atomic_write(INFLECTIONS, dumps(dict(sorted(inflections.items()))))
    for k, v in stats.items():
        print(f"  {k:<42} {v:>6}")
    print(f"✓ {n} clean lemmas -> {rel(EJDICT_CLEAN)}  ({len(inflections)} inflections -> {rel(INFLECTIONS)})")
    return 0


if __name__ == "__main__":
    sys.exit(run(offline="--offline" in sys.argv[1:]))

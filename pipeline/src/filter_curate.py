"""Stage 2 — prune ejdict-hand to academic-English (B2–C2) candidates, then a Claude/human curation loop.

    uv run src/filter_curate.py prefilter [--limit 4000]   # candidates.jsonl (scored, suggested fields)
    uv run src/filter_curate.py export [--size 200]        # data/intermediate/curation/batch-NNN.json
    (curate: set "keep", fix coreJa / primaryPos / band / track / topics, optionally add items)
    uv run src/filter_curate.py import [--allow-undecided] # merge kept words into data/master/words.jsonl
    uv run src/filter_curate.py reslice [--track academic-core] [--dry-run]
                                                           # re-sort a track B2 -> C1 -> C2 and re-pack it
    uv run src/filter_curate.py status

Everything is deterministic and idempotent:
  * prefilter/export are pure functions of the Stage 1/2a outputs; export never overwrites a
    batch that already holds decisions (use --force to regenerate).
  * import never changes an existing master entry; new words get the next stable IDs and are
    packed into 100-word sections / 20-word units per track.
  * reslice is the one explicit exception: it re-orders a single track by level (enriched words
    first within each level, then the current id, i.e. curation rank) and renumbers that track's
    own ids, sections and units in the new order. Every field except id/sectionId/unit is kept
    verbatim, other tracks are untouched, and re-running it changes nothing.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from common import CANDIDATES, CORPUS_STATS, CURATION_DIR, EJDICT_CLEAN, EJDICT_DIR, MASTER, WORDLIST_DIR, atomic_write, dumps, read_jsonl, rel, write_jsonl
from models import SECTION_SIZE, TOPIC_IDS, UNITS_PER_SECTION, CurationBatch, CurationItem, WordEntry, WordSense

INSTRUCTIONS = (
    "For every item set keep=true/false. Keep academic English (B2–C2) words an advanced "
    "learner should actively know; drop jargon, archaic, offensive, overly basic or ambiguous items. "
    "For kept items refine coreJa into a crisp game-ready gloss (2–8 chars ideal, 12 max), and check "
    "primaryPos, band (6 = B2 common / 7 = C1 core academic / 8 = C2 advanced), track (academic-core | ielts-topics) "
    "and 1–2 topics. You may append new items (with senses) for important words ejdict-hand lacks."
)

CONNECTIVE_ADVERBS = {
    "consequently", "subsequently", "ultimately", "approximately", "relatively", "predominantly",
    "nevertheless", "furthermore", "moreover", "therefore", "thereby", "hence", "thus", "whereas",
    "notably", "primarily", "arguably", "inevitably", "increasingly", "respectively", "virtually",
}
GENERIC_TOPIC = "science-research"

# Function words ejdict also lists as content lemmas ("are" = 100 m², "its", "two" …).
STOPWORDS = set("""
a about above across after again against all also although am among an and another any are around as at be because been
before being below between both but by can cannot could did do does doing down during each either else ever every few for
from further had has have having he her here hers herself him himself his how however i if in into is it its itself just
least less many may me might mine more most much must my myself neither no nor not now of off often on once one only onto
or other others otherwise our ours ourselves out over own per perhaps quite rather same several shall she should since so
some such than that the their theirs them themselves then there these they this those though through throughout till to
too toward towards two three four five six seven eight nine ten under until up upon us very via was we were what whatever
when whenever where wherever whether which while who whoever whom whose why will with within without would yet you your
yours yourself yourselves including given following concerning regarding respecting during unless whereby whereas
""".split()) - {"whereas"}

# Japanese gloss cues → Core Topics theme (checked against the refined gloss + first senses).
JA_TOPIC_CUES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("environment", ("環境", "汚染", "気候", "生態", "温暖", "排出", "絶滅", "森林", "大気", "廃棄")),
    ("energy", ("エネルギー", "電力", "燃料", "発電", "原子力", "石油", "電気")),
    ("healthcare", ("医", "病", "健康", "治療", "患者", "薬", "症", "感染", "保健", "栄養")),
    ("education", ("教育", "学校", "授業", "学生", "生徒", "教師", "学習", "大学", "試験", "学位")),
    ("crime-law", ("犯罪", "法律", "裁判", "刑", "訴", "違反", "警察", "弁護", "証拠", "罰")),
    ("economy", ("経済", "金融", "財政", "市場", "貿易", "投資", "利益", "価格", "税", "通貨", "商業", "収入")),
    ("agriculture-food", ("農", "食", "作物", "家畜", "栽培", "収穫", "穀物")),
    ("transportation", ("交通", "輸送", "運輸", "車", "道路", "航空", "鉄道", "乗客")),
    ("urbanization", ("都市", "住宅", "郊外", "建築", "地域社会")),
    ("demographics", ("人口", "移民", "世代", "出生", "高齢")),
    ("government-policy", ("政府", "政策", "行政", "国家", "議会", "選挙", "政治", "規制", "法案")),
    ("technology", ("技術", "コンピュータ", "機械", "電子", "装置", "デジタル", "情報")),
    ("media", ("報道", "新聞", "放送", "広告", "出版", "記事", "メディア")),
    ("culture-arts", ("芸術", "文化", "音楽", "美術", "文学", "伝統", "演劇", "宗教")),
    ("psychology", ("心理", "精神", "感情", "意識", "記憶", "認知", "行動", "性格")),
    ("ethics", ("倫理", "道徳", "正義", "公正", "権利", "差別")),
    ("work-career", ("雇用", "職", "労働", "仕事", "従業員", "給料", "経営")),
    ("globalization", ("国際", "世界的", "外国", "多国籍", "グローバル")),
    ("communication", ("伝達", "言語", "会話", "表現", "意思疎通", "議論")),
    ("science-research", ("科学", "研究", "実験", "理論", "分析", "調査", "データ")),
)


# --- helpers -----------------------------------------------------------------------------


def load_master() -> list[WordEntry]:
    if not MASTER.exists():
        return []
    out: list[WordEntry] = []
    for n, row in enumerate(read_jsonl(MASTER), 1):
        try:
            out.append(WordEntry.model_validate(row))
        except ValidationError as e:
            raise SystemExit(f"{rel(MASTER)}:{n}: {e}") from e
    return out


def load_wordlist() -> set[str]:
    words: set[str] = set()
    for f in sorted(WORDLIST_DIR.glob("*.txt")):
        words.update(w.strip().lower() for w in f.read_text(encoding="utf-8", errors="ignore").splitlines())
    return words


def basic_words() -> set[str]:
    path = EJDICT_DIR / "frequency-2000.txt"
    return {w.strip().lower() for w in path.read_text(encoding="utf-8").splitlines()} if path.exists() else set()


def score(stat: dict[str, Any], n_domains: int) -> float:
    f = float(stat["f"])
    r = int(stat["r"])
    lift = max(stat["t"].values(), default=0.0)
    return round(math.log10(f + 1) * (0.4 + r / n_domains) + 0.25 * min(lift, 4.0), 4)


def ja_topics(entry: dict[str, Any]) -> list[str]:
    text = entry["coreJa"] + " " + " ".join(entry["glosses"][:2])
    return [topic for topic, cues in JA_TOPIC_CUES if any(c in text for c in cues)]


def suggest_topics(stat: dict[str, Any], entry: dict[str, Any]) -> list[str]:
    """Meaning-based cues first (precise), then corpus lift (≥ 1.5) as support."""
    out = ja_topics(entry)[:2]
    # Corpus lift only means something for words that are not spread evenly across every field.
    if int(stat["r"]) <= 20:
        for t, lift in stat["t"].items():
            if len(out) < 2 and lift >= 2.0 and t not in out:
                out.append(t)
    return out[:2] or [GENERIC_TOPIC]


def suggest_track(stat: dict[str, Any], entry: dict[str, Any], topics: list[str]) -> str:
    """ielts-topics (frozen id; shown as Core Topics) = vocabulary clearly owned by one theme; academic-core = general academic."""
    specific = topics[0] != GENERIC_TOPIC and (bool(ja_topics(entry)) or max(stat["t"].values(), default=0.0) >= 2.5)
    return "ielts-topics" if specific and int(stat["r"]) <= 20 else "academic-core"


# --- prefilter ----------------------------------------------------------------------------


def prefilter(limit: int) -> int:
    stats = json.loads(CORPUS_STATS.read_text(encoding="utf-8"))
    n_domains = len(stats["domains"])
    corpus: dict[str, dict[str, Any]] = stats["words"]
    valid = load_wordlist()
    if not valid:
        raise SystemExit(f"no validation wordlists in {rel(WORDLIST_DIR)} (see docs/DATA_PIPELINE.md)")
    basic = basic_words()
    master = load_master()
    taken = {e.word for e in master} | {a for e in master for a in (e.altSpellings or [])}
    clean = {r["word"]: r for r in read_jsonl(EJDICT_CLEAN)}

    reasons: Counter[str] = Counter()
    rows: list[dict[str, Any]] = []
    for word, entry in clean.items():
        st = corpus.get(word)
        if word in STOPWORDS:
            reasons["function word"] += 1
        elif word in taken:
            reasons["already in master"] += 1
        elif word not in valid:
            reasons["not in PD/Unlicense wordlists"] += 1
        elif word in basic:
            reasons["too basic (ejdict 2000)"] += 1
        elif st is None or float(st["f"]) < 1.0:
            reasons["too rare in PD/CC0 corpora"] += 1
        elif int(st["r"]) < 3 and max(st["t"].values(), default=0.0) < 2.0:
            reasons["single-domain jargon"] += 1
        elif (
            word.endswith("ly") and entry["primaryPos"] == "adverb" and word not in CONNECTIVE_ADVERBS
            and any(base in clean and base in corpus for base in (word[:-2], word[:-3] + "y", word[:-2] + "e", word[:-1]))
            and float(st["f"]) < 20
        ):
            reasons["-ly adverb of a candidate adjective"] += 1
        else:
            rows.append({
                "word": word,
                **({"altSpellings": entry["altSpellings"]} if entry.get("altSpellings") else {}),
                "primaryPos": entry["primaryPos"],
                "coreJa": entry["coreJa"],
                "glosses": entry["glosses"],
                "f": st["f"], "r": st["r"],
                "topics": (topics := suggest_topics(st, entry)),
                "track": suggest_track(st, entry, topics),
                "score": score(st, n_domains),
            })

    rows.sort(key=lambda r: (-r["score"], r["word"]))
    rows = rows[:limit]
    # Band by corpus frequency within the pool: common 40% → 6, next 40% → 7, rarest 20% → 8.
    by_freq = sorted(rows, key=lambda r: (-float(r["f"]), r["word"]))
    for i, r in enumerate(by_freq):
        r["band"] = 6 if i < len(rows) * 0.4 else 7 if i < len(rows) * 0.8 else 8
    write_jsonl(CANDIDATES, rows)
    for k, v in reasons.most_common():
        print(f"  dropped {k:<40} {v:>6}")
    print(f"✓ {len(rows)} candidates -> {rel(CANDIDATES)}")
    return 0


# --- export / import --------------------------------------------------------------------------


def batch_path(n: int) -> Path:
    return CURATION_DIR / f"batch-{n:03d}.json"


def render_batch(batch: CurationBatch) -> str:
    """One item per line: easy to review and diff, still plain JSON."""
    items = ",\n".join("    " + dumps(i.model_dump(mode="json", exclude_none=True)) for i in batch.items)
    return f'{{\n  "batch": {json.dumps(batch.batch)},\n  "instructions": {json.dumps(batch.instructions, ensure_ascii=False)},\n  "items": [\n{items}\n  ]\n}}\n'


def has_decisions(path: Path) -> bool:
    if not path.exists():
        return False
    data = json.loads(path.read_text(encoding="utf-8"))
    return any(i.get("keep") is not None for i in data.get("items", []))


def export(size: int, force: bool) -> int:
    rows = list(read_jsonl(CANDIDATES))
    written = skipped = 0
    for b, start in enumerate(range(0, len(rows), size), 1):
        path = batch_path(b)
        if has_decisions(path) and not force:
            skipped += 1
            continue
        items = [
            CurationItem(
                word=r["word"], keep=None, coreJa=r["coreJa"], primaryPos=r["primaryPos"], band=r["band"],
                track=r["track"], topics=r["topics"], altSpellings=r.get("altSpellings", []),
                score=r["score"], glosses=r["glosses"],
            )
            for r in rows[start : start + size]
        ]
        atomic_write(path, render_batch(CurationBatch(batch=f"batch-{b:03d}", instructions=INSTRUCTIONS, items=items)))
        written += 1
    print(f"✓ exported {written} batch file(s) to {rel(CURATION_DIR)} ({skipped} with decisions kept)")
    return 0


def load_batches() -> list[CurationBatch]:
    out: list[CurationBatch] = []
    for path in sorted(CURATION_DIR.glob("batch-*.json")):
        try:
            out.append(CurationBatch.model_validate_json(path.read_text(encoding="utf-8"), strict=True))
        except ValidationError as e:
            raise SystemExit(f"{rel(path)}: {e}") from e
    return out


def senses_for(item: CurationItem, clean: dict[str, dict[str, Any]]) -> list[WordSense]:
    """Curator senses win; otherwise ejdict senses reordered so primaryPos leads with the refined gloss."""
    if item.senses:
        senses = list(item.senses)
    else:
        raw = clean.get(item.word, {}).get("senses", [])
        senses = [WordSense.model_validate(s) for s in raw]
    primary = [s for s in senses if s.pos == item.primaryPos]
    rest = [s for s in senses if s.pos != item.primaryPos]
    if primary:
        head = primary[0]
        lead = WordSense(pos=head.pos, ja=item.coreJa.strip(), nuanceJa=head.nuanceJa) if not item.senses else head
    elif rest:
        # The curator corrected ejdict's POS guess: relabel its leading sense rather than keep a wrong one.
        lead = WordSense(pos=item.primaryPos, ja=item.coreJa.strip(), nuanceJa=rest[0].nuanceJa)
        rest = rest[1:]
    else:
        lead = WordSense(pos=item.primaryPos, ja=item.coreJa.strip(), nuanceJa=item.coreJa.strip())
    return [lead, *primary[1:], *rest][:4]


def pack_units(n: int) -> list[int]:
    """Unit numbers for a section of n words: 20 per unit, a short final section spread evenly."""
    if n >= SECTION_SIZE:
        return [i // (SECTION_SIZE // UNITS_PER_SECTION) + 1 for i in range(n)]
    return [i * UNITS_PER_SECTION // n + 1 for i in range(n)]


def track_order(item: CurationItem) -> tuple[Any, ...]:
    if item.track == "ielts-topics":
        return (TOPIC_IDS.index(item.topics[0]), item.band, -item.score, item.word)
    return (item.band, -item.score, item.word)


def import_(allow_undecided: bool) -> int:
    master = load_master()
    clean = {r["word"]: r for r in read_jsonl(EJDICT_CLEAN)}
    batches = load_batches()
    if not batches:
        raise SystemExit(f"no batch files in {rel(CURATION_DIR)} — run export first")

    undecided = [i.word for b in batches for i in b.items if i.keep is None]
    if undecided and not allow_undecided:
        raise SystemExit(f"{len(undecided)} undecided item(s) (e.g. {', '.join(undecided[:5])}); decide them or pass --allow-undecided")

    taken = {e.word for e in master} | {a for e in master for a in (e.altSpellings or [])}
    kept: dict[str, CurationItem] = {}
    for b in batches:
        for i in b.items:
            if i.keep and i.word not in taken and i.word not in kept:
                if i.word not in clean and not i.senses:
                    raise SystemExit(f"{b.batch}: {i.word!r} is not in ejdict-hand — curator-added words need senses")
                kept[i.word] = i
    # A kept word that is another kept word's alt spelling is a duplicate.
    alts = {a for i in kept.values() for a in i.altSpellings}
    dupes = sorted(w for w in kept if w in alts)
    if dupes:
        raise SystemExit(f"kept words duplicate other items' altSpellings: {dupes}")

    next_id = max((int(e.id[3:]) for e in master), default=0) + 1
    next_sec = max((int(e.sectionId[4:]) for e in master), default=0) + 1
    out = list(master)
    added = 0
    for track in ("academic-core", "ielts-topics"):
        items = sorted((i for i in kept.values() if i.track == track), key=track_order)
        # Top up this track's short final section first (its units are re-spread evenly).
        track_secs = sorted({e.sectionId for e in out if e.track == track})
        queue: list[tuple[str, CurationItem | WordEntry]] = []
        if track_secs:
            last = track_secs[-1]
            existing = [e for e in out if e.sectionId == last]
            if len(existing) < SECTION_SIZE:
                out = [e for e in out if e.sectionId != last]
                room = SECTION_SIZE - len(existing)
                section = [*existing, *items[:room]]
                items = items[room:]
                queue.extend((last, x) for x in section)
        for start in range(0, len(items), SECTION_SIZE):
            sid = f"sec-{next_sec:03d}"
            next_sec += 1
            queue.extend((sid, x) for x in items[start : start + SECTION_SIZE])

        by_sec: dict[str, list[CurationItem | WordEntry]] = {}
        for sid, x in queue:
            by_sec.setdefault(sid, []).append(x)
        for sid, members in by_sec.items():
            for unit, x in zip(pack_units(len(members)), members, strict=True):
                if isinstance(x, WordEntry):
                    out.append(x.model_copy(update={"unit": unit}))
                    continue
                entry = WordEntry.model_validate({
                    "id": f"wb-{next_id:04d}", "word": x.word,
                    **({"altSpellings": sorted(set(x.altSpellings))} if x.altSpellings else {}),
                    "track": x.track, "sectionId": sid, "unit": unit, "band": x.band, "topics": list(x.topics),
                    "primaryPos": x.primaryPos, "coreJa": x.coreJa.strip(),
                    "senses": [s.model_dump() for s in senses_for(x, clean)],
                    "paraphrases": [], "collocations": [], "examples": [], "enriched": False,
                })
                next_id += 1
                added += 1
                out.append(entry)

    out.sort(key=lambda e: int(e.id[3:]))
    write_jsonl(MASTER, (e.to_json() for e in out))
    print(f"✓ imported {added} new word(s); master now {len(out)} entries -> {rel(MASTER)}")
    return 0


def refresh_senses() -> int:
    """Re-derive senses of base (un-enriched) entries from the current ejdict_clean output.

    Lets a parser fix in Stage 1 reach words that were already imported. The entry's
    curated primaryPos / coreJa are kept; enriched entries are never touched. Idempotent.
    """
    master = load_master()
    clean = {r["word"]: r for r in read_jsonl(EJDICT_CLEAN)}
    items = {i.word: i for b in load_batches() for i in b.items if i.keep}
    out: list[WordEntry] = []
    changed = 0
    for e in master:
        item = items.get(e.word)
        if e.enriched or item is None or (item.senses is None and e.word not in clean):
            out.append(e)
            continue
        current = item.model_copy(update={"primaryPos": e.primaryPos, "coreJa": e.coreJa})
        senses = senses_for(current, clean)
        updated = e.model_copy(update={"senses": senses})
        if updated != e:
            WordEntry.model_validate(updated.to_json())
            changed += 1
        out.append(updated)
    write_jsonl(MASTER, (e.to_json() for e in out))
    print(f"✓ refreshed senses of {changed} base entr{'y' if changed == 1 else 'ies'} -> {rel(MASTER)}")
    return 0


def reslice_order(e: WordEntry) -> tuple[int, bool, int]:
    """Level first (B2 -> C1 -> C2), enriched words first within a level, then current id."""
    return (e.band, not e.enriched, int(e.id[3:]))


def reslice(entries: list[WordEntry], track: str) -> tuple[list[WordEntry], int]:
    """Pure: re-sort `track` by reslice_order and re-pack it into its own ids and sections.

    The track keeps exactly its current id set and section ids (both reassigned in sorted
    order), so other tracks and the file's id ordering are unaffected. Returns the new master
    (sorted by id) and how many entries changed.
    """
    members = [e for e in entries if e.track == track]
    if not members:
        raise ValueError(f"no entries in track {track!r}")
    ordered = sorted(members, key=reslice_order)
    ids = sorted((e.id for e in members), key=lambda i: int(i[3:]))
    sids = sorted({e.sectionId for e in members})
    needed = math.ceil(len(members) / SECTION_SIZE)
    if len(sids) != needed:
        raise ValueError(f"{track}: {len(members)} words span {len(sids)} sections (expected {needed}); fix the structure first")
    out: list[WordEntry] = []
    changed = 0
    for k, start in enumerate(range(0, len(ordered), SECTION_SIZE)):
        chunk = ordered[start : start + SECTION_SIZE]
        for j, (e, unit) in enumerate(zip(chunk, pack_units(len(chunk)), strict=True)):
            new = e.model_copy(update={"id": ids[start + j], "sectionId": sids[k], "unit": unit})
            changed += new != e
            out.append(new)
    rest = [e for e in entries if e.track != track]
    return sorted([*rest, *out], key=lambda e: int(e.id[3:])), changed


def reslice_cmd(track: str, dry_run: bool) -> int:
    master = load_master()
    out, changed = reslice(master, track)
    for sid in sorted({e.sectionId for e in out if e.track == track}):
        sec = [e for e in out if e.sectionId == sid]
        bands = Counter(e.band for e in sec)
        mix = " ".join(f"{LEVEL[b]}:{bands[b]}" for b in sorted(bands))
        print(f"{sid}  {len(sec):>3} words  {mix:<18} enriched {sum(e.enriched for e in sec):>3}")
    if dry_run:
        print(f"· dry run: {changed} entr{'y' if changed == 1 else 'ies'} would change")
        return 0
    if changed:
        write_jsonl(MASTER, (e.to_json() for e in out))
    print(f"✓ resliced {track}: {changed} entr{'y' if changed == 1 else 'ies'} changed -> {rel(MASTER)}")
    return 0


LEVEL = {6: "B2", 7: "C1", 8: "C2"}


def status() -> int:
    batches = load_batches()
    c = Counter("keep" if i.keep else "drop" if i.keep is False else "undecided" for b in batches for i in b.items)
    print(f"{len(batches)} batches · kept {c['keep']} · dropped {c['drop']} · undecided {c['undecided']}")
    print(f"master: {len(load_master())} entries")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("prefilter")
    p.add_argument("--limit", type=int, default=4000)
    e = sub.add_parser("export")
    e.add_argument("--size", type=int, default=200)
    e.add_argument("--force", action="store_true")
    i = sub.add_parser("import")
    i.add_argument("--allow-undecided", action="store_true")
    sub.add_parser("refresh-senses")
    r = sub.add_parser("reslice")
    r.add_argument("--track", default="academic-core", choices=["academic-core", "ielts-topics"])
    r.add_argument("--dry-run", action="store_true")
    sub.add_parser("status")
    a = ap.parse_args(argv)
    if a.cmd == "prefilter":
        return prefilter(a.limit)
    if a.cmd == "export":
        return export(a.size, a.force)
    if a.cmd == "import":
        return import_(a.allow_undecided)
    if a.cmd == "refresh-senses":
        return refresh_senses()
    if a.cmd == "reslice":
        return reslice_cmd(a.track, a.dry_run)
    return status()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

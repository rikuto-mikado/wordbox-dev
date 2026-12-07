# Lexflare — Clean-Room Vocabulary Pipeline & Schema (`docs/DATA_PIPELINE.md`)

## 1. Clean-Room & Zero-Cost Licensing Policy

All vocabulary assets in Lexflare must be **100% self-owned, zero-cost to build, and free of attribution or share-alike (CC BY-SA) obligations**.

- **Prohibited Sources**: Any word list or dictionary extract carrying CC BY-SA, CC BY, or restrictive redistribution terms (e.g., NGSL, NAWL, CEFR-J Wordlist, kaikki.org / Wiktionary dumps).
- **Permitted Sources**:
  1. **`ejdict-hand` (`kujirahand/EJDict`) — Public Domain / CC0**: ~47,000 English headwords with Japanese definitions, freely usable, modifiable, and redistributable for personal or commercial use with zero attribution required.
  2. **Public Domain (PD) / CC0 / Unlicense** English corpora & validation wordlists (e.g., arXiv CC0 abstracts, U.S. government PD texts, Project Gutenberg PD, `12dicts` [PD], DWYL `words_alpha` [Unlicense]). The current build uses arXiv API abstracts (CC0 metadata), Federal Register abstracts (US Government works) and DWYL `words_alpha`. `12dicts` is optional: drop its lists into `data/raw/wordlists/` and the dictionary gate picks them up.
  3. **Zero-Cost Curation & Enrichment**: In-session agent curation (Claude) or optional free local/tier LLM enrichment without any mandatory paid API dependency.

---

## 2. Four-Stage Zero-Cost Vocabulary Pipeline

Target corpus size: **3,000–5,000 curated headwords** covering academic English at Level B2–C2 (internal `band` 6–8). The current production corpus has **2,680** words (see SPEC §2). More can be added at any time by re-running Stage 2 with a larger `--limit` and new batches.

All stages live in `pipeline/src/`, run with `uv` (Python 3.11+, Pydantic v2, no paid API), and share:

- `common.py`: paths, deterministic JSON I/O, atomic writes (temp file + `os.replace`), and a cached, resumable `fetch`.
- `models.py`: **strict Pydantic models** (`strict=True, extra="forbid"`) that every stage validates through. These are `WordEntry` (§3), `CurationItem`/`CurationBatch`, and `EnrichedFields`/`EnrichmentDraft`/`EnrichmentFile`.
- `jatext.py`: pure ejdict Japanese-gloss parsing (labels, hints, key meanings, POS guessing). It is unit-tested.

Every stage is **idempotent**: re-running it with the same inputs changes nothing, and partial runs leave no torn files. `data/raw/` and `data/intermediate/` are gitignored. **Only `data/master/words.jsonl` and the compiled `frontend/public/data/` are committed.**

```bash
cd pipeline
uv sync                                   # .venv with pydantic + pytest
uv run src/ingest_ejdict.py               # Stage 1   (--offline reuses data/raw)
uv run src/corpus_stats.py                # Stage 2a  (--offline reuses data/raw/corpora)
uv run src/filter_curate.py prefilter     # Stage 2b  (--limit N, default 4000)
uv run src/filter_curate.py export        # → data/intermediate/curation/batch-NNN.json
#   …curate the batches (in-session by Claude, or by hand)…
uv run src/filter_curate.py import        # → data/master/words.jsonl
uv run src/filter_curate.py reslice       # Stage 2b: re-sort academic-core B2 → C1 → C2, enriched first
uv run src/enrich_section.py export sec-019 [--unit 1]
#   …fill the worksheet (Claude in-session, by hand, or `fill` via local Ollama)…
uv run src/enrich_section.py import sec-019
uv run src/build_chunks.py                # Stage 4 (--check = gates only)
uv run pytest                             # pipeline unit tests
```

### Stage 1: Base Ingestion & Mechanical Cleaning (`ingest_ejdict.py`)

- Downloads `ejdict-hand` `src/a.txt … z.txt` and `frequency/2000.txt`, pinned to commit `d4b521ef2357`, into `data/raw/ejdict/<commit>/`.
- Drops entries that are multi-word, non-alphabetic, capitalised (proper nouns), shorter than 3 characters, or inflection-only (`Xの過去…`, recorded in `inflections.json`). It also drops senses labelled archaic, rare, poetic, slang, dialect or abbreviation (`《古》《まれ》《詩》《俗》《略》…`).
- Comma-separated variant heads (`analyse,analyze`) become one entry with the **UK spelling as headword** and the others in `altSpellings`. `=word` cross-references are resolved one hop.
- Senses are grouped by POS. `jatext.guess_pos_ja` reads countability marks, labels and Japanese endings. `nuanceJa` is the deduplicated sense text (≤ 160 chars). `coreJa` is the crispest 2–8 character gloss, ≤ 12 hard limit, with 『key meanings』 preferred.
- A leading particle is stripped only when it was left behind by a removed hint (`〈物〉を壊す` → `壊す`). Parenthesised hints carry their own particle (`(…を)はっきりさせる` keeps `はっきり`), and at most one particle is stripped (`…にはめこむ` → `はめこむ`).
- Output: `data/intermediate/ejdict_clean.jsonl` (~32,000 clean lemmas).

### Stage 2a: Corpus Statistics (`corpus_stats.py`)

- Builds a 3.7M-token academic corpus from two PD/CC0 sources. All fetches are cached in `data/raw/corpora/`.
  - **arXiv API abstracts**: 16 categories × 1,000. Metadata is CC0.
  - **Federal Register API abstracts**: 20 agencies, 2019–2024. US Government works are public domain.
- Tokens are folded onto ejdict lemmas (irregular forms from Stage 1, plus regular suffix rules).
- Per lemma it records frequency per million (`f`), **range** (`r`, the number of the 36 domains with ≥ 2 per million) and up to 3 **topic lifts** (`t`). Topic lift is `log2(rate in topic ÷ rate elsewhere)` and needs ≥ 6 hits.
- Output: `data/intermediate/corpus_stats.json`.

### Stage 2b: Pruning, Curation & Normalization (`filter_curate.py`)

Reduces the ~32,000 clean lemmas to **high-value academic / practical words (Level B2–C2)**.

1. **`prefilter`** keeps words that pass all of these:
   - in DWYL `words_alpha` (Unlicense);
   - not a function word, and not in ejdict's basic-2000 list;
   - not already in master;
   - frequency ≥ 1 per million;
   - range ≥ 3, unless the word has a strong topic lift;
   - not a low-frequency `-ly` twin of a candidate adjective.

   Candidates are scored with `log10(f+1)·(0.4 + range/domains) + 0.25·min(lift, 4)`.

   It also suggests band, topics and track:
   - **band**: top 40% by frequency → 6, next 40% → 7, the rest → 8;
   - **topics**: Japanese keyword cues first, then corpus lift for narrow-range words, falling back to `science-research`;
   - **track**: `ielts-topics` for words with a specific topic, `academic-core` otherwise.

   Output: `data/intermediate/candidates.jsonl`.

2. **`export`** writes `curation/batch-NNN.json` (200 per batch, one item per line). It never overwrites a batch that already holds decisions unless `--force` is passed. Each item is a `CurationItem`:
   - **Editable**: `keep` (`true`/`false`, starts `null`), `coreJa`, `primaryPos`, `band`, `track`, `topics` (1–2), `altSpellings`, optional `senses`.
   - **Read-only context**: `score`, `glosses`, `note`.

   **Curator-added words** that ejdict lacks or that the prefilter dropped (e.g. `sustainability`, `biodiversity`, `globalisation`) are appended to a batch as new items. They must carry their own `senses`.

3. **`import`** validates every batch. It refuses undecided items unless `--allow-undecided` is given, and refuses alt-spelling collisions. Then for each track:
   - tops up that track's short final section;
   - packs the remaining kept words into new 100-word sections, ordered as described in SPEC §2;
   - assigns the next ids (`wb-NNNN`, never reused; only `reslice` renumbers, see step 5);
   - assigns units: 20 per unit, with a short section spread evenly.

   The import validates every entry as `WordEntry` and writes master sorted by id. Curator senses win; otherwise ejdict senses are used, reordered so the curated `primaryPos` leads with the curated `coreJa`. If the curator corrected ejdict's POS guess, the leading ejdict sense is relabelled instead of kept under the wrong POS.

4. **`refresh-senses`** re-derives the senses of **base** entries from the current `ejdict_clean.jsonl`, keeping the curated `primaryPos`/`coreJa`. This lets a Stage 1 parser fix reach already-imported words. Enriched entries are never touched.
5. **`reslice [--track academic-core] [--dry-run]`** re-sorts one track into a strict difficulty progression and re-packs it:
   - order: level (B2 → C1 → C2), then **enriched words first** within each level, then the current id (curation rank);
   - the track's own id set and section ids are reassigned in that order, with units packed 20 per unit, so other tracks and the file's id ordering are untouched;
   - every other field (senses, paraphrases, collocations, examples, `enriched`, …) is kept verbatim. Re-running it changes nothing, and `--dry-run` prints the resulting per-section level mix and enriched counts.

   Because enriched words lead each level, the track's first section is always the most playable one (with ≥ 100 enriched B2 words, Core 01 is fully enriched, so Chain Link, Paraphrase and Cloze work from the first launch). Run it after an `import` that adds lower-level words to a track, or after enriching words outside the first sections. Enrichment worksheets exported before a reslice reference the old ids; `enrich_section.py import` refuses them (id, word and section must all match), so re-export instead.

6. **`status`** prints kept/dropped/undecided counts.

### Stage 3: Incremental Academic Enrichment (`enrich_section.py`, `csv_review.py`)

- Base entries (`enriched: false`) work **immediately on day 1** in Flashcards, Meaning/Mixed Drills, Beat Drop (Meaning / Reverse) and Type Rush. The frontend degrades gracefully everywhere else (SPEC §2.1).
- Sections are upgraded one at a time, or one unit at a time (`--unit`):
  - **`export <sec>`** writes `data/intermediate/enrichment/<sec>.json`. This worksheet has one `EnrichmentDraft` row per word, with the base data prefilled, the three enriched lists empty, and a read-only `context`. A worksheet that already has filled rows is never overwritten without `--force`.
  - Rows are filled **in-session by Claude** (zero cost), by hand, or with **`fill <sec>`**. `fill` calls a free local LLM through Ollama's structured-output API (`--model`, `--url`), sending `EnrichedFields.model_json_schema()` as the `format`. Each output is re-validated, retried up to 3× on invalid output, and saved after every word, so an interrupted run resumes where it stopped. `fill` uses only the standard library: no SDK and no paid API.
  - **`import <sec>`** strictly validates every touched row as `EnrichedFields`:
    - 2–4 unique paraphrases, never the headword;
    - 2–3 collocations;
    - 1–2 examples, each ≤ 220 characters;
    - 1–4 senses, including one for `primaryPos`;
    - `coreJa` ≤ 12.

    It merges the valid rows and flips `enriched: true`. Untouched rows stay base entries. Any invalid row aborts the import, and nothing is written. Re-importing is idempotent.

  - **`status`** shows enriched/total per section.

- **`csv_review.py`** is an optional spreadsheet round trip:
  - `export [--section] [--out]` writes UTF-8 CSV with a BOM. Lists use `|`; senses, collocations and examples are JSON cells.
  - `import <csv> [--dry-run]` re-validates each changed row as `WordEntry`. Structural columns (`id`, `word`, `track`, `sectionId`, `unit`) are read-only.

### Stage 4: Static Chunk Compilation (`build_chunks.py`)

Validates master against every gate in §4, then compiles minified, deterministic, frontend-ready JSON. Section files are rewritten only when they change. Data `schemaVersion` is **2**; bump it together with `DATA_SCHEMA_VERSION` in `frontend/src/types/manifest.ts`.

- `frontend/public/data/manifest.json` contains:
  - `schemaVersion` and `datasetVersion` (a hash over all section hashes);
  - `totalWords` and `enrichedWords`;
  - `tracks[]`: `id`, `title`, `titleJa`, `sectionIds`, `wordCount`, `enrichedCount`;
  - `sections[]`: `id`, `index`, `track`, `title`, `wordCount`, `enrichedCount`, `units[]` (`unit`, `wordCount`, `enrichedCount`), `bands` (`"6.0"`/`"7.0"`/`"8.0"` → count), `topics` (by frequency), `path`, `hash`.

  It is ~2KB gzipped.

- `frontend/public/data/sections/sec-001.json` … `sec-0XX.json` are self-contained chunks (`{schemaVersion, sectionId, hash, words}`), ~7–8KB gzipped for a base section and ~20KB for a fully enriched one.

---

## 3. Master Data Schema (`words.jsonl` & TypeScript Types)

Includes `enriched` to cleanly distinguish base `ejdict-hand` entries from fully enriched entries, plus optional `ipa` and `audio` slots for future phases.

```typescript
export type PartOfSpeech = "noun" | "verb" | "adjective" | "adverb";
/** Internal tiers; shown to learners only as Level B2 / C1 / C2 (LEVEL_OF). */
export type Band = 6.0 | 7.0 | 8.0;
export type TrackId = "academic-core" | "ielts-topics";

export interface WordSense {
  pos: PartOfSpeech;
  /** Concise Japanese meaning for this part of speech */
  ja: string;
  /** Contextual nuance and usage note (detail drawer) */
  nuanceJa: string;
}

export interface WordCollocation {
  /** e.g., "mitigate the impact of" */
  phrase: string;
  /** e.g., "〜の影響を軽減する" */
  ja: string;
}

export interface WordExample {
  /** Natural academic English sentence */
  en: string;
  /** Natural Japanese translation */
  ja: string;
}

export interface WordEntry {
  /** Deterministic ID (e.g., "wb-0001"); never reused, renumbered only by an explicit `reslice` */
  id: string;
  /** Canonical headword (lowercase) */
  word: string;
  /** Alternate valid spellings such as UK/US variants (accepted in Type Rush) */
  altSpellings?: string[];
  /** Assigned track */
  track: TrackId;
  /** Section ID (e.g., "sec-001", 100 words per section) */
  sectionId: string;
  /** Unit number within section (1..5, 20 words per unit) */
  unit: 1 | 2 | 3 | 4 | 5;
  /** Internal difficulty tier (6 = B2, 7 = C1, 8 = C2) */
  band: Band;
  /** 1–2 topic tags */
  topics: string[];
  /** Primary part of speech displayed on cards & games */
  primaryPos: PartOfSpeech;
  /** Ultra-concise Japanese gloss for games & flashcards (2–8 chars target) */
  coreJa: string;
  /** Detailed meanings & nuances by part of speech */
  senses: WordSense[];
  /** 2–4 academic-register paraphrases / synonyms (empty until enriched) */
  paraphrases: string[];
  /** 2–3 high-frequency academic collocations (empty until enriched) */
  collocations: WordCollocation[];
  /** 1–2 academic English example sentences (empty until enriched) */
  examples: WordExample[];
  /** false = base ejdict-hand entry; true = fully enriched */
  enriched: boolean;

  // --- Optional extension slots for future phases (omitted in v1) ---
  ipa?: {
    uk?: string;
    us?: string;
  };
  audio?: {
    ukUrl?: string;
    usUrl?: string;
  };
}
```

---

## 4. Automated Quality Gates (Pre-Build Validation)

`build_chunks.py` must fail fast (exit 1, nothing written) if any entry violates the following invariants:

1. **Uniqueness**: no duplicate `id`. No spelling (headword or any `altSpellings` entry) may belong to more than one entry.
2. **Game Readability**: `coreJa` is non-empty and `<= 12` characters so falling blocks and mobile cards render cleanly without truncation.
3. **Base Completeness (all entries)**: every line validates as a strict `WordEntry`:
   - `senses` has 1–6 items and includes one for `primaryPos`;
   - `track`, `sectionId`, `unit` (`1..5`), `band` (`6`/`7`/`8`) and the 1–2 unique `topics` are all valid;
   - the headword is lowercase `[a-z]{3,}`;
   - no paraphrase equals the headword;
   - no unknown fields.
4. **Enriched Completeness (`enriched === true` entries)**: `paraphrases.length >= 2`, `collocations.length >= 2`, and `examples.length >= 1`.
5. **Section Structure**:
   - Every section contains 100 words; only **each track's final section** may hold fewer.
   - Units follow the deterministic packing in id order: 20 per unit, with a short section spread evenly over `1..5`.
   - A section never mixes tracks.
6. **Ordering**: `words.jsonl` is sorted by numeric id, so diffs stay clean.
   6a. **Wording (trademark-free)**: no learner-facing string (meanings, senses, nuances, paraphrases, collocations, examples) may name an exam brand (`IELTS`), an exam section (`Writing Task 1`, `Task 2`, `Speaking Part 2`) or a score band (`Band 7.5`, `バンド7`). Word boundaries are ASCII-only, so `Task 1の` is caught while `broadband`, `ブロードバンド` and `task 12` pass. The enrichment and curation prompts also instruct the model never to mention exams, so the gate is a backstop. Data keys (`id`, `track`, `sectionId`, `topics`, `audio`) are exempt, so the frozen track id `ielts-topics` is allowed; its display title is **Core Topics**.
7. **Dictionary** (runs when `data/raw/wordlists/` exists): at least one spelling of every headword is in the PD/Unlicense wordlists. Because `words_alpha` leans US, UK headwords pass through their `altSpellings`. A tiny, explicit allow-list covers modern compounds the list lacks (`biodiversity`, `sustainability`, `wellbeing`).
8. **Frontend Graceful Degradation**: modes requiring enriched fields (Paraphrase / Cloze Drill, Paraphrase Rush) filter to entries where those fields are populated and clearly indicate availability (SPEC §2.1).

`uv run pytest` covers the gloss parser, ingestion helpers, the lemmatiser, every model invariant, unit packing, sense derivation, each build gate, manifest determinism, the enrichment merge, the Ollama retry loop (via a fake transport) and the CSV round trip.

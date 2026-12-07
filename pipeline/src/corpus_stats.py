"""Stage 2a — frequency, cross-domain range & topic association from PD / CC0 corpora.

    uv run src/corpus_stats.py            # fetch (once, cached) + count
    uv run src/corpus_stats.py --offline

Corpora (all Public Domain / CC0, cached under data/raw/corpora/):
  * arXiv abstracts (metadata is CC0) across 16 disciplines  -> academic range
  * Federal Register document abstracts (U.S. Government works, Public Domain)
    from agencies that map onto Core Topics themes                 -> topic association

Output data/intermediate/corpus_stats.json:
  {"domains": [...], "words": {lemma: {"f": per-million, "r": domains-present, "t": {topic: lift}}}}

Deterministic: raw downloads are fixed query windows and are reused once cached.
"""

from __future__ import annotations

import json
import math
import re
import sys
import time
import urllib.parse
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

from common import CORPUS_DIR, CORPUS_STATS, EJDICT_CLEAN, INFLECTIONS, atomic_write, dumps, fetch, read_jsonl, rel

# --- Sources -----------------------------------------------------------------------

# (domain id, arXiv category, Core Topics themes the domain evidences)
ARXIV: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("arxiv-econ", "econ.GN", ("economy",)),
    ("arxiv-qfin", "q-fin.GN", ("economy",)),
    ("arxiv-socph", "physics.soc-ph", ("demographics", "urbanization")),
    ("arxiv-cy", "cs.CY", ("technology",)),
    ("arxiv-hc", "cs.HC", ("technology",)),
    ("arxiv-edph", "physics.ed-ph", ("education",)),
    ("arxiv-aoph", "physics.ao-ph", ("environment",)),
    ("arxiv-pe", "q-bio.PE", ("environment", "healthcare")),
    ("arxiv-nc", "q-bio.NC", ("psychology", "science-research")),
    ("arxiv-stap", "stat.AP", ("science-research",)),
    ("arxiv-cl", "cs.CL", ("communication",)),
    ("arxiv-si", "cs.SI", ("media", "communication")),
    ("arxiv-sy", "eess.SY", ("energy", "technology")),
    ("arxiv-gm", "physics.gen-ph", ("science-research",)),
    ("arxiv-th", "econ.TH", ("government-policy", "economy")),
    ("arxiv-qm", "q-bio.QM", ("healthcare", "science-research")),
)

# (domain id, Federal Register agency slug, Core Topics themes)
FEDREG: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("fr-epa", "environmental-protection-agency", ("environment",)),
    ("fr-energy", "energy-department", ("energy",)),
    ("fr-hhs", "health-and-human-services-department", ("healthcare",)),
    ("fr-fda", "food-and-drug-administration", ("healthcare", "agriculture-food")),
    ("fr-ed", "education-department", ("education",)),
    ("fr-dot", "transportation-department", ("transportation",)),
    ("fr-faa", "federal-aviation-administration", ("transportation",)),
    ("fr-doj", "justice-department", ("crime-law",)),
    ("fr-usda", "agriculture-department", ("agriculture-food",)),
    ("fr-labor", "labor-department", ("work-career",)),
    ("fr-census", "census-bureau", ("demographics",)),
    ("fr-hud", "housing-and-urban-development-department", ("urbanization",)),
    ("fr-state", "state-department", ("globalization", "government-policy")),
    ("fr-ustr", "trade-representative-office-of-united-states", ("globalization", "economy")),
    ("fr-fcc", "federal-communications-commission", ("media", "communication")),
    ("fr-nea", "national-endowment-for-the-arts", ("culture-arts",)),
    ("fr-neh", "national-endowment-for-the-humanities", ("culture-arts",)),
    ("fr-nsf", "national-science-foundation", ("science-research",)),
    ("fr-treasury", "treasury-department", ("economy",)),
    ("fr-commerce", "commerce-department", ("economy", "globalization")),
)

ARXIV_PER_DOMAIN = 1000
FEDREG_PER_DOMAIN = 1000
FEDREG_WINDOW = ("2019-01-01", "2024-12-31")


def fetch_arxiv(domain: str, cat: str) -> Path:
    dest = CORPUS_DIR / "arxiv" / f"{domain}.xml"
    if not dest.exists():
        q = urllib.parse.urlencode({
            "search_query": f"cat:{cat}", "start": 0, "max_results": ARXIV_PER_DOMAIN,
            "sortBy": "submittedDate", "sortOrder": "ascending",
        })
        fetch(f"https://export.arxiv.org/api/query?{q}", dest, timeout=180)
        time.sleep(3.1)  # arXiv API etiquette
    return dest


def fetch_fedreg(domain: str, agency: str) -> list[Path]:
    paths: list[Path] = []
    per_page = 500
    for page in range(1, FEDREG_PER_DOMAIN // per_page + 1):
        dest = CORPUS_DIR / "fedreg" / f"{domain}-{page}.json"
        if not dest.exists():
            q = urllib.parse.urlencode([
                ("per_page", per_page), ("page", page), ("order", "oldest"),
                ("fields[]", "abstract"), ("fields[]", "title"),
                ("conditions[agencies][]", agency),
                ("conditions[publication_date][gte]", FEDREG_WINDOW[0]),
                ("conditions[publication_date][lte]", FEDREG_WINDOW[1]),
            ])
            fetch(f"https://www.federalregister.gov/api/v1/documents.json?{q}", dest, timeout=120)
            time.sleep(0.5)
        paths.append(dest)
    return paths


def arxiv_texts(path: Path) -> list[str]:
    ns = {"a": "http://www.w3.org/2005/Atom"}
    root = ET.fromstring(path.read_bytes())
    return [" ".join(filter(None, [(e.findtext("a:title", "", ns)), (e.findtext("a:summary", "", ns))])) for e in root.findall("a:entry", ns)]


def fedreg_texts(paths: list[Path]) -> list[str]:
    out: list[str] = []
    for p in paths:
        for r in json.loads(p.read_text(encoding="utf-8")).get("results", []):
            out.append(" ".join(filter(None, [r.get("title"), r.get("abstract")])))
    return out


# --- Lemmatiser --------------------------------------------------------------------

TOKEN_RE = re.compile(r"[a-z]+")


class Lemmatiser:
    """Folds inflected tokens onto ejdict lemmas (irregulars from ejdict, regulars by rule)."""

    def __init__(self, lemmas: set[str], irregular: dict[str, str]) -> None:
        self.lemmas = lemmas
        self.irregular = irregular
        self.cache: dict[str, str | None] = {}

    def __call__(self, tok: str) -> str | None:
        if tok in self.cache:
            return self.cache[tok]
        out = self._lemma(tok)
        self.cache[tok] = out
        return out

    def _lemma(self, t: str) -> str | None:
        if t in self.irregular:
            return self.irregular[t]
        if t in self.lemmas:
            return t
        cands: list[str] = []
        if t.endswith("ies"):
            cands.append(t[:-3] + "y")
        if t.endswith("es"):
            cands.append(t[:-2])
        if t.endswith("s") and not t.endswith("ss"):
            cands.append(t[:-1])
        if t.endswith("ied"):
            cands.append(t[:-3] + "y")
        for suf in ("ed", "ing"):
            if t.endswith(suf):
                stem = t[: -len(suf)]
                cands += [stem, stem + "e"]
                if len(stem) > 2 and stem[-1] == stem[-2]:
                    cands.append(stem[:-1])
        for c in cands:
            if c in self.lemmas:
                return c
        return None


def count(texts: list[str], lem: Lemmatiser) -> tuple[Counter[str], int]:
    c: Counter[str] = Counter()
    total = 0
    for text in texts:
        for tok in TOKEN_RE.findall(text.lower()):
            total += 1
            lemma = lem(tok)
            if lemma:
                c[lemma] += 1
    return c, total


def run(offline: bool) -> int:
    lemmas = {r["word"] for r in read_jsonl(EJDICT_CLEAN)}
    alt_to_main = {a: r["word"] for r in read_jsonl(EJDICT_CLEAN) for a in r.get("altSpellings", [])}
    irregular = json.loads(INFLECTIONS.read_text(encoding="utf-8"))
    lem = Lemmatiser(lemmas | set(alt_to_main), irregular)

    domains: list[tuple[str, tuple[str, ...], list[str]]] = []
    for domain, cat, topics in ARXIV:
        path = CORPUS_DIR / "arxiv" / f"{domain}.xml"
        if not offline:
            path = fetch_arxiv(domain, cat)
        if path.exists():
            domains.append((domain, topics, arxiv_texts(path)))
    for domain, agency, topics in FEDREG:
        paths = sorted((CORPUS_DIR / "fedreg").glob(f"{domain}-*.json")) if offline else fetch_fedreg(domain, agency)
        if paths:
            domains.append((domain, topics, fedreg_texts(paths)))
    if not domains:
        raise SystemExit("no corpora cached — run without --offline")

    per_domain: dict[str, Counter[str]] = {}
    sizes: dict[str, int] = {}
    for domain, _, texts in domains:
        c, n = count(texts, lem)
        # spelling variants count toward the canonical (UK) headword
        for alt, main in alt_to_main.items():
            if alt in c:
                c[main] += c.pop(alt)
        per_domain[domain], sizes[domain] = c, n
        print(f"  {domain:<14} {len(texts):>5} docs  {n:>8} tokens")

    grand = sum(sizes.values())
    total: Counter[str] = Counter()
    for c in per_domain.values():
        total.update(c)

    topic_domains: dict[str, list[str]] = defaultdict(list)
    for domain, topics, _ in domains:
        for t in topics:
            topic_domains[t].append(domain)

    words: dict[str, dict[str, object]] = {}
    for w, n in total.items():
        if n < 3:
            continue
        base_rate = n / grand
        rng = sum(1 for d in per_domain if per_domain[d][w] / sizes[d] * 1e6 >= 2.0)
        lifts: dict[str, float] = {}
        for topic, doms in topic_domains.items():
            tn = sum(per_domain[d][w] for d in doms)
            tsize = sum(sizes[d] for d in doms)
            on = n - tn
            osize = grand - tsize
            if tn >= 6:
                # topic rate vs. rate everywhere else (add-0.5 smoothing)
                lift = math.log2(((tn + 0.5) / tsize) / ((on + 0.5) / osize))
                if lift >= 1.0:
                    lifts[topic] = round(lift, 2)
        words[w] = {"f": round(base_rate * 1e6, 2), "r": rng, "t": dict(sorted(lifts.items(), key=lambda kv: -kv[1])[:3])}

    out = {"domains": [d for d, _, _ in domains], "tokens": grand, "words": dict(sorted(words.items()))}
    atomic_write(CORPUS_STATS, dumps(out))
    print(f"✓ {len(words)} lemmas over {len(domains)} domains ({grand:,} tokens) -> {rel(CORPUS_STATS)}")
    return 0


if __name__ == "__main__":
    sys.exit(run(offline="--offline" in sys.argv[1:]))

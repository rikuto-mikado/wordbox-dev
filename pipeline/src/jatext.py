"""Japanese gloss parsing for ejdict-hand definitions (pure, unit-tested).

ejdict conventions (README): `A / B` = separate meanings, `A, B` = near-synonyms,
`A; B` = distinct senses, `A(B)` = supplementary note, `=word` = see word,
『…』 = key meaning, 〈…〉 = object/subject hint, 《…》 = usage label, 〈C〉/〈U〉 = noun countability.
"""

from __future__ import annotations

import re

# Usage labels that mark a sense as archaic, rare, poetic, slang or an abbreviation.
DROP_LABELS = ("古", "まれ", "詩", "俗", "米俗", "英俗", "卑", "方", "略", "幼児語", "古語", "廃")
NOUN_LABELS = ("複数形で", "単数形で", "集合的に", "複数扱い", "単数扱い", "通例複数形で", "通例単数形で", "the~", "the ~", "a~", "a ~")

LABEL_RE = re.compile(r"《([^》]*)》")
ANGLE_RE = re.compile(r"〈([^〉]*)〉")
PAREN_RE = re.compile(r"[(（][^()（）]*[)）]")
SQUARE_RE = re.compile(r"\[([^\[\]]*)\]")
KEY_RE = re.compile(r"『([^』]+)』")
REF_RE = re.compile(r"^=\s*([a-z][a-z ,'-]*)$")
KANA_KANJI_RE = re.compile(r"[぀-ヿ一-鿿々〆ー]")
LATIN_RE = re.compile(r"[A-Za-z]")

INFLECTION_RE = re.compile(r"^([a-z]+)(?:\([^)]*\))?の(過去|過去分詞|現在分詞|複数|三人称|比較級|最上級)")


def split_senses(definition: str) -> list[str]:
    return [s.strip() for s in definition.split(" / ") if s.strip()]


def labels(sense: str) -> list[str]:
    return LABEL_RE.findall(sense)


def is_dropped_sense(sense: str) -> bool:
    """Archaic / rare / slang / abbreviation senses never become glosses."""
    for lab in labels(sense):
        for d in DROP_LABELS:
            if lab == d or lab.startswith(d) or lab.endswith(d):
                return True
    return False


def reference(sense: str) -> str | None:
    """`=analyze` → "analyze" (a pure cross-reference sense)."""
    m = REF_RE.match(sense.strip())
    return m.group(1).split(",")[0].strip() if m else None


def inflection_of(definition: str) -> str | None:
    """`goの過去` → "go"; the entry is an inflected form, not a lemma."""
    first = split_senses(definition)
    if not first:
        return None
    # Only when *every* sense is an inflection note (e.g. not "abode": 住所 / abideの過去).
    lemmas = {m.group(1) for s in first if (m := INFLECTION_RE.match(s))}
    if lemmas and all(INFLECTION_RE.match(s) for s in first):
        return sorted(lemmas)[0]
    return None


def clean_gloss(text: str) -> str:
    """Strip labels, hints, notes and ellipses down to the bare Japanese meaning."""
    # A leading particle is only a leftover when it followed a stripped hint: "〈物〉を…", "(…に)", "…を".
    # Parenthesised hints carry their own particle ("(…を)はっきり…"), so they never leave one behind.
    hinted = re.match(r"^\s*(?:[(（][^)）]*[)）]\s*)*(?:〈[^〉]*〉|《[^》]*》|\{[^}]*\}|\[[^\]]*\]|…|‥)+\s*[をにがはでとのへも]", text) is not None
    t = LABEL_RE.sub("", text)
    t = re.sub(r"\{[^}]*\}", "", t)
    t = ANGLE_RE.sub("", t)
    t = KEY_RE.sub(r"\1", t)
    for _ in range(3):  # nested parentheses
        t = PAREN_RE.sub("", t)
    t = SQUARE_RE.sub(r"\1", t)
    t = t.replace("…", "").replace("‥", "").replace("~", "").replace("〜", "")
    if hinted:
        t = re.sub(r"^[をにがはでとのへも]", "", t.strip())  # exactly one: "…にはめこむ" keeps は
    t = re.sub(r"\s+", "", t)
    # No Japanese word starts with を: it is always a stray object marker ("…を考える").
    t = re.sub(r"^を(?=.)", "", t)
    return t.strip(" ,;、。・")


def gloss_options(sense: str) -> list[str]:
    """Candidate short glosses in one sense, key meanings (『』) first."""
    body = LABEL_RE.sub("", sense)
    keys = [clean_gloss(k) for k in KEY_RE.findall(body)]
    parts = [clean_gloss(p) for p in re.split(r"[,;，；]", body)]
    parts = [p for p in parts if "(" not in p and ")" not in p]
    out: list[str] = []
    for g in [*keys, *parts]:
        if g and KANA_KANJI_RE.search(g) and not LATIN_RE.search(g) and g not in out:
            out.append(g)
    return out


def best_core(options: list[str], max_len: int = 12) -> str | None:
    """Prefer a crisp 2–8 char gloss; fall back to anything that fits the 12-char gate."""
    for lo, hi in ((2, 8), (2, max_len), (1, max_len)):
        for o in options:
            if lo <= len(o) <= hi:
                return o
    return None


# --- Part of speech ------------------------------------------------------------

VERB_END = re.compile(r"(する|させる|される|[うくぐすつぬぶむる])$")
ADJ_END = re.compile(r"(な|の|い|的|らしい|のある|のない|ている|た|だ)$")
ADV_END = re.compile(r"(に|して|ように|ずつ|ながら|ほど)$")
NOUN_END = ("こと", "もの", "者", "人", "性", "さ", "家", "物", "化", "状態", "方法", "行為")
ADJ_LABELS = ("名詞の前にのみ用いて", "補語にのみ用いて", "叙述")


def guess_pos_ja(sense: str) -> str:
    """Heuristic part of speech for one ejdict sense (Japanese gloss shape)."""
    labs = labels(sense)
    if "〈C〉" in sense or "〈U〉" in sense or any(lab in NOUN_LABELS for lab in labs):
        return "noun"
    if any(a in lab for lab in labs for a in ADJ_LABELS):
        return "adjective"
    body = LABEL_RE.sub("", sense)
    opts = gloss_options(sense)
    g = opts[0] if opts else clean_gloss(sense)
    if not g:
        return "noun"
    if g.endswith(NOUN_END):
        return "noun"
    if ADJ_END.search(g):
        return "adjective"
    if ADV_END.search(g):
        return "adverb"
    # 〈物〉を… / …を〜する — a transitive verb gloss
    if re.search(r"〉を|…を|〉に|〉が", body) or VERB_END.search(g):
        return "verb"
    return "noun"


# English suffixes that *suggest* a part of speech. They only decide primaryPos when one of
# the entry's own senses agrees (so "vegetable" stays a noun and "enhance" stays a verb).
SUFFIX_POS: tuple[tuple[str, str], ...] = (
    ("tion", "noun"), ("sion", "noun"), ("ment", "noun"), ("ness", "noun"), ("ity", "noun"),
    ("ance", "noun"), ("ence", "noun"), ("ism", "noun"), ("ship", "noun"), ("hood", "noun"),
    ("ous", "adjective"), ("ive", "adjective"), ("able", "adjective"), ("ible", "adjective"),
    ("ful", "adjective"), ("less", "adjective"), ("ical", "adjective"), ("ic", "adjective"), ("al", "adjective"),
    ("ise", "verb"), ("ize", "verb"), ("ify", "verb"), ("ate", "verb"),
    ("ly", "adverb"),
)


def suffix_pos(word: str) -> str | None:
    for suf, pos in SUFFIX_POS:
        if word.endswith(suf) and len(word) >= len(suf) + 3:
            return pos
    return None


def dedupe_gloss(text: str) -> str:
    """"決定的な;決定的な" → "決定的な" (ejdict repeats a gloss once its note is stripped)."""
    parts = [p for p in re.split(r"([,;])", text)]
    seen: set[str] = set()
    out: list[str] = []
    for i in range(0, len(parts), 2):
        item = parts[i].strip()
        if not item or item in seen:
            continue
        seen.add(item)
        if out:
            out.append(parts[i - 1] if i > 0 else ",")
        out.append(item)
    return "".join(out)

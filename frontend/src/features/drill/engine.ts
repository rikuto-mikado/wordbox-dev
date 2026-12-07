/**
 * Drill question generation — pure, seedable, no React.
 *
 * Distractors are drawn in tiers (same POS + same level → same POS → same
 * level → anything) so wrong options are plausible, and any word that is
 * semantically linked to the target (shared paraphrases, mutual synonyms,
 * identical gloss) is excluded so every question has exactly one right answer.
 */
import { pickOne, shuffle, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";

export type DrillType = "meaning" | "paraphrase" | "cloze";
export type DrillMode = DrillType | "mixed";
export const DRILL_TYPES: readonly DrillType[] = ["meaning", "paraphrase", "cloze"];

export interface ClozePrompt {
  before: string;
  after: string;
  /** The exact form removed from the text (may be inflected, e.g. "analysed"). */
  removed: string;
  /** Japanese gloss of the phrase/sentence. */
  ja: string;
  source: "collocation" | "example";
}

export interface DrillQuestion {
  key: string;
  type: DrillType;
  word: WordEntry;
  cloze?: ClozePrompt;
  options: string[];
  answerIndex: number;
}

const OPTION_COUNT = 4;

export function isRelated(a: WordEntry, b: WordEntry): boolean {
  if (a.id === b.id || a.word === b.word || a.coreJa === b.coreJa) return true;
  if (a.paraphrases.includes(b.word) || b.paraphrases.includes(a.word)) return true;
  return a.paraphrases.some((p) => b.paraphrases.includes(p));
}

/** Candidate distractor words, best tier first, each tier shuffled. */
export function rankedDistractors(target: WordEntry, pool: readonly WordEntry[], rng: Rng): WordEntry[] {
  const tiers: WordEntry[][] = [[], [], [], []];
  for (const w of pool) {
    if (isRelated(target, w)) continue;
    const samePos = w.primaryPos === target.primaryPos;
    const sameBand = w.band === target.band;
    tiers[samePos && sameBand ? 0 : samePos ? 1 : sameBand ? 2 : 3]?.push(w);
  }
  return tiers.flatMap((t) => shuffle(t, rng));
}

export function takeUnique(candidates: Iterable<string>, exclude: ReadonlySet<string>, n: number): string[] {
  const out: string[] = [];
  const seen = new Set(exclude);
  for (const c of candidates) {
    const k = c.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(c);
    if (out.length === n) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cloze
// ---------------------------------------------------------------------------

/** Surface forms that count as the headword (handles regular inflection + alt spellings). */
export function surfaceForms(word: WordEntry): Set<string> {
  const forms = new Set<string>();
  for (const base of [word.word, ...(word.altSpellings ?? [])]) {
    forms.add(base);
    forms.add(`${base}s`);
    forms.add(`${base}es`);
    forms.add(`${base}d`);
    forms.add(`${base}ed`);
    forms.add(`${base}ing`);
    if (base.endsWith("e")) forms.add(`${base.slice(0, -1)}ing`);
    if (base.endsWith("y")) {
      forms.add(`${base.slice(0, -1)}ies`);
      forms.add(`${base.slice(0, -1)}ied`);
    }
  }
  return forms;
}

export function blankOut(text: string, word: WordEntry): { before: string; after: string; removed: string } | null {
  const forms = surfaceForms(word);
  for (const m of text.matchAll(/[A-Za-z]+/g)) {
    if (forms.has(m[0].toLowerCase())) {
      const start = m.index;
      return { before: text.slice(0, start), after: text.slice(start + m[0].length), removed: m[0] };
    }
  }
  return null;
}

export function clozeCandidates(word: WordEntry): ClozePrompt[] {
  const out: ClozePrompt[] = [];
  for (const c of word.collocations) {
    const b = blankOut(c.phrase, word);
    // A collocation that is just the word itself gives no context.
    if (b && (b.before.trim() || b.after.trim())) out.push({ ...b, ja: c.ja, source: "collocation" });
  }
  for (const e of word.examples) {
    const b = blankOut(e.en, word);
    if (b) out.push({ ...b, ja: e.ja, source: "example" });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

/** Question types that need enriched fields (base entries can't produce them). */
export const ENRICHED_ONLY: ReadonlySet<DrillMode> = new Set<DrillMode>(["paraphrase", "cloze"]);

/** Can this word be asked as this type? Mixed always can (meaning is the fallback). */
export function supportsMode(word: WordEntry, mode: DrillMode): boolean {
  switch (mode) {
    case "meaning":
    case "mixed":
      return true;
    case "paraphrase":
      return word.paraphrases.length > 0;
    case "cloze":
      return clozeCandidates(word).length > 0;
  }
}

function assemble(word: WordEntry, type: DrillType, correct: string, distractors: string[], rng: Rng, cloze?: ClozePrompt): DrillQuestion | null {
  if (distractors.length < OPTION_COUNT - 1) return null;
  const options = shuffle([correct, ...distractors.slice(0, OPTION_COUNT - 1)], rng);
  const q: DrillQuestion = { key: `${word.id}:${type}`, type, word, options, answerIndex: options.indexOf(correct) };
  if (cloze) q.cloze = cloze;
  return q;
}

export function buildQuestion(word: WordEntry, type: DrillType, pool: readonly WordEntry[], rng: Rng): DrillQuestion | null {
  const ranked = rankedDistractors(word, pool, rng);
  switch (type) {
    case "meaning": {
      const distractors = takeUnique(
        ranked.map((w) => w.coreJa),
        new Set([word.coreJa.toLowerCase()]),
        OPTION_COUNT - 1,
      );
      return assemble(word, type, word.coreJa, distractors, rng);
    }
    case "paraphrase": {
      const correct = pickOne(word.paraphrases, rng);
      if (!correct) return null;
      const exclude = new Set([word.word, ...word.paraphrases].map((s) => s.toLowerCase()));
      const distractors = takeUnique(
        ranked.map((w) => w.word),
        exclude,
        OPTION_COUNT - 1,
      );
      return assemble(word, type, correct, distractors, rng);
    }
    case "cloze": {
      const cloze = pickOne(clozeCandidates(word), rng);
      if (!cloze) return null;
      // Same-POS words keep the sentence grammatical, so the choice tests meaning, not syntax.
      const samePos = ranked.filter((w) => w.primaryPos === word.primaryPos);
      const distractors = takeUnique(
        (samePos.length >= OPTION_COUNT - 1 ? samePos : ranked).map((w) => w.word),
        new Set([word.word]),
        OPTION_COUNT - 1,
      );
      return assemble(word, type, word.word, distractors, rng, cloze);
    }
  }
}

/**
 * Build a drill. `targets` are the words being tested; `pool` supplies
 * distractors (usually every loaded word, so even a 20-word unit gets rich options).
 * In "mixed" mode each word gets a random feasible type.
 */
export function buildDrill(
  targets: readonly WordEntry[],
  pool: readonly WordEntry[],
  mode: DrillMode,
  length: number,
  rng: Rng,
): DrillQuestion[] {
  const questions: DrillQuestion[] = [];
  for (const word of shuffle(targets, rng)) {
    if (questions.length >= length) break;
    const types = mode === "mixed" ? shuffle(DRILL_TYPES, rng) : [mode];
    for (const t of types) {
      const q = buildQuestion(word, t, pool, rng);
      if (q) {
        questions.push(q);
        break;
      }
    }
  }
  return questions;
}

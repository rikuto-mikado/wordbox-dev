/**
 * True / False Blitz rules — pure: card building, fuse timing, scoring.
 *
 * A card shows one pairing (`mitigate = 軽減する` or `mitigate ≈ alleviate`).
 * About half are true; false cards borrow a plausible meaning/paraphrase from
 * an unrelated word (same POS/level first) so judging them needs real recall.
 */
import { pickOne, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { rankedDistractors, takeUnique } from "../../drill/engine";
import { hasParaphrases } from "../../study/enrichment";
import { FAST_BONUS_POINTS } from "../engine/scoring";

/** `pair` URL option: what the right-hand side of each card is. */
export type BlitzPair = "meaning" | "paraphrase" | "mixed";

export interface BlitzCard {
  word: WordEntry;
  kind: "meaning" | "paraphrase";
  /** Right-hand side as shown */
  shown: string;
  /** Whether `shown` truly pairs with the word */
  truth: boolean;
  /** The true pairing (revealed after a wrong judgement) */
  answer: string;
}

/** Words this pair setting can ask about (paraphrase cards need enriched words). */
export function blitzEligible(pair: BlitzPair): (w: WordEntry) => boolean {
  return pair === "paraphrase" ? hasParaphrases : () => true;
}

export function buildBlitzCard(word: WordEntry, pair: BlitzPair, pool: readonly WordEntry[], rng: Rng): BlitzCard | null {
  const kind = pair === "paraphrase" || (pair === "mixed" && hasParaphrases(word) && rng() < 0.5) ? "paraphrase" : "meaning";
  const answer = kind === "paraphrase" ? pickOne(word.paraphrases, rng) : word.coreJa;
  if (!answer) return null;
  const truth = rng() < 0.5;
  if (truth) return { word, kind, shown: answer, truth, answer };

  const distractors = rankedDistractors(word, pool, rng);
  const candidates = kind === "meaning" ? distractors.map((w) => w.coreJa) : distractors.flatMap((w) => w.paraphrases);
  const exclude = new Set([word.word, word.coreJa, ...word.paraphrases].map((s) => s.toLowerCase()));
  const [shown] = takeUnique(candidates, exclude, 1);
  return shown ? { word, kind, shown, truth, answer } : null;
}

/** Try a few words so one word without a usable decoy never stalls the run. */
export function nextBlitzCard(nextWord: () => WordEntry, pair: BlitzPair, pool: readonly WordEntry[], rng: Rng): BlitzCard | null {
  for (let i = 0; i < 12; i++) {
    const card = buildBlitzCard(nextWord(), pair, pool, rng);
    if (card) return card;
  }
  return null;
}

// --- Fuse -------------------------------------------------------------------

export const FUSE_MAX_MS = 2000;
export const FUSE_MIN_MS = 1100;
const FUSE_MS_PER_COMBO = 30;

/** Time to judge a card: ~2.0s, tightening smoothly with the streak down to a floor. */
export function fuseMs(combo: number): number {
  return Math.max(FUSE_MIN_MS, FUSE_MAX_MS - combo * FUSE_MS_PER_COMBO);
}

/** Answering within the first 40% of the fuse earns FAST BONUS. */
export const QUICK_FRACTION = 0.4;

export function blitzBonus(elapsedMs: number, fuse: number): number {
  return elapsedMs <= fuse * QUICK_FRACTION ? FAST_BONUS_POINTS : 0;
}

export function judge(card: BlitzCard, saidTrue: boolean): boolean {
  return card.truth === saidTrue;
}

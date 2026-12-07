/** Beat Drop rules — pure: question building, fall speed, lane input, FAST BONUS. */
import { shuffle, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";
import {
  buildQuestion,
  rankedDistractors,
  takeUnique,
} from "../../drill/engine";
import { FAST_BONUS_POINTS } from "../engine/scoring";

export type DropVariant = "meaning" | "paraphrase" | "reverse";
export const LANES = 4;

export interface DropQuestion {
  word: WordEntry;
  prompt: string;
  /** Prompt is Japanese (Reverse Drop) */
  promptJa: boolean;
  /** Options are Japanese (Meaning Drop) */
  optionsJa: boolean;
  options: string[];
  answer: number;
}

export function buildDropQuestion(
  word: WordEntry,
  variant: DropVariant,
  pool: readonly WordEntry[],
  rng: Rng,
): DropQuestion | null {
  if (variant === "reverse") {
    const distractors = takeUnique(
      rankedDistractors(word, pool, rng).map((w) => w.word),
      new Set([word.word]),
      LANES - 1,
    );
    if (distractors.length < LANES - 1) return null;
    const options = shuffle([word.word, ...distractors], rng);
    return {
      word,
      prompt: word.coreJa,
      promptJa: true,
      optionsJa: false,
      options,
      answer: options.indexOf(word.word),
    };
  }
  const q = buildQuestion(word, variant, pool, rng);
  if (!q) return null;
  return {
    word,
    prompt: word.word,
    promptJa: false,
    optionsJa: variant === "meaning",
    options: q.options,
    answer: q.answerIndex,
  };
}

/** Try a few words so one word with too few distractors never stalls the run. */
export function nextDropQuestion(
  nextWord: () => WordEntry,
  variant: DropVariant,
  pool: readonly WordEntry[],
  rng: Rng,
): DropQuestion | null {
  for (let i = 0; i < 12; i++) {
    const q = buildDropQuestion(nextWord(), variant, pool, rng);
    if (q) return q;
  }
  return null;
}

// --- Fall speed ------------------------------------------------------------

export const BASE_FALL_SEC = 6.4;
export const MIN_FALL_SEC = 2.6;
const FALL_SEC_PER_COMBO = 0.15;

/** Seconds for a row to cross the playfield at this combo (faster as the streak grows). */
export function fallSeconds(combo: number, fever: boolean): number {
  const sec = Math.max(
    MIN_FALL_SEC,
    BASE_FALL_SEC - combo * FALL_SEC_PER_COMBO,
  );
  return fever ? Math.max(MIN_FALL_SEC, sec * 0.92) : sec;
}

/**
 * Advance a falling row. Speed eases toward its target so combo changes never
 * jerk the row. Returns the new progress (0..1+) and the smoothed speed.
 */
export function stepFall(
  progress: number,
  speed: number,
  targetSpeed: number,
  dtSec: number,
): { progress: number; speed: number } {
  const eased = speed + (targetSpeed - speed) * Math.min(1, dtSec * 4);
  return { progress: progress + eased * dtSec, speed: eased };
}

// --- Scoring ---------------------------------------------------------------

/** Answers struck while the row is still in the top 40% of the lane earn FAST BONUS. */
export const FAST_ZONE = 0.4;

export function fastBonus(progress: number): number {
  return progress < FAST_ZONE ? FAST_BONUS_POINTS : 0;
}

// --- Input ------------------------------------------------------------------

const LANE_KEYS: Record<string, number> = {
  d: 0,
  f: 1,
  j: 2,
  k: 3,
  "1": 0,
  "2": 1,
  "3": 2,
  "4": 3,
};
export const LANE_KEY_LABELS = ["D", "F", "J", "K"] as const;
export const LANE_HOTKEYS = Object.keys(LANE_KEYS);

export function laneForKey(key: string): number | null {
  return LANE_KEYS[key.toLowerCase()] ?? null;
}

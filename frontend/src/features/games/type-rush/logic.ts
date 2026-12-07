/** Type Rush rules — pure: strict prefix typing, hints, alt spellings, tiles, WPM, scoring. */
import { shuffle, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";

export type TypeHint = "none" | "paraphrase" | "cloze";

/** Physical/soft keyboard, or tap-to-type letter tiles (mobile-friendly). */
export type TypingInputMode = "keyboard" | "tiles";

/** Every accepted spelling, lowercase (primary first). */
export function candidates(word: WordEntry): string[] {
  return [
    ...new Set(
      [word.word, ...(word.altSpellings ?? [])].map((s) => s.toLowerCase()),
    ),
  ];
}

export type KeyOutcome =
  { kind: "accept"; typed: string; complete: boolean } | { kind: "reject" };

/**
 * Strict per-character evaluation: a key is accepted only if the result is a
 * prefix of some accepted spelling. Mistypes are rejected outright, so the
 * player never has to backspace and rhythm is never broken.
 */
export function typeChar(
  typed: string,
  ch: string,
  accepted: readonly string[],
): KeyOutcome {
  const next = typed + ch.toLowerCase();
  if (!accepted.some((c) => c.startsWith(next))) return { kind: "reject" };
  return { kind: "accept", typed: next, complete: accepted.includes(next) };
}

/** The next correct letter (Tab hint), following whichever spelling the player is on. */
export function hintChar(
  typed: string,
  accepted: readonly string[],
): string | null {
  const target = accepted.find(
    (c) => c.startsWith(typed) && c.length > typed.length,
  );
  return target ? (target[typed.length] ?? null) : null;
}

/** The spelling to render slots for, given what has been typed so far. */
export function displayTarget(
  typed: string,
  accepted: readonly string[],
): string {
  return accepted.find((c) => c.startsWith(typed)) ?? accepted[0] ?? "";
}

// --- Letter tiles -------------------------------------------------------------

export interface Tile {
  id: number;
  ch: string;
}

const DISTRACTOR_POOL = "aeioustrnlcdmp";

/** Target letters plus a few distractors, shuffled. Distractors avoid letters the word already uses where possible. */
export function buildTiles(word: string, rng: Rng, extra = 3): Tile[] {
  const letters = [...word.toLowerCase()];
  const fresh = [...DISTRACTOR_POOL].filter((c) => !letters.includes(c));
  const source = fresh.length >= extra ? fresh : [...DISTRACTOR_POOL];
  const distractors = shuffle(source, rng).slice(0, extra);
  return shuffle([...letters, ...distractors], rng).map((ch, id) => ({
    id,
    ch,
  }));
}

// --- Metrics & scoring -------------------------------------------------------

/** Standard WPM: (correct characters / 5) per minute. Each finished word adds one "space". */
export function wpm(correctChars: number, elapsedMs: number): number {
  if (elapsedMs < 1000) return 0;
  return Math.round(correctChars / 5 / (elapsedMs / 60000));
}

export function keyAccuracy(correctKeys: number, wrongKeys: number): number {
  const total = correctKeys + wrongKeys;
  return total ? Math.round((correctKeys / total) * 100) : 100;
}

/** Longer words are worth more; each hinted letter takes 15% off (floored at 25%). */
export function wordBase(length: number, hintsUsed: number): number {
  const raw = 60 + length * 10;
  return Math.round(raw * Math.max(0.25, 1 - hintsUsed * 0.15));
}

/** Cloze hint: the first example/collocation with the word blanked out. */
export function clozeHint(word: WordEntry): string | null {
  const forms = new Set(candidates(word));
  for (const text of [
    ...word.examples.map((e) => e.en),
    ...word.collocations.map((c) => c.phrase),
  ]) {
    let found = false;
    const out = text.replace(/[A-Za-z]+/g, (tok) => {
      const t = tok.toLowerCase();
      if (
        !found &&
        [...forms].some(
          (f) =>
            t === f ||
            (t.startsWith(f.replace(/[ey]$/, "")) && t.length - f.length <= 3),
        )
      ) {
        found = true;
        return "＿＿＿";
      }
      return tok;
    });
    if (found) return out;
  }
  return null;
}

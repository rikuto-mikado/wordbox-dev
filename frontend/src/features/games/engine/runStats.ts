/** Per-run counters — pure and immutable. */
import { BASE_POINTS, isFever, multiplierFor } from "./scoring";

export interface RunStats {
  score: number;
  combo: number;
  maxCombo: number;
  hits: number;
  misses: number;
  /** null in timed runs */
  lives: number | null;
  fastBonuses: number;
  /** Missed (or assisted) word ids, first-miss order, unique */
  missedIds: string[];
}

export function initStats(lives: number | null): RunStats {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    misses: 0,
    lives,
    fastBonuses: 0,
    missedIds: [],
  };
}

export interface HitResult {
  stats: RunStats;
  gained: number;
  multiplier: number;
  /** True on the hit that crosses into FEVER */
  enteredFever: boolean;
}

/** Score a correct answer. `base` defaults to BASE_POINTS; `bonus` (e.g. FAST BONUS) is multiplied too. */
export function applyHit(
  s: RunStats,
  opts: { base?: number; bonus?: number; keepCombo?: boolean } = {},
): HitResult {
  const combo = opts.keepCombo ? s.combo : s.combo + 1;
  const multiplier = multiplierFor(combo);
  const gained = Math.round(
    ((opts.base ?? BASE_POINTS) + (opts.bonus ?? 0)) * multiplier,
  );
  return {
    stats: {
      ...s,
      score: s.score + gained,
      combo,
      maxCombo: Math.max(s.maxCombo, combo),
      hits: s.hits + 1,
      fastBonuses: s.fastBonuses + (opts.bonus ? 1 : 0),
    },
    gained,
    multiplier,
    enteredFever: isFever(combo) && !isFever(s.combo),
  };
}

/** A wrong answer, timeout or skip. Breaks the combo; costs a life in Endless when `costsLife`. */
export function applyMiss(
  s: RunStats,
  wordId: string | null,
  opts: { costsLife?: boolean } = {},
): RunStats {
  return {
    ...s,
    combo: 0,
    misses: s.misses + 1,
    lives:
      s.lives !== null && opts.costsLife !== false
        ? Math.max(0, s.lives - 1)
        : s.lives,
    missedIds:
      wordId && !s.missedIds.includes(wordId)
        ? [...s.missedIds, wordId]
        : s.missedIds,
  };
}

/** Break the combo without counting a miss (e.g. a mistyped key). */
export function breakCombo(s: RunStats): RunStats {
  return s.combo === 0 ? s : { ...s, combo: 0 };
}

export function noteMissedWord(s: RunStats, wordId: string): RunStats {
  return s.missedIds.includes(wordId)
    ? s
    : { ...s, missedIds: [...s.missedIds, wordId] };
}

export function accuracyPct(hits: number, misses: number): number {
  const total = hits + misses;
  return total ? Math.round((hits / total) * 100) : 0;
}

export function isOutOfLives(s: RunStats): boolean {
  return s.lives !== null && s.lives <= 0;
}

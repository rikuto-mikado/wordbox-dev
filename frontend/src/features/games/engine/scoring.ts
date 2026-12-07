/**
 * Arcade scoring — pure. Combo ladder x1.0 → x1.5 → x2.0 → x3.0; the top tier
 * is FEVER. All numbers live here so balance changes touch one file.
 */

export const COMBO_TIERS = [
  { minCombo: 0, multiplier: 1.0 },
  { minCombo: 5, multiplier: 1.5 },
  { minCombo: 10, multiplier: 2.0 },
  { minCombo: 15, multiplier: 3.0 },
] as const;

/** Combo count at which FEVER starts (the x3.0 tier). */
export const FEVER_COMBO = 15;
export const BASE_POINTS = 100;
export const FAST_BONUS_POINTS = 50;

export function multiplierFor(combo: number): number {
  let m: number = COMBO_TIERS[0].multiplier;
  for (const t of COMBO_TIERS) if (combo >= t.minCombo) m = t.multiplier;
  return m;
}

export function isFever(combo: number): boolean {
  return combo >= FEVER_COMBO;
}

/** Progress (0..1) toward the next multiplier tier — drives the combo meter. */
export function tierProgress(combo: number): number {
  const next = COMBO_TIERS.find((t) => t.minCombo > combo);
  if (!next) return 1;
  const prev =
    [...COMBO_TIERS].reverse().find((t) => t.minCombo <= combo) ??
    COMBO_TIERS[0];
  return (combo - prev.minCombo) / (next.minCombo - prev.minCombo);
}

export function formatMultiplier(m: number): string {
  return `×${m.toFixed(1)}`;
}

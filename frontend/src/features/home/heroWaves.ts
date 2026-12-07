/**
 * Pure geometry for the hero's flowing contour ribbons.
 *
 * Each bundle is a family of near-parallel sine-sum curves drawn across two
 * identical periods (`VIEW_W = 2 × PERIOD`). Every harmonic completes a whole
 * number of cycles per period, so translating a layer by exactly one period
 * (-50%) lands on an identical frame — a seamless, compositor-only loop.
 */
export const PERIOD = 1200;
export const VIEW_W = PERIOD * 2;
export const VIEW_H = 420;

export interface Harmonic {
  /** Amplitude in view units */
  amp: number;
  /** Whole cycles per period (must be an integer for a seamless loop) */
  cycles: number;
  phase: number;
}

export interface Bundle {
  lines: number;
  /** Baseline of the first line, in view units */
  baseY: number;
  /** Vertical gap between neighbouring lines */
  spacing: number;
  harmonics: readonly Harmonic[];
  /** Extra phase per line — makes the bundle twist like contour lines */
  twist: number;
}

const SAMPLE_STEP = 40;

/** y of line `i` at `x`. */
export function waveY(bundle: Bundle, i: number, x: number): number {
  const swell = 1 + 0.22 * Math.sin(i * 0.55);
  let y = bundle.baseY + i * bundle.spacing;
  for (const [k, h] of bundle.harmonics.entries()) {
    y += h.amp * swell * Math.sin((2 * Math.PI * h.cycles * x) / PERIOD + h.phase + i * bundle.twist * (k + 1));
  }
  return y;
}

const r = (n: number) => Math.round(n * 10) / 10;

/** Smooth path through samples of line `i` (Catmull-Rom converted to cubic Béziers). */
export function wavePath(bundle: Bundle, i: number): string {
  const pts: [number, number][] = [];
  for (let x = -SAMPLE_STEP; x <= VIEW_W + SAMPLE_STEP; x += SAMPLE_STEP) pts.push([x, waveY(bundle, i, x)]);
  const first = pts[1];
  if (!first) return "";
  let d = `M${r(first[0])} ${r(first[1])}`;
  for (let j = 1; j < pts.length - 2; j++) {
    const p0 = pts[j - 1];
    const p1 = pts[j];
    const p2 = pts[j + 1];
    const p3 = pts[j + 2];
    if (!p0 || !p1 || !p2 || !p3) continue;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${r(c1x)} ${r(c1y)} ${r(c2x)} ${r(c2y)} ${r(p2[0])} ${r(p2[1])}`;
  }
  return d;
}

/** Closed ribbon between the bundle's first and last line (a soft filled band). */
export function ribbonPath(bundle: Bundle): string {
  const top = wavePath(bundle, 0);
  const steps: string[] = [];
  for (let x = VIEW_W; x >= 0; x -= SAMPLE_STEP) steps.push(`L${r(x)} ${r(waveY(bundle, bundle.lines - 1, x))}`);
  return `${top}${steps.join("")}Z`;
}

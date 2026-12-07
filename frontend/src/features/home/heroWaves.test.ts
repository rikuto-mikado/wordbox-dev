import { describe, expect, it } from "vitest";
import { PERIOD, ribbonPath, VIEW_W, waveY, wavePath, type Bundle } from "./heroWaves";

const bundle: Bundle = {
  lines: 6,
  baseY: 150,
  spacing: 8,
  twist: 0.1,
  harmonics: [
    { amp: 50, cycles: 1, phase: 0.4 },
    { amp: 18, cycles: 3, phase: 1.2 },
  ],
};

describe("hero waves", () => {
  it("repeats exactly every period, so a -50% drift loops seamlessly", () => {
    for (let i = 0; i < bundle.lines; i++) {
      for (const x of [0, 137, 600, 1111]) {
        expect(waveY(bundle, i, x + PERIOD)).toBeCloseTo(waveY(bundle, i, x), 6);
      }
    }
    expect(VIEW_W).toBe(PERIOD * 2);
  });

  it("builds smooth paths spanning the full view and a closed ribbon", () => {
    const d = wavePath(bundle, 0);
    expect(d.startsWith("M0 ")).toBe(true);
    expect(d).toContain(` ${VIEW_W} `);
    expect(d).not.toMatch(/NaN/);
    expect(ribbonPath(bundle).endsWith("Z")).toBe(true);
  });
});

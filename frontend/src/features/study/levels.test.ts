import { describe, expect, it } from "vitest";
import { formatLevel, LEVEL_META, levelSlug } from "@/lib/format";
import { BANDS } from "@/types";
import { describeScope } from "./scope";
import { manifest } from "./testData";

describe("trademark-free levels", () => {
  it("shows internal bands only as B2 / C1 / C2", () => {
    expect(BANDS.map(formatLevel)).toEqual(["B2", "C1", "C2"]);
    expect(BANDS.map(levelSlug)).toEqual(["b2", "c1", "c2"]);
    expect(describeScope({ kind: "band", band: 7 }, manifest)).toBe("Level C1");
  });

  it("gives every level a tier, a description and three sample words", () => {
    for (const band of BANDS) {
      const meta = LEVEL_META[formatLevel(band)];
      expect(meta.tier).toBeTruthy();
      expect(meta.description.length).toBeGreaterThan(20);
      expect(meta.samples).toHaveLength(3);
    }
  });

  it("never names an exam brand in compiled display data", () => {
    const display = manifest.tracks.flatMap((t) => [t.title, t.titleJa]).concat(manifest.sections.map((s) => s.title));
    for (const text of display) expect(text).not.toMatch(/ielts|band\s*[6-8]/i);
    expect(manifest.tracks.map((t) => t.title)).toEqual(["Academic Core", "Core Topics"]);
  });
});

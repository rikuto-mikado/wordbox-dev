import { describe, expect, it } from "vitest";
import type { Manifest, ManifestSection } from "@/types";
import { firstEnrichedSection, nextScope } from "./scope";

const units = (enriched: number[]) =>
  enriched.map((e, i) => ({ unit: (i + 1) as 1 | 2 | 3 | 4 | 5, wordCount: 20, enrichedCount: e }));

const section = (n: number, enriched: number[]): ManifestSection =>
  ({
    id: `sec-00${n}`,
    index: n,
    title: `Core 0${n}`,
    wordCount: enriched.length * 20,
    enrichedCount: enriched.reduce((a, b) => a + b, 0),
    units: units(enriched),
  }) as ManifestSection;

const manifest = {
  sections: [section(1, [0, 0, 0, 0, 0]), section(2, [0, 0, 20, 0, 0]), section(3, [0, 0, 0])],
} as unknown as Manifest;

describe("next scope", () => {
  it("continues to the next unit, then into the next section's first unit", () => {
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-001", unit: 2 })).toEqual({
      scope: { kind: "section", sectionId: "sec-001", unit: 3 },
      step: "unit",
    });
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-001", unit: 5 })).toEqual({
      scope: { kind: "section", sectionId: "sec-002", unit: 1 },
      step: "section",
    });
  });

  it("moves whole-section runs to the next section and stops at the end", () => {
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-002", unit: null })?.scope.sectionId).toBe("sec-003");
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-003", unit: null })).toBeNull();
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-003", unit: 3 })).toBeNull();
  });

  it("only offers section scopes", () => {
    expect(nextScope(manifest, { kind: "all" })).toBeNull();
    expect(nextScope(manifest, { kind: "band", band: 7 })).toBeNull();
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-999", unit: null })).toBeNull();
  });

  it("skips scopes without enriched words for enriched-only modes", () => {
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-001", unit: 1 }, true)).toEqual({
      scope: { kind: "section", sectionId: "sec-002", unit: 3 },
      step: "section",
    });
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-001", unit: null }, true)?.scope.sectionId).toBe("sec-002");
    expect(nextScope(manifest, { kind: "section", sectionId: "sec-002", unit: null }, true)).toBeNull();
  });

  it("finds the first enriched section for Jump to Enriched", () => {
    expect(firstEnrichedSection(manifest)?.id).toBe("sec-002");
    expect(firstEnrichedSection({ sections: [section(1, [0])] } as unknown as Manifest)).toBeNull();
  });
});

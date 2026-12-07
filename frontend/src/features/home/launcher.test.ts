import { describe, expect, it } from "vitest";
import { parseRoute } from "@/lib/router";
import type { ManifestSection } from "@/types";
import { manifest } from "../study/testData";
import {
  beatDropOptions,
  blitzOptions,
  drillOptions,
  launcherHref,
  launcherMode,
  matchGridOptions,
  needsEnriched,
  playHref,
  typeRushOptions,
  withOption,
} from "../study/launch";
import { resolveScope } from "../study/scope";
import { levelLabel, filterSections, matrixStep, pageOf, paginate, tileNumber } from "./matrix";
import { MODE_GROUPS } from "./modeMeta";

const q = (s: string) => new URLSearchParams(s);

describe("launch URLs", () => {
  it("builds direct-launch links with only that mode's options", () => {
    const params = q("mode=beat-drop&scope=sec-004&unit=2&sec=120&v=reverse&dir=ja-en&type=cloze");
    expect(playHref("beat-drop", params)).toBe("/beat-drop?scope=sec-004&unit=2&v=reverse&sec=120");
    expect(playHref("drill", params)).toBe("/drill?scope=sec-004&unit=2&type=cloze");
    expect(playHref("flashcard", params)).toBe("/flashcard?scope=sec-004&unit=2&dir=ja-en");
  });

  it("drops defaults so links stay short", () => {
    expect(playHref("type-rush", q("scope=all&sec=60&hint=paraphrase&input=keyboard"))).toBe("/type-rush?scope=all");
    const p = withOption(q("n=50"), "n", 20);
    expect(p.has("n")).toBe(false);
    expect(withOption(q(""), "sec", 0).get("sec")).toBe("0");
  });

  it("returns to the launcher with mode, scope and every option re-selected", () => {
    expect(launcherHref("drill", q("scope=level-c1&type=meaning&n=50"))).toBe("/?mode=drill&scope=level-c1&type=meaning&n=50");
    expect(launcherMode(q("mode=type-rush"))).toBe("type-rush");
    expect(launcherMode(q("mode=chess"))).toBe("flashcard");
  });

  it("parses options defensively", () => {
    expect(drillOptions(q("type=nope&n=7"))).toEqual({ type: "mixed", n: 20 });
    expect(beatDropOptions(q("v=reverse&sec=0"))).toEqual({ v: "reverse", run: { kind: "endless", lives: 3 } });
    expect(typeRushOptions(q("input=tiles&sec=abc"))).toEqual({
      hint: "paraphrase",
      input: "tiles",
      run: { kind: "timed", durationSec: 60 },
    });
  });

  it("flags options that can only use enriched words", () => {
    expect(needsEnriched("drill", q("type=paraphrase"))).toBe(true);
    expect(needsEnriched("drill", q("type=mixed"))).toBe(false);
    expect(needsEnriched("beat-drop", q("v=paraphrase"))).toBe(true);
    expect(needsEnriched("type-rush", q("hint=paraphrase"))).toBe(false);
    expect(needsEnriched("blitz", q("pair=paraphrase"))).toBe(true);
    expect(needsEnriched("blitz", q("pair=mixed"))).toBe(false);
    expect(needsEnriched("match-grid", q("pair=paraphrase"))).toBe(true);
    expect(needsEnriched("match-grid", q(""))).toBe(false);
    expect(needsEnriched("chain-link", q(""))).toBe(true);
  });

  it("launches the arcade trio with their own options", () => {
    const params = q("scope=sec-002&unit=3&pair=paraphrase&sec=0&v=reverse");
    expect(playHref("blitz", params)).toBe("/blitz?scope=sec-002&unit=3&pair=paraphrase&sec=0");
    expect(playHref("match-grid", params)).toBe("/match-grid?scope=sec-002&unit=3&pair=paraphrase&sec=0");
    expect(playHref("chain-link", params)).toBe("/chain-link?scope=sec-002&unit=3&sec=0");
    expect(blitzOptions(q("pair=mixed&sec=90"))).toEqual({ pair: "mixed", run: { kind: "timed", durationSec: 90 } });
    // Match Grid has no mixed board; unknown values fall back to the default.
    expect(matchGridOptions(q("pair=mixed")).pair).toBe("meaning");
    expect(launcherMode(q("mode=chain-link"))).toBe("chain-link");
    const route = parseRoute("/match-grid?scope=level-c1&sec=0");
    expect(route.name === "play" && route.mode).toBe("match-grid");
  });

  it("routes every mode by id and keeps the launcher query", () => {
    const play = parseRoute("/beat-drop?scope=sec-004&unit=2&sec=60");
    expect(play.name).toBe("play");
    if (play.name === "play") {
      expect(play.mode).toBe("beat-drop");
      expect(play.params.get("unit")).toBe("2");
    }
    const home = parseRoute("/?mode=drill&scope=all");
    expect(home.name === "home" && home.params.get("mode")).toBe("drill");
    expect(parseRoute("/games/beat-drop/play").name).toBe("not-found");
  });
});

describe("launcher scope resolution", () => {
  it("falls back for unknown sections, units and topics", () => {
    const first = manifest.sections[0]?.id;
    expect(resolveScope(manifest, null)).toEqual({ kind: "section", sectionId: first, unit: null });
    expect(resolveScope(manifest, { kind: "section", sectionId: "sec-999", unit: 2 })).toEqual({ kind: "section", sectionId: first, unit: null });
    expect(resolveScope(manifest, { kind: "band", band: 7 })).toEqual({ kind: "band", band: 7 });
  });
});

describe("section explorer", () => {
  it("moves through a 5-column card grid, flowing across pages", () => {
    expect(matrixStep(0, "ArrowLeft", 28)).toBe(0);
    expect(matrixStep(9, "ArrowRight", 28)).toBe(10);
    expect(matrixStep(7, "ArrowDown", 28)).toBe(12);
    expect(matrixStep(23, "ArrowDown", 28)).toBe(23);
    expect(matrixStep(13, "ArrowUp", 28)).toBe(8);
    expect(matrixStep(5, "End", 28)).toBe(27);
    expect(matrixStep(5, "Enter", 28)).toBeNull();
    expect(matrixStep(0, "ArrowRight", 0)).toBeNull();
    // Phones lay cards out two per row.
    expect(matrixStep(3, "ArrowDown", 28, 2)).toBe(5);
  });

  it("paginates ten sections per page with range labels", () => {
    const pages = paginate(manifest.sections, manifest.sections.length);
    expect(pages.flatMap((p) => p.sections)).toEqual(manifest.sections);
    expect(pages.every((p) => p.sections.length <= 10)).toBe(true);
    const fake = Array.from({ length: 28 }, (_, i) => ({ ...manifest.sections[0], index: i + 1 }) as ManifestSection);
    expect(paginate(fake, 28).map((p) => p.label)).toEqual(["01–10", "11–20", "21–28"]);
    expect(paginate(fake.slice(0, 1), 1).map((p) => p.label)).toEqual(["01"]);
    expect(pageOf(0)).toBe(0);
    expect(pageOf(10)).toBe(1);
    expect(pageOf(-1)).toBe(0);
  });

  it("filters sections by track or enrichment", () => {
    expect(filterSections(manifest.sections, "all")).toEqual(manifest.sections);
    const topics = filterSections(manifest.sections, "ielts-topics");
    expect(topics.length).toBeGreaterThan(0);
    expect(topics.every((s) => s.track === "ielts-topics")).toBe(true);
    const enriched = filterSections(manifest.sections, "enriched");
    expect(enriched.length).toBeGreaterThan(0);
    expect(enriched.every((s) => s.enrichedCount > 0)).toBe(true);
    expect(enriched.length).toBe(manifest.sections.filter((s) => s.enrichedCount > 0).length);
  });

  it("labels cards and level ranges", () => {
    const sec = { index: 4, bands: { "6.0": 0, "7.0": 100, "8.0": 0 } } as ManifestSection;
    expect(tileNumber(sec, 50)).toBe("04");
    expect(tileNumber(sec, 120)).toBe("004");
    expect(levelLabel(sec)).toBe("C1");
    expect(levelLabel({ ...sec, bands: { "6.0": 40, "7.0": 40, "8.0": 20 } })).toBe("B2–C2");
    expect(levelLabel({ ...sec, bands: { "6.0": 0, "7.0": 0, "8.0": 0 } })).toBe("—");
  });

  it("groups the seven modes into Core Study and Arcade in shortcut order", () => {
    expect(MODE_GROUPS.map((g) => g.modes)).toEqual([
      ["flashcard", "drill"],
      ["beat-drop", "type-rush", "blitz", "match-grid", "chain-link"],
    ]);
  });
});

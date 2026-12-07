import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { buildDrill, buildQuestion, clozeCandidates, isRelated, blankOut, supportsMode } from "../drill/engine";
import { createFlashReducer, currentCardId, firstPassAccuracy, initFlashState } from "../flashcard/engine";
import { scopeFromParams, scopeKey, sectionsForScope, withScope, wordsInScope, type StudyScope } from "./scope";
import { enrichmentNote, scopeEnrichment, shortNuance, wordNote } from "./enrichment";
import { byWord, manifest, words } from "./testData";

describe("scope", () => {
  const parse = (q: string) => scopeFromParams(new URLSearchParams(q));

  it("round-trips through readable URL params", () => {
    const scopes: StudyScope[] = [
      { kind: "section", sectionId: "sec-001", unit: 3 },
      { kind: "section", sectionId: "sec-004", unit: null },
      { kind: "topic", topic: "energy" },
      { kind: "band", band: 7 },
      { kind: "all" },
    ];
    for (const s of scopes) expect(scopeFromParams(withScope(new URLSearchParams(), s))).toEqual(s);
    expect(scopeKey({ kind: "section", sectionId: "sec-004", unit: 2 })).toBe("scope=sec-004&unit=2");
    expect(scopeKey({ kind: "band", band: 8 })).toBe("scope=level-c2");
    expect(scopeFromParams(new URLSearchParams("scope=level-b2"))).toEqual({ kind: "band", band: 6 });
    // Legacy bookmarks keep working: band-7 is read as Level C1 (and re-written as level-c1).
    expect(scopeFromParams(new URLSearchParams("scope=band-7"))).toEqual({ kind: "band", band: 7 });
    expect(scopeKey({ kind: "band", band: 7 })).toBe("scope=level-c1");
  });

  it("rejects malformed scopes and ignores bad units", () => {
    for (const q of ["", "scope=", "scope=../x", "scope=topic-astrology", "scope=band-5", "scope=level-a1", "scope=level-", "scope=bookmarks", "scope=unit:sec-001:1"]) {
      expect(parse(q)).toBeNull();
    }
    expect(parse("scope=sec-001&unit=9")).toEqual({ kind: "section", sectionId: "sec-001", unit: null });
  });

  it("replaces a stale unit when the scope changes", () => {
    const p = withScope(new URLSearchParams("scope=sec-001&unit=2&mode=drill"), { kind: "band", band: 6 });
    expect(p.get("unit")).toBeNull();
    expect(p.get("mode")).toBe("drill");
  });

  it("resolves the minimal set of sections and filters words", () => {
    const energy = sectionsForScope(manifest, { kind: "topic", topic: "energy" });
    expect(energy).toContain("sec-001");
    expect(energy).toEqual(manifest.sections.filter((s) => s.topics.includes("energy")).map((s) => s.id));
    expect(sectionsForScope(manifest, { kind: "section", sectionId: "sec-999", unit: 1 })).toEqual([]);
    expect(wordsInScope(words, { kind: "section", sectionId: "sec-001", unit: 2 })).toHaveLength(20);
    expect(wordsInScope(words, { kind: "section", sectionId: "sec-001", unit: null })).toHaveLength(words.filter((w) => w.sectionId === "sec-001").length);
    expect(wordsInScope(words, { kind: "band", band: 8 })).toHaveLength(20);
  });
});

describe("flashcard engine", () => {
  const ids = ["a", "b", "c"];

  it("loops unknown words into retry rounds until everything is cleared", () => {
    const reduce = createFlashReducer("sequential", createRng(1));
    let s = initFlashState(ids, "sequential", createRng(1));
    s = reduce(s, { type: "flip" });
    s = reduce(s, { type: "known" }); // a
    s = reduce(s, { type: "flip" });
    s = reduce(s, { type: "unknown" }); // b (after flip → advances)
    s = reduce(s, { type: "known" }); // c
    expect(s.round).toBe(2);
    expect(s.queue).toEqual(["b"]);
    expect(currentCardId(s)).toBe("b");
    s = reduce(s, { type: "unknown" }); // reveal first (not flipped)
    expect(s.flipped).toBe(true);
    expect(s.revealedUnknown).toBe(true);
    expect(currentCardId(s)).toBe("b");
    s = reduce(s, { type: "known" }); // advances, still counts as unknown
    expect(s.round).toBe(3);
    s = reduce(s, { type: "known" });
    expect(s.status).toBe("done");
    expect(s.cleared).toBe(3);
    expect(s.missed).toEqual(["b"]);
    expect(firstPassAccuracy(s)).toBe(67);
  });

  it("supports early exit and ignores input afterwards", () => {
    const reduce = createFlashReducer("sequential", createRng(1));
    let s = initFlashState(ids, "sequential", createRng(1));
    s = reduce(s, { type: "exit" });
    expect(s.status).toBe("exited");
    expect(reduce(s, { type: "known" })).toBe(s);
  });

  it("tracks streaks", () => {
    const reduce = createFlashReducer("shuffled", createRng(2));
    let s = initFlashState(ids, "shuffled", createRng(2));
    s = reduce(s, { type: "known" });
    s = reduce(s, { type: "known" });
    expect(s.streak).toBe(2);
    s = reduce(s, { type: "flip" });
    s = reduce(s, { type: "unknown" });
    expect(s.streak).toBe(0);
    expect(s.maxStreak).toBe(2);
  });
});

describe("drill engine", () => {
  it("never offers a synonym of the target as a distractor", () => {
    expect(isRelated(byWord("analyse"), byWord("scrutinise"))).toBe(true); // shared paraphrase 'examine'
    for (let seed = 0; seed < 50; seed++) {
      for (const target of words) {
        const q = buildQuestion(target, "paraphrase", words, createRng(seed));
        if (!q) continue;
        const wrong = q.options.filter((_, i) => i !== q.answerIndex);
        for (const w of wrong) {
          expect(target.paraphrases).not.toContain(w);
          const asWord = words.find((x) => x.word === w);
          if (asWord) expect(isRelated(target, asWord)).toBe(false);
        }
      }
    }
  });

  it("builds 4 unique options with the answer present", () => {
    const rng = createRng(7);
    for (const type of ["meaning", "paraphrase", "cloze"] as const) {
      for (const target of words) {
        const q = buildQuestion(target, type, words, rng);
        if (!q) continue;
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        const answer = q.options[q.answerIndex];
        if (type === "meaning") expect(answer).toBe(target.coreJa);
        if (type === "paraphrase") expect(target.paraphrases).toContain(answer);
        if (type === "cloze") expect(answer).toBe(target.word);
      }
    }
  });

  it("prefers same-POS, same-band distractors", () => {
    const target = byWord("mitigate");
    const q = buildQuestion(target, "meaning", words, createRng(3));
    const wrong = q?.options.filter((_, i) => i !== q.answerIndex) ?? [];
    for (const ja of wrong) {
      const w = words.find((x) => x.coreJa === ja);
      expect(w?.primaryPos).toBe("verb");
      expect(w?.band).toBe(7);
    }
  });

  it("finds inflected forms and alt spellings for cloze", () => {
    expect(blankOut("Researchers analysed data.", byWord("analyse"))?.removed).toBe("analysed");
    expect(blankOut("Attitudes varies.", byWord("vary"))?.removed).toBe("varies");
    expect(blankOut("It is estimated that", byWord("estimate"))?.removed).toBe("estimated");
    const coverage = words.filter((w) => clozeCandidates(w).length > 0).length;
    expect(coverage).toBeGreaterThanOrEqual(95);
  });

  it("respects drill length and mixes types", () => {
    const qs = buildDrill(words, words, "mixed", 30, createRng(11));
    expect(qs).toHaveLength(30);
    expect(new Set(qs.map((q) => q.type)).size).toBe(3);
    expect(new Set(qs.map((q) => q.word.id)).size).toBe(30);
  });
});

describe("enrichment degradation", () => {
  const enriched = words[0] as WordEntry;
  const base: WordEntry = {
    ...enriched,
    id: "wb-9999",
    word: "zygote",
    coreJa: "接合子",
    senses: [{ pos: enriched.primaryPos, ja: "接合子", nuanceJa: "接合子,受精卵 / 細胞" }],
    paraphrases: [],
    collocations: [],
    examples: [],
    enriched: false,
  };

  it("notes fall back to the dictionary nuance, never an empty ≈", () => {
    expect(wordNote(enriched)).toMatch(/^≈ /);
    expect(wordNote(base)).toBe("接合子,受精卵");
    expect(shortNuance({ ...base, senses: [{ pos: base.primaryPos, ja: "x", nuanceJa: "あ".repeat(60) }] }, 10)).toHaveLength(10);
  });

  it("enriched-only drill types skip base words; meaning and mixed keep them", () => {
    expect(supportsMode(base, "meaning")).toBe(true);
    expect(supportsMode(base, "mixed")).toBe(true);
    expect(supportsMode(base, "paraphrase")).toBe(false);
    expect(supportsMode(base, "cloze")).toBe(false);
    expect(supportsMode(enriched, "paraphrase")).toBe(true);
    const rng = createRng(7);
    const mixed = buildDrill([base], [...words, base], "mixed", 1, rng);
    expect(mixed[0]?.type).toBe("meaning");
    expect(buildDrill([base], [...words, base], "paraphrase", 1, rng)).toHaveLength(0);
  });

  it("scope availability comes from manifest counts", () => {
    const sec = manifest.sections[0];
    if (!sec) throw new Error("no sections");
    const unit = sec.units[0];
    if (!unit) throw new Error("no units");
    expect(scopeEnrichment(manifest, { kind: "section", sectionId: sec.id, unit: unit.unit })).toEqual({
      enriched: unit.enrichedCount,
      total: unit.wordCount,
    });
    expect(scopeEnrichment(manifest, { kind: "section", sectionId: sec.id, unit: null })).toEqual({
      enriched: sec.enrichedCount,
      total: sec.wordCount,
    });
    expect(scopeEnrichment(manifest, { kind: "all" })).toEqual({ enriched: manifest.enrichedWords, total: manifest.totalWords });
    expect(scopeEnrichment(manifest, { kind: "section", sectionId: "sec-999", unit: 1 })).toEqual({ enriched: 0, total: 0 });
    expect(enrichmentNote({ enriched: 0, total: 20 })).toMatch(/No enriched words/);
    expect(enrichmentNote({ enriched: 20, total: 20 })).toMatch(/All 20/);
    expect(enrichmentNote(null)).toMatch(/only enriched/);
  });
});

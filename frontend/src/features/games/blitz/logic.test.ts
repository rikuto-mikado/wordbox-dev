import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { byWord, words } from "../../study/testData";
import { FAST_BONUS_POINTS } from "../engine/scoring";
import { blitzBonus, blitzEligible, buildBlitzCard, FUSE_MAX_MS, FUSE_MIN_MS, fuseMs, judge, nextBlitzCard } from "./logic";

const base = (w: WordEntry): WordEntry => ({ ...w, enriched: false, paraphrases: [], collocations: [], examples: [] });

describe("blitz cards", () => {
  it("deals roughly half true and half false cards", () => {
    const rng = createRng(1);
    const cards = words.map((w) => buildBlitzCard(w, "meaning", words, rng));
    const truths = cards.filter((c) => c?.truth).length;
    expect(cards.every((c) => c !== null)).toBe(true);
    expect(truths).toBeGreaterThan(cards.length * 0.3);
    expect(truths).toBeLessThan(cards.length * 0.7);
  });

  it("true meaning cards show the word's own gloss; false ones never do", () => {
    const rng = createRng(7);
    for (const w of words) {
      const c = buildBlitzCard(w, "meaning", words, rng);
      if (!c) throw new Error("no card");
      expect(c.kind).toBe("meaning");
      expect(c.answer).toBe(w.coreJa);
      if (c.truth) expect(c.shown).toBe(w.coreJa);
      else expect(c.shown).not.toBe(w.coreJa);
    }
  });

  it("false paraphrase cards never show one of the word's real paraphrases", () => {
    const rng = createRng(3);
    for (const w of words) {
      const c = buildBlitzCard(w, "paraphrase", words, rng);
      if (!c) throw new Error("no card");
      expect(c.kind).toBe("paraphrase");
      expect(w.paraphrases).toContain(c.answer);
      const own = w.paraphrases.map((p) => p.toLowerCase());
      expect(own.includes(c.shown.toLowerCase())).toBe(c.truth);
    }
  });

  it("mixed falls back to meaning for words without paraphrases", () => {
    const rng = createRng(5);
    const plain = base(byWord("analyse"));
    for (let i = 0; i < 20; i++) expect(buildBlitzCard(plain, "mixed", words, rng)?.kind).toBe("meaning");
    const kinds = new Set(words.map((w) => buildBlitzCard(w, "mixed", words, rng)?.kind));
    expect(kinds).toEqual(new Set(["meaning", "paraphrase"]));
  });

  it("paraphrase pairs need enriched words; nextBlitzCard skips unusable ones", () => {
    const plain = base(byWord("assess"));
    expect(blitzEligible("paraphrase")(plain)).toBe(false);
    expect(blitzEligible("meaning")(plain)).toBe(true);
    expect(buildBlitzCard(plain, "paraphrase", words, createRng(1))).toBeNull();
    let i = 0;
    const seq = [plain, plain, byWord("assess")];
    const card = nextBlitzCard(() => seq[i++ % seq.length] as WordEntry, "paraphrase", words, createRng(2));
    expect(card?.word.word).toBe("assess");
  });

  it("judges a verdict against the card's truth", () => {
    const c = buildBlitzCard(byWord("assess"), "meaning", words, createRng(9));
    if (!c) throw new Error("no card");
    expect(judge(c, c.truth)).toBe(true);
    expect(judge(c, !c.truth)).toBe(false);
  });
});

describe("blitz fuse", () => {
  it("starts at ~2.0s and tightens with combo down to a floor", () => {
    expect(fuseMs(0)).toBe(FUSE_MAX_MS);
    expect(fuseMs(10)).toBeLessThan(fuseMs(5));
    expect(fuseMs(500)).toBe(FUSE_MIN_MS);
  });

  it("pays FAST BONUS only in the first part of the fuse", () => {
    expect(blitzBonus(300, 2000)).toBe(FAST_BONUS_POINTS);
    expect(blitzBonus(1500, 2000)).toBe(0);
  });
});

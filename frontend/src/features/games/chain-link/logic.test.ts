import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { byWord, words } from "../../study/testData";
import {
  buildChainRound,
  chainEligible,
  chainLinks,
  collocationPartner,
  initProgress,
  MAX_LINKS,
  nextChainRound,
  orbitPoint,
  portraitPoint,
  ORBIT_NODES,
  tapNode,
  type ChainRound,
} from "./logic";

const base = (w: WordEntry): WordEntry => ({ ...w, enriched: false, paraphrases: [], collocations: [], examples: [] });

function round(seed = 1, w = byWord("assess")): ChainRound {
  const r = buildChainRound(w, words, createRng(seed));
  if (!r) throw new Error("no round");
  return r;
}

describe("chain link: links", () => {
  it("turns collocations into partner fragments around the headword", () => {
    const assess = byWord("assess");
    expect(collocationPartner("assess the impact of", assess)).toBe("～ the impact of");
    expect(collocationPartner("a holistic approach", byWord("approach"))).toBe("a holistic ～");
    expect(collocationPartner("assess", assess)).toBeNull();
    expect(collocationPartner("evaluate the risk", assess)).toBeNull();
  });

  it("lists paraphrases first, then collocation partners, without duplicates", () => {
    const links = chainLinks(byWord("analyse"));
    expect(links.map((l) => l.kind)).toEqual(["paraphrase", "paraphrase", "paraphrase", "collocation", "collocation"]);
    expect(links.map((l) => l.text)).toContain("～ data");
  });

  it("only enriched words with at least two links can anchor a round", () => {
    expect(chainEligible(byWord("assess"))).toBe(true);
    expect(chainEligible(base(byWord("assess")))).toBe(false);
    expect(buildChainRound(base(byWord("assess")), words, createRng(1))).toBeNull();
  });
});

describe("chain link: rounds", () => {
  it("builds six orbit nodes with up to three valid links, mixing both kinds", () => {
    for (const w of words) {
      const r = round(4, w);
      expect(r.nodes).toHaveLength(ORBIT_NODES);
      expect(r.validCount).toBe(MAX_LINKS);
      const valid = r.nodes.filter((n) => n.valid);
      expect(valid).toHaveLength(r.validCount);
      expect(new Set(valid.map((n) => n.kind))).toEqual(new Set(["paraphrase", "collocation"]));
    }
  });

  it("never offers a decoy that is really one of the focus word's links", () => {
    for (const w of words) {
      const own = new Set(chainLinks(w).map((l) => l.text.toLowerCase()));
      const r = round(9, w);
      for (const n of r.nodes) expect(own.has(n.text.toLowerCase())).toBe(n.valid);
      expect(new Set(r.nodes.map((n) => n.text.toLowerCase())).size).toBe(r.nodes.length);
    }
  });

  it("skips words that cannot form a round", () => {
    let i = 0;
    const seq = [base(byWord("assess")), byWord("approach")];
    expect(nextChainRound(() => seq[i++ % 2] as WordEntry, words, createRng(2))?.word.word).toBe("approach");
  });
});

describe("chain link: taps", () => {
  it("links valid nodes in order and completes on the last one", () => {
    const r = round();
    const valid = r.nodes.flatMap((n, i) => (n.valid ? [i] : []));
    let p = initProgress();
    valid.forEach((idx, k) => {
      const res = tapNode(r, p, idx);
      expect(res.outcome).toBe(k === valid.length - 1 ? "complete" : "link");
      p = res.progress;
    });
    expect(p.linked).toEqual(valid);
    expect(p.status).toBe("complete");
    expect(tapNode(r, p, valid[0] as number).outcome).toBe("ignored");
  });

  it("ignores repeat taps and fails the round after two wrong taps", () => {
    const r = round();
    const wrong = r.nodes.flatMap((n, i) => (n.valid ? [] : [i]));
    let res = tapNode(r, initProgress(), wrong[0] as number);
    expect(res.outcome).toBe("wrong");
    expect(tapNode(r, res.progress, wrong[0] as number).outcome).toBe("ignored");
    res = tapNode(r, res.progress, wrong[1] as number);
    expect(res.outcome).toBe("failed");
    expect(res.progress.status).toBe("failed");
    expect(tapNode(r, res.progress, r.nodes.findIndex((n) => n.valid)).outcome).toBe("ignored");
    expect(tapNode(r, initProgress(), 99).outcome).toBe("ignored");
  });

  it("places nodes evenly on the orbit starting at 12 o'clock", () => {
    const top = orbitPoint(0, 6);
    expect(top.x).toBeCloseTo(50);
    expect(top.y).toBeCloseTo(12);
    expect(orbitPoint(3, 6).y).toBeCloseTo(88);
  });

  it("keeps portrait nodes off the centre row and inside the field", () => {
    for (const n of [3, 4, 5, 6]) {
      const pts = Array.from({ length: n }, (_, i) => portraitPoint(i, n));
      for (const p of pts) {
        // never level with the focus card: at least half the vertical radius away from the centre row
        expect(Math.abs(p.y - 50)).toBeGreaterThanOrEqual(24 - 1e-9);
        expect(p.x).toBeGreaterThanOrEqual(13 - 1e-9);
        expect(p.x).toBeLessThanOrEqual(87 + 1e-9);
      }
      // distinct positions
      expect(new Set(pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size).toBe(n);
    }
    // six nodes: top arc then bottom arc, clockwise from the top-left
    expect(portraitPoint(1, 6)).toEqual({ x: expect.closeTo(50) as number, y: expect.closeTo(8) as number });
    expect(portraitPoint(4, 6).y).toBeCloseTo(92);
  });
});


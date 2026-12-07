import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/random";
import { byWord, words } from "../study/testData";
import {
  buildDropQuestion,
  fallSeconds,
  fastBonus,
  laneForKey,
  MIN_FALL_SEC,
  nextDropQuestion,
  stepFall,
} from "./beat-drop/logic";
import { createDeck } from "./engine/deck";
import { parseRunMode, runModeParam } from "./engine/runConfig";
import {
  accuracyPct,
  applyHit,
  applyMiss,
  initStats,
  isOutOfLives,
} from "./engine/runStats";
import { isFever, multiplierFor, tierProgress } from "./engine/scoring";
import {
  buildTiles,
  candidates,
  clozeHint,
  displayTarget,
  hintChar,
  keyAccuracy,
  typeChar,
  wordBase,
  wpm,
} from "./type-rush/logic";

describe("scoring", () => {
  it("climbs the x1.0 → x1.5 → x2.0 → x3.0 ladder and enters FEVER at the top", () => {
    expect([0, 4, 5, 9, 10, 14, 15, 40].map(multiplierFor)).toEqual([
      1, 1, 1.5, 1.5, 2, 2, 3, 3,
    ]);
    expect(isFever(14)).toBe(false);
    expect(isFever(15)).toBe(true);
    expect(tierProgress(7)).toBeCloseTo(0.4);
    expect(tierProgress(99)).toBe(1);
  });

  it("applies multiplier to base + bonus and flags FEVER entry once", () => {
    let s = initStats(null);
    let entered = 0;
    for (let i = 0; i < 16; i++) {
      const r = applyHit(s, { bonus: 50 });
      if (r.enteredFever) entered++;
      s = r.stats;
    }
    expect(entered).toBe(1);
    expect(s.combo).toBe(16);
    // 4×150×1 + 5×150×1.5 + 5×150×2 + 2×150×3
    expect(s.score).toBe(600 + 1125 + 1500 + 900);
  });

  it("misses break combo, record the word once, and drain Endless lives", () => {
    let s = initStats(3);
    s = applyHit(s).stats;
    s = applyMiss(s, "wb-0001");
    s = applyMiss(s, "wb-0001");
    expect(s.combo).toBe(0);
    expect(s.missedIds).toEqual(["wb-0001"]);
    expect(isOutOfLives(s)).toBe(false);
    s = applyMiss(s, "wb-0002");
    expect(isOutOfLives(s)).toBe(true);
    expect(accuracyPct(s.hits, s.misses)).toBe(25);
    expect(applyMiss(initStats(null), "x").lives).toBeNull();
  });
});

describe("run config", () => {
  it("parses presets, custom durations and Endless; rejects junk", () => {
    expect(parseRunMode("0")).toEqual({ kind: "endless", lives: 3 });
    expect(parseRunMode("120")).toEqual({ kind: "timed", durationSec: 120 });
    expect(parseRunMode("95")).toEqual({ kind: "timed", durationSec: 95 });
    expect(parseRunMode("5")).toEqual({ kind: "timed", durationSec: 60 });
    expect(parseRunMode("60.5")).toEqual({ kind: "timed", durationSec: 60 });
    expect(parseRunMode(null)).toEqual({ kind: "timed", durationSec: 60 });
    expect(runModeParam({ kind: "endless", lives: 3 })).toBe(0);
  });
});

describe("deck", () => {
  it("cycles every word per pass without back-to-back repeats", () => {
    const deck = createDeck(words.slice(0, 5), createRng(4));
    const seen: string[] = [];
    for (let i = 0; i < 50; i++) seen.push(deck.next().id);
    for (let p = 0; p < 10; p++)
      expect(new Set(seen.slice(p * 5, p * 5 + 5)).size).toBe(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });
});

describe("beat drop", () => {
  it("builds all three variants with 4 lanes and one answer", () => {
    const rng = createRng(9);
    for (const variant of ["meaning", "paraphrase", "reverse"] as const) {
      const q = buildDropQuestion(byWord("mitigate"), variant, words, rng);
      expect(q?.options).toHaveLength(4);
      expect(new Set(q?.options).size).toBe(4);
      const answer = q?.options[q.answer];
      if (variant === "meaning") expect(answer).toBe("軽減する");
      if (variant === "reverse")
        expect([answer, q?.prompt]).toEqual(["mitigate", "軽減する"]);
      if (variant === "paraphrase")
        expect(byWord("mitigate").paraphrases).toContain(answer);
    }
    expect(
      nextDropQuestion(() => byWord("analyse"), "reverse", words, rng),
    ).not.toBeNull();
  });

  it("falls faster with combo, never below the floor, and eases speed changes", () => {
    expect(fallSeconds(0, false)).toBeGreaterThan(fallSeconds(10, false));
    expect(fallSeconds(200, true)).toBe(MIN_FALL_SEC);
    const a = stepFall(0, 0.1, 0.5, 1 / 60);
    expect(a.speed).toBeGreaterThan(0.1);
    expect(a.speed).toBeLessThan(0.5);
    // dt-normalised: 120 half-steps ≈ 60 full steps
    let p60 = { progress: 0, speed: 0.2 };
    let p120 = { progress: 0, speed: 0.2 };
    for (let i = 0; i < 60; i++)
      p60 = stepFall(p60.progress, p60.speed, 0.2, 1 / 60);
    for (let i = 0; i < 120; i++)
      p120 = stepFall(p120.progress, p120.speed, 0.2, 1 / 120);
    expect(p60.progress).toBeCloseTo(p120.progress, 6);
  });

  it("awards FAST BONUS only high in the lane and maps home-row keys", () => {
    expect(fastBonus(0.1)).toBe(50);
    expect(fastBonus(0.6)).toBe(0);
    expect(["d", "F", "j", "K", "1", "4", "x"].map(laneForKey)).toEqual([
      0,
      1,
      2,
      3,
      0,
      3,
      null,
    ]);
  });
});

describe("type rush", () => {
  const analyse = byWord("analyse");

  it("accepts UK and US spellings with strict per-character evaluation", () => {
    const acc = candidates(analyse);
    expect(acc).toEqual(["analyse", "analyze"]);
    let typed = "";
    for (const ch of "analy") {
      const r = typeChar(typed, ch, acc);
      expect(r.kind).toBe("accept");
      if (r.kind === "accept") typed = r.typed;
    }
    expect(typeChar(typed, "x", acc).kind).toBe("reject");
    const z = typeChar(typed, "z", acc);
    expect(z.kind).toBe("accept");
    if (z.kind === "accept") {
      expect(displayTarget(z.typed, acc)).toBe("analyze");
      const done = typeChar(z.typed, "E", acc);
      expect(done).toEqual({
        kind: "accept",
        typed: "analyze",
        complete: true,
      });
    }
  });

  it("hints follow the current spelling", () => {
    expect(hintChar("", ["analyse", "analyze"])).toBe("a");
    expect(hintChar("analyz", ["analyse", "analyze"])).toBe("e");
    expect(hintChar("analyse", ["analyse"])).toBeNull();
  });

  it("builds tiles containing every target letter plus distractors", () => {
    const tiles = buildTiles("mitigate", createRng(1));
    expect(tiles).toHaveLength(11);
    const letters = tiles.map((t) => t.ch);
    for (const ch of "mitigate") {
      const need = [..."mitigate"].filter((c) => c === ch).length;
      expect(letters.filter((c) => c === ch).length).toBeGreaterThanOrEqual(
        need,
      );
    }
    expect(new Set(tiles.map((t) => t.id)).size).toBe(11);
  });

  it("computes WPM, accuracy and word value", () => {
    expect(wpm(250, 60_000)).toBe(50);
    expect(wpm(10, 500)).toBe(0);
    expect(keyAccuracy(9, 1)).toBe(90);
    expect(keyAccuracy(0, 0)).toBe(100);
    expect(wordBase(8, 0)).toBe(140);
    expect(wordBase(8, 2)).toBe(98);
    expect(wordBase(8, 20)).toBe(35);
  });

  it("blanks the word in a cloze hint", () => {
    expect(clozeHint(analyse)).toBe(
      "Researchers ＿＿＿ data from more than 2,000 households.",
    );
    expect(
      words.filter((w) => clozeHint(w) !== null).length,
    ).toBeGreaterThanOrEqual(95);
  });
});

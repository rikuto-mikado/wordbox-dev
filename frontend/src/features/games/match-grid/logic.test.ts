import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { isRelated } from "../../drill/engine";
import { words } from "../../study/testData";
import { createDeck } from "../engine/deck";
import {
  BOARD_PAIRS,
  BOARD_SLOTS,
  clearAndRefill,
  createBoard,
  isMatch,
  matchBonus,
  slotForKey,
  tileCount,
  type MatchBoard,
  type MatchPair,
  type MatchTile,
  type WordSupply,
} from "./logic";

const supplyOf = (list: readonly WordEntry[], rng: Rng): WordSupply => ({ next: createDeck(list, rng).next, fallback: words });

function assertConsistent(board: MatchBoard, pair: MatchPair) {
  const tiles = board.slots.filter((t): t is MatchTile => t !== null);
  expect(board.slots).toHaveLength(BOARD_SLOTS);
  // Every word appears exactly twice: once as a word tile, once as a definition tile.
  const byWord = new Map<string, MatchTile[]>();
  for (const t of tiles) byWord.set(t.word.id, [...(byWord.get(t.word.id) ?? []), t]);
  for (const [, ts] of byWord) {
    expect(ts.map((t) => t.side).sort()).toEqual(["def", "word"]);
    const def = ts.find((t) => t.side === "def");
    if (pair === "meaning") expect(def?.text).toBe(ts[0]?.word.coreJa);
    else expect(ts[0]?.word.paraphrases).toContain(def?.text);
  }
  // No ambiguity: unrelated words and unique definition texts.
  const ws = [...byWord.values()].map((ts) => ts[0]?.word as WordEntry);
  for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) expect(isRelated(ws[i] as WordEntry, ws[j] as WordEntry)).toBe(false);
  const defs = tiles.filter((t) => t.side === "def").map((t) => t.text.toLowerCase());
  expect(new Set(defs).size).toBe(defs.length);
  // Keys are unique so React replays the pop-in only for new tiles.
  expect(new Set(tiles.map((t) => t.key)).size).toBe(tiles.length);
}

describe("match grid", () => {
  for (const pair of ["meaning", "paraphrase"] as const) {
    it(`deals a full, unambiguous 12-tile board (${pair})`, () => {
      const rng = createRng(11);
      const board = createBoard(supplyOf(words, rng), pair, rng);
      expect(tileCount(board)).toBe(BOARD_PAIRS * 2);
      assertConsistent(board, pair);
    });

    it(`refills cleared slots instantly and stays consistent over a long run (${pair})`, () => {
      const rng = createRng(23);
      const supply = supplyOf(words, rng);
      let board = createBoard(supply, pair, rng);
      for (let step = 0; step < 200; step++) {
        const a = board.slots.findIndex((t) => t?.side === "word");
        const target = board.slots[a];
        const b = board.slots.findIndex((t) => t !== null && target !== null && t !== target && isMatch(target as MatchTile, t));
        expect(b).toBeGreaterThanOrEqual(0);
        const r = clearAndRefill(board, a, b, supply, pair, rng);
        board = r.board;
        expect(tileCount(board)).toBe(BOARD_SLOTS);
        expect(r.fresh.length).toBeGreaterThanOrEqual(2);
        for (const s of r.fresh) expect(board.slots[s]).not.toBeNull();
        assertConsistent(board, pair);
      }
    });
  }

  it("relocates a displaced definition into the freed slot", () => {
    const rng = createRng(5);
    const supply = supplyOf(words, rng);
    let board = createBoard(supply, "meaning", rng);
    let moved = 0;
    for (let step = 0; step < 50; step++) {
      const a = board.slots.findIndex((t) => t?.side === "word");
      const target = board.slots[a] as MatchTile;
      const b = board.slots.findIndex((t) => t !== null && t !== target && isMatch(target, t));
      const r = clearAndRefill(board, a, b, supply, "meaning", rng);
      if (r.fresh.length === 3) moved++;
      board = r.board;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("tops up from filler words when the practised set is tiny (e.g. a 2-word retry)", () => {
    const rng = createRng(3);
    const board = createBoard(supplyOf(words.slice(0, 2), rng), "meaning", rng);
    expect(tileCount(board)).toBe(BOARD_SLOTS);
    assertConsistent(board, "meaning");
  });

  it("matches only a word with its own definition", () => {
    const rng = createRng(8);
    const board = createBoard(supplyOf(words, rng), "meaning", rng);
    const tiles = board.slots.filter((t): t is MatchTile => t !== null);
    const w = tiles.find((t) => t.side === "word") as MatchTile;
    const own = tiles.find((t) => t.side === "def" && t.word.id === w.word.id) as MatchTile;
    const other = tiles.find((t) => t.side === "def" && t.word.id !== w.word.id) as MatchTile;
    expect(isMatch(w, own)).toBe(true);
    expect(isMatch(own, w)).toBe(true);
    expect(isMatch(w, other)).toBe(false);
    expect(isMatch(w, w)).toBe(false);
  });

  it("maps QWER/ASDF/ZXCV to slots and rewards quick consecutive clears", () => {
    expect(slotForKey("q")).toBe(0);
    expect(slotForKey("F")).toBe(7);
    expect(slotForKey("v")).toBe(11);
    expect(slotForKey("p")).toBeNull();
    expect(matchBonus(900)).toBeGreaterThan(0);
    expect(matchBonus(4000)).toBe(0);
  });
});

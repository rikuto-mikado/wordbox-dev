/**
 * Match Grid rules — pure: board building, matching, refills.
 *
 * The board is 12 slots holding up to 6 word/definition pairs. Clearing a pair
 * refills immediately (no board resets). So a refill can't be solved by just
 * tapping the two fresh tiles, the new definition may land on an existing
 * definition's slot, which then relocates into the freed slot.
 *
 * No two pairs on the board are ever ambiguous: words that are related
 * (shared gloss, mutual paraphrases) or share a definition text never coexist.
 */
import { pickOne, shuffle, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { isRelated } from "../../drill/engine";
import { hasParaphrases } from "../../study/enrichment";
import { FAST_BONUS_POINTS } from "../engine/scoring";

/** `pair` URL option: what the definition tiles show. */
export type MatchPair = "meaning" | "paraphrase";

export const BOARD_PAIRS = 6;
export const BOARD_SLOTS = BOARD_PAIRS * 2;

export interface MatchTile {
  /** Unique per placement — a new key replays the pop-in animation */
  key: number;
  word: WordEntry;
  side: "word" | "def";
  text: string;
}

export interface MatchBoard {
  slots: (MatchTile | null)[];
  nextKey: number;
}

export interface WordSupply {
  /** Next word from the run's deck (the words being practised) */
  next: () => WordEntry;
  /** Filler for tiny scopes (e.g. a 2-word retry): every loaded word */
  fallback: readonly WordEntry[];
}

export function matchEligible(pair: MatchPair): (w: WordEntry) => boolean {
  return pair === "paraphrase" ? hasParaphrases : () => true;
}

function definitionFor(word: WordEntry, pair: MatchPair, rng: Rng): string | null {
  return pair === "paraphrase" ? (pickOne(word.paraphrases, rng) ?? null) : word.coreJa;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Would this pair make the board ambiguous? */
function conflicts(slots: readonly (MatchTile | null)[], word: WordEntry, def: string): boolean {
  const d = norm(def);
  return slots.some(
    (t) => t !== null && (isRelated(t.word, word) || norm(t.text) === d || norm(t.text) === norm(word.word) || word.paraphrases.some((p) => norm(p) === norm(t.text))),
  );
}

/** Draw a pair that fits the board: deck first, then filler words. */
export function drawPair(
  slots: readonly (MatchTile | null)[],
  supply: WordSupply,
  pair: MatchPair,
  rng: Rng,
): { word: WordEntry; def: string } | null {
  const fits = (w: WordEntry) => {
    const def = definitionFor(w, pair, rng);
    return def !== null && !conflicts(slots, w, def) ? { word: w, def } : null;
  };
  for (let i = 0; i < 12; i++) {
    const hit = fits(supply.next());
    if (hit) return hit;
  }
  for (const w of shuffle(supply.fallback.filter(matchEligible(pair)), rng)) {
    const hit = fits(w);
    if (hit) return hit;
  }
  return null;
}

export function createBoard(supply: WordSupply, pair: MatchPair, rng: Rng): MatchBoard {
  const tiles: MatchTile[] = [];
  let key = 0;
  for (let i = 0; i < BOARD_PAIRS; i++) {
    const p = drawPair(tiles, supply, pair, rng);
    if (!p) break;
    tiles.push({ key: key++, word: p.word, side: "word", text: p.word.word }, { key: key++, word: p.word, side: "def", text: p.def });
  }
  const slots: (MatchTile | null)[] = shuffle(tiles, rng);
  while (slots.length < BOARD_SLOTS) slots.push(null);
  return { slots, nextKey: key };
}

export function isMatch(a: MatchTile, b: MatchTile): boolean {
  return a.word.id === b.word.id && a.side !== b.side;
}

export function tileCount(board: MatchBoard): number {
  return board.slots.reduce((n, t) => n + (t ? 1 : 0), 0);
}

/**
 * Clear two matched slots and refill them with a fresh pair. Returns the new
 * board and the slot indices whose tile is new or moved (for the pop-in).
 */
export function clearAndRefill(
  board: MatchBoard,
  a: number,
  b: number,
  supply: WordSupply,
  pair: MatchPair,
  rng: Rng,
): { board: MatchBoard; fresh: number[] } {
  const slots = [...board.slots];
  slots[a] = null;
  slots[b] = null;
  let key = board.nextKey;
  const p = drawPair(slots, supply, pair, rng);
  if (!p) return { board: { slots, nextKey: key }, fresh: [] };

  const [wordSlot, otherFree] = rng() < 0.5 ? [a, b] : [b, a];
  slots[wordSlot] = { key: key++, word: p.word, side: "word", text: p.word.word };
  // The definition goes to the other freed slot or displaces an existing definition.
  const defSlots = slots.flatMap((t, i) => (t?.side === "def" ? [i] : []));
  const defSlot = pickOne([otherFree, ...defSlots], rng) ?? otherFree;
  const fresh = [wordSlot, defSlot];
  if (defSlot !== otherFree) {
    const moved = slots[defSlot];
    if (moved) slots[otherFree] = { ...moved, key: key++ };
    fresh.push(otherFree);
  }
  slots[defSlot] = { key: key++, word: p.word, side: "def", text: p.def };
  return { board: { slots, nextKey: key }, fresh };
}

/** Back-to-back clears within this window earn FAST BONUS. */
export const QUICK_MATCH_MS = 1500;

export function matchBonus(msSinceLastClear: number): number {
  return msSinceLastClear <= QUICK_MATCH_MS ? FAST_BONUS_POINTS : 0;
}

/** Desktop keys for the 4×3 board, row-major (QWER / ASDF / ZXCV). */
export const TILE_KEYS = ["q", "w", "e", "r", "a", "s", "d", "f", "z", "x", "c", "v"] as const;

export function slotForKey(key: string): number | null {
  const i = TILE_KEYS.indexOf(key.toLowerCase() as (typeof TILE_KEYS)[number]);
  return i === -1 ? null : i;
}

/**
 * Flashcard session engine — pure reducer, no React.
 *
 * Strict binary decisions. Words marked Unknown queue into a Retry Round at
 * the end of each pass, repeating until every word has been marked Known
 * (or the learner exits early). No state survives the session: zero review debt.
 *
 * "Unknown" pressed before the card is flipped reveals the answer first (the
 * learner must see what they missed); the next answer/flip input advances.
 */
import { shuffle, type Rng } from "@/lib/random";

export type FlashDirection = "en-ja" | "ja-en" | "en-para";
export type FlashOrder = "sequential" | "shuffled";

export interface FlashState {
  deckSize: number;
  queue: readonly string[];
  index: number;
  /** 1 = first pass, 2+ = retry rounds */
  round: number;
  flipped: boolean;
  /** Unknown was chosen before flipping: card is showing its answer, awaiting advance. */
  revealedUnknown: boolean;
  /** Words marked Unknown during the current round (next round's queue). */
  retry: readonly string[];
  /** Known on the very first attempt */
  firstPassKnown: number;
  /** Words that are cleared (marked Known at some point) */
  cleared: number;
  /** Words marked Unknown at least once, in first-miss order */
  missed: readonly string[];
  streak: number;
  maxStreak: number;
  status: "active" | "done" | "exited";
  /** Direction of the most recent decision (drives the fly-out animation). */
  last: { id: string; result: "known" | "unknown"; seq: number } | null;
}

export type FlashAction = { type: "flip" } | { type: "known" } | { type: "unknown" } | { type: "exit" };

export function initFlashState(wordIds: readonly string[], order: FlashOrder, rng: Rng): FlashState {
  const queue = order === "shuffled" ? shuffle(wordIds, rng) : [...wordIds];
  return {
    deckSize: queue.length,
    queue,
    index: 0,
    round: 1,
    flipped: false,
    revealedUnknown: false,
    retry: [],
    firstPassKnown: 0,
    cleared: 0,
    missed: [],
    streak: 0,
    maxStreak: 0,
    status: queue.length ? "active" : "done",
    last: null,
  };
}

export function currentCardId(s: FlashState): string | null {
  return s.status === "active" ? (s.queue[s.index] ?? null) : null;
}

function advance(s: FlashState, order: FlashOrder, rng: Rng): FlashState {
  const next = { ...s, index: s.index + 1, flipped: false, revealedUnknown: false };
  if (next.index < next.queue.length) return next;
  if (next.retry.length === 0) return { ...next, status: "done" };
  return {
    ...next,
    queue: order === "shuffled" ? shuffle(next.retry, rng) : [...next.retry],
    retry: [],
    index: 0,
    round: next.round + 1,
  };
}

export function createFlashReducer(order: FlashOrder, rng: Rng) {
  return function reduce(s: FlashState, action: FlashAction): FlashState {
    if (s.status !== "active") return s;
    const id = s.queue[s.index];
    if (id === undefined) return s;
    const seq = (s.last?.seq ?? 0) + 1;

    if (action.type === "exit") return { ...s, status: "exited" };

    if (s.revealedUnknown) {
      // Any input after a reveal moves on; the Unknown was already recorded.
      return advance({ ...s, last: { id, result: "unknown", seq } }, order, rng);
    }

    switch (action.type) {
      case "flip":
        return { ...s, flipped: !s.flipped };
      case "known": {
        const streak = s.streak + 1;
        return advance(
          {
            ...s,
            cleared: s.cleared + 1,
            firstPassKnown: s.round === 1 ? s.firstPassKnown + 1 : s.firstPassKnown,
            streak,
            maxStreak: Math.max(s.maxStreak, streak),
            last: { id, result: "known", seq },
          },
          order,
          rng,
        );
      }
      case "unknown": {
        const recorded: FlashState = {
          ...s,
          retry: [...s.retry, id],
          missed: s.missed.includes(id) ? s.missed : [...s.missed, id],
          streak: 0,
        };
        if (!s.flipped) return { ...recorded, flipped: true, revealedUnknown: true };
        return advance({ ...recorded, last: { id, result: "unknown", seq } }, order, rng);
      }
    }
  };
}

/** First-attempt accuracy, 0..100. */
export function firstPassAccuracy(s: FlashState): number {
  return s.deckSize ? Math.round((s.firstPassKnown / s.deckSize) * 100) : 0;
}

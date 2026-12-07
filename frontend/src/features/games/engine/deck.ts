/** Endless word supply: shuffled passes, never the same word twice in a row across reshuffles. */
import { shuffle, type Rng } from "@/lib/random";

export interface Deck<T extends { id: string }> {
  next(): T;
  readonly size: number;
}

export function createDeck<T extends { id: string }>(
  items: readonly T[],
  rng: Rng,
): Deck<T> {
  if (items.length === 0) throw new Error("Deck needs at least one item");
  let queue: T[] = [];
  let last: T | null = null;
  return {
    size: items.length,
    next() {
      if (queue.length === 0) {
        queue = shuffle(items, rng);
        if (queue.length > 1 && last && queue[0]?.id === last.id)
          queue.push(queue.shift() as T);
      }
      last = queue.shift() as T;
      return last;
    },
  };
}

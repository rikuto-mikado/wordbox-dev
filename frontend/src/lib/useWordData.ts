/**
 * React bindings for `wordLoader`. Already-cached data is returned
 * synchronously on first render, so revisiting a section never flashes a
 * loading state.
 */
import { useCallback, useEffect, useState } from "react";
import { wordLoader, WordDataError } from "@/services/wordLoader";
import type { Manifest } from "@/types";

export type AsyncState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: WordDataError | Error; retry: () => void };

function toError(e: unknown): WordDataError | Error {
  return e instanceof Error ? e : new Error(String(e));
}

function useAsyncResource<T>(key: string | null, peek: () => T | null, load: () => Promise<T>): AsyncState<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; state: AsyncState<T> } | null>(null);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  useEffect(() => {
    if (key === null) return;
    // Always settle through the loader's promise (it resolves instantly when cached). Bailing out
    // on `peek()` here would miss data that arrived between render and effect, leaving no re-render.
    let cancelled = false;
    load().then(
      (data) => !cancelled && setResult({ key, attempt, state: { status: "ready", data } }),
      (err: unknown) => !cancelled && setResult({ key, attempt, state: { status: "error", error: toError(err), retry } }),
    );
    return () => {
      cancelled = true;
    };
    // peek/load are derived from `key`
  }, [key, attempt, retry]);

  if (key === null) return { status: "loading" };
  const cached = peek();
  if (cached !== null) return { status: "ready", data: cached };
  if (result && result.key === key && result.attempt === attempt) return result.state;
  return { status: "loading" };
}

export function useManifest(): AsyncState<Manifest> {
  return useAsyncResource("manifest", wordLoader.peekManifest, wordLoader.getManifest);
}

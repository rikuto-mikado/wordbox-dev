/**
 * Resolve a scope to concrete words. Only the section chunks the scope can
 * touch are fetched; already-cached data resolves synchronously so sessions
 * open with zero loading flash.
 */
import { useEffect, useState } from "react";
import { wordLoader } from "@/services/wordLoader";
import type { Manifest, WordEntry } from "@/types";
import { scopeKey, sectionsForScope, wordsInScope, type StudyScope } from "./scope";

export interface StudyWords {
  manifest: Manifest;
  /** Words the session covers */
  targets: WordEntry[];
  /** Every loaded word — the distractor pool */
  pool: WordEntry[];
}

export type StudyWordsState =
  | { status: "loading" }
  | { status: "ready"; data: StudyWords }
  | { status: "error"; error: Error; retry: () => void };

function compose(manifest: Manifest, scope: StudyScope, sections: WordEntry[][]): StudyWords {
  const pool = sections.flat();
  return { manifest, pool, targets: wordsInScope(pool, scope) };
}

function peek(scope: StudyScope): StudyWords | null {
  const manifest = wordLoader.peekManifest();
  if (!manifest) return null;
  const lists: WordEntry[][] = [];
  for (const id of sectionsForScope(manifest, scope)) {
    const words = wordLoader.peekSection(id);
    if (!words) return null;
    lists.push(words);
  }
  return compose(manifest, scope, lists);
}

export function useStudyWords(scope: StudyScope): StudyWordsState {
  const key = scopeKey(scope);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; attempt: number; value: StudyWordsState } | null>(() => {
    const data = peek(scope);
    return data ? { key, attempt: 0, value: { status: "ready", data } } : null;
  });

  useEffect(() => {
    if (state && state.key === key && state.attempt === attempt && state.value.status === "ready") return;
    let cancelled = false;
    (async () => {
      const manifest = await wordLoader.getManifest();
      const lists = await Promise.all(sectionsForScope(manifest, scope).map((id) => wordLoader.getSection(id)));
      return compose(manifest, scope, lists);
    })().then(
      (data) => !cancelled && setState({ key, attempt, value: { status: "ready", data } }),
      (err: unknown) =>
        !cancelled &&
        setState({
          key,
          attempt,
          value: { status: "error", error: err instanceof Error ? err : new Error(String(err)), retry: () => setAttempt((a) => a + 1) },
        }),
    );
    return () => {
      cancelled = true;
    };
    // `scope` is fully described by `key`.
  }, [key, attempt]);

  if (state && state.key === key && state.attempt === attempt) return state.value;
  return { status: "loading" };
}

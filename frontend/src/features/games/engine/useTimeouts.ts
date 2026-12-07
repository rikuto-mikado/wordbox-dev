import { useCallback, useEffect, useRef } from "react";

/** setTimeout that is automatically cleared on unmount (no orphaned callbacks after leaving a game). */
export function useTimeouts() {
  const ids = useRef(new Set<number>());
  useEffect(() => {
    const set = ids.current;
    return () => {
      set.forEach((id) => window.clearTimeout(id));
      set.clear();
    };
  }, []);
  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      ids.current.delete(id);
      fn();
    }, ms);
    ids.current.add(id);
    return id;
  }, []);
  const clearAll = useCallback(() => {
    ids.current.forEach((id) => window.clearTimeout(id));
    ids.current.clear();
  }, []);
  return { schedule, clearAll };
}

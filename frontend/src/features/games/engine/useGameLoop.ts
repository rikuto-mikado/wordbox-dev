import { useEffect, useRef } from "react";

/** Longest frame we simulate: a tab hiccup never teleports a falling block. */
export const MAX_FRAME_MS = 50;

/**
 * requestAnimationFrame loop with delta-time normalisation, so motion is
 * identical at 60/120/144Hz. The callback is read from a ref, so it can
 * change every render without restarting the loop. The loop is cancelled on
 * unmount or when `active` turns false.
 */
export function useGameLoop(
  active: boolean,
  onFrame: (dtMs: number) => void,
): void {
  const cb = useRef(onFrame);
  useEffect(() => {
    cb.current = onFrame;
  });
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(MAX_FRAME_MS, Math.max(0, now - last));
      last = now;
      cb.current(dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

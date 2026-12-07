/**
 * Shared run lifecycle for every arcade game:
 * countdown → playing ⇄ paused → ended.
 *
 * - The clock and timer bar are written straight to the DOM from the frame
 *   loop (no React renders per frame).
 * - Score/combo state changes only on hits and misses.
 * - Fully stateless: nothing about a run outlives the page (no saved scores).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { synthSe } from "@/services/synthSe";
import type { RunMode } from "./runConfig";
import {
  applyHit,
  applyMiss,
  breakCombo as breakComboStats,
  initStats,
  isOutOfLives,
  noteMissedWord,
  type HitResult,
  type RunStats,
} from "./runStats";
import { isFever } from "./scoring";
import { useGameLoop } from "./useGameLoop";
import { useTimeouts } from "./useTimeouts";

export type RunPhase = "countdown" | "playing" | "paused" | "ended";
export type EndReason = "time" | "lives" | "quit";

export interface HudRefs {
  clock: React.RefObject<HTMLSpanElement | null>;
  timeBar: React.RefObject<HTMLDivElement | null>;
}

export interface ArcadeRun {
  phase: RunPhase;
  countdown: number;
  stats: RunStats;
  fever: boolean;
  missFlash: number;
  mode: RunMode;
  endReason: EndReason | null;
  hud: HudRefs;
  /** Read the live combo etc. from inside frame callbacks without re-rendering. */
  statsRef: React.RefObject<RunStats>;
  elapsedMs: () => number;
  hit: (opts?: Parameters<typeof applyHit>[1]) => HitResult;
  /** `sound: "typo"` gives a softer tick for in-flow mistakes (e.g. a Match Grid mismatch). */
  miss: (wordId: string | null, opts?: { costsLife?: boolean; sound?: "miss" | "typo" }) => void;
  breakCombo: () => void;
  noteMissed: (wordId: string) => void;
  pause: () => void;
  resume: () => void;
  end: (reason: EndReason) => void;
}

const COUNTDOWN_STEP_MS = 620;

export function formatClockMs(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function useArcadeRun({
  mode,
  onFrame,
}: {
  mode: RunMode;
  onFrame?: (dtMs: number, elapsedMs: number) => void;
}): ArcadeRun {
  const [phase, setPhase] = useState<RunPhase>("countdown");
  const [countdown, setCountdown] = useState(3);
  const [stats, setStatsState] = useState<RunStats>(() =>
    initStats(mode.kind === "endless" ? mode.lives : null),
  );
  const [missFlash, setMissFlash] = useState(0);
  const [endReason, setEndReason] = useState<EndReason | null>(null);

  const statsRef = useRef(stats);
  const phaseRef = useRef(phase);
  const elapsed = useRef(0);
  const lastClockText = useRef("");
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  });
  const { schedule } = useTimeouts();
  const hud: HudRefs = {
    clock: useRef<HTMLSpanElement>(null),
    timeBar: useRef<HTMLDivElement>(null),
  };
  const hudRef = useRef(hud);
  hudRef.current = hud;

  const setStats = (next: RunStats) => {
    statsRef.current = next;
    setStatsState(next);
  };
  const setPhaseBoth = (p: RunPhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  // --- Countdown 3·2·1·GO -------------------------------------------------
  useEffect(() => {
    synthSe.play("countdown");
    schedule(() => {
      setCountdown(2);
      synthSe.play("countdown");
    }, COUNTDOWN_STEP_MS);
    schedule(() => {
      setCountdown(1);
      synthSe.play("countdown");
    }, COUNTDOWN_STEP_MS * 2);
    schedule(() => {
      setCountdown(0);
      synthSe.play("go");
      setPhaseBoth("playing");
    }, COUNTDOWN_STEP_MS * 3);
  }, [schedule]);

  const end = useCallback((reason: EndReason) => {
    if (phaseRef.current === "ended") return;
    setPhaseBoth("ended");
    setEndReason(reason);
  }, []);

  // --- Frame loop ----------------------------------------------------------
  const paintHud = useCallback(() => {
    const h = hudRef.current;
    const ms = elapsed.current;
    if (mode.kind === "timed") {
      const remaining = mode.durationSec * 1000 - ms;
      const text = formatClockMs(remaining);
      if (h.clock.current && text !== lastClockText.current) {
        h.clock.current.textContent = text;
        lastClockText.current = text;
        h.clock.current.dataset["urgent"] =
          remaining <= 10_000 ? "true" : "false";
      }
      if (h.timeBar.current)
        h.timeBar.current.style.transform = `scaleX(${Math.max(0, remaining / (mode.durationSec * 1000))})`;
    }
  }, [mode]);

  useGameLoop(phase === "playing", (dt) => {
    elapsed.current += dt;
    if (mode.kind === "timed" && elapsed.current >= mode.durationSec * 1000) {
      elapsed.current = mode.durationSec * 1000;
      paintHud();
      end("time");
      return;
    }
    onFrameRef.current?.(dt, elapsed.current);
    paintHud();
  });

  // Paint once up-front so the HUD never shows empty values during the countdown.
  useEffect(() => {
    paintHud();
  }, [paintHud]);

  // --- Auto-pause when the tab/window loses focus ---------------------------
  const pause = useCallback(() => {
    if (phaseRef.current === "playing") setPhaseBoth("paused");
  }, []);
  const resume = useCallback(() => {
    if (phaseRef.current === "paused") setPhaseBoth("playing");
  }, []);
  useEffect(() => {
    const onVis = () => document.hidden && pause();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", pause);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", pause);
    };
  }, [pause]);

  // --- Scoring -------------------------------------------------------------
  const hit = useCallback((opts?: Parameters<typeof applyHit>[1]) => {
    const r = applyHit(statsRef.current, opts);
    setStats(r.stats);
    synthSe.play("correct", { combo: r.stats.combo - 1 });
    if (r.enteredFever) synthSe.play("fever");
    return r;
  }, []);

  const miss = useCallback(
    (wordId: string | null, opts?: { costsLife?: boolean; sound?: "miss" | "typo" }) => {
      const next = applyMiss(statsRef.current, wordId, opts);
      setStats(next);
      setMissFlash((n) => n + 1);
      synthSe.play(opts?.sound ?? "miss");
      if (isOutOfLives(next)) end("lives");
    },
    [end],
  );

  const breakCombo = useCallback(
    () => setStats(breakComboStats(statsRef.current)),
    [],
  );
  const noteMissed = useCallback(
    (id: string) => setStats(noteMissedWord(statsRef.current, id)),
    [],
  );

  // --- End-of-run cue -------------------------------------------------------
  useEffect(() => {
    if (phase === "ended") synthSe.play("go");
  }, [phase]);

  return {
    phase,
    countdown,
    stats,
    fever: isFever(stats.combo),
    missFlash,
    mode,
    endReason,
    hud,
    statsRef,
    elapsedMs: () => elapsed.current,
    hit,
    miss,
    breakCombo,
    noteMissed,
    pause,
    resume,
    end,
  };
}

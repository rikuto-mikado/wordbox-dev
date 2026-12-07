import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { PosBadge } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { hasParaphrases } from "../../study/enrichment";
import { beatDropOptions, launcherHref } from "../../study/launch";
import { describeScope, scopeFromParams } from "../../study/scope";
import { WordDetailDrawer } from "../../study/WordDetail";
import { ArcadeHud } from "../engine/ArcadeHud";
import {
  ArcadeAtmosphere,
  CountdownOverlay,
  HitBurst,
  PauseOverlay,
} from "../engine/ArcadeOverlays";
import { ArcadeResults } from "../engine/ArcadeResults";
import { createDeck } from "../engine/deck";
import {
  GameLoader,
  type Eligibility,
  type GameRunProps,
} from "../engine/GameShell";
import { describeRunMode, type RunMode } from "../engine/runConfig";
import { accuracyPct } from "../engine/runStats";
import { useArcadeRun } from "../engine/useArcadeRun";
import { useTimeouts } from "../engine/useTimeouts";
import {
  fallSeconds,
  fastBonus,
  FAST_ZONE,
  LANE_HOTKEYS,
  LANE_KEY_LABELS,
  LANES,
  laneForKey,
  nextDropQuestion,
  stepFall,
  type DropQuestion,
  type DropVariant,
} from "./logic";

export const DROP_VARIANT_LABEL: Record<DropVariant, string> = {
  meaning: "Meaning Drop",
  paraphrase: "Paraphrase Rush",
  reverse: "Reverse Drop",
};

/** Paraphrase Rush draws only from enriched words; base entries stay in Meaning / Reverse Drop. */
const PARAPHRASE_ELIGIBLE: Eligibility = {
  test: hasParaphrases,
  title: "No paraphrases here yet",
  describe: (n) =>
    `Paraphrase Rush needs enriched words. None of the ${n} words in this scope is enriched yet — try Meaning Drop or Reverse Drop.`,
};

export function BeatDropRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const { v: variant, run: mode } = beatDropOptions(params);
  const backHref = launcherHref("beat-drop", params);
  return (
    <GameLoader
      scope={scope}
      backHref={backHref}
      eligible={variant === "paraphrase" ? PARAPHRASE_ELIGIBLE : undefined}
    >
      {(p) =>
        scope && (
          <BeatDropGame
            key={p.run.id}
            {...p}
            variant={variant}
            mode={mode}
            title={`${DROP_VARIANT_LABEL[variant]} · ${describeScope(scope, p.manifest)}`}
            backHref={backHref}
          />
        )
      }
    </GameLoader>
  );
}

interface Round {
  id: number;
  q: DropQuestion;
}
interface Feedback {
  roundId: number;
  lane: number | null;
  correct: boolean;
  gained: number;
  fast: boolean;
  y: number;
}

function BeatDropGame({
  run: gameRun,
  pool,
  playAgain,
  retryMissed,
  variant,
  mode,
  title,
  backHref,
}: GameRunProps & {
  variant: DropVariant;
  mode: RunMode;
  title: string;
  backHref: string;
}) {
  const [rng] = useState(() => createRng());
  const [deck] = useState(() => createDeck(gameRun.words, rng));
  const byId = useMemo(() => new Map(pool.map((w) => [w.id, w])), [pool]);
  const [round, setRound] = useState<Round | null>(() => {
    const q = nextDropQuestion(deck.next, variant, pool, rng);
    return q ? { id: 0, q } : null;
  });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const { schedule } = useTimeouts();

  const progress = useRef(0);
  const speed = useRef(1 / fallSeconds(0, false));
  const resolved = useRef(false);
  const travel = useRef(0);
  const fieldRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const padRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const arcade = useArcadeRun({
    mode,
    onFrame: (dtMs) => {
      if (resolved.current || !rowRef.current) return;
      const s = arcade.statsRef.current;
      const step = stepFall(
        progress.current,
        speed.current,
        1 / fallSeconds(s.combo, s.combo >= 15),
        dtMs / 1000,
      );
      progress.current = step.progress;
      speed.current = step.speed;
      rowRef.current.style.transform = `translate3d(0, ${Math.min(1, step.progress) * travel.current}px, 0)`;
      if (step.progress >= 1) resolve(null);
    },
  });
  const playing = arcade.phase === "playing";
  const phaseRef = useRef(arcade.phase);
  phaseRef.current = arcade.phase;

  // Measure travel distance (playfield height minus the row), kept fresh on resize.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const measure = () => {
      travel.current = Math.max(
        0,
        field.clientHeight - (rowRef.current?.offsetHeight ?? 72) - 12,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(field);
    return () => ro.disconnect();
  }, []);

  const nextRound = () => {
    if (phaseRef.current === "ended") return;
    const q = nextDropQuestion(deck.next, variant, pool, rng);
    if (!q) return arcade.end("quit");
    progress.current = 0;
    resolved.current = false;
    setFeedback(null);
    setRound((r) => ({ id: (r?.id ?? 0) + 1, q }));
  };

  function resolve(lane: number | null) {
    if (!round || resolved.current) return;
    resolved.current = true;
    const correct = lane === round.q.answer;
    const y = Math.min(1, progress.current) * travel.current;
    if (correct) {
      const bonus = fastBonus(progress.current);
      const r = arcade.hit({ bonus });
      setFeedback({
        roundId: round.id,
        lane,
        correct,
        gained: r.gained,
        fast: bonus > 0,
        y,
      });
      schedule(nextRound, 260);
    } else {
      arcade.miss(round.q.word.id);
      setFeedback({
        roundId: round.id,
        lane,
        correct,
        gained: 0,
        fast: false,
        y,
      });
      schedule(nextRound, 760);
    }
  }

  const strike = (lane: number | null) => {
    if (lane === null || phaseRef.current !== "playing") return;
    const pad = padRefs.current[lane];
    if (pad) {
      pad.dataset["hit"] = "true";
      schedule(() => delete pad.dataset["hit"], 110);
    }
    resolve(lane);
  };

  useHotkeys(LANE_HOTKEYS, (e) => strike(laneForKey(e.key)), {
    enabled: playing,
  });
  useHotkeys("Escape", arcade.pause, { enabled: playing });

  // If the run ends mid-round (time/lives), freeze input immediately.
  useEffect(() => {
    if (arcade.phase === "ended") resolved.current = true;
  }, [arcade.phase]);

  if (arcade.phase === "ended") {
    const s = arcade.stats;
    const missedWords = s.missedIds
      .map((id) => byId.get(id))
      .filter((w): w is WordEntry => !!w);
    return (
      <>
        <ArcadeResults
          run={arcade}
          title={DROP_VARIANT_LABEL[variant]}
          subtitle={
            gameRun.isRetry
              ? `Retry of missed words · ${describeRunMode(mode)}`
              : describeRunMode(mode)
          }
          stats={[
            {
              label: "Accuracy",
              value: `${accuracyPct(s.hits, s.misses)}%`,
              accent: true,
            },
            { label: "Hits", value: s.hits },
            { label: "Max combo", value: s.maxCombo },
            { label: "Fast", value: s.fastBonuses },
          ]}
          missedWords={missedWords}
          onPlayAgain={playAgain}
          onRetryMissed={() => retryMissed(missedWords)}
          backHref={backHref}
          onOpen={setDetail}
        />
        <WordDetailDrawer word={detail} onClose={() => setDetail(null)} />
      </>
    );
  }

  const q = round?.q;
  const fb =
    feedback && round && feedback.roundId === round.id ? feedback : null;
  const onLanePointer = (lane: number) => (e: PointerEvent) => {
    e.preventDefault();
    strike(lane);
  };

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden select-none"
      data-fever={arcade.fever || undefined}
    >
      <ArcadeAtmosphere run={arcade} />
      <ArcadeHud run={arcade} title={title} onExit={() => arcade.end("quit")} />

      {/* Prompt */}
      <section
        className={cn(
          "flex min-h-28 flex-col items-center justify-center px-4 py-3 text-center transition-opacity duration-200 sm:min-h-32",
          arcade.phase === "countdown" && "opacity-0",
        )}
        aria-live="polite"
      >
        {q && (
          <div
            key={round?.id}
            className="flex animate-card-in flex-col items-center"
          >
            <p
              lang={q.promptJa ? "ja" : undefined}
              className={cn(
                "ja-label leading-tight font-semibold text-fg",
                q.promptJa
                  ? "text-[clamp(1.75rem,7vw,2.5rem)]"
                  : "font-headword text-[clamp(2rem,8vw,3rem)]",
              )}
            >
              {q.prompt}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <PosBadge pos={q.word.primaryPos} />
              <span className="text-2xs text-fg-subtle">
                {variant === "meaning"
                  ? "Strike the meaning"
                  : variant === "paraphrase"
                    ? "Strike the paraphrase"
                    : "Strike the English word"}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Playfield */}
      <div
        ref={fieldRef}
        className="relative mx-auto w-full max-w-3xl flex-1 px-2 sm:px-4"
      >
        <div className="absolute inset-x-2 inset-y-0 grid grid-cols-4 gap-2 sm:inset-x-4">
          {Array.from({ length: LANES }, (_, lane) => (
            <div
              key={lane}
              onPointerDown={onLanePointer(lane)}
              className={cn(
                "relative rounded-xl border border-line bg-gradient-to-b from-surface/30 to-surface/70 transition-colors duration-500",
                arcade.fever && "border-accent/25 from-accent-soft/40",
              )}
            />
          ))}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 rounded-t-xl bg-gradient-to-b from-highlight-2-soft to-transparent"
            style={{ height: `${FAST_ZONE * 100}%` }}
          >
            <span className="absolute right-1 bottom-1 text-[9px] font-bold tracking-[0.15em] text-highlight-2/70">
              FAST
            </span>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 rounded-b-xl bg-gradient-to-t from-danger-soft to-transparent"
          />
        </div>

        {q && (
          <div
            key={round?.id}
            ref={rowRef}
            className={cn(
              "pointer-events-none absolute inset-x-2 top-1.5 grid grid-cols-4 gap-2 will-change-transform sm:inset-x-4",
              arcade.phase === "countdown" && "opacity-0",
            )}
          >
            {q.options.map((opt, lane) => {
              const isAnswer = lane === q.answer;
              const state = !fb
                ? "idle"
                : isAnswer
                  ? fb.correct
                    ? "hit"
                    : "reveal"
                  : lane === fb.lane
                    ? "wrong"
                    : "dim";
              return (
                <div
                  key={lane}
                  className={cn(
                    "flex h-16 items-center justify-center rounded-xl border px-1.5 text-center shadow-md sm:h-20 sm:px-3",
                    "transition-[background-color,border-color,opacity] duration-150",
                    state === "idle" && "border-line-strong bg-surface",
                    state === "hit" &&
                      "border-success bg-success-soft motion-safe:animate-block-hit",
                    state === "reveal" && "border-success bg-success-soft",
                    state === "wrong" &&
                      "border-danger bg-danger-soft motion-safe:animate-shake",
                    state === "dim" && "border-line bg-surface opacity-40",
                    arcade.fever &&
                      state === "idle" &&
                      "border-accent/50 shadow-[0_6px_24px_-10px_var(--wb-accent-glow)]",
                  )}
                >
                  <span
                    lang={q.optionsJa ? "ja" : "en"}
                    className={cn(
                      "ja-label leading-tight font-semibold text-fg",
                      q.optionsJa
                        ? "text-[13px] sm:text-base"
                        : "font-headword text-[13px] sm:text-[15px]",
                    )}
                  >
                    {opt}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {fb?.correct && fb.lane !== null && (
          <HitBurst
            key={`b-${fb.roundId}`}
            x={`${((fb.lane + 0.5) / LANES) * 100}%`}
            y={`${fb.y + 36}px`}
            label={`+${fb.gained}`}
            fast={fb.fast}
          />
        )}
        <CountdownOverlay run={arcade} />
        <PauseOverlay run={arcade} onQuit={() => arcade.end("quit")} />
      </div>

      {/* Lane pads — thumb zone */}
      <div className="mx-auto grid w-full max-w-3xl grid-cols-4 gap-2 px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-5">
        {LANE_KEY_LABELS.map((label, lane) => (
          <button
            key={label}
            ref={(el) => {
              padRefs.current[lane] = el;
            }}
            type="button"
            tabIndex={-1}
            aria-label={`Lane ${lane + 1} (${label})`}
            onPointerDown={onLanePointer(lane)}
            className={cn(
              "flex h-16 flex-col items-center justify-center rounded-xl border border-line-strong bg-surface-2 shadow-highlight sm:h-14",
              "transition-[background-color,transform,border-color] duration-75 active:scale-[0.96] active:bg-accent-soft",
              "data-[hit=true]:scale-[0.96] data-[hit=true]:border-accent data-[hit=true]:bg-accent-soft",
            )}
          >
            <span className="font-num text-lg font-semibold text-fg">
              {label}
            </span>
            <span className="pointer-coarse:hidden font-num text-2xs text-fg-subtle">
              {lane + 1}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

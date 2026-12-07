/**
 * True / False Blitz: one pairing at a time, judged before a shrinking fuse
 * runs out. The fuse is painted from the arcade frame loop straight to the
 * DOM (no React render per frame); swipes write transforms directly too.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type PointerEvent, type Ref } from "react";
import { PosBadge } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { hasParaphrases } from "../../study/enrichment";
import { blitzOptions, launcherHref } from "../../study/launch";
import { describeScope, scopeFromParams } from "../../study/scope";
import { WordDetailDrawer } from "../../study/WordDetail";
import { ArcadeHud } from "../engine/ArcadeHud";
import { ArcadeAtmosphere, CountdownOverlay, HitBurst, PauseOverlay } from "../engine/ArcadeOverlays";
import { ArcadeResults } from "../engine/ArcadeResults";
import { createDeck } from "../engine/deck";
import { GameLoader, type Eligibility, type GameRunProps } from "../engine/GameShell";
import { describeRunMode, type RunMode } from "../engine/runConfig";
import { accuracyPct } from "../engine/runStats";
import { useArcadeRun } from "../engine/useArcadeRun";
import { useTimeouts } from "../engine/useTimeouts";
import { blitzBonus, fuseMs, judge, nextBlitzCard, type BlitzCard, type BlitzPair } from "./logic";

const PAIR_LABEL: Record<BlitzPair, string> = { meaning: "Meaning", paraphrase: "Paraphrase", mixed: "Mixed" };
const SWIPE_COMMIT_PX = 80;
const SWIPE_FLICK_SPEED = 0.5; // px per ms
const NEXT_AFTER_MISS_MS = 700;

const PARAPHRASE_ELIGIBLE: Eligibility = {
  test: hasParaphrases,
  title: "No paraphrases here yet",
  describe: (n) => `Paraphrase Blitz needs enriched words. None of the ${n} words in this scope is enriched yet — try Meaning or Mixed.`,
};

export function BlitzRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const { pair, run: mode } = blitzOptions(params);
  const backHref = launcherHref("blitz", params);
  return (
    <GameLoader scope={scope} backHref={backHref} eligible={pair === "paraphrase" ? PARAPHRASE_ELIGIBLE : undefined}>
      {(p) =>
        scope && (
          <BlitzGame key={p.run.id} {...p} pair={pair} mode={mode} title={`Blitz · ${describeScope(scope, p.manifest)}`} backHref={backHref} />
        )
      }
    </GameLoader>
  );
}

interface Round {
  id: number;
  card: BlitzCard;
}
interface Verdict {
  roundId: number;
  /** null = the fuse ran out */
  saidTrue: boolean | null;
  correct: boolean;
  gained: number;
  fast: boolean;
}
interface Fling {
  key: number;
  card: BlitzCard;
  dir: "left" | "right";
  correct: boolean;
  fromX: number;
}

function BlitzGame({
  run: gameRun,
  pool,
  playAgain,
  retryMissed,
  pair,
  mode,
  title,
  backHref,
}: GameRunProps & { pair: BlitzPair; mode: RunMode; title: string; backHref: string }) {
  const [rng] = useState(() => createRng());
  const [deck] = useState(() => createDeck(gameRun.words, rng));
  const byId = useMemo(() => new Map(pool.map((w) => [w.id, w])), [pool]);
  const [round, setRound] = useState<Round | null>(() => {
    const card = nextBlitzCard(deck.next, pair, pool, rng);
    return card ? { id: 0, card } : null;
  });
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [fling, setFling] = useState<Fling | null>(null);
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const { schedule } = useTimeouts();

  const fuseElapsed = useRef(0);
  const fuseTotal = useRef(fuseMs(0));
  const resolved = useRef(false);
  const fuseRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const roundRef = useRef(round);
  roundRef.current = round;
  const btnRefs = useRef<{ yes: HTMLButtonElement | null; no: HTMLButtonElement | null }>({ yes: null, no: null });
  const drag = useRef<{ x0: number; y0: number; t0: number; dx: number; moved: boolean } | null>(null);

  const arcade = useArcadeRun({
    mode,
    onFrame: (dtMs) => {
      if (resolved.current || !roundRef.current) return;
      fuseElapsed.current += dtMs;
      const left = Math.max(0, 1 - fuseElapsed.current / fuseTotal.current);
      const bar = fuseRef.current;
      if (bar) {
        bar.style.transform = `scaleX(${left})`;
        bar.dataset["urgent"] = left < 0.3 ? "true" : "false";
      }
      if (left <= 0) resolve(null);
    },
  });
  const playing = arcade.phase === "playing";
  const phaseRef = useRef(arcade.phase);
  phaseRef.current = arcade.phase;

  const nextRound = () => {
    if (phaseRef.current === "ended") return;
    const card = nextBlitzCard(deck.next, pair, pool, rng);
    if (!card) return arcade.end("quit");
    fuseElapsed.current = 0;
    fuseTotal.current = fuseMs(arcade.statsRef.current.combo);
    if (fuseRef.current) {
      fuseRef.current.style.transform = "scaleX(1)";
      fuseRef.current.dataset["urgent"] = "false";
    }
    resolved.current = false;
    setVerdict(null);
    setRound((r) => ({ id: (r?.id ?? 0) + 1, card }));
  };

  const flingOut = (r: Round, dir: "left" | "right", correct: boolean, fromX = 0) =>
    setFling({ key: r.id, card: r.card, dir, correct, fromX });

  function resolve(saidTrue: boolean | null, fromX = 0) {
    const r = roundRef.current;
    if (!r || resolved.current) return;
    resolved.current = true;
    const correct = saidTrue !== null && judge(r.card, saidTrue);
    const dir = saidTrue === false ? "left" : "right";
    if (correct) {
      const bonus = blitzBonus(fuseElapsed.current, fuseTotal.current);
      const hit = arcade.hit({ bonus });
      setVerdict({ roundId: r.id, saidTrue, correct, gained: hit.gained, fast: bonus > 0 });
      flingOut(r, dir, true, fromX);
      nextRound();
    } else {
      arcade.miss(r.card.word.id);
      setVerdict({ roundId: r.id, saidTrue, correct, gained: 0, fast: false });
      resetCard(cardRef.current, true);
      // Hold the card long enough to read the truth, then move on.
      schedule(() => {
        if (phaseRef.current === "ended") return;
        flingOut(r, dir, false);
        nextRound();
      }, NEXT_AFTER_MISS_MS);
    }
  }

  const answer = (saidTrue: boolean) => {
    if (phaseRef.current !== "playing" || resolved.current) return;
    const btn = saidTrue ? btnRefs.current.yes : btnRefs.current.no;
    if (btn) {
      btn.dataset["hit"] = "true";
      schedule(() => delete btn.dataset["hit"], 110);
    }
    resolve(saidTrue);
  };

  useHotkeys(["ArrowRight", "l"], () => answer(true), { enabled: playing });
  useHotkeys(["ArrowLeft", "h"], () => answer(false), { enabled: playing });
  useHotkeys("Escape", arcade.pause, { enabled: playing });

  // If the run ends mid-card (time/lives), freeze input immediately.
  useEffect(() => {
    if (arcade.phase === "ended") resolved.current = true;
  }, [arcade.phase]);

  // --- Swipe: transforms go straight to the DOM; no renders while dragging.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || phaseRef.current !== "playing" || resolved.current) return;
    drag.current = { x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.style.transition = "none";
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - d.y0)) d.moved = true;
    if (!d.moved) return;
    d.dx = dx;
    const el = e.currentTarget;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
    el.style.setProperty("--swipe", String(Math.max(-1, Math.min(1, dx / SWIPE_COMMIT_PX))));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t0);
    if (d.moved && (Math.abs(d.dx) >= SWIPE_COMMIT_PX || (Math.abs(d.dx) > 32 && speed > SWIPE_FLICK_SPEED))) {
      if (phaseRef.current === "playing") resolve(d.dx > 0, d.dx);
      else resetCard(e.currentTarget, true);
    } else {
      resetCard(e.currentTarget, true);
    }
  };
  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    resetCard(e.currentTarget, true);
  };

  if (arcade.phase === "ended") {
    const s = arcade.stats;
    const missedWords = s.missedIds.map((id) => byId.get(id)).filter((w): w is WordEntry => !!w);
    return (
      <>
        <ArcadeResults
          run={arcade}
          title="True / False Blitz"
          subtitle={`${gameRun.isRetry ? "Retry of missed words" : `${PAIR_LABEL[pair]} pairs`} · ${describeRunMode(mode)}`}
          stats={[
            { label: "Accuracy", value: `${accuracyPct(s.hits, s.misses)}%`, accent: true },
            { label: "Correct", value: s.hits },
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

  const v = verdict && round && verdict.roundId === round.id ? verdict : null;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden select-none" data-fever={arcade.fever || undefined}>
      <ArcadeAtmosphere run={arcade} />
      <ArcadeHud run={arcade} title={title} onExit={() => arcade.end("quit")} />

      <main className="relative mx-auto flex w-full max-w-xl flex-1 flex-col px-4">
        <div className={cn("relative flex flex-1 items-center justify-center py-6 transition-opacity duration-200", arcade.phase === "countdown" && "opacity-0")}>
          {fling && (
            <PairCard
              key={`fling-${fling.key}`}
              card={fling.card}
              tone={fling.correct ? "right" : "wrong"}
              className={cn("pointer-events-none absolute inset-x-0 z-10 mx-auto", fling.dir === "right" ? "animate-fly-right" : "animate-fly-left")}
              style={{ "--from-x": `${fling.fromX}px`, "--from-r": `${fling.fromX / 22}deg` } as CSSProperties}
              onAnimationEnd={() => setFling((f) => (f?.key === fling.key ? null : f))}
            />
          )}
          {round && (
            <PairCard
              key={round.id}
              ref={cardRef}
              card={round.card}
              tone={v && !v.correct ? "wrong" : "idle"}
              reveal={v && !v.correct ? v : null}
              fever={arcade.fever}
              fuseRef={fuseRef}
              className="animate-card-in cursor-grab touch-pan-y active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            />
          )}
          {v?.correct && <HitBurst key={`b-${v.roundId}`} x={v.saidTrue ? "78%" : "22%"} y="42%" label={`+${v.gained}`} fast={v.fast} />}
          <CountdownOverlay run={arcade} />
        </div>

        {/* Thumb zone: False left, True right — same muscle memory as Flashcards. */}
        <div className="grid grid-cols-2 gap-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-8">
          <JudgeButton
            ref={(el) => {
              btnRefs.current.no = el;
            }}
            symbol="×"
            label="False"
            keys="← H"
            tone="false"
            disabled={!playing}
            onPress={() => answer(false)}
          />
          <JudgeButton
            ref={(el) => {
              btnRefs.current.yes = el;
            }}
            symbol="○"
            label="True"
            keys="→ L"
            tone="true"
            disabled={!playing}
            onPress={() => answer(true)}
          />
        </div>
        <PauseOverlay run={arcade} onQuit={() => arcade.end("quit")} />
      </main>
    </div>
  );
}

function resetCard(el: HTMLElement | null, animate = false) {
  if (!el) return;
  el.style.transition = animate ? "transform 220ms var(--ease-spring)" : "none";
  el.style.transform = "";
  el.style.setProperty("--swipe", "0");
}

function PairCard({
  ref,
  card,
  tone,
  reveal = null,
  fever = false,
  fuseRef,
  className,
  style,
  ...rest
}: {
  ref?: Ref<HTMLDivElement>;
  card: BlitzCard;
  tone: "idle" | "right" | "wrong";
  reveal?: Verdict | null;
  fever?: boolean;
  fuseRef?: Ref<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
} & Omit<HTMLAttributes<HTMLDivElement>, "style" | "className">) {
  const ja = card.kind === "meaning";
  return (
    <div
      ref={ref}
      style={style}
      className={cn(
        "relative w-full max-w-md overflow-hidden rounded-3xl border bg-surface px-6 pt-7 pb-8 text-center shadow-lg will-change-transform sm:px-8 sm:pt-9",
        tone === "idle" && (fever ? "border-accent/50 shadow-[0_12px_48px_-16px_var(--wb-accent-glow)]" : "border-line-strong"),
        tone === "right" && "border-success",
        tone === "wrong" && "border-danger motion-safe:animate-shake",
        className,
      )}
      {...rest}
    >
      {/* Swipe stamps fade in with the drag direction (driven by --swipe). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 right-4 rotate-12 rounded-md border-2 border-success px-2 font-num text-sm font-bold text-success"
        style={{ opacity: "max(0, var(--swipe, 0))" }}
      >
        ○ TRUE
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 left-4 -rotate-12 rounded-md border-2 border-danger px-2 font-num text-sm font-bold text-danger"
        style={{ opacity: "max(0, calc(var(--swipe, 0) * -1))" }}
      >
        × FALSE
      </span>

      <div className="mb-4 flex items-center justify-center gap-1.5">
        <PosBadge pos={card.word.primaryPos} />
        <span className="text-2xs text-fg-subtle">{ja ? "Meaning" : "Paraphrase"}</span>
      </div>
      <p className="font-headword text-[clamp(2rem,8vw,2.75rem)] leading-tight font-semibold text-fg">{card.word.word}</p>
      <p aria-hidden="true" className="my-2 font-num text-3xl font-bold text-accent-text">
        {ja ? "=" : "≈"}
      </p>
      <p lang={ja ? "ja" : undefined} className={cn("ja-label leading-snug font-semibold text-fg", ja ? "text-[clamp(1.35rem,5.5vw,1.75rem)]" : "font-headword text-[clamp(1.5rem,6vw,2rem)]")}>
        {card.shown}
      </p>
      <p className="sr-only">{`${card.word.word} ${ja ? "means" : "is close to"} ${card.shown}. True or false?`}</p>

      <div className="mt-5 min-h-10" aria-live="polite">
        {reveal && (
          <p className="animate-fade-in text-[13px] text-fg-muted">
            <span className="font-semibold text-danger">{reveal.saidTrue === null ? "Time’s up" : "Not quite"}</span> — it was{" "}
            <span className="font-semibold text-fg">{card.truth ? "TRUE" : "FALSE"}</span>
            {!card.truth && (
              <>
                {" · "}
                {card.word.word} {ja ? "=" : "≈"}{" "}
                <span lang={ja ? "ja" : undefined} className="text-success">
                  {card.answer}
                </span>
              </>
            )}
          </p>
        )}
      </div>

      {fuseRef && (
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-3" role="presentation">
          <div
            ref={fuseRef}
            className={cn(
              "h-full origin-left transition-colors duration-200 data-[urgent=true]:bg-danger",
              fever ? "fever-gradient" : "bg-accent",
            )}
          />
        </div>
      )}
    </div>
  );
}

function JudgeButton({
  ref,
  symbol,
  label,
  keys,
  tone,
  disabled,
  onPress,
}: {
  ref: (el: HTMLButtonElement | null) => void;
  symbol: string;
  label: string;
  keys: string;
  tone: "true" | "false";
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      aria-label={label}
      // Act on pointerdown for zero-latency taps; click stays for keyboard/AT activation.
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        onPress();
      }}
      onClick={(e) => {
        if (e.detail === 0) onPress();
      }}
      className={cn(
        "flex h-20 items-center justify-center gap-3 rounded-2xl border text-lg font-semibold transition-[transform,background-color] duration-100 disabled:opacity-40 data-[hit=true]:scale-[0.96] sm:h-24",
        tone === "true"
          ? "border-success/40 bg-success-soft text-success data-[hit=true]:bg-success/25"
          : "border-danger/40 bg-danger-soft text-danger data-[hit=true]:bg-danger/25",
      )}
    >
      <span className="font-num text-3xl leading-none">{symbol}</span>
      <span>{label}</span>
      <span className="pointer-coarse:hidden font-num text-2xs opacity-60">{keys}</span>
    </button>
  );
}

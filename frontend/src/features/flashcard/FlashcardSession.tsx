import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent } from "react";
import { Button, Icon, Kbd } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import { navigate } from "@/lib/router";
import { synthSe } from "@/services/synthSe";
import type { Manifest, WordEntry } from "@/types";
import { flashcardOptions, launcherHref, playHref } from "../study/launch";
import { describeScope, scopeFromParams, withScope, type StudyScope } from "../study/scope";
import { SessionLoading, SessionTopBar, SessionUnavailable, StreakPill } from "../study/SessionChrome";
import { useStudyWords } from "../study/useStudyWords";
import { WordDetailDrawer } from "../study/WordDetail";
import { createFlashReducer, currentCardId, initFlashState, type FlashDirection, type FlashOrder } from "./engine";
import { FlashCard } from "./FlashCard";
import { FlashcardResults } from "./FlashcardResults";

const SWIPE_COMMIT_PX = 96;
const SWIPE_FLICK_SPEED = 0.55; // px per ms

export function FlashcardRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const backHref = launcherHref("flashcard", params);
  if (!scope) return <SessionUnavailable title="Unknown study scope" description="That link doesn’t describe a set of words." backHref={backHref} />;
  const { dir, order } = flashcardOptions(params);
  const links: SessionLinks = { back: backHref, drill: playHref("drill", withScope(new URLSearchParams(), scope)) };
  return <Loader scope={scope} direction={dir} order={order} links={links} />;
}

interface SessionLinks {
  /** Launcher with this mode, scope and options re-selected */
  back: string;
  /** Mixed drill over the same scope */
  drill: string;
}

function Loader({ scope, direction, order, links }: { scope: StudyScope; direction: FlashDirection; order: FlashOrder; links: SessionLinks }) {
  const data = useStudyWords(scope);
  if (data.status === "loading") return <SessionLoading />;
  if (data.status === "error") {
    return <SessionUnavailable title="Couldn’t load these words" description={data.error.message} onRetry={data.retry} backHref={links.back} />;
  }
  if (data.data.targets.length === 0) {
    return <SessionUnavailable title="No words in this scope" description="Pick a different scope to study." backHref={links.back} />;
  }
  return <Runner scope={scope} words={data.data.targets} manifest={data.data.manifest} direction={direction} order={order} links={links} />;
}

/** Owns restarts ("Study again") by re-keying the session. */
function Runner(props: { scope: StudyScope; words: WordEntry[]; manifest: Manifest; direction: FlashDirection; order: FlashOrder; links: SessionLinks }) {
  const [run, setRun] = useState(0);
  return <FlashcardSession key={run} {...props} onRestart={() => setRun((r) => r + 1)} />;
}

interface Ghost {
  key: number;
  word: WordEntry;
  flipped: boolean;
  dir: "known" | "unknown";
  fromX: number;
}

function FlashcardSession({
  scope,
  words,
  manifest,
  direction,
  order,
  links,
  onRestart,
}: {
  scope: StudyScope;
  words: WordEntry[];
  manifest: Manifest;
  direction: FlashDirection;
  order: FlashOrder;
  links: SessionLinks;
  onRestart: () => void;
}) {
  const byId = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  const [reducer] = useState(() => createFlashReducer(order, createRng()));
  const [state, dispatch] = useReducer(reducer, undefined, () => initFlashState(words.map((w) => w.id), order, createRng()));
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const [startedAt] = useState(() => performance.now());
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x0: number; y0: number; t0: number; dx: number; moved: boolean } | null>(null);

  const id = currentCardId(state);
  const word = id ? (byId.get(id) ?? null) : null;
  const finished = state.status !== "active";

  // Session end: stamp the time and celebrate a cleared deck. Nothing is saved.
  useEffect(() => {
    if (!finished || endedAt !== null) return;
    setEndedAt(performance.now());
    if (state.status === "done") synthSe.play("highScore");
  }, [finished, endedAt, state.status]);

  // A new retry round is announced with a short cue.
  const prevRound = useRef(state.round);
  useEffect(() => {
    if (state.round > prevRound.current && state.status === "active") synthSe.play("countdown");
    prevRound.current = state.round;
  }, [state.round, state.status]);

  const answer = useCallback(
    (result: "known" | "unknown", fromX = 0) => {
      if (!word || state.status !== "active") return;
      const advances = result === "known" || state.flipped || state.revealedUnknown;
      if (advances) {
        const effective = state.revealedUnknown ? "unknown" : result;
        setGhost({ key: (state.last?.seq ?? 0) + 1, word, flipped: state.flipped, dir: effective, fromX });
        if (effective === "known") synthSe.play("correct", { combo: state.streak });
        else if (!state.revealedUnknown) synthSe.play("miss");
      } else {
        synthSe.play("miss");
        resetCardTransform(cardRef.current);
      }
      dispatch({ type: result });
    },
    [word, state],
  );

  const flip = useCallback(() => {
    if (state.status !== "active") return;
    if (state.revealedUnknown) return answer("unknown");
    synthSe.play("flip");
    dispatch({ type: "flip" });
  }, [state.status, state.revealedUnknown, answer]);

  const exit = () => dispatch({ type: "exit" });

  const active = !finished;
  useHotkeys([" ", "Enter"], flip, { enabled: active });
  useHotkeys(["ArrowRight", "l"], () => answer("known"), { enabled: active });
  useHotkeys(["ArrowLeft", "h"], () => answer("unknown"), { enabled: active });
  useHotkeys("d", () => word && setDetail(word), { enabled: active });
  useHotkeys("Escape", exit, { enabled: active });

  // --- Swipe (pointer events; transforms written directly to the DOM, no React renders per frame)
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.style.transition = "none";
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) d.moved = true;
    if (!d.moved) return;
    d.dx = dx;
    const el = e.currentTarget;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 24}deg)`;
    el.style.setProperty("--swipe", String(Math.max(-1, Math.min(1, dx / SWIPE_COMMIT_PX))));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      resetCardTransform(e.currentTarget);
      flip();
      return;
    }
    const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t0);
    if (Math.abs(d.dx) >= SWIPE_COMMIT_PX || (Math.abs(d.dx) > 36 && speed > SWIPE_FLICK_SPEED)) {
      answer(d.dx > 0 ? "known" : "unknown", d.dx);
    } else {
      resetCardTransform(e.currentTarget, true);
    }
  };
  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    resetCardTransform(e.currentTarget, true);
  };

  if (finished) {
    return (
      <>
        <FlashcardResults
          state={state}
          words={words}
          byId={byId}
          durationMs={(endedAt ?? performance.now()) - startedAt}
          scopeLabel={describeScope(scope, manifest)}
          onAgain={onRestart}
          onDrill={() => navigate(links.drill)}
          backHref={links.back}
          onOpen={setDetail}
        />
        <WordDetailDrawer word={detail} onClose={() => setDetail(null)} />
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <SessionTopBar
        label={describeScope(scope, manifest)}
        sublabel={state.round > 1 ? `Retry round ${state.round - 1} · ${state.queue.length} to clear` : "First pass"}
        progress={state.cleared / state.deckSize}
        progressLabel={`${state.cleared} of ${state.deckSize} cleared`}
        tone={state.round > 1 ? "fever" : "accent"}
        counter={
          <>
            {state.cleared}
            <span className="text-fg-subtle">/{state.deckSize}</span>
          </>
        }
        extra={<StreakPill streak={state.streak} />}
        onExit={exit}
      />

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-6 sm:pt-10">
        <div className="relative h-[min(52dvh,430px)] min-h-[300px] w-full">
          {ghost && (
            <FlashCard
              key={`ghost-${ghost.key}`}
              ghost
              word={ghost.word}
              direction={direction}
              flipped={ghost.flipped}
              className={cn("absolute inset-0 z-10", ghost.dir === "known" ? "animate-fly-right" : "animate-fly-left")}
              style={{ "--from-x": `${ghost.fromX}px`, "--from-r": `${ghost.fromX / 24}deg` } as React.CSSProperties}
              onAnimationEnd={() => setGhost((g) => (g?.key === ghost.key ? null : g))}
            />
          )}
          {word && (
            <FlashCard
              key={`${state.round}:${state.index}`}
              ref={cardRef}
              word={word}
              direction={direction}
              flipped={state.flipped}
              role="button"
              tabIndex={-1}
              aria-label={state.flipped ? "Card answer side" : "Card question side — tap to flip"}
              className="animate-card-in cursor-grab touch-pan-y select-none active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            />
          )}
        </div>

        <div className="mt-4 flex items-center justify-center gap-1">
          <Button size="sm" variant="ghost" icon="refresh" kbd="Space" onClick={flip}>
            Flip
          </Button>
          <Button size="sm" variant="ghost" icon="info" kbd="D" onClick={() => word && setDetail(word)}>
            Details
          </Button>
        </div>

        {/* Thumb zone */}
        <div className="mt-auto pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-10">
          {state.revealedUnknown ? (
            <div className="animate-fade-in">
              <p className="mb-2.5 text-center text-[13px] text-fg-muted">
                <Icon name="refresh" size={13} className="mr-1 inline -translate-y-px text-accent-text" />
                Queued for the retry round
              </p>
              <Button size="lg" variant="primary" block kbd="Space" onClick={() => answer("unknown")}>
                Next card
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Button
                size="lg"
                variant="secondary"
                icon="close"
                kbd="←"
                block
                className="h-15 text-danger!"
                onClick={() => answer("unknown")}
              >
                Unknown
              </Button>
              <Button size="lg" variant="success" icon="check" kbd="→" block className="h-15" onClick={() => answer("known")}>
                Known
              </Button>
            </div>
          )}
          <p className="pointer-coarse:hidden mt-3 text-center text-xs text-fg-subtle">
            <Kbd>H</Kbd> <Kbd>L</Kbd> also work · <Kbd>Esc</Kbd> ends the session
          </p>
          <p className="pointer-fine:hidden mt-3 text-center text-xs text-fg-subtle">Tap to flip · swipe right if known, left if not</p>
        </div>
      </main>
      <WordDetailDrawer word={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function resetCardTransform(el: HTMLElement | null, animate = false): void {
  if (!el) return;
  el.style.transition = animate ? "transform 320ms var(--ease-spring)" : "none";
  el.style.transform = "";
  el.style.setProperty("--swipe", "0");
}


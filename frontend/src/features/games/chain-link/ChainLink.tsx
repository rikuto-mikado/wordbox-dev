/**
 * Chain Link: a focus word at the centre, six candidates in a slowly drifting
 * orbit. Tap every valid link (≈ paraphrase / ～ collocation partner) to build
 * a glowing chain; two wrong taps reveal the answer and move on.
 *
 * The orbit drift is one CSS variable written from the arcade frame loop
 * (nodes counter-rotate so labels stay upright). It is off under
 * prefers-reduced-motion.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PosBadge } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { createRng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { chainLinkOptions, launcherHref } from "../../study/launch";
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
import {
  chainEligible,
  initProgress,
  nextChainRound,
  orbitPoint,
  PERFECT_BONUS,
  PORTRAIT_ORBIT,
  portraitPoint,
  tapNode,
  type ChainProgress,
  type ChainRound,
} from "./logic";

const ORBIT_DEG_PER_MS = 0.006; // ≈ one lap per minute — alive, never hard to hit
const NEXT_AFTER_COMPLETE_MS = 520;
const NEXT_AFTER_FAIL_MS = 1100;
const NODE_KEYS = ["1", "2", "3", "4", "5", "6"] as const;

const ELIGIBLE: Eligibility = {
  test: chainEligible,
  title: "No links to chain here yet",
  describe: (n) =>
    `Chain Link needs enriched words with academic paraphrases and collocations. None of the ${n} words in this scope is enriched yet — pick a section marked ✦.`,
};

export function ChainLinkRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const { run: mode } = chainLinkOptions(params);
  const backHref = launcherHref("chain-link", params);
  return (
    <GameLoader scope={scope} backHref={backHref} eligible={ELIGIBLE}>
      {(p) =>
        scope && <ChainLinkGame key={p.run.id} {...p} mode={mode} title={`Chain Link · ${describeScope(scope, p.manifest)}`} backHref={backHref} />
      }
    </GameLoader>
  );
}

interface Round {
  id: number;
  chain: ChainRound;
}
interface Burst {
  n: number;
  x: number;
  y: number;
  gained: number;
  perfect: boolean;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ChainLinkGame({
  run: gameRun,
  pool,
  playAgain,
  retryMissed,
  mode,
  title,
  backHref,
}: GameRunProps & { mode: RunMode; title: string; backHref: string }) {
  const [rng] = useState(() => createRng());
  const [deck] = useState(() => createDeck(gameRun.words, rng));
  const [still] = useState(prefersReducedMotion);
  // Phone widths: a 3:4 field with nodes above and below the focus word (no room beside it), bobbing instead of orbiting.
  const portrait = useMediaQuery("(max-width: 639.98px)");
  const byId = useMemo(() => new Map(pool.map((w) => [w.id, w])), [pool]);
  const [round, setRound] = useState<Round | null>(() => {
    const chain = nextChainRound(deck.next, pool, rng);
    return chain ? { id: 0, chain } : null;
  });
  const [progress, setProgress] = useState<ChainProgress>(initProgress);
  const [shake, setShake] = useState<{ index: number; n: number } | null>(null);
  const [burst, setBurst] = useState<Burst | null>(null);
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const { schedule } = useTimeouts();
  const orbitRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const angle = useRef(0);
  const seq = useRef(0);

  const arcade = useArcadeRun({
    mode,
    onFrame: (dtMs) => {
      if (still || !orbitRef.current) return;
      angle.current = (angle.current + dtMs * ORBIT_DEG_PER_MS) % 360;
      orbitRef.current.style.setProperty("--orbit", `${angle.current.toFixed(2)}deg`);
    },
  });
  const playing = arcade.phase === "playing";
  const phaseRef = useRef(arcade.phase);
  phaseRef.current = arcade.phase;

  const nextRound = () => {
    if (phaseRef.current === "ended") return;
    const chain = nextChainRound(deck.next, pool, rng);
    if (!chain) return arcade.end("quit");
    setProgress(initProgress());
    setShake(null);
    setRound((r) => ({ id: (r?.id ?? 0) + 1, chain }));
  };

  const tap = (index: number) => {
    if (phaseRef.current !== "playing" || !round) return;
    const { progress: next, outcome } = tapNode(round.chain, progress, index);
    if (outcome === "ignored") return;
    setProgress(next);
    if (outcome === "link" || outcome === "complete") {
      const perfect = outcome === "complete" && next.wrong.length === 0;
      const hit = arcade.hit(perfect ? { bonus: PERFECT_BONUS } : {});
      const at = centerOf(nodeRefs.current[index], fieldRef.current);
      if (at) setBurst({ n: ++seq.current, ...at, gained: hit.gained, perfect });
      if (outcome === "complete") schedule(nextRound, NEXT_AFTER_COMPLETE_MS);
    } else {
      arcade.miss(round.chain.word.id);
      setShake({ index, n: ++seq.current });
      if (outcome === "failed") schedule(nextRound, NEXT_AFTER_FAIL_MS);
    }
  };

  useHotkeys([...NODE_KEYS], (e) => tap(Number(e.key) - 1), { enabled: playing });
  useHotkeys("Escape", arcade.pause, { enabled: playing });

  // Reset the drift with each run so a restart never inherits a stale angle.
  useEffect(() => {
    orbitRef.current?.style.setProperty("--orbit", "0deg");
  }, []);

  if (arcade.phase === "ended") {
    const s = arcade.stats;
    const missedWords = s.missedIds.map((id) => byId.get(id)).filter((w): w is WordEntry => !!w);
    return (
      <>
        <ArcadeResults
          run={arcade}
          title="Chain Link"
          subtitle={`${gameRun.isRetry ? "Retry of missed words" : "Paraphrases & collocations"} · ${describeRunMode(mode)}`}
          stats={[
            { label: "Accuracy", value: `${accuracyPct(s.hits, s.misses)}%`, accent: true },
            { label: "Links", value: s.hits },
            { label: "Max combo", value: s.maxCombo },
            { label: "Perfect", value: s.fastBonuses },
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

  const chain = round?.chain;
  const open = progress.status === "open";
  const n = chain?.nodes.length ?? 0;
  const pointOf = (i: number) => (portrait ? portraitPoint(i, n) : orbitPoint(i, n));

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden select-none" data-fever={arcade.fever || undefined}>
      <ArcadeAtmosphere run={arcade} />
      <ArcadeHud run={arcade} title={title} onExit={() => arcade.end("quit")} />

      <main className="relative flex flex-1 flex-col items-center justify-center px-3 py-3">
        <p className="mb-2 text-center text-[13px] text-fg-muted" aria-live="polite">
          {!chain ? null : progress.status === "failed" ? (
            <span className="text-danger">Chain broken — the valid links are outlined.</span>
          ) : progress.status === "complete" ? (
            <span className="font-medium text-accent-text">{progress.wrong.length === 0 ? "PERFECT chain" : "Chain complete"}</span>
          ) : (
            <>
              Link every <span className="text-fg">≈ paraphrase</span> and <span className="text-fg">～ collocation</span>
              <span className="pointer-coarse:hidden"> · keys 1–6</span>
            </>
          )}
        </p>

        <div
          ref={fieldRef}
          className={cn(
            "relative w-full transition-opacity duration-200",
            portrait ? "aspect-[3/4] max-w-[min(94vw,calc((100dvh-13rem)*0.75),34rem)]" : "aspect-square max-w-[min(94vw,calc(100dvh-13rem),34rem)]",
            arcade.phase === "countdown" && "opacity-0",
          )}
        >
          {chain && (
            <div
              ref={orbitRef}
              key={round.id}
              className="absolute inset-0 will-change-transform"
              style={portrait ? undefined : ({ transform: "rotate(var(--orbit, 0deg))" } as CSSProperties)}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio={portrait ? "none" : undefined}
                className="absolute inset-0 size-full overflow-visible"
                aria-hidden="true"
              >
                {portrait ? (
                  <ellipse cx="50" cy="50" rx={PORTRAIT_ORBIT.rx} ry={PORTRAIT_ORBIT.ry} fill="none" className="stroke-line" strokeWidth="0.3" strokeDasharray="1 1.5" />
                ) : (
                  <circle cx="50" cy="50" r="38" fill="none" className="stroke-line" strokeWidth="0.3" strokeDasharray="1 1.5" />
                )}
                {progress.linked.map((i) => {
                  const p = pointOf(i);
                  return (
                    <line
                      key={i}
                      x1="50"
                      y1="50"
                      x2={p.x}
                      y2={p.y}
                      pathLength={1}
                      strokeDasharray="1"
                      strokeLinecap="round"
                      className={cn(
                        "animate-chain-draw stroke-accent drop-shadow-[0_0_2px_var(--wb-accent-glow)]",
                        arcade.fever && "stroke-highlight-2",
                      )}
                      strokeWidth="0.9"
                    />
                  );
                })}
              </svg>

              {chain.nodes.map((node, i) => {
                const p = pointOf(i);
                const linked = progress.linked.includes(i);
                const wrong = progress.wrong.includes(i);
                const revealed = progress.status === "failed" && node.valid && !linked;
                return (
                  <div
                    key={`${round.id}-${i}`}
                    className="absolute"
                    style={{
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      transform: portrait
                        ? // A gentle 3px bob per node (phase-shifted), driven by the same drift variable.
                          `translate(-50%, -50%) translateY(calc(sin(var(--orbit, 0deg) * 6 + ${i * 60}deg) * 3px))`
                        : "translate(-50%, -50%) rotate(calc(-1 * var(--orbit, 0deg)))",
                    }}
                  >
                    <button
                      ref={(el) => {
                        nodeRefs.current[i] = el;
                      }}
                      type="button"
                      disabled={!playing || !open || linked || wrong}
                      aria-pressed={linked}
                      aria-label={`${node.text}${linked ? ", linked" : wrong ? ", not a link" : ""}`}
                      onPointerDown={(e) => {
                        if (e.pointerType === "mouse" && e.button !== 0) return;
                        e.preventDefault();
                        tap(i);
                      }}
                      onClick={(e) => {
                        if (e.detail === 0) tap(i);
                      }}
                      style={{ animationDelay: `${i * 45}ms` }}
                      className={cn(
                        "relative flex max-w-[7.5rem] min-w-[5.5rem] animate-scale-in items-center justify-center rounded-2xl border px-3 py-2.5 text-center shadow-md sm:max-w-[10rem] sm:px-4",
                        "transition-[background-color,border-color,opacity,box-shadow,transform] duration-150 active:scale-95",
                        linked && "border-accent bg-accent text-accent-fg shadow-[0_0_24px_-2px_var(--wb-accent-glow)]",
                        wrong && "border-danger/60 bg-danger-soft text-danger opacity-70",
                        revealed && "border-success border-dashed bg-success-soft",
                        !linked && !wrong && !revealed && "border-line-strong bg-surface text-fg hover:border-accent/50",
                        !open && !linked && !revealed && "opacity-40",
                      )}
                    >
                      <span key={shake?.index === i ? shake.n : 0} className={cn("block", shake?.index === i && "motion-safe:animate-shake")}>
                        <span className="ja-label font-headword text-[13px] leading-tight font-medium hyphens-auto sm:text-sm">
                          {node.kind === "paraphrase" ? `≈\u00a0${node.text}` : glueTilde(node.text)}
                        </span>
                      </span>
                      <span aria-hidden="true" className="pointer-coarse:hidden absolute -top-2 -left-2 grid size-4.5 place-items-center rounded-full border border-line-strong bg-bg font-num text-[10px] text-fg-subtle">
                        {i + 1}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Focus word: outside the rotating layer so it never moves. */}
          {chain && (
            <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
              <div
                key={round.id}
                className={cn(
                  "flex animate-card-in flex-col items-center rounded-3xl border bg-surface px-5 py-4 text-center shadow-lg transition-[border-color,box-shadow] duration-300",
                  progress.status === "complete"
                    ? "border-accent shadow-[0_0_48px_-8px_var(--wb-accent-glow)]"
                    : progress.status === "failed"
                      ? "border-danger/60"
                      : "border-line-strong",
                )}
              >
                <PosBadge pos={chain.word.primaryPos} />
                <p className="mt-1.5 font-headword text-[clamp(1.4rem,6vw,2rem)] leading-tight font-semibold text-fg">{chain.word.word}</p>
                <p lang="ja" className="mt-0.5 max-w-[9rem] truncate text-xs text-fg-subtle">
                  {chain.word.coreJa}
                </p>
                <p className="mt-2 flex gap-1" aria-label={`${progress.linked.length} of ${chain.validCount} links found`}>
                  {Array.from({ length: chain.validCount }, (_, k) => (
                    <span key={k} className={cn("h-1.5 w-4 rounded-full transition-colors duration-200", k < progress.linked.length ? "bg-accent" : "bg-surface-3")} />
                  ))}
                </p>
              </div>
            </div>
          )}

          {burst && <HitBurst key={`b-${burst.n}`} x={`${burst.x}px`} y={`${burst.y}px`} label={`+${burst.gained}`} fast={burst.perfect} />}
          <CountdownOverlay run={arcade} />
        </div>
        <PauseOverlay run={arcade} onQuit={() => arcade.end("quit")} />
      </main>
    </div>
  );
}

function centerOf(el: HTMLElement | null | undefined, field: HTMLElement | null): { x: number; y: number } | null {
  if (!el || !field) return null;
  const t = el.getBoundingClientRect();
  const f = field.getBoundingClientRect();
  return { x: t.left - f.left + t.width / 2, y: t.top - f.top + t.height / 2 };
}

/** Keep a collocation's "～" on the same line as its neighbouring word ("～ the impact of"). */
function glueTilde(text: string): string {
  return text.replace(/ ?～ ?/g, (m) => m.replace(/ /g, "\u00a0"));
}

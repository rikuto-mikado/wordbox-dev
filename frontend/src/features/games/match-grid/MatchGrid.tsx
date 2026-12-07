/**
 * Match Grid: 12 tiles (6 words + 6 meanings/paraphrases). A matching pair
 * snap-clears and the slots refill instantly; a mismatch shakes with a soft
 * tick and the flow continues. Keys QWER/ASDF/ZXCV address the 4×3 board.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import { synthSe } from "@/services/synthSe";
import type { WordEntry } from "@/types";
import { hasParaphrases } from "../../study/enrichment";
import { launcherHref, matchGridOptions } from "../../study/launch";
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
  BOARD_SLOTS,
  clearAndRefill,
  createBoard,
  isMatch,
  matchBonus,
  slotForKey,
  tileCount,
  TILE_KEYS,
  type MatchBoard,
  type MatchPair,
  type MatchTile,
  type WordSupply,
} from "./logic";

const PAIR_LABEL: Record<MatchPair, string> = { meaning: "Meaning", paraphrase: "Paraphrase" };

const PARAPHRASE_ELIGIBLE: Eligibility = {
  test: hasParaphrases,
  title: "No paraphrases here yet",
  describe: (n) => `Paraphrase Match needs enriched words. None of the ${n} words in this scope is enriched yet — try Meaning.`,
};

export function MatchGridRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const { pair, run: mode } = matchGridOptions(params);
  const backHref = launcherHref("match-grid", params);
  return (
    <GameLoader scope={scope} backHref={backHref} eligible={pair === "paraphrase" ? PARAPHRASE_ELIGIBLE : undefined}>
      {(p) =>
        scope && (
          <MatchGridGame key={p.run.id} {...p} pair={pair} mode={mode} title={`Match Grid · ${describeScope(scope, p.manifest)}`} backHref={backHref} />
        )
      }
    </GameLoader>
  );
}

interface Clearing {
  slot: number;
  tile: MatchTile;
}
interface Burst {
  n: number;
  x: number;
  y: number;
  gained: number;
  fast: boolean;
}

function MatchGridGame({
  run: gameRun,
  pool,
  playAgain,
  retryMissed,
  pair,
  mode,
  title,
  backHref,
}: GameRunProps & { pair: MatchPair; mode: RunMode; title: string; backHref: string }) {
  const [rng] = useState(() => createRng());
  const [supply] = useState<WordSupply>(() => {
    const deck = createDeck(gameRun.words, rng);
    return { next: deck.next, fallback: pool };
  });
  const byId = useMemo(() => new Map(pool.map((w) => [w.id, w])), [pool]);
  const [board, setBoard] = useState<MatchBoard>(() => createBoard(supply, pair, rng));
  const [selected, setSelected] = useState<number | null>(null);
  const [clearing, setClearing] = useState<Clearing[]>([]);
  const [shake, setShake] = useState<{ slots: number[]; n: number } | null>(null);
  const [burst, setBurst] = useState<Burst | null>(null);
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const { schedule } = useTimeouts();
  const lastClearAt = useRef<number>(Number.NEGATIVE_INFINITY);
  const fieldRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const burstSeq = useRef(0);

  const arcade = useArcadeRun({ mode });
  const playing = arcade.phase === "playing";

  const tap = (slot: number) => {
    if (arcade.phase !== "playing") return;
    const tile = board.slots[slot];
    if (!tile) return;
    if (selected === null || selected === slot) {
      setSelected(selected === slot ? null : slot);
      synthSe.play("tap");
      return;
    }
    const first = board.slots[selected];
    if (!first || first.side === tile.side) {
      // Same side: just move the selection — no penalty.
      setSelected(slot);
      synthSe.play("tap");
      return;
    }
    setSelected(null);
    if (isMatch(first, tile)) {
      const now = arcade.elapsedMs();
      const bonus = matchBonus(now - lastClearAt.current);
      lastClearAt.current = now;
      const hit = arcade.hit({ bonus });
      const at = centerOf(tileRefs.current[slot], fieldRef.current);
      if (at) setBurst({ n: ++burstSeq.current, ...at, gained: hit.gained, fast: bonus > 0 });
      setClearing((c) => [...c, { slot: selected, tile: first }, { slot, tile }]);
      const next = clearAndRefill(board, selected, slot, supply, pair, rng).board;
      // A tiny scope can run dry: deal a fresh board rather than stall.
      const refilled = tileCount(next) >= 2 ? next : createBoard(supply, pair, rng);
      if (tileCount(refilled) < 2) arcade.end("quit");
      setBoard(refilled);
    } else {
      const wordTile = first.side === "word" ? first : tile;
      arcade.miss(wordTile.word.id, { sound: "typo" });
      setShake((s) => ({ slots: [selected, slot], n: (s?.n ?? 0) + 1 }));
      schedule(() => setShake(null), 280);
    }
  };

  useHotkeys([...TILE_KEYS], (e) => {
    const slot = slotForKey(e.key);
    if (slot !== null) tap(slot);
  }, { enabled: playing });
  useHotkeys("Escape", arcade.pause, { enabled: playing });

  // Drop any half-made selection when the run pauses or ends.
  useEffect(() => {
    if (arcade.phase !== "playing") setSelected(null);
  }, [arcade.phase]);

  if (arcade.phase === "ended") {
    const s = arcade.stats;
    const missedWords = s.missedIds.map((id) => byId.get(id)).filter((w): w is WordEntry => !!w);
    return (
      <>
        <ArcadeResults
          run={arcade}
          title="Match Grid"
          subtitle={`${gameRun.isRetry ? "Retry of missed words" : `${PAIR_LABEL[pair]} pairs`} · ${describeRunMode(mode)}`}
          stats={[
            { label: "Accuracy", value: `${accuracyPct(s.hits, s.misses)}%`, accent: true },
            { label: "Pairs", value: s.hits },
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

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden select-none" data-fever={arcade.fever || undefined}>
      <ArcadeAtmosphere run={arcade} />
      <ArcadeHud run={arcade} title={title} onExit={() => arcade.end("quit")} />

      <main className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-3 py-4 sm:px-6">
        <p className="mb-3 text-center text-[13px] text-fg-muted">
          Tap a word, then its {pair === "meaning" ? "meaning" : "paraphrase"}.
          <span className="pointer-coarse:hidden"> Keys: Q W E R · A S D F · Z X C V</span>
        </p>
        <div
          ref={fieldRef}
          role="group"
          aria-label="Match board"
          className={cn(
            "relative grid grid-cols-3 gap-2 transition-opacity duration-200 sm:grid-cols-4 sm:gap-3",
            arcade.phase === "countdown" && "opacity-0",
          )}
        >
          {Array.from({ length: BOARD_SLOTS }, (_, slot) => {
            const tile = board.slots[slot] ?? null;
            const ghost = clearing.find((c) => c.slot === slot);
            return (
              <div key={slot} className="relative">
                {ghost && (
                  <TileFace
                    key={`ghost-${ghost.tile.key}`}
                    tile={ghost.tile}
                    pair={pair}
                    state="cleared"
                    className="pointer-events-none absolute inset-0 z-10 animate-block-hit"
                    onAnimationEnd={() => setClearing((c) => c.filter((x) => x.tile.key !== ghost.tile.key))}
                  />
                )}
                {tile ? (
                  <button
                    key={tile.key}
                    ref={(el) => {
                      tileRefs.current[slot] = el;
                    }}
                    type="button"
                    aria-pressed={selected === slot}
                    aria-label={`${tile.side === "word" ? "Word" : pair === "meaning" ? "Meaning" : "Paraphrase"}: ${tile.text}`}
                    disabled={!playing}
                    onPointerDown={(e) => {
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      e.preventDefault();
                      tap(slot);
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) tap(slot);
                    }}
                    className="block w-full motion-safe:animate-scale-in disabled:cursor-default"
                  >
                    <TileFace
                      tile={tile}
                      pair={pair}
                      keyHint={TILE_KEYS[slot]}
                      fever={arcade.fever}
                      state={shake?.slots.includes(slot) ? "wrong" : selected === slot ? "selected" : "idle"}
                      shakeKey={shake?.slots.includes(slot) ? shake.n : undefined}
                    />
                  </button>
                ) : (
                  <div aria-hidden="true" className="h-20 rounded-xl border border-dashed border-line sm:h-24" />
                )}
              </div>
            );
          })}
          {burst && <HitBurst key={`b-${burst.n}`} x={`${burst.x}px`} y={`${burst.y}px`} label={`+${burst.gained}`} fast={burst.fast} />}
        </div>
        <CountdownOverlay run={arcade} />
        <PauseOverlay run={arcade} onQuit={() => arcade.end("quit")} />
      </main>
    </div>
  );
}

/** Centre of a tile relative to the board (for the score burst). */
function centerOf(tile: HTMLElement | null | undefined, field: HTMLElement | null): { x: number; y: number } | null {
  if (!tile || !field) return null;
  const t = tile.getBoundingClientRect();
  const f = field.getBoundingClientRect();
  return { x: t.left - f.left + t.width / 2, y: t.top - f.top + t.height / 2 };
}

function TileFace({
  tile,
  pair,
  state,
  keyHint,
  fever = false,
  shakeKey,
  className,
  onAnimationEnd,
}: {
  tile: MatchTile;
  pair: MatchPair;
  state: "idle" | "selected" | "wrong" | "cleared";
  keyHint?: string | undefined;
  fever?: boolean;
  shakeKey?: number | undefined;
  className?: string;
  onAnimationEnd?: () => void;
}) {
  const isWord = tile.side === "word";
  const ja = !isWord && pair === "meaning";
  return (
    <span
      // Re-keying on each mismatch replays the shake.
      key={shakeKey}
      onAnimationEnd={onAnimationEnd}
      className={cn(
        "relative flex h-20 items-center justify-center rounded-xl border px-2 text-center shadow-sm sm:h-24 sm:px-3",
        "transition-[transform,background-color,border-color,box-shadow] duration-120 ease-out-quint",
        isWord ? "bg-surface" : "bg-surface-2",
        state === "idle" && (fever ? "border-accent/40" : "border-line-strong hover:border-fg-subtle/50"),
        state === "selected" && "-translate-y-0.5 border-accent bg-accent-soft shadow-[0_8px_24px_-10px_var(--wb-accent-glow)]",
        state === "wrong" && "border-danger bg-danger-soft motion-safe:animate-shake",
        state === "cleared" && "border-success bg-success-soft",
        className,
      )}
    >
      <span
        lang={ja ? "ja" : undefined}
        className={cn(
          "ja-label leading-tight",
          isWord ? "font-headword text-[15px] font-semibold text-fg sm:text-base" : ja ? "text-[13px] font-medium text-fg sm:text-sm" : "font-headword text-sm text-fg-muted italic sm:text-[15px]",
        )}
      >
        {tile.text}
      </span>
      {keyHint && (
        <span aria-hidden="true" className="pointer-coarse:hidden absolute top-1 left-1.5 hidden font-num text-[10px] text-fg-subtle uppercase sm:block">
          {keyHint}
        </span>
      )}
    </span>
  );
}

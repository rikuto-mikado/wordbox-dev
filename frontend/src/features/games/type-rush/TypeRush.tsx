import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  LevelBadge,
  Button,
  Icon,
  PosBadge,
  SegmentedControl,
} from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import { synthSe } from "@/services/synthSe";
import type { WordEntry } from "@/types";
import { launcherHref, typeRushOptions, withOption } from "../../study/launch";
import { describeScope, scopeFromParams } from "../../study/scope";
import { hasParaphrases, shortNuance } from "../../study/enrichment";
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
import { GameLoader, type GameRunProps } from "../engine/GameShell";
import { describeRunMode, type RunMode } from "../engine/runConfig";
import { useArcadeRun } from "../engine/useArcadeRun";
import { useTimeouts } from "../engine/useTimeouts";
import {
  buildTiles,
  candidates,
  clozeHint,
  displayTarget,
  hintChar,
  keyAccuracy,
  typeChar,
  wordBase,
  wpm,
  type Tile,
  type TypeHint,
  type TypingInputMode,
} from "./logic";

export const HINT_LABEL: Record<TypeHint, string> = {
  paraphrase: "Paraphrase hint",
  cloze: "Cloze hint",
  none: "No hint",
};

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

/** Dictionary note as a hint — skipped when it would only repeat the prompt. */
function nuanceHint(word: WordEntry): string | null {
  const note = shortNuance(word, 48);
  return note === word.coreJa ? null : note;
}
const NEXT_WORD_MS = 230;
const SKIP_REVEAL_MS = 850;

export function TypeRushRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const options = typeRushOptions(params);
  const { hint, run: mode } = options;
  // Switching input mid-run is session-only; it survives Play Again and carries back to the launcher.
  const [inputMode, setInputMode] = useState<TypingInputMode>(options.input);
  const backHref = launcherHref("type-rush", withOption(params, "input", inputMode));
  return (
    <GameLoader scope={scope} backHref={backHref}>
      {(p) =>
        scope && (
          <TypeRushGame
            key={p.run.id}
            {...p}
            hint={hint}
            mode={mode}
            inputMode={inputMode}
            onInputModeChange={setInputMode}
            title={`Type Rush · ${describeScope(scope, p.manifest)}`}
            backHref={backHref}
          />
        )
      }
    </GameLoader>
  );
}

interface WordState {
  id: number;
  word: WordEntry;
  accepted: string[];
  typed: string;
  hinted: number[];
  mistakes: number;
  tiles: Tile[];
  used: number[];
  status: "typing" | "done" | "skipped";
}

function makeWord(id: number, word: WordEntry, rng: () => number): WordState {
  const accepted = candidates(word);
  return {
    id,
    word,
    accepted,
    typed: "",
    hinted: [],
    mistakes: 0,
    tiles: buildTiles(accepted[0] ?? word.word, rng),
    used: [],
    status: "typing",
  };
}

function TypeRushGame({
  run: gameRun,
  pool,
  playAgain,
  retryMissed,
  hint,
  mode,
  title,
  inputMode,
  onInputModeChange,
  backHref,
}: GameRunProps & {
  hint: TypeHint;
  mode: RunMode;
  title: string;
  inputMode: TypingInputMode;
  onInputModeChange: (mode: TypingInputMode) => void;
  backHref: string;
}) {
  const [rng] = useState(() => createRng());
  const [deck] = useState(() => createDeck(gameRun.words, rng));
  const byId = useMemo(() => new Map(pool.map((w) => [w.id, w])), [pool]);
  const [cur, setCur] = useState<WordState>(() =>
    makeWord(0, deck.next(), rng),
  );
  const [shake, setShake] = useState(0);
  const [tileShake, setTileShake] = useState<{ id: number; n: number } | null>(
    null,
  );
  const [burst, setBurst] = useState<{ n: number; gained: number } | null>(
    null,
  );
  const [keys, setKeys] = useState({
    correct: 0,
    wrong: 0,
    chars: 0,
    words: 0,
  });
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const curRef = useRef(cur);
  curRef.current = cur;
  const { schedule } = useTimeouts();

  const arcade = useArcadeRun({
    mode,
  });
  const playing = arcade.phase === "playing";
  const phaseRef = useRef(arcade.phase);
  phaseRef.current = arcade.phase;

  const focusInput = useCallback(() => {
    if (inputMode === "keyboard")
      inputRef.current?.focus({ preventScroll: true });
  }, [inputMode]);

  // Keep the keyboard input focused while playing (refocus after pause/resume or mode switch).
  useEffect(() => {
    if (playing) focusInput();
  }, [playing, focusInput]);

  const nextWord = () => {
    if (phaseRef.current === "ended") return;
    setCur((c) => makeWord(c.id + 1, deck.next(), rng));
  };

  const complete = (w: WordState) => {
    const r = arcade.hit({
      base: wordBase(w.word.word.length, w.hinted.length),
    });
    // Assisted words (hints or repeated slips) go to the recap without costing a life.
    if (w.hinted.length > 0 || w.mistakes >= 2) arcade.noteMissed(w.word.id);
    setKeys((k) => ({
      ...k,
      chars: k.chars + w.typed.length + 1,
      words: k.words + 1,
    }));
    setBurst({ n: w.id, gained: r.gained });
    schedule(nextWord, NEXT_WORD_MS);
  };

  /** Feed one character from any input source (physical key, soft keyboard, tile). */
  const feed = (raw: string, tileId?: number) => {
    const w = curRef.current;
    if (phaseRef.current !== "playing" || w.status !== "typing") return;
    const ch = raw.toLowerCase();
    if (!/^[a-z]$/.test(ch)) return;
    const out = typeChar(w.typed, ch, w.accepted);
    if (out.kind === "reject") {
      synthSe.play("typo");
      setShake((n) => n + 1);
      if (tileId !== undefined) setTileShake({ id: tileId, n: Date.now() });
      setKeys((k) => ({ ...k, wrong: k.wrong + 1 }));
      setCur({ ...w, mistakes: w.mistakes + 1 });
      arcade.breakCombo();
      return;
    }
    synthSe.play("keystroke");
    setKeys((k) => ({ ...k, correct: k.correct + 1 }));
    const used =
      tileId !== undefined ? [...w.used, tileId] : consumeTile(w, ch);
    const next: WordState = {
      ...w,
      typed: out.typed,
      used,
      status: out.complete ? "done" : "typing",
    };
    setCur(next);
    if (out.complete) complete(next);
  };

  const giveHint = () => {
    const w = curRef.current;
    if (phaseRef.current !== "playing" || w.status !== "typing") return;
    const ch = hintChar(w.typed, w.accepted);
    if (!ch) return;
    synthSe.play("tap");
    const typed = w.typed + ch;
    const done = w.accepted.includes(typed);
    const next: WordState = {
      ...w,
      typed,
      hinted: [...w.hinted, w.typed.length],
      used: consumeTile(w, ch),
      status: done ? "done" : "typing",
    };
    setCur(next);
    if (done) complete(next);
  };

  const skip = () => {
    const w = curRef.current;
    if (phaseRef.current !== "playing" || w.status !== "typing") return;
    setCur({ ...w, status: "skipped" });
    arcade.miss(w.word.id);
    schedule(nextWord, SKIP_REVEAL_MS);
  };

  // --- Keyboard mode: a real <input> so soft keyboards work; we keep its value empty.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (phaseRef.current === "paused") {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        arcade.resume();
      }
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      giveHint();
    } else if (e.key === "Escape") {
      e.preventDefault();
      skip();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      feed(e.key);
    }
  };
  // Soft keyboards (Android in particular) often send "Unidentified" keydowns; read the value instead.
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.currentTarget.value;
    e.currentTarget.value = "";
    for (const ch of v) feed(ch);
  };

  // --- Tiles mode (or any time the input isn't focused): physical keys still work.
  useHotkeys(LETTERS, (e) => feed(e.key), {
    enabled: playing && inputMode === "tiles",
  });
  useHotkeys("Tab", giveHint, { enabled: playing && inputMode === "tiles" });
  useHotkeys("Escape", skip, { enabled: playing && inputMode === "tiles" });

  const setInputMode = (m: TypingInputMode) => {
    onInputModeChange(m);
    if (m === "keyboard")
      window.requestAnimationFrame(() =>
        inputRef.current?.focus({ preventScroll: true }),
      );
  };

  if (arcade.phase === "ended") {
    const s = arcade.stats;
    const missedWords = s.missedIds
      .map((id) => byId.get(id))
      .filter((w): w is WordEntry => !!w);
    return (
      <>
        <ArcadeResults
          run={arcade}
          title="Type Rush"
          subtitle={
            gameRun.isRetry
              ? `Retry of missed words · ${describeRunMode(mode)}`
              : `${HINT_LABEL[hint]} · ${describeRunMode(mode)}`
          }
          stats={[
            {
              label: "WPM",
              value: wpm(keys.chars, arcade.elapsedMs()),
              accent: true,
            },
            {
              label: "Accuracy",
              value: `${keyAccuracy(keys.correct, keys.wrong)}%`,
            },
            { label: "Max combo", value: s.maxCombo },
            { label: "Words", value: keys.words },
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

  const target = displayTarget(cur.typed, cur.accepted);
  const liveWpm = wpm(keys.chars, arcade.elapsedMs());
  const liveAcc = keyAccuracy(keys.correct, keys.wrong);
  // Base (un-enriched) words have no paraphrases or sentences: fall back to their dictionary note.
  const hintText =
    hint === "none"
      ? null
      : hint === "paraphrase" && hasParaphrases(cur.word)
        ? `≈ ${cur.word.paraphrases.join(" · ")}`
        : (hint === "cloze" ? clozeHint(cur.word) : null) ??
          nuanceHint(cur.word);

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden"
      data-fever={arcade.fever || undefined}
      onPointerDown={() => playing && focusInput()}
    >
      <ArcadeAtmosphere run={arcade} />
      <ArcadeHud
        run={arcade}
        title={title}
        onExit={() => arcade.end("quit")}
        metrics={
          <span className="hidden shrink-0 gap-3 font-num text-2xs text-fg-muted sm:flex">
            <span>
              <span className="text-fg">{liveWpm}</span> wpm
            </span>
            <span>
              <span className="text-fg">{liveAcc}</span>%
            </span>
          </span>
        }
      />

      <main className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col px-4">
        <section
          className={cn(
            "flex flex-1 flex-col items-center justify-center py-4 text-center transition-opacity duration-200",
            arcade.phase === "countdown" && "opacity-0",
          )}
        >
          <div
            key={cur.id}
            className="flex animate-card-in flex-col items-center"
          >
            <div className="mb-3 flex gap-1.5">
              <PosBadge pos={cur.word.primaryPos} />
              <LevelBadge band={cur.word.band} />
            </div>
            <p
              lang="ja"
              className="text-[clamp(2rem,8vw,3rem)] leading-tight font-semibold text-fg"
            >
              {cur.word.coreJa}
            </p>
            {hintText && (
              <p className="mt-2 max-w-lg text-sm text-pretty text-fg-muted">
                {hintText}
              </p>
            )}
          </div>

          {/* Letter slots */}
          <div
            key={`s-${cur.id}-${shake}`}
            className={cn(
              "relative mt-8 flex max-w-full justify-center gap-1 sm:gap-1.5",
              shake > 0 &&
                cur.status === "typing" &&
                "motion-safe:animate-shake",
            )}
            aria-label={`Typed ${cur.typed.length} of ${target.length} letters`}
          >
            {[...target].map((ch, i) => {
              const typed = i < cur.typed.length;
              const hinted = cur.hinted.includes(i);
              const isCaret = i === cur.typed.length && cur.status === "typing";
              const revealed = cur.status === "skipped" && !typed;
              return (
                <span
                  key={i}
                  className={cn(
                    "relative grid h-12 w-[clamp(1.35rem,6.4vw,2.6rem)] place-items-center rounded-lg border-b-2 font-num text-[clamp(1.1rem,5vw,1.75rem)] font-semibold uppercase transition-colors duration-100 sm:h-14",
                    typed &&
                      !hinted &&
                      "border-accent bg-accent-soft text-fg shadow-[0_6px_18px_-8px_var(--wb-accent-glow)]",
                    typed &&
                      hinted &&
                      "border-highlight-2 bg-highlight-2-soft text-highlight-2",
                    cur.status === "done" &&
                      "border-success bg-success-soft text-success",
                    revealed && "border-danger bg-danger-soft text-danger",
                    !typed &&
                      !revealed &&
                      "border-line-strong bg-surface-2/60 text-transparent",
                    isCaret && "border-accent",
                  )}
                >
                  {typed || revealed ? ch : "·"}
                  {isCaret && (
                    <span className="absolute bottom-1.5 h-0.5 w-3 animate-caret rounded bg-accent" />
                  )}
                </span>
              );
            })}
            {burst && burst.n === cur.id && (
              <HitBurst
                key={burst.n}
                x="50%"
                y="0px"
                label={`+${burst.gained}`}
                fast={false}
              />
            )}
          </div>
          <p className="mt-3 h-5 text-xs text-fg-subtle" aria-live="polite">
            {cur.status === "skipped" ? (
              <>
                Skipped —{" "}
                <span className="font-headword text-fg">{cur.word.word}</span>
              </>
            ) : cur.accepted.length > 1 ? (
              <>Either spelling counts: {cur.accepted.join(" / ")}</>
            ) : null}
          </p>
        </section>

        {/* Hidden-but-real input: mobile soft keyboard, OS autocorrect/capitalisation suppressed. */}
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          lang="en"
          aria-label="Type the English word"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          disabled={inputMode !== "keyboard"}
          onKeyDown={onKeyDown}
          onChange={onChange}
          onCompositionEnd={(e) => {
            for (const ch of e.data) feed(ch);
            e.currentTarget.value = "";
          }}
          className="absolute top-1/3 left-1/2 h-10 w-px -translate-x-1/2 opacity-0 text-base"
        />

        {/* Controls & tiles — thumb zone */}
        <div className="pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-8">
          {inputMode === "tiles" && (
            <div
              className="mb-3 grid grid-cols-6 gap-1.5 sm:grid-cols-8 sm:gap-2"
              role="group"
              aria-label="Letter tiles"
            >
              {cur.tiles.map((t) => {
                const used = cur.used.includes(t.id);
                return (
                  <button
                    key={`${cur.id}-${t.id}-${tileShake?.id === t.id ? tileShake.n : 0}`}
                    type="button"
                    disabled={used || !playing}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      feed(t.ch, t.id);
                    }}
                    className={cn(
                      "h-14 rounded-xl border font-num text-xl font-semibold uppercase transition-[opacity,transform,background-color] duration-100 active:scale-[0.94]",
                      used
                        ? "border-line bg-surface opacity-25"
                        : "border-line-strong bg-surface-2 text-fg shadow-highlight active:bg-accent-soft",
                      tileShake?.id === t.id &&
                        "border-danger motion-safe:animate-shake",
                    )}
                  >
                    {t.ch}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <SegmentedControl<TypingInputMode>
              label="Input mode"
              size="sm"
              className="w-44"
              value={inputMode}
              onChange={setInputMode}
              options={[
                {
                  value: "keyboard",
                  label: <Icon name="keyboard" size={15} />,
                  ariaLabel: "Keyboard",
                },
                {
                  value: "tiles",
                  label: <Icon name="grid" size={15} />,
                  ariaLabel: "Letter tiles",
                },
              ]}
            />
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                kbd="Tab"
                onPointerDown={(e) => e.preventDefault()}
                onClick={giveHint}
                disabled={!playing}
              >
                Hint
              </Button>
              <Button
                size="sm"
                variant="ghost"
                kbd="Esc"
                onPointerDown={(e) => e.preventDefault()}
                onClick={skip}
                disabled={!playing}
              >
                Skip
              </Button>
            </div>
          </div>
        </div>

        <CountdownOverlay run={arcade} />
        <PauseOverlay run={arcade} onQuit={() => arcade.end("quit")} />
      </main>
    </div>
  );
}

/** Mark the first unused tile carrying `ch` as used (keyboard input / hints while tiles are shown). */
function consumeTile(w: WordState, ch: string): number[] {
  const tile = w.tiles.find((t) => t.ch === ch && !w.used.includes(t.id));
  return tile ? [...w.used, tile.id] : w.used;
}

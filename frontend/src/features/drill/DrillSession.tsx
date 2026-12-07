import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LevelBadge, Button, Icon, PosBadge } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { createRng } from "@/lib/random";
import { synthSe } from "@/services/synthSe";
import type { Manifest, WordEntry } from "@/types";
import { drillOptions, launcherHref } from "../study/launch";
import { describeScope, scopeFromParams, type StudyScope } from "../study/scope";
import { SessionLoading, SessionTopBar, SessionUnavailable, StreakPill } from "../study/SessionChrome";
import { useStudyWords } from "../study/useStudyWords";
import { WordDetailDrawer } from "../study/WordDetail";
import { DrillResults, GREAT_ACCURACY, type DrillAnswer } from "./DrillResults";
import { buildDrill, ENRICHED_ONLY, supportsMode, type DrillMode, type DrillQuestion, type DrillType } from "./engine";

/** Correct answers flash, then auto-advance after this long. */
const CORRECT_ADVANCE_MS = 420;

const TYPE_LABEL: Record<DrillType, string> = { meaning: "Meaning", paraphrase: "Paraphrase", cloze: "Fill the blank" };
const MODE_LABEL: Record<DrillMode, string> = { mixed: "Mixed", ...TYPE_LABEL, cloze: "Cloze" };

export function DrillRoute({ params }: { params: URLSearchParams }) {
  const scope = scopeFromParams(params);
  const backHref = launcherHref("drill", params);
  if (!scope) return <SessionUnavailable title="Unknown study scope" description="That link doesn’t describe a set of words." backHref={backHref} />;
  const { type, n } = drillOptions(params);
  return <Loader scope={scope} mode={type} length={n} backHref={backHref} />;
}

function Loader({ scope, mode, length, backHref }: { scope: StudyScope; mode: DrillMode; length: number; backHref: string }) {
  const data = useStudyWords(scope);
  if (data.status === "loading") return <SessionLoading />;
  if (data.status === "error") {
    return <SessionUnavailable title="Couldn’t load these words" description={data.error.message} onRetry={data.retry} backHref={backHref} />;
  }
  const { targets: all, pool, manifest } = data.data;
  if (all.length === 0) {
    return <SessionUnavailable title="No words in this scope" description="Pick a different scope to drill." backHref={backHref} />;
  }
  // Paraphrase / Cloze draw only from enriched words; base entries stay in Meaning & Mixed.
  const targets = ENRICHED_ONLY.has(mode) ? all.filter((w) => supportsMode(w, mode)) : all;
  if (targets.length === 0) {
    return (
      <SessionUnavailable
        title={`No ${MODE_LABEL[mode]} questions here yet`}
        description={`${MODE_LABEL[mode]} questions need enriched words (paraphrases, collocations, examples). None of the ${all.length} words in this scope is enriched yet — try Meaning or Mixed.`}
        backHref={backHref}
      />
    );
  }
  return <Runner scope={scope} targets={targets} pool={pool} manifest={manifest} mode={mode} length={length} backHref={backHref} />;
}

interface Run {
  id: number;
  questions: DrillQuestion[];
  /** In-session retry of missed words */
  isRetry: boolean;
}

function Runner({
  scope,
  targets,
  pool,
  manifest,
  mode,
  length,
  backHref,
}: {
  scope: StudyScope;
  targets: WordEntry[];
  pool: WordEntry[];
  manifest: Manifest;
  mode: DrillMode;
  length: number;
  backHref: string;
}) {
  const build = useCallback(
    (words: readonly WordEntry[], n: number) => buildDrill(words, pool, mode, n > 0 ? n : words.length, createRng()),
    [pool, mode],
  );
  const [run, setRun] = useState<Run>(() => ({ id: 0, questions: build(targets, length), isRetry: false }));

  if (run.questions.length === 0) {
    return (
      <SessionUnavailable
        title="Not enough words for this drill"
        description="Each question needs three distinct wrong answers. Try a wider scope or a different question type."
        backHref={backHref}
      />
    );
  }
  return (
    <DrillSession
      key={run.id}
      run={run}
      scopeLabel={describeScope(scope, manifest)}
      modeLabel={MODE_LABEL[mode]}
      backHref={backHref}
      onPlayAgain={() => setRun((r) => ({ id: r.id + 1, questions: build(targets, length), isRetry: false }))}
      onRetryMissed={(missed) => setRun((r) => ({ id: r.id + 1, questions: build(missed, 0), isRetry: true }))}
    />
  );
}

type Phase = "answer" | "correct" | "wrong";

function DrillSession({
  run,
  scopeLabel,
  modeLabel,
  backHref,
  onPlayAgain,
  onRetryMissed,
}: {
  run: Run;
  scopeLabel: string;
  modeLabel: string;
  backHref: string;
  onPlayAgain: () => void;
  onRetryMissed: (words: WordEntry[]) => void;
}) {
  const { questions } = run;
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("answer");
  const [chosen, setChosen] = useState<number | null>(null);
  const [answers, setAnswers] = useState<DrillAnswer[]>([]);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [status, setStatus] = useState<"active" | "done" | "exited">("active");
  const [detail, setDetail] = useState<WordEntry | null>(null);
  const shownAt = useRef(performance.now());
  const timer = useRef<number | null>(null);

  const q = questions[index];

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const next = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (index + 1 >= questions.length) {
      setStatus("done");
      return;
    }
    setIndex(index + 1);
    setPhase("answer");
    setChosen(null);
    shownAt.current = performance.now();
  }, [index, questions.length]);

  const choose = useCallback(
    (i: number) => {
      if (!q || status !== "active") return;
      if (phase === "wrong") return next();
      if (phase !== "answer" || i < 0 || i >= q.options.length) return;
      const correct = i === q.answerIndex;
      setChosen(i);
      setAnswers((a) => [...a, { question: q, chosen: i, correct, ms: performance.now() - shownAt.current }]);
      if (correct) {
        synthSe.play("correct", { combo: streak });
        setStreak(streak + 1);
        setMaxStreak((m) => Math.max(m, streak + 1));
        setPhase("correct");
        timer.current = window.setTimeout(next, CORRECT_ADVANCE_MS);
      } else {
        synthSe.play("miss");
        setStreak(0);
        setPhase("wrong");
      }
    },
    [q, status, phase, streak, next],
  );

  // End-of-session cue (nothing is recorded).
  const cued = useRef(false);
  useEffect(() => {
    if (status !== "done" || cued.current) return;
    cued.current = true;
    const accuracy = answers.length ? (answers.filter((a) => a.correct).length / answers.length) * 100 : 0;
    synthSe.play(accuracy >= GREAT_ACCURACY ? "highScore" : "go");
  }, [status, answers]);

  const active = status === "active";
  useHotkeys(["1", "2", "3", "4"], (e) => choose(Number(e.key) - 1), { enabled: active });
  useHotkeys([" ", "Enter", "ArrowRight"], () => phase === "wrong" && next(), { enabled: active && phase === "wrong" });
  useHotkeys("d", () => q && phase === "wrong" && setDetail(q.word), { enabled: active && phase === "wrong" });
  useHotkeys("Escape", () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setStatus("exited");
  }, { enabled: active });

  const correctCount = useMemo(() => answers.filter((a) => a.correct).length, [answers]);

  if (status !== "active" || !q) {
    return (
      <>
        <DrillResults
          answers={answers}
          total={questions.length}
          exited={status === "exited"}
          maxStreak={maxStreak}
          scopeLabel={scopeLabel}
          isRetry={run.isRetry}
          onPlayAgain={onPlayAgain}
          onRetryMissed={onRetryMissed}
          backHref={backHref}
          onOpen={setDetail}
        />
        <WordDetailDrawer word={detail} onClose={() => setDetail(null)} />
      </>
    );
  }

  const answered = phase !== "answer";
  const answerText = q.options[q.answerIndex] ?? "";

  return (
    <div className="flex min-h-dvh flex-col">
      <SessionTopBar
        label={run.isRetry ? "Retry missed" : scopeLabel}
        sublabel={`Drill · ${modeLabel}`}
        progress={(index + (answered ? 1 : 0)) / questions.length}
        progressLabel={`Question ${index + 1} of ${questions.length}`}
        tone={streak >= 10 ? "fever" : "accent"}
        counter={
          <>
            {index + 1}
            <span className="text-fg-subtle">/{questions.length}</span>
          </>
        }
        extra={<StreakPill streak={streak} />}
        onExit={() => setStatus("exited")}
      />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4">
        {/* Prompt */}
        <section key={q.key + index} aria-live="polite" className="flex flex-1 animate-card-in flex-col items-center justify-center py-8 text-center">
          <span className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-1 text-2xs font-medium text-fg-muted">
            <Icon name={q.type === "cloze" ? "keyboard" : q.type === "paraphrase" ? "sparkle" : "layers"} size={12} />
            {TYPE_LABEL[q.type]}
          </span>

          {q.cloze ? (
            <>
              <p className="max-w-xl text-[clamp(1.25rem,4.5vw,1.75rem)] leading-snug font-medium text-balance text-fg">
                {q.cloze.before}
                <span
                  className={cn(
                    "mx-0.5 inline-block min-w-[4.5ch] border-b-2 px-1 text-center font-headword font-semibold transition-colors",
                    !answered && "border-accent text-transparent",
                    answered && "border-success text-success",
                  )}
                >
                  {answered ? q.cloze.removed : " "}
                </span>
                {q.cloze.after}
              </p>
              {(q.cloze.source === "collocation" || answered) && (
                <p lang="ja" className="mt-3 text-sm text-fg-muted animate-fade-in">
                  {q.cloze.ja}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="font-headword text-[clamp(2.25rem,9vw,3.5rem)] leading-[1.05] font-semibold text-fg">{q.word.word}</p>
              <div className="mt-3 flex gap-1.5">
                <PosBadge pos={q.word.primaryPos} />
                <LevelBadge band={q.word.band} />
              </div>
              <p className="mt-3 text-[13px] text-fg-subtle">{q.type === "meaning" ? "Choose the core meaning" : "Choose the closest academic paraphrase"}</p>
            </>
          )}

          {phase === "wrong" && (
            <div className="mt-6 w-full max-w-md animate-rise-in rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-left">
              <p className="flex items-center gap-2 text-sm font-medium text-fg">
                <Icon name="check" size={15} strokeWidth={2.5} className="text-success" />
                <span className={cn(q.type === "meaning" ? "" : "font-headword")} lang={q.type === "meaning" ? "ja" : undefined}>
                  {answerText}
                </span>
                {q.type !== "meaning" && (
                  <span lang="ja" className="text-fg-muted">
                    — {q.word.word} = {q.word.coreJa}
                  </span>
                )}
              </p>
              <p lang="ja" className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">
                {q.word.senses[0]?.nuanceJa}
              </p>
            </div>
          )}
        </section>

        {/* Options — thumb zone */}
        <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-10">
          <div role="group" aria-label="Answer options" className="grid gap-2.5 sm:grid-cols-2">
            {q.options.map((opt, i) => {
              const isAnswer = i === q.answerIndex;
              const isChosen = i === chosen;
              const state = !answered ? "idle" : isAnswer ? "correct" : isChosen ? "wrong" : "dim";
              return (
                <button
                  key={`${q.key}-${index}-${i}`}
                  type="button"
                  onClick={() => choose(i)}
                  aria-label={`${i + 1}: ${opt}${state === "correct" ? " (correct)" : state === "wrong" ? " (your answer, incorrect)" : ""}`}
                  className={cn(
                    "group relative flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left",
                    "transition-[background-color,border-color,opacity,transform] duration-150 active:scale-[0.98]",
                    state === "idle" && "border-line-strong bg-surface shadow-highlight hover:border-accent/60 hover:bg-surface-2",
                    state === "correct" && "border-success bg-success-soft",
                    state === "correct" && isChosen && "motion-safe:animate-flash-correct",
                    state === "wrong" && "border-danger bg-danger-soft motion-safe:animate-shake",
                    state === "dim" && "border-line bg-surface opacity-45",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-md border font-num text-xs",
                      state === "correct" ? "border-success bg-success text-fg-inverse" : state === "wrong" ? "border-danger bg-danger text-white" : "border-line-strong bg-surface-2 text-fg-muted",
                    )}
                  >
                    {state === "correct" ? <Icon name="check" size={13} strokeWidth={3} /> : state === "wrong" ? <Icon name="close" size={13} strokeWidth={3} /> : i + 1}
                  </span>
                  <span lang={q.type === "meaning" ? "ja" : undefined} className={cn("ja-label text-[15px] font-medium text-fg", q.type !== "meaning" && "font-headword")}>
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex min-h-10 items-center justify-center">
            {phase === "wrong" ? (
              <div className="flex gap-2 animate-fade-in">
                <Button variant="ghost" size="sm" icon="info" kbd="D" onClick={() => setDetail(q.word)}>
                  Details
                </Button>
                <Button variant="primary" iconRight="chevronRight" kbd="Space" onClick={next}>
                  Continue
                </Button>
              </div>
            ) : (
              <p className="pointer-coarse:hidden text-xs text-fg-subtle">
                Press <span className="font-num text-fg-muted">1–4</span> to answer · <span className="font-num text-fg-muted">Esc</span> to finish
              </p>
            )}
          </div>
          <p className="sr-only" aria-live="assertive">
            {phase === "correct" ? "Correct" : phase === "wrong" ? `Incorrect. The answer is ${answerText}` : ""}
          </p>
          <p className="sr-only">
            Score {correctCount} of {answers.length}
          </p>
        </div>
      </main>
      <WordDetailDrawer word={detail} onClose={() => setDetail(null)} />
    </div>
  );
}


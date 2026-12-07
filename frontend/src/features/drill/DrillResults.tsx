import { useMemo } from "react";
import { Button } from "@/components";
import { useHotkeys } from "@/lib/hotkeys";
import { navigate } from "@/lib/router";
import type { WordEntry } from "@/types";
import { NextRunButton } from "../study/NextRunButton";
import { RecapList } from "../study/RecapList";
import { formatClock, RecapPlaceholder, ResultsActions, ResultsHeader, StatGrid } from "../study/SessionChrome";
import { wordNote } from "../study/enrichment";
import type { DrillQuestion } from "./engine";

/** Accuracy that earns the celebratory "Strong drill" result. */
export const GREAT_ACCURACY = 80;

export interface DrillAnswer {
  question: DrillQuestion;
  chosen: number;
  correct: boolean;
  ms: number;
}

export function DrillResults({
  answers,
  total,
  exited,
  maxStreak,
  scopeLabel,
  isRetry,
  onPlayAgain,
  onRetryMissed,
  backHref,
  onOpen,
}: {
  answers: DrillAnswer[];
  total: number;
  exited: boolean;
  maxStreak: number;
  scopeLabel: string;
  isRetry: boolean;
  onPlayAgain: () => void;
  onRetryMissed: (words: WordEntry[]) => void;
  /** Launcher link that re-selects this mode, scope and options */
  backHref: string;
  onOpen: (w: WordEntry) => void;
}) {
  const correct = answers.filter((a) => a.correct).length;
  const accuracy = answers.length ? Math.round((correct / answers.length) * 100) : 0;
  const avgMs = answers.length ? answers.reduce((n, a) => n + a.ms, 0) / answers.length : 0;
  const missed = useMemo(() => answers.filter((a) => !a.correct), [answers]);
  const missedWords = useMemo(() => missed.map((a) => a.question.word), [missed]);
  const great = !exited && accuracy >= GREAT_ACCURACY;

  const primary = missedWords.length ? () => onRetryMissed(missedWords) : onPlayAgain;
  useHotkeys("Enter", primary, { ignoreOnControls: true });
  useHotkeys("r", onPlayAgain);
  useHotkeys("Escape", () => navigate(backHref));

  return (
    <div className="mx-auto max-w-xl space-y-8 px-4 pt-14 pb-32 sm:pt-20 sm:pb-16">
      <ResultsHeader
        icon={great ? "check" : "bolt"}
        tone={great ? "success" : "neutral"}
        title={exited ? "Drill ended" : accuracy === 100 ? "Perfect run" : great ? "Strong drill" : "Drill complete"}
        subtitle={
          <>
            {isRetry ? "Retry of missed words" : scopeLabel} — <span className="font-num text-fg">{correct}</span> of{" "}
            <span className="font-num">{answers.length}</span> correct
            {exited && answers.length < total && (
              <>
                {" "}
                (<span className="font-num">{total - answers.length}</span> skipped)
              </>
            )}
            .
          </>
        }
      />
      <StatGrid
        stats={[
          { label: "Accuracy", value: `${accuracy}%`, accent: true },
          { label: "Correct", value: `${correct}/${answers.length}` },
          { label: "Best streak", value: maxStreak },
          { label: "Avg time", value: avgMs ? `${(avgMs / 1000).toFixed(1)}s` : formatClock(0) },
        ]}
      />
      {missed.length > 0 ? (
        <RecapList
          title="Missed"
          words={missedWords}
          onOpen={onOpen}
          note={(w) => {
            const a = missed.find((m) => m.question.word.id === w.id);
            if (!a) return null;
            return (
              <>
                You chose <span className="text-danger">{a.question.options[a.chosen]}</span>
                {wordNote(w) && ` · ${wordNote(w)}`}
              </>
            );
          }}
        />
      ) : (
        answers.length > 0 && <RecapPlaceholder>No misses. Nothing to review — that’s the point.</RecapPlaceholder>
      )}
      <ResultsActions>
        <Button variant="primary" size="lg" icon="refresh" kbd="↵" onClick={primary} block className="sm:w-auto">
          {missedWords.length ? `Retry missed (${missedWords.length})` : "Play again"}
        </Button>
        <NextRunButton />
        {missedWords.length > 0 && (
          <Button size="lg" kbd="R" onClick={onPlayAgain}>
            New set
          </Button>
        )}
        <Button size="lg" variant="ghost" kbd="Esc" onClick={() => navigate(backHref)} className={missedWords.length ? "max-sm:hidden" : ""}>
          Done
        </Button>
      </ResultsActions>
    </div>
  );
}

import type { ReactNode } from "react";
import { Button } from "@/components";
import { useHotkeys } from "@/lib/hotkeys";
import { navigate } from "@/lib/router";
import type { WordEntry } from "@/types";
import { NextRunButton } from "../../study/NextRunButton";
import { RecapList } from "../../study/RecapList";
import { RecapPlaceholder, StatGrid } from "../../study/SessionChrome";
import type { ArcadeRun } from "./useArcadeRun";

export function ArcadeResults({
  run,
  title,
  subtitle,
  stats,
  missedWords,
  onPlayAgain,
  onRetryMissed,
  backHref,
  onOpen,
}: {
  run: ArcadeRun;
  title: string;
  subtitle: ReactNode;
  stats: { label: string; value: ReactNode; accent?: boolean }[];
  missedWords: WordEntry[];
  onPlayAgain: () => void;
  onRetryMissed: () => void;
  /** Launcher link that re-selects this mode, scope and options */
  backHref: string;
  onOpen: (w: WordEntry) => void;
}) {
  const hasMissed = missedWords.length > 0;
  useHotkeys("Enter", hasMissed ? onRetryMissed : onPlayAgain, {
    ignoreOnControls: true,
  });
  useHotkeys("r", onPlayAgain);
  useHotkeys(["s", "Escape"], () => navigate(backHref));
  const reason =
    run.endReason === "time"
      ? "Time!"
      : run.endReason === "lives"
        ? "Out of lives"
        : "Run ended";

  return (
    <div className="mx-auto max-w-xl space-y-7 px-4 pt-12 pb-36 sm:pt-16 sm:pb-16">
      <header className="flex animate-rise-in flex-col items-center text-center">
        <p className="text-[13px] font-medium text-accent-text">
          {title} · {reason}
        </p>
        <p className="mt-2 font-num text-[56px] leading-none font-bold tracking-tight text-fg">
          {run.stats.score.toLocaleString()}
        </p>
        <p className="mt-3 text-sm text-fg-subtle">{subtitle}</p>
      </header>

      <StatGrid stats={stats} />

      {hasMissed ? (
        <RecapList title="Mistake recap" words={missedWords} onOpen={onOpen} />
      ) : (
        <RecapPlaceholder>No mistakes this run — clean sheet.</RecapPlaceholder>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-2 sm:flex sm:justify-center">
          {hasMissed && (
            <Button
              variant="primary"
              size="lg"
              icon="refresh"
              kbd="↵"
              onClick={onRetryMissed}
              className="max-sm:col-span-2"
            >
              Retry missed words ({missedWords.length})
            </Button>
          )}
          <Button
            variant={hasMissed ? "secondary" : "primary"}
            size="lg"
            icon="bolt"
            kbd={hasMissed ? "R" : "↵"}
            onClick={onPlayAgain}
          >
            Play again
          </Button>
          <NextRunButton />
          <Button
            size="lg"
            variant="ghost"
            kbd="S"
            onClick={() => navigate(backHref)}
          >
            Change setup
          </Button>
        </div>
      </div>
    </div>
  );
}

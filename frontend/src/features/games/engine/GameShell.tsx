/** Route-level plumbing shared by every arcade game: scope → words → runs (play again / retry missed). */
import { useState, type ReactNode } from "react";
import type { Manifest, WordEntry } from "@/types";
import { SessionLoading, SessionUnavailable } from "../../study/SessionChrome";
import type { StudyScope } from "../../study/scope";
import { useStudyWords } from "../../study/useStudyWords";

export interface GameRun {
  id: number;
  words: WordEntry[];
  /** Retry-missed practice round (in-session only) */
  isRetry: boolean;
}

export interface GameRunProps {
  run: GameRun;
  pool: WordEntry[];
  manifest: Manifest;
  playAgain: () => void;
  retryMissed: (words: WordEntry[]) => void;
}

export interface Eligibility {
  /** Words the game can actually ask (e.g. Paraphrase Rush needs paraphrases) */
  test: (w: WordEntry) => boolean;
  /** Title + description when the scope has words but none qualify */
  title: string;
  describe: (scopeWords: number) => string;
}

export function GameLoader({
  scope,
  backHref,
  eligible,
  children,
}: {
  scope: StudyScope | null;
  backHref: string;
  eligible?: Eligibility | undefined;
  children: (p: GameRunProps) => ReactNode;
}) {
  if (!scope)
    return (
      <SessionUnavailable
        title="Unknown game scope"
        description="That link doesn’t describe a set of words."
        backHref={backHref}
      />
    );
  return (
    <Loaded scope={scope} backHref={backHref} eligible={eligible}>
      {children}
    </Loaded>
  );
}

function Loaded({
  scope,
  backHref,
  eligible,
  children,
}: {
  scope: StudyScope;
  backHref: string;
  eligible: Eligibility | undefined;
  children: (p: GameRunProps) => ReactNode;
}) {
  const data = useStudyWords(scope);
  if (data.status === "loading") return <SessionLoading />;
  if (data.status === "error")
    return (
      <SessionUnavailable
        title="Couldn’t load these words"
        description={data.error.message}
        onRetry={data.retry}
        backHref={backHref}
      />
    );
  if (data.data.targets.length === 0) {
    return (
      <SessionUnavailable
        title="No words in this scope"
        description="Pick a different scope."
        backHref={backHref}
      />
    );
  }
  const targets = eligible
    ? data.data.targets.filter(eligible.test)
    : data.data.targets;
  if (eligible && targets.length === 0) {
    return (
      <SessionUnavailable
        title={eligible.title}
        description={eligible.describe(data.data.targets.length)}
        backHref={backHref}
      />
    );
  }
  return (
    <Runs
      targets={targets}
      pool={data.data.pool}
      manifest={data.data.manifest}
    >
      {children}
    </Runs>
  );
}

function Runs({
  targets,
  pool,
  manifest,
  children,
}: {
  targets: WordEntry[];
  pool: WordEntry[];
  manifest: Manifest;
  children: (p: GameRunProps) => ReactNode;
}) {
  const [run, setRun] = useState<GameRun>({
    id: 0,
    words: targets,
    isRetry: false,
  });
  return (
    <>
      {children({
        run,
        pool,
        manifest,
        playAgain: () =>
          setRun((r) => ({ id: r.id + 1, words: targets, isRetry: false })),
        retryMissed: (words) =>
          setRun((r) => ({ id: r.id + 1, words, isRetry: true })),
      })}
    </>
  );
}

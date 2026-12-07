import { Button } from "@/components";
import { useHotkeys } from "@/lib/hotkeys";
import { navigate } from "@/lib/router";
import type { WordEntry } from "@/types";
import { formatClock, RecapPlaceholder, ResultsActions, ResultsHeader, StatGrid } from "../study/SessionChrome";
import { NextRunButton } from "../study/NextRunButton";
import { RecapList } from "../study/RecapList";
import { firstPassAccuracy, type FlashState } from "./engine";

export function FlashcardResults({
  state,
  words,
  byId,
  durationMs,
  scopeLabel,
  onAgain,
  onDrill,
  backHref,
  onOpen,
}: {
  state: FlashState;
  words: readonly WordEntry[];
  byId: ReadonlyMap<string, WordEntry>;
  durationMs: number;
  scopeLabel: string;
  onAgain: () => void;
  onDrill: () => void;
  /** Launcher link that re-selects this mode and scope */
  backHref: string;
  onOpen: (w: WordEntry) => void;
}) {
  const done = state.status === "done";
  const missed = state.missed.map((id) => byId.get(id)).filter((w): w is WordEntry => !!w);
  const accuracy = firstPassAccuracy(state);

  useHotkeys("Enter", onAgain, { ignoreOnControls: true });
  useHotkeys("r", onDrill);
  useHotkeys("Escape", () => navigate(backHref));

  return (
    <div className="mx-auto max-w-xl space-y-8 px-4 pt-14 pb-32 sm:pt-20 sm:pb-16">
      <ResultsHeader
        icon={done ? "check" : "layers"}
        tone={done ? "success" : "neutral"}
        title={done ? "Deck cleared" : "Session ended"}
        subtitle={
          done ? (
            <>
              {scopeLabel} — all <span className="font-num text-fg">{words.length}</span> words marked Known.
            </>
          ) : (
            <>
              <span className="font-num text-fg">{state.cleared}</span> of <span className="font-num">{state.deckSize}</span> cleared
              before you stopped. No backlog — pick it up any time.
            </>
          )
        }
      />
      <StatGrid
        stats={[
          { label: "Words", value: state.deckSize },
          { label: "First try", value: `${accuracy}%`, accent: true },
          { label: "Rounds", value: state.round },
          { label: "Time", value: formatClock(durationMs) },
        ]}
      />
      {missed.length > 0 ? (
        <RecapList title="Needed a retry" words={missed} onOpen={onOpen} />
      ) : (
        done && <RecapPlaceholder>Flawless — every word was Known on the first pass.</RecapPlaceholder>
      )}
      <ResultsActions>
        <Button variant="primary" size="lg" icon="refresh" kbd="↵" onClick={onAgain} block className="sm:w-auto">
          {done ? "Study again" : "Start over"}
        </Button>
        <NextRunButton />
        <Button size="lg" icon="bolt" kbd="R" onClick={onDrill}>
          Drill
        </Button>
        <Button size="lg" variant="ghost" kbd="Esc" onClick={() => navigate(backHref)} className="max-sm:hidden">
          Done
        </Button>
      </ResultsActions>
    </div>
  );
}

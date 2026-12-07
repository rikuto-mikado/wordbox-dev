import type { ReactNode } from "react";
import { Icon, IconButton } from "@/components";
import { cn } from "@/lib/cn";
import { toggleSound, usePrefs } from "@/services/prefs";
import { formatMultiplier, multiplierFor, tierProgress } from "./scoring";
import type { ArcadeRun } from "./useArcadeRun";

/** Score, multiplier, clock/lives, pause & mute (+ optional live metrics row). */
export function ArcadeHud({
  run,
  title,
  onExit,
  metrics,
}: {
  run: ArcadeRun;
  title: string;
  onExit: () => void;
  metrics?: ReactNode;
}) {
  const sound = usePrefs((p) => p.soundEnabled);
  const { stats, mode, fever } = run;
  const multiplier = multiplierFor(stats.combo);

  return (
    <header className="relative z-20 border-b border-line bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <IconButton icon="close" label="End run" onClick={onExit} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xs text-fg-subtle">{title}</p>
          <p
            key={stats.score}
            className="origin-left animate-score-pop font-num text-xl leading-tight font-semibold text-fg"
          >
            {stats.score.toLocaleString()}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-num text-[13px] font-semibold transition-colors",
              fever
                ? "fever-gradient text-accent-fg"
                : multiplier > 1
                  ? "bg-accent-soft text-accent-text"
                  : "bg-surface-2 text-fg-muted",
            )}
            aria-label={`Multiplier ${formatMultiplier(multiplier)}, combo ${stats.combo}`}
          >
            {fever && <Icon name="flame" size={12} strokeWidth={2.5} />}
            {formatMultiplier(multiplier)}
          </span>
          <span className="flex w-14 items-center gap-1" aria-hidden="true">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
              <span
                className={cn(
                  "block h-full origin-left rounded-full transition-transform duration-200",
                  fever ? "fever-gradient" : "bg-accent",
                )}
                style={{ transform: `scaleX(${tierProgress(stats.combo)})` }}
              />
            </span>
            <span className="font-num text-2xs text-fg-subtle">
              {stats.combo}
            </span>
          </span>
        </div>

        <div className="w-14 text-right">
          {mode.kind === "timed" ? (
            <span
              ref={run.hud.clock}
              className="clock-urgent font-num text-lg font-medium text-fg"
              aria-label="Time remaining"
            />
          ) : (
            <span
              className="inline-flex gap-0.5"
              aria-label={`${stats.lives} lives left`}
            >
              {Array.from({ length: mode.lives }, (_, i) => (
                <Icon
                  key={i}
                  name="heart"
                  size={15}
                  filled={i < (stats.lives ?? 0)}
                  className={
                    i < (stats.lives ?? 0) ? "text-accent" : "text-fg-subtle/50"
                  }
                />
              ))}
            </span>
          )}
        </div>
        <IconButton
          icon="pause"
          label="Pause"
          onClick={run.pause}
          disabled={run.phase !== "playing"}
        />
        <IconButton
          icon={sound ? "volume" : "volumeOff"}
          label={sound ? "Mute sound" : "Unmute sound"}
          aria-pressed={!sound}
          onClick={toggleSound}
        />
      </div>

      {/* Timer bar */}
      {mode.kind === "timed" && (
        <div className="h-0.5 bg-surface-3">
          <div
            ref={run.hud.timeBar}
            className={cn(
              "h-full origin-left",
              fever ? "fever-gradient" : "bg-accent",
            )}
          />
        </div>
      )}

      {metrics && (
        <div className="mx-auto hidden max-w-3xl justify-end px-4 py-1.5 sm:flex sm:px-6">{metrics}</div>
      )}
    </header>
  );
}

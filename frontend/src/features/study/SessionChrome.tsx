/** Layout pieces shared by Flashcard & Drill: in-session top bar, empty/error states, results. */
import type { ReactNode } from "react";
import { Button, EmptyState, Icon, IconButton, Meter, Skeleton, type IconName } from "@/components";
import { cn } from "@/lib/cn";
import { navigate } from "@/lib/router";
import { toggleSound, usePrefs } from "@/services/prefs";

// ---------------------------------------------------------------------------
// In-session
// ---------------------------------------------------------------------------

export function SessionTopBar({
  label,
  sublabel,
  progress,
  progressLabel,
  counter,
  onExit,
  tone = "accent",
  extra,
}: {
  label: string;
  sublabel?: ReactNode;
  progress: number;
  progressLabel: string;
  counter: ReactNode;
  onExit: () => void;
  tone?: "accent" | "success" | "fever";
  extra?: ReactNode;
}) {
  const sound = usePrefs((p) => p.soundEnabled);
  return (
    <header className="sticky top-0 z-20 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-3 sm:px-6">
        <IconButton icon="close" label="End session" shortcut="Esc" onClick={onExit} />
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[13px] font-medium text-fg">{label}</p>
          {sublabel && <p className="truncate text-2xs text-fg-subtle">{sublabel}</p>}
        </div>
        {extra}
        <span className="font-num text-[13px] text-fg-muted">{counter}</span>
        <IconButton
          icon={sound ? "volume" : "volumeOff"}
          label={sound ? "Mute sound" : "Unmute sound"}
          shortcut="M"
          aria-pressed={!sound}
          tooltipAlign="end"
          onClick={toggleSound}
        />
      </div>
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <Meter value={progress} label={progressLabel} tone={tone} size="xs" />
      </div>
    </header>
  );
}

export function SessionLoading() {
  return (
    <div aria-busy="true" aria-label="Preparing session" className="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-24">
      <Skeleton className="mx-auto h-4 w-32" />
      <Skeleton className="h-72 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </div>
    </div>
  );
}

export function SessionUnavailable({
  title,
  description,
  onRetry,
  backHref,
}: {
  title: string;
  description: ReactNode;
  onRetry?: (() => void) | undefined;
  backHref: string;
}) {
  return (
    <EmptyState
      className="py-28"
      tone={onRetry ? "danger" : "neutral"}
      icon={onRetry ? "alert" : "info"}
      title={title}
      description={description}
      action={
        <div className="flex gap-2">
          <Button icon="arrowLeft" onClick={() => navigate(backHref)}>
            Change scope
          </Button>
          {onRetry && (
            <Button variant="primary" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      }
    />
  );
}

export function StreakPill({ streak }: { streak: number }) {
  if (streak < 3) return null;
  return (
    <span
      key={streak}
      className={cn(
        "inline-flex animate-streak items-center gap-1 rounded-full px-2 py-0.5 font-num text-xs font-semibold",
        streak >= 10 ? "fever-gradient text-accent-fg" : "bg-highlight-2-soft text-highlight-2",
      )}
      aria-label={`${streak} in a row`}
    >
      <Icon name="flame" size={12} strokeWidth={2.25} />
      {streak}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export function ResultsHeader({ icon, tone, title, subtitle }: { icon: IconName; tone: "success" | "neutral"; title: string; subtitle: ReactNode }) {
  return (
    <header className="flex animate-rise-in flex-col items-center text-center">
      <span
        className={cn(
          "mb-5 grid size-16 place-items-center rounded-2xl",
          tone === "success"
            ? "bg-accent text-accent-fg shadow-[0_12px_40px_-10px_var(--wb-accent-glow)]"
            : "border border-line-strong bg-surface-2 text-fg-muted",
        )}
      >
        <Icon name={icon} size={28} strokeWidth={2.25} />
      </span>
      <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-fg sm:text-[32px]">{title}</h1>
      <p className="mt-2 text-[15px] text-fg-muted">{subtitle}</p>
    </header>
  );
}

export function StatGrid({ stats }: { stats: { label: string; value: ReactNode; accent?: boolean }[] }) {
  return (
    <dl
      className="grid animate-rise-in gap-px overflow-hidden rounded-xl border border-line bg-line [animation-delay:60ms]"
      style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
    >
      {stats.map((s) => (
        <div key={s.label} className="bg-surface px-3 py-3.5 text-center sm:px-4">
          <dt className="text-2xs text-fg-muted sm:text-xs">{s.label}</dt>
          <dd className={cn("mt-1 font-num text-xl font-medium", s.accent ? "text-accent-text" : "text-fg")}>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ResultsActions({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
      <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto] gap-2 sm:flex sm:justify-center">{children}</div>
    </div>
  );
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function RecapPlaceholder({ children }: { children: ReactNode }) {
  return (
    <p className="animate-rise-in rounded-xl border border-dashed border-line-strong px-5 py-5 text-center text-sm text-fg-muted [animation-delay:120ms]">
      {children}
    </p>
  );
}

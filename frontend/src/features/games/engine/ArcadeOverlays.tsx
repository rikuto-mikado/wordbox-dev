import { Button } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import type { ArcadeRun } from "./useArcadeRun";

/** FEVER edge glow + miss edge-flash. Purely decorative; pointer-events off. */
export function ArcadeAtmosphere({ run }: { run: ArcadeRun }) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-30">
      <div
        className={cn(
          "arcade-fever-glow absolute inset-0 transition-opacity duration-500",
          run.fever
            ? "motion-safe:animate-fever-pulse opacity-100"
            : "opacity-0",
        )}
      />
      {run.missFlash > 0 && (
        <div
          key={run.missFlash}
          className="arcade-miss-flash absolute inset-0 animate-edge-flash"
        />
      )}
    </div>
  );
}

export function CountdownOverlay({ run }: { run: ArcadeRun }) {
  if (run.phase !== "countdown") return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 grid place-items-center"
      aria-live="assertive"
    >
      <span
        key={run.countdown}
        className="animate-countdown font-num text-[96px] font-bold text-accent drop-shadow-[0_8px_40px_var(--wb-accent-glow)]"
      >
        {run.countdown || "GO"}
      </span>
    </div>
  );
}

export function PauseOverlay({
  run,
  onQuit,
  resumeHint = "Space",
}: {
  run: ArcadeRun;
  onQuit: () => void;
  resumeHint?: string;
}) {
  const paused = run.phase === "paused";
  useHotkeys([" ", "Enter"], run.resume, { enabled: paused });
  if (!paused) return null;
  return (
    <div className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-bg/80 backdrop-blur-md">
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="text-2xl font-semibold tracking-tight text-fg">Paused</p>
        <p className="text-sm text-fg-muted">
          The clock is stopped. Take a breath.
        </p>
        <div className="flex gap-2">
          <Button
            variant="primary"
            size="lg"
            kbd={resumeHint}
            onClick={run.resume}
            data-autofocus
          >
            Resume
          </Button>
          <Button size="lg" onClick={onQuit}>
            End run
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Small burst of particles + a floating score popup at a point (percent coordinates). */
export function HitBurst({
  x,
  y,
  label,
  fast,
}: {
  x: string;
  y: string;
  label: string;
  fast: boolean;
}) {
  const parts = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { dx: `${Math.cos(a) * 46}px`, dy: `${Math.sin(a) * 34}px` };
  });
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-20"
      style={{ left: x, top: y }}
    >
      {parts.map((p, i) => (
        <span
          key={i}
          className={cn(
            "arcade-particle absolute size-1.5 animate-particle rounded-full",
            i % 2 ? "bg-highlight-2" : "bg-accent",
          )}
          style={{ "--dx": p.dx, "--dy": p.dy } as React.CSSProperties}
        />
      ))}
      <span className="absolute -top-2 left-0 flex animate-float-up flex-col items-center whitespace-nowrap">
        {fast && (
          <span className="rounded bg-highlight-2 px-1.5 text-2xs font-bold tracking-wider text-accent-fg">
            FAST
          </span>
        )}
        <span className="font-num text-lg font-bold text-accent-text drop-shadow">
          {label}
        </span>
      </span>
    </div>
  );
}

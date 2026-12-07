/** Run modes: timed sprints (60/120/180/custom seconds) or Endless with 3 lives. */

export type RunMode = { kind: "timed"; durationSec: number } | { kind: "endless"; lives: number };

export const PRESET_DURATIONS = [60, 120, 180] as const;
export const DEFAULT_DURATION_SEC = 60;
export const CUSTOM_MIN_SEC = 30;
export const CUSTOM_MAX_SEC = 600;
export const ENDLESS_LIVES = 3;

export const PRESET_LABEL: Record<number, string> = {
  60: "Sprint",
  120: "Standard",
  180: "Endurance",
};

/** `sec` URL param: 0 = Endless, 30–600 = seconds; anything else falls back to a 60s sprint. */
export function parseRunMode(raw: string | null): RunMode {
  const n = raw === null || raw === "" ? DEFAULT_DURATION_SEC : Number(raw);
  if (n === 0) return { kind: "endless", lives: ENDLESS_LIVES };
  if (Number.isInteger(n) && n >= CUSTOM_MIN_SEC && n <= CUSTOM_MAX_SEC) return { kind: "timed", durationSec: n };
  return { kind: "timed", durationSec: DEFAULT_DURATION_SEC };
}

export function runModeParam(mode: RunMode): number {
  return mode.kind === "endless" ? 0 : mode.durationSec;
}

export function describeRunMode(mode: RunMode): string {
  if (mode.kind === "endless") return `Endless · ${mode.lives} lives`;
  const preset = PRESET_LABEL[mode.durationSec];
  const t = mode.durationSec % 60 === 0 ? `${mode.durationSec / 60} min` : `${mode.durationSec}s`;
  return preset ? `${preset} · ${t}` : `Custom · ${t}`;
}

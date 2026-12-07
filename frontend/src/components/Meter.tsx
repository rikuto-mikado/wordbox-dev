import { cn } from "@/lib/cn";

export interface MeterProps {
  /** 0..1 */
  value: number;
  label: string;
  tone?: "accent" | "success" | "fever";
  size?: "xs" | "sm";
  className?: string;
}

/** Determinate progress bar. Animates with transform (compositor-only). */
export function Meter({ value, label, tone = "accent", size = "sm", className }: MeterProps) {
  const v = Math.min(1, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn("relative overflow-hidden rounded-full bg-surface-3", size === "xs" ? "h-1" : "h-1.5", className)}
    >
      <div
        className={cn(
          "h-full w-full origin-left rounded-full transition-transform duration-500 ease-out-expo",
          tone === "accent" && "bg-accent",
          tone === "success" && "bg-success",
          tone === "fever" && "fever-gradient",
        )}
        style={{ transform: `scaleX(${v})` }}
      />
    </div>
  );
}

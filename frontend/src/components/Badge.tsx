import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatLevel, POS_LABEL } from "@/lib/format";
import type { Band, PartOfSpeech } from "@/types";

export type BadgeTone = "neutral" | "accent" | "success" | "danger" | "warning";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-fg-muted border-line",
  accent: "bg-accent-soft text-accent-text border-transparent",
  success: "bg-success-soft text-success border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
  warning: "bg-warning-soft text-warning border-transparent",
};

export interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  title?: string;
}

export function Badge({ children, tone = "neutral", className, title }: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-[5px] border px-1.5 text-2xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const BAND_DOT: Record<Band, string> = { 6: "bg-band-6", 7: "bg-band-7", 8: "bg-band-8" };
const BAND_TEXT: Record<Band, string> = { 6: "text-band-6", 7: "text-band-7", 8: "text-band-8" };

/** Difficulty level (B2 / C1 / C2). Colour is always paired with the label (never colour alone). */
export function LevelBadge({ band, className }: { band: Band; className?: string }) {
  return (
    <Badge className={cn("font-num", BAND_TEXT[band], className)} title={`Level ${formatLevel(band)}`}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", BAND_DOT[band])} />
      <span className="sr-only">Level </span>
      {formatLevel(band)}
    </Badge>
  );
}

export function PosBadge({ pos, className }: { pos: PartOfSpeech; className?: string }) {
  return (
    <Badge className={cn("w-9 justify-center font-num tracking-tight", className)} title={POS_LABEL[pos].ja}>
      {POS_LABEL[pos].short}
    </Badge>
  );
}

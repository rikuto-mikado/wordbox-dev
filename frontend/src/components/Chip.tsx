import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  selected: boolean;
  children: ReactNode;
  /** Secondary text (e.g. a count) rendered at the trailing edge. */
  meta?: ReactNode;
}

/** Toggleable selection pill (aria-pressed). */
export function Chip({ selected, children, meta, className, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-9 items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left text-[13px] font-medium",
        "transition-[background-color,border-color,color,box-shadow] duration-150",
        "disabled:pointer-events-none disabled:opacity-35",
        selected
          ? "border-accent/60 bg-accent-soft text-fg shadow-[0_0_0_1px_var(--wb-accent-soft)]"
          : "border-line bg-surface-2/60 text-fg-muted hover:border-line-strong hover:text-fg active:bg-surface-3",
        className,
      )}
      {...rest}
    >
      <span className="min-w-0">{children}</span>
      {meta !== undefined && <span className={cn("font-num text-2xs", selected ? "text-accent-text" : "text-fg-subtle")}>{meta}</span>}
    </button>
  );
}

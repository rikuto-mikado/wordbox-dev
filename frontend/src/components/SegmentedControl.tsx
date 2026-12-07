import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

export interface SegmentOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  /** Accessible label when `label` is not plain text. */
  ariaLabel?: string;
}

export interface SegmentedControlProps<T extends string | number> {
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  /** Accessible group name. */
  label: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Radio-group semantics with roving tabindex: Tab enters once, arrow keys move
 * and select (WAI-ARIA radio pattern). The selection indicator slides.
 */
export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    e.stopPropagation();
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : (activeIndex + delta + options.length) % options.length;
    const opt = options[next];
    if (!opt) return;
    onChange(opt.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        "relative grid rounded-lg border border-line bg-surface-2 p-0.5",
        // Phones get a 44px row whatever the size, so every segment is a comfortable thumb target.
        size === "lg" ? "h-11 rounded-xl p-1" : size === "md" ? "h-9 max-sm:h-11" : "h-8 max-sm:h-11",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute border border-line-strong bg-surface shadow-sm transition-transform duration-250 ease-out-expo",
          size === "lg" ? "top-1 bottom-1 left-1 rounded-lg" : "top-0.5 bottom-0.5 left-0.5 rounded-md",
        )}
        style={{
          width: `calc((100% - ${size === "lg" ? 8 : 4}px) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((opt, i) => {
        const selected = i === activeIndex;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={opt.ariaLabel}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative z-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 font-medium whitespace-nowrap max-sm:min-w-11",
              // Hit area spans the control's padding and border, so a tap on the rim still selects.
              "before:absolute before:inset-x-0 before:-inset-y-[3px] before:content-['']",
              "transition-colors duration-150",
              size === "lg" ? "rounded-lg text-sm" : size === "md" ? "text-[13px]" : "text-xs max-sm:text-[13px]",
              selected ? "text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

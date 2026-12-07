/**
 * Tactile mode cards, grouped into Core Study and Arcade.
 * One radiogroup over all seven modes (roving tabindex; arrows move and select),
 * mirroring the global 1–7 shortcuts shown on each card.
 */
import { memo, useRef, type KeyboardEvent } from "react";
import { Icon, Kbd } from "@/components";
import { cn } from "@/lib/cn";
import { MODE_IDS, type ModeId } from "@/lib/modes";
import { CARD_BASE, CARD_SELECTED } from "./cardStyles";
import { MODE_GROUPS, MODE_META } from "./modeMeta";

/**
 * Core Study: a pair side by side, stacked into the first column on desktop.
 * Arcade: a roomy wrapping grid (2 → 3 columns) that grows naturally with new modes.
 */
const GROUP_GRID: Record<string, string> = {
  study: "grid-cols-2 lg:grid-cols-1",
  arcade: "grid-cols-2 lg:grid-cols-3",
};

export const ModeCards = memo(function ModeCards({ value, onChange }: { value: ModeId; onChange: (mode: ModeId) => void }) {
  const refs = useRef(new Map<ModeId, HTMLButtonElement>());

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = MODE_IDS.indexOf(value);
    const n = MODE_IDS.length;
    let next: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else return;
    e.preventDefault();
    e.stopPropagation();
    const m = MODE_IDS[next];
    if (!m) return;
    onChange(m);
    refs.current.get(m)?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Mode"
      onKeyDown={onKeyDown}
      className="grid gap-x-3 gap-y-5 lg:grid-cols-4"
    >
      {MODE_GROUPS.map((group) => (
        <div
          key={group.id}
          role="group"
          aria-label={group.label}
          className={cn("flex min-w-0 flex-col gap-2", group.id === "arcade" && "lg:col-span-3")}
        >
          <p aria-hidden="true" className="flex items-center gap-2 px-0.5 text-2xs font-semibold tracking-[0.14em] text-fg-subtle uppercase">
            <Icon name={group.id === "study" ? "layers" : "flame"} size={12} className={group.id === "arcade" ? "text-highlight-2" : undefined} />
            {group.label}
          </p>
          <div className={cn("grid flex-1 auto-rows-fr gap-2.5 sm:gap-3", GROUP_GRID[group.id])}>
            {group.modes.map((m) => (
              <ModeCard
                key={m}
                mode={m}
                index={MODE_IDS.indexOf(m)}
                selected={m === value}
                onSelect={onChange}
                buttonRef={(el) => {
                  if (el) refs.current.set(m, el);
                  else refs.current.delete(m);
                }}
              />
            ))}
            {/* 2- and 3-column grids both leave exactly one spare slot when n ≡ 5 (mod 6): fill it. */}
            {group.id === "arcade" && group.modes.length % 6 === 5 && <ShortcutTile />}
          </div>
        </div>
      ))}
    </div>
  );
});

function ModeCard({
  mode,
  index,
  selected,
  onSelect,
  buttonRef,
}: {
  mode: ModeId;
  index: number;
  selected: boolean;
  onSelect: (m: ModeId) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}) {
  const meta = MODE_META[mode];
  const arcade = meta.group === "arcade";
  return (
    <button
      ref={buttonRef}
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={meta.label}
      aria-keyshortcuts={String(index + 1)}
      tabIndex={selected ? 0 : -1}
      title={meta.blurb}
      onClick={() => onSelect(mode)}
      className={cn(
        CARD_BASE,
        "group flex min-w-0 flex-col gap-2.5 overflow-hidden p-3 text-left sm:p-4",
        selected
          ? CARD_SELECTED
          : "border-line bg-surface shadow-sm hover:border-line-strong hover:shadow-[var(--wb-shadow-md),0_10px_30px_-18px_var(--wb-accent-glow)] active:bg-surface-2 active:shadow-sm",
      )}
    >
      {/* Soft corner glow on the active card */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -top-10 -right-10 size-28 rounded-full bg-accent/25 blur-2xl transition-opacity duration-300",
          selected ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="relative flex items-center justify-between">
        <span
          className={cn(
            "grid size-8 place-items-center rounded-lg transition-colors duration-200 sm:size-9",
            selected
              ? "bg-accent text-accent-fg shadow-[0_4px_14px_-4px_var(--wb-accent-glow)]"
              : cn("bg-surface-2 group-hover:bg-surface-3", arcade ? "text-highlight-2" : "text-fg-muted group-hover:text-fg"),
          )}
        >
          <Icon name={meta.icon} size={17} />
        </span>
        <Kbd className={cn(selected && "border-accent/50 text-accent-text")}>{index + 1}</Kbd>
      </span>
      <span className="relative min-w-0">
        <span className={"block truncate text-sm font-semibold tracking-tight text-fg sm:text-[15px]"}>
          {meta.label}
        </span>
        <span className={cn("mt-0.5 line-clamp-2 text-xs leading-snug", selected ? "text-fg-muted" : "text-fg-subtle")}>
          {meta.tagline}
        </span>
      </span>
    </button>
  );
}

/** Fills the grid's spare sixth slot with a quiet how-to (keys on desktop, taps on touch). */
function ShortcutTile() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-3 text-xs leading-snug text-fg-subtle"
    >
      <span className="pointer-coarse:hidden flex flex-wrap items-center gap-1.5">
        <Kbd>1</Kbd>–<Kbd>7</Kbd> mode · <Kbd>U</Kbd> unit · <Kbd>↵</Kbd> start
      </span>
      <span className="pointer-fine:hidden">Tap a mode, pick a scope, then START.</span>
      <span>Every run starts fresh — nothing to keep up with.</span>
    </div>
  );
}

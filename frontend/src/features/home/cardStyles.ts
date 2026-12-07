/**
 * Shared interaction states for launcher cards (mode, section, band).
 *
 * Zero-jitter rules: the border is 1px in every state (selection adds an outer
 * ring via box-shadow), nothing translates or scales on hover/press, and font
 * weight never changes — so neither the card nor its neighbours ever move.
 */
export const CARD_BASE =
  "relative rounded-xl border transition-[background-color,border-color,box-shadow,color] duration-200 ease-out-quint";

export const CARD_IDLE =
  "border-line bg-surface-2/50 hover:border-line-strong hover:bg-surface-2 hover:shadow-md active:bg-surface-3 active:shadow-sm";

export const CARD_SELECTED =
  "border-accent bg-accent-soft shadow-[0_0_0_1px_var(--wb-accent),0_14px_36px_-16px_var(--wb-accent-glow)]";

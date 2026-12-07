/**
 * Keyboard shortcut layer.
 *
 * - Global shortcuts never fire while the user is typing in an editable
 *   element (input, textarea, select, contenteditable) — this keeps typing
 *   games and text fields fully isolated.
 * - While a modal layer (dialog/sheet) is open, only shortcuts registered with
 *   `layer: "modal"` fire, so background screens can't be driven blind.
 */
import { useEffect, useRef } from "react";

let modalDepth = 0;

/** Called by modal surfaces on open/close. */
export function pushModalLayer(): () => void {
  modalDepth++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    modalDepth = Math.max(0, modalDepth - 1);
  };
}

export function isModalOpen(): boolean {
  return modalDepth > 0;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file"].includes(type);
  }
  return false;
}

export interface HotkeyOptions {
  enabled?: boolean;
  /** "global" (default) is suppressed while a modal is open; "modal" only fires inside one. */
  layer?: "global" | "modal";
  /** Allow auto-repeat while the key is held (default false). */
  repeat?: boolean;
  preventDefault?: boolean;
  /** Skip when focus sits on a button/link/radio so Enter/Space keep activating that control. */
  ignoreOnControls?: boolean;
}

/**
 * Bind one or more keys (KeyboardEvent.key values, case-insensitive for letters).
 * Shortcuts with Ctrl/Meta/Alt held are ignored so browser/OS shortcuts keep working.
 */
export function useHotkeys(keys: string | readonly string[], handler: (e: KeyboardEvent) => void, options: HotkeyOptions = {}): void {
  const { enabled = true, layer = "global", repeat = false, preventDefault = true, ignoreOnControls = false } = options;
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  const keyList = (typeof keys === "string" ? [keys] : keys).map((k) => (k.length === 1 ? k.toLowerCase() : k));
  const keySig = keyList.join("|");

  useEffect(() => {
    if (!enabled) return;
    const wanted = new Set(keySig.split("|"));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!repeat && e.repeat) return;
      if (isEditableTarget(e.target)) return;
      if (layer === "global" && isModalOpen()) return;
      if (layer === "modal" && !isModalOpen()) return;
      if (ignoreOnControls && e.target instanceof Element && e.target.closest('button, a[href], [role="radio"], [role="switch"]')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!wanted.has(key)) return;
      if (preventDefault) e.preventDefault();
      handlerRef.current(e);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, keySig, layer, repeat, preventDefault, ignoreOnControls]);
}

/**
 * The only state Lexflare persists: two trivial UI toggles (theme, sound).
 *
 * Each lives under its own tiny localStorage key holding a plain string, so
 * there is no JSON to deserialise and nothing to migrate. Any unknown value
 * falls back to the default. Study progress, scores and bookmarks are never
 * stored — see docs/SPEC.md §6.
 */
import { useSyncExternalStore } from "react";
import { synthSe } from "./synthSe";

export type ThemePreference = "dark" | "light";

export interface UiPrefs {
  theme: ThemePreference;
  soundEnabled: boolean;
}

/** Read verbatim by the pre-paint script in index.html — keep both in sync. */
export const THEME_KEY = "wordbox:theme";
export const SOUND_KEY = "wordbox:sound";

export const DEFAULT_PREFS: UiPrefs = { theme: "dark", soundEnabled: true };

export function parseTheme(raw: string | null): ThemePreference {
  return raw === "light" ? "light" : "dark";
}

export function parseSound(raw: string | null): boolean {
  return raw !== "off";
}

/** Minimal slice of the Storage API, so tests can pass a fake. */
export type PrefsStorage = Pick<Storage, "getItem" | "setItem">;

export interface PrefsStore {
  get(): UiPrefs;
  subscribe(listener: () => void): () => void;
  setTheme(theme: ThemePreference): void;
  setSoundEnabled(enabled: boolean): void;
  /** Re-read storage (another tab changed a key). */
  reload(): void;
}

export function createPrefsStore(storage: PrefsStorage | null): PrefsStore {
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string) => {
    try {
      storage?.setItem(key, value);
    } catch {
      // Storage full or revoked: the toggle still works for this page lifetime.
    }
  };
  const load = (): UiPrefs => ({ theme: parseTheme(read(THEME_KEY)), soundEnabled: parseSound(read(SOUND_KEY)) });

  let state = load();
  const listeners = new Set<() => void>();
  const set = (next: UiPrefs) => {
    if (next.theme === state.theme && next.soundEnabled === state.soundEnabled) return;
    state = next;
    listeners.forEach((l) => l());
  };

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setTheme(theme) {
      write(THEME_KEY, theme);
      set({ ...state, theme });
    },
    setSoundEnabled(soundEnabled) {
      write(SOUND_KEY, soundEnabled ? "on" : "off");
      set({ ...state, soundEnabled });
    },
    reload: () => set(load()),
  };
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const prefs: PrefsStore = createPrefsStore(browserStorage());

if (typeof window !== "undefined") {
  // Cross-tab sync: flipping the theme in one tab updates the others.
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === THEME_KEY || e.key === SOUND_KEY) prefs.reload();
  });
}

/** Subscribe to one preference. Selectors must return primitives. */
export function usePrefs<T>(selector: (p: UiPrefs) => T): T {
  return useSyncExternalStore(
    prefs.subscribe,
    () => selector(prefs.get()),
    () => selector(DEFAULT_PREFS),
  );
}

export function toggleSound(): void {
  const next = !prefs.get().soundEnabled;
  prefs.setSoundEnabled(next);
  if (next) {
    synthSe.setEnabled(true);
    synthSe.play("toggle");
  }
}

export function toggleTheme(): void {
  prefs.setTheme(prefs.get().theme === "dark" ? "light" : "dark");
  synthSe.play("tap");
}

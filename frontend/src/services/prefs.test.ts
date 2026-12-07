import { describe, expect, it } from "vitest";
import { createPrefsStore, DEFAULT_PREFS, parseSound, parseTheme, SOUND_KEY, THEME_KEY, type PrefsStorage } from "./prefs";

function fakeStorage(initial: Record<string, string> = {}): PrefsStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("ui prefs", () => {
  it("parses only known values and falls back to defaults", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme('{"theme":"light"}')).toBe("dark");
    expect(parseTheme(null)).toBe("dark");
    expect(parseSound("off")).toBe(false);
    expect(parseSound("on")).toBe(true);
    expect(parseSound("garbage")).toBe(true);
    expect(parseSound(null)).toBe(true);
  });

  it("defaults with empty or unavailable storage", () => {
    expect(createPrefsStore(fakeStorage()).get()).toEqual(DEFAULT_PREFS);
    expect(createPrefsStore(null).get()).toEqual(DEFAULT_PREFS);
  });

  it("persists each toggle under its own key and notifies once per change", () => {
    const storage = fakeStorage();
    const store = createPrefsStore(storage);
    let calls = 0;
    store.subscribe(() => calls++);
    store.setTheme("light");
    store.setTheme("light");
    store.setSoundEnabled(false);
    expect(storage.data.get(THEME_KEY)).toBe("light");
    expect(storage.data.get(SOUND_KEY)).toBe("off");
    expect(store.get()).toEqual({ theme: "light", soundEnabled: false });
    expect(calls).toBe(2);
    expect(createPrefsStore(storage).get()).toEqual({ theme: "light", soundEnabled: false });
  });

  it("survives storage that throws", () => {
    const hostile: PrefsStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    const store = createPrefsStore(hostile);
    expect(store.get()).toEqual(DEFAULT_PREFS);
    store.setTheme("light");
    expect(store.get().theme).toBe("light");
  });

  it("reloads values written by another tab", () => {
    const storage = fakeStorage();
    const store = createPrefsStore(storage);
    storage.data.set(THEME_KEY, "light");
    store.reload();
    expect(store.get().theme).toBe("light");
  });
});

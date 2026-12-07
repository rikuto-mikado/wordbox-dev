import type { ThemePreference } from "@/services/prefs";

const THEME_COLORS: Record<ThemePreference, string> = { dark: "#09090b", light: "#f8f8fa" };

/** Apply theme to <html> and the browser UI chrome. Transitions are suppressed for one frame to avoid a colour sweep. */
export function applyTheme(theme: ThemePreference): void {
  const root = document.documentElement;
  if (root.dataset["theme"] === theme) return;
  root.classList.add("wb-theme-switching");
  root.dataset["theme"] = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("wb-theme-switching")));
}

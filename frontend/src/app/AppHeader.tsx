import { IconButton } from "@/components";
import { hrefFor } from "@/lib/router";
import { toggleSound, toggleTheme, usePrefs } from "@/services/prefs";
import { InstallButton } from "./InstallButton";
import { Logo } from "./Logo";

/** Minimal top bar: Lexflare logo left; install (when available), sound and theme right — nothing else. */
export function AppHeader() {
  const theme = usePrefs((p) => p.theme);
  const sound = usePrefs((p) => p.soundEnabled);

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-line bg-bg/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <a
          href={hrefFor("/")}
          className="-ml-1.5 flex min-h-11 items-center gap-2.5 rounded-lg px-1.5 py-1 text-fg sm:min-h-0 transition-opacity hover:opacity-80"
          aria-label="Lexflare home"
        >
          <Logo />
          <span className="text-[15px] font-semibold tracking-tight">Lexflare</span>
        </a>
        <nav aria-label="Tools" className="relative flex items-center gap-1">
          <InstallButton />
          <IconButton
            icon={sound ? "volume" : "volumeOff"}
            label={sound ? "Mute sound" : "Unmute sound"}
            shortcut="M"
            aria-pressed={!sound}
            onClick={toggleSound}
          />
          <IconButton
            icon={theme === "dark" ? "sun" : "moon"}
            label={theme === "dark" ? "Light theme" : "Dark theme"}
            shortcut="T"
            tooltipAlign="end"
            onClick={toggleTheme}
          />
        </nav>
      </div>
    </header>
  );
}

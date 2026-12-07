import { useEffect } from "react";
import { Button, EmptyState, ErrorBoundary } from "@/components";
import { DrillRoute } from "@/features/drill/DrillSession";
import { FlashcardRoute } from "@/features/flashcard/FlashcardSession";
import { BeatDropRoute } from "@/features/games/beat-drop/BeatDrop";
import { BlitzRoute } from "@/features/games/blitz/Blitz";
import { ChainLinkRoute } from "@/features/games/chain-link/ChainLink";
import { MatchGridRoute } from "@/features/games/match-grid/MatchGrid";
import { TypeRushRoute } from "@/features/games/type-rush/TypeRush";
import { HomeView } from "@/features/home/HomeView";
import { useHotkeys } from "@/lib/hotkeys";
import { navigate, parseRoute, useLocation } from "@/lib/router";
import { applyTheme } from "@/lib/theme";
import { toggleSound, toggleTheme, usePrefs } from "@/services/prefs";
import { synthSe } from "@/services/synthSe";
import { AppFooter } from "./AppFooter";
import { AppHeader } from "./AppHeader";

export function App() {
  const path = useLocation();
  const route = parseRoute(path);
  const theme = usePrefs((p) => p.theme);
  const soundEnabled = usePrefs((p) => p.soundEnabled);
  // Launcher edits rewrite the home URL in place; only real screen changes should reset scroll/errors.
  const screenKey = route.name === "play" ? path : route.name;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  useEffect(() => {
    synthSe.setEnabled(soundEnabled);
  }, [soundEnabled]);
  useEffect(() => {
    // Block body on purpose: scrollTo() returns a Promise in newer browsers, which React would treat as a cleanup.
    window.scrollTo({ top: 0 });
  }, [screenKey]);

  useHotkeys("m", toggleSound);
  useHotkeys("t", toggleTheme);

  if (route.name === "play") {
    // Sessions are full-screen: no header competing for attention. Keyed by URL so a new launch starts fresh.
    return (
      <div className="min-h-dvh">
        <ErrorBoundary resetKey={screenKey}>
          {route.mode === "flashcard" && <FlashcardRoute key={path} params={route.params} />}
          {route.mode === "drill" && <DrillRoute key={path} params={route.params} />}
          {route.mode === "beat-drop" && <BeatDropRoute key={path} params={route.params} />}
          {route.mode === "type-rush" && <TypeRushRoute key={path} params={route.params} />}
          {route.mode === "blitz" && <BlitzRoute key={path} params={route.params} />}
          {route.mode === "match-grid" && <MatchGridRoute key={path} params={route.params} />}
          {route.mode === "chain-link" && <ChainLinkRoute key={path} params={route.params} />}
        </ErrorBoundary>
      </div>
    );
  }

  // Natural document scroll: the header and the launch bar are sticky — never a fixed-viewport trap.
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="sr-only z-50 rounded-md bg-accent px-3 py-2 text-sm text-accent-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <AppHeader />

      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
        <ErrorBoundary resetKey={screenKey}>
          {route.name === "home" && <HomeView params={route.params} />}
          {route.name === "not-found" && (
            <EmptyState
              className="my-auto py-16"
              icon="info"
              title="Nothing here"
              description={
                <>
                  <span className="font-num">{route.path}</span> isn’t a page in Lexflare.
                </>
              }
              action={
                <Button variant="primary" icon="arrowLeft" onClick={() => navigate("/")}>
                  Back home
                </Button>
              }
            />
          )}
        </ErrorBoundary>
      </main>
      <AppFooter />

    </div>
  );
}

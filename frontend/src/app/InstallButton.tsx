import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Icon, IconButton } from "@/components";
import { currentInstallHint, promptInstall, useInstallMode } from "@/services/install";

/**
 * Header install affordance: the native prompt where the browser offers one,
 * otherwise a one-line, platform-specific "how to install" popover (iOS Share →
 * Add to Home Screen, Safari File → Add to Dock, browser menu elsewhere).
 * Hidden only when already running installed (standalone).
 * It sits to the left of the sound/theme buttons, so appearing never moves them.
 * The hint popover anchors to the (relative) tools nav so it stays on-screen on phones.
 */
export function InstallButton() {
  const mode = useInstallMode();
  const [hintOpen, setHintOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [hint] = useState(currentInstallHint);

  const closeHint = useCallback(() => setHintOpen(false), []);

  useEffect(() => {
    if (!hintOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) closeHint();
    };
    // Capture phase + preventDefault so Escape closes only the hint, not the screen beneath it.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeHint();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [hintOpen, closeHint]);

  useEffect(() => {
    if (mode !== "hint") setHintOpen(false);
  }, [mode]);

  if (mode === "hidden") return null;

  if (mode === "prompt") {
    return (
      <IconButton
        icon="install"
        label="Install app"
        className="animate-fade-in"
        onClick={() => void promptInstall()}
      />
    );
  }

  return (
    <div ref={wrapRef} className="animate-fade-in">
      <IconButton
        icon="install"
        label="Install app"
        active={hintOpen}
        aria-expanded={hintOpen}
        aria-controls={hintOpen ? hintId : undefined}
        onClick={() => setHintOpen((o) => !o)}
      />
      {hintOpen && (
        <div
          id={hintId}
          role="dialog"
          aria-label="Install Lexflare"
          className="absolute top-full right-0 z-50 mt-2 flex w-max max-w-[calc(100vw-2rem)] origin-top-right animate-scale-in items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] text-fg shadow-md max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs sm:whitespace-nowrap"
        >
          <Icon name={hint.steps[0] === "Share" ? "share" : "install"} size={15} className="shrink-0 text-accent-text" />
          <span>
            {hint.verb}{" "}
            {hint.steps.map((step, i) => (
              <span key={step}>
                {i > 0 && " → "}
                <span className="font-semibold">{step}</span>
              </span>
            ))}{" "}
            <span className="text-fg-muted">{hint.tail}</span>
          </span>
        </div>
      )}
    </div>
  );
}

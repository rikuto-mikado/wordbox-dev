/**
 * PWA install availability.
 *
 * - Chromium / Edge / Android: `beforeinstallprompt` is captured (it can fire
 *   before React mounts, so `initInstallPrompt()` runs from main.tsx) and
 *   replayed on demand via the native install prompt.
 * - Every other browser (iOS, Safari, Firefox, or Chromium before/without the
 *   event) gets a one-line, platform-specific "how to install" hint.
 * - Hidden only when already running installed (standalone) or after
 *   `appinstalled`.
 *
 * Nothing is persisted: availability is re-derived on every launch.
 */
import { useSyncExternalStore } from "react";

export type InstallMode = "prompt" | "hint" | "hidden";

/** One-line install guidance: `{verb} {steps joined by →} {tail}`, steps rendered bold. */
export interface InstallHint {
  verb: string;
  steps: readonly string[];
  tail: string;
}

/** Chromium-only event; not in the DOM lib typings. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface InstallEnv {
  userAgent: string;
  /** `navigator.platform` (iPadOS reports "MacIntel"). */
  platform: string;
  maxTouchPoints: number;
  /** `(display-mode: standalone)` / `(display-mode: minimal-ui)` matches, or iOS `navigator.standalone`. */
  standalone: boolean;
}

/** iPhone / iPod / iPad (including iPadOS, which masquerades as desktop Safari). */
export function isIos(env: Pick<InstallEnv, "userAgent" | "platform" | "maxTouchPoints">): boolean {
  if (/iPad|iPhone|iPod/.test(env.userAgent)) return true;
  return env.platform === "MacIntel" && env.maxTouchPoints > 1;
}

/** Desktop Safari (macOS 14+ can "Add to Dock"); not Chromium/Firefox/Edge on a Mac. */
export function isMacSafari(env: Pick<InstallEnv, "userAgent" | "platform" | "maxTouchPoints">): boolean {
  if (isIos(env)) return false;
  const ua = env.userAgent;
  return /Macintosh/.test(ua) && /Version\/[\d.]+.*Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua);
}

/** Pure decision: native prompt when captured, otherwise a manual hint; hidden only once installed. */
export function resolveInstallMode(env: InstallEnv, hasDeferredPrompt: boolean, installed: boolean): InstallMode {
  if (env.standalone || installed) return "hidden";
  return hasDeferredPrompt ? "prompt" : "hint";
}

/** Platform-specific one-liner for browsers without (or before) a native prompt. */
export function installHint(env: Pick<InstallEnv, "userAgent" | "platform" | "maxTouchPoints">): InstallHint {
  if (isIos(env)) return { verb: "Tap", steps: ["Share", "Add to Home Screen"], tail: "for offline use" };
  if (isMacSafari(env)) return { verb: "Choose", steps: ["File", "Add to Dock"], tail: "for offline use" };
  if (/Android/.test(env.userAgent)) return { verb: "Tap", steps: ["⋮", "Add to Home screen"], tail: "for offline use" };
  return { verb: "Install from your", steps: ["browser menu"], tail: "for offline use" };
}

// ---------------------------------------------------------------------------
// Browser store

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let mode: InstallMode = "hidden";
let initialized = false;
const listeners = new Set<() => void>();

function readEnv(): InstallEnv {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone =
    nav.standalone === true ||
    (typeof window.matchMedia === "function" &&
      // Not (display-mode: fullscreen): an ordinary browser tab in F11 / green-button fullscreen
      // matches it too, which would falsely hide the install button.
      (window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: minimal-ui)").matches));
  return { userAgent: nav.userAgent, platform: nav.platform, maxTouchPoints: nav.maxTouchPoints, standalone };
}

function recompute(): void {
  const next = resolveInstallMode(readEnv(), deferred !== null, installed);
  if (next === mode) return;
  mode = next;
  listeners.forEach((l) => l());
}

/** Start listening for install signals. Idempotent; call once at startup. */
export function initInstallPrompt(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // suppress the mini-infobar; we offer our own button
    deferred = e as BeforeInstallPromptEvent;
    recompute();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    recompute();
  });
  if (typeof window.matchMedia === "function") {
    window.matchMedia("(display-mode: standalone)").addEventListener("change", recompute);
  }
  recompute();
}

/** Show the native install prompt (Chromium). Resolves to whether the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const evt = deferred;
  if (!evt) return false;
  // A deferred prompt can only be used once.
  deferred = null;
  recompute();
  try {
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === "accepted") installed = true;
    recompute();
    return outcome === "accepted";
  } catch {
    recompute();
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The hint for this browser (computed once; the user agent never changes in a session). */
export function currentInstallHint(): InstallHint {
  const nav = window.navigator;
  return installHint({ userAgent: nav.userAgent, platform: nav.platform, maxTouchPoints: nav.maxTouchPoints });
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(
    subscribe,
    () => mode,
    () => "hidden",
  );
}

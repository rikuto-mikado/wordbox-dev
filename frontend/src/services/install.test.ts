import { describe, expect, it } from "vitest";
import { installHint, isIos, isMacSafari, resolveInstallMode, type InstallEnv } from "./install";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipadOsSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
};

const env = (userAgent: string, over: Partial<InstallEnv> = {}): InstallEnv => ({
  userAgent,
  platform: /iPhone/.test(userAgent) ? "iPhone" : /Windows/.test(userAgent) ? "Win32" : "MacIntel",
  maxTouchPoints: /iPhone/.test(userAgent) ? 5 : 0,
  standalone: false,
  ...over,
});

describe("platform detection", () => {
  it("detects iPhone and iPadOS (which masquerades as desktop Safari)", () => {
    expect(isIos(env(UA.iphoneSafari))).toBe(true);
    expect(isIos(env(UA.iphoneChrome))).toBe(true);
    expect(isIos(env(UA.ipadOsSafari, { maxTouchPoints: 5 }))).toBe(true);
    expect(isIos(env(UA.macSafari))).toBe(false);
  });
  it("tells macOS Safari apart from Chromium on a Mac and from iPadOS", () => {
    expect(isMacSafari(env(UA.macSafari))).toBe(true);
    expect(isMacSafari(env(UA.macChrome))).toBe(false);
    expect(isMacSafari(env(UA.ipadOsSafari, { maxTouchPoints: 5 }))).toBe(false);
  });
});

describe("resolveInstallMode", () => {
  it("offers the native prompt when one was captured", () => {
    expect(resolveInstallMode(env(UA.desktopChrome), true, false)).toBe("prompt");
  });
  it("falls back to a manual hint everywhere else", () => {
    for (const ua of [UA.iphoneSafari, UA.iphoneChrome, UA.macSafari, UA.firefox, UA.desktopChrome, UA.androidFirefox]) {
      expect(resolveInstallMode(env(ua), false, false)).toBe("hint");
    }
  });
  it("hides only once installed or running standalone", () => {
    expect(resolveInstallMode(env(UA.iphoneSafari, { standalone: true }), false, false)).toBe("hidden");
    expect(resolveInstallMode(env(UA.desktopChrome), true, true)).toBe("hidden");
    expect(resolveInstallMode(env(UA.desktopChrome, { standalone: true }), true, false)).toBe("hidden");
  });
});

describe("installHint", () => {
  const line = (ua: string, over: Partial<InstallEnv> = {}) => {
    const h = installHint(env(ua, over));
    return `${h.verb} ${h.steps.join(" → ")} ${h.tail}`;
  };
  it("gives each platform its own one-liner", () => {
    expect(line(UA.iphoneSafari)).toBe("Tap Share → Add to Home Screen for offline use");
    expect(line(UA.ipadOsSafari, { maxTouchPoints: 5 })).toBe("Tap Share → Add to Home Screen for offline use");
    expect(line(UA.macSafari)).toBe("Choose File → Add to Dock for offline use");
    expect(line(UA.androidFirefox)).toBe("Tap ⋮ → Add to Home screen for offline use");
    expect(line(UA.firefox)).toBe("Install from your browser menu for offline use");
    expect(line(UA.macChrome)).toBe("Install from your browser menu for offline use");
  });
});

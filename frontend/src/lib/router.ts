/**
 * Minimal hash router — zero dependencies, works on any static host.
 *
 * Every screen is fully described by its URL (mode + scope + options), so any
 * session can be bookmarked or shared without an in-app save system:
 *   #/                                 launcher (its selection lives in the query too)
 *   #/beat-drop?scope=sec-004&unit=2&sec=60
 */
import { useSyncExternalStore } from "react";
import { MODE_IDS, type ModeId } from "./modes";

export type Route =
  | { name: "home"; params: URLSearchParams }
  | { name: "play"; mode: ModeId; params: URLSearchParams }
  | { name: "not-found"; path: string };

/** Full hash location (path + query), always starting with "/". */
function currentLocation(): string {
  const hash = window.location.hash.replace(/^#/, "");
  return hash.startsWith("/") ? hash : `/${hash}`;
}

export function parseRoute(location: string): Route {
  const q = location.indexOf("?");
  const rawPath = q === -1 ? location : location.slice(0, q);
  const params = new URLSearchParams(q === -1 ? "" : location.slice(q + 1));
  const path = rawPath.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "home", params };
  const mode = MODE_IDS.find((m) => path === `/${m}`);
  return mode ? { name: "play", mode, params } : { name: "not-found", path };
}

const listeners = new Set<() => void>();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  window.addEventListener("hashchange", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("hashchange", cb);
  };
}

export function useLocation(): string {
  return useSyncExternalStore(subscribe, currentLocation, () => "/");
}

export function navigate(location: string, options: { replace?: boolean } = {}): void {
  if (currentLocation() === location) return;
  if (options.replace) {
    const url = new URL(window.location.href);
    url.hash = location;
    window.location.replace(url);
  } else {
    window.location.hash = location;
  }
}

/**
 * Rewrite the current entry synchronously without adding history or waiting
 * for `hashchange` — used for high-frequency UI state (launcher selection)
 * that should stay bookmarkable but never pile up Back-button entries.
 */
export function replaceLocation(location: string): void {
  if (currentLocation() === location) return;
  window.history.replaceState(window.history.state, "", `#${location}`);
  listeners.forEach((l) => l());
}

export function hrefFor(location: string): string {
  return `#${location}`;
}

export function withQuery(path: string, params: URLSearchParams): string {
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * URL contract between the launcher and every mode.
 *
 * A launch is `#/<mode>?scope=…[&unit=…]&<mode options>`. The launcher itself
 * lives at `#/?mode=<mode>&…` with the same params, so returning from a
 * session restores exactly what was selected — no in-app persistence needed.
 * Options equal to their default are omitted to keep links short.
 */
import { parseModeId, type ModeId } from "@/lib/modes";
import { withQuery } from "@/lib/router";
import { ENRICHED_ONLY, type DrillMode } from "../drill/engine";
import type { FlashDirection, FlashOrder } from "../flashcard/engine";
import type { BlitzPair } from "../games/blitz/logic";
import type { DropVariant } from "../games/beat-drop/logic";
import type { MatchPair } from "../games/match-grid/logic";
import { parseRunMode, runModeParam, type RunMode } from "../games/engine/runConfig";
import type { TypeHint, TypingInputMode } from "../games/type-rush/logic";

export const DRILL_LENGTHS = [10, 20, 50, 0] as const; // 0 = every word in scope
export type DrillLength = (typeof DRILL_LENGTHS)[number];

export function parseDirection(v: string | null): FlashDirection {
  return v === "ja-en" || v === "en-para" ? v : "en-ja";
}
export function parseOrder(v: string | null): FlashOrder {
  return v === "shuffled" ? "shuffled" : "sequential";
}
export function parseDrillMode(v: string | null): DrillMode {
  return v === "meaning" || v === "paraphrase" || v === "cloze" ? v : "mixed";
}
export function parseDrillLength(v: string | null): DrillLength {
  return DRILL_LENGTHS.find((n) => String(n) === v) ?? 20;
}
export function parseDropVariant(v: string | null): DropVariant {
  return v === "paraphrase" || v === "reverse" ? v : "meaning";
}
export function parseTypeHint(v: string | null): TypeHint {
  return v === "cloze" || v === "none" ? v : "paraphrase";
}
export function parseInputMode(v: string | null): TypingInputMode {
  return v === "tiles" ? "tiles" : "keyboard";
}
export function parseBlitzPair(v: string | null): BlitzPair {
  return v === "paraphrase" || v === "mixed" ? v : "meaning";
}
export function parseMatchPair(v: string | null): MatchPair {
  return v === "paraphrase" ? v : "meaning";
}

export interface FlashcardOptions {
  dir: FlashDirection;
  order: FlashOrder;
}
export interface DrillOptions {
  type: DrillMode;
  n: DrillLength;
}
export interface BeatDropOptions {
  v: DropVariant;
  run: RunMode;
}
export interface TypeRushOptions {
  hint: TypeHint;
  input: TypingInputMode;
  run: RunMode;
}

export interface BlitzOptions {
  pair: BlitzPair;
  run: RunMode;
}
export interface MatchGridOptions {
  pair: MatchPair;
  run: RunMode;
}
export interface ChainLinkOptions {
  run: RunMode;
}

export const flashcardOptions = (p: URLSearchParams): FlashcardOptions => ({
  dir: parseDirection(p.get("dir")),
  order: parseOrder(p.get("order")),
});
export const drillOptions = (p: URLSearchParams): DrillOptions => ({
  type: parseDrillMode(p.get("type")),
  n: parseDrillLength(p.get("n")),
});
export const beatDropOptions = (p: URLSearchParams): BeatDropOptions => ({
  v: parseDropVariant(p.get("v")),
  run: parseRunMode(p.get("sec")),
});
export const typeRushOptions = (p: URLSearchParams): TypeRushOptions => ({
  hint: parseTypeHint(p.get("hint")),
  input: parseInputMode(p.get("input")),
  run: parseRunMode(p.get("sec")),
});
export const blitzOptions = (p: URLSearchParams): BlitzOptions => ({
  pair: parseBlitzPair(p.get("pair")),
  run: parseRunMode(p.get("sec")),
});
export const matchGridOptions = (p: URLSearchParams): MatchGridOptions => ({
  pair: parseMatchPair(p.get("pair")),
  run: parseRunMode(p.get("sec")),
});
export const chainLinkOptions = (p: URLSearchParams): ChainLinkOptions => ({
  run: parseRunMode(p.get("sec")),
});

/** Default value of every option param; a param equal to its default is dropped from URLs. */
export const OPTION_DEFAULTS = {
  dir: "en-ja",
  order: "sequential",
  type: "mixed",
  n: "20",
  v: "meaning",
  hint: "paraphrase",
  input: "keyboard",
  pair: "meaning",
  sec: String(runModeParam(parseRunMode(null))),
} as const satisfies Record<string, string>;

export type OptionKey = keyof typeof OPTION_DEFAULTS;

/** Option params each mode reads. Play links carry only these. */
export const MODE_OPTION_KEYS: Record<ModeId, readonly OptionKey[]> = {
  flashcard: ["dir", "order"],
  drill: ["type", "n"],
  "beat-drop": ["v", "sec"],
  "type-rush": ["hint", "input", "sec"],
  blitz: ["pair", "sec"],
  "match-grid": ["pair", "sec"],
  "chain-link": ["sec"],
};

const SCOPE_KEYS = ["scope", "unit"] as const;

/** Set one option on a copy of `params` (dropped when it equals the default). */
export function withOption(params: URLSearchParams, key: OptionKey, value: string | number): URLSearchParams {
  const next = new URLSearchParams(params);
  const v = String(value);
  if (v === OPTION_DEFAULTS[key]) next.delete(key);
  else next.set(key, v);
  return next;
}

function pick(params: URLSearchParams, keys: readonly string[]): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of keys) {
    const v = params.get(k);
    if (v !== null && v !== (OPTION_DEFAULTS as Record<string, string>)[k]) out.set(k, v);
  }
  return out;
}

/** Direct-launch link for a mode: scope + that mode's options only. */
export function playHref(mode: ModeId, params: URLSearchParams): string {
  return withQuery(`/${mode}`, pick(params, [...SCOPE_KEYS, ...MODE_OPTION_KEYS[mode]]));
}

/** Launcher link that re-selects this mode, scope and options. */
export function launcherHref(mode: ModeId, params: URLSearchParams): string {
  const keys = [...SCOPE_KEYS, ...(Object.keys(OPTION_DEFAULTS) as OptionKey[])];
  const q = pick(params, keys);
  const out = new URLSearchParams({ mode });
  q.forEach((v, k) => out.set(k, v));
  return withQuery("/", out);
}

export function launcherMode(params: URLSearchParams): ModeId {
  return parseModeId(params.get("mode")) ?? "flashcard";
}

/** Whether the chosen options can only draw on enriched words (paraphrases, collocations, examples). */
export function needsEnriched(mode: ModeId, params: URLSearchParams): boolean {
  if (mode === "drill") return ENRICHED_ONLY.has(drillOptions(params).type);
  if (mode === "beat-drop") return beatDropOptions(params).v === "paraphrase";
  if (mode === "blitz") return blitzOptions(params).pair === "paraphrase";
  if (mode === "match-grid") return matchGridOptions(params).pair === "paraphrase";
  return mode === "chain-link";
}

/**
 * Study scope: which words a session covers.
 * Pure functions only — serialised to readable URL params and resolvable
 * against the manifest so we fetch only the section chunks a scope can touch.
 *
 *   scope=sec-004            whole section        scope=level-c1        one level (B2 / C1 / C2)
 *   scope=sec-004&unit=2     one 20-word unit     scope=topic-energy    one topic
 *   scope=all                every word (shuffled sampling in each mode)
 *
 * Legacy `scope=band-6|7|8` bookmarks still resolve (read-only alias of level-b2|c1|c2).
 */
import { bandKey, formatLevel, levelSlug, TOPIC_LABEL } from "@/lib/format";
import {
  BANDS,
  TOPIC_IDS,
  type Band,
  type TopicId,
  type Manifest,
  type ManifestSection,
  type UnitNumber,
  type WordEntry,
} from "@/types";

export type StudyScope =
  | { kind: "section"; sectionId: string; unit: UnitNumber | null }
  | { kind: "band"; band: Band }
  | { kind: "topic"; topic: TopicId }
  | { kind: "all" };

export type ScopeKind = StudyScope["kind"];

const SECTION_RE = /^sec-\d{3,4}$/;
const UNITS: readonly UnitNumber[] = [1, 2, 3, 4, 5];

export function parseUnit(raw: string | null): UnitNumber | null {
  return UNITS.find((u) => String(u) === raw) ?? null;
}

/** Read `scope` (+ `unit`) from URL params. `null` when absent or malformed. */
export function scopeFromParams(params: URLSearchParams): StudyScope | null {
  const raw = params.get("scope");
  if (!raw) return null;
  if (SECTION_RE.test(raw)) return { kind: "section", sectionId: raw, unit: parseUnit(params.get("unit")) };
  if (raw === "all") return { kind: "all" };
  if (raw.startsWith("level-")) {
    const band = BANDS.find((b) => levelSlug(b) === raw.slice(6));
    return band ? { kind: "band", band } : null;
  }
  if (raw.startsWith("band-")) {
    const band = BANDS.find((b) => String(b) === raw.slice(5));
    return band ? { kind: "band", band } : null;
  }
  if (raw.startsWith("topic-")) {
    const topic = TOPIC_IDS.find((t) => t === raw.slice(6));
    return topic ? { kind: "topic", topic } : null;
  }
  return null;
}

/** Write `scope` (+ `unit`) into a copy of `params`. */
export function withScope(params: URLSearchParams, scope: StudyScope): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete("unit");
  switch (scope.kind) {
    case "section":
      next.set("scope", scope.sectionId);
      if (scope.unit !== null) next.set("unit", String(scope.unit));
      break;
    case "band":
      next.set("scope", `level-${levelSlug(scope.band)}`);
      break;
    case "topic":
      next.set("scope", `topic-${scope.topic}`);
      break;
    case "all":
      next.set("scope", "all");
      break;
  }
  return next;
}

/** Stable identity for caching / memo keys. */
export function scopeKey(scope: StudyScope): string {
  return withScope(new URLSearchParams(), scope).toString();
}

export function availableTopics(manifest: Manifest): TopicId[] {
  const present = new Set(manifest.sections.flatMap((s) => s.topics));
  return TOPIC_IDS.filter((t) => present.has(t));
}

/** Scope a fresh launcher starts on (and the fallback for scopes the manifest doesn't know). */
export function defaultScope(kind: ScopeKind, manifest: Manifest): StudyScope {
  switch (kind) {
    case "section":
      return { kind, sectionId: manifest.sections[0]?.id ?? "sec-001", unit: null };
    case "band":
      return { kind, band: 6 };
    case "topic":
      return { kind, topic: availableTopics(manifest)[0] ?? "education" };
    case "all":
      return { kind };
  }
}

/** Validate a URL scope against the manifest, falling back to the first section. */
export function resolveScope(manifest: Manifest, raw: StudyScope | null): StudyScope {
  if (!raw) return defaultScope("section", manifest);
  switch (raw.kind) {
    case "section": {
      const sec = manifest.sections.find((s) => s.id === raw.sectionId);
      if (!sec) return defaultScope("section", manifest);
      return raw.unit !== null && !sec.units.some((u) => u.unit === raw.unit) ? { ...raw, unit: null } : raw;
    }
    case "topic":
      return availableTopics(manifest).includes(raw.topic) ? raw : defaultScope("topic", manifest);
    default:
      return raw;
  }
}

/** Section chunks that may contain words in this scope (smallest possible fetch). */
export function sectionsForScope(manifest: Manifest, scope: StudyScope): string[] {
  switch (scope.kind) {
    case "section":
      return manifest.sections.some((s) => s.id === scope.sectionId) ? [scope.sectionId] : [];
    case "topic":
      return manifest.sections.filter((s) => s.topics.includes(scope.topic)).map((s) => s.id);
    case "band":
      return manifest.sections.filter((s) => bandCount(s, scope.band) > 0).map((s) => s.id);
    case "all":
      return manifest.sections.map((s) => s.id);
  }
}

export function wordsInScope(words: readonly WordEntry[], scope: StudyScope): WordEntry[] {
  switch (scope.kind) {
    case "section":
      return words.filter((w) => w.sectionId === scope.sectionId && (scope.unit === null || w.unit === scope.unit));
    case "topic":
      return words.filter((w) => w.topics.includes(scope.topic));
    case "band":
      return words.filter((w) => w.band === scope.band);
    case "all":
      return [...words];
  }
}

export function bandCount(section: ManifestSection, band: Band): number {
  return section.bands[bandKey(band)];
}

/** Word count from the manifest alone (exact except for topic scopes, which return null). */
export function estimateScopeSize(manifest: Manifest, scope: StudyScope): number | null {
  switch (scope.kind) {
    case "section": {
      const s = manifest.sections.find((x) => x.id === scope.sectionId);
      if (!s) return 0;
      return scope.unit === null ? s.wordCount : (s.units.find((u) => u.unit === scope.unit)?.wordCount ?? 0);
    }
    case "band":
      return manifest.sections.reduce((n, s) => n + bandCount(s, scope.band), 0);
    case "all":
      return manifest.totalWords;
    case "topic":
      return null;
  }
}

export function describeScope(scope: StudyScope, manifest: Manifest | null): string {
  switch (scope.kind) {
    case "section": {
      const title = manifest?.sections.find((s) => s.id === scope.sectionId)?.title ?? scope.sectionId.toUpperCase();
      return scope.unit === null ? title : `${title} · Unit ${scope.unit}`;
    }
    case "topic":
      return TOPIC_LABEL[scope.topic].en;
    case "band":
      return `Level ${formatLevel(scope.band)}`;
    case "all":
      return "All words";
  }
}

export interface NextScope {
  scope: StudyScope & { kind: "section" };
  /** "unit" when the run continues inside the same section */
  step: "unit" | "section";
}

/**
 * The scope after a section/unit run, for back-to-back study: the next unit of
 * the same section, else the next section (its first unit when the run was a
 * single unit). `requireEnriched` skips scopes without enriched words so
 * enriched-only modes never continue into a dead end. Null for band, topic and
 * all-random scopes, and after the last section.
 */
export function nextScope(manifest: Manifest, scope: StudyScope, requireEnriched = false): NextScope | null {
  if (scope.kind !== "section") return null;
  const start = manifest.sections.findIndex((s) => s.id === scope.sectionId);
  if (start < 0) return null;
  const byUnit = scope.unit !== null;
  for (let i = start; i < manifest.sections.length; i++) {
    const sec = manifest.sections[i];
    if (!sec) continue;
    if (byUnit) {
      const units = i === start ? sec.units.filter((u) => scope.unit !== null && u.unit > scope.unit) : sec.units;
      const unit = units.find((u) => u.wordCount > 0 && (!requireEnriched || u.enrichedCount > 0));
      if (unit) return { scope: { kind: "section", sectionId: sec.id, unit: unit.unit }, step: i === start ? "unit" : "section" };
    } else if (i > start && sec.wordCount > 0 && (!requireEnriched || sec.enrichedCount > 0)) {
      return { scope: { kind: "section", sectionId: sec.id, unit: null }, step: "section" };
    }
  }
  return null;
}

/** First section with any enriched words — the "Jump to Enriched" target. */
export function firstEnrichedSection(manifest: Manifest): ManifestSection | null {
  return manifest.sections.find((s) => s.enrichedCount > 0) ?? null;
}

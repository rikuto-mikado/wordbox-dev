/**
 * Graceful degradation for base (`enriched: false`) entries.
 *
 * Base words carry a meaning and dictionary nuance but no paraphrases,
 * collocations or examples. Every surface that shows those fields goes
 * through these helpers so a base word never renders an empty "≈ " or a
 * blank section, and modes that need enriched data can report availability
 * from the manifest before any chunk is fetched.
 */
import type { Manifest, WordEntry } from "@/types";
import { bandCount, type StudyScope } from "./scope";

export const hasParaphrases = (w: WordEntry): boolean => w.paraphrases.length > 0;

/** First dictionary nuance, trimmed to one readable line. */
export function shortNuance(w: WordEntry, max = 36): string {
  const first = w.senses[0]?.nuanceJa.split(" / ")[0]?.trim() ?? "";
  const text = first || w.coreJa;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * One-line secondary note for lists and recaps: paraphrases when enriched, the
 * dictionary nuance otherwise — empty when that would only repeat `coreJa`.
 */
export function wordNote(w: WordEntry): string {
  if (hasParaphrases(w)) return `≈ ${w.paraphrases.join(", ")}`;
  const nuance = shortNuance(w);
  return nuance === w.coreJa ? "" : nuance;
}

export interface ScopeEnrichment {
  enriched: number;
  total: number;
}

/**
 * Enriched/total for a scope, from the manifest alone. `null` when the
 * manifest can't know (topic and band scopes cut across sections).
 */
export function scopeEnrichment(manifest: Manifest, scope: StudyScope): ScopeEnrichment | null {
  switch (scope.kind) {
    case "section": {
      const sec = manifest.sections.find((s) => s.id === scope.sectionId);
      if (!sec) return { enriched: 0, total: 0 };
      if (scope.unit === null) return { enriched: sec.enrichedCount, total: sec.wordCount };
      const u = sec.units.find((x) => x.unit === scope.unit);
      return u ? { enriched: u.enrichedCount, total: u.wordCount } : { enriched: 0, total: 0 };
    }
    case "all":
      return { enriched: manifest.enrichedWords, total: manifest.totalWords };
    case "band":
      // Exact only when no section mixing this band has any enriched words.
      return manifest.sections.some((s) => bandCount(s, scope.band) > 0 && s.enrichedCount > 0)
        ? null
        : { enriched: 0, total: manifest.sections.reduce((n, s) => n + bandCount(s, scope.band), 0) };
    case "topic":
      return manifest.enrichedWords === 0 ? { enriched: 0, total: 0 } : null;
  }
}

/** Short status copy for the launcher: what an enriched-only option will draw from. */
export function enrichmentNote(e: ScopeEnrichment | null): string {
  if (e === null) return "Uses only enriched words in this scope.";
  if (e.enriched === 0) return "No enriched words here yet — pick a section marked ✦, or a meaning-based option.";
  if (e.enriched === e.total) return `All ${e.total} words are enriched.`;
  return `Uses the ${e.enriched} of ${e.total} words that are enriched.`;
}

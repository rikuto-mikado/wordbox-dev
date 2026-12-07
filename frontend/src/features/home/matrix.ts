/** Pure helpers for the paginated section explorer: filters, pages, grid navigation, labels. */
import { formatLevel } from "@/lib/format";
import { BANDS, type Manifest, type ManifestSection, type TrackId } from "@/types";
import { bandCount } from "../study/scope";

/** Section cards per page: two rows of five on desktop, so the page height never grows with the corpus. */
export const SECTIONS_PER_PAGE = 10;
/** Card columns on `sm` and wider (phones use two). */
export const WIDE_COLUMNS = 5;
export const NARROW_COLUMNS = 2;

/** View-only explorer filter: every section, one track, or only sections with enriched words. */
export type SectionFilter = "all" | "enriched" | TrackId;

export function filterSections(sections: readonly ManifestSection[], filter: SectionFilter): ManifestSection[] {
  if (filter === "all") return [...sections];
  if (filter === "enriched") return sections.filter((s) => s.enrichedCount > 0);
  return sections.filter((s) => s.track === filter);
}

export interface SectionPage {
  /** Range label, e.g. "01–10" (a single section shows just its number). */
  label: string;
  sections: ManifestSection[];
}

/** Split a (filtered) section list into fixed-size pages labelled by their section-number range. */
export function paginate(sections: readonly ManifestSection[], total: number, perPage = SECTIONS_PER_PAGE): SectionPage[] {
  const pages: SectionPage[] = [];
  for (let i = 0; i < sections.length; i += perPage) {
    const slice = sections.slice(i, i + perPage);
    const first = slice[0];
    const last = slice[slice.length - 1];
    if (!first || !last) continue;
    const a = tileNumber(first, total);
    const b = tileNumber(last, total);
    pages.push({ label: a === b ? a : `${a}–${b}`, sections: slice });
  }
  return pages;
}

/** Page holding the given index (0 when the index is unknown). */
export function pageOf(index: number, perPage = SECTIONS_PER_PAGE): number {
  return index < 0 ? 0 : Math.floor(index / perPage);
}

/**
 * Next index for a navigation key in a row-major grid, or null when the key
 * isn't a navigation key. Left/Right wrap through rows (and across pages);
 * Up/Down stay in the column and flow onto the neighbouring page.
 */
export function matrixStep(index: number, key: string, count: number, cols = WIDE_COLUMNS): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case "ArrowRight":
      return Math.min(last, index + 1);
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowDown":
      return index + cols <= last ? index + cols : index;
    case "ArrowUp":
      return index - cols >= 0 ? index - cols : index;
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

/** Two-digit card label ("04"), three digits once a corpus passes 99 sections. */
export function tileNumber(section: ManifestSection, total: number): string {
  return String(section.index).padStart(total > 99 ? 3 : 2, "0");
}

/** "C1" for single-level sections, otherwise the covered range ("B2–C2"). */
export function levelLabel(section: ManifestSection): string {
  const present = BANDS.filter((b) => bandCount(section, b) > 0);
  const lo = present[0];
  const hi = present[present.length - 1];
  if (lo === undefined || hi === undefined) return "—";
  return lo === hi ? formatLevel(lo) : `${formatLevel(lo)}–${formatLevel(hi)}`;
}

export function trackTitle(manifest: Manifest, section: ManifestSection): string {
  return manifest.tracks.find((t) => t.id === section.track)?.title ?? section.track;
}

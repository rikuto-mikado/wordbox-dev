/**
 * One page (≤10) of rich section cards: number, title, track, band range,
 * word count and enrichment. Radio-group semantics with roving tabindex —
 * arrows move the selection (flowing onto neighbouring pages), Enter launches.
 */
import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import { Badge, Icon } from "@/components";
import { cn } from "@/lib/cn";
import { wordLoader } from "@/services/wordLoader";
import { BANDS, type Manifest, type ManifestSection } from "@/types";
import { bandCount } from "../study/scope";
import { CARD_BASE, CARD_IDLE, CARD_SELECTED } from "./cardStyles";
import { levelLabel, tileNumber, trackTitle } from "./matrix";

const BAND_BG = { 6: "bg-band-6", 7: "bg-band-7", 8: "bg-band-8" } as const;

export const SectionGrid = memo(function SectionGrid({
  manifest,
  sections,
  selectedId,
  onSelect,
  onStep,
  onLaunch,
}: {
  manifest: Manifest;
  /** The sections on the current page */
  sections: readonly ManifestSection[];
  selectedId: string;
  onSelect: (sectionId: string) => void;
  /** Move the selection for a navigation key; false when the key isn't one. */
  onStep: (key: string) => boolean;
  onLaunch: () => void;
}) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const focusPending = useRef(false);
  const total = manifest.sections.length;
  const selectedOnPage = sections.some((s) => s.id === selectedId);

  // Keyboard moves can cross pages: focus the new card once it has rendered.
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    refs.current.get(selectedId)?.focus();
  }, [selectedId]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      onLaunch();
      return;
    }
    if (!onStep(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    focusPending.current = true;
  };

  return (
    <div role="radiogroup" aria-label="Section" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-2.5">
      {sections.map((s, i) => (
        <SectionCard
          key={s.id}
          section={s}
          number={tileNumber(s, total)}
          track={trackTitle(manifest, s)}
          selected={s.id === selectedId}
          focusable={selectedOnPage ? s.id === selectedId : i === 0}
          onSelect={onSelect}
          buttonRef={(el) => {
            if (el) refs.current.set(s.id, el);
            else refs.current.delete(s.id);
          }}
          index={i}
        />
      ))}
    </div>
  );
});

function SectionCard({
  section,
  number,
  track,
  selected,
  focusable,
  onSelect,
  buttonRef,
  index,
}: {
  section: ManifestSection;
  number: string;
  track: string;
  selected: boolean;
  focusable: boolean;
  onSelect: (id: string) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  index: number;
}) {
  const topics = section.track === "ielts-topics";
  const enriched = section.enrichedCount;
  const fullyEnriched = enriched > 0 && enriched === section.wordCount;
  const levels = levelLabel(section);
  // Warm the chunk so START opens with zero latency.
  const warm = () => wordLoader.prefetchSection(section.id);

  return (
    <button
      ref={buttonRef}
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`Section ${number}: ${section.title}, ${track}, level ${levels}, ${section.wordCount} words${
        enriched > 0 ? (fullyEnriched ? ", enriched" : `, ${enriched} enriched`) : ""
      }`}
      tabIndex={focusable ? 0 : -1}
      onClick={() => onSelect(section.id)}
      onPointerEnter={warm}
      onFocus={warm}
      style={{ animationDelay: `${index * 18}ms` }}
      className={cn(
        CARD_BASE,
        "group flex h-[4.5rem] animate-fade-in flex-col justify-between overflow-hidden px-3 pt-2.5 pb-3 text-left sm:h-[5.75rem]",
        selected ? cn("z-1", CARD_SELECTED) : CARD_IDLE,
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              "font-num text-base leading-none font-semibold sm:text-lg",
              selected ? "text-accent-text" : topics ? "text-highlight-2" : "text-fg",
            )}
          >
            {number}
          </span>
          <span className={cn("truncate text-[13px] font-medium", selected ? "text-fg" : "text-fg-muted group-hover:text-fg")}>
            {section.title}
          </span>
        </span>
        {enriched > 0 && (
          <span
            title={fullyEnriched ? "Fully enriched" : `${enriched} of ${section.wordCount} enriched`}
            className={cn("inline-flex shrink-0 items-center gap-1 text-2xs text-accent-text", !fullyEnriched && "opacity-75")}
          >
            <Icon name="sparkle" size={11} />
            <span className="font-num max-sm:hidden">{fullyEnriched ? "All" : enriched}</span>
          </span>
        )}
      </span>

      <span className={cn("truncate text-2xs max-sm:hidden", topics ? "text-highlight-2/80" : "text-fg-subtle")}>{track}</span>

      <span className="flex items-center justify-between gap-2">
        <Badge className={cn("font-num", selected && "border-accent/30 bg-surface/60")}>{levels}</Badge>
        <span className="font-num text-2xs text-fg-subtle">
          {section.wordCount}
          <span className="max-sm:hidden"> words</span>
          <span className="sm:hidden">w</span>
        </span>
      </span>

      <BandBar section={section} />
    </button>
  );
}

/** Hairline band mix along the card's bottom edge (decorative; the badge carries the text). */
function BandBar({ section }: { section: ManifestSection }) {
  const total = Math.max(1, section.wordCount);
  return (
    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 flex h-[3px] opacity-60 group-hover:opacity-90">
      {BANDS.map((b) => {
        const n = bandCount(section, b);
        return n > 0 ? (
          <span key={b} className={BAND_BG[b]} style={{ width: `${(n / total) * 100}%` }} />
        ) : null;
      })}
    </span>
  );
}

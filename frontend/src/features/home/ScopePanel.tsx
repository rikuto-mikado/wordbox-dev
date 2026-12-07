/**
 * Scope explorer for the launcher: Sections | Level | Topic | All Random tabs
 * over a fixed-height body. The Sections body is a paginated card grid
 * (10 per page, range tabs, view-only filter pills), so the page height never
 * grows with the corpus.
 */
import { useRef, type ReactNode } from "react";
import { Chip, Icon, Kbd, SegmentedControl, type IconName, type SegmentOption } from "@/components";
import { cn } from "@/lib/cn";
import { LEVEL_META, LEVEL_OF, TOPIC_LABEL, type Level } from "@/lib/format";
import { BANDS, TOPIC_IDS, type Band, type TopicId, type Manifest, type ManifestSection } from "@/types";
import { availableTopics, bandCount, defaultScope, sectionsForScope, type ScopeKind, type StudyScope } from "../study/scope";
import { pageOf, paginate, type SectionFilter } from "./matrix";
import { CARD_BASE, CARD_IDLE, CARD_SELECTED } from "./cardStyles";
import { SectionGrid } from "./SectionGrid";

const KINDS: SegmentOption<ScopeKind>[] = [
  { value: "section", label: "Sections" },
  { value: "band", label: "Level" },
  { value: "topic", label: "Topic" },
  // Phones get "Random" so the four 44px tabs keep breathing room at 360px.
  {
    value: "all",
    ariaLabel: "All Random",
    label: (
      <>
        <span className="sm:hidden">Random</span>
        <span className="max-sm:hidden">All Random</span>
      </>
    ),
  },
];

/**
 * Body height = range row + a full page of cards (phones: 5 rows of 2; sm+: 2 rows of 5).
 * Every tab (and a short last page) reserves exactly this, so switching never moves the page.
 */
const BODY_MIN_H = "min-h-[28rem] sm:min-h-[15.25rem]";

export function ScopePanel({
  manifest,
  scope,
  filter,
  visible,
  onChange,
  onFilter,
  onStep,
  onLaunch,
}: {
  manifest: Manifest;
  scope: StudyScope;
  filter: SectionFilter;
  /** Sections passing the filter, in display order */
  visible: readonly ManifestSection[];
  onChange: (scope: StudyScope) => void;
  onFilter: (filter: SectionFilter) => void;
  onStep: (key: string) => boolean;
  onLaunch: () => void;
}) {
  // Remember the last choice per tab so flipping tabs never loses a selection (page lifetime only).
  const memory = useRef(new Map<ScopeKind, StudyScope>());
  memory.current.set(scope.kind, scope);
  const switchKind = (kind: ScopeKind) => onChange(memory.current.get(kind) ?? defaultScope(kind, manifest));

  const hasEnriched = manifest.enrichedWords > 0;
  const hasFilters = manifest.tracks.length > 1 || hasEnriched;
  const showFilters = scope.kind === "section";
  const filterOptions: SegmentOption<SectionFilter>[] = [
    { value: "all", label: "All", ariaLabel: "All sections" },
    ...manifest.tracks.map((t) => ({
      value: t.id,
      ariaLabel: t.title,
      // Phones get the short word ("Core" / "Topics") so four pills fit one row.
      label: (
        <>
          <span className="sm:hidden">{t.title.split(" ").at(-1)}</span>
          <span className="max-sm:hidden">{t.title}</span>
        </>
      ),
    })),
    ...(hasEnriched
      ? [
          {
            value: "enriched" as const,
            ariaLabel: "Enriched sections",
            label: (
              <span className="inline-flex items-center gap-1">
                <Icon name="sparkle" size={12} className="text-accent-text" />
                Enriched
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <section aria-label="Scope" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-3 py-3 sm:px-5">
        <SegmentedControl<ScopeKind>
          label="Scope"
          size="md"
          value={scope.kind}
          onChange={switchKind}
          options={KINDS}
          className="w-full sm:w-[26rem]"
        />
        {hasFilters && (
          // Slot stays reserved on other tabs (inert + invisible) so the header row never reflows.
          <div
            inert={!showFilters}
            aria-hidden={!showFilters || undefined}
            className={cn("flex w-full items-center gap-2 transition-opacity duration-200 sm:w-auto", !showFilters && "invisible opacity-0")}
          >
            <span className="text-2xs font-medium text-fg-subtle max-sm:hidden">Show</span>
            <SegmentedControl<SectionFilter>
              label="Section filter"
              size="sm"
              value={filter}
              onChange={onFilter}
              options={filterOptions}
              className="w-full sm:w-auto [&>button]:px-3"
            />
          </div>
        )}
      </div>

      <div className="px-3 py-3 sm:px-5 sm:py-4">
        <div key={scope.kind} className="animate-fade-in">
          {scope.kind === "section" && (
            <SectionsBody
              manifest={manifest}
              visible={visible}
              selectedId={scope.sectionId}
              onSelect={(sectionId) => onChange({ kind: "section", sectionId, unit: sectionId === scope.sectionId ? scope.unit : null })}
              onStep={onStep}
              onLaunch={onLaunch}
            />
          )}
          {scope.kind === "band" && <LevelPicker manifest={manifest} value={scope.band} onChange={(band) => onChange({ kind: "band", band })} />}
          {scope.kind === "topic" && (
            <TopicPicker manifest={manifest} value={scope.topic} onChange={(topic) => onChange({ kind: "topic", topic })} />
          )}
          {scope.kind === "all" && <AllRandomPanel manifest={manifest} />}
        </div>
      </div>
    </section>
  );
}

function SectionsBody({
  manifest,
  visible,
  selectedId,
  onSelect,
  onStep,
  onLaunch,
}: {
  manifest: Manifest;
  visible: readonly ManifestSection[];
  selectedId: string;
  onSelect: (id: string) => void;
  onStep: (key: string) => boolean;
  onLaunch: () => void;
}) {
  const pages = paginate(visible, manifest.sections.length);
  // The page is derived from the selection — nothing to keep in sync.
  const pageIndex = Math.min(pages.length - 1, pageOf(visible.findIndex((s) => s.id === selectedId)));
  const page = pages[pageIndex];
  const visibleWords = visible.reduce((n, s) => n + s.wordCount, 0);

  return (
    <div className={cn("flex flex-col gap-3", BODY_MIN_H)}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        {pages.length > 1 ? (
          <SegmentedControl<number>
            label="Section range"
            size="sm"
            value={pageIndex}
            // A range tab jumps straight to that page's first section.
            onChange={(p) => {
              const first = pages[p]?.sections[0];
              if (first) onSelect(first.id);
            }}
            options={pages.map((p, i) => ({ value: i, label: <span className="font-num">{p.label}</span>, ariaLabel: `Sections ${p.label}` }))}
            className="max-w-full overflow-x-auto [scrollbar-width:none] [&>button]:px-3"
          />
        ) : (
          // One page needs no range tab (and a filtered page's "01–19" would read as a range it isn't).
          <span aria-hidden="true" />
        )}
        <p className="flex shrink-0 items-center gap-3 font-num text-2xs text-fg-subtle">
          <span className="max-sm:hidden">
            {visible.length} sections · {visibleWords.toLocaleString()} words
          </span>
          <span className="pointer-coarse:hidden hidden items-center gap-1 lg:inline-flex">
            <Kbd>←</Kbd>
            <Kbd>→</Kbd>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            <span className="ml-0.5 font-sans">browse</span>
          </span>
        </p>
      </div>
      {page ? (
        // Not keyed by page: a keyboard move onto the next page must keep the grid (and its pending focus) alive.
        <SectionGrid
          manifest={manifest}
          sections={page.sections}
          selectedId={selectedId}
          onSelect={onSelect}
          onStep={onStep}
          onLaunch={onLaunch}
        />
      ) : (
        <p className="py-10 text-center text-sm text-fg-muted">No sections match this filter yet.</p>
      )}
    </div>
  );
}

const LEVEL_TEXT: Record<Band, string> = { 6: "text-band-6", 7: "text-band-7", 8: "text-band-8" };
const LEVEL_BG: Record<Band, string> = { 6: "bg-band-6", 7: "bg-band-7", 8: "bg-band-8" };

interface LevelStat {
  band: Band;
  level: Level;
  words: number;
  sections: number;
  /** Whole-percent share of the corpus */
  share: number;
}

function levelStats(manifest: Manifest): LevelStat[] {
  const total = Math.max(1, manifest.totalWords);
  return BANDS.map((band) => {
    const words = manifest.sections.reduce((n, s) => n + bandCount(s, band), 0);
    return {
      band,
      level: LEVEL_OF[band],
      words,
      sections: sectionsForScope(manifest, { kind: "band", band }).length,
      share: Math.round((words / total) * 100),
    };
  });
}

/**
 * Level cards (B2 / C1 / C2) in four editorial layers — display level + tier,
 * what the tier builds, sample words, corpus share — filling the fixed body height.
 */
function LevelPicker({ manifest, value, onChange }: { manifest: Manifest; value: Band; onChange: (b: Band) => void }) {
  return (
    <div role="radiogroup" aria-label="Level" className={cn("grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3", BODY_MIN_H)}>
      {levelStats(manifest).map((stat) => {
        const meta = LEVEL_META[stat.level];
        const selected = value === stat.band;
        return (
          <button
            key={stat.band}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Level ${stat.level}, ${meta.tier}: ${stat.words} words, ${stat.share}% of the corpus`}
            disabled={stat.words === 0}
            onClick={() => onChange(stat.band)}
            className={cn(
              CARD_BASE,
              "flex flex-col justify-between gap-2.5 overflow-hidden p-3 text-left disabled:opacity-35 sm:gap-3 sm:p-4 lg:p-5",
              selected ? CARD_SELECTED : CARD_IDLE,
            )}
          >
            <span className="flex items-center justify-between gap-3">
              <span className={cn("font-num text-3xl leading-none font-semibold tracking-tight sm:text-4xl", LEVEL_TEXT[stat.band])}>
                {stat.level}
              </span>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-2xs font-semibold tracking-[0.14em] uppercase",
                  selected ? "border-accent/40 text-accent-text" : "border-line-strong text-fg-muted",
                )}
              >
                {meta.tier}
              </span>
            </span>

            {/* Shown where cards are wide enough (lg+); narrower cards keep level, samples and share inside the shared body height. */}
            <span className="line-clamp-2 hidden text-[13px] leading-snug text-fg-muted lg:block">{meta.description}</span>

            <span className="flex flex-wrap gap-1.5">
              {meta.samples.map((w) => (
                <span key={w} className="font-headword rounded-md border border-line bg-surface/70 px-1.5 py-0.5 text-xs text-fg-muted">
                  {w}
                </span>
              ))}
            </span>

            <span className="flex flex-col gap-1.5">
              <span aria-hidden="true" className="h-[3px] overflow-hidden rounded-full bg-line">
                <span className={cn("block h-full rounded-full", LEVEL_BG[stat.band])} style={{ width: `${stat.share}%` }} />
              </span>
              <span className="flex items-center justify-between gap-2 font-num text-2xs">
                <span className="text-fg">
                  {stat.share}% <span className="font-sans text-fg-subtle">of corpus</span>
                </span>
                <span className="text-fg-subtle">
                  {stat.words.toLocaleString()} words · {stat.sections} sections
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** All Random: corpus at a glance — total, summary pills and the B2 / C1 / C2 mix — at the same density as the level cards. */
function AllRandomPanel({ manifest }: { manifest: Manifest }) {
  const stats = levelStats(manifest);
  return (
    <div
      className={cn(
        "grid content-center gap-5 rounded-xl border border-line bg-surface-2/40 p-4 sm:grid-cols-2 sm:gap-6 sm:p-5 lg:gap-12",
        BODY_MIN_H,
      )}
    >
      <div className="flex flex-col justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text shadow-[0_8px_24px_-10px_var(--wb-accent-glow)]">
            <Icon name="shuffle" size={20} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-fg">Every word, shuffled fresh</span>
            <span className="block truncate text-xs text-fg-subtle">Fresh order every session.</span>
          </span>
        </div>
        <p>
          <span className="block font-num text-4xl leading-none font-semibold tracking-tight text-fg lg:text-5xl">
            {manifest.totalWords.toLocaleString()}
          </span>
          <span className="mt-1.5 block text-[13px] text-fg-muted">words in the shuffle</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <SummaryPill icon="grid">{manifest.sections.length} sections</SummaryPill>
          <SummaryPill icon="sparkle" accent>
            {manifest.enrichedWords.toLocaleString()} enriched
          </SummaryPill>
        </div>
      </div>

      <div className="flex flex-col justify-center gap-3">
        <p className="text-2xs font-semibold tracking-[0.14em] text-fg-subtle uppercase">Level mix</p>
        <span aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {stats.map((s) =>
            s.words > 0 ? <span key={s.band} className={cn("h-full first:rounded-l-full last:rounded-r-full", LEVEL_BG[s.band])} style={{ flexGrow: s.words }} /> : null,
          )}
        </span>
        <ul className="flex flex-col gap-2">
          {stats.map((s) => (
            <li key={s.band} className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3">
              <span className={cn("font-num text-sm font-semibold", LEVEL_TEXT[s.band])}>{s.level}</span>
              <span className="truncate text-xs text-fg-muted">{LEVEL_META[s.level].tier}</span>
              <span className="font-num text-xs text-fg-subtle">
                <span className="text-fg">{s.share}%</span> · {s.words.toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SummaryPill({ icon, accent = false, children }: { icon: IconName; accent?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface/70 px-2.5 font-num text-xs text-fg-muted">
      <Icon name={icon} size={12} className={accent ? "text-accent-text" : "text-fg-subtle"} />
      {children}
    </span>
  );
}

function TopicPicker({
  manifest,
  value,
  onChange,
}: {
  manifest: Manifest;
  value: TopicId;
  onChange: (t: TopicId) => void;
}) {
  const present = new Set(availableTopics(manifest));
  return (
    <div className={cn("grid grid-cols-2 content-start gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-5", BODY_MIN_H)}>
      {TOPIC_IDS.map((t) => (
        <Chip key={t} selected={value === t} disabled={!present.has(t)} onClick={() => onChange(t)} className="min-h-9 py-1">
          <span className="block truncate text-xs">{TOPIC_LABEL[t].en}</span>
        </Chip>
      ))}
    </div>
  );
}

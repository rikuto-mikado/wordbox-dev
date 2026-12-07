/**
 * Wide Studio launcher: hero strip, grouped mode cards, a paginated section
 * explorer and a bottom launch bar. Its height is bounded (10 section cards per
 * page), so 50 sections never stretch the page.
 *
 * The launcher is a pure function of its URL: mode, scope and every option
 * live in `#/?mode=…&scope=…`. Changes rewrite the URL in place (no history
 * spam), so the current setup is always bookmarkable and sessions return here
 * with everything still selected — without persisting anything.
 */
import { useMemo, useState } from "react";
import { Button, EmptyState, Icon, Kbd, SegmentedControl, Skeleton, type IconName } from "@/components";
import { cn } from "@/lib/cn";
import { useHotkeys } from "@/lib/hotkeys";
import { MODE_IDS, type ModeId } from "@/lib/modes";
import { navigate, replaceLocation, withQuery } from "@/lib/router";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useManifest } from "@/lib/useWordData";
import { synthSe } from "@/services/synthSe";
import type { Manifest, ManifestSection, UnitNumber } from "@/types";
import { enrichmentNote, scopeEnrichment } from "../study/enrichment";
import {
  beatDropOptions,
  blitzOptions,
  chainLinkOptions,
  drillOptions,
  launcherMode,
  matchGridOptions,
  needsEnriched,
  playHref,
  typeRushOptions,
  withOption,
  type OptionKey,
} from "../study/launch";
import {
  describeScope,
  estimateScopeSize,
  firstEnrichedSection,
  resolveScope,
  scopeFromParams,
  withScope,
  type StudyScope,
} from "../study/scope";
import { describeRunMode } from "../games/engine/runConfig";
import { LaunchBar, type LaunchSummary } from "./LaunchBar";
import { filterSections, matrixStep, NARROW_COLUMNS, WIDE_COLUMNS, type SectionFilter } from "./matrix";
import { HeroFlow } from "./HeroFlow";
import { ModeCards } from "./ModeCards";
import { ScopePanel } from "./ScopePanel";

export function HomeView({ params }: { params: URLSearchParams }) {
  const manifest = useManifest();
  if (manifest.status === "loading") return <HomeSkeleton />;
  if (manifest.status === "error") {
    return (
      <EmptyState
        className="my-auto py-16"
        tone="danger"
        icon="alert"
        title="Couldn’t load the word list"
        description={manifest.error.message}
        action={
          <Button variant="primary" icon="refresh" onClick={manifest.retry}>
            Try again
          </Button>
        }
      />
    );
  }
  if (manifest.data.sections.length === 0) {
    return (
      <EmptyState
        className="my-auto py-16"
        icon="info"
        title="No sections yet"
        description="Run the curation import, then rebuild the chunks."
      />
    );
  }
  return <Launcher manifest={manifest.data} params={params} />;
}

function Launcher({ manifest, params }: { manifest: Manifest; params: URLSearchParams }) {
  const mode = launcherMode(params);
  const scope = resolveScope(manifest, scopeFromParams(params));
  // View-only filter (page lifetime): narrows the section explorer, never the URL or saved state.
  const [filter, setFilter] = useState<SectionFilter>("all");
  const wide = useMediaQuery("(min-width: 40rem)");
  const visible = useMemo(() => filterSections(manifest.sections, filter), [manifest, filter]);

  /** Canonical launcher params: always carries mode + resolved scope. */
  const current = () => {
    const p = withScope(params, scope);
    p.set("mode", mode);
    return p;
  };
  const commit = (next: URLSearchParams) => replaceLocation(withQuery("/", next));

  const setMode = (m: ModeId) => {
    if (m === mode) return;
    const p = current();
    p.set("mode", m);
    commit(p);
    synthSe.play("tap");
  };
  const setScope = (s: StudyScope) => commit(withScope(current(), s));
  const setOption = (key: OptionKey, value: string | number) => commit(withOption(current(), key, value));

  const changeFilter = (f: SectionFilter) => {
    setFilter(f);
    // Keep the selection visible: a filter that hides it moves it to the filter's first section.
    const shown = filterSections(manifest.sections, f);
    if (scope.kind === "section" && !shown.some((s) => s.id === scope.sectionId) && shown[0]) {
      setScope({ kind: "section", sectionId: shown[0].id, unit: null });
    }
  };

  /** Move the section selection through the (filtered) card grid; false if `key` isn't a navigation key. */
  const stepSection = (key: string): boolean => {
    if (scope.kind !== "section") return false;
    const index = visible.findIndex((s) => s.id === scope.sectionId);
    const step = matrixStep(Math.max(0, index), key, visible.length, wide ? WIDE_COLUMNS : NARROW_COLUMNS);
    if (step === null) return false;
    const next = visible[step];
    if (next && next.id !== scope.sectionId) setScope({ kind: "section", sectionId: next.id, unit: null });
    return true;
  };

  // --- Availability & summary ------------------------------------------------
  const size = estimateScopeSize(manifest, scope);
  const enrichedOnly = needsEnriched(mode, params);
  const enrichment = enrichedOnly ? scopeEnrichment(manifest, scope) : null;
  const blocked = size === 0 || (enrichedOnly && enrichment?.enriched === 0);
  const summary = summarize(mode, params, scope, manifest, size, enrichedOnly ? enrichment : undefined);
  const jump = enrichedOnly && enrichment?.enriched === 0 ? enrichedTarget(manifest, scope) : null;
  if (jump && summary.note) {
    // Zero dead ends: one click lands on enriched words (and keeps them visible in the explorer).
    summary.note = {
      ...summary.note,
      text: "No enriched words in this scope",
      action: {
        label: "Jump to Enriched",
        onClick: () => {
          if (!filterSections(manifest.sections, filter).some((s) => s.id === jump.id)) setFilter("enriched");
          setScope({ kind: "section", sectionId: jump.id, unit: null });
          synthSe.play("tap");
        },
      },
    };
  }
  const allRandom = scope.kind === "all";
  const selectedSection = scope.kind === "section" ? manifest.sections.find((s) => s.id === scope.sectionId) : undefined;

  const start = () => {
    if (blocked) return;
    let p = withScope(params, scope);
    // "All Random" means random: flashcards over the whole corpus always shuffle.
    if (mode === "flashcard" && allRandom) p = withOption(p, "order", "shuffled");
    navigate(playHref(mode, p));
  };

  // --- Keyboard: 1–7 mode · arrows section · U unit · Enter start ------------
  useHotkeys(["1", "2", "3", "4", "5", "6", "7"], (e) => {
    const m = MODE_IDS[Number(e.key) - 1];
    if (m) setMode(m);
  });
  useHotkeys("Enter", start, { ignoreOnControls: true });
  useHotkeys(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], (e) => void stepSection(e.key), {
    ignoreOnControls: true,
    repeat: true,
  });
  useHotkeys("u", () => {
    if (scope.kind !== "section") return;
    const units = selectedSection?.units.map((u) => u.unit) ?? [];
    const order: (UnitNumber | null)[] = [null, ...units];
    const next = order[(order.indexOf(scope.unit) + 1) % order.length] ?? null;
    setScope({ ...scope, unit: next });
  });

  // The Unit slot is always rendered (inert outside a section scope) so the option row never reflows.
  const unitSection = scope.kind === "section" ? selectedSection : undefined;
  const unitPills = (
    <div
      className={cn("flex shrink-0 items-center gap-2 transition-opacity duration-200 max-sm:w-full", !unitSection && "opacity-35")}
      inert={!unitSection}
      aria-hidden={!unitSection || undefined}
      title={unitSection ? undefined : "Units apply to a single section"}
    >
      <span className="flex items-center gap-1 text-2xs font-medium text-fg-subtle">
        Unit <Kbd>U</Kbd>
      </span>
      <SegmentedControl<UnitChoice>
        label={unitSection ? `Unit of ${unitSection.title}` : "Unit"}
        size="sm"
        className="w-44 max-sm:w-auto max-sm:flex-1"
        value={scope.kind === "section" ? (scope.unit ?? 0) : 0}
        onChange={(u) => {
          if (scope.kind === "section") setScope({ ...scope, unit: u === 0 ? null : u });
        }}
        options={[
          { value: 0, label: "All", ariaLabel: "All units" },
          ...(unitSection?.units ?? FALLBACK_UNITS).map((u) => ({
            value: u.unit,
            label: String(u.unit),
            ariaLabel: `Unit ${u.unit}, ${u.wordCount} words`,
          })),
        ]}
      />
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      <Hero manifest={manifest} />
      <div className="flex-1">
        <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 pb-8 sm:gap-6 sm:px-6 sm:pb-10 lg:px-8">
          <ModeCards value={mode} onChange={setMode} />
          <ScopePanel
            manifest={manifest}
            scope={scope}
            filter={filter}
            visible={visible}
            onChange={setScope}
            onFilter={changeFilter}
            onStep={stepSection}
            onLaunch={start}
          />
        </div>
      </div>

      <LaunchBar
        mode={mode}
        params={params}
        showOrder={!allRandom}
        summary={summary}
        disabled={blocked}
        leading={unitPills}
        onOption={setOption}
        onStart={start}
      />
    </div>
  );
}

type UnitChoice = 0 | UnitNumber; // 0 = whole section

/**
 * Where "Jump to Enriched" lands: the whole current section when only the
 * chosen unit lacks enriched words, otherwise the first enriched section.
 */
function enrichedTarget(manifest: Manifest, scope: StudyScope): ManifestSection | null {
  if (scope.kind === "section") {
    const current = manifest.sections.find((s) => s.id === scope.sectionId);
    if (current && current.enrichedCount > 0 && scope.unit !== null) return current;
  }
  return firstEnrichedSection(manifest);
}

/** Placeholder unit pills while a non-section scope is active (same geometry as a real section). */
const FALLBACK_UNITS = ([1, 2, 3, 4, 5] as const).map((unit) => ({ unit, wordCount: 20 }));

/** Flagship hero band: kinetic flowing lines behind the title, tagline and live corpus at a glance. */
function Hero({ manifest }: { manifest: Manifest | null }) {
  return (
    <header className="relative isolate overflow-hidden">
      <HeroFlow />
      <div className="relative mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-10 pb-10 sm:flex-row sm:items-end sm:justify-between sm:gap-10 sm:px-6 sm:pt-16 sm:pb-14 lg:px-8 lg:pt-20 lg:pb-16">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-2xs font-semibold tracking-[0.2em] text-accent-text uppercase">
          <span aria-hidden="true" className="h-px w-6 bg-linear-to-r from-transparent to-accent" />
          Academic English
        </p>
        <h1 className="mt-3 text-[2rem] leading-[1.1] font-semibold tracking-[-0.03em] text-fg sm:text-5xl lg:text-[3.5rem]">
          <span className="bg-linear-to-br from-accent-hover via-accent to-highlight-2 bg-clip-text text-transparent">Lexflare</span>{" "}
          <span className="max-sm:block">Vocabulary Studio</span>
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-fg-muted sm:text-base">
          Pick a mode, pick a scope, press <span className="font-medium text-fg">Enter</span>. Every session starts fresh.
        </p>
      </div>
      <dl className="flex items-stretch gap-2 sm:gap-3">
        <Stat label="Words" value={manifest?.totalWords.toLocaleString()} accent />
        <Stat label="Sections" value={manifest ? String(manifest.sections.length) : undefined} />
        <Stat label="Enriched" value={manifest?.enrichedWords.toLocaleString()} icon="sparkle" />
      </dl>
      </div>
    </header>
  );
}

function Stat({ label, value, accent = false, icon }: { label: string; value: string | undefined; accent?: boolean; icon?: IconName }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-xl border border-line bg-surface/55 px-3 py-2 shadow-sm backdrop-blur-md sm:min-w-28 sm:flex-none sm:px-4 sm:py-3">
      <dt className="flex items-center gap-1 text-2xs font-medium text-fg-subtle">
        {icon && <Icon name={icon} size={11} className="text-accent-text" />}
        {label}
      </dt>
      <dd className={cn("h-7 font-num text-lg leading-7 font-semibold sm:text-xl", accent ? "text-accent-text" : "text-fg")}>
        {value ?? <Skeleton className="mt-1.5 h-4 w-12" />}
      </dd>
    </div>
  );
}

function summarize(
  mode: ModeId,
  params: URLSearchParams,
  scope: StudyScope,
  manifest: Manifest,
  size: number | null,
  enrichment: ReturnType<typeof scopeEnrichment> | undefined,
): LaunchSummary {
  // Words the session can actually draw on (enriched-only options use the enriched subset).
  const usable = enrichment ? enrichment.enriched : size;
  const count = (noun: string, cap?: number) => {
    if (usable === null) return `${noun}s from this topic`;
    const n = cap !== undefined && cap > 0 ? Math.min(cap, usable) : usable;
    return `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`;
  };
  let detail: string;
  switch (mode) {
    case "flashcard":
      detail = count("card");
      break;
    case "drill":
      detail = count("question", drillOptions(params).n);
      break;
    case "beat-drop":
      detail = describeRunMode(beatDropOptions(params).run);
      break;
    case "type-rush":
      detail = describeRunMode(typeRushOptions(params).run);
      break;
    case "blitz":
      detail = describeRunMode(blitzOptions(params).run);
      break;
    case "match-grid":
      detail = describeRunMode(matchGridOptions(params).run);
      break;
    case "chain-link":
      detail = describeRunMode(chainLinkOptions(params).run);
      break;
  }
  return {
    text: describeScope(scope, manifest),
    detail,
    note: enrichment !== undefined ? { text: enrichmentNote(enrichment), blocked: enrichment?.enriched === 0 } : undefined,
  };
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-1 flex-col">
      {/* Same hero frame as the loaded page, so nothing above the fold moves when the manifest lands. */}
      <Hero manifest={null} />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pb-8 sm:px-6 lg:px-8">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
      <div className="h-[7.75rem] border-t border-line xl:h-[4.75rem]" />
    </div>
  );
}

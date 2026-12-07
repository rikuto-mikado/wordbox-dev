/** Bottom launch bar: mode-specific option pills, a one-line summary, and START (Enter). */
import type { ReactNode } from "react";
import { Button, Icon, SegmentedControl, type SegmentOption } from "@/components";
import { cn } from "@/lib/cn";
import type { ModeId } from "@/lib/modes";
import type { DrillMode } from "../drill/engine";
import type { FlashDirection, FlashOrder } from "../flashcard/engine";
import type { DropVariant } from "../games/beat-drop/logic";
import type { BlitzPair } from "../games/blitz/logic";
import type { MatchPair } from "../games/match-grid/logic";
import { ENDLESS_LIVES, PRESET_DURATIONS, runModeParam, type RunMode } from "../games/engine/runConfig";
import type { TypeHint, TypingInputMode } from "../games/type-rush/logic";
import {
  beatDropOptions,
  blitzOptions,
  chainLinkOptions,
  matchGridOptions,
  DRILL_LENGTHS,
  drillOptions,
  flashcardOptions,
  typeRushOptions,
  type DrillLength,
  type OptionKey,
} from "../study/launch";

export interface LaunchSummary {
  /** What will be studied, e.g. "Core 04 · Unit 2" */
  text: string;
  /** Session shape, e.g. "20 questions" / "60s sprint" */
  detail?: string | undefined;
  /** Availability note for enriched-only options, with an optional one-click way out */
  note?: { text: string; blocked: boolean; action?: { label: string; onClick: () => void } | undefined } | undefined;
}

export function LaunchBar({
  mode,
  params,
  showOrder,
  summary,
  disabled,
  leading,
  onOption,
  onStart,
}: {
  mode: ModeId;
  /** Scope-specific controls shown before the mode options (the Unit pills for a section) */
  leading?: ReactNode;
  params: URLSearchParams;
  /** Order is meaningless for All Random (always shuffled) */
  showOrder: boolean;
  summary: LaunchSummary;
  disabled: boolean;
  onOption: (key: OptionKey, value: string | number) => void;
  onStart: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-30 border-t border-line bg-bg/85 max-sm:bg-bg/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl backdrop-saturate-150">
      {/* Hairline accent glow along the top edge */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-px mx-auto h-px max-w-3xl bg-linear-to-r from-transparent via-accent/50 to-transparent"
      />
      {/*
        Fixed geometry (zero CLS), so switching mode, scope or unit never changes the bar's height:
        - sm+: one 36px row (Unit pills | mode options) that scrolls sideways instead of wrapping.
        - phones: two fixed 44px rows — the Unit pills at full width, then the mode options as a
          swipeable pill row (fade-out edge; trailing space lets the last pill clear the fade).
        The summary always reserves both of its lines.
      */}
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-4 pt-3 sm:gap-3 sm:px-6 lg:px-8 xl:flex-row xl:items-center xl:gap-6">
        <div
          className={cn(
            "flex shrink-0 flex-col gap-2",
            "sm:h-9 sm:flex-row sm:flex-nowrap sm:items-center sm:gap-x-3 sm:overflow-x-auto sm:overflow-y-hidden sm:[scrollbar-width:none] xl:min-w-0 xl:flex-1",
          )}
        >
          {leading && <div className="flex h-11 items-center sm:h-auto sm:shrink-0">{leading}</div>}
          {leading && <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line sm:block" />}
          <div
            className={cn(
              "-mx-4 flex h-11 items-center overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 [scrollbar-width:none]",
              "[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]",
              "sm:mx-0 sm:h-auto sm:shrink-0 sm:overflow-visible sm:px-0 sm:[mask-image:none]",
            )}
          >
            <div key={mode} className="flex shrink-0 animate-fade-in items-center gap-x-3 pr-6 sm:pr-0">
              <ModeOptions mode={mode} params={params} showOrder={showOrder} onOption={onOption} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1 text-right xl:w-44 xl:flex-none">
            <p className="h-5 truncate text-[13px] leading-5 font-medium text-fg" title={summary.text}>
              {summary.note && summary.detail ? `${summary.text} · ${summary.detail}` : summary.text}
            </p>
            {/* Reserved second line (fixed 20px): enrichment note (+ its one-click fix) or session shape — never collapses */}
            <div className="flex h-5 items-center justify-end gap-2 text-2xs leading-4">
              {summary.note ? (
                <>
                  <span
                    role="status"
                    title={summary.note.text}
                    className={cn("flex min-w-0 items-center gap-1", summary.note.blocked ? "text-warning" : "text-fg-subtle")}
                  >
                    <Icon name={summary.note.blocked ? "alert" : "sparkle"} size={11} className="shrink-0" />
                    {/* With a one-click fix beside it, the icon carries the warning; the text stays for assistive tech. */}
                    <span className={summary.note.action ? "sr-only" : "truncate"}>{summary.note.text}</span>
                  </span>
                  {summary.note.action && (
                    <button
                      type="button"
                      onClick={summary.note.action.onClick}
                      className={cn(
                        "relative inline-flex h-5 shrink-0 animate-fade-in items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-1.5 font-medium text-accent-text",
                        "max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-3 max-sm:before:content-['']",
                        "transition-[background-color,border-color] duration-150 hover:border-accent hover:bg-accent/20",
                      )}
                    >
                      <Icon name="sparkle" size={10} />
                      {summary.note.action.label}
                    </button>
                  )}
                </>
              ) : (
                <span className="truncate font-num text-fg-subtle">{summary.detail}</span>
              )}
            </div>
          </div>
          <Button
            variant="primary"
            size="lg"
            kbd="↵"
            iconRight="chevronRight"
            disabled={disabled}
            onClick={onStart}
            className="shrink-0 px-8 font-semibold tracking-wide max-sm:h-12 sm:min-w-40"
          >
            START
          </Button>
        </div>
      </div>
    </div>
  );
}

function ModeOptions({
  mode,
  params,
  showOrder,
  onOption,
}: {
  mode: ModeId;
  params: URLSearchParams;
  showOrder: boolean;
  onOption: (key: OptionKey, value: string | number) => void;
}) {
  switch (mode) {
    case "flashcard": {
      const o = flashcardOptions(params);
      return (
        <>
          <Pills<FlashDirection>
            label="Direction"
            value={o.dir}
            onChange={(v) => onOption("dir", v)}
            options={[
              { value: "en-ja", label: "EN → JA" },
              { value: "ja-en", label: "JA → EN" },
              { value: "en-para", label: "EN → ≈", ariaLabel: "English to paraphrase" },
            ]}
          />
          {showOrder && (
            <Pills<FlashOrder>
              label="Order"
              value={o.order}
              onChange={(v) => onOption("order", v)}
              options={[
                { value: "sequential", label: "In order" },
                { value: "shuffled", label: "Shuffle" },
              ]}
            />
          )}
        </>
      );
    }
    case "drill": {
      const o = drillOptions(params);
      return (
        <>
          <Pills<DrillMode>
            label="Questions"
            value={o.type}
            onChange={(v) => onOption("type", v)}
            options={[
              { value: "mixed", label: "Mixed" },
              { value: "meaning", label: "Meaning" },
              { value: "paraphrase", label: "Paraphrase" },
              { value: "cloze", label: "Cloze", ariaLabel: "Collocation and cloze" },
            ]}
          />
          <Pills<DrillLength>
            label="Length"
            value={o.n}
            onChange={(v) => onOption("n", v)}
            options={DRILL_LENGTHS.map((n) => ({
              value: n,
              label: n === 0 ? "All" : String(n),
              ariaLabel: n === 0 ? "Every word" : `${n} questions`,
            }))}
          />
        </>
      );
    }
    case "beat-drop": {
      const o = beatDropOptions(params);
      return (
        <>
          <Pills<DropVariant>
            label="Variant"
            value={o.v}
            onChange={(v) => onOption("v", v)}
            options={[
              { value: "meaning", label: "Meaning", ariaLabel: "Meaning Drop" },
              { value: "paraphrase", label: "Paraphrase", ariaLabel: "Paraphrase Rush" },
              { value: "reverse", label: "Reverse", ariaLabel: "Reverse Drop" },
            ]}
          />
          <DurationPills run={o.run} onOption={onOption} />
        </>
      );
    }
    case "type-rush": {
      const o = typeRushOptions(params);
      return (
        <>
          <Pills<TypeHint>
            label="Hint"
            value={o.hint}
            onChange={(v) => onOption("hint", v)}
            options={[
              { value: "paraphrase", label: "Paraphrase", ariaLabel: "Paraphrase hint" },
              { value: "cloze", label: "Cloze", ariaLabel: "Cloze hint" },
              { value: "none", label: "None", ariaLabel: "No hint" },
            ]}
          />
          <Pills<TypingInputMode>
            label="Input"
            value={o.input}
            onChange={(v) => onOption("input", v)}
            options={[
              { value: "keyboard", label: <Icon name="keyboard" size={15} />, ariaLabel: "Keyboard" },
              { value: "tiles", label: <Icon name="grid" size={15} />, ariaLabel: "Letter tiles" },
            ]}
          />
          <DurationPills run={o.run} onOption={onOption} />
        </>
      );
    }
    case "blitz": {
      const o = blitzOptions(params);
      return (
        <>
          <Pills<BlitzPair>
            label="Pairs"
            value={o.pair}
            onChange={(v) => onOption("pair", v)}
            options={[
              { value: "meaning", label: "Meaning", ariaLabel: "Word = meaning" },
              { value: "paraphrase", label: "Paraphrase", ariaLabel: "Word ≈ paraphrase" },
              { value: "mixed", label: "Mixed", ariaLabel: "Mixed pairs" },
            ]}
          />
          <DurationPills run={o.run} onOption={onOption} />
        </>
      );
    }
    case "match-grid": {
      const o = matchGridOptions(params);
      return (
        <>
          <Pills<MatchPair>
            label="Pairs"
            value={o.pair}
            onChange={(v) => onOption("pair", v)}
            options={[
              { value: "meaning", label: "Meaning", ariaLabel: "Match meanings" },
              { value: "paraphrase", label: "Paraphrase", ariaLabel: "Match paraphrases" },
            ]}
          />
          <DurationPills run={o.run} onOption={onOption} />
        </>
      );
    }
    case "chain-link":
      return <DurationPills run={chainLinkOptions(params).run} onOption={onOption} />;
  }
}

function DurationPills({ run, onOption }: { run: RunMode; onOption: (key: OptionKey, value: number) => void }) {
  const current = runModeParam(run);
  const presets: number[] = [...PRESET_DURATIONS, 0];
  // A custom duration from a bookmarked URL (30–600s) gets its own pill so it stays visible and selected.
  const values = presets.includes(current) ? presets : [...PRESET_DURATIONS, current, 0];
  return (
    <Pills<number>
      label="Duration"
      value={current}
      onChange={(v) => onOption("sec", v)}
      options={values.map((v) => ({
        value: v,
        label: v === 0 ? "∞" : `${v}s`,
        ariaLabel: v === 0 ? `Endless, ${ENDLESS_LIVES} lives` : `${v} seconds`,
      }))}
    />
  );
}

function Pills<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (v: T) => void;
}): ReactNode {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <span className="hidden text-2xs font-medium text-fg-subtle 2xl:inline">{label}</span>
      <SegmentedControl<T> label={label} size="sm" value={value} onChange={onChange} options={options} />
    </div>
  );
}

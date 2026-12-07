/** One flashcard: two faces on a 3D flip. Content adapts to the study direction. */
import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { LevelBadge, PosBadge } from "@/components";
import { cn } from "@/lib/cn";
import type { WordEntry } from "@/types";
import { hasParaphrases, wordNote } from "../study/enrichment";
import { Highlight } from "../study/WordDetail";
import type { FlashDirection } from "./engine";

interface FlashCardProps extends HTMLAttributes<HTMLDivElement> {
  word: WordEntry;
  direction: FlashDirection;
  flipped: boolean;
  /** Static (non-interactive) rendering for the fly-out ghost. */
  ghost?: boolean;
}

function Face({ back, children }: { back?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "backface-hidden absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-lg",
        back && "rotate-y-180",
      )}
    >
      {children}
    </div>
  );
}

function Headword({ word, size = "xl" }: { word: WordEntry; size?: "xl" | "md" }) {
  return (
    <p
      className={cn(
        "font-headword font-semibold break-words text-fg",
        size === "xl" ? "text-[clamp(2.25rem,9vw,3.5rem)] leading-[1.05]" : "text-2xl",
      )}
    >
      {word.word}
    </p>
  );
}

function Meta({ word }: { word: WordEntry }) {
  return (
    <div className="flex items-center justify-between px-5 pt-4">
      <div className="flex gap-1.5">
        <PosBadge pos={word.primaryPos} />
        <LevelBadge band={word.band} />
      </div>
      <span className="font-num text-2xs text-fg-subtle">{word.id.slice(3)}</span>
    </div>
  );
}

function FrontBody({ word, direction }: { word: WordEntry; direction: FlashDirection }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      {direction === "ja-en" ? (
        <p lang="ja" className="text-[clamp(1.875rem,7vw,2.75rem)] leading-tight font-semibold text-fg">
          {word.coreJa}
        </p>
      ) : (
        <Headword word={word} />
      )}
      <p className="mt-4 text-[13px] text-fg-subtle">
        {direction === "en-ja" && "What does it mean?"}
        {direction === "ja-en" && "Recall the English word"}
        {direction === "en-para" && "Recall its academic paraphrases"}
      </p>
    </div>
  );
}

function BackBody({ word, direction }: { word: WordEntry; direction: FlashDirection }) {
  const example = word.examples[0];
  return (
    <div className="flex flex-1 flex-col justify-center gap-4 px-6 pb-5 text-center">
      {direction === "en-ja" && (
        <>
          <p lang="ja" className="text-[clamp(1.75rem,6.5vw,2.5rem)] leading-tight font-semibold text-fg">
            {word.coreJa}
          </p>
          <p className="font-headword text-sm text-fg-muted">
            {word.word}
            {hasParaphrases(word) ? (
              <span className="text-fg-subtle"> ≈ {word.paraphrases.join(", ")}</span>
            ) : (
              wordNote(word) && <span lang="ja" className="font-sans text-fg-subtle"> · {wordNote(word)}</span>
            )}
          </p>
        </>
      )}
      {direction === "ja-en" && (
        <>
          <div className="flex flex-col items-center">
            <Headword word={word} />
            {word.altSpellings?.length ? (
              <p className="mt-1 font-headword text-sm text-fg-subtle">also {word.altSpellings.join(", ")}</p>
            ) : null}
          </div>
          <p lang={hasParaphrases(word) ? undefined : "ja"} className="text-sm text-fg-muted">
            {wordNote(word)}
          </p>
        </>
      )}
      {direction === "en-para" && (
        <>
          <div className="flex flex-wrap justify-center gap-2">
            {word.paraphrases.map((p) => (
              <span key={p} className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 font-headword text-lg font-medium text-fg">
                {p}
              </span>
            ))}
          </div>
          <p className="text-sm text-fg-muted">
            <span className="font-headword">{word.word}</span> · <span lang="ja">{word.coreJa}</span>
          </p>
        </>
      )}
      {example && (
        <p className="mx-auto max-w-md text-[13px] leading-relaxed text-fg-muted">
          <Highlight text={example.en} word={word} />
        </p>
      )}
    </div>
  );
}

export const FlashCard = forwardRef<HTMLDivElement, FlashCardProps>(function FlashCard(
  { word, direction, flipped, ghost, className, style, ...rest },
  ref,
) {
  // Base entries have no paraphrases yet: an EN → ≈ card falls back to EN → JA for that word.
  const shown: FlashDirection = direction === "en-para" && !hasParaphrases(word) ? "en-ja" : direction;
  return (
    <div ref={ref} className={cn("perspective relative h-full w-full", ghost && "pointer-events-none", className)} style={style} {...rest}>
      <div
        className={cn(
          "preserve-3d relative h-full w-full transition-transform duration-500 ease-out-expo",
          flipped && "rotate-y-180",
        )}
      >
        <Face>
          <Meta word={word} />
          <FrontBody word={word} direction={shown} />
        </Face>
        <Face back>
          <Meta word={word} />
          <BackBody word={word} direction={shown} />
        </Face>
      </div>
      {!ghost && (
        <>
          {/* Swipe intent stamps; opacity driven by --swipe (-1..1) without React renders. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-14 left-6 -rotate-12 rounded-lg border-2 border-success px-3 py-1 text-sm font-bold tracking-wider text-success"
            style={{ opacity: "max(0, var(--swipe, 0))" }}
          >
            KNOWN
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-14 right-6 rotate-12 rounded-lg border-2 border-danger px-3 py-1 text-sm font-bold tracking-wider text-danger"
            style={{ opacity: "max(0, calc(var(--swipe, 0) * -1))" }}
          >
            AGAIN
          </span>
        </>
      )}
    </div>
  );
});

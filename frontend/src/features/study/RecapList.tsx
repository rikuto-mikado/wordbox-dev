import { Icon } from "@/components";
import type { WordEntry } from "@/types";
import { wordNote } from "./enrichment";

/** Post-session word recap (in-session only): tap a row for the detail drawer. */
export function RecapList({
  title,
  words,
  onOpen,
  note,
}: {
  title: string;
  words: readonly WordEntry[];
  onOpen: (w: WordEntry) => void;
  note?: (w: WordEntry) => React.ReactNode;
}) {
  if (words.length === 0) return null;
  return (
    <section className="animate-rise-in [animation-delay:120ms]">
      <h2 className="mb-2.5 flex items-baseline justify-between text-2xs font-semibold tracking-[0.08em] text-fg-subtle uppercase">
        {title}
        <span className="font-num tracking-normal normal-case">{words.length}</span>
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {words.map((w) => {
          return (
            <li key={w.id} className="group relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60">
              <button type="button" onClick={() => onOpen(w)} className="absolute inset-0" aria-label={`Details for ${w.word}`} />
              <div className="pointer-events-none min-w-0 flex-1">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-headword text-[15px] font-semibold text-fg">{w.word}</span>
                  <span lang="ja" className="truncate text-sm text-fg-muted">
                    {w.coreJa}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[13px] text-fg-subtle">{note ? note(w) : wordNote(w)}</p>
              </div>
              <Icon
                name="chevronRight"
                size={16}
                className="pointer-events-none shrink-0 text-fg-subtle transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-fg-muted"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

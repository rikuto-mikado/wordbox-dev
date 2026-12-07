/** Word detail drawer: nuance, academic paraphrases, collocations, examples. */
import { Fragment, useState, type ReactNode } from "react";
import { LevelBadge, Badge, Dialog, Icon, PosBadge } from "@/components";
import { POS_LABEL, TOPIC_LABEL } from "@/lib/format";
import type { WordEntry } from "@/types";
import { surfaceForms } from "../drill/engine";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-0 first:pt-1">
      <h3 className="mb-2.5 text-2xs font-semibold tracking-[0.08em] text-fg-subtle uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** Bold every occurrence of the headword (incl. inflections) inside a sentence. */
export function Highlight({ text, word }: { text: string; word: WordEntry }) {
  const forms = surfaceForms(word);
  const parts = text.split(/([A-Za-z]+)/);
  return (
    <>
      {parts.map((p, i) =>
        forms.has(p.toLowerCase()) ? (
          <mark key={i} className="rounded-sm bg-accent-soft px-0.5 font-semibold text-accent-text">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export function WordDetailDrawer({
  word: requested,
  onClose,
}: {
  word: WordEntry | null;
  onClose: () => void;
}) {
  // Keep rendering the last word while the drawer animates closed.
  const [shown, setShown] = useState(requested);
  if (requested && requested !== shown) setShown(requested);
  const word = shown;
  const open = requested !== null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title={word?.word ?? ""}
      titleClassName="font-headword text-[28px] leading-tight"
      description={
        word && (
          <div className="mt-1.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <PosBadge pos={word.primaryPos} />
              <LevelBadge band={word.band} />
              {word.altSpellings?.map((a) => (
                <Badge key={a} title="Alternative spelling">
                  also <span className="font-headword">{a}</span>
                </Badge>
              ))}
            </div>
            <p lang="ja" className="text-lg font-medium text-fg">
              {word.coreJa}
            </p>
          </div>
        )
      }
    >
      {word && (
        <div className="-mt-1">
          <Block title="Meaning & nuance">
            <ul className="space-y-3">
              {word.senses.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 w-10 shrink-0 text-2xs text-fg-subtle" lang="ja">
                    {POS_LABEL[s.pos].ja}
                  </span>
                  <div lang="ja" className="min-w-0">
                    <p className="text-[15px] font-medium text-fg">{s.ja}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">{s.nuanceJa}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Block>
          {word.paraphrases.length > 0 && (
            <Block title="Academic paraphrases">
              <div className="flex flex-wrap gap-1.5">
                {word.paraphrases.map((p) => (
                  <span key={p} className="rounded-md border border-line-strong bg-surface-2 px-2 py-1 font-headword text-sm text-fg">
                    {p}
                  </span>
                ))}
              </div>
            </Block>
          )}
          {word.collocations.length > 0 && (
            <Block title="Collocations">
              <ul className="space-y-2">
                {word.collocations.map((c) => (
                  <li key={c.phrase} className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <span className="text-sm text-fg">
                      <Highlight text={c.phrase} word={word} />
                    </span>
                    <span lang="ja" className="text-[13px] text-fg-muted">
                      {c.ja}
                    </span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {word.examples.length > 0 && (
            <Block title="Examples">
              <ul className="space-y-3">
                {word.examples.map((e) => (
                  <li key={e.en} className="border-l-2 border-accent/50 pl-3">
                    <p className="text-[15px] leading-relaxed text-fg">
                      <Highlight text={e.en} word={word} />
                    </p>
                    <p lang="ja" className="mt-1 text-[13px] leading-relaxed text-fg-muted">
                      {e.ja}
                    </p>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {!word.enriched && (
            <section className="border-t border-line py-4">
              <p className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-[13px] leading-relaxed text-fg-muted">
                <Icon name="sparkle" size={14} className="mt-[3px] shrink-0 text-highlight-2" />
                <span>
                  <span className="font-medium text-fg">Base entry.</span> Academic paraphrases, collocations and example
                  sentences arrive when this section is enriched. Meaning-based modes already include it.
                </span>
              </p>
            </section>
          )}
          <Block title="Topics">
            <div className="flex flex-wrap gap-1.5">
              {word.topics.map((t) => (
                <Badge key={t}>
                  {TOPIC_LABEL[t].en} <span lang="ja" className="text-fg-subtle">{TOPIC_LABEL[t].ja}</span>
                </Badge>
              ))}
            </div>
          </Block>
        </div>
      )}
    </Dialog>
  );
}

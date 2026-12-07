import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Manifest, SectionChunk, WordEntry } from "@/types";

const DATA = fileURLToPath(new URL("../../../public/data/", import.meta.url));

export const manifest = JSON.parse(readFileSync(`${DATA}manifest.json`, "utf-8")) as Manifest;
/**
 * Every enriched word in the compiled data: a mixed-level (B2 / C1 / C2), fully enriched sample
 * that includes all of Core 01 (enriched-first ordering makes it 100% enriched), the enriched C1
 * and C2 words (e.g. mitigate, scrutinise) and the enriched Core Topics words.
 */
export const words: WordEntry[] = manifest.sections
  .filter((s) => s.enrichedCount > 0)
  .flatMap((s) => (JSON.parse(readFileSync(`${DATA}${s.path}`, "utf-8")) as SectionChunk).words)
  .filter((w) => w.enriched);
export const byWord = (w: string): WordEntry => {
  const found = words.find((x) => x.word === w);
  if (!found) throw new Error(`missing ${w}`);
  return found;
};

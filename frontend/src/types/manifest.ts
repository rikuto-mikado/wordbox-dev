import type { TrackId, UnitNumber, TopicId, WordEntry } from "./word";

/** Bumped whenever the compiled chunk format changes incompatibly. */
export const DATA_SCHEMA_VERSION = 2;

/** Word counts per internal band, keyed "6.0" / "7.0" / "8.0" (shown as levels B2 / C1 / C2). */
export type BandDistribution = Record<"6.0" | "7.0" | "8.0", number>;

export interface ManifestUnit {
  unit: UnitNumber;
  wordCount: number;
  /** Words with paraphrases, collocations and examples (`enriched: true`) */
  enrichedCount: number;
}

export interface ManifestSection {
  /** e.g. "sec-001" */
  id: string;
  /** 1-based display order */
  index: number;
  track: TrackId;
  /** Track-relative display title, e.g. "Core 03" / "Topics 01" */
  title: string;
  wordCount: number;
  /** Words with paraphrases, collocations and examples (`enriched: true`) */
  enrichedCount: number;
  units: ManifestUnit[];
  bands: BandDistribution;
  /** Topic ids ordered by frequency within the section */
  topics: TopicId[];
  /** Path relative to the data root, e.g. "sections/sec-001.json" */
  path: string;
  /** Content hash of the section's words */
  hash: string;
}

export interface ManifestTrack {
  id: TrackId;
  title: string;
  titleJa: string;
  sectionIds: string[];
  wordCount: number;
  enrichedCount: number;
}

export interface Manifest {
  schemaVersion: number;
  /** Hash over every section hash — changes whenever any word changes */
  datasetVersion: string;
  totalWords: number;
  enrichedWords: number;
  tracks: ManifestTrack[];
  sections: ManifestSection[];
}

export interface SectionChunk {
  schemaVersion: number;
  sectionId: string;
  hash: string;
  words: WordEntry[];
}

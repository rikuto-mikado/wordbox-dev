/**
 * Vocabulary domain types. Mirrors docs/DATA_PIPELINE.md §3 exactly —
 * update both together.
 */

export const PARTS_OF_SPEECH = ["noun", "verb", "adjective", "adverb"] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** Internal difficulty tiers (data schema). Shown to learners only as levels B2 / C1 / C2 (see LEVEL_OF). */
export const BANDS = [6.0, 7.0, 8.0] as const;
export type Band = (typeof BANDS)[number];

/** Frozen data keys. Display titles come from the manifest ("Academic Core" / "Core Topics"). */
export const TRACK_IDS = ["academic-core", "ielts-topics"] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const TOPIC_IDS = [
  "environment",
  "education",
  "urbanization",
  "healthcare",
  "economy",
  "technology",
  "media",
  "crime-law",
  "work-career",
  "culture-arts",
  "science-research",
  "government-policy",
  "globalization",
  "transportation",
  "demographics",
  "agriculture-food",
  "energy",
  "psychology",
  "ethics",
  "communication",
] as const;
export type TopicId = (typeof TOPIC_IDS)[number];

export type UnitNumber = 1 | 2 | 3 | 4 | 5;

export interface WordSense {
  pos: PartOfSpeech;
  /** Concise Japanese meaning for this part of speech */
  ja: string;
  /** Contextual nuance and usage note (detail drawer) */
  nuanceJa: string;
}

export interface WordCollocation {
  /** e.g. "mitigate the impact of" */
  phrase: string;
  /** e.g. "〜の影響を軽減する" */
  ja: string;
}

export interface WordExample {
  /** Natural academic English sentence */
  en: string;
  /** Natural Japanese translation */
  ja: string;
}

export interface WordEntry {
  /** Stable deterministic ID (e.g. "wb-0001") */
  id: string;
  /** Canonical headword (lowercase) */
  word: string;
  /** Alternate valid spellings such as UK/US variants (accepted in Type Rush) */
  altSpellings?: string[];
  track: TrackId;
  /** Section ID (e.g. "sec-001", 100 words per section) */
  sectionId: string;
  /** Unit number within section (1..5, 20 words per unit) */
  unit: UnitNumber;
  band: Band;
  /** 1–2 topic tags */
  topics: TopicId[];
  /** Primary part of speech displayed on cards & games */
  primaryPos: PartOfSpeech;
  /** Ultra-concise Japanese gloss for games & flashcards (2–8 chars target, ≤ 12 hard limit) */
  coreJa: string;
  senses: WordSense[];
  /** 2–4 academic paraphrases / synonyms (empty until enriched) */
  paraphrases: string[];
  /** 2–3 high-frequency academic collocations (empty until enriched) */
  collocations: WordCollocation[];
  /** 1–2 academic example sentences (empty until enriched) */
  examples: WordExample[];
  /**
   * false = base ejdict-hand entry (meaning-only modes); true = fully enriched.
   * Base entries keep the three lists above empty — always degrade gracefully.
   */
  enriched: boolean;

  // --- Optional extension slots for future phases (omitted in v1) ---
  ipa?: { uk?: string; us?: string };
  audio?: { ukUrl?: string; usUrl?: string };
}

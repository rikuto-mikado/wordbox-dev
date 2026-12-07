import type { Band, TopicId, PartOfSpeech } from "@/types";

export const POS_LABEL: Record<PartOfSpeech, { short: string; ja: string }> = {
  noun: { short: "n.", ja: "名詞" },
  verb: { short: "v.", ja: "動詞" },
  adjective: { short: "adj.", ja: "形容詞" },
  adverb: { short: "adv.", ja: "副詞" },
};

export const TOPIC_LABEL: Record<TopicId, { en: string; ja: string }> = {
  environment: { en: "Environment", ja: "環境" },
  education: { en: "Education", ja: "教育" },
  urbanization: { en: "Urbanisation", ja: "都市化" },
  healthcare: { en: "Healthcare", ja: "医療" },
  economy: { en: "Economy", ja: "経済" },
  technology: { en: "Technology", ja: "テクノロジー" },
  media: { en: "Media", ja: "メディア" },
  "crime-law": { en: "Crime & Law", ja: "犯罪・法" },
  "work-career": { en: "Work & Career", ja: "仕事・キャリア" },
  "culture-arts": { en: "Culture & Arts", ja: "文化・芸術" },
  "science-research": { en: "Science & Research", ja: "科学・研究" },
  "government-policy": { en: "Government & Policy", ja: "政府・政策" },
  globalization: { en: "Globalisation", ja: "グローバル化" },
  transportation: { en: "Transport", ja: "交通" },
  demographics: { en: "Demographics", ja: "人口動態" },
  "agriculture-food": { en: "Agriculture & Food", ja: "農業・食" },
  energy: { en: "Energy", ja: "エネルギー" },
  psychology: { en: "Psychology", ja: "心理" },
  ethics: { en: "Ethics", ja: "倫理" },
  communication: { en: "Communication", ja: "コミュニケーション" },
};

/**
 * Learner-facing difficulty levels. The data keeps its numeric `band` (6 / 7 / 8)
 * for backward compatibility; the UI only ever shows these CEFR-style labels.
 */
export type Level = "B2" | "C1" | "C2";

export const LEVEL_OF: Record<Band, Level> = { 6: "B2", 7: "C1", 8: "C2" };

export const LEVEL_META: Record<Level, { tier: string; description: string; samples: readonly [string, string, string] }> = {
  B2: {
    tier: "Core",
    description: "Clear, confident vocabulary for academic and everyday argument.",
    samples: ["significant", "approach", "impact"],
  },
  C1: {
    tier: "Precision",
    description: "Analytical verbs, nuance and cohesion for sharper academic writing.",
    samples: ["mitigate", "advocate", "coherent"],
  },
  C2: {
    tier: "Mastery",
    description: "Rare, high-register words that mark true academic mastery.",
    samples: ["ubiquitous", "exacerbate", "pragmatic"],
  },
};

export function formatLevel(band: Band): Level {
  return LEVEL_OF[band];
}

/** URL slug for a level scope (`level-c1`). */
export function levelSlug(band: Band): string {
  return LEVEL_OF[band].toLowerCase();
}

/** Internal manifest key for a band ("6.0"); never shown to learners. */
export function bandKey(band: Band): "6.0" | "7.0" | "8.0" {
  return band.toFixed(1) as "6.0" | "7.0" | "8.0";
}

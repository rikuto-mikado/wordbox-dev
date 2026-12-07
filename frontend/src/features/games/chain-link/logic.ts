/**
 * Chain Link rules — pure: link extraction, round building, tap resolution.
 *
 * A focus word sits at the centre with 6 orbit nodes: up to 3 valid links
 * (academic paraphrases `≈ alleviate` and collocation partners `～ the impact of`)
 * and decoys drawn from unrelated words' own links in the same mix of kinds,
 * so the shape of a node never gives the answer away. Only enriched words can
 * be asked.
 */
import { shuffle, type Rng } from "@/lib/random";
import type { WordEntry } from "@/types";
import { blankOut, rankedDistractors } from "../../drill/engine";
import { FAST_BONUS_POINTS } from "../engine/scoring";

export const ORBIT_NODES = 6;
export const MAX_LINKS = 3;
/** Wrong taps allowed per round before the answer is revealed */
export const ROUND_MISTAKES = 2;
/** Clearing a round without a wrong tap earns PERFECT (paid like FAST BONUS) */
export const PERFECT_BONUS = FAST_BONUS_POINTS;

export type LinkKind = "paraphrase" | "collocation";

export interface ChainNode {
  text: string;
  kind: LinkKind;
  valid: boolean;
}

export interface ChainRound {
  word: WordEntry;
  nodes: ChainNode[];
  validCount: number;
}

/** "assess the impact of" → "～ the impact of"; "a holistic approach" → "a holistic ～". */
export function collocationPartner(phrase: string, word: WordEntry): string | null {
  const b = blankOut(phrase, word);
  if (!b) return null;
  const before = b.before.trim();
  const after = b.after.trim();
  if (!before && !after) return null;
  return [before, "～", after].filter(Boolean).join(" ");
}

/** Every valid link for a word, paraphrases first. */
export function chainLinks(word: WordEntry): Omit<ChainNode, "valid">[] {
  const seen = new Set<string>();
  const out: Omit<ChainNode, "valid">[] = [];
  const add = (text: string, kind: LinkKind) => {
    const k = text.toLowerCase();
    if (seen.has(k) || k === word.word.toLowerCase()) return;
    seen.add(k);
    out.push({ text, kind });
  };
  for (const p of word.paraphrases) add(p, "paraphrase");
  for (const c of word.collocations) {
    const partner = collocationPartner(c.phrase, word);
    if (partner) add(partner, "collocation");
  }
  return out;
}

/** A word can anchor a round when it has at least two links to find. */
export function chainEligible(word: WordEntry): boolean {
  return word.enriched && chainLinks(word).length >= 2;
}

export function buildChainRound(word: WordEntry, pool: readonly WordEntry[], rng: Rng): ChainRound | null {
  const links = chainLinks(word);
  if (links.length < 2) return null;
  // Prefer 2 paraphrases + 1 collocation so both kinds get practised.
  const paras = shuffle(links.filter((l) => l.kind === "paraphrase"), rng);
  const colls = shuffle(links.filter((l) => l.kind === "collocation"), rng);
  const valid = [...paras.slice(0, 2), ...colls.slice(0, 1)];
  for (const l of [...paras.slice(2), ...colls.slice(1)]) if (valid.length < MAX_LINKS) valid.push(l);

  // Decoys mirror the valid mix of kinds.
  const taken = new Set([word.word, ...links.map((l) => l.text)].map((s) => s.toLowerCase()));
  const wantColl = valid.filter((l) => l.kind === "collocation").length;
  const needed = ORBIT_NODES - valid.length;
  const decoyParas: string[] = [];
  const decoyColls: string[] = [];
  for (const w of rankedDistractors(word, pool, rng)) {
    if (!w.enriched) continue;
    for (const l of chainLinks(w)) {
      const k = l.text.toLowerCase();
      if (taken.has(k)) continue;
      taken.add(k);
      (l.kind === "paraphrase" ? decoyParas : decoyColls).push(l.text);
    }
    if (decoyParas.length >= needed && decoyColls.length >= needed) break;
  }
  const decoys: ChainNode[] = [
    ...decoyColls.slice(0, wantColl).map((text) => ({ text, kind: "collocation" as const, valid: false })),
  ];
  for (const text of decoyParas) if (decoys.length < needed) decoys.push({ text, kind: "paraphrase", valid: false });
  for (const text of decoyColls.slice(wantColl)) if (decoys.length < needed) decoys.push({ text, kind: "collocation", valid: false });
  if (decoys.length < 2) return null;

  const nodes = shuffle([...valid.map((l) => ({ ...l, valid: true })), ...decoys], rng);
  return { word, nodes, validCount: valid.length };
}

export function nextChainRound(nextWord: () => WordEntry, pool: readonly WordEntry[], rng: Rng): ChainRound | null {
  for (let i = 0; i < 12; i++) {
    const round = buildChainRound(nextWord(), pool, rng);
    if (round) return round;
  }
  return null;
}

// --- Tap resolution --------------------------------------------------------

export interface ChainProgress {
  /** Node indices linked into the chain, in tap order */
  linked: number[];
  /** Node indices tapped wrongly */
  wrong: number[];
  status: "open" | "complete" | "failed";
}

export type TapOutcome = "link" | "complete" | "wrong" | "failed" | "ignored";

export const initProgress = (): ChainProgress => ({ linked: [], wrong: [], status: "open" });

export function tapNode(round: ChainRound, p: ChainProgress, index: number): { progress: ChainProgress; outcome: TapOutcome } {
  const node = round.nodes[index];
  if (!node || p.status !== "open" || p.linked.includes(index) || p.wrong.includes(index)) return { progress: p, outcome: "ignored" };
  if (node.valid) {
    const linked = [...p.linked, index];
    const complete = linked.length === round.validCount;
    return { progress: { ...p, linked, status: complete ? "complete" : "open" }, outcome: complete ? "complete" : "link" };
  }
  const wrong = [...p.wrong, index];
  const failed = wrong.length >= ROUND_MISTAKES;
  return { progress: { ...p, wrong, status: failed ? "failed" : "open" }, outcome: failed ? "failed" : "wrong" };
}

/** Orbit position (percent of the field) for node `i` of `n`, starting at 12 o'clock. */
export function orbitPoint(i: number, n: number, radius = 38): { x: number; y: number } {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  return { x: 50 + Math.cos(a) * radius, y: 50 + Math.sin(a) * radius };
}

/**
 * Portrait orbit (phone-width fields, which are 3:4): an ellipse in percent of the
 * field, `rx` of the width and `ry` of the height. Nodes sit on a top arc and a
 * bottom arc (-145°…-35° and 35°…145°), never level with the centre card, so on a
 * 360px screen they clear the focus word and stay on-screen. Order is clockwise
 * from the top-left.
 */
export const PORTRAIT_ORBIT = { rx: 37, ry: 42 } as const;

export function portraitPoint(i: number, n: number, rx: number = PORTRAIT_ORBIT.rx, ry: number = PORTRAIT_ORBIT.ry): { x: number; y: number } {
  const top = Math.ceil(n / 2);
  const onTop = i < top;
  const k = onTop ? top : n - top;
  const j = onTop ? i : i - top;
  const spread = (from: number, to: number) => (k === 1 ? (from + to) / 2 : from + ((to - from) * j) / (k - 1));
  const deg = onTop ? spread(-145, -35) : spread(35, 145);
  const a = (deg * Math.PI) / 180;
  return { x: 50 + Math.cos(a) * rx, y: 50 + Math.sin(a) * ry };
}

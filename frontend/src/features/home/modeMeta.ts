import type { IconName } from "@/components";
import { MODE_IDS, type ModeId } from "@/lib/modes";

export type ModeGroup = "study" | "arcade";

export interface ModeMeta {
  label: string;
  icon: IconName;
  group: ModeGroup;
  /** Short evocative line on the mode card */
  tagline: string;
  /** Fuller one-line description (shown for the active mode on phones) */
  blurb: string;
}

export const MODE_META: Record<ModeId, ModeMeta> = {
  flashcard: {
    label: "Flashcard",
    icon: "layers",
    group: "study",
    tagline: "Known or not — misses loop back",
    blurb: "Known or Unknown — misses loop back until the whole deck is clear.",
  },
  drill: {
    label: "Drill",
    icon: "bolt",
    group: "study",
    tagline: "Four choices, instant feedback",
    blurb: "Four choices, instant feedback: meaning, paraphrase and cloze.",
  },
  "beat-drop": {
    label: "Beat Drop",
    icon: "lanes",
    group: "arcade",
    tagline: "Strike it before it lands",
    blurb: "Strike the falling answer before it lands. Hit it high for FAST BONUS.",
  },
  "type-rush": {
    label: "Type Rush",
    icon: "keyboard",
    group: "arcade",
    tagline: "Meaning in, spelling out",
    blurb: "Meaning in, spelling out — it submits itself on the last letter.",
  },
  blitz: {
    label: "Blitz",
    icon: "swap",
    group: "arcade",
    tagline: "True or false, against the fuse",
    blurb: "True or False? Judge each pairing before the fuse burns out.",
  },
  "match-grid": {
    label: "Match Grid",
    icon: "grid",
    group: "arcade",
    tagline: "Clear pairs on a living board",
    blurb: "Pair words with meanings on a 12-tile board that refills as you clear it.",
  },
  "chain-link": {
    label: "Chain Link",
    icon: "link",
    group: "arcade",
    tagline: "Link every orbiting paraphrase",
    blurb: "Link every academic paraphrase and collocation orbiting the focus word.",
  },
};

export const MODE_GROUPS: { id: ModeGroup; label: string; modes: ModeId[] }[] = [
  { id: "study", label: "Core Study", modes: MODE_IDS.filter((m) => MODE_META[m].group === "study") },
  { id: "arcade", label: "Arcade", modes: MODE_IDS.filter((m) => MODE_META[m].group === "arcade") },
];

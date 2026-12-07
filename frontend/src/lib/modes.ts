/** Every launchable mode. The id doubles as its route: `#/<id>?scope=…`. */
export const MODE_IDS = ["flashcard", "drill", "beat-drop", "type-rush", "blitz", "match-grid", "chain-link"] as const;

export type ModeId = (typeof MODE_IDS)[number];

export function parseModeId(raw: string | null): ModeId | null {
  return MODE_IDS.find((m) => m === raw) ?? null;
}

/**
 * Pronunciation playback boundary (reserved for Phase 4 TTS via Cloudflare R2).
 * v1 ships the no-op implementation; UI should gate any "play" affordance on
 * `canPlay(word)` so nothing renders until real audio exists.
 */
import type { WordEntry } from "@/types";

export type AccentPreference = "uk" | "us";

export interface AudioService {
  canPlay(word: WordEntry, accent: AccentPreference): boolean;
  play(word: WordEntry, accent: AccentPreference): Promise<void>;
  stop(): void;
}

export const noopAudioService: AudioService = {
  canPlay: () => false,
  play: () => Promise.resolve(),
  stop: () => undefined,
};

export const audioService: AudioService = noopAudioService;

/**
 * Procedural sound effects via the Web Audio API.
 * Zero audio assets, zero licensing, sub-frame latency.
 *
 * Every voice is scheduled against `AudioContext.currentTime`, auto-stops, and
 * disconnects itself on `ended`, so no nodes leak. A soft voice cap protects
 * against pile-ups during very fast typing.
 */

export type SeName =
  | "tap"
  | "toggle"
  | "flip"
  | "correct"
  | "miss"
  | "keystroke"
  | "typo"
  | "fever"
  | "highScore"
  | "countdown"
  | "go";

export interface SePlayOptions {
  /** Current combo count — drives the rising pitch of `correct`. */
  combo?: number;
}

type Wave = OscillatorType;

interface ToneSpec {
  freq: number;
  /** Optional end frequency for a pitch glide. */
  toFreq?: number;
  type?: Wave;
  /** Seconds from "now" */
  at?: number;
  duration: number;
  gain: number;
  attack?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
}

/** Major pentatonic steps (semitones) — any run of correct answers sounds musical. */
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
const BASE_HZ = 523.25; // C5
const MAX_VOICES = 32;

const semitone = (base: number, steps: number) => base * 2 ** (steps / 12);

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  if (typeof globalThis.AudioContext === "function") return globalThis.AudioContext;
  const legacy = (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  return legacy ?? null;
}

export class SynthSe {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;
  private enabled = true;
  private volume = 0.6;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.ctx?.suspend().catch(() => undefined);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.01);
  }

  /**
   * Create/resume the context inside a user gesture (required by iOS Safari &
   * Chrome autoplay policy). Safe to call repeatedly.
   */
  unlock(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state !== "running") ctx.resume().catch(() => undefined);
  }

  play(name: SeName, options: SePlayOptions = {}): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running") ctx.resume().catch(() => undefined);

    switch (name) {
      case "tap":
        this.tone({ freq: 1320, type: "sine", duration: 0.045, gain: 0.12, attack: 0.002 });
        break;
      case "toggle":
        this.tone({ freq: 660, type: "sine", duration: 0.05, gain: 0.1 });
        this.tone({ freq: 990, type: "sine", at: 0.045, duration: 0.07, gain: 0.1 });
        break;
      case "flip":
        this.noiseBurst({ duration: 0.11, gain: 0.08, filter: { type: "bandpass", freq: 1800, q: 0.9 }, sweepTo: 4200 });
        break;
      case "correct":
        this.correct(options.combo ?? 0);
        break;
      case "miss":
        this.tone({ freq: 150, toFreq: 52, type: "sine", duration: 0.22, gain: 0.32, attack: 0.003 });
        this.noiseBurst({ duration: 0.06, gain: 0.07, filter: { type: "lowpass", freq: 600 } });
        break;
      case "keystroke":
        this.tone({ freq: 2100, type: "triangle", duration: 0.022, gain: 0.05, attack: 0.001 });
        break;
      case "typo":
        this.tone({
          freq: 196,
          type: "square",
          duration: 0.06,
          gain: 0.07,
          attack: 0.002,
          filter: { type: "lowpass", freq: 900 },
        });
        break;
      case "fever":
        [0, 4, 7, 12, 16].forEach((st, i) =>
          this.tone({ freq: semitone(BASE_HZ, st), type: "triangle", at: i * 0.045, duration: 0.16, gain: 0.11 }),
        );
        this.noiseBurst({ at: 0.18, duration: 0.35, gain: 0.03, filter: { type: "highpass", freq: 6000 } });
        break;
      case "highScore": {
        const notes = [0, 4, 7, 12];
        notes.forEach((st, i) =>
          this.tone({ freq: semitone(BASE_HZ, st), type: "triangle", at: i * 0.09, duration: 0.18, gain: 0.13 }),
        );
        [12, 16, 19].forEach((st) =>
          this.tone({ freq: semitone(BASE_HZ, st), type: "sine", at: 0.38, duration: 0.7, gain: 0.08, attack: 0.01 }),
        );
        break;
      }
      case "countdown":
        this.tone({ freq: 660, type: "sine", duration: 0.09, gain: 0.14 });
        break;
      case "go":
        this.tone({ freq: 1320, type: "sine", duration: 0.16, gain: 0.16 });
        this.tone({ freq: 1980, type: "sine", duration: 0.12, gain: 0.05 });
        break;
    }
  }

  /** Release the audio context entirely (e.g. on app teardown in tests). */
  dispose(): void {
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.voices = 0;
  }

  // -------------------------------------------------------------------------

  private correct(combo: number): void {
    const step = PENTATONIC[Math.min(Math.max(combo, 0), PENTATONIC.length - 1)] ?? 0;
    const f = semitone(BASE_HZ, step);
    this.tone({ freq: f, type: "sine", duration: 0.16, gain: 0.16, attack: 0.003 });
    this.tone({ freq: f * 2, type: "triangle", duration: 0.09, gain: 0.04, attack: 0.002 });
    if (combo >= 10) this.tone({ freq: semitone(f, 7), type: "sine", at: 0.03, duration: 0.14, gain: 0.06 });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor({ latencyHint: "interactive" });
      const master = ctx.createGain();
      master.gain.value = this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      master.connect(comp).connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    return this.noise;
  }

  private acquireVoice(): boolean {
    if (this.voices >= MAX_VOICES) return false;
    this.voices++;
    return true;
  }

  private envelope(ctx: AudioContext, start: number, duration: number, peak: number, attack: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    return g;
  }

  private tone(spec: ToneSpec): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.acquireVoice()) return;
    const start = ctx.currentTime + 0.001 + (spec.at ?? 0);
    const end = start + spec.duration;

    const osc = ctx.createOscillator();
    osc.type = spec.type ?? "sine";
    osc.frequency.setValueAtTime(spec.freq, start);
    if (spec.toFreq) osc.frequency.exponentialRampToValueAtTime(spec.toFreq, end);

    const env = this.envelope(ctx, start, spec.duration, spec.gain, spec.attack ?? 0.005);
    let tail: AudioNode = osc;
    let filter: BiquadFilterNode | null = null;
    if (spec.filter) {
      filter = ctx.createBiquadFilter();
      filter.type = spec.filter.type;
      filter.frequency.value = spec.filter.freq;
      filter.Q.value = spec.filter.q ?? 0.7;
      tail = tail.connect(filter);
    }
    tail.connect(env).connect(master);

    osc.onended = () => {
      osc.disconnect();
      filter?.disconnect();
      env.disconnect();
      this.voices--;
    };
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private noiseBurst(spec: {
    at?: number;
    duration: number;
    gain: number;
    filter: { type: BiquadFilterType; freq: number; q?: number };
    sweepTo?: number;
  }): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.acquireVoice()) return;
    const start = ctx.currentTime + 0.001 + (spec.at ?? 0);
    const end = start + spec.duration;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = spec.filter.type;
    filter.Q.value = spec.filter.q ?? 0.7;
    filter.frequency.setValueAtTime(spec.filter.freq, start);
    if (spec.sweepTo) filter.frequency.exponentialRampToValueAtTime(spec.sweepTo, end);
    const env = this.envelope(ctx, start, spec.duration, spec.gain, 0.004);
    src.connect(filter).connect(env).connect(master);

    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
      this.voices--;
    };
    src.start(start);
    src.stop(end + 0.02);
  }
}

export const synthSe = new SynthSe();

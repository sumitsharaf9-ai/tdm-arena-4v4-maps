/**
 * Tiny fully-synthesised sound engine. No audio files: every effect is built
 * from a shared noise buffer and a handful of oscillators, so the whole game
 * stays offline-friendly and tiny. Nodes are one-shot and self-releasing.
 */

export type ShotKind = "rifle" | "smg" | "dmr" | "shotgun" | "pistol";

interface Ctor {
  new (contextOptions?: AudioContextOptions): AudioContext;
}

function audioCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private paused = false;

  constructor() {
    try {
      const Ctor = audioCtor();
      if (!Ctor) return;
      const ctx = new Ctor({ latencyHint: "interactive" });
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 7;
      comp.attack.value = 0.003;
      comp.release.value = 0.16;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.master = master;
      this.noise = this.makeNoise(ctx);
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly brown-tinted noise reads warmer and less harsh on phone speakers.
      last = last * 0.35 + white * 0.65;
      data[i] = last;
    }
    return buf;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend().catch(() => undefined);
    else if (this.enabled) void this.ctx.resume().catch(() => undefined);
  }

  /** Resume after any user gesture; safe to call repeatedly. */
  unlock(): void {
    if (this.ctx && this.ctx.state === "suspended" && !this.paused) {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.noise = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }

  private get live(): AudioContext | null {
    if (!this.enabled || this.paused || !this.ctx || !this.master) return null;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    return this.ctx;
  }

  private noiseBurst(ctx: AudioContext, at: number, dur: number, gain: number, gainEnd: number, filter: BiquadFilterType, freq: number, q: number, rate = 1): void {
    if (!this.noise || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter();
    flt.type = filter;
    flt.frequency.value = freq;
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gain), at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainEnd), at + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(at, Math.random() * 0.3);
    src.stop(at + dur + 0.02);
  }

  private thump(ctx: AudioContext, at: number, from: number, to: number, dur: number, gain: number, type: OscillatorType = "sine"): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gain), at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  private blip(ctx: AudioContext, at: number, freq: number, dur: number, gain: number, type: OscillatorType = "triangle", freqTo?: number): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (freqTo) osc.frequency.exponentialRampToValueAtTime(freqTo, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  shot(kind: ShotKind, volume = 1): void {
    const ctx = this.live;
    const g = Math.max(0, Math.min(1.2, volume)) * 0.85;
    if (!ctx || g <= 0.005) return;
    const t = ctx.currentTime + 0.001;
    switch (kind) {
      case "rifle":
        this.noiseBurst(ctx, t, 0.13, 0.42 * g, 0.0008, "lowpass", 2900, 0.8, 1.1);
        this.noiseBurst(ctx, t, 0.035, 0.3 * g, 0.001, "bandpass", 1800, 0.7, 1.4);
        this.thump(ctx, t, 112, 44, 0.13, 0.4 * g);
        break;
      case "smg":
        this.noiseBurst(ctx, t, 0.075, 0.3 * g, 0.0007, "bandpass", 2400, 0.9, 1.25);
        this.thump(ctx, t, 140, 60, 0.07, 0.25 * g);
        break;
      case "dmr":
        this.noiseBurst(ctx, t, 0.22, 0.55 * g, 0.0008, "lowpass", 2100, 0.7, 0.85);
        this.noiseBurst(ctx, t, 0.03, 0.4 * g, 0.001, "highpass", 2600, 0.7, 1.4);
        this.thump(ctx, t, 92, 34, 0.22, 0.5 * g);
        break;
      case "shotgun":
        this.noiseBurst(ctx, t, 0.34, 0.62 * g, 0.0008, "lowpass", 1500, 0.6, 0.7);
        this.thump(ctx, t, 78, 28, 0.28, 0.6 * g);
        break;
      default:
        this.noiseBurst(ctx, t, 0.095, 0.32 * g, 0.0008, "bandpass", 2700, 0.9, 1.35);
        this.thump(ctx, t, 160, 65, 0.08, 0.24 * g);
    }
  }

  reload(seconds: number): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    this.noiseBurst(ctx, t, 0.035, 0.18, 0.001, "bandpass", 1500, 1.2, 1.5);
    this.noiseBurst(ctx, t + Math.min(0.35, seconds * 0.25), 0.03, 0.14, 0.001, "bandpass", 900, 1.2, 1.3);
    const end = Math.max(0.4, seconds * 0.82);
    this.noiseBurst(ctx, t + end, 0.05, 0.24, 0.001, "bandpass", 1900, 1.4, 1.6);
    this.blip(ctx, t + end + 0.02, 520, 0.05, 0.06, "square", 720);
  }

  dryFire(): void {
    const ctx = this.live;
    if (!ctx) return;
    this.noiseBurst(ctx, ctx.currentTime + 0.001, 0.025, 0.16, 0.001, "bandpass", 2100, 2, 1.7);
  }

  hit(headshot: boolean): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    this.blip(ctx, t, headshot ? 1520 : 1040, 0.055, 0.16, "triangle", headshot ? 1900 : 1200);
    this.noiseBurst(ctx, t, 0.03, 0.1, 0.001, "highpass", 3200, 0.7, 1.5);
  }

  kill(): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    this.blip(ctx, t, 880, 0.09, 0.15, "triangle", 1320);
    this.blip(ctx, t + 0.08, 1320, 0.14, 0.15, "triangle", 1760);
  }

  hurt(volume = 1): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    this.thump(ctx, t, 150, 62, 0.16, 0.3 * volume);
    this.noiseBurst(ctx, t, 0.09, 0.18 * volume, 0.0008, "lowpass", 900, 0.7, 0.9);
  }

  impact(volume = 1): void {
    const ctx = this.live;
    if (!ctx) return;
    this.noiseBurst(ctx, ctx.currentTime + 0.001, 0.045, 0.1 * volume, 0.0008, "bandpass", 2200, 1.3, 1.2);
  }

  spawn(): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    this.blip(ctx, t, 420, 0.22, 0.1, "sine", 880);
    this.blip(ctx, t + 0.06, 640, 0.22, 0.06, "triangle", 1280);
  }

  whistle(start: boolean): void {
    const ctx = this.live;
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    if (start) {
      this.blip(ctx, t, 1850, 0.12, 0.09, "square", 1900);
      this.blip(ctx, t + 0.16, 1850, 0.3, 0.09, "square", 1850);
    } else {
      for (let i = 0; i < 3; i++) {
        this.blip(ctx, t + i * 0.24, i === 2 ? 1500 : 1750, i === 2 ? 0.5 : 0.14, 0.09, "square", i === 2 ? 1200 : 1750);
      }
    }
  }

  countBeep(final: boolean): void {
    const ctx = this.live;
    if (!ctx) return;
    this.blip(ctx, ctx.currentTime + 0.001, final ? 1320 : 660, final ? 0.2 : 0.08, 0.09, "triangle", final ? 1760 : 660);
  }
}

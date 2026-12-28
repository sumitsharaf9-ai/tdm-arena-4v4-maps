// Procedural WebAudio sound effects – no asset files, very light CPU.
class AudioFx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  volume = 0.7;
  budget = 0;
  lastBudgetReset = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.6;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private allow() {
    const now = performance.now();
    if (now - this.lastBudgetReset > 100) {
      this.lastBudgetReset = now;
      this.budget = 0;
    }
    return this.budget++ < 7;
  }

  private burst(freq: number, dur: number, gain: number, pan = 0, type: BiquadFilterType = 'lowpass', q = 1, tone = 0) {
    const c = this.ctx;
    if (!c || !this.master || !this.noise) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    let last: AudioNode = g;
    src.connect(f);
    f.connect(g);
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      last = p;
    }
    last.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
    if (tone > 0) {
      const o = c.createOscillator();
      const og = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(tone, t);
      o.frequency.exponentialRampToValueAtTime(tone * 0.3, t + dur * 0.8);
      og.gain.setValueAtTime(gain * 0.6, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.8);
      o.connect(og);
      og.connect(last === g ? this.master : last);
      o.start(t);
      o.stop(t + dur);
    }
  }

  shot(kind: number, vol = 1, pan = 0) {
    if (!this.ctx || vol < 0.04 || !this.allow()) return;
    switch (kind) {
      case 2: this.burst(4200, 0.09, 0.5 * vol, pan, 'lowpass', 1, 260); break; // smg
      case 3: this.burst(2400, 0.28, 1.0 * vol, pan, 'lowpass', 1, 90); break; // shotgun
      case 4: this.burst(1800, 0.55, 1.1 * vol, pan, 'lowpass', 1, 70); break; // sniper
      case 5: this.burst(3000, 0.16, 0.8 * vol, pan, 'lowpass', 1, 130); break; // dmr
      case 6: this.burst(3600, 0.11, 0.5 * vol, pan, 'lowpass', 1, 220); break; // pistol
      default: this.burst(3200, 0.13, 0.7 * vol, pan, 'lowpass', 1, 170); // rifle
    }
  }
  hit(head: boolean) {
    if (!this.ctx) return;
    this.burst(head ? 3800 : 2400, 0.07, 0.5, 0, 'bandpass', 6, head ? 1500 : 900);
  }
  hurt() {
    this.burst(500, 0.18, 0.7, 0, 'lowpass', 1, 120);
  }
  kill() {
    if (!this.ctx) return;
    this.burst(3000, 0.18, 0.5, 0, 'bandpass', 5, 1200);
    setTimeout(() => this.burst(4000, 0.2, 0.5, 0, 'bandpass', 5, 1800), 90);
  }
  reload() {
    this.burst(1800, 0.05, 0.4, 0, 'bandpass', 4);
    setTimeout(() => this.burst(1400, 0.06, 0.45, 0, 'bandpass', 4), 700);
  }
  click() {
    this.burst(2600, 0.03, 0.3, 0, 'bandpass', 3);
  }
  step(vol: number, pan: number) {
    if (vol < 0.05 || !this.allow()) return;
    this.burst(380, 0.06, 0.18 * vol, pan, 'lowpass');
  }
  boom(vol: number, pan: number) {
    if (!this.ctx || vol < 0.04) return;
    this.burst(900, 0.8, 1.3 * vol, pan, 'lowpass', 1, 55);
  }
  tick() {
    this.burst(2200, 0.04, 0.25, 0, 'bandpass', 3);
  }
}

export const sfx = new AudioFx();

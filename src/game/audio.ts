/** Procedural WebAudio: sfx, engine/wind ambience and generative music. No assets needed. */
class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxG!: GainNode;
  musG!: GainNode;
  ambG!: GainNode;
  noiseBuf!: AudioBuffer;
  vol = { master: 0.7, music: 0.45, sfx: 0.8 };
  last: Record<string, number> = {};
  intensity = 0;
  engLevel = 0;
  engGain!: GainNode;
  windGain!: GainNode;
  engFilter!: BiquadFilterNode;
  nextNote = 0;
  step = 0;
  muted = false;
  timer: number | null = null;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.sfxG = ctx.createGain();
      this.musG = ctx.createGain();
      this.ambG = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 5;
      this.sfxG.connect(comp);
      this.musG.connect(comp);
      this.ambG.connect(comp);
      comp.connect(this.master);
      this.master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b = (b + 0.02 * w) / 1.02;
        d[i] = w * 0.5 + b * 3;
      }
      this.applyVol();
      this.startAmbient();
      this.nextNote = ctx.currentTime + 0.2;
      this.timer = window.setInterval(() => this.tickMusic(), 120);
    } catch {
      this.ctx = null;
    }
  }
  setVol(master: number, music: number, sfx: number) {
    this.vol = { master, music, sfx };
    this.applyVol();
  }
  applyVol() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vol.master;
    this.sfxG.gain.value = this.vol.sfx;
    this.musG.gain.value = this.vol.music * 0.5;
    this.ambG.gain.value = this.vol.sfx * 0.9;
  }
  startAmbient() {
    const ctx = this.ctx!;
    const mk = (f: number, type: BiquadFilterType, q = 0.7) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(fl);
      fl.connect(g);
      g.connect(this.ambG);
      s.start();
      return { g, fl };
    };
    const e = mk(180, "lowpass");
    this.engGain = e.g;
    this.engFilter = e.fl;
    const w = mk(900, "bandpass", 0.5);
    this.windGain = w.g;
  }
  setEngine(level: number, active: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(active ? 0.22 + level * 0.18 : 0, t, 0.3);
    this.engFilter.frequency.setTargetAtTime(140 + level * 120, t, 0.3);
    this.windGain.gain.setTargetAtTime(active ? 0.035 + level * 0.05 : 0, t, 0.5);
  }
  gate(name: string, gap: number) {
    const now = performance.now() / 1000;
    if ((this.last[name] ?? 0) + gap > now) return false;
    this.last[name] = now;
    return true;
  }
  noise(dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, delay = 0, q = 1) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfxG);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }
  tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0, dest?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest ?? this.sfxG);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  play(name: string, vol = 1) {
    if (!this.ctx || this.muted) return;
    const v = vol;
    switch (name) {
      case "gatling":
        if (!this.gate(name, 0.045)) return;
        this.noise(0.05, "highpass", 2500, 1500, 0.1 * v);
        this.tone("square", 200, 90, 0.05, 0.05 * v);
        break;
      case "flak":
        if (!this.gate(name, 0.06)) return;
        this.noise(0.18, "lowpass", 1400, 200, 0.28 * v);
        this.tone("sine", 120, 40, 0.2, 0.3 * v);
        break;
      case "missile":
        if (!this.gate(name, 0.08)) return;
        this.noise(0.55, "bandpass", 500, 3000, 0.16 * v, 0, 2);
        this.tone("sawtooth", 120, 300, 0.3, 0.05 * v);
        break;
      case "tesla":
        if (!this.gate(name, 0.07)) return;
        this.tone("sawtooth", 500, 2200, 0.12, 0.08 * v);
        this.noise(0.14, "bandpass", 3000, 800, 0.12 * v, 0, 3);
        break;
      case "rail":
        this.tone("sine", 1100, 50, 0.6, 0.4 * v);
        this.noise(0.5, "lowpass", 4000, 100, 0.4 * v);
        this.tone("sawtooth", 80, 30, 0.4, 0.2 * v);
        break;
      case "enemyShot":
        if (!this.gate(name, 0.09)) return;
        this.tone("square", 420, 160, 0.06, 0.03 * v);
        break;
      case "explode":
        if (!this.gate(name, 0.04)) return;
        this.noise(0.45, "lowpass", 1800, 120, 0.4 * v);
        this.tone("sine", 90, 30, 0.35, 0.35 * v);
        break;
      case "big":
        this.noise(1.3, "lowpass", 2400, 60, 0.7 * v);
        this.tone("sine", 70, 22, 1, 0.6 * v);
        this.noise(0.8, "lowpass", 900, 60, 0.4 * v, 0.2);
        break;
      case "hit":
        if (!this.gate(name, 0.05)) return;
        this.tone("triangle", 1500, 700, 0.05, 0.05 * v);
        break;
      case "bldHit":
        if (!this.gate(name, 0.07)) return;
        this.noise(0.1, "bandpass", 900, 400, 0.18 * v);
        this.tone("triangle", 220, 120, 0.08, 0.15 * v);
        break;
      case "build":
        this.noise(0.06, "highpass", 3000, 2000, 0.2 * v);
        this.tone("triangle", 330, 220, 0.12, 0.2 * v);
        this.tone("triangle", 520, 440, 0.1, 0.15 * v, 0.09);
        break;
      case "upgrade":
        [523, 659, 784, 1046].forEach((f, i) => this.tone("triangle", f, f * 1.01, 0.18, 0.16 * v, i * 0.07));
        break;
      case "sell":
        this.tone("triangle", 700, 300, 0.2, 0.15 * v);
        break;
      case "coin":
        if (!this.gate(name, 0.08)) return;
        this.tone("square", 1200, 1250, 0.07, 0.04 * v);
        this.tone("square", 1800, 1850, 0.12, 0.04 * v, 0.06);
        break;
      case "error":
        this.tone("square", 150, 110, 0.18, 0.1 * v);
        break;
      case "click":
        this.tone("triangle", 700, 600, 0.04, 0.08 * v);
        break;
      case "heal":
        if (!this.gate(name, 0.4)) return;
        this.tone("sine", 660, 990, 0.25, 0.07 * v);
        break;
      case "shield":
        if (!this.gate(name, 0.08)) return;
        this.tone("sine", 900, 1500, 0.1, 0.07 * v);
        break;
      case "horn":
        this.tone("sawtooth", 98, 98, 1.1, 0.14 * v);
        this.tone("sawtooth", 147, 147, 1.1, 0.1 * v);
        this.noise(1, "lowpass", 400, 300, 0.05 * v);
        break;
      case "boss":
        for (let i = 0; i < 3; i++) {
          this.tone("sawtooth", 62, 55, 0.7, 0.2 * v, i * 0.85);
          this.tone("square", 93, 82, 0.7, 0.07 * v, i * 0.85);
        }
        break;
      case "warn":
        if (!this.gate(name, 0.3)) return;
        this.tone("square", 880, 880, 0.12, 0.05 * v);
        this.tone("square", 660, 660, 0.12, 0.05 * v, 0.15);
        break;
      case "victory":
        [392, 523, 659, 784, 1046].forEach((f, i) => this.tone("triangle", f, f, 0.35, 0.18 * v, i * 0.12));
        break;
      case "lose":
        [392, 330, 262, 196].forEach((f, i) => this.tone("sawtooth", f, f * 0.98, 0.6, 0.12 * v, i * 0.3));
        break;
      case "bomb":
        if (!this.gate(name, 0.1)) return;
        this.tone("sine", 1400, 300, 0.5, 0.05 * v);
        break;
      case "ability":
        this.tone("sine", 200, 1200, 0.5, 0.25 * v);
        this.noise(0.6, "bandpass", 300, 4000, 0.3 * v, 0, 1.5);
        break;
    }
  }
  /* generative music */
  tickMusic() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const spb = 60 / 84; // beat
    while (this.nextNote < ctx.currentTime + 0.4) {
      const t = this.nextNote;
      const delay = t - ctx.currentTime;
      const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
      const bar = Math.floor(this.step / 8) % 4;
      const ch = chords[bar];
      const mf = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
      if (this.step % 8 === 0) {
        // pad
        for (const n of ch) {
          for (const det of [-6, 6]) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            o.frequency.value = mf(n);
            o.detune.value = det;
            const f = ctx.createBiquadFilter();
            f.type = "lowpass";
            f.frequency.value = 700 + this.intensity * 900;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.05, t + 1.4);
            g.gain.linearRampToValueAtTime(0.0001, t + spb * 8.2);
            o.connect(f);
            f.connect(g);
            g.connect(this.musG);
            o.start(t);
            o.stop(t + spb * 8.3);
          }
        }
        this.tone("sine", mf(ch[0] - 12), mf(ch[0] - 12), spb * 4, 0.3, delay, this.musG);
      }
      // arp
      const arp = [0, 1, 2, 1, 2, 1, 0, 2];
      if (this.intensity > 0.15 || this.step % 2 === 0) {
        const n = ch[arp[this.step % 8]] + 12 + (this.step % 16 > 7 ? 12 : 0);
        this.tone("triangle", mf(n), mf(n), 0.3, 0.07 + this.intensity * 0.07, delay, this.musG);
      }
      if (this.intensity > 0.5 && this.step % 4 === 0) {
        this.tone("sine", 110, 40, 0.18, 0.4, delay, this.musG);
      }
      if (this.intensity > 0.5 && this.step % 2 === 1) this.noiseHat(delay);
      this.step++;
      this.nextNote += spb / 2;
    }
  }
  noiseHat(delay: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f);
    f.connect(g);
    g.connect(this.musG);
    s.start(t);
    s.stop(t + 0.08);
  }
}
export const audio = new AudioSys();

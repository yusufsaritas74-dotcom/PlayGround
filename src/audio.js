// Small procedural Web Audio soundscape: no audio files are loaded.

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.engineOsc = [];
    this.windGain = null;
    this.noiseBuffer = null;
    this.beamNodes = null;
    this.muted = false;
    this.ready = false;
  }

  init() {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(ctx.destination);

      // Noise buffer used for wind, boost whooshes, and impacts.
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;

      // Jet engine: two detuned oscillators through a resonant low-pass.
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 500;
      this.engineFilter.Q.value = 1.8;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 72;
      const gA = ctx.createGain();
      gA.gain.value = 0.36;
      oscA.connect(gA).connect(this.engineFilter);
      oscA.start();

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 108;
      const gB = ctx.createGain();
      gB.gain.value = 0.42;
      oscB.connect(gB).connect(this.engineFilter);
      oscB.start();

      const oscC = ctx.createOscillator();
      oscC.type = 'sine';
      oscC.frequency.value = 42;
      const gC = ctx.createGain();
      gC.gain.value = 0.5;
      oscC.connect(gC).connect(this.engineGain);
      oscC.start();

      this.engineOsc = [
        { osc: oscA, mult: 1 },
        { osc: oscB, mult: 1.5 },
        { osc: oscC, mult: 0.58 },
      ];

      // Wind rush.
      const wind = ctx.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 720;
      windFilter.Q.value = 0.7;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      wind.connect(windFilter).connect(this.windGain).connect(this.master);
      wind.start();

      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
  }

  setEngine(active, speedNorm = 0, boost = false, idle = false) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const target = active ? (idle ? 0.04 : 0.095) : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const base = 62 + speedNorm * 92 + (boost ? 30 : 0);
    for (const item of this.engineOsc) {
      item.osc.frequency.setTargetAtTime(base * item.mult, t, 0.06);
    }
    this.engineFilter.frequency.setTargetAtTime(420 + speedNorm * 520 + (boost ? 760 : 0), t, 0.07);
    const windTarget = active ? (speedNorm * 0.045 + (boost ? 0.075 : 0.012)) : 0;
    this.windGain.gain.setTargetAtTime(windTarget, t, 0.1);
  }

  tone(freq, duration = 0.12, { type = 'sine', volume = 0.2, frequencyEnd = null, delay = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (frequencyEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, frequencyEnd), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  noise(duration = 0.25, { volume = 0.18, from = 1800, to = 300, q = 0.8, delay = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.04);
  }

  click() {
    this.tone(520, 0.06, { type: 'square', volume: 0.06, frequencyEnd: 760 });
  }

  countdown(isGo = false) {
    if (isGo) {
      this.tone(988, 0.55, { type: 'triangle', volume: 0.26 });
      this.tone(1318, 0.55, { type: 'sine', volume: 0.14, delay: 0.02 });
    } else {
      this.tone(660, 0.16, { type: 'triangle', volume: 0.22 });
      this.tone(330, 0.18, { type: 'sine', volume: 0.14 });
    }
  }

  boostStart() {
    this.noise(0.5, { volume: 0.22, from: 500, to: 2600, q: 0.6 });
    this.tone(170, 0.4, { type: 'sawtooth', volume: 0.08, frequencyEnd: 420 });
  }

  ring() {
    this.tone(880, 0.14, { type: 'triangle', volume: 0.18 });
    this.tone(1318, 0.22, { type: 'triangle', volume: 0.18, delay: 0.07 });
    this.tone(1760, 0.26, { type: 'sine', volume: 0.11, delay: 0.14 });
  }

  hit() {
    this.tone(130, 0.24, { type: 'sawtooth', volume: 0.26, frequencyEnd: 44 });
    this.noise(0.22, { volume: 0.28, from: 900, to: 140, q: 0.9 });
  }

  bump() {
    this.tone(190, 0.12, { type: 'triangle', volume: 0.16, frequencyEnd: 90 });
    this.noise(0.12, { volume: 0.12, from: 1200, to: 300, q: 0.8 });
  }

  lap() {
    this.tone(784, 0.16, { type: 'triangle', volume: 0.18 });
    this.tone(1046, 0.26, { type: 'triangle', volume: 0.18, delay: 0.1 });
  }

  beamAlarm() {
    this.tone(220, 0.35, { type: 'sawtooth', volume: 0.17, frequencyEnd: 360 });
    this.tone(330, 0.35, { type: 'sawtooth', volume: 0.12, frequencyEnd: 540, delay: 0.06 });
    this.startBeamHum();
  }

  startBeamHum() {
    if (!this.ready || this.beamNodes) return;
    try {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 86;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 7.5;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 26;
      lfo.connect(lfoGain).connect(osc.frequency);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 460;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.058, ctx.currentTime + 0.25);
      osc.connect(filt).connect(g).connect(this.master);
      osc.start();
      lfo.start();
      this.beamNodes = { osc, lfo, g };
    } catch {
      this.beamNodes = null;
    }
  }

  stopBeamHum() {
    if (!this.beamNodes) return;
    try {
      const { osc, lfo, g } = this.beamNodes;
      const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0.0001, t, 0.08);
      osc.stop(t + 0.5);
      lfo.stop(t + 0.5);
    } catch { /* ignore */ }
    this.beamNodes = null;
  }

  finish(win) {
    this.stopBeamHum();
    const notes = win ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      this.tone(n, 0.34, { type: 'triangle', volume: 0.2, delay: i * 0.11 });
      this.tone(n / 2, 0.34, { type: 'sine', volume: 0.1, delay: i * 0.11 });
    });
  }
}

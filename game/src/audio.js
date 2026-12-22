// audio.js — WebAudio oscillator sound for Sunset Harbor GP.
//
// No audio files: engine hum, drift squeal, item chimes, countdown beeps
// and spin-outs are all synthesised. Browsers require a user gesture
// before audio starts, so the context is created lazily on first input.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.driftOsc = null;
    this.driftGain = null;
  }

  ensure() {
    if (this.ctx || typeof window === "undefined") return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 60;
    const sub = this.ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 30;
    this.engineSub = sub;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();

    // Drift squeal: high triangle with a wobble, gain gated by drifting.
    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;
    this.driftOsc = this.ctx.createOscillator();
    this.driftOsc.type = "triangle";
    this.driftOsc.frequency.value = 1250;
    this.driftOsc.connect(this.driftGain);
    this.driftGain.connect(this.master);
    this.driftOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** Continuous engine + drift sound, called every frame. */
  update(speedPct, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedPct * 210;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.055 + speedPct * 0.05 : 0, t, 0.09);
    this.driftOsc.frequency.setTargetAtTime(1150 + Math.sin(t * 22) * 160, t, 0.03);
    this.driftGain.gain.setTargetAtTime(drifting ? 0.035 : 0, t, 0.05);
  }

  tone(freq, seconds, type = "sine", volume = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, "square", 0.14);
  }

  pickup() {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.15, null, i * 0.07));
  }

  useItem(kind) {
    if (kind === "boost") this.tone(220, 0.5, "sawtooth", 0.12, 880);
    else if (kind === "shield") this.tone(520, 0.35, "sine", 0.14, 1040);
    else if (kind === "gull") this.tone(1500, 0.3, "square", 0.07, 900);
    else if (kind === "oil") this.tone(300, 0.3, "sine", 0.12, 120);
  }

  driftBoost(tier) {
    this.tone(tier >= 2 ? 330 : 262, 0.45, "sawtooth", 0.13, tier >= 2 ? 1320 : 784);
  }

  spin() {
    this.tone(900, 0.7, "triangle", 0.16, 140);
  }

  bump() {
    this.tone(110, 0.16, "square", 0.14, 60);
  }

  lap(final) {
    [523, 659, 784, final ? 1046 : 659].forEach((f, i) =>
      this.tone(f, 0.2, "triangle", 0.15, null, i * 0.1));
  }

  finish() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.32, "triangle", 0.16, null, i * 0.14));
  }
}

// audio.js — procedural WebAudio for Ember Archipelago. No samples, no
// files: engine, wind, sea, rain, stall horn, chimes, splashes, fire
// crackle and a soft menu pad are all synthesised. The engine starts on
// the first user gesture (browser autoplay rules) and M mutes it.

import { clamp, lerp } from './util.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.started = false;
  }

  ensureStarted() {
    if (this.started) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(ctx.destination);

    // Shared noise buffer for wind / sea / rain / splash.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish
      data[i] = last * 1.6;
    }
    this.noiseBuffer = buffer;

    const loopNoise = (type, freq, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      return { src, filter, gain };
    };
    this.wind = loopNoise('bandpass', 620, 0.45);
    this.sea = loopNoise('lowpass', 420);
    this.rain = loopNoise('highpass', 2600, 0.4);

    // Engine: two detuned saws through a lowpass, plus a prop pulse LFO
    // on the gain. Jet swaps the saws for filtered noise roar.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    this.jetNoise = loopNoise('bandpass', 900, 0.35);

    // Stall horn: a reedy square, gated by the flight model.
    this.horn = ctx.createOscillator();
    this.horn.type = 'square'; this.horn.frequency.value = 392;
    this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0;
    this.horn.connect(this.hornGain).connect(this.master);
    this.horn.start();

    this.started = true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }
  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master && !this.muted) this.master.gain.value = this.volume;
  }

  // Called every frame with the flight state; smooths all parameters.
  update(state) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const smooth = (param, value, tc = 0.09) => param.setTargetAtTime(value, t, tc);
    const flying = state.mode === 'flight';
    const throttle = flying ? state.throttle : 0;
    const speed = flying ? state.speed : 0;

    if (state.jet) {
      smooth(this.engineGain.gain, 0);
      smooth(this.jetNoise.gain.gain, flying ? 0.05 + throttle * 0.22 : 0);
      smooth(this.jetNoise.filter.frequency, 620 + throttle * 1500, 0.15);
    } else {
      smooth(this.jetNoise.gain.gain, 0);
      const rpm = flying ? 46 + throttle * 96 + speed * 0.22 : 0;
      smooth(this.engineOsc.frequency, rpm, 0.06);
      smooth(this.engineOsc2.frequency, rpm * 1.5 + 2, 0.06);
      smooth(this.engineFilter.frequency, 300 + throttle * 1150, 0.1);
      smooth(this.engineGain.gain, flying ? 0.028 + throttle * 0.085 : 0);
    }
    smooth(this.wind.gain.gain, flying ? clamp(speed / 95, 0, 1) * 0.16 + state.buffet * 0.05 : 0.012);
    smooth(this.wind.filter.frequency, 420 + speed * 11, 0.2);
    smooth(this.sea.gain.gain, state.nearSea ? 0.055 : 0.012);
    smooth(this.rain.gain.gain, (state.rain || 0) * 0.07);
    smooth(this.hornGain.gain, state.stalled ? 0.035 : 0, 0.03);
  }

  blip(freq = 880, dur = 0.09, gain = 0.08, type = 'sine') {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  chime() { this.blip(1046, 0.16, 0.07); setTimeout(() => this.blip(1568, 0.22, 0.06), 90); }
  click() { this.blip(660, 0.05, 0.045, 'triangle'); }
  deny() { this.blip(196, 0.16, 0.07, 'square'); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.34, 0.085, 'triangle'), i * 130));
  }
  splash(big = false) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.setValueAtTime(big ? 700 : 1100, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(big ? 0.3 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.85);
  }
  thud(hard = false) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hard ? 72 : 96, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(hard ? 0.34 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.35);
  }
  shutter() { this.blip(2100, 0.04, 0.05, 'square'); setTimeout(() => this.blip(1500, 0.05, 0.04, 'square'), 55); }
  winch() { this.blip(440, 0.1, 0.05, 'triangle'); setTimeout(() => this.blip(554, 0.12, 0.05, 'triangle'), 110); }

  // Gentle menu pad: two slow chords, started/stopped with the menus.
  startPad() {
    if (!this.started || this.padNodes) return;
    const ctx = this.ctx;
    const gain = ctx.createGain(); gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.032, ctx.currentTime, 1.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    filter.connect(gain).connect(this.master);
    const oscs = [196, 246.9, 293.7, 392].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      o.connect(filter); o.start();
      return o;
    });
    this.padNodes = { gain, oscs };
  }
  stopPad() {
    if (!this.padNodes) return;
    const { gain, oscs } = this.padNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    setTimeout(() => oscs.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 1400);
    this.padNodes = null;
  }
}

// All sound is synthesised with WebAudio — no audio files. A low sawtooth
// engine whose pitch follows the player's speed, filtered noise for skids,
// short square beeps for the start lights and a two-note chime for a lap.
// Everything is guarded: a browser that refuses an AudioContext just leaves
// the game silent.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
    this.muted = false;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 28;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.4;
      osc.connect(engineFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      osc.start();
      osc2.start();
      this.engineOsc = osc;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Skid noise: a looping buffer of white noise through a bandpass.
      const len = ctx.sampleRate * 1.2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.8;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(skidGain);
      skidGain.connect(ctx.destination);
      noise.start();
      this.skidGain = skidGain;
    } catch {
      this.ctx = null;
    }
  }

  setEngine(speed01, load) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 50 + speed01 * 165 + load * 12;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(320 + speed01 * 900, t, 0.08);
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.028 + load * 0.02, t, 0.09);
  }

  setSkid(amount) {
    if (!this.ctx || !this.skidGain) return;
    const target = this.muted ? 0 : Math.min(0.16, amount * 0.16);
    this.skidGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  beep(final = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = final ? 880 : 440;
    gain.gain.setValueAtTime(this.muted ? 0 : 0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (final ? 0.42 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (final ? 0.45 : 0.2));
  }

  chime() {
    if (!this.ctx) return;
    for (const [i, f] of [660, 990].entries()) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const start = ctx.currentTime + i * 0.09;
      gain.gain.setValueAtTime(this.muted ? 0 : 0.05, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    }
  }

  thud() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(this.muted ? 0 : 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }
}

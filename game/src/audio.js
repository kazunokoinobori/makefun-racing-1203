// Synthesised sound. One job: every sound the game makes, built from
// WebAudio oscillators — no audio files, nothing fetched, nothing to ship.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let noiseBuf = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      engineOsc.connect(lp);
      engineOsc2.connect(lp);
      lp.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch { /* sound is garnish; never break the game */ }
  }

  function noiseBurst(dur, vol, freq) {
    if (!ctx || muted || !noiseBuf) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq || 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.2, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      src.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      src.start();
      src.stop(ctx.currentTime + dur);
    } catch { /* garnish */ }
  }

  return {
    ensure,
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },
    // Continuous engine hum: pitch and loudness follow speed.
    setEngine(speed01, boosting) {
      if (!ctx || !engineOsc || muted) {
        if (engineGain) engineGain.gain.value = 0;
        return;
      }
      const f = 52 + speed01 * 165 + (boosting ? 55 : 0);
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(f * 0.5 + 3, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.028 + speed01 * 0.05, ctx.currentTime, 0.08);
    },
    countdown(final) {
      blip(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.16);
    },
    nearMiss(chain) {
      blip(660 + chain * 90, 0.16, 'sine', 0.22, 990 + chain * 90);
      noiseBurst(0.12, 0.1, 3200);
    },
    pickup() {
      blip(520, 0.12, 'triangle', 0.2, 1040);
    },
    scrape() {
      noiseBurst(0.09, 0.12, 900);
    },
    boost() {
      noiseBurst(0.35, 0.16, 2600);
      blip(180, 0.3, 'sawtooth', 0.1, 720);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => {
        setTimeout(() => blip(f, 0.35, 'triangle', 0.2), i * 110);
      });
    },
  };
}

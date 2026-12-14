// audio.js — tiny WebAudio synth: no audio files, everything is oscillators
// and filtered noise, created lazily on the first user gesture.

let ctx = null;

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null) {
  const ac = ensureContext();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
  amp.gain.setValueAtTime(gain, ac.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + dur);
}

function noiseBurst(dur, gain = 0.1, freq = 900) {
  const ac = ensureContext();
  if (!ac) return;
  const buffer = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start();
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  move() { noiseBurst(0.12, 0.04, 500); },
  hit() { noiseBurst(0.16, 0.16, 700); tone(150, 0.14, 'square', 0.08, 70); },
  crit() { noiseBurst(0.25, 0.2, 1100); tone(880, 0.22, 'sawtooth', 0.08, 220); },
  miss() { noiseBurst(0.14, 0.06, 2400); },
  skill() { tone(440, 0.3, 'sawtooth', 0.07, 990); },
  heal() { tone(523, 0.18, 'sine', 0.09); setTimeout(() => tone(784, 0.24, 'sine', 0.09), 110); },
  death() { tone(300, 0.45, 'triangle', 0.12, 60); },
  turn() { tone(392, 0.14, 'triangle', 0.09); setTimeout(() => tone(587, 0.2, 'triangle', 0.09), 120); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.11), i * 150)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.11), i * 170)); },
};

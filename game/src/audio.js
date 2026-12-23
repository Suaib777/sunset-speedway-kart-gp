// Synthesized sound: no audio files, everything is WebAudio oscillators and
// filtered noise. The engine is a sawtooth whose pitch follows player speed;
// pickups, boosts, spins and the finish get little musical stingers.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let master = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    return;
  }
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 70;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(master);
  engineOsc.start();
}

export function engineSound(speedRatio, boosting, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const pitch = 62 + Math.abs(speedRatio) * (boosting ? 240 : 185);
  engineOsc.frequency.setTargetAtTime(pitch, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.055 + Math.abs(speedRatio) * 0.05 : 0, t, 0.12);
}

function blip(freq, dur, type = 'triangle', vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, filterFreq) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export function playEvent(type) {
  if (!ctx) return;
  switch (type) {
    case 'count': blip(440, 0.16, 'square', 0.1); break;
    case 'go':
      blip(880, 0.5, 'square', 0.14);
      blip(1320, 0.5, 'triangle', 0.1, null, 0.02);
      break;
    case 'pickup':
      blip(784, 0.1, 'triangle', 0.16);
      blip(1047, 0.12, 'triangle', 0.16, null, 0.07);
      blip(1319, 0.18, 'triangle', 0.16, null, 0.14);
      break;
    case 'pepper':
    case 'pad':
      noiseBurst(0.55, 0.22, 900);
      blip(220, 0.55, 'sawtooth', 0.08, 880);
      break;
    case 'bubble': blip(520, 0.35, 'sine', 0.18, 980); break;
    case 'shield-pop': blip(980, 0.25, 'sine', 0.18, 240); noiseBurst(0.2, 0.12, 2400); break;
    case 'syrup': blip(300, 0.3, 'sine', 0.14, 90); break;
    case 'spin': blip(700, 0.7, 'square', 0.08, 140); break;
    case 'melon': blip(392, 0.4, 'sawtooth', 0.1, 1175); break;
    case 'melon-hit': noiseBurst(0.4, 0.26, 500); blip(160, 0.4, 'triangle', 0.2, 60); break;
    case 'lap':
      blip(659, 0.14, 'triangle', 0.16);
      blip(988, 0.22, 'triangle', 0.16, null, 0.11);
      break;
    case 'final-lap':
      for (const [i, f] of [523, 659, 784, 1047].entries()) blip(f, 0.2, 'triangle', 0.16, null, i * 0.1);
      break;
    case 'finish':
      for (const [i, f] of [523, 659, 784, 1047, 784, 1047, 1319].entries()) {
        blip(f, 0.34, 'triangle', 0.17, null, i * 0.13);
      }
      noiseBurst(0.8, 0.1, 3200);
      break;
    case 'bump': noiseBurst(0.12, 0.1, 300); break;
  }
}

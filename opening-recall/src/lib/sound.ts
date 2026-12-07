/** Small synthesised sounds (no audio files): a wooden "tock" for moves, a sharper one for captures. */
let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean) {
  muted = m;
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function knock(freq: number, decay: number, gain: number, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * decay);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 3;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(filter).connect(g).connect(a.destination);
  src.start(t);
}

function tone(freq: number, dur: number, gain: number, delay = 0, type: OscillatorType = 'sine') {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sounds = {
  move: () => knock(900, 0.09, 0.9),
  capture: () => {
    knock(1400, 0.07, 0.9);
    knock(700, 0.1, 0.7, 0.03);
  },
  check: () => {
    knock(1000, 0.08, 0.8);
    tone(880, 0.12, 0.08, 0.02, 'triangle');
  },
  wrong: () => tone(220, 0.25, 0.12, 0, 'triangle'),
  done: () => {
    tone(523, 0.18, 0.1);
    tone(659, 0.18, 0.1, 0.12);
    tone(784, 0.3, 0.1, 0.24);
  },
};

export function playMoveSound(san: string) {
  if (san.includes('+') || san.includes('#')) sounds.check();
  else if (san.includes('x')) sounds.capture();
  else sounds.move();
}

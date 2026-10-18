import { prefs } from './prefs';

export type Cue =
  | 'turn'
  | 'alert'
  | 'roll'
  | 'build'
  | 'robber'
  | 'card'
  | 'offer'
  | 'trade'
  | 'achievement'
  | 'victory'
  | 'chat'
  | 'presence'
  | 'tick';

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function masterGain(): number {
  const { volume, muted } = prefs();
  return muted ? 0 : volume / 100;
}

function tone(ctx: AudioContext, frequency: number, at: number, duration: number, gain = 0.12, type: OscillatorType = 'triangle') {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain * masterGain(), at + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

function rattle(ctx: AudioContext, at: number, gain = 0.25) {
  const length = Math.floor(ctx.sampleRate * 0.03);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  src.buffer = buffer;
  band.type = 'bandpass';
  band.frequency.value = 2200 + Math.random() * 1200;
  amp.gain.value = gain * masterGain();
  src.connect(band).connect(amp).connect(ctx.destination);
  src.start(at);
}

const RECIPES: Record<Cue, (ctx: AudioContext, t: number) => void> = {
  turn: (c, t) => {
    tone(c, 659.25, t, 0.22);
    tone(c, 987.77, t + 0.12, 0.35);
  },
  alert: (c, t) => {
    tone(c, 440, t, 0.15, 0.1);
    tone(c, 440, t + 0.2, 0.15, 0.1);
  },
  roll: (c, t) => {
    [0, 0.07, 0.15, 0.26, 0.4].forEach((d, i) => rattle(c, t + d, 0.3 - i * 0.04));
  },
  build: (c, t) => {
    tone(c, 196, t, 0.16, 0.18, 'sine');
    rattle(c, t, 0.12);
  },
  robber: (c, t) => {
    tone(c, 233.08, t, 0.25, 0.12);
    tone(c, 174.61, t + 0.18, 0.4, 0.12);
  },
  card: (c, t) => {
    tone(c, 880, t, 0.1, 0.08);
    tone(c, 1318.5, t + 0.07, 0.16, 0.08);
  },
  offer: (c, t) => {
    tone(c, 523.25, t, 0.14, 0.09);
    tone(c, 659.25, t + 0.1, 0.2, 0.09);
  },
  trade: (c, t) => {
    tone(c, 783.99, t, 0.12, 0.1);
    tone(c, 1046.5, t + 0.09, 0.24, 0.1);
  },
  achievement: (c, t) => {
    [659.25, 783.99, 987.77].forEach((f, i) => tone(c, f, t + i * 0.09, 0.25, 0.1));
  },
  victory: (c, t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.13, 0.45, 0.12));
  },
  chat: (c, t) => tone(c, 1174.7, t, 0.09, 0.06, 'sine'),
  presence: (c, t) => {
    tone(c, 392, t, 0.12, 0.07, 'sine');
    tone(c, 523.25, t + 0.1, 0.16, 0.07, 'sine');
  },
  tick: (c, t) => tone(c, 1568, t, 0.04, 0.05, 'sine'),
};

export function play(cue: Cue): void {
  if (masterGain() === 0) return;
  const ctx = audio();
  if (!ctx) return;
  RECIPES[cue](ctx, ctx.currentTime);
}

export function unlockAudio(): void {
  audio();
}

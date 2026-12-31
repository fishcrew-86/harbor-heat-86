import type { SfxDef } from './sfxBank';

/** Rain and thunder (#864), made in code. */
function noiseLoop(ctx: BaseAudioContext, sec: number, seed: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  return buffer;
}

function filtered(ctx: BaseAudioContext, buffer: AudioBuffer, type: BiquadFilterType, hz: number, q = 0.6) {
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = buffer;
  src.loop = true;
  filter.type = type;
  filter.frequency.value = hz;
  filter.Q.value = q;
  gain.gain.value = 0;
  src.connect(filter).connect(gain);
  return { src, filter, gain };
}

/** Steady rain: hiss on the street, and a lower drumming under it. Returns every source started. */
function rainBed(ctx: BaseAudioContext, out: AudioNode, t0: number): AudioBufferSourceNode[] {
  const hiss = filtered(ctx, noiseLoop(ctx, 4.7, 8641), 'bandpass', 3000, 0.25);
  const body = filtered(ctx, noiseLoop(ctx, 3.9, 1986), 'bandpass', 620, 0.35);
  hiss.gain.gain.value = 0.045;
  body.gain.gain.value = 0.2;
  // single drops near the ear: short ticks, scattered over a loop of their own
  const drops = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 5.3), ctx.sampleRate), d = drops.getChannelData(0);
  let seed = 77;
  const next = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 420; i++) {
    const at = Math.floor(next() * (d.length - 900)), hz = 900 + next() * 3200, level = 0.05 + 0.3 * next() ** 3;
    for (let k = 0; k < 800; k++) d[at + k] += level * Math.exp(-k / 110) * Math.sin((k * hz * 2 * Math.PI) / ctx.sampleRate);
  }
  const ticks = filtered(ctx, drops, 'highpass', 700);
  ticks.gain.gain.value = 0.16;
  for (const v of [hiss, body, ticks]) {
    v.gain.connect(out);
    v.src.start(t0);
  }
  return [hiss.src, body.src, ticks.src];
}

/** A clap overhead that tears, then rolls away over the harbor. Loudest for the seconds it covers your noise (THUNDER.coverSec). */
function thunder(ctx: BaseAudioContext, out: AudioNode, t0: number): void {
  const long = noiseLoop(ctx, 7, 4242);
  const layer = (type: BiquadFilterType, from: number, to: number, slide: number, level: number, env: [number, number][]) => {
    const v = filtered(ctx, long, type, from);
    v.filter.frequency.setValueAtTime(from, t0);
    v.filter.frequency.exponentialRampToValueAtTime(to, t0 + slide);
    v.gain.gain.setValueAtTime(0.0001, t0);
    for (const [at, share] of env) v.gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, share * level), t0 + at);
    v.gain.connect(out);
    v.src.start(t0);
    v.src.stop(t0 + env[env.length - 1][0] + 0.05);
  };
  layer('highpass', 1500, 500, 0.5, 0.28, [[0.02, 1], [0.07, 0.2], [0.11, 0.9], [0.2, 0.25], [0.26, 0.7], [0.55, 0.12], [1.1, 0]]);
  layer('lowpass', 1300, 260, 2.6, 1.3, [[0.03, 0.9], [0.3, 0.55], [0.5, 1], [0.95, 0.5], [1.3, 0.85], [1.9, 0.45], [2.4, 0.6], [3.2, 0.3], [3.9, 0.36], [5.2, 0.1], [6.4, 0]]);
  layer('lowpass', 150, 90, 3, 1.9, [[0.06, 1], [0.6, 0.6], [1.2, 0.95], [2, 0.5], [2.7, 0.7], [3.6, 0.35], [4.4, 0.3], [6.4, 0]]);
}

export const WEATHER_SFX: Record<string, SfxDef> = {
  thunder: { description: 'Thunder: a tearing clap overhead that rolls away over the harbor', durationSec: 6.5, render: thunder },
  rain: {
    description: 'Steady rain on the street (the game loops it for as long as it rains)', durationSec: 6,
    render: (ctx, out, t0) => { for (const src of rainBed(ctx, out, t0)) src.stop(t0 + 6); },
  },
};

/** The rain you hear: open in the street, dull and quieter under a roof or in a car */
export class RainAudio {
  private readonly gain: GainNode;
  private readonly walls: BiquadFilterNode;
  private stopped: ReturnType<typeof setTimeout> | null = null;
  private sources: AudioBufferSourceNode[] | null = null;

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.walls = ctx.createBiquadFilter();
    this.walls.type = 'lowpass';
    this.walls.connect(this.gain).connect(out);
  }

  /** `amount` 0..1 of a full storm, `cover` 0 in the open to 1 deep under a roof */
  update(amount: number, cover: number): void {
    const now = this.ctx.currentTime;
    if (amount > 0) {
      if (this.stopped) clearTimeout(this.stopped);
      this.stopped = null;
      this.sources ??= rainBed(this.ctx, this.walls, now);
    } else if (this.sources && !this.stopped) {
      this.stopped = setTimeout(() => {
        for (const src of this.sources ?? []) src.stop();
        this.sources = this.stopped = null;
      }, 1500);
    }
    this.gain.gain.setTargetAtTime(amount * (1 - 0.55 * cover), now, 0.25);
    this.walls.frequency.setTargetAtTime(16000 * 0.045 ** cover, now, 0.15);
  }
}

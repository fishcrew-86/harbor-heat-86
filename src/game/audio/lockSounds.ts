import type { SfxDef } from './sfxBank';

/** Picking a lock (#885). Small, close and metallic, and each one different enough to open a lock by ear alone. */

/** A little piece of metal struck: a few ringing partials that don't line up, and the knock itself */
function clink(ctx: BaseAudioContext, out: AudioNode, t0: number, freq: number, level: number, ring: number, knock = 0.5): void {
  [[1, 1], [1.83, 0.62], [2.94, 0.45], [4.37, 0.24]].forEach(([ratio, share], i) => {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(level * share, t0 + 0.0008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ring / (1 + i * 0.7));
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + ring + 0.02);
  });
  hiss(ctx, out, t0, 0.012, freq * 1.6, level * knock * 2.2, 0.9);
}
function hiss(ctx: BaseAudioContext, out: AudioNode, t0: number, sec: number, freq: number, level: number, q: number): void {
  const n = Math.ceil(ctx.sampleRate * sec), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let seed = 9_301 + Math.floor(freq);
  for (let i = 0; i < n; i++) {
    seed = (seed * 16_807) % 2_147_483_647;
    d[i] = (seed / 1_073_741_824 - 1) * Math.min(1, i / 20) * (1 - i / n) ** 2;
  }
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = level;
  src.connect(f).connect(g).connect(out);
  src.start(t0);
}
/** The stiff pin grinding up a notch: higher and tighter the closer it is */
const scrape = (step: number): SfxDef => ({
  description: `A stiff pin grinding up in its bore, ${['far from', 'nearer', 'close to', 'almost at'][step - 1]} level`,
  durationSec: 0.12,
  render: (ctx, out, t0) => {
    const f = 620 * 1.32 ** (step - 1);
    hiss(ctx, out, t0, 0.055, f * 2.2, 0.75, 3.5);
    hiss(ctx, out, t0 + 0.018, 0.04, f * 3.1, 0.4, 5);
    clink(ctx, out, t0 + 0.004, f, 0.1 + 0.03 * step, 0.05, 0.4);
  },
});

export const LOCK_SFX: Record<string, SfxDef> = {
  lock_tick: { description: 'The pick slipping past a pin', durationSec: 0.1, render: (ctx, out, t0) => clink(ctx, out, t0, 1900, 0.13, 0.05) },
  lock_spring: {
    description: 'A loose pin bobbing on its spring: not this one', durationSec: 0.28,
    render: (ctx, out, t0) => {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(300, t0);
      osc.frequency.exponentialRampToValueAtTime(430, t0 + 0.09);
      osc.frequency.exponentialRampToValueAtTime(360, t0 + 0.22);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.2, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      osc.connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.26);
      hiss(ctx, out, t0, 0.03, 1400, 0.25, 1);
    },
  },
  lock_scrape_1: scrape(1),
  lock_scrape_2: scrape(2),
  lock_scrape_3: scrape(3),
  lock_scrape_4: scrape(4),
  lock_level: {
    description: 'The pin comes level and gives: stop there', durationSec: 0.42,
    render: (ctx, out, t0) => {
      clink(ctx, out, t0, 2350, 0.22, 0.16, 0.5);
      // the wrench humming under your finger
      for (let i = 0; i < 9; i++) clink(ctx, out, t0 + 0.05 + i * 0.034, 1180, 0.07, 0.04, 0.3);
    },
  },
  lock_set: {
    description: 'A pin sets: a firm double click', durationSec: 0.4,
    render: (ctx, out, t0) => {
      clink(ctx, out, t0, 1450, 0.3, 0.09, 0.9);
      clink(ctx, out, t0 + 0.045, 980, 0.34, 0.16, 1);
      hiss(ctx, out, t0 + 0.045, 0.05, 420, 0.9, 0.8);
    },
  },
  lock_skid: {
    description: 'The pick skids off a pin: a harsh scrape that carries across a street', durationSec: 0.45,
    render: (ctx, out, t0) => {
      for (let i = 0; i < 6; i++) hiss(ctx, out, t0 + i * 0.032, 0.05, 1900 + i * 260, 1.1 - i * 0.1, 3);
      clink(ctx, out, t0 + 0.02, 1120, 0.26, 0.2, 0.9);
      clink(ctx, out, t0 + 0.21, 1500, 0.16, 0.12, 0.6);
    },
  },
  lock_slip: {
    description: 'The pick slips: a sharp snap, and every pin drops back', durationSec: 0.6,
    render: (ctx, out, t0) => {
      hiss(ctx, out, t0, 0.06, 2600, 0.6, 0.7);
      clink(ctx, out, t0, 760, 0.24, 0.22, 0.8);
      [0.09, 0.15, 0.2, 0.29].forEach((at, i) => clink(ctx, out, t0 + at, 1700 - i * 210, 0.24 - i * 0.03, 0.08, 0.6));
    },
  },
  lock_turn: {
    description: 'The plug turns and the bolt draws back', durationSec: 0.8,
    render: (ctx, out, t0) => {
      for (let i = 0; i < 7; i++) hiss(ctx, out, t0 + i * 0.035, 0.05, 1100 + i * 90, 0.35, 2);
      clink(ctx, out, t0 + 0.3, 620, 0.32, 0.2, 1);
      hiss(ctx, out, t0 + 0.3, 0.13, 240, 1.4, 0.8);
      clink(ctx, out, t0 + 0.36, 1240, 0.2, 0.14, 0.4);
    },
  },
};

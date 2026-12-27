import type { SfxDef } from './sfxBank';

/** Fishing (#556). The reel is the warning system: slow ticks winding in, a fast buzz when line is being taken. */
let hiss: AudioBuffer | null = null;
function noiseSource(ctx: BaseAudioContext): AudioBufferSourceNode {
  if (hiss?.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    let seed = 90817;
    for (let i = 0; i < d.length; i++) d[i] = ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  src.loop = true;
  return src;
}
/** Filtered noise whose filter slides from one pitch to another */
function wash(ctx: BaseAudioContext, out: AudioNode, t: number, attack: number, release: number, type: BiquadFilterType, from: number, to: number, peak: number, q = 0.8) {
  const src = noiseSource(ctx), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + attack + release);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  src.connect(f).connect(g).connect(out);
  src.start(t, (t * 0.37) % 0.5); src.stop(t + attack + release + 0.02);
}
function note(ctx: BaseAudioContext, out: AudioNode, type: OscillatorType, t: number, from: number, to: number, attack: number, release: number, peak: number) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + attack + release);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + attack + release + 0.02);
}
/** A bubble: a sine that slides up as it closes */
const bloop = (ctx: BaseAudioContext, out: AudioNode, t: number, hz: number, peak: number) => note(ctx, out, 'sine', t, hz, hz * 2.1, 0.006, 0.09, peak);

export const FISHING_SFX: Record<string, SfxDef> = {
  fish_cast: { description: 'Rod whips through the air and line runs off the reel', durationSec: 0.95, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.09, 0.2, 'bandpass', 500, 2200, 1.5, 1.4);
    wash(ctx, out, t + 0.14, 0.08, 0.6, 'bandpass', 5200, 2600, 0.5, 3);
  } },
  fish_plop: { description: 'Float lands in the water', durationSec: 0.4, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.004, 0.2, 'lowpass', 2400, 500, 0.35); bloop(ctx, out, t + 0.02, 310, 0.4); bloop(ctx, out, t + 0.11, 520, 0.14);
  } },
  fish_nibble: { description: 'Small tug at the float', durationSec: 0.18, render: (ctx, out, t) => { bloop(ctx, out, t, 640, 0.2); } },
  fish_take: { description: 'Float pulled under: the moment to strike', durationSec: 0.6, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.006, 0.38, 'lowpass', 3200, 350, 0.5); bloop(ctx, out, t, 170, 0.55); bloop(ctx, out, t + 0.09, 240, 0.32); bloop(ctx, out, t + 0.2, 380, 0.2);
  } },
  fish_reel: { description: 'One click of the reel winding in', durationSec: 0.06, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.001, 0.018, 'bandpass', 3100, 2400, 0.5, 2.5); note(ctx, out, 'triangle', t, 1150, 800, 0.001, 0.022, 0.16);
  } },
  fish_drag: { description: 'Line being taken against the drag: a buzz of fast clicks', durationSec: 0.12, render: (ctx, out, t) => {
    for (let i = 0; i < 4; i++) { wash(ctx, out, t + i * 0.0165, 0.001, 0.014, 'bandpass', 4300, 3700, 0.42, 4); note(ctx, out, 'square', t + i * 0.0165, 2150, 1900, 0.001, 0.011, 0.045); }
  } },
  fish_creak: { description: 'Line and rod creaking near their limit', durationSec: 0.4, render: (ctx, out, t) => {
    for (let i = 0; i < 9; i++) wash(ctx, out, t + i * 0.03 + 0.007 * Math.sin(i * 2.4), 0.002, 0.024, 'bandpass', 620 + i * 34, 540 + i * 30, 3.2, 11);
  } },
  fish_snap: { description: 'Line parts with a crack', durationSec: 0.5, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.001, 0.05, 'highpass', 1600, 2600, 0.55); note(ctx, out, 'triangle', t, 1500, 210, 0.001, 0.16, 0.25); wash(ctx, out, t + 0.05, 0.03, 0.3, 'bandpass', 2800, 700, 0.2, 1.5);
  } },
  fish_lost: { description: 'A tail flick, and it is gone', durationSec: 0.6, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.012, 0.42, 'lowpass', 2200, 260, 0.5); bloop(ctx, out, t + 0.12, 200, 0.25);
  } },
  fish_landed: { description: 'Fish lifted out: water pours off and it slaps', durationSec: 0.9, render: (ctx, out, t) => {
    wash(ctx, out, t, 0.02, 0.55, 'bandpass', 1500, 700, 0.5, 0.7);
    for (const [d, p] of [[0.18, 0.55], [0.33, 0.4], [0.52, 0.25]]) { wash(ctx, out, t + d, 0.002, 0.06, 'lowpass', 1500, 400, p); note(ctx, out, 'sine', t + d, 150, 85, 0.002, 0.07, p * 0.8); }
  } },
  fish_record: { description: 'A personal best: the fish lands, then three rising chimes', durationSec: 1.4, render: (ctx, out, t) => {
    FISHING_SFX.fish_landed.render(ctx, out, t);
    [659, 880, 1319].forEach((hz, i) => { note(ctx, out, 'triangle', t + 0.4 + i * 0.12, hz, hz, 0.004, i === 2 ? 0.6 : 0.22, 0.22); });
  } },
};

import type { SfxDef } from './sfxBank';
import { DROP_SEC, FRET_HITS, LAND_SEC } from '../sim/roulette';

/** Roulette (#868): clay chips, the ball running round its wooden track, and its clatter across the frets. */
let hiss: AudioBuffer | null = null;
export function noise(ctx: BaseAudioContext, t: number, sec: number): AudioBufferSourceNode {
  if (hiss?.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    let seed = 71993;
    for (let i = 0; i < d.length; i++) d[i] = ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  src.loop = true;
  src.start(t, (t * 0.43) % 0.6);
  src.stop(t + sec);
  return src;
}
/** Something small and hard struck once: a few uneven partials that die at once, and the tick of the contact */
export function knock(ctx: BaseAudioContext, out: AudioNode, t: number, hz: number, peak: number, ring: number) {
  for (const [ratio, level] of [[1, 1], [1.83, 0.55], [2.71, 0.3]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(hz * ratio, t);
    g.gain.setValueAtTime(peak * level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring / ratio);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + ring + 0.01);
  }
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass'; f.frequency.value = hz * 1.6; f.Q.value = 1.2;
  g.gain.setValueAtTime(peak * 1.6, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  noise(ctx, t, 0.03).connect(f).connect(g).connect(out);
}

export const ROULETTE_SFX: Record<string, SfxDef> = {
  chip_lay: { description: 'A clay chip set down on felt', durationSec: 0.14, render: (ctx, out, t) => {
    knock(ctx, out, t, 2300, 0.16, 0.05);
    knock(ctx, out, t + 0.022, 2750, 0.08, 0.035);
  } },
  chip_stack: { description: 'A stack of chips pushed across to the winner', durationSec: 0.75, render: (ctx, out, t) => {
    for (let i = 0; i < 11; i++) knock(ctx, out, t + i * 0.052 + 0.012 * Math.sin(i * 5.1), 2200 + 420 * Math.sin(i * 2.3), 0.1 + 0.05 * Math.sin(i * 1.7), 0.05);
  } },
  chip_rake: { description: 'Losing chips swept off the felt', durationSec: 0.6, render: (ctx, out, t) => {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(1500, t); f.frequency.linearRampToValueAtTime(900, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.1); g.gain.linearRampToValueAtTime(0.0001, t + 0.5);
    noise(ctx, t, 0.52).connect(f).connect(g).connect(out);
    for (let i = 0; i < 6; i++) knock(ctx, out, t + 0.06 + i * 0.07 + 0.01 * Math.sin(i * 3.3), 1900 + 300 * Math.sin(i * 4), 0.07, 0.04);
  } },
  roulette_roll: { description: 'The ball running round the wooden track, slower and slower', durationSec: DROP_SEC, render: (ctx, out, t) => {
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), g = ctx.createGain(), sway = ctx.createGain();
    low.type = 'bandpass'; low.Q.value = 1.6; low.frequency.setValueAtTime(980, t); low.frequency.exponentialRampToValueAtTime(420, t + DROP_SEC);
    high.type = 'lowpass'; high.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55, t + 0.15);
    g.gain.linearRampToValueAtTime(0.3, t + DROP_SEC - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + DROP_SEC);
    // once a lap the ball passes you
    const lap = ctx.createOscillator(), depth = ctx.createGain();
    lap.frequency.setValueAtTime(1.6, t); lap.frequency.linearRampToValueAtTime(0.72, t + DROP_SEC);
    depth.gain.value = 0.3; sway.gain.value = 0.7;
    lap.connect(depth).connect(sway.gain); lap.start(t); lap.stop(t + DROP_SEC);
    noise(ctx, t, DROP_SEC).connect(low).connect(high).connect(sway).connect(g).connect(out);
  } },
  roulette_drop: { description: 'The ball clatters over the frets and settles in a pocket', durationSec: LAND_SEC - DROP_SEC + 0.1, render: (ctx, out, t) => {
    FRET_HITS.forEach((at, i) => knock(ctx, out, t + at, 3300 + 500 * Math.sin(i * 2.9), 0.24 * (1 - i / (FRET_HITS.length + 3)), 0.06));
  } },
};

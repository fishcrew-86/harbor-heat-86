import type { SfxDef } from './sfxBank';

/** Cutting a canvas (#859): the blade whispers, a wrong stroke scratches, wood grinds and a rip can't be mistaken. */
let hiss: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext, t: number, sec: number): AudioBufferSourceNode {
  if (hiss?.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    let seed = 47251;
    for (let i = 0; i < d.length; i++) d[i] = ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  src.loop = true;
  src.start(t, (t * 0.61) % 0.7);
  src.stop(t + sec);
  return src;
}
/** A brush of filtered noise: rises, then dies away while its pitch slides */
function brush(ctx: BaseAudioContext, out: AudioNode, t: number, rise: number, fall: number, hz: [number, number], peak: number, q = 1) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(hz[0], t);
  f.frequency.exponentialRampToValueAtTime(hz[1], t + rise + fall);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
  noise(ctx, t, rise + fall + 0.02).connect(f).connect(g).connect(out);
}
/** Threads giving way: a run of tiny cracks, unevenly spaced */
function threads(ctx: BaseAudioContext, out: AudioNode, t: number, sec: number, count: number, hz: number, peak: number) {
  for (let i = 0; i < count; i++) {
    const at = (i + 0.45 * Math.sin(i * 12.9)) / count;
    brush(ctx, out, t + Math.max(0, at) * sec, 0.001, 0.012, [hz * (1 + 0.5 * Math.sin(i * 7.3)), hz * 0.6], peak * (0.6 + 0.4 * Math.sin(i * 3.7)), 2);
  }
}

export const CANVAS_SFX: Record<string, SfxDef> = {
  canvas_cut: { description: 'A sharp blade whispering through canvas', durationSec: 0.3, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.09, 0.19, [3600, 4300], 0.14, 0.8);
    threads(ctx, out, t + 0.03, 0.2, 7, 2600, 0.12);
  } },
  canvas_paint: { description: 'The blade off its line, scratching through dry paint', durationSec: 0.26, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.012, 0.2, [2300, 1500], 0.5, 2.2);
    threads(ctx, out, t, 0.18, 9, 1700, 0.55);
  } },
  canvas_wood: { description: 'The blade grinding along the wooden frame', durationSec: 0.32, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.03, 0.26, [720, 560], 1.1, 4);
    for (let i = 0; i < 8; i++) brush(ctx, out, t + i * 0.034 + 0.006 * Math.sin(i * 2.9), 0.002, 0.026, [980 + 60 * Math.sin(i * 5), 640], 0.9, 5);
  } },
  canvas_slash: { description: 'The blade skids across the picture and lays it open', durationSec: 0.5, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.01, 0.3, [1500, 4200], 1, 1.1);
    threads(ctx, out, t, 0.28, 18, 2500, 0.9);
  } },
  canvas_strain: { description: 'Canvas creaking on its tacks as someone pulls at it', durationSec: 0.9, render: (ctx, out, t) => {
    for (let i = 0; i < 12; i++) brush(ctx, out, t + (i / 12) ** 0.7 * 0.8, 0.003, 0.05, [380 + i * 45, 300 + i * 30], 0.5 + i * 0.06, 9);
    threads(ctx, out, t + 0.45, 0.4, 10, 2100, 0.3);
  } },
  canvas_rip: { description: 'A canvas torn out of its frame: loud and unmistakable', durationSec: 0.85, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.02, 0.62, [900, 3400], 1.5, 0.7);
    threads(ctx, out, t, 0.55, 46, 2500, 1.3);
    brush(ctx, out, t + 0.5, 0.006, 0.26, [420, 150], 1.6, 0.9);
  } },
  canvas_free: { description: 'The last thread parts and the canvas comes away', durationSec: 0.6, render: (ctx, out, t) => {
    threads(ctx, out, t, 0.05, 3, 2400, 0.4);
    brush(ctx, out, t + 0.05, 0.09, 0.4, [700, 260], 0.55, 0.8);
  } },
};

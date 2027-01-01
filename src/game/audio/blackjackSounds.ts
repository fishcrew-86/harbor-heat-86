import { knock, noise } from './rouletteSounds';
import type { SfxDef } from './sfxBank';

/** Blackjack (#884): cards out of the shoe and over the felt, and a knuckle on the table for one more */
/** Paper brushing over cloth: louder, then gone, and darker as it slows */
function brush(ctx: BaseAudioContext, out: AudioNode, t: number, sec: number, hz: [number, number], peak: number): void {
  const f = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(hz[0], t); f.frequency.exponentialRampToValueAtTime(hz[1], t + sec);
  low.type = 'lowpass'; low.frequency.value = 6500;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + sec * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  noise(ctx, t, sec + 0.02).connect(f).connect(low).connect(g).connect(out);
}
/** A card's edge let go against the table */
function snap(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number): void {
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.7;
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  noise(ctx, t, 0.05).connect(f).connect(g).connect(out);
  thud(ctx, out, t, 190, peak * 0.35, 0.05);
}
function thud(ctx: BaseAudioContext, out: AudioNode, t: number, hz: number, peak: number, sec: number): void {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.6, t + sec);
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g).connect(out); o.start(t); o.stop(t + sec + 0.01);
}

export const BLACKJACK_SFX: Record<string, SfxDef> = {
  card_deal: { description: 'A card slides out of the shoe, over the felt and is put down', durationSec: 0.45, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.32, [3600, 1900], 0.3);
    snap(ctx, out, t + 0.33, 0.42);
  } },
  card_flip: { description: 'The dealer turns over the card that lay face down', durationSec: 0.45, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.14, [2200, 4200], 0.22);
    snap(ctx, out, t + 0.07, 0.16);
    snap(ctx, out, t + 0.34, 0.6);
  } },
  card_sweep: { description: 'The dealer gathers the cards off the table', durationSec: 0.75, render: (ctx, out, t) => {
    brush(ctx, out, t, 0.5, [1700, 2900], 0.26);
    for (let i = 0; i < 5; i++) snap(ctx, out, t + 0.1 + i * 0.075 + 0.012 * Math.sin(i * 4), 0.14);
    snap(ctx, out, t + 0.58, 0.4);
  } },
  felt_knock: { description: 'Two knocks of a knuckle on the felt: another card', durationSec: 0.32, render: (ctx, out, t) => {
    for (const [at, level] of [[0, 1], [0.15, 0.8]]) { thud(ctx, out, t + at, 165, 0.5 * level, 0.09); knock(ctx, out, t + at, 420, 0.07 * level, 0.03); }
  } },
};

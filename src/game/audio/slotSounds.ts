import type { SfxDef } from './sfxBank';
import { knock, noise } from './rouletteSounds';

/** The casino's slot machines (#883): the spring-loaded arm, three reels ticking past their stops, and coins in a steel tray. */
type Ctx = BaseAudioContext;

/** A struck bell: partials that don't line up, the high ones gone first */
function bell(ctx: Ctx, out: AudioNode, t: number, hz: number, peak: number, ring: number) {
  for (const [ratio, level, dies] of [[1, 1, 1], [2.01, 0.5, 0.7], [2.98, 0.32, 0.5], [4.2, 0.2, 0.3], [5.43, 0.12, 0.2]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz * ratio;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * level, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring * dies);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + ring * dies + 0.02);
  }
}
function thud(ctx: Ctx, out: AudioNode, t: number, hz: number, peak: number, sec: number) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(hz * 1.7, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.03);
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + sec + 0.01);
}
/** Coins dropping into the tray, thinning out at the end */
function coins(ctx: Ctx, out: AudioNode, t: number, n: number, sec: number, peak: number) {
  for (let i = 0; i < n; i++) {
    const at = t + sec * (i / n) + 0.02 * Math.sin(i * 7.3) + 0.02, hz = 2900 + 900 * Math.sin(i * 2.7) + 350 * Math.sin(i * 11.1), loud = peak * (0.7 + 0.3 * Math.sin(i * 4.1));
    knock(ctx, out, at, hz, loud, 0.13);
    knock(ctx, out, at + 0.045 + 0.012 * Math.sin(i * 5), hz * 1.13, loud * 0.4, 0.08);
    thud(ctx, out, at, 310, loud * 0.5, 0.05); // the tray under them
  }
}
/** The reels: pawls ticking over the notches and the rumble of the drums, one fewer after each stop */
function reels(ctx: Ctx, out: AudioNode, t: number, stops: readonly number[]) {
  const end = stops[2];
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.34, t + 0.25);
  stops.forEach((at, i) => { const level = [0.34, 0.23, 0.13][i]; g.gain.setValueAtTime(level, t + at - 0.02); g.gain.linearRampToValueAtTime([0.23, 0.13, 0.0001][i], t + at + 0.04); });
  noise(ctx, t, end + 0.06).connect(f).connect(g).connect(out);
  stops.forEach((at, r) => {
    for (let s = 0.03, n = 0; s < at; n++) {
      knock(ctx, out, t + s, 1150 + r * 190 + 60 * Math.sin(n * 3.1), 0.05 + 0.014 * Math.sin(n * 1.9), 0.02);
      s += s < 0.25 ? 0.085 - s * 0.2 : 0.047 + r * 0.002;
    }
  });
}

export const SLOT_SFX: Record<string, SfxDef> = {
  slot_lever: { description: "A slot machine's arm pulled down against its spring, then let go", durationSec: 0.95, render: (ctx, out, t) => {
    for (let i = 0; i < 7; i++) knock(ctx, out, t + 0.03 + i * 0.042, 700 + i * 45, 0.16, 0.03);
    thud(ctx, out, t + 0.33, 95, 0.34, 0.14); knock(ctx, out, t + 0.33, 520, 0.2, 0.07);
    knock(ctx, out, t + 0.56, 880, 0.14, 0.09); thud(ctx, out, t + 0.56, 150, 0.2, 0.08); knock(ctx, out, t + 0.72, 840, 0.05, 0.06);
  } },
  slot_reels: { description: 'Three reels spinning, one stopping after another', durationSec: 2.85, render: (ctx, out, t) => reels(ctx, out, t, [1.35, 2.05, 2.75]) },
  slot_reels_long: { description: 'Three reels spinning, the last one for longer: two big pictures are up', durationSec: 4.05, render: (ctx, out, t) => {
    reels(ctx, out, t, [1.35, 2.05, 3.95]);
    for (let i = 0; i < 9; i++) bell(ctx, out, t + 2.15 + i * 0.19, 520 * 2 ** (i / 12), 0.07 + i * 0.005, 0.3);
  } },
  slot_stop: { description: 'A reel caught by its stop', durationSec: 0.2, render: (ctx, out, t) => {
    thud(ctx, out, t, 120, 0.5, 0.1); knock(ctx, out, t, 640, 0.3, 0.05); knock(ctx, out, t + 0.05, 900, 0.08, 0.04);
  } },
  slot_coins: { description: 'A few coins back in the tray', durationSec: 1.1, render: (ctx, out, t) => coins(ctx, out, t, 9, 0.8, 0.17) },
  slot_win: { description: 'A winning line: the bell rings and coins pour out', durationSec: 2, render: (ctx, out, t) => {
    for (let i = 0; i < 6; i++) bell(ctx, out, t + i * 0.13, i % 2 ? 1245 : 1046, 0.13, 0.5);
    coins(ctx, out, t + 0.15, 24, 1.6, 0.15);
  } },
  slot_jackpot: { description: 'The jackpot: the bell hammers and the tray fills with coins', durationSec: 5, render: (ctx, out, t) => {
    for (let i = 0; i < 44; i++) bell(ctx, out, t + i * 0.085, i % 2 ? 1390 : 1318, 0.1 * (1 - i / 70), 0.35);
    coins(ctx, out, t + 0.2, 74, 4.4, 0.14);
  } },
};

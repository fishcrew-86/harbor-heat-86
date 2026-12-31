import type { SfxDef } from './sfxBank';

/** The wrong wire in an alarm box (#888): a fat blue snap, then a few smaller ones dying away */
export const PANEL_SFX: Record<string, SfxDef> = {
  panel_zap: {
    description: 'A live wire shorting: one fat snap and a dying crackle', durationSec: 0.55,
    render: (ctx, out, t0) => {
      const n = Math.ceil(ctx.sampleRate * 0.5), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      let seed = 4_177;
      const roll = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
      // arcs: each a sudden edge that rings down within a few milliseconds, on the mains' own buzz
      for (let at = 0, i = 0; at < 0.42; at += i++ < 5 ? 0.0083 : 0.015 + roll() * 0.05) {
        const from = Math.floor(at * ctx.sampleRate), loud = Math.exp(-at * 7) * (0.55 + 0.45 * roll()), len = Math.floor((0.003 + roll() * 0.006) * ctx.sampleRate);
        for (let k = 0; k < len && from + k < n; k++) d[from + k] += (roll() * 2 - 1) * loud * Math.exp((-5 * k) / len);
      }
      const src = ctx.createBufferSource(), body = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf;
      body.type = 'peaking';
      body.frequency.value = 2_300;
      body.Q.value = 0.8;
      body.gain.value = 7;
      g.gain.value = 0.55;
      src.connect(body).connect(g).connect(out);
      src.start(t0);
    },
  },
};

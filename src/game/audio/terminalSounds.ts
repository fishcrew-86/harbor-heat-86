import type { SfxDef } from './sfxBank';

/**
 * 1986 CRT Terminal & Hacking SFX (#991 Step 2):
 * Procedural Web Audio graphs that play live and render offline via `npm run look -- sound sfx:<id>`.
 */
export const TERMINAL_SFX: Record<string, SfxDef> = {
  term_keyclick: {
    description: 'Crisp 1986 mechanical terminal key click',
    durationSec: 0.06,
    render: (ctx, out, t0) => {
      const len = Math.ceil(ctx.sampleRate * 0.018);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let s = 19861;
      for (let i = 0; i < len; i++) {
        s = (s * 16807) % 2147483647;
        const env = Math.exp((-i / len) * 10);
        d[i] = ((s / 2147483647) * 2 - 1) * env;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 1.8;
      const g = ctx.createGain();
      g.gain.value = 0.28;
      src.connect(bp).connect(g).connect(out);
      src.start(t0);
    },
  },

  term_connect: {
    description: '1986 2400-baud modem handshake chirp and carrier lock tone',
    durationSec: 0.65,
    render: (ctx, out, t0) => {
      const freqs = [1200, 2225, 1650, 1850, 2100];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === freqs.length - 1 ? 'sine' : 'square';
        const at = t0 + idx * 0.085;
        const dur = idx === freqs.length - 1 ? 0.24 : 0.075;
        osc.frequency.setValueAtTime(f, at);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(idx === freqs.length - 1 ? 0.16 : 0.11, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3200;
        osc.connect(lp).connect(g).connect(out);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      });
    },
  },

  term_exploit_ok: {
    description: 'Rising dual-tone terminal exploit unlock and firewall drop chime',
    durationSec: 0.55,
    render: (ctx, out, t0) => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        const at = t0 + i * 0.08;
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.22, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        osc.connect(g).connect(out);
        osc.start(at);
        osc.stop(at + 0.24);
      });
    },
  },

  term_trace_warn: {
    description: 'Tense two-pulse AdminMonitor active trace warning ping',
    durationSec: 0.7,
    render: (ctx, out, t0) => {
      [0, 0.26].forEach((offset) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const at = t0 + offset;
        osc.frequency.setValueAtTime(880, at);
        osc.frequency.exponentialRampToValueAtTime(440, at + 0.18);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1800;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.2, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        osc.connect(lp).connect(g).connect(out);
        osc.start(at);
        osc.stop(at + 0.24);
      });
    },
  },
};

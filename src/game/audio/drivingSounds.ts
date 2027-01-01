/** Driving you can hear going well or badly (#805): bodywork scraping along a wall, and the rush past something close */

const RATE = 24000;
const LOOP_SEC = 3;
const random = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648) - 1;

/** A door dragged along concrete: grit tearing at the paint and thin steel ringing under it, catching and slipping. The ends join up. */
function scrapeLoop(): Float32Array<ArrayBuffer> {
  const n = RATE * LOOP_SEC, out = new Float32Array(n), grit = random(8051), jolt = random(97);
  // how hard it bites, wandering about 17 times a second and never twice the same
  const steps = LOOP_SEC * 17, bites = Array.from({ length: steps }, () => 0.14 + 0.86 * Math.abs(jolt()) ** 1.3);
  const rings = [[540, 0.972, 3], [1180, 0.981, 7], [1930, 0.982, 4], [2870, 0.978, 11], [4130, 0.97, 5], [5600, 0.955, 8]].map(([hz, keep, sway]) => ({ hz, keep, sway, y1: 0, y2: 0 }));
  let low = 0, rumble = 0;
  for (let pass = 0; pass < 2; pass++) // the first lap only gets the ringing going
    for (let i = 0; i < n; i++) {
      const at = (i / n) * steps, k = Math.floor(at), mix = (1 - Math.cos((at - k) * Math.PI)) / 2;
      const bite = bites[k] + (bites[(k + 1) % steps] - bites[k]) * mix;
      const w = grit();
      low += (w - low) * 0.12;
      const kick = (w * 0.4 + (Math.abs(w) > 0.995 ? w * 13 : 0)) * bite;
      // each of the panel's notes wanders on its own, so that they never sing together
      let ring = 0;
      for (const r of rings) {
        const bend = 1 - 0.05 * bite + 0.06 * Math.sin((i / n) * 2 * Math.PI * r.sway + r.hz);
        const y = kick * 0.05 + 2 * r.keep * Math.cos((2 * Math.PI * r.hz * bend) / RATE) * r.y1 - r.keep * r.keep * r.y2;
        r.y2 = r.y1;
        r.y1 = y;
        ring += y;
      }
      const sound = Math.tanh(ring * 0.55 + (w - low) * bite * bite * 0.95 + low * bite * 0.16) * 0.75;
      rumble += (sound - rumble) * 0.06;
      out[i] = sound - rumble; // the engine has the low notes
    }
  return out;
}

const loops = new WeakMap<BaseAudioContext, AudioBuffer>();
export function scrapeBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = loops.get(ctx);
  if (!buffer) {
    const samples = scrapeLoop();
    buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    loops.set(ctx, buffer);
  }
  return buffer;
}

/** Air squeezed between you and what you just missed: it swells, drops in pitch as it goes by and is gone */
export function whoosh(ctx: BaseAudioContext, out: AudioNode, t0: number): void {
  const sec = 0.62, n = Math.floor(ctx.sampleRate * sec), buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0), air = random(5519);
  for (let i = 0; i < n; i++) data[i] = air();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  for (const [type, from, to, q, peak] of [['bandpass', 1900, 520, 1.1, 0.5], ['lowpass', 420, 130, 0.6, 0.5]] as const) {
    const tone = ctx.createBiquadFilter(), swell = ctx.createGain();
    tone.type = type;
    tone.Q.value = q;
    tone.frequency.setValueAtTime(from, t0);
    tone.frequency.setValueAtTime(from, t0 + 0.1);
    tone.frequency.exponentialRampToValueAtTime(to, t0 + 0.34);
    swell.gain.setValueAtTime(0.0001, t0);
    swell.gain.exponentialRampToValueAtTime(peak, t0 + 0.13);
    swell.gain.exponentialRampToValueAtTime(peak * 0.3, t0 + 0.3);
    swell.gain.exponentialRampToValueAtTime(0.0001, t0 + sec);
    source.connect(tone).connect(swell).connect(out);
  }
  source.start(t0);
}

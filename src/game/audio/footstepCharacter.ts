import type { FootSurface } from './footsteps';

/**
 * What makes each ground sound like itself (#611). The recorded steps are single heel strikes, short and dry; this adds
 * what the ground does after the heel: grit dragging, a plank or a steel plate answering at its own pitch, a small room,
 * loose sand giving way. Each recording is finished several times, each time a little different, so a walk has many
 * more steps than recordings. Plain sample arithmetic with a fixed seed: the same steps on every machine.
 */

type Rng = () => number;
const seeded = (seed: number): Rng => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const between = (rng: Rng, lo: number, hi: number): number => lo + rng() * (hi - lo);
const dB = (x: number): number => 10 ** (x / 20);

type Kind = 'low' | 'high' | 'band' | 'notch';
/** One second-order filter over a whole sound */
function filter(x: Float32Array, sr: number, kind: Kind, freq: number, q = Math.SQRT1_2): Float32Array {
  const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr, c = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  const [b0, b1, b2] = kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2]
    : kind === 'band' ? [alpha, 0, -alpha] : [1, -2 * c, 1];
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - alpha) * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

const peakOf = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);

/** `y` laid over `x` from `at` seconds, its peak `level` dB against the peak of `x` */
function over(x: Float32Array, y: Float32Array, sr: number, level: number, at = 0): Float32Array {
  const from = Math.round(at * sr), gain = (peakOf(x) / peakOf(y)) * dB(level);
  const out = new Float32Array(Math.max(x.length, from + y.length));
  out.set(x);
  for (let i = 0; i < y.length; i++) out[from + i] += y[i] * gain;
  return out;
}

/** The same step a little higher or lower: `ratio` of its speed */
function pitched(x: Float32Array, ratio: number): Float32Array {
  const out = new Float32Array(Math.floor((x.length - 1) / ratio));
  for (let i = 0; i < out.length; i++) {
    const p = i * ratio, k = Math.floor(p);
    out[i] = x[k] + (x[k + 1] - x[k]) * (p - k);
  }
  return out;
}

/** Loose grains under a sole: a rough hiss that swells over `rise` s and dies away (60 dB) over `fall` s, never stopping dead */
function grains(rng: Rng, sr: number, lo: number, hi: number, rise: number, fall: number, rough: number): Float32Array {
  const y = new Float32Array(Math.round((rise + fall) * sr));
  let grain = 1, left = 0;
  for (let i = 0; i < y.length; i++) {
    if (left-- <= 0) { // each few ms another handful of grains catches, hard or barely
      left = between(rng, 0.0015, 0.007) * sr;
      grain = 1 - rough + rough * 2.2 * rng() ** 2.5;
    }
    const t = i / sr;
    y[i] = (rng() * 2 - 1) * grain * (t < rise ? (t / rise) ** 1.5 : Math.exp((-6.9 * (t - rise)) / fall));
  }
  return filter(filter(y, sr, 'high', lo), sr, 'low', hi);
}

/** A body answering the hit: each partial [Hz, level, seconds to die away by 60 dB] */
function ring(sr: number, partials: readonly (readonly [hz: number, level: number, sec: number])[]): Float32Array {
  const y = new Float32Array(Math.round(Math.max(...partials.map((p) => p[2])) * sr));
  for (const [hz, level, sec] of partials) {
    for (let i = 0; i < y.length; i++) {
      const t = i / sr;
      y[i] += level * Math.sin(2 * Math.PI * hz * t) * Math.exp((-6.9 * t) / sec) * Math.min(1, t / 0.002);
    }
  }
  return y;
}

/** Close walls: a few early echoes and a short dull tail */
function room(x: Float32Array, rng: Rng, sr: number, sec: number, tone: number, level: number): Float32Array {
  const tail = new Float32Array(Math.round(sec * sr));
  for (let n = 0; n < 260; n++) { // sparse echoes closing up into a tail
    const t = 0.004 + (sec - 0.004) * rng() ** 1.4;
    tail[Math.min(tail.length - 1, Math.round(t * sr))] += (rng() < 0.5 ? -1 : 1) * Math.exp((-6.9 * t) / sec);
  }
  const wet = new Float32Array(x.length + tail.length);
  for (let k = 0; k < tail.length; k++) if (tail[k]) for (let i = 0; i < x.length; i++) wet[i + k] += x[i] * tail[k];
  return over(x, filter(wet, sr, 'low', tone), sr, level);
}

/** Pitches of the boards of a boardwalk and of the plates of a steel stair: no two neighbours alike */
const PLANKS = [392, 523, 440, 622, 466, 698, 415, 571];
const PLATES = [472, 655, 538, 741, 503, 834, 592, 701];

/** One recorded step (mono) finished for its ground. `n` picks the variation. */
const FINISH: Record<FootSurface, (x: Float32Array, sr: number, rng: Rng, n: number) => Float32Array> = {
  // the heel, then the sole rolling and dragging over grit: a dry rasp trailing off, no room
  pavement: (x, sr, rng) => {
    const scuffed = over(x, grains(rng, sr, 2200, 7500, between(rng, 0.012, 0.03), between(rng, 0.26, 0.34), 0.8), sr, between(rng, -8, -5.5), 0.006);
    return over(scuffed, grains(rng, sr, 1500, 5500, 0.03, 0.2, 0.9), sr, between(rng, -14, -11), between(rng, 0.07, 0.1));
  },
  // indoors on boards over joists: a low dull thud and the room round it
  wood: (x, sr, rng) => {
    const thud = over(filter(x, sr, 'low', 1400), ring(sr, [[between(rng, 96, 124), 1, 0.16], [between(rng, 185, 225), 0.4, 0.11]]), sr, -8);
    return room(thud, rng, sr, between(rng, 0.3, 0.36), 1500, -9);
  },
  // outdoors on planks with nothing under them: a dry clack and that plank's own hollow note
  boardwalk: (x, sr, rng, n) => {
    const hz = PLANKS[n % PLANKS.length] * between(rng, 0.98, 1.02);
    const clack = over(filter(x, sr, 'high', 330), filter(x, sr, 'band', between(rng, 1700, 2300), 0.7), sr, -1);
    return over(clack, ring(sr, [[hz, 1, 0.3], [hz * 2.32, 0.55, 0.17], [hz * 3.9, 0.35, 0.09]]), sr, -3, 0.002);
  },
  tile: (x) => x,
  // the recordings all ring at one pitch: take most of that out and let each plate ring at its own
  metal: (x, sr, rng, n) => {
    const hz = PLATES[n % PLATES.length] * between(rng, 0.98, 1.02);
    const plain = [640, 1766, 3010].reduce((y, f) => filter(y, sr, 'notch', f, 1.6), filter(x, sr, 'high', 160));
    return over(plain, ring(sr, [[hz, 1, 0.5], [hz * 2.76, 0.9, 0.4], [hz * 4.7, 0.6, 0.28], [hz * 6.9, 0.3, 0.16]]), sr, -6, 0.002);
  },
  grass: (x) => x,
  // no heel to hear: a soft press, and sand pushed aside in a slow crunch
  sand: (x, sr, rng) => {
    const press = filter(x, sr, 'low', 420).slice(0, Math.round(0.16 * sr));
    const crunch = grains(rng, sr, 650, 3200, between(rng, 0.035, 0.06), between(rng, 0.26, 0.34), 0.6);
    return over(over(press, crunch, sr, 5), grains(rng, sr, 900, 2600, 0.04, 0.2, 0.7), sr, -9, between(rng, 0.09, 0.13));
  },
};

/** How loud a step sounds: its loudest 100 ms, lows counting less and highs a little more, as a loudness meter weighs them */
function loudness(x: Float32Array, sr: number): number {
  const low = filter(x, sr, 'high', 60), high = filter(x, sr, 'high', 1700);
  const n = Math.round(0.1 * sr);
  let sum = 0, top = 0;
  for (let i = 0; i < x.length; i++) {
    sum += (low[i] + 0.58 * high[i]) ** 2;
    if (i >= n) sum -= (low[i - n] + 0.58 * high[i - n]) ** 2;
    top = Math.max(top, sum);
  }
  return Math.sqrt(top / n) + 1e-9;
}

/** Every finished step is brought to this loudness, whatever the ground */
const LEVEL = dB(-17);
/** How much higher or lower each variation of a recording is */
const PITCHES = [1, 0.94, 1.06, 0.97, 1.03, 0.91];
/** Finished steps each foot has to choose from */
export const PER_FOOT = 12;

/** Variation `v` of recording number `take`: finished for its ground, a little higher or lower, as loud as every other step */
export function finishStep(surface: FootSurface, recording: Float32Array, sr: number, take: number, v: number): Float32Array {
  const rng = seeded(611 + take * 97 + v * 7919 + surface.length * 31);
  const made = FINISH[surface](pitched(recording, PITCHES[v % PITCHES.length]), sr, rng, take + v * 3);
  const gain = LEVEL / loudness(made, sr), out = made.map((s) => s * gain);
  const fade = Math.min(out.length, Math.round(0.03 * sr));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

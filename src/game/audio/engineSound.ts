import type { Vec3, VehicleArchetypeId } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/** What each engine is, and how its sound is computed: every firing is a pressure pulse through a ringing exhaust. */
export interface EngineSpec {
  cylinders: number;
  propBlades?: number;
  idle: number;
  redline: number;
  /** How far each cylinder fires off the beat, in firing intervals: this is a V8's burble */
  uneven?: number[];
  /** What the exhaust and body ring at: [Hz, sharpness, level] */
  ring: [number, number, number][];
  /** Hiss of each firing, and the rattle of a diesel (0..1) */
  hiss: number;
  clatter?: number;
  /** Loudness against the others */
  level: number;
}

const BURBLE = [0, 0.16, -0.1, 0.2, -0.05, 0.12, -0.16, 0.05];
const V8 = (idle: number, redline: number, uneven: number, level: number): EngineSpec => ({
  cylinders: 8, idle, redline, uneven: BURBLE.map((u) => u * uneven), hiss: 0.22, level,
  ring: [[62, 1.6, 1], [118, 2, 0.8], [240, 2.2, 0.5], [520, 1.6, 0.26], [1250, 1.2, 0.1]],
});
const SEDAN: EngineSpec = { cylinders: 6, idle: 720, redline: 5200, hiss: 0.18, level: 0.8, ring: [[85, 1.8, 1], [170, 2, 0.65], [390, 1.8, 0.3], [900, 1.3, 0.12]] };

/** By vehicle archetype; anything not listed sounds like the sedan */
export const ENGINES: Record<string, EngineSpec> = {
  sedan: SEDAN,
  coupe: { cylinders: 4, idle: 880, redline: 6800, uneven: [0, 0.04, -0.03, 0.02], hiss: 0.26, level: 0.9, ring: [[95, 1.8, 0.9], [215, 2.4, 0.8], [480, 2.2, 0.45], [1100, 1.6, 0.22], [2300, 1.2, 0.08]] },
  police: V8(700, 5400, 0.5, 0.95),
  muscle: V8(680, 5800, 1, 1.05),
  pickup: V8(620, 4600, 0.75, 0.95),
  offroad: { cylinders: 6, idle: 680, redline: 4600, uneven: [0, 0.05, -0.04, 0.03, -0.02, 0.05], hiss: 0.24, level: 0.9, ring: [[72, 1.7, 1], [150, 2, 0.7], [340, 2, 0.4], [820, 1.4, 0.18]] },
  exotic: { cylinders: 12, idle: 950, redline: 8200, hiss: 0.2, level: 0.95, ring: [[130, 1.6, 0.7], [310, 2, 0.8], [720, 2, 0.6], [1500, 1.6, 0.34], [2900, 1.3, 0.14]] },
  van: { cylinders: 4, idle: 780, redline: 4400, uneven: [0, 0.07, -0.05, 0.04], hiss: 0.3, clatter: 0.35, level: 0.9, ring: [[78, 1.6, 1], [165, 2, 0.6], [420, 1.8, 0.32], [1300, 1.4, 0.14]] },
  truck: { cylinders: 6, idle: 600, redline: 2800, uneven: [0, 0.06, -0.05, 0.05, -0.04, 0.03], hiss: 0.34, clatter: 0.6, level: 1, ring: [[52, 1.5, 1], [105, 1.8, 0.85], [260, 1.8, 0.45], [1500, 1.5, 0.16]] },
  boat: { ...V8(640, 4800, 0.8, 1), hiss: 0.4 },
  plane: { propBlades: 2, cylinders: 9, idle: 650, redline: 2500, uneven: [0, 0.05, -0.06, 0.04, 0.02, -0.05, 0.06, -0.03, 0.01], hiss: 0.36, level: 1.05, ring: [[58, 1.4, 1], [112, 1.8, 0.9], [230, 2, 0.6], [560, 1.6, 0.3], [1200, 1.2, 0.12]] },
};
export const engineOf = (kind: string): EngineSpec => ENGINES[kind] ?? SEDAN;

/** The edge every exhaust has, which is also what small speakers can play */
const BITE: [number, number, number] = [950, 0.5, 0.22];

/** Revs the sound is computed at, idle to redline; playback speed covers what's between */
export const layerRpms = ({ idle, redline }: EngineSpec): [number, number, number] => [idle * 1.1, Math.sqrt(idle * redline) * 1.1, redline * 0.85];

/** About a second and a half of a steady engine, joining end to start without a click */
export function engineLoop(spec: EngineSpec, rpm: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const cycle = 120 / rpm; // every cylinder fires once in two turns
  const cycles = Math.max(6, Math.round(1.5 / cycle));
  const n = Math.round(cycles * cycle * sampleRate);
  const push = new Float32Array(n);
  let seed = 0x1986 + Math.round(rpm);
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648) - 1;
  const { cylinders: N, uneven, hiss, clatter = 0 } = spec;
  const beat = cycle / N;
  const strength = Array.from({ length: N }, () => 1 + rnd() * 0.12); // no two cylinders are quite alike
  const decay = Math.min(0.0045, beat * 0.4) * sampleRate, hissDecay = Math.min(0.009, beat * 0.7) * sampleRate;
  const tail = Math.ceil(Math.max(decay, hissDecay) * 6);
  for (let c = 0; c < cycles; c++) for (let k = 0; k < N; k++) {
    const at = Math.round((c * cycle + (k + (uneven?.[k] ?? 0) + rnd() * 0.012) * beat) * sampleRate);
    const amp = strength[k] * (1 + rnd() * 0.09);
    for (let i = 0; i < tail; i++) {
      const rise = Math.min(1, i / (0.0005 * sampleRate));
      const knock = clatter && i < 0.003 * sampleRate ? rnd() * clatter : 0;
      push[(((at + i) % n) + n) % n] += amp * rise * (Math.exp(-i / decay) + rnd() * hiss * Math.exp(-i / hissDecay) + knock);
    }
  }
  let mean = 0;
  for (const v of push) mean += v / n;
  const out = new Float32Array(n);
  for (const [hz, q, ring] of [...spec.ring, BITE]) {
    const level = ring * Math.hypot(1, (2 * Math.PI * hz * decay) / sampleRate); // a pulse has less to give the higher notes
    const w = (2 * Math.PI * hz) / sampleRate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    const b = alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    // the first lap only sets the ringing going, so the second starts as it ends
    for (let lap = 0; lap < 2; lap++) for (let i = 0; i < n; i++) {
      const x = push[i] - mean, y = b * (x - x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      if (lap) out[i] += y * level;
    }
  }
  let power = 0;
  for (let i = 0; i < n; i++) power += out[i] ** 2 / n;
  if (spec.propBlades) {
    // Two shaft turns per combustion cycle. Integer turns keep blade beats seamless.
    const rms = Math.sqrt(power);
    power = 0;
    for (let i = 0; i < n; i++) {
      const shaft = 4 * Math.PI * cycles * i / n;
      const phase = shaft * spec.propBlades;
      const sweep = ((1 + Math.cos(phase)) / 2) ** 5;
      const blades = Math.sin(phase) + 0.72 * Math.sin(2 * phase) + 0.43 * Math.sin(3 * phase)
        + 0.3 * Math.sin(5 * phase) + 0.18 * Math.sin(7 * phase);
      const wash = sweep * (1.2 * rnd() + 0.65 * Math.sin(9 * phase));
      out[i] = 0.48 * out[i] + rms * (blades + wash) * (1 + 0.15 * Math.cos(shaft));
      power += out[i] ** 2 / n;
    }
  }
  const gain = 0.24 / Math.sqrt(power);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * gain * 1.3) / 1.3;
  return out;
}

/** Top of each gear as a share of top speed (vehiclePhysics.ts) */
const GEARS = [0.3, 0.5, 0.72, 0.9, 1];
/**
 * Revs from speed alone, as a gearbox would give them, for games that don't send their revs (#782). 0.15 is idle.
 * Planes and boats have no gears, so theirs rise and fall in one go.
 */
export function revsAtSpeed(kind: VehicleArchetypeId, speed: number): number {
  const { maxSpeed, air, water } = VEHICLE_ARCHETYPES[kind];
  const v = Math.abs(speed) / maxSpeed;
  if (air || water) return Math.min(1, 0.2 + 0.8 * v);
  const g = GEARS.findIndex((top) => v < top - 0.06);
  const gear = g < 0 ? GEARS.length - 1 : g;
  const from = gear ? GEARS[gear - 1] * 0.6 : 0;
  return Math.max(0.15, Math.min(1, (v - from) / (GEARS[gear] - from)));
}

export interface RunningEngine {
  id: string;
  kind: string;
  pos: Vec3;
  vel: Vec3;
  speed: number;
  /** 0.15 (idle) to 1 (redline) */
  revs: number;
  /** The one the player drives or rides in */
  own: boolean;
  /** A friend's foot on the gas, -1..1, as their game sends it (#782). Left out, it is read from how the speed changes. */
  throttle?: number;
}
export interface Listener { position: Vec3; rightX: number; rightZ: number }
export interface HeardEngine { engine: RunningEngine; level: number; pan: number; doppler: number }

/** As far as a vehicle's own sounds carry: its engine, horn, tyres and crashes (#782) */
export const VEHICLE_RANGE = 70;
const MOST = 4;

/** How a sound at `pos`, moving at `vel`, reaches the listener: loudness, side and Doppler. Null past the range. */
export function heardFrom(pos: Vec3, vel: Vec3, { position, rightX, rightZ }: Listener): { level: number; pan: number; doppler: number } | null {
  const x = pos.x - position.x, z = pos.z - position.z;
  const d = Math.hypot(x, pos.y - position.y, z);
  if (!(d < VEHICLE_RANGE)) return null;
  const near = Math.max(3, d);
  return { level: (1 - d / VEHICLE_RANGE) / (1 + (d / 11) ** 2), pan: (0.85 * (x * rightX + z * rightZ)) / near, doppler: 343 / (343 + (x * vel.x + z * vel.z) / near) };
}

/** What of `engines` reaches the player's ears. Their own surrounds them; a friend's comes from where it is. */
export function audibleEngines(engines: readonly RunningEngine[], listener: Listener): HeardEngine[] {
  const heard: HeardEngine[] = [];
  for (const engine of engines) {
    const at = engine.own ? { level: 1, pan: 0, doppler: 1 } : heardFrom(engine.pos, engine.vel, listener);
    if (at) heard.push({ engine, ...at });
  }
  return heard.sort((a, b) => b.level - a.level).slice(0, MOST);
}

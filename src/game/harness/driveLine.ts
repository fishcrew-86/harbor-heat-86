import type { PlayerInput, VehicleArchetypeId, VehicleState } from '../data/types';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

/** A point on a line to drive, and the height of the floor there */
export type LinePoint = readonly [x: number, y: number, z: number];

export interface LineDrive {
  /** Whether it reached the end of the line */
  arrived: boolean;
  /** Walls, posts and cars it ran into */
  hits: { x: number; y: number; z: number }[];
  seconds: number;
  /** km/h */
  average: number;
  top: number;
  slowest: number;
  /** Whether it dropped off an edge */
  fell: boolean;
  /** The longest time all four wheels were off the ground, and the steepest nose-up or nose-down (degrees) */
  airborne: number;
  tilt: number;
}

const DT = 1 / 60;
/** A player's hands on the keys: each turn starts this long after it was called for (s) */
const REACTION = 0.15;
/** How fast it dares to turn (radians a second), and how hard it brakes for a bend (m/s²) */
const BEND = 1.35;
const BRAKES = 9;
/** How far ahead it looks: half a second, and never less than this (m) */
const LOOK = { seconds: 0.5, least: 3.5 };
/** Brakes and tyres can't take off this much speed in one step (m/s), so it hit something */
const KNOCK = 0.75;

const flat = (p: LinePoint, q: LinePoint) => Math.hypot(q[0] - p[0], q[2] - p[2]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface LineDriver {
  /** What it presses this step, or null once it is at the end of the line */
  next(car: VehicleState): PlayerInput | null;
  /** The height of the floor where the car should be */
  floor(): number;
}

/**
 * Drives along a line the way a player would: it looks a little way ahead, steers with full left, full right or nothing,
 * reacts a moment late, and brakes for a bend that is too tight for `kmh`. Call it once per 60 Hz step.
 */
export function lineDriver(line: readonly LinePoint[], kmh: number): LineDriver {
  const want = kmh / 3.6, last = line.length - 2;
  const keys: number[] = Array(Math.round(REACTION / DT)).fill(0);
  // how fast it can pass each point
  const pace = line.map((p, i) => {
    if (!i || i > last) return want;
    const a = line[i - 1], b = line[i + 1];
    const turn = Math.abs(wrap(Math.atan2(b[0] - p[0], b[2] - p[2]) - Math.atan2(p[0] - a[0], p[2] - a[2])));
    return Math.min(want, (BEND * (flat(a, p) + flat(p, b))) / 2 / Math.max(1e-6, turn));
  });
  for (let i = last; i >= 0; i--) pace[i] = Math.min(pace[i], Math.sqrt(pace[i + 1] ** 2 + 2 * BRAKES * flat(line[i], line[i + 1])));
  let leg = 0, t = 0;
  return {
    next(car) {
      // how far along the leg it is, then a point further on
      for (; ;) {
        const a = line[leg], b = line[leg + 1], len = flat(a, b);
        t = ((car.pos.x - a[0]) * (b[0] - a[0]) + (car.pos.z - a[2]) * (b[2] - a[2])) / len;
        if (t < len || leg === last) break;
        leg++;
      }
      const long = flat(line[leg], line[leg + 1]);
      if (leg === last && t >= long - 1) return null;
      let ahead = Math.max(0, t) + Math.max(LOOK.least, Math.hypot(car.vel.x, car.vel.z) * LOOK.seconds), k = leg;
      while (k < last && ahead > flat(line[k], line[k + 1])) ahead -= flat(line[k], line[k + 1]), k++;
      const a = line[k], b = line[k + 1], part = Math.min(1.5, ahead / flat(a, b));
      const off = wrap(Math.atan2(a[0] + (b[0] - a[0]) * part - car.pos.x, a[2] + (b[2] - a[2]) * part - car.pos.z) - car.yaw);
      // it lets go of a turn before the nose has come all the way round
      const left = off - car.yawVel * (REACTION + 0.05);
      keys.push(Math.abs(left) < 0.05 ? 0 : -Math.sign(left));
      const hold = Math.min(want, Math.sqrt(pace[leg + 1] ** 2 + 2 * BRAKES * Math.max(0, long - t)));
      return { ...createEmptyPlayerInput(), steer: keys.shift()!, throttle: Math.max(-1, Math.min(1, (hold - car.speed) * 0.8)) };
    },
    floor() {
      const a = line[leg], b = line[leg + 1];
      return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, t / flat(a, b)));
    },
  };
}

/** Puts a car at the start of the line, already rolling at `kmh` */
export function startOnLine(car: VehicleState, line: readonly LinePoint[], kmh: number): void {
  const [a, b] = line;
  car.pos = { x: a[0], y: a[1], z: a[2] };
  car.yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  car.vel = { x: Math.sin(car.yaw) * kmh / 3.6, y: 0, z: Math.cos(car.yaw) * kmh / 3.6 };
  car.yawVel = 0;
  car.grounded = true;
  car.airTime = 0;
}

/** Drives a fresh car along a line with nobody about, and says how it went */
export function driveLine(h: AgentHarness, line: readonly LinePoint[], kmh: number, archetype: VehicleArchetypeId = 'sedan'): LineDrive {
  const sim = h.sim, me = sim.getLocalAgent();
  // nobody about but the cars left parked there
  sim.population = undefined;
  sim.traffic = undefined;
  sim.agents = [me];
  const id = h.cheatGiveVehicle(archetype), car = sim.vehicles.find((v) => v.id === id)!;
  sim.vehicles = [car, ...sim.vehicles.filter((v) => v !== car && v.id.startsWith('parked_'))];
  car.driverId = me.id;
  me.vehicleId = id;
  h.cheatTeleport(line[0][0], line[0][2], line[0][1]);
  startOnLine(car, line, kmh);

  const out: LineDrive = { arrived: false, hits: [], seconds: 0, average: 0, top: 0, slowest: Infinity, airborne: 0, tilt: 0, fell: false };
  const driver = lineDriver(line, kmh);
  const limit = (line.slice(1).reduce((sum, p, i) => sum + flat(line[i], p), 0) / (kmh / 3.6)) * 4 + 5;
  let went = 0, lastHit = -1, before = kmh / 3.6;
  for (; out.seconds < limit; out.seconds += DT) {
    const input = driver.next(car);
    if (!input) { out.arrived = true; break; }
    const from = { ...car.pos };
    sim.step(input, DT);
    const speed = Math.hypot(car.vel.x, car.vel.z);
    if (before - speed > KNOCK) {
      if (out.seconds - lastHit > 0.3) out.hits.push({ ...car.pos });
      lastHit = out.seconds;
    }
    before = speed;
    if (car.pos.y < driver.floor() - 1.2) out.fell = true;
    went += Math.hypot(car.pos.x - from.x, car.pos.z - from.z);
    out.top = Math.max(out.top, speed * 3.6);
    out.slowest = Math.min(out.slowest, speed * 3.6);
    out.airborne = Math.max(out.airborne, car.airTime);
    out.tilt = Math.max(out.tilt, Math.abs(car.pitch) * 180 / Math.PI);
  }
  out.average = (went / Math.max(out.seconds, DT)) * 3.6;
  return out;
}

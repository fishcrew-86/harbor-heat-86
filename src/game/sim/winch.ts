import type { CityConfig, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { clamp, dist3D, lerp, normalizeAngle, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';
import { wheelReach } from './sprungBody';

/**
 * A winch on the back of a truck (#865): a drum of cable with a hook on the end. The hook holds anything that offers a
 * `HookPoint`, so nothing in here knows what it is pulling. The cable only ever pulls, never pushes, and it can't pull
 * harder than `CABLE_KN`, so nothing it holds is ever thrown. Weights are in tonnes and forces in kilonewtons.
 */

/** All the cable there is on the drum (m) */
export const CABLE_M = 15;
/** The winch motor stalls just short of this pull; above it the cable is being strained */
export const RATED_KN = 60;
/** The most the cable passes on */
const CABLE_KN = 130;
/** At that pull, it lets go after this long */
const STRAIN_SEC = 0.6;
/** Stretched this far past its length, something is stuck fast and it lets go at once */
const STRETCH_M = 4;
/** Cable speed: reeling in, letting out, and winding an empty hook home (m/s) */
const REEL_IN = 1.4;
const REEL_OUT = 2.2;
const REEL_HOME = 6;
/** The tightest the hook is wound to the pulley (m), on top of the height between them */
const SHORTEST = 0.2;
/** With its brakes on, a truck stands its ground up to this pull */
const BRACED_KN = 45;
/** A car this close to the back of the truck (m) goes up on the wheel-lift */
const LIFT_FROM = 1.3;
const LIFT_HEIGHT = 0.5;
const LIFT_SEC = 1.2;
/** How far a car on the wheel-lift can fold in towards the truck (radians) */
const FOLD = 1.15;

export interface HookPoint {
  /** One hook at a time on each of these */
  id: string;
  label: string;
  /** Infinity for what is fixed to the ground */
  tonnes: number;
  at(): Vec3;
  /** How fast that point is moving along the ground */
  moving(): { x: number; z: number };
  /** The cable changes that point's speed by this much */
  tug(x: number, z: number): void;
  /** A road vehicle can be lifted by this end: 1 is its nose, -1 its tail */
  lift?: { car: VehicleState; end: 1 | -1 };
  /** How far the ground, or the water, lies under it (m): a slack cable lies on that */
  under?: number;
  /** How far the thing's side is from it, going this way (a flat unit vector): the hook shows there (m) */
  side?(x: number, z: number): number;
  /** Something without wheels can be pushed along by the truck's tail (m) */
  shove?(x: number, z: number): void;
  /** With the pulley right over it, the hook hangs over its edge, this much higher */
  top?: number;
}

export interface WinchState {
  /** `home`: on its way back to the drum, or already there */
  mode: 'home' | 'held' | 'hooked' | 'lifted';
  /** Who is carrying the hook */
  by?: string;
  /** The `HookPoint` it is on */
  on?: string;
  /** Cable off the drum (m) */
  out: number;
  /** The control: 1 reels in, -1 lets out */
  reel: -1 | 0 | 1;
  /** What the cable is holding right now (kN) */
  pull: number;
  /** 0 to 1: at 1 the hook lets go */
  strain: number;
  /** What it holds can go up on the wheel-lift */
  lifts?: boolean;
  /** How far up the wheel-lift is, 0 to 1 */
  raised: number;
}

export type WinchEvent = 'lifted' | 'let_go' | 'home';

/** A friend's car on this player's own hook is a copy (friendTows.ts): not theirs to drive, sell or save */
export const GUEST = 'friend_';
export const isGuest = (v: Pick<VehicleState, 'id'>): boolean => v.id.startsWith(GUEST);

export const newWinch = (): WinchState => ({ mode: 'home', out: 0, reel: 0, pull: 0, strain: 0, raised: 0 });

const spec = (v: VehicleState) => VEHICLE_ARCHETYPES[v.archetype];
export const tonnesOf = (v: VehicleState): number => spec(v).mass + (v.cargoMassKg ?? 0) / 1000;

/** A point on the truck's centre line: metres behind its tail, and above the road under it */
function behind(truck: VehicleState, back: number, up: number): Vec3 {
  const d = spec(truck).length / 2 + back;
  return { x: truck.pos.x - Math.sin(truck.yaw) * d, y: truck.pos.y + up + Math.sin(truck.pitch) * d, z: truck.pos.z - Math.cos(truck.yaw) * d };
}
/** Where the cable leaves the boom; it and the lift are as built in art/baku/cars.js */
export const pulleyOf = (truck: VehicleState): Vec3 => behind(truck, 0.17, 2);
const hitchOf = (truck: VehicleState): Vec3 => behind(truck, 0.75, LIFT_HEIGHT);

export function vehicleHook(car: VehicleState, end: 1 | -1): HookPoint {
  const arm = (end * spec(car).length) / 2;
  const { air, water } = spec(car);
  const up = air ? (end === 1 ? 1.35 : 0.95) : 0.45; // a plane's nose and tail sit high
  return {
    id: `${car.id}:${end === 1 ? 'front' : 'back'}`,
    label: car.label,
    tonnes: tonnesOf(car),
    at: () => ({ x: car.pos.x + Math.sin(car.yaw) * arm, y: car.pos.y + up - Math.sin(car.pitch) * arm, z: car.pos.z + Math.cos(car.yaw) * arm }),
    moving: () => ({ x: car.vel.x + Math.cos(car.yaw) * car.yawVel * arm, z: car.vel.z - Math.sin(car.yaw) * car.yawVel * arm }),
    // tyres roll forwards but not sideways: a pull from the side turns the car instead of sliding it
    tug: (x, z) => {
      const along = x * Math.sin(car.yaw) + z * Math.cos(car.yaw);
      const across = x * Math.cos(car.yaw) - z * Math.sin(car.yaw);
      car.vel.x += Math.sin(car.yaw) * along;
      car.vel.z += Math.cos(car.yaw) * along;
      car.yawVel = clamp(car.yawVel + across / arm, -2.5, 2.5);
    },
    under: water ? 0.2 : up,
    lift: air || water ? undefined : { car, end },
  };
}

/** Something loose: a crate, a bench, a bin. Its owner moves it by `vel`, which the cable changes */
export const looseHook = (id: string, label: string, body: { pos: Vec3; vel: Vec3 }, tonnes: number, up = 0.4): HookPoint => ({
  id, label, tonnes,
  at: () => ({ ...body.pos, y: body.pos.y + up }),
  moving: () => body.vel,
  tug: (x, z) => { body.vel.x += x; body.vel.z += z; },
});

export const fixedHook = (id: string, label: string, pos: Vec3, thick = 0): HookPoint => ({
  id, label, under: 0.4, side: () => thick, tonnes: Infinity, at: () => pos, moving: () => ({ x: 0, z: 0 }), tug: () => {},
});

/** Is another truck's hook already on it? */
export const hookTaken = (winches: Iterable<WinchState>, id: string): boolean => [...winches].some((w) => w.on === id);

export function takeHook(w: WinchState, by: string): boolean {
  if (w.mode !== 'home') return false;
  Object.assign(w, newWinch(), { mode: 'held', by, out: w.out });
  return true;
}

/** Puts a held hook on something; false when the cable doesn't reach */
export function hookOn(w: WinchState, truck: VehicleState, point: HookPoint): boolean {
  const d = dist3D(pulleyOf(truck), point.at());
  if (w.mode !== 'held' || d > CABLE_M) return false;
  Object.assign(w, newWinch(), { mode: 'hooked', on: point.id, lifts: !!point.lift || undefined, out: Math.min(CABLE_M, d + 0.3) });
  return true;
}

/** A crate or a dumpster sliding on when the truck brakes stops at its tail, not inside it */
export function keepOffTail(truck: VehicleState, point: HookPoint): void {
  if (!point.shove) return;
  const { length, width } = spec(truck), sin = Math.sin(truck.yaw), cos = Math.cos(truck.yaw), at = point.at();
  const dx = at.x - truck.pos.x, dz = at.z - truck.pos.z, ahead = dx * sin + dz * cos, across = dx * cos - dz * sin;
  const into = ahead + length / 2 + Math.max(0.3, point.side?.(sin, cos) ?? 0);
  if (into <= 0 || ahead > 0 || Math.abs(across) > width / 2 + 0.3) return;
  point.shove(-sin * into, -cos * into);
  const v = point.moving(), closing = (v.x - truck.vel.x) * sin + (v.z - truck.vel.z) * cos;
  if (closing > 0) point.tug(-sin * closing, -cos * closing);
}

/** Drops the hook, or takes it off what it holds. It winds itself home. */
export function letGo(w: WinchState): void {
  Object.assign(w, newWinch(), { out: w.out, by: undefined, on: undefined, lifts: undefined });
}

/** Someone walking with the hook: the cable follows them, and at its end holds them back. Changes `pos`. */
export function walkHook(w: WinchState, truck: VehicleState, pos: Vec3): void {
  const from = pulleyOf(truck);
  const drop = from.y - pos.y - 1;
  const most = Math.sqrt(Math.max(0, CABLE_M ** 2 - drop ** 2));
  const dx = pos.x - from.x, dz = pos.z - from.z, d = Math.hypot(dx, dz);
  if (d > most) {
    pos.x = from.x + (dx / d) * most;
    pos.z = from.z + (dz / d) * most;
  }
  w.out = Math.min(CABLE_M, Math.hypot(Math.min(d, most), drop));
}

/**
 * One step of the cable. Run it after the vehicles have moved. `braced` is a truck with its brakes on or nobody in it.
 * A car already on the wheel-lift is moved by `stepLifted` instead.
 */
export function stepWinch(w: WinchState, truck: VehicleState, point: HookPoint | null, braced: boolean, dt: number): WinchEvent | null {
  if (w.mode === 'home') {
    const was = w.out;
    w.out = Math.max(0, was - REEL_HOME * dt);
    return was > 0 && w.out === 0 ? 'home' : null;
  }
  if (w.mode === 'held') return null;
  if (!point) { // what it held is gone
    letGo(w);
    return 'let_go';
  }
  if (w.mode === 'lifted') {
    w.raised = Math.min(1, w.raised + dt / LIFT_SEC);
    return null;
  }

  const from = pulleyOf(truck), to = point.at();
  const gap = Math.max(0.01, dist3D(from, to));
  // the harder it pulls, the slower the drum turns
  const shortest = Math.abs(from.y - to.y) + SHORTEST; // it can't be wound tighter than straight down off the boom
  if (w.reel === 1) w.out = Math.max(shortest, Math.min(w.out, Math.max(w.out - REEL_IN * dt * clamp(2 * (0.95 - w.pull / RATED_KN), 0, 1), gap - 0.5)));
  else if (w.reel === -1) w.out = Math.min(CABLE_M, w.out + REEL_OUT * dt);

  const flat = Math.max(0.01, Math.hypot(to.x - from.x, to.z - from.z));
  if (point.lift && w.reel === 1 && flat < LIFT_FROM) {
    Object.assign(w, { mode: 'lifted', reel: 0, pull: 0, strain: 0, raised: 0 });
    return 'lifted';
  }

  w.pull = 0;
  if (gap > w.out) {
    const nx = (to.x - from.x) / flat, nz = (to.z - from.z) / flat;
    const level = Math.max(0.3, flat / gap); // the share of the pull that runs along the ground
    const a = pointSpeed(truck, from), b = point.moving();
    const parting = ((b.x - a.x) * nx + (b.z - a.z) * nz) * level;
    const stop = parting + Math.min(2.5, (gap - w.out) * 8);
    if (stop > 0) {
      const stands = (braced ? BRACED_KN : 0) * dt;
      const light = 1 / point.tonnes, heavy = 1 / tonnesOf(truck);
      let push = stop / level / light;
      if (push > stands) push = (stop / level + stands * heavy) / (light + heavy);
      push = Math.min(push, CABLE_KN * dt);
      point.tug(-nx * push * light, -nz * push * light);
      const drawn = Math.max(0, push - stands) * heavy;
      vehicleHook(truck, -1).tug(nx * drawn, nz * drawn);
      w.pull = push / dt;
    }
  }
  const over = (w.pull - RATED_KN) / (CABLE_KN - RATED_KN);
  w.strain = clamp(w.strain + (over > 0 ? (over * dt) / STRAIN_SEC : -dt), 0, 1);
  if (w.strain < 1 && gap - w.out < STRETCH_M) return null;
  letGo(w);
  return 'let_go';
}

function pointSpeed(v: VehicleState, at: Vec3): { x: number; z: number } {
  return { x: v.vel.x + v.yawVel * (at.z - v.pos.z), z: v.vel.z - v.yawVel * (at.x - v.pos.x) };
}

/**
 * A car up on the wheel-lift follows the truck like a trailer: its raised end stays on the lift and its other wheels
 * roll after it. Run it after the truck has moved; `was` is the truck's velocity before that. `against` is what a
 * driver in the towed car does about it, 0 to 1. The car takes no physics step of its own meanwhile.
 */
export function stepLifted(w: WinchState, truck: VehicleState, was: Vec3, { car, end }: { car: VehicleState; end: 1 | -1 }, city: CityConfig, walls: SolidBox[], dt: number, against = 0): void {
  // the truck's engine and brakes now move both
  const fx = Math.sin(truck.yaw), fz = Math.cos(truck.yaw);
  const share = tonnesOf(truck) / (tonnesOf(truck) + tonnesOf(car));
  const gained = (truck.vel.x - was.x) * fx + (truck.vel.z - was.z) * fz;
  if (truck.grounded && Math.abs(gained) < 0.7) slow(truck, gained * (1 - share));
  if (against > 0) {
    const speed = truck.vel.x * fx + truck.vel.z * fz;
    slow(truck, Math.sign(speed) * Math.min(Math.abs(speed), 8 * against * (1 - share) * dt));
  }

  const { length, radius, height } = spec(car);
  const axle = wheelReach(spec(car)).z, arm = length / 2 + axle;
  const hitch = hitchOf(truck);
  const before = { ...car.pos };
  const back = { x: car.pos.x - Math.sin(car.yaw) * end * axle, z: car.pos.z - Math.cos(car.yaw) * end * axle };
  // the truck was put back on the road somewhere else: the car goes with it
  const left = dist3D(hitch, { x: back.x, y: hitch.y, z: back.z }) > arm + 4;
  // the way the car's raised end points, held within the fold
  let heading = Math.atan2(hitch.x - back.x, hitch.z - back.z);
  heading = truck.yaw + (left ? 0 : clamp(normalizeAngle(heading - truck.yaw), -FOLD, FOLD));
  // when it is first picked up it swings into line instead of jumping
  const now = end === 1 ? car.yaw : car.yaw + Math.PI;
  const turn = normalizeAngle(heading - now), quickest = left ? Math.PI : 3 * dt;
  heading = now + clamp(turn, -quickest, quickest);
  const hx = Math.sin(heading), hz = Math.cos(heading);
  car.yawVel = left ? 0 : clamp(turn, -quickest, quickest) / dt;
  car.yaw = normalizeAngle(end === 1 ? heading : heading + Math.PI);

  const wheels = { x: hitch.x - hx * arm, z: hitch.z - hz * arm };
  const road = querySupportSurface(city, wheels.x, wheels.z, left ? truck.pos.y : car.pos.y);
  const low = road.isWater ? truck.pos.y : road.y;
  const rise = clamp(lerp(truck.pos.y, hitch.y, w.raised) - low, -arm * 0.5, arm * 0.5) / arm;
  const settle = 1 - Math.exp(-12 * dt);
  car.pitch = lerp(car.pitch, -end * Math.asin(rise), settle);
  car.roll = lerp(car.roll, 0, settle);
  const want = { x: wheels.x + hx * axle, z: wheels.z + hz * axle };
  // from where the cable left it, it is drawn the last bit onto the lift
  const near = Math.hypot(want.x - before.x, want.z - before.z), most = (Math.hypot(truck.vel.x, truck.vel.z) + 1.5) * dt + near * 0.1;
  const go = near > most && !left ? most / near : 1;
  car.pos = { x: lerp(before.x, want.x, go), y: lerp(before.y, low + rise * axle, settle), z: lerp(before.z, want.z, go) };

  // a wall that stops the car stops the truck
  const free = { ...car.pos };
  const hit = resolveHorizontalCollisions(car.pos, radius, height, walls);
  if (hit.hit) {
    truck.pos.x += car.pos.x - free.x;
    truck.pos.z += car.pos.z - free.z;
    const into = truck.vel.x * hit.normalX + truck.vel.z * hit.normalZ;
    if (into < 0) {
      truck.vel.x -= hit.normalX * into;
      truck.vel.z -= hit.normalZ * into;
    }
  }
  car.vel = left ? { ...truck.vel } : { x: (car.pos.x - before.x) / dt, y: 0, z: (car.pos.z - before.z) / dt };
  car.speed = car.vel.x * Math.sin(car.yaw) + car.vel.z * Math.cos(car.yaw);
  car.wheelSpin += (car.speed / 0.38) * dt;
  car.grounded = true;
  car.airTime = 0;
}

function slow(truck: VehicleState, by: number): void {
  truck.vel.x -= Math.sin(truck.yaw) * by;
  truck.vel.z -= Math.cos(truck.yaw) * by;
}

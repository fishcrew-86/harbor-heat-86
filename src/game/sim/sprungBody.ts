import { FLAT_DROP, isFlat } from './flatTyres';
import type { CityConfig, VehicleArchetypeSpec, VehicleState } from '../data/types';
import { clamp, querySupportSurface } from './math';

/**
 * A car's body on four sprung wheels (#515). It owns the up-and-down, nose and lean motion: every wheel pushes on the
 * body with its own spring, so squat, dive, lean, take-off attitude and landings all come out of the same forces.
 * Steering and grip stay in `vehiclePhysics.ts`. `v.pos.y` is the height of the body's road plane: where the tyres'
 * undersides sit when the car is at rest.
 */

const GRAVITY = 9.8;
/** How quickly the body bobs on its springs (radians a second): soft, like a big 1980s car */
const RIDE = 8.5;
/** How far the springs are squeezed by the car's own weight; a hanging wheel drops this much and a little more */
const SAG = GRAVITY / (RIDE * RIDE);
const HANG = SAG + 0.06;
/** Upward wheel travel before the bump stop, and where it can't move any further */
const BUMP = 0.1;
const MAX_TRAVEL = 0.2;
/** Clearance under the bumpers at rest: past this they are on the ground and hold the body up */
const BELLY = 0.28;
const DAMP_SQUEEZE = 0.25;
const DAMP_REBOUND = 0.42;
/** Extra drag on a deeply squeezed spring opening again: after a hard landing the body sits down before it rises */
const DAMP_DEEP = 0.2;
/** Landing on one axle, the body tips over onto the other no faster than this (radians a second) */
const TIP_RATE = 2;
/** Extra stiffness against leaning in turns */
const ANTI_ROLL = 0.5;
/** The most a turn can lean the car, as a share of what would lift its inside wheels */
const LEAN_LIMIT = 0.7;
const SUBSTEPS = 4;
/** In the air the nose follows the car's arc and tips a little past it: how far, the pull towards it and the drag */
const ARC_LEAD = 1.15;
const ARC_PULL = 5.5;
const ARC_DRAG = 1.7;
/** A wheel rolls up onto anything this much higher than its tyre */
const WHEEL_STEP = 0.65;

interface Wheel {
  x: number;
  z: number;
  /** ground under the tyre: height, slope (rise per metre along world x and z) */
  y: number;
  sx: number;
  sz: number;
}

const wheels: Wheel[] = [-1, 1, -1, 1].map(() => ({ x: 0, z: 0, y: 0, sx: 0, sz: 0 }));

const bumpers: Wheel[] = [1, -1].map(() => ({ x: 0, z: 0, y: 0, sx: 0, sz: 0 }));

export interface BodyStep {
  /** wheels touching the ground after the step */
  touching: number;
  /** the fastest a wheel met the ground this step (m/s) */
  hit: number;
  /** the highest ground a wheel is resting on */
  perch: number;
}

/** Where the wheels sit under the body: half the track and half the wheelbase */
export function wheelReach(spec: VehicleArchetypeSpec): { x: number; z: number } {
  return { x: spec.width * 0.5 - 0.16, z: spec.length * 0.31 };
}

/** Height of the body's road plane above (or below) `v.pos.y` at a point on it */
const planeY = (v: VehicleState, x: number, z: number) => x * Math.sin(v.roll) * Math.cos(v.pitch) - z * Math.sin(v.pitch);

/**
 * Moves the body for one step. `pushLong` and `pushSide` are what the tyres did to the car this step (m/s²) along its
 * nose and its own x axis; they pitch and lean it. Changes `v.vel` too: a slope pushes back on a car climbing it.
 */
export function stepSprungBody(v: VehicleState, spec: VehicleArchetypeSpec, city: CityConfig, pushLong: number, pushSide: number, dt: number): BodyStep {
  const { x: halfTrack, z: halfBase } = wheelReach(spec);
  const sinYaw = Math.sin(v.yaw), cosYaw = Math.cos(v.yaw);
  const inertiaPitch = (1.15 * (spec.length ** 2 + spec.height ** 2)) / 12; // heavy ends: the tail takes a moment to come down
  const inertiaRoll = (spec.width ** 2 + spec.height ** 2) / 12;
  const lever = spec.height * 0.34;
  // arcade grip is stronger than a real car's weight could hold down: it leans hard but never lifts onto two wheels
  const squat = clamp(pushLong * lever, -0.7 * GRAVITY * halfBase, 0.7 * GRAVITY * halfBase);
  const tilt = clamp(pushSide * lever, -LEAN_LIMIT * GRAVITY * halfTrack, LEAN_LIMIT * GRAVITY * halfTrack);

  wheels.forEach((w, i) => {
    w.x = i % 2 ? halfTrack : -halfTrack;
    w.z = i < 2 ? halfBase : -halfBase;
    const lx = w.x * Math.cos(v.roll);
    const lz = w.z * Math.cos(v.pitch) + w.x * Math.sin(v.roll) * Math.sin(v.pitch);
    const tyre = v.pos.y + planeY(v, w.x, w.z);
    const hit = querySupportSurface(city, v.pos.x + lx * cosYaw + lz * sinYaw, v.pos.z - lx * sinYaw + lz * cosYaw, Math.max(tyre, v.pos.y) + WHEEL_STEP - 1.25);
    const flat = hit.isWater || hit.normal.y < 0.2;
    w.y = hit.isWater ? -Infinity : hit.y - (isFlat(v, i) ? FLAT_DROP : 0); // down on its rim
    w.sx = flat ? 0 : -hit.normal.x / hit.normal.y;
    w.sz = flat ? 0 : -hit.normal.z / hit.normal.y;
  });

  const landing = !v.grounded || (v.landing ?? 0) > 0;
  v.landing = Math.max(0, (v.landing ?? 0) - dt);
  const h = dt / SUBSTEPS;
  const spring = (RIDE * RIDE) / 4;
  let hit = 0;
  let touching = 0;
  const travel = [0, 0, 0, 0];
  const pushes = [0, 0, 0, 0];
  for (let s = 0; s < SUBSTEPS; s++) {
    let lift = -GRAVITY, nose = 0, lean = 0, backX = 0, backZ = 0;
    touching = 0;
    for (let i = 0; i < 4; i++) travel[i] = wheels[i].y - v.pos.y - planeY(v, wheels[i].x, wheels[i].z);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const t = travel[i];
      pushes[i] = 0;
      if (t <= -HANG) continue;
      touching++;
      const closing = w.sx * v.vel.x + w.sz * v.vel.z - v.vel.y - w.x * v.rollVel + w.z * v.pitchVel;
      hit = Math.max(hit, closing);
      pushes[i] = Math.max(0, spring * (t + SAG) + (closing > 0 ? DAMP_SQUEEZE : DAMP_REBOUND + DAMP_DEEP * clamp(t / BUMP, 0, 1)) * (RIDE / 2) * closing + (t > BUMP ? spring * 3 * (t - BUMP) : 0));
    }
    // the anti-roll bar moves load from the inside wheel to the outside one; it can't push a hanging wheel down
    for (const i of [0, 2]) {
      const moved = clamp(spring * ANTI_ROLL * (clamp(travel[i], -HANG, MAX_TRAVEL) - clamp(travel[i + 1], -HANG, MAX_TRAVEL)), -pushes[i], pushes[i + 1]);
      pushes[i] += moved;
      pushes[i + 1] -= moved;
    }
    for (let i = 0; i < 4; i++) {
      const push = pushes[i];
      const w = wheels[i];
      lift += push;
      nose -= push * w.z;
      lean += push * w.x;
      backX -= push * w.sx;
      backZ -= push * w.sz;
    }
    if (touching) {
      // power can only take weight off front wheels that carry some, and brakes off rear ones: no wheelies
      const lightEnd = squat > 0 ? 0 : 2;
      nose -= squat * ((pushes[lightEnd] > 0 ? 0.5 : 0) + (pushes[lightEnd + 1] > 0 ? 0.5 : 0));
      lean += tilt * (touching / 4);
    }
    v.vel.y += lift * h;
    v.vel.x += backX * h;
    v.vel.z += backZ * h;
    v.pitchVel += (nose / inertiaPitch) * h;
    v.rollVel += (lean / inertiaRoll) * h;
    if (!touching) {
      const along = Math.max(6, Math.hypot(v.vel.x, v.vel.z));
      const forwards = v.vel.x * sinYaw + v.vel.z * cosYaw >= 0 ? 1 : -1;
      const arc = clamp(Math.atan2(-v.vel.y, along) * forwards * ARC_LEAD, -0.5, 0.45) + v.airTilt;
      v.pitchVel += ((arc - v.pitch) * ARC_PULL - v.pitchVel * ARC_DRAG) * h;
      v.rollVel += (-v.roll * 5 - v.rollVel * 2.2) * h;
    }
    // a landing on one axle: that end takes the weight and the other comes down after it, not in the same instant
    const front = Math.min(travel[0], travel[1]), rear = Math.min(travel[2], travel[3]);
    if (landing && Math.max(front, rear) > 0.05 && Math.min(front, rear) <= -HANG) {
      const [a, b] = front > rear ? [wheels[0], wheels[1]] : [wheels[2], wheels[3]];
      const slope = ((a.sx + b.sx) / 2) * v.vel.x + ((a.sz + b.sz) / 2) * v.vel.z;
      v.pitchVel = clamp(v.pitchVel, -TIP_RATE, TIP_RATE);
      v.vel.y = Math.max(v.vel.y, slope - TIP_RATE * halfBase);
    } else if (landing && touching === 4 && Math.max(front, rear) > BUMP) {
      v.pitchVel *= Math.exp(-25 * h); // both ends down: the squash is level, the nose doesn't swing on up
    }
    v.pos.y += v.vel.y * h;
    v.pitch = clamp(v.pitch + v.pitchVel * h, -1.1, 1.1);
    v.roll = clamp(v.roll + v.rollVel * h, -0.8, 0.8);

    // a wheel out of travel is solid, and so is a bumper on the ground: stop it going further and lift the body off it
    bumpers.forEach((b, i) => {
      const [left, right] = i ? [wheels[2], wheels[3]] : [wheels[0], wheels[1]];
      b.z = Math.sign(left.z) * (spec.length / 2 - 0.05);
      b.sx = (left.sx + right.sx) / 2;
      b.sz = (left.sz + right.sz) / 2;
      const beyond = b.z - left.z;
      b.y = Math.min(left.y, right.y) + Math.min(0, (b.sx * sinYaw + b.sz * cosYaw) * beyond); // a rising slope is the wheels' to climb
    });
    for (const w of [...wheels, ...bumpers]) {
      const over = w.y - v.pos.y - planeY(v, w.x, w.z) - (bumpers.includes(w) ? BELLY : MAX_TRAVEL);
      if (over <= 0) continue;
      const give = 1 / (1 + w.z ** 2 / inertiaPitch + w.x ** 2 / inertiaRoll);
      const closing = w.sx * v.vel.x + w.sz * v.vel.z - v.vel.y - w.x * v.rollVel + w.z * v.pitchVel;
      const knock = Math.max(0, closing) * give;
      v.vel.y += knock;
      v.vel.x -= knock * w.sx;
      v.vel.z -= knock * w.sz;
      v.pitchVel -= (knock * w.z) / inertiaPitch;
      v.rollVel += (knock * w.x) / inertiaRoll;
      const shift = over * give;
      v.pos.y += shift;
      v.pitch -= (shift * w.z) / inertiaPitch;
      v.roll += (shift * w.x) / inertiaRoll;
    }
  }

  // where each wheel hangs: on the ground, or dropping out of its arch
  for (let i = 0; i < 4; i++) {
    const w = wheels[i];
    const t = clamp(w.y - v.pos.y - planeY(v, w.x, w.z), -HANG, MAX_TRAVEL);
    v.wheelTravel[i] = Math.max(t, v.wheelTravel[i] - 1.6 * dt);
  }
  const perch = Math.max(-Infinity, ...wheels.filter((_, i) => travel[i] > -HANG).map((w) => w.y));
  return { touching, hit, perch };
}

/** Puts the body level and still, on wheels at rest */
export function settleBody(v: VehicleState): void {
  v.pitch = v.roll = v.pitchVel = v.rollVel = v.yawVel = v.airTilt = 0;
  v.wheelTravel = [0, 0, 0, 0];
}

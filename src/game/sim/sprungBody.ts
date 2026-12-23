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
const RIDE = 9;
/** How far the springs are squeezed by the car's own weight; a hanging wheel drops this much and a little more */
const SAG = GRAVITY / (RIDE * RIDE);
const HANG = SAG + 0.05;
/** Upward wheel travel before the bump stop, and where it can't move any further */
const BUMP = 0.13;
const MAX_TRAVEL = 0.21;
const DAMP_SQUEEZE = 0.3;
const DAMP_REBOUND = 0.5;
/** Extra stiffness against leaning in turns */
const ANTI_ROLL = 0.75;
const SUBSTEPS = 4;
/** In the air the nose slowly follows the car's arc: pull towards it and drag on the turning */
const ARC_PULL = 3.4;
const ARC_DRAG = 1.5;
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

export interface BodyStep {
  /** wheels touching the ground after the step */
  touching: number;
  /** the fastest a wheel met the ground this step (m/s) */
  hit: number;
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
  const inertiaPitch = (spec.length ** 2 + spec.height ** 2) / 12;
  const inertiaRoll = (spec.width ** 2 + spec.height ** 2) / 12;
  const lever = spec.height * 0.34;

  wheels.forEach((w, i) => {
    w.x = i % 2 ? halfTrack : -halfTrack;
    w.z = i < 2 ? halfBase : -halfBase;
    const lx = w.x * Math.cos(v.roll);
    const lz = w.z * Math.cos(v.pitch) + w.x * Math.sin(v.roll) * Math.sin(v.pitch);
    const tyre = v.pos.y + planeY(v, w.x, w.z);
    const hit = querySupportSurface(city, v.pos.x + lx * cosYaw + lz * sinYaw, v.pos.z - lx * sinYaw + lz * cosYaw, tyre + WHEEL_STEP - 1.25);
    const flat = hit.isWater || hit.normal.y < 0.2;
    w.y = hit.isWater ? -Infinity : hit.y;
    w.sx = flat ? 0 : -hit.normal.x / hit.normal.y;
    w.sz = flat ? 0 : -hit.normal.z / hit.normal.y;
  });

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
      pushes[i] = Math.max(0, spring * (t + SAG) + (closing > 0 ? DAMP_SQUEEZE : DAMP_REBOUND) * (RIDE / 2) * closing + (t > BUMP ? spring * 6 * (t - BUMP) : 0));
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
      nose -= pushLong * lever * (touching / 4);
      lean += pushSide * lever * (touching / 4);
    }
    v.vel.y += lift * h;
    v.vel.x += backX * h;
    v.vel.z += backZ * h;
    v.pitchVel += (nose / inertiaPitch) * h;
    v.rollVel += (lean / inertiaRoll) * h;
    if (!touching) {
      const along = Math.max(6, Math.hypot(v.vel.x, v.vel.z));
      const forwards = v.vel.x * sinYaw + v.vel.z * cosYaw >= 0 ? 1 : -1;
      const arc = clamp(Math.atan2(-v.vel.y, along) * forwards, -0.7, 0.5) + v.airTilt;
      v.pitchVel += ((arc - v.pitch) * ARC_PULL - v.pitchVel * ARC_DRAG) * h;
      v.rollVel += (-v.roll * 5 - v.rollVel * 2.2) * h;
    }
    v.pos.y += v.vel.y * h;
    v.pitch = clamp(v.pitch + v.pitchVel * h, -1.1, 1.1);
    v.roll = clamp(v.roll + v.rollVel * h, -0.8, 0.8);

    // a wheel out of travel is solid: stop it going further and lift the body off it
    for (const w of wheels) {
      const over = w.y - v.pos.y - planeY(v, w.x, w.z) - MAX_TRAVEL;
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
  return { touching, hit };
}

/** Puts the body level and still, on wheels at rest */
export function settleBody(v: VehicleState): void {
  v.pitch = v.roll = v.pitchVel = v.rollVel = v.yawVel = v.airTilt = 0;
  v.wheelTravel = [0, 0, 0, 0];
}

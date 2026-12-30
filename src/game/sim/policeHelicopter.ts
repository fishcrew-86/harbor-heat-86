import { HEAT } from '../data/heatRules';
import type { CityConfig, Vec3 } from '../data/types';
import { isBelowGround } from './belowGround';
import type { SolidBox } from './math';

/**
 * The police helicopter (#47). At Heat 4 it lifts off the precinct roof, flies over you and holds you in its
 * searchlight. While the light is on you outdoors the police can see you, so Heat won't cool. Lose the light by
 * outrunning it in a fast car or getting under a roof. When Heat drops below 4 it flies home and lands.
 * Pure state: simulation.ts calls `step` and reads `spotting`; the renderer reads `pos`, `yaw`, `light`, `active`.
 */

/** Cruising height above you (m) */
export const HELI_ALTITUDE = 34;
/** Top speed (m/s): a fast car on a straight can pull away from it */
const HELI_SPEED = 26;
const HELI_CLIMB = 8;
/** It circles you this far out (m), once round every ORBIT_SEC */
const ORBIT_RADIUS = 16;
const ORBIT_SEC = 24;
/** The light's pool on the ground slides toward you this fast (m/s) and lights this radius (m) */
const LIGHT_SPEED = 14;
export const LIGHT_RADIUS = 6;
/** The pool stays within this distance of the point under the helicopter (m) */
const BEAM_REACH = 28;
/** It only finds you in its light from this close, horizontally (m) */
const SPOT_RANGE = 70;

export interface HeliTarget {
  pos: Vec3;
  /** under a roof: indoors, in a tunnel, or with a deck or bridge overhead (underCover) */
  covered: boolean;
}

/** Down in the tunnels, or with something solid overhead: a garage deck or a bridge (`solids`: walls and floor slabs) */
export function underCover(city: CityConfig, pos: Vec3, solids: readonly SolidBox[]): boolean {
  if (isBelowGround(city, pos)) return true;
  return solids.some((b) => b.minY > pos.y + 1.9 && pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ);
}

export class PoliceHelicopter {
  public active = false;
  public pos: Vec3 = { x: 0, y: 0, z: 0 };
  public yaw = 0;
  /** where the searchlight's beam meets the ground */
  public light: Vec3 = { x: 0, y: 0, z: 0 };
  /** the light is on you and nothing covers you */
  public spotting = false;
  /** heading home to land */
  public returning = false;
  private orbit = 0;
  private lastOutside?: Vec3;
  public lightOn = false;

  public reset(): void {
    this.active = false;
    this.returning = false;
    this.spotting = false;
    this.lastOutside = undefined;
    this.lightOn = false;
  }

  public step(heat: number, target: HeliTarget, pad: Vec3, dt: number): void {
    // Don't dispatch to a hidden target or track movement between rooms and floors.
    if (!target.covered && heat >= HEAT.helicopter) this.lastOutside = { ...target.pos };
    const aim = this.lastOutside ?? pad;
    this.lightOn = heat >= HEAT.helicopter && !target.covered;
    if (heat >= HEAT.helicopter) {
      if (!this.active) {
        if (!this.lastOutside) return;
        this.active = true;
        this.pos = { ...pad };
        this.light = { x: pad.x, y: 0, z: pad.z };
        this.yaw = Math.atan2(aim.x - pad.x, aim.z - pad.z);
      }
      this.returning = false;
    } else if (this.active) this.returning = true;
    if (!this.active) {
      this.spotting = false;
      return;
    }

    // Cruise this high over you, and always well clear of the precinct roof
    const cruise = Math.max(aim.y + HELI_ALTITUDE, pad.y + 12);
    let goal: { x: number; z: number };
    if (this.returning) goal = pad;
    else {
      this.orbit += (dt / ORBIT_SEC) * Math.PI * 2;
      goal = { x: aim.x + Math.cos(this.orbit) * ORBIT_RADIUS, z: aim.z + Math.sin(this.orbit) * ORBIT_RADIUS };
    }
    const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz);
    // Climb first off the pad, then fly; on the way home fly first, then set down
    const high = this.pos.y >= Math.min(cruise, pad.y + 12) - 2;
    const canFly = this.returning ? true : high || d < 1;
    if (canFly && d > 0.01) {
      const step = Math.min(d, HELI_SPEED * dt);
      this.pos.x += (dx / d) * step;
      this.pos.z += (dz / d) * step;
      if (d > 2) this.yaw = turn(this.yaw, Math.atan2(dx, dz), 1.6 * dt);
    }
    const wantY = this.returning ? (d > 2 ? Math.max(this.pos.y, pad.y + 12) : pad.y) : cruise;
    this.pos.y += Math.sign(wantY - this.pos.y) * Math.min(Math.abs(wantY - this.pos.y), HELI_CLIMB * dt);

    if (this.returning) {
      this.light = { x: this.pos.x, y: 0, z: this.pos.z };
      this.spotting = false;
      if (d < 0.5 && Math.abs(this.pos.y - pad.y) < 0.2) this.reset();
      return;
    }
    if (!this.lightOn) {
      this.spotting = false;
      return;
    }
    // The light pool chases you over the ground, a step behind
    const lx = target.pos.x - this.light.x, lz = target.pos.z - this.light.z, ld = Math.hypot(lx, lz);
    const ls = Math.min(ld, LIGHT_SPEED * dt);
    if (ld > 0.01) {
      this.light.x += (lx / ld) * ls;
      this.light.z += (lz / ld) * ls;
    }
    // The beam only reaches so far from under the helicopter: on the way in, the pool rides along with it
    const bx = this.light.x - this.pos.x, bz = this.light.z - this.pos.z, bd = Math.hypot(bx, bz);
    if (bd > BEAM_REACH) {
      this.light.x = this.pos.x + (bx / bd) * BEAM_REACH;
      this.light.z = this.pos.z + (bz / bd) * BEAM_REACH;
    }
    this.light.y = target.pos.y;
    const near = Math.hypot(this.pos.x - target.pos.x, this.pos.z - target.pos.z) <= SPOT_RANGE;
    this.spotting = high && near && Math.hypot(target.pos.x - this.light.x, target.pos.z - this.light.z) <= LIGHT_RADIUS;
  }
}

function turn(from: number, to: number, max: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-max, Math.min(max, d));
}

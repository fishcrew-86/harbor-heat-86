import type { Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SolidBox } from './math';

/** Something else on the road: a car in traffic, a parked one, a friend's */
export interface PassedCar { pos: Vec3; vel: Vec3; yaw: number; archetype: VehicleArchetypeId }
/** You shot past something: how close and fast, 0..1, and the side it was on, -1 (left) or 1 (right) */
export interface Miss { power: number; side: -1 | 1 }

/** Slower past it than this is just driving (m/s) */
const FAST = 15;
/** This much more is as loud as it gets (m/s) */
const SPAN = 28;
/** The room left between the two: a car (m), and a post or a wall's end, which line every street */
const CAR_GAP = 1.6;
const POST_GAP = 0.9;
/** Longer than this is a wall you drive along, not a thing you pass (m) */
const LONGEST_POST = 8;
/** The air is silent for this long after one, and after a knock (s) */
const REST = 0.3;
export const NEAR_MISS_REACH = 8;

/** The rush of air when you shoot past something without touching it (#805). Only who sits in the car hears it. */
export class NearMiss {
  private rest = 0;
  private news: Miss[] = [];

  /** Once a sim step, after everything has moved. `touching`: it is scraping along something, or has just hit it. */
  step(v: VehicleState | null, cars: readonly PassedCar[], solids: readonly SolidBox[], touching: boolean, dt: number): void {
    this.rest = touching ? REST : Math.max(0, this.rest - dt);
    if (!v || v.disabled || this.rest > 0 || dt <= 0) return;
    const spec = VEHICLE_ARCHETYPES[v.archetype], going = Math.hypot(v.vel.x, v.vel.z);
    if (spec.air || spec.water || going < 1) return;
    const dx = v.vel.x / going, dz = v.vel.z / going;
    let best: Miss | null = null;
    /** `wide`: how far it reaches to the side from its middle */
    const pass = (x: number, z: number, wide: number, closing: number, room: number) => {
      if (closing < FAST) return;
      const ahead = (x - v.pos.x) * dx + (z - v.pos.z) * dz;
      if (ahead > 0 || ahead + closing * dt <= 0) return; // not in this step
      const right = (z - v.pos.z) * dx - (x - v.pos.x) * dz;
      const gap = Math.abs(right) - wide - spec.width / 2;
      if (gap <= 0 || gap > room) return;
      const power = (0.45 + 0.55 * Math.min(1, (closing - FAST) / SPAN)) * (1 - 0.45 * (gap / room));
      if (!best || power > best.power) best = { power, side: right < 0 ? -1 : 1 };
    };
    for (const c of cars) {
      if (Math.abs(c.pos.y - v.pos.y) > 2) continue;
      const at = VEHICLE_ARCHETYPES[c.archetype], sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
      const wide = (at.length * Math.abs(cos * dx - sin * dz) + at.width * Math.abs(sin * dx + cos * dz)) / 2;
      pass(c.pos.x, c.pos.z, wide, going - (c.vel.x * dx + c.vel.z * dz), CAR_GAP);
    }
    for (const b of solids) {
      const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
      if (Math.max(w, d) > LONGEST_POST || b.minY > v.pos.y + 1.2 || b.maxY < v.pos.y + 1) continue;
      pass((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, (w * Math.abs(dz) + d * Math.abs(dx)) / 2, going, POST_GAP);
    }
    if (!best) return;
    this.news.push(best);
    this.rest = REST;
  }

  /** What went past since the last call */
  drain(): Miss[] {
    return this.news.length ? this.news.splice(0) : [];
  }
}

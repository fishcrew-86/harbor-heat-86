import { CIVILIAN_TUNING as TUNING, vehicleDamage } from '../data/civilianConfig';
import type { Vec3 } from '../data/types';
import type { CivilianHit, Pedestrian, PedestrianPopulation } from './pedestrians';
import type { CarBody } from './propCollision';
import { hipCentre } from './ragdoll';

/** Finds where vehicles touch civilians and turns it into hits (#336). */

export interface StrikingCar extends CarBody {
  id: string;
  /** Driven by a player, who answers for what it does */
  byPlayer: boolean;
}

type Struck = Pick<Pedestrian, 'pos' | 'yaw' | 'speed' | 'ragdoll'>;

const PERSON_RADIUS = 0.3;
const BUMPER_Y = 0.55;
const STILL = 0.3; // m/s: slower than this nothing happens
const THROW = 1.1; // how much faster than the car the struck legs leave
const BRUSH_PUSH = 1.5; // m/s sideways when a car slides past

/** How fast the struck legs leave the ground (m/s): a slow hit topples someone, a fast one scoops them up */
const lift = (closing: number) => Math.min(10, closing * 0.12 + Math.max(0, closing - 12));

/** The touched side's direction (car to person) and how fast the car closes on the person along it */
export function vehicleContact(car: CarBody, p: Struck, dt: number): { normal: Vec3; closing: number; point: Vec3 } | null {
  const s = Math.sin(car.yaw), k = Math.cos(car.yaw);
  const low = p.ragdoll ? p.ragdoll.points : [p.pos];
  const pace = p.ragdoll ? hipSpeed(p) : { x: Math.sin(p.yaw) * p.speed, z: Math.cos(p.yaw) * p.speed };
  const vx = car.vel.x - pace.x, vz = car.vel.z - pace.z;
  if (Math.hypot(vx, vz) < STILL) return null;
  const radius = p.ragdoll ? 0.1 : PERSON_RADIUS;
  const hw = car.width / 2 + radius, hl = car.length / 2 + radius;
  for (const q of low) {
    if (q.y > car.pos.y + car.height || q.y + (p.ragdoll ? 0.1 : 1.7) < car.pos.y) continue;
    const dx = q.x - car.pos.x, dz = q.z - car.pos.z;
    const across = dx * k - dz * s, along = dx * s + dz * k;
    if (Math.abs(across) >= hw || Math.abs(along) >= hl) continue;
    if (p.ragdoll) {
      // lying down: run over in the direction of travel
      const speed = Math.hypot(vx, vz);
      return { normal: { x: vx / speed, y: 0, z: vz / speed }, closing: speed, point: hipCentre(p.ragdoll) };
    }
    // the side they came in by is the one crossed last, so a hit on the corner of the bonnet stays a frontal hit
    const va = vx * k - vz * s, vl = vx * s + vz * k;
    const sinceAcross = (hw - Math.abs(across)) / Math.max(1e-6, va * Math.sign(across));
    const sinceAlong = (hl - Math.abs(along)) / Math.max(1e-6, vl * Math.sign(along));
    const entered = Math.min(sinceAcross > 0 ? sinceAcross : Infinity, sinceAlong > 0 ? sinceAlong : Infinity) <= dt * 1.5;
    // someone beside the car's line is clipped by its flank, however fast it goes past
    const front = Math.abs(across) >= car.width / 2 ? false : entered ? sinceAlong > 0 && (sinceAlong <= sinceAcross || sinceAcross <= 0) : hl - Math.abs(along) < hw - Math.abs(across);
    const a = front ? 0 : Math.sign(across) || 1, l = front ? Math.sign(along) || 1 : 0;
    const normal = { x: a * k + l * s, y: 0, z: l * k - a * s };
    return { normal, closing: Math.max(0, vx * normal.x + vz * normal.z), point: { x: q.x, y: q.y + BUMPER_Y, z: q.z } };
  }
  return null;
}

/** The shove a car gives someone who is already lying down */
export function runOver(normal: Vec3, closing: number): Vec3 {
  return { x: normal.x * closing * 0.3, y: Math.min(1.5, closing * 0.08), z: normal.z * closing * 0.3 };
}

function hipSpeed(p: Struck): { x: number; z: number } {
  const { points, prev } = p.ragdoll!, i = 9; // a hip
  return { x: (points[i].x - prev[i].x) * 60, z: (points[i].z - prev[i].z) * 60 };
}

/**
 * Every vehicle against every civilian nearby. Call after the vehicles have moved and before the population steps.
 * `told` hears each hit that landed, for the friend whose game runs the crowd (#663).
 */
export function strikeCivilians(pop: PedestrianPopulation, cars: readonly StrikingCar[], dt: number,
  told: (id: number, hit: CivilianHit) => void = () => {}): void {
  const hit = (id: number, h: CivilianHit) => {
    const result = pop.hit(id, h);
    if (result !== 'ignored') told(id, h);
    return result;
  };
  for (const car of cars) {
    if (Math.hypot(car.vel.x, car.vel.z) < STILL) continue;
    const reach = car.length / 2 + 2;
    for (const p of pop.people) {
      if (!p.near || Math.abs(p.pos.x - car.pos.x) > reach || Math.abs(p.pos.z - car.pos.z) > reach) continue;
      const touch = vehicleContact(car, p, dt);
      if (!touch) continue;
      const { normal, closing, point } = touch;
      const knockdown = closing >= TUNING.nudgeSpeed;
      if (p.ragdoll) {
        // the solver handles the shoving about. One pass is one blow: the next counts once they have come to rest
        if (!knockdown || pop.strikingStill(p.id, car.id) || hipCentre(p.ragdoll).y > p.pos.y + 0.6) continue;
        hit(p.id, { sourceId: car.id, byPlayer: car.byPlayer, point, damage: vehicleDamage(closing), knockdown, struck: closing,
          dv: runOver(normal, closing) });
        continue;
      }
      const push = knockdown ? closing * THROW : Math.max(BRUSH_PUSH, closing * 1.2);
      const result = hit(p.id, { sourceId: car.id, byPlayer: car.byPlayer, point, damage: vehicleDamage(closing), knockdown, struck: knockdown ? closing : undefined,
        dv: { x: normal.x * push, y: knockdown ? lift(closing) : 0, z: normal.z * push } });
      if (result !== 'down' && result !== 'killed') continue;
      // what the person gained, the car lost
      const lost = Math.min(closing, (TUNING.massKg * push) / car.mass);
      car.vel.x -= normal.x * lost;
      car.vel.z -= normal.z * lost;
    }
  }
}

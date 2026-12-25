import type { Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SolidBox } from './math';

type Point = Pick<Vec3, 'x' | 'z'>;

const holds = (b: SolidBox, p: Point) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;

/** Nearly every wall in town is off to one side of you both. This runs for all of them, many times a frame, so those go first. */
const aside = (b: SolidBox, p: Point, q: Point) =>
  (p.x < b.minX && q.x < b.minX) || (p.x > b.maxX && q.x > b.maxX) || (p.z < b.minZ && q.z < b.minZ) || (p.z > b.maxZ && q.z > b.maxZ);

function crosses(b: SolidBox, from: Point, to: Point): boolean {
  let enter = 0, leave = 1;
  for (const [a, d, min, max] of [[from.x, to.x - from.x, b.minX, b.maxX], [from.z, to.z - from.z, b.minZ, b.maxZ]]) {
    if (Math.abs(d) < 1e-9) {
      if (a < min || a > max) return false;
      continue;
    }
    const t0 = (min - a) / d, t1 = (max - a) / d;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter <= leave;
}

/**
 * Whether a wall, window or shut door as tall as you stands between you and something you could reach for. Counters,
 * fences and crates are low enough to reach over, and what stands in a rack is not walled off by the rack.
 */
export function walledOff(from: Vec3, to: Point, boxes: readonly SolidBox[]): boolean {
  return boxes.some((b) => !aside(b, from, to) && b.minY <= from.y + 0.6 && b.maxY >= from.y + 1.7 && crosses(b, from, to) && !holds(b, to));
}

/** The same for a whole vehicle: its middle and both rear corners are out of reach */
export function carWalledOff(from: Vec3, v: Pick<VehicleState, 'pos' | 'yaw' | 'archetype'>, boxes: readonly SolidBox[]): boolean {
  const { length, width } = VEHICLE_ARCHETYPES[v.archetype];
  const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  const rear = (side: number) => ({ x: v.pos.x - sin * length / 2 + cos * side, z: v.pos.z - cos * length / 2 - sin * side });
  return [v.pos, rear(width / 2), rear(-width / 2)].every((p) => walledOff(from, p, boxes));
}

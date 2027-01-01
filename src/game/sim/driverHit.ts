import { DRIVER_EYE } from '../data/roadLayout';
import type { Vec3, VehicleArchetypeId } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/**
 * Whether a bullet that hits a vehicle reaches whoever drives it (#750). It flies on through the vehicle in a straight
 * line: the engine stops it, a window lets it through, and the car's metal takes some of it off. One rule for every
 * driver: you, a friend, the police and the gangs.
 */

/** What is left of a bullet that came through a door, the roof, the boot or the hood. Placeholder until the balance pass. */
export const THROUGH_METAL = 0.5;

type Box = [minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number];
interface Inside {
  /** The cab, back to front */
  cab: [back: number, front: number];
  /** Up to here it is metal, above it glass (or nothing, on a boat) */
  belt: number;
  engine: Box;
  /** Behind the seats is a wall or a load, not a window */
  solidBack?: true;
  /** No roof */
  open?: true;
}

/** As the models are built (art/baku/cars.js, garbageTruck.js, boat.js and plane.js): metres from the vehicle's middle, x to its left, z forward */
const INSIDE: Record<VehicleArchetypeId, Inside> = {
  coupe: { cab: [-1.55, 0.72], belt: 0.81, engine: [-0.45, 0.45, 0.2, 0.7, 0.85, 1.8] },
  sedan: { cab: [-1.34, 0.78], belt: 0.94, engine: [-0.45, 0.45, 0.25, 0.85, 0.95, 1.9] },
  police: { cab: [-1.36, 0.8], belt: 0.96, engine: [-0.45, 0.45, 0.25, 0.87, 0.95, 1.95] },
  muscle: { cab: [-1.72, 0.62], belt: 0.92, engine: [-0.48, 0.48, 0.25, 0.86, 0.8, 2.0] },
  exotic: { cab: [-1.22, 0.98], belt: 0.76, engine: [-0.48, 0.48, 0.2, 0.8, -1.8, -0.8] }, // behind the seats
  offroad: { cab: [-1.98, 0.72], belt: 1.17, engine: [-0.45, 0.45, 0.45, 1.05, 0.85, 1.8] },
  pickup: { cab: [-0.54, 0.94], belt: 1.09, engine: [-0.48, 0.48, 0.4, 1.0, 1.1, 2.3] },
  tow_truck: { cab: [-0.32, 1.3], belt: 1.23, engine: [-0.5, 0.5, 0.45, 1.12, 1.45, 2.65] },
  van: { cab: [0.5, 1.98], belt: 1.18, engine: [-0.55, 0.55, 0.4, 1.02, 1.75, 2.4], solidBack: true },
  truck: { cab: [1.2, 2.6], belt: 1.33, engine: [-0.55, 0.55, 0.5, 1.15, 2.2, 2.8], solidBack: true },
  garbage_truck: { cab: [1.22, 2.95], belt: 1.44, engine: [-0.55, 0.55, 0.3, 0.85, 1.65, 2.75], solidBack: true },
  boat: { cab: [-3.1, 3.1], belt: 0.95, engine: [-0.27, 0.27, 0.4, 1.16, -3.79, -3.2], open: true },
  plane: { cab: [-0.6, 2.9], belt: 1.6, engine: [-0.55, 0.55, 0.9, 2.0, 3.1, 4.15], solidBack: true },
};
const PILOT_EYE = [0.3, 1.95, 1.75] as const;
const eyeOf = (kind: VehicleArchetypeId) => DRIVER_EYE[kind] ?? PILOT_EYE;

/** Head and chest, around the eyes: half a width, below, above, behind, ahead (m) */
const BODY = { side: 0.24, down: 0.8, up: 0.16, back: 0.24, front: 0.18 };

type Car = { archetype: VehicleArchetypeId; pos: Vec3; yaw: number };

/** The face a ray comes into a box by, and how far along; null when it misses. From inside, 0 and no face. */
function enters(o: Vec3, d: Vec3, [x0, x1, y0, y1, z0, z1]: Box): { t: number; by: 'x' | 'y' | 'z' | null } | null {
  let t = 0, out = Infinity, by: 'x' | 'y' | 'z' | null = null;
  for (const [axis, lo, hi] of [['x', x0, x1], ['y', y0, y1], ['z', z0, z1]] as const) {
    if (Math.abs(d[axis]) < 1e-9) {
      if (o[axis] < lo || o[axis] > hi) return null;
      continue;
    }
    const a = (lo - o[axis]) / d[axis], b = (hi - o[axis]) / d[axis];
    if (Math.min(a, b) > t) { t = Math.min(a, b); by = axis; }
    out = Math.min(out, Math.max(a, b));
  }
  return out >= t ? { t, by } : null;
}

/** How much of a bullet reaches the driver: 1 through a window, THROUGH_METAL through the body, 0 when it misses them or the engine stops it. `dir` is a unit vector. */
export function reachesDriver(from: Vec3, dir: Vec3, car: Car): number {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw), x = from.x - car.pos.x, z = from.z - car.pos.z;
  const o = { x: x * c - z * s, y: from.y - car.pos.y, z: x * s + z * c };
  const d = { x: dir.x * c - dir.z * s, y: dir.y, z: dir.x * s + dir.z * c };
  const inside = INSIDE[car.archetype], [ex, ey, ez] = eyeOf(car.archetype);
  const driver = enters(o, d, [ex - BODY.side, ex + BODY.side, ey - BODY.down, ey + BODY.up, ez - BODY.back, ez + BODY.front]);
  if (!driver) return 0;
  const engine = enters(o, d, inside.engine);
  if (engine && engine.t < driver.t) return 0;
  const { width, height } = VEHICLE_ARCHETYPES[car.archetype];
  const cab = enters(o, d, [-width / 2, width / 2, 0, height, ...inside.cab]);
  if (!cab?.by) return 1; // fired from inside it
  const metal = o.y + d.y * cab.t < inside.belt || (cab.by === 'y' && !inside.open) || (cab.by === 'z' && d.z > 0 && inside.solidBack);
  return metal ? THROUGH_METAL : 1;
}

/** Where to aim at whoever drives this: just under the eyes */
export function driverAt(car: Car): Vec3 {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw), [x, y, z] = eyeOf(car.archetype);
  return { x: car.pos.x + x * c + z * s, y: car.pos.y + y - 0.12, z: car.pos.z - x * s + z * c };
}

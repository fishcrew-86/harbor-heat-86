import { findPlacement, resolveCityPlacementVec3 } from './sites';
import type { CityConfig, Vec3 } from './types';

/**
 * The Cracker (#15, ADR-009 item 8): the hidden man in the tunnels who opens locked crates for a fee. His mark is chalked
 * on every crate and sprayed on the walls that lead to him, and he is on your map once you have met him.
 */
export const CRACKER_FEE = 1000;
/** In `career.foundShortcutIds`, with the other secrets the map keeps until you find them (#803) */
export const CRACKER_ID = 'cracker';
const MARK = 'cracker_mark_';

/** Where he stands, for the map; undefined in a town without him */
export const crackerSpot = (city: CityConfig): Vec3 | undefined =>
  (city.placements.cracker_counter ? resolveCityPlacementVec3(city, 'cracker_counter') : undefined);

/**
 * His mark, drawn the same on a crate's lid and on a wall: lines to follow with chalk or a spray can, 1 = the ring's
 * radius, x right and y down. A keyhole in a ring, with three strokes over it.
 */
const arc = (r: number, from: number, to: number, cy = 0): [number, number][] =>
  Array.from({ length: 21 }, (_, i) => { const a = from + ((to - from) * i) / 20; return [Math.cos(a) * r, cy + Math.sin(a) * r]; });
export const MARK_LINES: readonly (readonly [number, number][])[] = [
  arc(1, -1.45, Math.PI * 2 - 1.62),
  arc(0.27, 0, Math.PI * 2, -0.24), [[-0.1, 0.02], [-0.25, 0.6], [0.25, 0.6], [0.1, 0.02]],
  ...[-0.62, 0, 0.62].map((a): [number, number][] => [[Math.sin(a) * 1.25, -Math.cos(a) * 1.25], [Math.sin(a) * 1.62, -Math.cos(a) * 1.62]]),
];

export interface CrackerMark { id: string; x: number; y: number; z: number; /** The way it faces */ nx: number; nz: number; /** The way to him, as you stand facing the wall */ arrow: 'left' | 'right' }

/** Every mark on a wall, its arrow worked out from the tunnels' own roads so it can't point the wrong way */
export function crackerMarks(city: CityConfig): CrackerMark[] {
  const him = crackerSpot(city);
  if (!him) return [];
  const nodes = new Map(city.roadGraph.filter((n) => n.zone === 'tunnel').map((n) => [n.id, n]));
  const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const door = [...nodes.values()].reduce((a, b) => (gap(b, him) < gap(a, him) ? b : a));
  const far = new Map([[door.id, 0]]), open = [door.id];
  while (open.length) {
    const id = open.sort((a, b) => far.get(b)! - far.get(a)!).pop()!;
    for (const to of nodes.get(id)!.neighbors) {
      if (!nodes.has(to)) continue;
      const d = far.get(id)! + gap(nodes.get(id)!, nodes.get(to)!);
      if (d < (far.get(to) ?? Infinity)) { far.set(to, d); open.push(to); }
    }
  }
  return Object.keys(city.placements).filter((id) => id.startsWith(MARK)).map((id) => {
    const { x, z, baseY, yaw = 0 } = findPlacement(city.sites, city.placements[id])!.node;
    const nx = Math.round(Math.sin(yaw)), nz = Math.round(Math.cos(yaw));
    // the stretch it hangs beside, and the end of it that is nearer to him
    const beside = [...nodes.values()].flatMap((a) => a.neighbors.flatMap((to) => {
      const b = nodes.get(to), along = b && ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / gap(a, b) ** 2;
      return b && along! >= 0 && along! <= 1 ? [{ ends: [a, b], off: gap({ x: a.x + (b.x - a.x) * along!, z: a.z + (b.z - a.z) * along! }, { x, z }) }] : [];
    })).sort((a, b) => a.off - b.off)[0];
    const [next] = beside.ends.sort((a, b) => gap(a, { x, z }) + (far.get(a.id) ?? Infinity) - gap(b, { x, z }) - (far.get(b.id) ?? Infinity));
    return { id, x, y: baseY, z, nx, nz, arrow: (next.x - x) * nz - (next.z - z) * nx > 0 ? 'right' : 'left' };
  });
}

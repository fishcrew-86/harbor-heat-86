import type { BuildingDef } from '../data/types';

/** A neighbour standing this close (m) in front of a wall hides a sign on it */
const TOUCHING = 3;
/** A sign less than this far (m) above that neighbour is partly hidden from the street, and moves up to `CLEAR` above it */
const TIGHT = 1;
const CLEAR = 2.6;

/**
 * Where a building's wall sign goes when a lower building stands right in front of that wall, such as the little shops
 * along the foot of Metro Telephone: above the neighbour's roof. `y` is the sign's centre over the building's base.
 * Null when the neighbour is too tall for the sign to show at all.
 */
export function clearOfNeighbours(b: BuildingDef, all: readonly BuildingDef[], side: 'south' | 'east', w: number, y: number): number | null {
  const south = side === 'south';
  const half = w / 8; // boards are four times as wide as they are high
  let clear = y;
  for (const o of all) {
    if (o.id === b.id || o.baseY > b.baseY + y + half) continue;
    const gap = south ? o.z - o.depth / 2 - (b.z + b.depth / 2) : o.x - o.width / 2 - (b.x + b.width / 2);
    const across = south ? Math.abs(o.x - b.x) < (o.width + w) / 2 : Math.abs(o.z - b.z) < (o.depth + w) / 2;
    const top = o.baseY + o.height - b.baseY;
    if (gap < -0.5 || gap > TOUCHING || !across || clear - half >= top + TIGHT) continue;
    clear = top + CLEAR + half;
  }
  if (clear === y) return y;
  return clear + half <= b.height - 1.3 ? clear : null;
}

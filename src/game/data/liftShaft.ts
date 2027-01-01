import type { InnerWall } from './walkIns';

/** An elevator's cab in a walk-in building's local metres, and the way out of it (#945) */
export interface Shaft { x: number; z: number; nx: 0 | 1 | -1; nz: 0 | 1 | -1; width: number; depth: number }
/** At the back of Metro Telephone, facing the street door */
export const EXCHANGE_LIFT: Shaft = { x: 0, z: 8.85, nx: 0, nz: -1, width: 2.8, depth: 2.4 };

/** Half the gap in front of the doors: a little wider than they are, so its edge is inside the brass frame. And how high it is. */
const HALF_DOOR = 0.86;
const HEAD = 2.6;

/** The walls round a cab, the same on every floor: both sides, the back, and the front with its doorway */
export function liftWalls(s: Shaft): InnerWall[] {
  const along = s.nz ? 'x' as const : 'z' as const; // the way the doors slide
  const across = s.nz ? 'z' as const : 'x' as const;
  const out = s.nx + s.nz;
  const [mid, deep] = s.nz ? [s.x, s.z] : [s.z, s.x];
  const front = deep + (out * s.depth) / 2, back = deep - out * (s.depth / 2 + 0.1), side = s.width / 2 + 0.1;
  return [
    ...[-1, 1].map((k): InnerWall => ({ along: across, at: mid + k * side, from: Math.min(front, back), to: Math.max(front, back), shaft: k > 0 ? -1 : 1 })),
    { along, at: front, from: mid - side, to: mid + side, gaps: [[mid - HALF_DOOR, mid + HALF_DOOR]], head: HEAD, shaft: out > 0 ? -1 : 1 },
    { along, at: back, from: mid - side, to: mid + side, shaft: out > 0 ? 1 : -1 },
  ];
}

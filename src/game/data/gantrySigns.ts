import type { StreetGantryDef } from './types';

/** What one face of a street gantry says (#945) */
export interface GantryLine { arrow: '←' | '↑' | '→'; name: string }

/**
 * The places a driver reading one face can still get to, each with the way it lies. Worked out from where the places are,
 * so a board can't point the wrong way; what is behind the driver is left off. `face` is 1 for the side the gantry's yaw
 * points at, -1 for the other.
 */
export function gantryLines(g: StreetGantryDef, face: 1 | -1): GantryLine[] {
  // a driver reading this face heads into it; x is east and z south, so their right is (-fz, fx)
  const fx = -face * Math.sin(g.yaw), fz = -face * Math.cos(g.yaw);
  const lines = g.to.flatMap(({ name, x, z }): GantryLine[] => {
    const ahead = (x - g.x) * fx + (z - g.z) * fz, across = (z - g.z) * fx - (x - g.x) * fz;
    if (ahead < -Math.abs(across)) return [];
    return [{ name, arrow: ahead >= Math.abs(across) ? '↑' : across > 0 ? '→' : '←' }];
  });
  return lines.sort((a, b) => '←↑→'.indexOf(a.arrow) - '←↑→'.indexOf(b.arrow));
}

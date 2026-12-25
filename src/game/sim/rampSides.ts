import type { RampDef, Vec3 } from '../data/types';
import { clamp, rampProfile } from './math';

/** Anything on foot or on wheels climbs this much without noticing: the same step the building walls allow */
const STEP_UP = 0.5;

/**
 * The solid body under a ramp's slope. A ramp is a wedge, so it can't be one of the box colliders: a car driving up
 * would hit the taller part ahead of it. Each side is judged at the nearest point of the wedge instead, so the slope,
 * the low end and the deck at the top stay open and only the sides and the tall end push back.
 */
export function resolveRampSides(pos: Vec3, radius: number, height: number, ramps: readonly RampDef[]): { hit: boolean; normalX: number; normalZ: number } {
  const result = { hit: false, normalX: 0, normalZ: 0 };
  for (const r of ramps) {
    if (!r.solidBase || pos.y + height <= r.baseY + 0.05) continue;
    const dx = pos.x - r.x, dz = pos.z - r.z;
    const along = dx * r.dirX + dz * r.dirZ;
    const across = dz * r.dirX - dx * r.dirZ;
    const halfL = r.length / 2, halfW = r.width / 2;
    if (Math.abs(along) >= halfL + radius || Math.abs(across) >= halfW + radius) continue;

    const nearAlong = clamp(along, -halfL, halfL), nearAcross = clamp(across, -halfW, halfW);
    const top = r.baseY + rampProfile(r, (nearAlong + halfL) / r.length).rise;
    if (pos.y + STEP_UP >= top) continue;

    let outAlong = along - nearAlong, outAcross = across - nearAcross;
    const dist = Math.hypot(outAlong, outAcross);
    let push = radius - dist;
    if (push <= 0) continue;
    if (dist > 1e-3) {
      outAlong /= dist;
      outAcross /= dist;
    } else if (halfL - along < halfW - Math.abs(across)) {
      // already inside: out through the tall end or the nearer side
      push += halfL - along;
      outAlong = 1;
      outAcross = 0;
    } else {
      push += halfW - Math.abs(across);
      outAlong = 0;
      outAcross = across < 0 ? -1 : 1;
    }
    result.hit = true;
    result.normalX = outAlong * r.dirX - outAcross * r.dirZ;
    result.normalZ = outAlong * r.dirZ + outAcross * r.dirX;
    pos.x += result.normalX * push;
    pos.z += result.normalZ * push;
  }
  return result;
}

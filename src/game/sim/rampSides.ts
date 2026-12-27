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

/** How far in from a stair's edges its handrails stand, and how high they are; drawn by sceneBuilder.ts */
export const STAIR_RAIL_INSET = 0.1;
export const STAIR_RAIL_HEIGHT = 0.95;
const RAIL_HALF = 0.07;

/** The handrails down both sides of a stair, for people on foot: open at the foot and the head, and underneath */
export function resolveStairRails(pos: Vec3, radius: number, height: number, ramps: readonly RampDef[]): void {
  const reach = radius + RAIL_HALF;
  for (const r of ramps) {
    if (!r.stairs) continue;
    const dx = pos.x - r.x, dz = pos.z - r.z;
    const along = dx * r.dirX + dz * r.dirZ;
    const across = dz * r.dirX - dx * r.dirZ;
    const halfL = r.length / 2;
    if (Math.abs(along) >= halfL + reach || Math.abs(across) >= r.width / 2 + reach) continue;
    const nearAlong = clamp(along, -halfL, halfL);
    const tread = r.baseY + rampProfile(r, (nearAlong + halfL) / r.length).rise;
    if (pos.y >= tread + STAIR_RAIL_HEIGHT || pos.y + height <= tread) continue;
    const rail = (across < 0 ? -1 : 1) * (r.width / 2 - STAIR_RAIL_INSET);
    const outAlong = along - nearAlong, outAcross = across - rail;
    const dist = Math.hypot(outAlong, outAcross);
    if (dist >= reach || dist < 1e-6) continue;
    const push = (reach - dist) / dist;
    pos.x += (outAlong * r.dirX - outAcross * r.dirZ) * push;
    pos.z += (outAlong * r.dirZ + outAcross * r.dirX) * push;
  }
}

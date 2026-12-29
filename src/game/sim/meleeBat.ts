import type { ItemKind, Vec3 } from '../data/types';

/**
 * Baseball Bat melee weapon (#726).
 * Non-illicit fallback weapon ($50 at Tool Shop / free spare in Hideout Tool Locker).
 * Smashes shop glass and locked car windows, threatens street pedestrians, and hits peds/cops.
 */

export const BAT_RANGE = 2.4;
export const BAT_DAMAGE = 38;
export const BAT_COOLDOWN = 0.45;
export const BAT_COST_CLEAN = 50;

export function isBat(kind: ItemKind | undefined): boolean {
  return kind === 'bat';
}

/** True if `target` lies within the forward melee swing arc of the attacker. */
export function inBatCone(origin: Vec3, yaw: number, target: Vec3, range = BAT_RANGE): boolean {
  if (Math.abs(target.y - origin.y) > 2.0) return false;
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dz);
  if (dist > range) return false;
  if (dist < 0.6) return true;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const dot = (dx * fx + dz * fz) / dist;
  return dot >= 0.35;
}

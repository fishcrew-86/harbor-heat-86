import type { CityConfig, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { cargoOwner } from './itemSystem';
import { distXZ, querySupportSurface } from './math';

/** How far over the side you can reach (m), and how slow the boat must be going (m/s) */
const REACH = 5;
const MAX_SPEED = 4;

/** The closest thing floating beside your boat that you could lift aboard. Bulk is too heavy to haul in. */
export function floatingInReach(boat: VehicleState | null, items: ItemEntity[], city: CityConfig, localId: string): ItemEntity | null {
  if (!boat || boat.disabled || !VEHICLE_ARCHETYPES[boat.archetype].water || Math.abs(boat.speed) > MAX_SPEED) return null;
  let best: ItemEntity | null = null;
  let bestD = REACH;
  for (const it of items) {
    if (it.consumed || it.holderId || it.inVehicleTrunkId || !it.grounded || it.category === 'bulk') continue;
    if (cargoOwner(it) && cargoOwner(it) !== localId) continue;
    const d = distXZ(boat.pos, it.pos);
    if (d >= bestD || !querySupportSurface(city, it.pos.x, it.pos.z, it.pos.y).isWater) continue;
    best = it;
    bestD = d;
  }
  return best;
}

/** Something let go of in a boat goes over the side, clear of the hull, instead of under the bow */
export function dropOverSide(boat: VehicleState | null, item: ItemEntity): void {
  if (!boat || !VEHICLE_ARCHETYPES[boat.archetype].water) return;
  const rightX = -Math.cos(boat.yaw);
  const rightZ = Math.sin(boat.yaw);
  const out = VEHICLE_ARCHETYPES[boat.archetype].width / 2 + 0.5;
  item.pos = { x: boat.pos.x + rightX * out, y: item.pos.y, z: boat.pos.z + rightZ * out };
  item.vel = { x: rightX * 2 + boat.vel.x * 0.4, y: 1.5, z: rightZ * 2 + boat.vel.z * 0.4 };
}

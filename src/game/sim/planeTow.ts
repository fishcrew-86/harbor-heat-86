import type { CityConfig, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { distXZ } from './math';

/** A wrecked plane can't fly, taxi or recover, and islands have no garage: a tow takes it and its pilot home. */
type Spawns = Pick<CityConfig, 'spawns'>;

const homeStand = (city: Spawns, v: VehicleState) => city.spawns.find((s) => s.id === v.id);

export function isWreckedPlane(v: VehicleState): boolean {
  return v.disabled && !!VEHICLE_ARCHETYPES[v.archetype].air;
}

function isHome(city: Spawns, v: VehicleState): boolean {
  const home = homeStand(city, v);
  return !home || distXZ(v.pos, { x: home.x, y: home.baseY ?? 0, z: home.z }) < 6;
}

export function wreckedPlanePrompt(city: Spawns, v: VehicleState, cost: number, funds: number): string {
  const offer = isHome(city, v) ? (funds < cost ? `Repair · needs $${cost} Clean` : `Repair · $${cost}`) : `Tow to its hangar · $${cost} repair`;
  return `${v.label} is wrecked · [E] Climb out · [R] ${offer}`;
}

/** Sets the plane down at its hangar, cargo and pilot aboard. The tow is free; the repair is only done if `pay` succeeds. */
export function towPlaneHome(city: Spawns, v: VehicleState, cost: number, pay: () => boolean): { msg: string; repaired: boolean } {
  const wasHome = isHome(city, v);
  const home = homeStand(city, v);
  if (home && !wasHome) {
    v.pos = { x: home.x, y: home.baseY ?? 0, z: home.z };
    v.yaw = home.yaw;
    v.vel = { x: 0, y: 0, z: 0 };
    v.speed = v.pitch = v.roll = 0;
    v.grounded = true;
    v.lastSafePos = { ...v.pos };
    v.lastSafeYaw = v.yaw;
  }
  const towed = wasHome ? '' : ' towed to its hangar';
  if (!pay()) return { msg: `${v.label}${towed || ' is still wrecked'}. Come back with $${cost} Clean for the repair.`, repaired: false };
  v.health = v.maxHealth;
  v.disabled = false;
  return { msg: `${v.label}${towed ? `${towed} and` : ''} repaired: -$${cost} Clean.`, repaired: true };
}

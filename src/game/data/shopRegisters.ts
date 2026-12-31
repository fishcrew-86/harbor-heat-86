import type { BuildingDef, Vec3 } from './types';

/**
 * Where each shop's cash register stands on its counter, seen from the middle of the shop with the clerk's side of the
 * counter towards +x and the counter running along z (m). It is drawn there (shopInteriorKit.ts), and its lock is picked there.
 */
const REGISTERS: Record<string, readonly [x: number, y: number, z: number]> = {
  exchange_records: [4.4, 1.11, 0.1],
  exchange_video: [4.4, 1.11, 0.1],
  exchange_diner: [4.5, 1.11, 0.4],
  exchange_mart: [4.35, 1.11, 0],
  old_town_pawn: [3.75, 1.12, 0.2],
  old_town_lunch_counter: [3.8, 1.11, 0.65],
  old_town_corner_market: [3.8, 1.11, 0.2],
  old_town_liquor: [2.7, 1.11, 2.1],
  docks_bait: [3.55, 1.11, 0],
  docks_donuts: [3.55, 1.11, 0],
  docks_diner: [4.6, 1.11, -0.2],
  docks_liquor: [3.55, 1.11, 0],
  port_mart: [3.55, 1.11, 0],
  port_lunch: [3.55, 1.11, -0.25],
  marsh_gas: [4.55, 1.11, 0],
  marsh_bait: [3.55, 1.11, 0],
};

export const registerIn = (shopId: string) => REGISTERS[shopId];

/** The same place in the city. `into`: which way the customers' side lies from the clerk's (a level unit vector) */
export function registerAt(shop: BuildingDef, into: { x: number; z: number }): Vec3 | null {
  const r = REGISTERS[shop.id];
  return r ? { x: shop.x - into.x * r[0] + into.z * r[2], y: shop.baseY + r[1], z: shop.z - into.z * r[0] - into.x * r[2] } : null;
}

import { DOCKS_SHOP_FIXTURES } from './docksShops';
import { OLD_TOWN_SHOP_FIXTURES } from './oldTownShops';
import { PORT_MARSH_SHOP_FIXTURES } from './portMarshShops';
import type { BuildingDef, PropDef } from './types';

/**
 * Furniture you bump into in the hand-dressed North Exchange shops: Flip Side Records, Rewind Video, Night Owl Mart and Sunrise Diner.
 * Shop-local metres from the building's centre: x to the right and z towards the front door, as a customer leaving sees it.
 * The dressing (render/exchangeShopInteriors.ts) draws each piece at these same boxes, so what you see is what you bump into.
 * Sidewalk slabs run a metre under the shops' outer edge on the avenue side, so a piece there needs its centre over the shop floor.
 * The walk from the front door to the stockroom curtain (|x| < 2.2) stays clear.
 */
export interface ShopFixture {
  id: string;
  kind: PropDef['kind'];
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

const f = (id: string, x: number, z: number, w: number, d: number, h: number, kind: PropDef['kind'] = 'counter'): ShopFixture => ({ id, kind, x, z, w, d, h });

export const DINER_BOOTH_Z = [5.2, 2.2, -0.8] as const;
export const DINER_STOOL_Z = [-0.8, 0.1, 1.9, 2.8, 3.7] as const;
export const DINER_TABLES = [[-5, 3.8], [-5, -0.2]] as const;

export const EXCHANGE_SHOP_FIXTURES: Record<string, ShopFixture[]> = {
  exchange_records: [
    f('wall_bin', -6.95, 1.5, 1.3, 7.2, 0.95),
    f('island_bin', -4, 1.5, 1.8, 5.2, 0.95),
    f('sofa', -5.4, 6.7, 2.4, 0.9, 0.8),
    f('listening_bar', 5.2, 6.8, 3.6, 0.7, 0.95),
    f('hifi_shelf', 7.24, 1, 0.8, 3.6, 1.1),
  ],
  exchange_video: [
    f('wall_shelf', -7.3, 1.5, 0.64, 7.6, 2.3),
    f('aisle_shelf', -4.2, 1.2, 1.1, 5.2, 1.55),
    f('snack_rack', -5.4, 6.85, 2.6, 0.6, 1.3),
    f('tv_stack', 6.7, 6.2, 1.1, 1.7, 1.75),
    f('gumball', 3, 6.8, 0.5, 0.5, 1.2),
    f('back_shelf', 6.95, 1, 1.3, 3.6, 2.3),
  ],
  exchange_mart: [
    f('cooler', -7.1, 0.7, 0.9, 6, 2.15),
    f('aisle_shelf', -4.4, 0.8, 1.1, 4.4, 1.5),
    f('magazine_rack', -4.9, 6.15, 3.8, 0.6, 1.2),
    f('drink_bar', 5.4, 6.05, 3.6, 0.8, 0.95),
    f('back_shelf', 7.1, 0.7, 0.9, 4.4, 2.3),
    f('arcade', 7.05, 3.95, 0.9, 0.8, 1.85),
  ],
  exchange_diner: [
    f('counter_long', 4.2, 3.6, 1.4, 2, 1.1),
    f('back_bar', 7.15, 1.6, 0.9, 6, 1),
    f('kitchen', 9.12, 1.05, 3.04, 7.7, 3.9, 'partition'),
    f('jukebox', 9.9, 6.8, 1.2, 0.8, 1.7),
    ...DINER_BOOTH_Z.flatMap((z, i) => [
      f(`booth_${i}_table`, -9.5, z, 2, 0.8, 0.8),
      f(`booth_${i}_seat_a`, -9.5, z - 0.98, 2.2, 0.56, 1.15),
      f(`booth_${i}_seat_b`, -9.5, z + 0.98, 2.2, 0.56, 1.15),
    ]),
    ...DINER_TABLES.flatMap(([x, z], i) => [
      f(`table_${i}`, x, z, 0.9, 0.9, 0.8),
      f(`table_${i}_chair_a`, x - 0.95, z, 0.46, 0.46, 0.95),
      f(`table_${i}_chair_b`, x + 0.95, z, 0.46, 0.46, 0.95),
    ]),
    ...DINER_STOOL_Z.map((z, i) => f(`stool_${i}`, 3.15, z, 0.36, 0.36, 0.78)),
  ],
};

/** Every hand-dressed Quick Stop's furniture, by building id */
export const SHOP_FIXTURES: Record<string, ShopFixture[]> = { ...EXCHANGE_SHOP_FIXTURES, ...OLD_TOWN_SHOP_FIXTURES, ...DOCKS_SHOP_FIXTURES, ...PORT_MARSH_SHOP_FIXTURES };

export function dressedShopProps(buildings: BuildingDef[]): PropDef[] {
  return buildings.flatMap((b) => (SHOP_FIXTURES[b.id] ?? []).map((p): PropDef => ({
    id: `${b.id}_${p.id}`, kind: p.kind, x: b.x + p.x, z: b.z + p.z, baseY: 0, width: p.w, depth: p.d, height: p.h,
    yaw: 0, color: 0x987d66, solid: true,
  })));
}

const FURNITURE = new Set(Object.entries(SHOP_FIXTURES).flatMap(([id, list]) => list.map((p) => `${id}_${p.id}`)));

/** The furniture a hand-dressed shop adds to the counter and stockroom every Quick Stop has */
export const isShopFurniture = (propId: string): boolean => FURNITURE.has(propId);

const DRAWN = new Set(Object.entries(SHOP_FIXTURES).flatMap(([id, list]) =>
  // the counter, stock shelf, stockroom wall and curtain every Quick Stop has are dressed here too
  [...list.map((p) => p.id), 'counter', 'shelf', 'stockroom_-1', 'stockroom_1', 'stockroom_wall_-1', 'stockroom_wall_1', 'stock_curtain'].map((p) => `${id}_${p}`))
  .concat('lau_office_desk', 'lau_service_counter')); // the laundromat's, drawn by render/laundromatInterior.ts

/** Props the shop dressing draws itself, so the scene must not add a plain box for them. */
export const isDressedShopProp = (propId: string): boolean => DRAWN.has(propId);

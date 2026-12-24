import type { ShopFixture } from './exchangeShops';

/**
 * Furniture you bump into in the hand-dressed Neon Pier Docks shops: Hook & Line Bait, Night Shift Donuts, Pier Nine Diner
 * and Tide Line Liquor. Same local frame and rules as data/exchangeShops.ts: z points out of the front door, whichever way
 * the shop faces. data/quickStops.ts turns the pieces with the shop; render/docksShopInteriors.ts draws them.
 */
const f = (id: string, x: number, z: number, w: number, d: number, h: number): ShopFixture => ({ id, kind: 'counter', x, z, w, d, h });

export const DONUT_TABLE_Z = [-0.75, 0.75, 2.25] as const;
export const PIER_BOOTH_Z = [2.75, 0] as const;
export const PIER_STOOL_Z = [-0.3, 0.4, 1.9, 2.5] as const;

export const DOCKS_SHOP_FIXTURES: Record<string, ShopFixture[]> = {
  docks_bait: [
    f('bait_tank', -6.05, 0.9, 1, 4.4, 1.2),
    f('rod_rack', -3.6, 0.4, 0.9, 2.4, 1.9),
    f('window_table', -4.4, 3.65, 3.4, 0.7, 0.8),
    f('back_shelf', 6.2, 1, 0.7, 3.6, 2.2),
    f('bait_freezer', 5.4, 3.82, 1.9, 0.56, 0.9),
  ],
  docks_donuts: [
    f('wall_bench', -6.25, 0.75, 0.6, 4.4, 0.95),
    ...DONUT_TABLE_Z.map((z, i) => f(`table_${i}`, -5.35, z, 0.8, 0.8, 0.78)),
    ...DONUT_TABLE_Z.map((z, i) => f(`stool_${i}`, -4.5, z, 0.36, 0.36, 0.5)),
    f('donut_case', -4.3, 3.7, 3.2, 0.64, 1.15),
    f('back_rack', 6.2, 1, 0.7, 3.6, 2.2),
    f('coffee_bar', 5.1, 3.85, 2.4, 0.5, 0.95),
  ],
  docks_diner: [
    ...PIER_BOOTH_Z.flatMap((z, i) => [
      f(`booth_${i}_table`, -6.5, z, 1.9, 0.8, 0.8),
      f(`booth_${i}_seat_a`, -6.5, z - 0.98, 2.1, 0.56, 1.15),
      f(`booth_${i}_seat_b`, -6.5, z + 0.98, 2.1, 0.56, 1.15),
    ]),
    f('table', -3.4, 1.3, 0.9, 0.9, 0.8),
    f('chair_a', -3.4, 0.35, 0.46, 0.46, 0.95),
    f('chair_b', -3.4, 2.25, 0.46, 0.46, 0.95),
    ...PIER_STOOL_Z.map((z, i) => f(`stool_${i}`, 3.32, z, 0.36, 0.36, 0.78)),
    f('back_bar', 7.15, 1, 0.9, 4, 1),
    f('pie_case', 5.9, 3.85, 2.6, 0.5, 1.2),
  ],
  docks_liquor: [
    f('wall_shelf', -6.25, 0.9, 0.7, 4.6, 2.2),
    f('barrels', -3.6, 0.6, 0.9, 2.8, 1.25),
    f('wine_bin', -4.4, 3.65, 3, 0.7, 0.85),
    f('beer_fridge', 6.2, 1, 0.7, 3.6, 2.2),
    f('beer_stack', 5.3, 3.84, 2.3, 0.5, 1.15),
  ],
};

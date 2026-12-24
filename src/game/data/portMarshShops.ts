import type { ShopFixture } from './exchangeShops';

/**
 * Furniture you bump into in the hand-dressed port and marsh shops: Dockgate Mini Mart, Longshore Lunch, Marsh Road Gas and
 * Reedline Bait & Tackle. Same local frame and rules as data/exchangeShops.ts, turned with the shop by data/quickStops.ts;
 * render/portMarshShopInteriors.ts draws them.
 */
const f = (id: string, x: number, z: number, w: number, d: number, h: number): ShopFixture => ({ id, kind: 'counter', x, z, w, d, h });

export const PORT_MARSH_SHOP_FIXTURES: Record<string, ShopFixture[]> = {
  port_mart: [
    f('cooler', -6.15, 0.9, 0.9, 4.6, 2.15),
    f('aisle_shelf', -3.7, 0.7, 1, 3.2, 1.45),
    f('work_gear', -4.3, 4.3, 3.2, 0.6, 0.85),
    f('back_shelf', 6.2, 1, 0.7, 3.6, 2.2),
    f('hot_bar', 5.2, 4.3, 2.4, 0.55, 0.95),
  ],
  port_lunch: [
    f('long_table', -4.2, 0.9, 0.9, 3.4, 0.8),
    f('bench_a', -5.1, 0.9, 0.4, 3.4, 0.5),
    f('bench_b', -3.3, 0.9, 0.4, 3.4, 0.5),
    f('tray_stand', -4.4, 4.3, 2.6, 0.55, 0.9),
    f('galley', 6.15, 1, 0.8, 3.8, 1),
    f('pail_shelf', 5.2, 4.3, 2.4, 0.5, 1),
  ],
  marsh_gas: [
    f('parts_wall', -7.15, 1, 0.7, 5, 2.2),
    f('tires_a', -4.4, -0.1, 0.8, 0.8, 1.1),
    f('tires_b', -4.4, 0.85, 0.8, 0.8, 0.9),
    f('oil_stack', -4.4, 2.2, 1, 1, 1.4),
    f('old_pump', -3.1, -1.75, 0.6, 0.6, 1.95),
    f('soda_chest', -5.7, 5.25, 2.2, 0.7, 0.95),
    f('map_rack', -3, 5.2, 0.6, 0.6, 1.5),
    f('back_shelf', 7.15, 1, 0.7, 3.6, 2.2),
    f('cola_machine', 7.1, 3.8, 0.9, 0.8, 1.9),
    f('coffee_bar', 5.4, 5.3, 2.8, 0.6, 0.95),
  ],
  marsh_bait: [
    f('minnow_tubs', -6.1, 0.9, 0.9, 4.2, 0.9),
    f('skiff', -3.7, 0.7, 1.1, 3.4, 0.95),
    f('decoy_table', -4.4, 4.3, 3.2, 0.6, 0.8),
    f('back_shelf', 6.2, 1, 0.7, 3.6, 2.2),
    f('cricket_bar', 5.2, 4.3, 2.4, 0.55, 0.9),
  ],
};

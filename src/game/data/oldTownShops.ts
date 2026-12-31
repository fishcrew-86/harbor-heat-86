import type { ShopFixture } from './exchangeShops';

/**
 * Furniture you bump into in the hand-dressed Old Town shops: Foundry Pawn, Shift Change Cafe, Iron Gate Market and Last Call Liquors.
 * Same local frame and rules as data/exchangeShops.ts; drawn by render/oldTownShopInteriors.ts.
 */
const f = (id: string, x: number, z: number, w: number, d: number, h: number): ShopFixture => ({ id, kind: 'counter', x, z, w, d, h });

/** How far right of a shop's middle its counter stands. Last Call Liquors is narrow: a metre out from the wall, so there is room behind it (#882) */
export const counterX = (shop: string): number => (shop === 'old_town_liquor' ? 2.55 : 3.6);

/** The middle of the cafe counter stays open, so there is room to stand at it */
export const CAFE_STOOL_Z = [-0.2, 2.1, 2.7] as const;
export const CAFE_WINDOW_STOOL_X = [-6.4, -5.1, -3.8] as const;

export const OLD_TOWN_SHOP_FIXTURES: Record<string, ShopFixture[]> = {
  old_town_pawn: [
    f('back_shelf', 7.1, 1.1, 0.9, 4.6, 2.3),
    f('amp_rack', -7.15, 1.2, 0.9, 5.4, 1),
    f('showcase', -4.3, 0.9, 1.1, 3.2, 1.05),
    f('bicycle', -4.9, 5, 1.9, 0.5, 1.05),
    f('safe', 6.4, 4.7, 1.1, 1, 1.4),
  ],
  old_town_lunch_counter: [
    f('back_bar', 7.6, 0.9, 0.9, 5.4, 1),
    f('long_table', -5.2, 1, 1, 4.2, 0.78),
    f('bench_a', -6.15, 1, 0.4, 4.2, 0.48),
    f('bench_b', -4.25, 1, 0.4, 4.2, 0.48),
    f('window_bar', -5.1, 5.35, 4.4, 0.45, 1),
    f('cola_machine', -7.6, -1.75, 0.9, 0.95, 1.9),
    f('table', 5.7, 4.4, 0.9, 0.9, 0.78),
    f('chair_a', 4.75, 4.4, 0.46, 0.46, 0.95),
    f('chair_b', 6.65, 4.4, 0.46, 0.46, 0.95),
    ...CAFE_STOOL_Z.map((z, i) => f(`stool_${i}`, 2.62, z, 0.36, 0.36, 0.78)),
    ...CAFE_WINDOW_STOOL_X.map((x, i) => f(`window_stool_${i}`, x, 4.75, 0.36, 0.36, 0.78)),
  ],
  old_town_corner_market: [
    f('back_shelf', 6.2, 1.1, 0.8, 4.4, 2.3),
    f('cooler', -6.2, 0.4, 0.85, 5, 2.15),
    f('aisle_shelf', -3.6, 0.6, 1, 3.6, 1.5),
    f('produce', -4.4, 4.95, 3.8, 1.1, 0.95),
    f('news_rack', 5.1, 5.25, 2.2, 0.6, 1.1),
  ],
  old_town_liquor: [
    f('wall_shelf', -4.3, 1.6, 0.7, 5, 2.2),
    f('wine_bin', -3.35, 5.1, 2, 0.9, 0.85),
    f('beer_stack', 3.5, 4.95, 1.9, 0.9, 1.15),
  ],
};

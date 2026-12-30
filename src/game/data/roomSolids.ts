import { GALLERY_ID, GALLERY_VOLUMES, GALLERY_Y, SHELL_SOLIDS, SKIN_FILL } from './artGallery';
import type { CityConfig, PropDef } from './types';

/**
 * Collision for furniture that the interior renderers draw without a prop of its own. These props only collide:
 * sceneBuilder.ts skips them. Anything lower than knee height (0.5 m) never blocks a walker, so it isn't listed;
 * coffee tables drawn just under it are listed at 0.55 m, like the low tables in furniture.ts.
 */
export const ROOM_SOLID_ID = 'room_solid_';
/** The pieces that stand outside, by a building's doors */
export const OUTSIDE_SOLID_ID = `${ROOM_SOLID_ID}outside_`;

/** Name, x and z from the building's middle, width (x), depth (z), height, and how far up its floor is */
type Solid = [name: string, x: number, z: number, w: number, d: number, h: number, floor?: number];

const at = (name: string, spots: [number, number][], w: number, d: number, h: number): Solid[] =>
  spots.map(([x, z], i) => [`${name}_${i}`, x, z, w, d, h]);

const ROOMS: Record<string, Solid[]> = {
  bldg_city_hall: [
    ['bin', -12.6, -5.8, 0.8, 0.7, 0.95],
    ...at('clerk_chair', [[-10.8, -4.6], [-7.8, -4.6]], 0.6, 0.55, 0.9),
    ...at('service_chair', [[7.2, -2.95], [10, -2.95]], 0.6, 0.55, 0.9),
    ['litter_bags', 12.3, -4.1, 0.9, 0.9, 1],
    ['judge_chair', 0, 9.2, 0.9, 0.8, 1.8],
    ...at('counsel_chair', [[-5, 2.6], [-3.4, 2.6], [3.4, 2.6], [5, 2.6]], 0.55, 0.55, 0.87),
  ],
  bldg_police_hq: [
    ...at('desk_chair', [[-3.5, -5.45], [-3.5, -1.15]], 0.55, 0.55, 0.88),
    ...at('dispatch_chair', [[-8.9, -7.1], [-8.9, -4.5], [-8.9, -1.9]], 0.6, 0.6, 1),
    ...at('flag', [[5.7, 11.1], [10.1, 11.1]], 0.3, 0.3, 2.2),
  ],
  bldg_front_laundromat: [
    ['seats', 2.6, -3.3, 4.3, 0.6, 1.05],
    ['cartons', -4.9, 6.3, 0.9, 1.2, 1],
    ['mop_bucket', -3.4, 6.6, 0.45, 0.4, 0.55],
  ],
  bldg_fence: at('chair', [[2.6, 4.7], [6.5, 3.4]], 0.6, 0.6, 1.1),
  bldg_pierlight_casino: [
    ['vault_door', -12.9, -0.57, 0.7, 1.85, 2.4],
    ['day_gate', -15.3, 2.7, 0.4, 2, 2.4],
    ['cash_pallet', -9.8, 3.4, 1.3, 0.6, 1.15],
    ['safe', -11, -10.2, 0.8, 0.8, 0.9],
    ...at('dealer', [[1, -4.55], [1, 2.45], [6, -4.55], [6.3, 2.3], [11.5, 2.85], [11.5, -2.85]], 0.6, 0.3, 1.85),
    ['players', 1, 4.6, 2.2, 0.5, 1.5],
    ...at('stools', [[1, -2.4], [6, -2.4]], 2.2, 0.45, 0.8),
    ['cage_files', -9.1, -10.3, 1.8, 0.6, 1.4],
    ['hub_files', -16.3, -1.1, 0.6, 2.4, 1.4, 4.5],
    ['hub_typing_desk', -13, -9.95, 1.7, 0.8, 0.8, 4.5],
    ['wardrobe', -16.2, 3.2, 0.7, 1.4, 2, 4.5],
    ['television', -13.6, 1.5, 1, 0.5, 1, 4.5],
  ],
  bldg_armored_depot: [
    ['cash_pallet', -12.8, 9.6, 1.2, 1, 0.66],
    ['waiting_chairs', 17.1, -5.7, 0.6, 2.4, 1.1],
    ['operator_chair', 15.25, -7.4, 0.7, 0.6, 1.3, 4.5],
  ],
  bldg_evidence_lockup: [
    ['file_boxes', -13.7, 7.2, 2.2, 0.4, 1.1],
    // only the back half of each bench: the way in from the lobby runs along the front of the seats
    ['bench_w', -5.48, 10.5, 0.28, 3, 1.1],
    ['bench_e', 5.48, 10.5, 0.28, 3, 1.1],
    ['file_cabinet', -4.6, 3.9, 0.7, 0.6, 1.1],
    ['typing_desk', -8, 9.5, 1.8, 0.9, 0.8],
    ['typing_chair', -8, 10.6, 0.5, 0.5, 1],
    ['archive_boxes', -9, 11.4, 1.7, 0.4, 0.7],
    ['bin', 5.3, 12.2, 0.6, 0.6, 0.6],
  ],
  ...Object.fromEntries([1, 2, 3].map((n): [string, Solid[]] => [`private_hangar_${n}`, [['engine_stand', -6, -10.1, 0.9, 1.2, 1.7]]])),
  bldg_synchem_lab: [['drum_pallet', 11.8, 10.8, 1.1, 1, 1.1]],
  bldg_credit_tower: [['coffee_table', -10.2, -6, 1.5, 1.5, 0.55]],
  bldg_credit_tower_top: [
    ...at('boardroom_chair', [-5.5, -4.3, -3.2, -2, -1].flatMap((z): [number, number][] => [[-8.35, z], [-5.45, z]]), 0.5, 0.5, 1),
    ['coffee_table', 5.4, -3.6, 1.6, 0.9, 0.55],
  ],
};

const OUTSIDE: Record<string, Solid[]> = {
  bldg_police_hq: at('globe', [[17.9, -3.02], [17.9, 3.02]], 0.65, 0.65, 2),
  bldg_pierlight_casino: at('planter', [[12.2, 11.8], [17, 11.8]], 0.7, 0.7, 1.6),
  bldg_armored_depot: at('post', [-9, -7, -5, -3, 3, 5, 7, 9].map((z): [number, number] => [21.5, z]), 0.34, 0.34, 1),
  bldg_evidence_lockup: at('column', [[-3.2, 14.6], [3.2, 14.6]], 0.64, 0.64, 4.1),
};

export function addRoomSolids(city: CityConfig): CityConfig {
  const place = (prefix: string, pieces: Record<string, Solid[]>) => city.buildings.flatMap((b) => (pieces[b.id] ?? [])
    .map(([name, x, z, width, depth, height, floor = 0]): PropDef => ({
      id: `${prefix}${b.id}_${name}`, kind: 'counter', x: b.x + x, z: b.z + z, baseY: b.baseY + floor,
      width, depth, height, yaw: 0, color: 0, solid: true,
    })));
  const g = GALLERY_VOLUMES.ground;
  const skin = SKIN_FILL.map(({ side, x0, x1, z0, z1 }): PropDef => ({
    id: `${OUTSIDE_SOLID_ID}${GALLERY_ID}_skin_${side}_${z0}`, kind: 'partition', x: g.x + (x0 + x1) / 2, z: g.z + (z0 + z1) / 2, baseY: GALLERY_Y.second,
    width: x1 - x0, depth: z1 - z0, height: GALLERY_Y.roof - GALLERY_Y.second, yaw: 0, color: 0, solid: true,
  }));
  const shell = SHELL_SOLIDS.map(({ name, x, z, w, d, y0, y1 }): PropDef => ({
    id: `${OUTSIDE_SOLID_ID}${GALLERY_ID}_${name}`, kind: 'partition', x: g.x + x, z: g.z + z, baseY: y0, width: w, depth: d, height: y1 - y0, yaw: 0, color: 0, solid: true,
  }));
  return { ...city, props: [...city.props, ...place(ROOM_SOLID_ID, ROOMS), ...place(OUTSIDE_SOLID_ID, OUTSIDE), ...skin, ...shell] };
}

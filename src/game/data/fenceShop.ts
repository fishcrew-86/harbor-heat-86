import type { Site } from './sites';
import type { CityConfig, DeckSlabDef, PropDef } from './types';

/**
 * Al's TV & Radio Repair, and the fence hidden behind it (#271). Nothing on the street says what happens here. Authored
 * in local metres around the building centre (the shop door faces Chrome Alley, west = -x; south = +z).
 *
 * West: a dull repair shop. A tall parts shelf hides the doorway at the south end of its back wall. East of that wall is
 * the fence's back room, which has no door of its own: the shop is the only way in. Goods only sell in the back room; the
 * Site's `back_room` node stays on open floor at the building's centre.
 */
const ID = 'bldg_fence';
const CX = -28;
const CZ = -14;
const W = 18;
const D = 18;
const H = 12;
/** Underside of the ceiling drawn by render/fenceInterior.ts; the partitions stop just inside it */
export const FENCE_CEILING = 4.4;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `fnc_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const WOOD = 0x5a3d2a;
const STEEL = 0x59625f;
const CRATE = 0x9a744a;
const WALL = 0x8a7a66;

/** The wall between the shop and the back room */
const BACK_WALL = -1.5;

const props: PropDef[] = [
  // the repair shop: a counter, shelves of sets, and the tall parts shelf in front of the hidden doorway (lz 5.6..7.4)
  solid('rack_n', 'railing', -4.9, -7.65, 6, 0.8, 2.3, STEEL),
  solid('counter', 'counter', -3.6, -1.8, 0.8, 6, 1.05, 0x8a7a5e),
  solid('parts_shelf', 'partition', -3.6, 3.4, 0.5, 4.2, 2.5, 0x6f6450),
  solid('mended_sets', 'table', -6.6, 7.4, 2.4, 1, 0.8, 0x8a7a5e),
  solid('wall_n', 'partition', BACK_WALL, -1.28, 0.2, 13.76, FENCE_CEILING + 0.05, WALL),
  solid('wall_s', 'partition', BACK_WALL, 7.78, 0.2, 0.76, FENCE_CEILING + 0.05, WALL),
  // the back room
  solid('desk', 'counter', 2.6, 3.6, 4.2, 0.9, 1, WOOD),
  solid('stash_rack', 'railing', 5, -7.65, 6, 0.8, 2.3, STEEL),
  solid('coat_rail', 'railing', 1.2, -4.4, 3.4, 0.6, 1.75, STEEL),
  solid('case', 'counter', 5.6, -3.8, 3.4, 0.8, 0.7, WOOD),
  solid('crate_a', 'crate', -0.4, -7.1, 1.8, 1.7, 1.5, CRATE),
  solid('rugs', 'crate', 3, 7.5, 2.4, 1.1, 0.9, 0x7a4238),
  solid('bench', 'counter', 7.6, 4.1, 1, 3.6, 0.9, WOOD),
  solid('safe', 'counter', 7.35, 7.3, 1.5, 1.4, 1.8, 0x4f6a5c),
  solid('crate_b', 'crate', 7.1, 0, 1.8, 1.7, 1.5, CRATE),
  // the roof
  solid('roof_unit', 'crate', 3, 3, 2.8, 2.2, 1.4, 0xaaa79c, H),
  solid('parapet_n', 'partition', 0, -8.85, W, 0.3, 0.7, 0x8d6a58, H),
  solid('parapet_s', 'partition', 0, 8.85, W, 0.3, 0.7, 0x8d6a58, H),
  solid('parapet_w', 'partition', -8.85, 0, 0.3, D, 0.7, 0x8d6a58, H),
  solid('parapet_e', 'partition', 8.85, 0, 0.3, D, 0.7, 0x8d6a58, H),
];

const roof: DeckSlabDef = { id: 'fnc_roof', label: 'TV repair shop roof', ...at(0, 0), width: W, depth: D, topY: H, thickness: 0.35, color: 0x6f6a62 };

/** True where the fence does business: the back room, not the repair shop in front of it. */
export function inFenceBackRoom(city: CityConfig, insideBuildingId: string | null, x: number): boolean {
  const building = city.buildings.find(({ id }) => id === insideBuildingId);
  if (!building || building.id !== city.placements.fence?.siteId) return false;
  return building.interior?.dressing !== 'fence' || x > building.x + BACK_WALL;
}

export function addFenceShop(city: CityConfig): CityConfig {
  const shop = (lx: number, lz: number, yaw: number, via: [number, number][]): Site['nodes'][string] => ({
    ...at(lx, lz), baseY: 0, yaw,
    approach: { roadNodeId: 'n_mc', via: [{ x: -40, y: 0, z: -44 }, { x: -40, y: 0, z: -14 }, ...via.map(([x, z]) => ({ ...at(x, z), y: 0 }))] },
  });
  return {
    ...city,
    buildings: city.buildings.map((b) => b.id === ID && b.interior ? {
      ...b, name: "Al's TV & Radio Repair", color: 0x9a6a55, accentColor: 0x56645c, hasRoofDetails: false,
      interior: {
        ...b.interior, label: "AL'S TV & RADIO REPAIR", dressing: 'fence' as const,
        doorWidth: 4, doorHeight: 3,
      },
    } : b),
    props: [...city.props, ...props],
    decks: [...city.decks, roof],
    sites: city.sites.map((s) => s.id !== ID ? s : {
      ...s,
      tierHint: 'full_interior' as const,
      nodes: {
        ...s.nodes,
        shop_counter: shop(-4.8, -1.8, Math.PI / 2, [[-6.5, 0]]),
        hidden_door: shop(0.6, 6.5, Math.PI / 2, [[-6.5, 0], [-5, 6.5]]),
      },
    }),
  };
}

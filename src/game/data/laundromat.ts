import type { Site } from './sites';
import type { CityConfig, DeckSlabDef, PropDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Spin-Cycle Laundromat (#267): gives the first buyable front a playable coin laundry at the precinct's level of detail.
 * Authored in local metres around the building centre (the street door faces east = +x, south = +z). The purchase spot
 * (`counter`) sits inside at the service desk.
 *
 * Shop floor: washers along the north wall, stacked dryers along the south, folding tables and seats either side of a
 * clear aisle to the service counter. Behind the west partition, through the door at its south end, is the back office.
 */
const ID = 'bldg_front_laundromat';
const CX = -88;
const CZ = -16;
const W = 18;
const D = 16;
const H = 8;
/** Underside of the dropped ceiling (drawn by render/laundromatInterior.ts); the partition stops just inside it */
export const LAUNDROMAT_CEILING = 3.9;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number) => ({ ...at(lx, lz), y: 0 });

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `lau_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const WALL = 0xe4dcc8;
const ENAMEL = 0xe9ebe6;
const WOOD = 0x6b4a34;
const STEEL = 0x707b80;

const props: PropDef[] = [
  // the shop floor
  solid('washers', 'counter', 2.8, -6.7, 9.6, 1.0, 1.05, ENAMEL),
  solid('dryers', 'counter', 2.8, 6.7, 9.6, 1.0, 2.2, ENAMEL),
  solid('folding_table', 'table', 2.6, 3.3, 4.4, 1.2, 0.92, 0xd9c9a4),
  solid('seats', 'table', 2.6, -3.3, 4.4, 0.6, 0.45, STEEL),
  solid('vending', 'counter', 7.7, -4.4, 0.8, 1.1, 1.95, 0xa8322c),
  solid('change_machine', 'counter', 7.8, 4.2, 0.6, 0.9, 1.7, STEEL),
  solid('service_counter', 'counter', -2.6, -1.8, 0.8, 4.4, 1.1, WOOD),
  // the back office, behind a partition with a 1.8 m doorway (lz 3.6..5.4)
  solid('partition_n', 'partition', -4.1, -1.8, 0.2, 10.8, LAUNDROMAT_CEILING + 0.05, WALL),
  solid('partition_s', 'partition', -4.1, 6.3, 0.2, 1.8, LAUNDROMAT_CEILING + 0.05, WALL),
  solid('office_desk', 'counter', -7.3, -0.6, 1.2, 2.8, 0.85, WOOD),
  solid('office_safe', 'counter', -7.5, -6.4, 1.2, 1.2, 1.4, 0x7f9c8e),
  solid('office_shelf', 'railing', -4.6, -3.6, 0.7, 4.2, 2.1, STEEL),
  solid('office_washer', 'counter', -7.6, 6.5, 1.1, 1.1, 1.05, ENAMEL),
  // the roof
  solid('roof_unit', 'crate', -3, -3, 2.6, 2, 1.3, 0xb9bfbc, H),
  solid('parapet_n', 'partition', 0, -7.85, W, 0.3, 0.6, 0xa9bcc4, H),
  solid('parapet_s', 'partition', 0, 7.85, W, 0.3, 0.6, 0xa9bcc4, H),
  solid('parapet_w', 'partition', -8.85, 0, 0.3, D, 0.6, 0xa9bcc4, H),
  solid('parapet_e', 'partition', 8.85, 0, 0.3, D, 0.6, 0xa9bcc4, H),
];

const roof: DeckSlabDef = { id: 'lau_roof', label: 'Spin-Cycle Laundromat roof', ...at(0, 0), width: W, depth: D, topY: H, thickness: 0.35, color: 0x777e7a };

export function addLaundromat(city: CityConfig): CityConfig {
  const inside = (lx: number, lz: number, yaw: number, via: ReturnType<typeof p3>[]): SiteNode => ({
    ...at(lx, lz), baseY: 0, yaw,
    approach: { roadNodeId: 'n_mw', via: [{ x: -75, y: 0, z: -44 }, { x: -75, y: 0, z: -16 }, p3(7, 0), ...via] },
  });
  return {
    ...city,
    buildings: city.buildings.map((b) => b.id === ID && b.interior
      ? { ...b, interior: { ...b.interior, floorColor: 0x9aa09c, dressing: 'laundromat' as const } } : b),
    props: [...city.props, ...props],
    decks: [...city.decks, roof],
    sites: city.sites.map((s) => s.id !== ID ? s : {
      ...s,
      tierHint: 'full_interior' as const,
      nodes: {
        ...s.nodes,
        service_desk: inside(-1.4, -1.8, -Math.PI / 2, [p3(0, 0)]),
        back_office: inside(-5.6, 2.6, Math.PI, [p3(-1, 0), p3(-1, 4.5), p3(-5.6, 4.5)]),
        // Front Raid (#517): the cruiser parks on the forecourt (in the lane the front door's route already keeps clear),
        // and the officers walk from it, through the shop and the office door, past the desk to the safe
        raid_curb: { ...at(13, -6), baseY: 0, yaw: 0, approach: { roadNodeId: 'n_mw', via: [p3(13, -28)] } },
        raid_safe: { ...at(-7.5, -5), baseY: 0, yaw: Math.PI, approach: { roadNodeId: 'n_mw',
          via: [p3(13, -28), p3(13, -6), p3(11.5, -1), p3(7, 0), p3(-1, 0), p3(-1, 4.5), p3(-5.8, 4.5), p3(-5.8, -4.6)] } },
      },
    }),
  };
}

import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PropDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Harbor City Hall & Courthouse (#209): Outskirts Settlement's civic landmark, fronting Outskirts Highway
 * authored in local metres around (CX, CZ) (east = +x, south = +z, north = -z facing Outskirts Highway).
 *
 * Ground floor: public rotunda lobby (north entrance) with the City Clerk on the west side, the Community Service
 * counter that takes litter bags on the east side (#648), waiting benches, and a side entrance on the east face, opening through a wide central archway into the Harbor County Courtroom (raised judge's
 * bench, witness stand, counsel tables, jury box, public gallery pews).
 */
const ID = 'bldg_city_hall';
const CX = -96;
const CZ = 152;
const W = 30;
const D = 22;
const H = 9;
const ROAD = 'n_ow';
/** The middle of the side door, along the east wall: it opens into the lobby, clear of the courtroom's wall */
export const SIDE_DOOR_Z = -6.5;

/** The Community Service counter's middle, from the hall's own */
const SERVICE_COUNTER = [8.6, -4.1] as const;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID,
  name: 'Harbor City Hall & Courthouse',
  district: 'Outskirts Settlement',
  ...at(0, 0),
  baseY: 0,
  width: W,
  depth: D,
  height: H,
  color: 0xd8d0be,
  accentColor: 0x1e3a5f,
  interior: {
    doorSide: 'north',
    secondaryDoorSide: 'east',
    doorOffsets: { east: SIDE_DOOR_Z },
    doorWidth: 4.0,
    doorHeight: 3.4,
    wallThickness: 0.36,
    floorColor: 0xd8d2c5,
    role: 'front_shop',
    label: 'CITY HALL & COURTHOUSE',
    dressing: 'city_hall',
  },
};

const solid = (
  id: string,
  kind: PropDef['kind'],
  lx: number,
  lz: number,
  width: number,
  depth: number,
  height: number,
  color: number,
  baseY = 0
): PropDef => ({ id: `ch_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const WALL = 0xdfd8c8;
const MAHOGANY = 0x4c2b1c;
const TO_ROOF = H - 0.34;

/** The portico's six columns and the two flagpole bases (local x), all on one line; drawn by cityHallInterior.ts */
export const HALL_COLUMNS = [-9.4, -6.0, -2.7, 2.7, 6.0, 9.4];
export const HALL_FLAGPOLES = [-12.8, 12.8];
export const HALL_COLUMN_LINE = -14.6;
/** Props with this prefix only collide */
export const HALL_COLUMN_ID = 'ch_column_';

const props: PropDef[] = [
  ...HALL_COLUMNS.map((lx, i) => solid(`column_${i}`, 'partition', lx, HALL_COLUMN_LINE, 0.8, 0.8, 7, 0xe4dccb)),
  ...HALL_FLAGPOLES.map((lx, i) => solid(`column_flag_${i}`, 'partition', lx, HALL_COLUMN_LINE, 0.8, 0.8, 1, 0x3a3d42)),

  // Lobby | Courtroom dividing wall (lz -1.5) with a 5 m central archway (lx -2.5..2.5)
  solid('wall_court_w', 'partition', -8.57, -1.5, 12.14, 0.36, TO_ROOF, WALL),
  solid('wall_court_e', 'partition', 8.57, -1.5, 12.14, 0.36, TO_ROOF, WALL),

  // Public Rotunda Lobby (north): City Clerk to the west, Community Service to the east, waiting benches along the street wall
  solid('clerk_counter', 'counter', -9.2, -5.8, 5.6, 1.0, 1.1, MAHOGANY),
  solid('service_counter', 'counter', ...SERVICE_COUNTER, 5.6, 1.0, 1.1, MAHOGANY),
  solid('lobby_bench_n', 'counter', 5.8, -10.15, 3.2, 0.7, 0.55, MAHOGANY),
  solid('lobby_bench_s', 'counter', -5.8, -10.15, 3.2, 0.7, 0.55, MAHOGANY),

  // Harbor County Courtroom (south): Judge's bench, witness box, counsel tables, jury box, gallery pews
  solid('judge_bench', 'counter', 0, 7.8, 6.2, 1.8, 1.35, MAHOGANY),
  solid('witness_box', 'counter', -4.8, 7.4, 1.6, 1.4, 1.1, MAHOGANY),
  solid('counsel_w', 'table', -4.2, 3.6, 3.2, 1.1, 0.85, MAHOGANY),
  solid('counsel_e', 'table', 4.2, 3.6, 3.2, 1.1, 0.85, MAHOGANY),
  solid('jury_box', 'counter', -12.4, 4.4, 2.2, 6.2, 1.05, MAHOGANY),
  ...[-1, 1].map((s) => solid(`flag_${s < 0 ? 'w' : 'e'}`, 'partition', s * 3.6, 9.9, 0.3, 0.3, 2.2, s > 0 ? 0xb03a34 : 0x34558a)),
  solid('pew_w', 'counter', -5.8, 0.4, 4.6, 0.75, 0.9, MAHOGANY),
  solid('pew_e', 'counter', 5.8, 0.4, 4.6, 0.75, 0.9, MAHOGANY),

  // Roof parapets
  solid('parapet_n', 'partition', 0, -10.85, W, 0.3, 0.75, 0xd8d0be, H),
  solid('parapet_s', 'partition', 0, 10.85, W, 0.3, 0.75, 0xd8d0be, H),
  solid('parapet_w', 'partition', -14.85, 0, 0.3, D, 0.75, 0xd8d0be, H),
  solid('parapet_e', 'partition', 14.85, 0, 0.3, D, 0.75, 0xd8d0be, H),
];

const decks: DeckSlabDef[] = [
  { id: 'ch_roof', label: 'City Hall roof', ...at(0, 0), width: W, depth: D, topY: H, thickness: 0.35, color: 0x777e7a },
];

const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode => ({
  ...at(lx, lz),
  baseY,
  yaw,
  ...(approach ? { approach } : {}),
});

const frontApproach = [p3(-24, -22), p3(0, -22)];

const site: Site = {
  id: ID,
  district: 'Outskirts Settlement',
  tierHint: 'full_interior',
  nodes: {
    front: node(0, -16, 0, 0, { roadNodeId: ROAD, via: frontApproach }),
    clerk_counter: node(-5.2, -5.8, -Math.PI / 2, 0, {
      roadNodeId: ROAD,
      via: [...frontApproach, p3(0, -13), p3(0, -7.8)],
    }),
    service_counter: node(SERVICE_COUNTER[0], SERVICE_COUNTER[1] - 1.5, 0, 0, {
      roadNodeId: ROAD,
      via: [...frontApproach, p3(0, -13), p3(0, -7.8)],
    }),
    courtroom: node(0, 2.0, 0, 0, {
      roadNodeId: ROAD,
      via: [...frontApproach, p3(0, -13), p3(0, -1.5)],
    }),
    side: node(17.5, SIDE_DOOR_Z, -Math.PI / 2, 0, {
      roadNodeId: ROAD,
      via: [p3(-24, -22), p3(17.5, -22)],
    }),
  },
};

/** Where a full bag of litter is paid */
export const COMMUNITY_SERVICE = 'community_service';

export function addCityHall(city: CityConfig): CityConfig {
  return {
    ...city,
    buildings: [...city.buildings, building],
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      city_hall_front: { siteId: ID, nodeId: 'front' },
      city_hall_clerk: { siteId: ID, nodeId: 'clerk_counter' },
      [COMMUNITY_SERVICE]: { siteId: ID, nodeId: 'service_counter' },
      city_hall_courtroom: { siteId: ID, nodeId: 'courtroom' },
    },
    freightNodes: [
      ...city.freightNodes,
      {
        id: COMMUNITY_SERVICE, name: 'City Hall — Community Service', district: 'Outskirts Settlement', kind: 'community_service',
        x: site.nodes.service_counter.x, baseY: 0, z: site.nodes.service_counter.z, radius: 3,
      },
    ],
  };
}

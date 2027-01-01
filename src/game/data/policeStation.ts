import { ROOM_SOLID_ID } from './roomSolids';
import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PropDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Metro Police Precinct HQ (#211): upgrades `bldg_police_hq` in Chrome Alley (x=-162, z=-6, 28×24×15 m)
 * into a walkable police station interior while preserving the existing `impound_counter` and `impound_lot`
 * Site nodes. Authored in local metres around (CX, CZ) (east = +x facing West Ave, south = +z).
 *
 * Ground floor: public lobby (east entrance) with Booking & Impound Desk, 3 barred Holding Cells along the
 * south-west wing, and a Metro Dispatch & Detective Room in the north-west wing (with a north staff/booking door).
 */
const ID = 'bldg_police_hq';
const CX = -162;
const CZ = -6;
const W = 28;
const D = 24;
const H = 15;
const ROAD = 'n_mw';

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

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
): PropDef => ({ id: `hq_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const WALL = 0xcfd6de;
const DESK = 0x3b4858;
const STEEL = 0x5c6670;

/** The three cells: their middles, the line of bars, and the door in each */
const CELLS = [-11.0, -6.0, -1.0];
const CELL_FRONT = 5.5;
const CELL_DOOR = { width: 1.4, height: 3.6 };
/** How far a cell reaches from its `cell_n` node */
export const CELL_HALF = { x: 2.35, z: 2.95 };
export const cellDoorId = (n: number): string => `hq_cell_door_${n}`;

const props: PropDef[] = [
  // Public lobby (east) | Booking & Dispatch counter + waiting benches
  solid('booking_counter', 'counter', 4.5, 1.5, 1.0, 7.4, 1.15, DESK),
  solid('lobby_bench_n', 'counter', 10.6, -7.8, 1.0, 3.2, 0.55, 0x463a30),
  solid('lobby_bench_s', 'counter', 10.6, 7.8, 1.0, 3.2, 0.55, 0x463a30),

  // Three Holding Cells along the south-west wing (lz 5.5..11.64)
  ...[[-13.5, -11.7], [-10.3, -6.7], [-5.3, -1.7], [-0.3, 1.5]].map(([a, b], i) => solid(`cell_bars_${i + 1}`, 'railing', (a + b) / 2, CELL_FRONT, b - a, 0.16, 3.6, STEEL)),
  solid('cell_div_w', 'partition', -8.5, 8.57, 0.25, 6.14, 3.6, WALL),
  solid('cell_div_e', 'partition', -3.5, 8.57, 0.25, 6.14, 3.6, WALL),
  solid('cell_div_end', 'partition', 1.5, 8.57, 0.25, 6.14, 3.6, WALL),
  ...CELLS.map((lx, i) => solid(`cell_bunk_${i + 1}`, 'table', lx, 10.6, 2.2, 0.75, 0.52, STEEL)),

  // Metro Dispatch & Detective Room (north-west wing)
  solid('dispatch_console', 'counter', -10.2, -4.5, 1.4, 6.4, 1.05, DESK),
  solid('detective_desk_n', 'counter', -3.5, -6.5, 2.8, 1.3, 1.0, DESK),
  solid('detective_desk_s', 'counter', -3.5, -2.2, 2.8, 1.3, 1.0, DESK),
  solid('mugshot_wall', 'partition', -13.1, 2.2, 0.35, 2.8, 2.8, WALL),
  solid('locker_bank', 'partition', -7.2, -11.2, 5.2, 0.65, 2.1, 0x495b70),

  // the impound window's booth, out on the street side of the east wall (#945); drawn by render/policeStationInterior.ts
  { ...solid('impound_booth', 'partition', 14.36, 8.2, 0.72, 3.3, 2.9, WALL), id: `${ROOM_SOLID_ID}hq_impound_booth` },

  // Roof parapets
  solid('parapet_n', 'partition', 0, -11.85, W, 0.3, 0.8, 0x9aa6b4, H),
  solid('parapet_s', 'partition', 0, 11.85, W, 0.3, 0.8, 0x9aa6b4, H),
  solid('parapet_w', 'partition', -13.85, 0, 0.3, D, 0.8, 0x9aa6b4, H),
  solid('parapet_e', 'partition', 13.85, 0, 0.3, D, 0.8, 0x9aa6b4, H),
];

const decks: DeckSlabDef[] = [
  { id: 'hq_roof', label: 'Metro Police Precinct roof', ...at(0, 0), width: W, depth: D, topY: H, thickness: 0.35, color: 0x6e757a },
];

const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode => ({
  ...at(lx, lz),
  baseY,
  yaw,
  ...(approach ? { approach } : {}),
});

const eastApproach = [p3(42, -20), p3(20, -20), p3(20, 0)];

export function addPoliceStation(city: CityConfig): CityConfig {
  const buildings: BuildingDef[] = city.buildings.map((b) =>
    b.id !== ID
      ? b
      : {
          ...b,
          hasRoofDetails: false,
          interior: {
            doorSide: 'east',
            secondaryDoorSide: 'north',
            doorWidth: 4.0,
            doorHeight: 3.4,
            wallThickness: 0.36,
            floorColor: 0x4b535e,
            role: 'front_shop',
            label: 'METRO POLICE PRECINCT',
            dressing: 'police_station',
          },
        }
  );

  const sites: Site[] = city.sites.map((s) =>
    s.id !== ID
      ? s
      : {
          ...s,
          tierHint: 'full_interior',
          nodes: {
            ...s.nodes,
            front: node(18, 0, -Math.PI / 2, 0, { roadNodeId: ROAD, via: eastApproach }),
            booking_desk: node(7.5, 1.5, -Math.PI / 2, 0, {
              roadNodeId: ROAD,
              via: [...eastApproach, p3(12, 0)],
            }),
            holding_cells: node(-4.0, 3.6, 0, 0, {
              roadNodeId: ROAD,
              via: [...eastApproach, p3(12, 0), p3(7.5, -4.0), p3(0, -4.0), p3(0, 3.6)],
            }),
            ...Object.fromEntries(CELLS.map((lx, i) => [`cell_${i + 1}`, node(lx, 8.55, Math.PI, 0, {
              roadNodeId: ROAD,
              via: [...eastApproach, p3(12, 0), p3(7.5, -4.0), p3(0, -4.0), p3(0, 3.6), p3(lx, 3.6)],
            })])),
            dispatch: node(-7.5, -4.5, -Math.PI / 2, 0, {
              roadNodeId: ROAD,
              via: [...eastApproach, p3(12, 0), p3(7.5, -4.5)],
            }),
          },
        }
  );

  return {
    ...city,
    buildings,
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    securityDoors: [...(city.securityDoors ?? []), ...CELLS.map((lx, i) => ({
      id: cellDoorId(i + 1), buildingId: ID, label: 'cell door', ...at(lx, CELL_FRONT), baseY: 0, nx: 0, nz: -1, ...CELL_DOOR, vault: false, cell: true,
    }))],
    sites,
    placements: {
      ...city.placements,
      police_hq_front: { siteId: ID, nodeId: 'front' },
      police_hq_booking: { siteId: ID, nodeId: 'booking_desk' },
      police_hq_cells: { siteId: ID, nodeId: 'holding_cells' },
      ...Object.fromEntries(CELLS.map((_, i) => [`police_cell_${i + 1}`, { siteId: ID, nodeId: `cell_${i + 1}` }])),
      police_hq_dispatch: { siteId: ID, nodeId: 'dispatch' },
    },
  };
}

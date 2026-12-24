import type { Site } from './sites';
import type { CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef, SecurityDoorDef, Vec3 } from './types';

/**
 * SynChem Research Lab: the Lab Vault's building, hand-dressed to the ADR-020 template. Authored in local metres around
 * the building centre (east = +x, south = +z; the front door faces west), so everything moves with CX/CZ.
 *
 * Public: the lobby (front door, west). Staff: the gowning room north of it (side door, north), the records office south
 * of it, and the reactor hall behind (loading dock, east, off East Ave). Secure: the wet lab in the middle, behind two
 * keycard doors, with the vault in its north-east corner. Upper floor (4.5 m): the control room and the director's
 * office over the west wing, a catwalk between the lab and the reactor hall, and the stair down to the hall. Roof (9 m):
 * a fire stair up the north side, and a hatch into the control room, which can release the keycard doors.
 */
export const LAB_ID = 'bldg_synchem_lab';
const CX = 91; // far enough from East Ave that the dock leaves its kerb lamps and bins where they are
const CZ = 14;
const W = 26;
const D = 24;
const H = 9;
const UPPER = 4.5;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });
const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `syn_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const WALL = 0xd3d8d4;
const VAULT = 0x7d878c;
const STEEL = 0x8d989c;
const BENCH = 0xb9c4c3;
const WOOD = 0x6b4a34;
const RAIL = 0xd9a62e;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
const TO_ROOF = H - 0.34 - UPPER;
/** A wall along z (fixed x) or along x (fixed z), from a to b */
const wallZ = (id: string, lx: number, a: number, b: number, h = UNDER_DECK, t = 0.3, color = WALL, y = 0) =>
  solid(id, 'partition', lx, (a + b) / 2, t, b - a, h, color, y);
const wallX = (id: string, lz: number, a: number, b: number, h = UNDER_DECK, t = 0.3, color = WALL, y = 0) =>
  solid(id, 'partition', (a + b) / 2, lz, b - a, t, h, color, y);

const props: PropDef[] = [
  // the west wing's back wall: the airlock into the wet lab (lz -9.4..-7.2), the records office's door (lz 6.5..8.5)
  wallZ('wall_wing_n', -5, -11.64, -9.4),
  wallZ('wall_wing_mid', -5, -7.2, 6.5),
  wallZ('wall_wing_s', -5, 8.5, 11.64),
  // gowning | lobby | records
  wallX('wall_gown_w', -5, -12.64, -10.1),
  wallX('wall_gown_e', -5, -7.9, -5.15),
  wallX('wall_rec_w', 5, -12.64, -12),
  wallX('wall_rec_e', 5, -10.2, -5.15),
  // wet lab | reactor hall, under the catwalk
  wallX('wall_hall_w', 3, -4.85, -0.1),
  wallX('wall_hall_e', 3, 2.1, 12.64),
  // the vault
  wallZ('vault_w_n', 5.5, -11.64, -9.2, 3.41, 0.5, VAULT),
  wallZ('vault_w_s', 5.5, -6.8, -4.25, 3.41, 0.5, VAULT),
  wallX('vault_s', -4.5, 5.75, 12.64, 3.41, 0.5, VAULT),
  // lobby: the reception desk, a bench, a product case, a plant
  solid('reception', 'counter', -7.4, 1.6, 0.9, 4.6, 1.1, WOOD),
  solid('lobby_bench', 'table', -8, 4.5, 2.6, 0.6, 0.46, 0x2f7f86),
  solid('lobby_case', 'counter', -12.15, 3.1, 0.8, 1.6, 0.9, 0x3b464b),
  solid('lobby_planter', 'planter', -11.8, -4.3, 1.4, 0.8, 1, 0x9a8f80),
  // gowning
  solid('lockers', 'partition', -12.32, -8.4, 0.6, 4.6, 2, 0x5d8f92),
  solid('gown_bench', 'table', -6.4, -11.2, 2.2, 0.6, 0.46, BENCH),
  // records office
  solid('files', 'partition', -12.3, 8.8, 0.65, 4.4, 1.5, 0x7a857c),
  solid('rec_table', 'table', -8, 9.5, 2.4, 1.2, 0.8, WOOD),
  solid('coffee', 'counter', -8, 11.25, 3, 0.7, 0.95, 0x8c7a62),
  // wet lab: four bench islands round an open middle, fume hoods, freezers, the computer
  solid('bench_a', 'counter', -3.2, -3.1, 2, 1.2, 0.95, BENCH),
  solid('bench_b', 'counter', 3.6, -2.6, 2.2, 1.2, 0.95, BENCH),
  solid('bench_c', 'counter', -2.9, 1, 2.6, 1.1, 0.95, BENCH),
  solid('bench_d', 'counter', 4.6, 0.8, 2.8, 1.1, 0.95, BENCH),
  solid('hoods', 'counter', -0.6, -11.1, 7.6, 1.05, 0.95, BENCH),
  solid('freezers', 'counter', 8, -3.85, 3.8, 0.8, 1, 0xe4e8e6),
  solid('mainframe', 'partition', 12.15, -2.4, 0.95, 3.4, 2, 0x2f6f78),
  solid('terminal', 'counter', 12.15, 1, 0.9, 2.2, 0.8, 0xc9c2ac),
  solid('bench_e', 'counter', 8.9, 0.7, 2.4, 1.1, 0.95, BENCH),
  // inside the vault
  solid('rack_n', 'railing', 9.2, -11.25, 5.4, 0.75, 2.2, STEEL),
  solid('rack_s', 'railing', 9.2, -5.12, 5.4, 0.7, 2.2, STEEL),
  solid('dewar', 'counter', 9.6, -8, 1.2, 1.2, 0.6, VAULT),
  // reactor hall: two vessels on plinths (the core stands inside the round shell), their panel, drums and pallets
  ...[-2.4, 4.6].flatMap((lx, i) => [
    solid(`vessel_${i}_plinth`, 'counter', lx, 6.3, 2.5, 2.5, 0.3, 0x6d7478),
    solid(`vessel_${i}`, 'partition', lx, 6.3, 1.7, 1.7, 3.4, STEEL),
  ]),
  solid('valve_panel', 'counter', 1.1, 6.6, 1.3, 0.5, 1.3, 0x3f6f73),
  solid('drums', 'crate', 11.85, 10.9, 1.3, 1.3, 0.2, 0x8c6b45),
  solid('cartons', 'crate', 11.9, 4, 1.2, 1.5, 1.2, 0xa9814f),
  // upstairs: control room | director's office
  wallX('up_wall_w', -3, -12.64, -8.4, TO_ROOF, 0.3, WALL, UPPER),
  wallX('up_wall_e', -3, -6.4, -4.85, TO_ROOF, 0.3, WALL, UPPER),
  wallZ('up_sill', -4.95, -11.64, 2, 1, 0.2, WALL, UPPER), // glazed above, over the wet lab
  solid('console', 'counter', -5.6, -8, 0.9, 4.4, 0.9, 0x4b585c, UPPER),
  solid('racks', 'partition', -12.3, -8.2, 0.65, 5, 2.1, 0x3f474b, UPPER),
  solid('dir_desk', 'counter', -9.6, 3.4, 1.2, 2.6, 0.8, WOOD, UPPER),
  solid('dir_shelves', 'partition', -12.35, 3.2, 0.5, 5.4, 2.2, WOOD, UPPER),
  solid('dir_table', 'table', -9.4, 8.4, 2.6, 1.3, 0.76, WOOD, UPPER),
  // rails: the west wing's edge down to the stair, both sides of the catwalk
  solid('rail_wing', 'railing', -4.95, 6.65, 0.12, 5.3, 1.1, RAIL, UPPER),
  solid('rail_cat_n', 'railing', 3.85, 2.08, 17.5, 0.12, 1.1, RAIL, UPPER),
  solid('rail_cat_s', 'railing', 3.85, 3.92, 17.5, 0.12, 1.1, RAIL, UPPER),
  // the roof: plant units, parapets open on the north where the fire stair joins
  solid('roof_unit_a', 'crate', 5, 3, 3, 2.2, 1.5, 0xc4c9c6, H),
  solid('roof_unit_b', 'crate', -4, 6, 2.4, 2, 1.3, 0xc4c9c6, H),
  solid('parapet_s', 'partition', 0, 11.85, W, 0.3, 0.7, 0xaeb9ba, H),
  solid('parapet_w', 'partition', -12.85, 0, 0.3, 23.4, 0.7, 0xaeb9ba, H),
  solid('parapet_e', 'partition', 12.85, 0, 0.3, 23.4, 0.7, 0xaeb9ba, H),
  solid('parapet_n', 'partition', -2.5, -11.85, 21, 0.3, 0.7, 0xaeb9ba, H),
  // the fire stair's rails
  solid('rail_landing_w', 'railing', -7.34, -15.9, 0.12, 5.8, 1.1, RAIL, UPPER),
  solid('rail_landing_s', 'railing', -5.7, -13.05, 3.3, 0.12, 1.1, RAIL, UPPER),
  solid('rail_landing_n', 'railing', -5.7, -18.72, 3.3, 0.12, 1.1, RAIL, UPPER),
  solid('rail_walk_e', 'railing', 12.35, -15.3, 0.12, 6.5, 1.1, RAIL, H),
  solid('rail_walk_n', 'railing', 10.2, -18.55, 4.2, 0.12, 1.1, RAIL, H),
  solid('rail_walk_w', 'railing', 8.05, -14.1, 0.12, 4, 1.1, RAIL, H),
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `syn_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const ROOF = 0x7f8785;
const GRATE = 0x5f6a6d;
const decks: DeckSlabDef[] = [
  deck('upper', 'SynChem upper floor', -12.64, -4.85, -11.64, 11.64, UPPER, 0.25, 0x75807f),
  deck('catwalk', 'SynChem catwalk', -4.85, 12.64, 2, 4, UPPER, 0.25, GRATE),
  deck('vault_top', 'SynChem vault roof', 5.25, 12.64, -11.64, -4.25, 3.65, 0.25, 0x6c767a),
  // the roof, with a 2.5 m hatch over the control room (2 cm inside the walls, so the faces never flicker)
  deck('roof_w', 'SynChem roof', -12.98, -10.4, -11.98, 11.98, H, 0.35, ROOF),
  deck('roof_e', 'SynChem roof', -7.9, 12.98, -11.98, 11.98, H, 0.35, ROOF),
  deck('roof_hatch_n', 'SynChem roof', -10.4, -7.9, -11.98, -9.6, H, 0.35, ROOF),
  deck('roof_hatch_s', 'SynChem roof', -10.4, -7.9, -7.1, 11.98, H, 0.35, ROOF),
  deck('stair_landing', 'SynChem fire stair', -7.4, -4, -18.8, -13, UPPER, 0.25, GRATE),
  deck('stair_walk', 'SynChem fire stair', 8, 12.4, -18.6, -12, H, 0.35, GRATE),
];

const stair = { category: 'return', length: 12, approachClearance: 3, color: 0x69757a, stripeColor: RAIL,
  launchImpulse: 1, stairs: true, dirZ: 0 } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'syn_hall_stair', name: 'SynChem stair', ...at(1.15, 10.4), width: 2.1, baseY: 0, topY: UPPER,
    dirX: -1, solidBase: true, landingTargetId: 'syn_upper' },
  { ...stair, id: 'syn_fire_lower', name: 'SynChem fire stair', ...at(2, -14.2), width: 2.4, baseY: 0, topY: UPPER,
    dirX: -1, solidBase: false, landingTargetId: 'syn_stair_landing' },
  { ...stair, id: 'syn_fire_upper', name: 'SynChem fire stair', ...at(2, -17.4), width: 2.4, baseY: UPPER, topY: H,
    dirX: 1, solidBase: false, landingTargetId: 'syn_stair_walk' },
];

const post = (id: string, lx: number, lz: number, topY: number): PillarDef =>
  ({ id: `syn_${id}`, ...at(lx, lz), baseY: 0, topY, width: 0.3, depth: 0.3, color: 0x4f5a5e });
const pillars: PillarDef[] = [
  post('post_landing', -7.1, -18.5, UPPER - 0.25),
  post('post_walk', 12.1, -18.3, H - 0.35),
];

/** Sliding doors inside the lab. Each one's normal points at the less secure side; leaving is always free. */
const door = (id: string, label: string, lx: number, lz: number, nx: number, nz: number, width: number, height: number,
  vault = false): SecurityDoorDef => ({ id: `syn_door_${id}`, buildingId: LAB_ID, label, ...at(lx, lz), baseY: 0, nx, nz, width, height, vault });
export const LAB_VAULT_DOOR = 'syn_door_vault';
const securityDoors: SecurityDoorDef[] = [
  door('airlock', 'airlock', -5, -8.3, -1, 0, 2.2, 2.6),
  door('hall', 'lab door', 1, 3, 0, 1, 2.2, 2.6),
  door('vault', 'vault door', 5.5, -8, -1, 0, 2.4, 2.8, true),
];

/** Something in the lab that answers [E] when you stand close and look at it */
export interface LabStation {
  id: string;
  kind: 'read' | 'run' | 'search' | 'release' | 'sample';
  /** What the prompt says after "[E]" */
  action: string;
  pos: Vec3;
  /** Seconds a `run` keeps going */
  runSec?: number;
}
const station = (id: string, kind: LabStation['kind'], action: string, lx: number, lz: number, y = 0, runSec?: number): LabStation =>
  ({ id, kind, action, pos: p3(lx, lz, y), runSec });
export const LAB_STATIONS: readonly LabStation[] = [
  station('visitor_log', 'read', 'Read the visitor log', -7.6, 0),
  station('reception', 'search', 'Search the reception drawer', -7.4, 3.2),
  station('lockers', 'search', 'Search the lockers', -12.2, -8.4),
  station('director', 'search', "Search the director's desk", -9.6, 3.4, UPPER),
  station('files', 'read', 'Read the open file', -12.1, 8.8),
  station('coffee', 'run', 'Brew a coffee', -8.8, 11.25, 0, 8),
  station('microscope', 'read', 'Look through the microscope', -3.6, -3.1),
  station('burner', 'run', 'Light the burner', 3.6, -2.6, 0, 14),
  station('centrifuge', 'run', 'Run the centrifuge', -2.9, 1, 0, 10),
  station('chromatograph', 'run', 'Run a sample trace', 8.9, 0.7, 0, 9),
  station('hood', 'run', 'Start the reaction', -2.9, -11, 0, 16),
  station('shower', 'run', 'Pull the emergency shower', 4.4, -11.2, 0, 4),
  station('terminal', 'read', 'Check the stock terminal', 12, 1),
  station('freezer_a', 'sample', 'Take the sample case', 7, -3.85),
  station('freezer_b', 'sample', 'Take the sample case', 9, -3.85),
  station('vault_a', 'sample', 'Take the sample case', 8.52, -11.2),
  station('vault_b', 'sample', 'Take the sample case', 9.88, -5.15),
  station('reactor', 'run', 'Start the agitators', 1.1, 6.6, 0, 20),
  station('release', 'release', 'Release the lab doors', -5.6, -9.2, UPPER),
  station('monitors', 'run', 'Loop the camera feeds', -5.6, -6.8, UPPER, 30),
];

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route
const NORTH = 'n_me';
const EAST = 'n_we';
const forecourt = [p3(-16, -58), p3(-16, 0)];
const dock = [{ x: 120, y: 0, z: CZ + 7 }, p3(15.5, 7)];
const toLab = [p3(-9, -1), p3(-9, -5), p3(-9, -8.3), p3(-5, -8.3), p3(-2.6, -8.3)];
const roofPath = [
  p3(-16, -58), p3(-16, -23), p3(10.2, -23), p3(10.2, -14.2), p3(8.1, -14.2), p3(-4.1, -14.2, UPPER), p3(-5.5, -14.2, UPPER),
  p3(-5.5, -17.4, UPPER), p3(-4.1, -17.4, UPPER), p3(8.1, -17.4, H), p3(10.2, -17.4, H), p3(10.2, -10.8, H), p3(-9, -10.8, H),
];
const upstairs = [...dock, p3(10.6, 7), p3(9.4, 10.4), p3(7.25, 10.4), p3(-4.95, 10.4, UPPER), p3(-6.6, 10.4, UPPER)];
type SiteNode = Site['nodes'][string];
const node = (lx: number, lz: number, yaw: number, baseY = 0, roadNodeId?: string, via: Vec3[] = []): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(roadNodeId ? { approach: { roadNodeId, via } } : {}) });
const nodes: Site['nodes'] = {
  front_entry: node(-13, 0, Math.PI / 2, 0, NORTH, forecourt),
  side_entry: node(-9, -12, 0, 0, NORTH, [p3(-16, -58), p3(-16, -15), p3(-9, -15)]),
  back_entry: node(13, 7, -Math.PI / 2, 0, EAST, dock),
  roof_access: node(10.2, -12, 0, H),
  roof_entry: node(-9, -10.8, 0, H, NORTH, roofPath),
  counter: node(-8.5, 1.6, Math.PI / 2, 0, NORTH, [...forecourt, p3(-10, 0)]),
  // the way in from the front door, past the keycard airlock, which the playtest autopilot follows
  inner_door: node(-2.6, -8.3, Math.PI / 2, 0, NORTH, [...forecourt, ...toLab]),
  /** the panel beside the vault door, where the vault is cracked */
  breach: node(3.7, -8, Math.PI / 2, 0, NORTH, [...forecourt, ...toLab]),
  vault: node(8, -8, Math.PI / 2, 0, NORTH, [...forecourt, ...toLab, p3(3.7, -8)]),
  reactor_hall: node(1, 4.2, Math.PI, 0, EAST, [...dock, p3(10, 7), p3(8, 4.2)]),
  security_office: node(-7.4, -8, Math.PI / 2, UPPER, EAST, [...upstairs, p3(-6.6, 0, UPPER), p3(-7.4, -3, UPPER)]),
  catwalk: node(4, 3, Math.PI, UPPER, EAST, [...upstairs, p3(-6.6, 3, UPPER)]),
  getaway: node(15.5, 7, 0, 0, EAST, [dock[0]]),
  keycard_airlock: node(-5, -8.3, Math.PI / 2),
  keycard_hall: node(1, 3, Math.PI),
  guard_desk: node(-6.3, 1.6, -Math.PI / 2),
  guard_lab: node(0, 0, Math.PI),
  guard_hall: node(8, 7, -Math.PI / 2),
  camera_lobby: node(-5.4, -4.6, -Math.PI * 0.25, 3.4),
  camera_airlock: node(-4.6, -11.3, Math.PI * 0.25, 3.8),
  camera_vault: node(5, -4.6, -Math.PI * 0.75, 3.2),
  camera_hall: node(12.3, 11.3, -Math.PI * 0.75, 3.8),
  camera_dock: node(13.3, 10.4, Math.PI / 2, 4),
};

export function addSynchemLab(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    buildings: city.buildings.map((b) => b.id === LAB_ID && b.interior ? {
      ...b, ...at(0, 0), width: W, depth: D, height: H, hasRoofDetails: false, noRoofBeacon: true, noNeonSign: true,
      interior: {
        ...b.interior, dressing: 'synchem_lab' as const, label: 'SYNCHEM RESEARCH LAB', wallThickness: 0.36, floorColor: 0x5c6869,
        doorWidth: 3.6, doorHeight: 3, secondaryDoorSide: 'north' as const, additionalDoorSides: ['east' as const], dockSide: 'east' as const,
        doorOffsets: { north: -9, east: 7 }, doorSizes: { north: { width: 2.4, height: 3 }, east: { width: 4.4, height: 3.6 } },
      },
    } : b),
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars, ...pillars],
    securityDoors: [...(city.securityDoors ?? []), ...securityDoors],
    // the vault is cracked at the panel beside its door
    placements: { ...city.placements, heist_synchem_lab: { siteId: LAB_ID, nodeId: 'breach' } },
    heistNodes: city.heistNodes.map((n) => (n.id === 'heist_synchem_lab' ? { ...n, x: nodes.breach.x, z: nodes.breach.z } : n)),
    sites: city.sites.map((s) => (s.id === LAB_ID ? { ...s, tierHint: 'full_interior' as const, nodes } : s)),
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries(decks.filter(({ topY }) => topY > UPPER).map(({ id }) => [id, { roadNodeId: NORTH, via: descend }])),
    },
  };
}

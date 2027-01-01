import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef, SecurityDoorDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Pierlight Casino & Hotel (#103): the boardwalk's Big Score, built to the ADR-020 template on the old Pierlight
 * Ballroom lot, west of Marina Way. Authored in local metres around the lot centre (east = +x, south = +z), so the
 * building moves with CX/CZ.
 *
 * Ground floor: a double-height casino floor (front door off Marina Way, east; a side door on the south face) with
 * table games and slot banks for cover. West of it, behind the cashier cage's counter window, the staff side: the
 * cage, the count room and the vault behind a blast door. The service door (north) opens off the service yard into
 * the count room, straight down to the vault door, so the carry-out is short and reads end to end.
 * Upper floor (4.5 m): a high-limit mezzanine along the north side and a west gallery, up a grand stair; behind a
 * keycard door the security hub (monitors) and a hotel suite over the vault. Roof (9 m): a fire stair up the west
 * wall, and a hatch into the security hub.
 */
const ID = 'bldg_pierlight_casino';
const CX = -401;
const CZ = 1;
const W = 34;
const D = 22;
const H = 9;
const UPPER = 4.5;
const FRONT_ROAD = 'tideline_marina';
const YARD_ROAD = 'tideline_service_west';
/** Grand stair centre line: 1.2 m clear of the south wall for its approach check */
const STAIR_Z = 9.2;
/** The service door (north) opens into the count room; the side door (south) onto the casino floor, east of the stair */
const SERVICE_DOOR_X = -14.5;
const SIDE_DOOR_X = 14.6;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID, name: 'Pierlight Casino & Hotel', district: 'Tideline Boardwalk', ...at(0, 0), baseY: 0,
  width: W, depth: D, height: H, color: 0xe9d9c4, accentColor: 0xe8458b,
  interior: {
    doorSide: 'east', secondaryDoorSide: 'north', additionalDoorSides: ['south'],
    doorOffsets: { north: SERVICE_DOOR_X, south: SIDE_DOOR_X }, doorWidth: 3.6, doorHeight: 3, wallThickness: 0.36,
    floorColor: 0x3a1f2a, role: 'big_score', label: 'CASINO & VAULT', dressing: 'casino',
    innerDoors: [
      // the cage and the count room, then upstairs the staff floor off the mezzanine and the suite off the security hub
      { id: 'cas_door_cage', ...at(-6, -8.8), baseY: 0, nx: 1, nz: 0, width: 2.4, height: 3, wallThickness: 0.3, accent: 0x5a2a36 },
      { id: 'cas_door_count', ...at(-12, -3.7), baseY: 0, nx: 1, nz: 0, width: 2.4, height: 3, wallThickness: 0.3, accent: 0x6d777a },
      { id: 'cas_door_staff', ...at(-6, -9.5), baseY: UPPER, nx: 1, nz: 0, width: 2.2, height: 3, wallThickness: 0.3, accent: 0x5a2a36 },
      { id: 'cas_door_suite', ...at(-8, 1), baseY: UPPER, nx: 0, nz: 1, width: 2, height: 3, wallThickness: 0.3, accent: 0x7a4b28 },
    ],
  },
};

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `cas_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
const WALL = 0xd9c9b2;
const STEEL = 0x6d777a;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
/** Banks of slot machines, a metre each and back to back (#883): [name, lx, lz, width]. sim/slots.ts plays on them. */
const SLOT_BANKS: readonly [string, number, number, number][] = [
  ['stair', 1, 6.5, 4], ['pit', 5.5, -7.2, 4], ['craps', 6.2, 6.5, 3],
  // either side of the centre aisle: standing cover between the table rows (#164)
  ['centre_w', 1.2, -1.65, 3], ['centre_e', 8.75, 1.65, 2], ['centre_mid_s', 4.6, 1.65, 2], ['centre_mid_n', 5, -1.65, 2],
  ['-5.5', 11.5, -5.5, 4], ['5.5', 11.5, 5.5, 4],
];
/** Blackjack tables (#884): [lx, lz, the side the players sit on: 1 south, -1 north]. sim/blackjack.ts plays on them. */
const BLACKJACK_TABLES: readonly [number, number, 1 | -1][] = [[1, -3.5, -1], [1, 3.5, 1], [6, -3.5, -1]];

const TO_ROOF = H - 0.34 - UPPER;
const props: PropDef[] = [
  // casino floor | staff side (lx -6): the cage's keycard door, the counter window, the vault's east wall
  solid('wall_staff_n', 'partition', -6, -10.5, 0.3, 1, UNDER_DECK, WALL),
  solid('wall_staff_mid', 'partition', -6, -6.3, 0.3, 2.6, UNDER_DECK, WALL),
  solid('cage_counter', 'counter', -6, -2.5, 0.5, 5, 1.15, 0x5a2a36),
  solid('wall_vault_e', 'partition', -6, 5.5, 0.45, 11, UNDER_DECK, STEEL),
  // cage | count room (lx -12, a door), deliveries vestibule + baffle (screens the vault completely from the service door),
  // count room and cage | vault (lz 1, the blast door off the count room)
  solid('wall_count_n', 'partition', -12, -7.95, 0.3, 6.1, UNDER_DECK, WALL),
  solid('wall_count_s', 'partition', -12, -0.75, 0.3, 3.5, UNDER_DECK, WALL),
  solid('wall_deliveries_vestibule', 'partition', -15.12, -5.2, 3.04, 0.3, UNDER_DECK, WALL),
  solid('wall_deliveries_baffle', 'partition', -13.1, -2.0, 2.2, 0.3, UNDER_DECK, WALL),
  solid('wall_vault_n_w', 'partition', -16.25, 1, 1.5, 0.45, UNDER_DECK, STEEL),
  solid('wall_vault_n_e', 'partition', -9.75, 1, 7.5, 0.45, UNDER_DECK, STEEL),
  // upstairs: balcony | staff floor (a keycard door off the mezzanine), security hub | hotel suite
  solid('up_staff_s', 'partition', -6, 1.3, 0.3, 19.4, TO_ROOF, WALL, UPPER),
  solid('up_hub_s_w', 'partition', -13, 1, 8, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_hub_s_e', 'partition', -6.5, 1, 1, 0.3, TO_ROOF, WALL, UPPER),
  // the casino floor: blackjack tables, a craps table, roulette and two slot banks (cover), the hotel desk
  ...BLACKJACK_TABLES.map(([lx, lz]) => solid(`blackjack_${lx}_${lz}`, 'counter', lx, lz, 2.6, 1.3, 0.9, 0x1f5a3c)),
  solid('craps', 'counter', 6, 3.5, 3.4, 1.6, 0.95, 0x1f5a3c),
  // roulette (#868): the wheel at the west end, the players along the south side. sim/roulette.ts plays on these.
  solid('roulette', 'counter', -2.9, -0.9, 2.8, 1.4, 0.95, 0x2a1a14),
  solid('roulette_2', 'counter', -3, -6, 2.8, 1.4, 0.95, 0x2a1a14),
  ...[-1.8, 1.8].map((lz) => solid(`poker_${lz}`, 'counter', 11.5, lz, 2.6, 1.3, 0.9, 0x1f5a3c)),
  ...SLOT_BANKS.map(([id, lx, lz, w]) => solid(`slots_${id}`, 'partition', lx, lz, w, 0.9, 1.9, 0x6b2a4e)),
  // change booths in the gaps between the centre slot banks, either side of the aisle: standing cover (#182)
  solid('change_booth_n', 'counter', 7, -1.75, 1.2, 1, 1.6, 0x5a2a36),
  solid('change_booth_s', 'counter', 6.7, 1.75, 1, 1, 1.6, 0x5a2a36),
  solid('hotel_desk', 'counter', 14.5, -9.6, 3.6, 1, 1.1, 0x5a3f2e),
  solid('under_stair', 'partition', 0.3, STAIR_Z, 5.6, 2.4, 1.9, 0x7a5266),
  // the staff side: the cage's cash drawers and safes, the count room's tables, vault cash racks (cover)
  solid('cage_drawers', 'counter', -9.5, -6, 0.9, 4, 1.1, 0x7d8a8c),
  solid('count_table', 'table', -16, -7.5, 1, 2.6, 0.9, 0x5a5f62),
  solid('count_cart', 'crate', -16, -0.4, 0.9, 1.2, 1.1, 0x7d8a8c),
  ...[-15.5, -8.5].map((lx) => solid(`vault_rack_${lx}`, 'partition', lx, 7, 1, 5, 2.4, 0x8a9394)),
  solid('vault_cart', 'crate', -12, 9.5, 1.4, 0.9, 1, 0x7d8a8c),
  // upstairs: the security consoles, the suite's bed and sofa, the mezzanine's high-limit tables
  solid('hub_console', 'counter', -16, -6, 1.2, 4, 0.9, 0x4b5153, UPPER),
  solid('hub_desk', 'table', -12.5, -2.2, 2.4, 0.9, 0.8, 0x5a4a3a, UPPER),
  solid('suite_bed', 'table', -14, 7, 2.2, 2.4, 0.6, 0x8a5a6a, UPPER),
  solid('suite_sofa', 'counter', -8.5, 9.5, 2.4, 0.9, 0.8, 0x5a3f4e, UPPER),
  ...[3, 11].map((lx) => solid(`highlimit_${lx}`, 'table', lx, -10.05, 2.2, 0.9, 0.85, 0x1f5a3c, UPPER)),
  // balcony railings over the casino floor
  solid('rail_mezzanine', 'railing', 7.25, -7.5, 19.5, 0.15, 1.1, 0xd6a24a, UPPER),
  solid('rail_gallery', 'railing', -2.5, (-7.5 + STAIR_Z - 1.25) / 2, 0.15, STAIR_Z - 1.25 + 7.5, 1.1, 0xd6a24a, UPPER),
  // the roof: plant units, and a parapet open on the west where the fire stair's roof walk joins
  solid('roof_unit_a', 'crate', 4, -4, 2.6, 2, 1.4, 0xc4c9c6, H),
  solid('roof_unit_b', 'crate', 10, 5, 2.6, 2, 1.4, 0xc4c9c6, H),
  solid('parapet_west', 'partition', -16.85, 3.1, 0.3, 15.8, 0.7, 0xd8c8b0, H),
  solid('parapet_north', 'partition', 0, -10.85, 34, 0.3, 0.7, 0xd8c8b0, H),
  solid('parapet_south', 'partition', 0, 10.85, 34, 0.3, 0.7, 0xd8c8b0, H),
  solid('parapet_east', 'partition', 16.85, 0, 0.3, 22, 0.7, 0xd8c8b0, H),
  // the fire stair's railings, and outside the service door a dumpster (cover by the van spot)
  solid('rail_stair_landing', 'railing', -21.75, 9.9, 6.5, 0.15, 1.1, 0x4b5153, UPPER),
  solid('rail_stair_walk', 'railing', -21, -8.5, 8, 0.15, 1.1, 0x4b5153, H),
  solid('yard_dumpster', 'dumpster', -2, -12.7, 3.2, 1.6, 1.5, 0x3d6f8f),
  // the service yard's chain-link fence, with the gate (lx -3..3) in the north fence where vans drive in
  solid('yard_fence_n', 'railing', -12.5, -25, 19, 0.12, 2.2, 0x8a9396),
  solid('yard_fence_w', 'railing', -22, -18, 0.12, 14, 2.2, 0x8a9396),
  // east of the gate the same fence carries on to the building's north-east corner, so from the street the yard
  // reads as one closed run either side of the gate (#164); no inner fence east of the gate, so there is one
  // enclosure and no doubled fence line (#182)
  solid('yard_fence_ne', 'railing', 10, -25, 14, 0.12, 2.2, 0x8a9396),
  solid('yard_fence_ne_e', 'railing', 17, -18.15, 0.12, 13.5, 2.2, 0x8a9396),
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `cas_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const decks: DeckSlabDef[] = [
  // the upper floors stop at the walls' inner faces (0.36 m in), so their edges don't fight the facade
  deck('mezzanine', 'Casino high-limit mezzanine', -6, 16.64, -10.64, -7.5, UPPER, 0.25, 0x5a2f3c),
  deck('gallery_west', 'Casino west gallery', -6, -2.5, -7.5, 10.64, UPPER, 0.25, 0x5a2f3c),
  deck('upper_staff', 'Casino staff floor', -16.64, -6, -10.64, 10.64, UPPER, 0.25, 0x6f655c),
  // the roof, with a 2.5 m hatch over the security hub
  deck('roof_west', 'Casino roof', -17, -11, -11, 11, H, 0.35, 0x777e7a),
  deck('roof_east', 'Casino roof', -8.5, 17, -11, 11, H, 0.35, 0x777e7a),
  deck('roof_hatch_north', 'Casino roof', -11, -8.5, -11, -9.5, H, 0.35, 0x777e7a),
  deck('roof_hatch_south', 'Casino roof', -11, -8.5, -7, 11, H, 0.35, 0x777e7a),
  // the west fire stair: a landing between the flights, and a walk onto the roof
  deck('stair_landing', 'Casino fire stair', -25, -18.5, 6, 10, UPPER, 0.25, 0x5f6466),
  deck('stair_roof_walk', 'Casino fire stair', -25, -17, -8.6, -6, H, 0.35, 0x5f6466),
];

const stair = { category: 'return', width: 3, length: 12, approachClearance: 3.2, color: 0x6c7173, stripeColor: 0xe8458b,
  solidBase: false, stairs: true } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'cas_grand_stair', name: 'Casino grand stair', ...at(3.5, STAIR_Z), width: 2.4,
    baseY: 0, topY: UPPER, dirX: -1, dirZ: 0, solidBase: true, color: 0x7a4a5a, landingTargetId: 'cas_gallery_west' },
  { ...stair, id: 'cas_stair_lower', name: 'Casino fire stair', ...at(-20, 0), baseY: 0, topY: UPPER,
    dirX: 0, dirZ: 1, landingTargetId: 'cas_stair_landing' },
  { ...stair, id: 'cas_stair_upper', name: 'Casino fire stair', ...at(-23.5, 0), baseY: UPPER, topY: H,
    dirX: 0, dirZ: -1, landingTargetId: 'cas_stair_roof_walk' },
];

const pillars: PillarDef[] = [
  // columns under the mezzanine and gallery edges (cover on the floor), and the fire stair's posts
  ...[[1.5, -7.75], [9.5, -7.75], [-2.75, 1.5], [-2.75, -4], [-2.75, 5.5]].map(([lx, lz], i): PillarDef =>
    ({ id: `cas_column_${i}`, ...at(lx, lz), baseY: 0, topY: UPPER - 0.25, width: 0.6, depth: 0.6, color: 0xe2c98f })),
  // two full-height columns either side of the front aisle: standing cover just inside the doors (#164)
  ...[-3.6, 3.6].map((lz, i): PillarDef =>
    ({ id: `cas_column_front_${i}`, ...at(13.6, lz), baseY: 0, topY: H - 0.35, width: 0.7, depth: 0.7, color: 0xe2c98f })),
  { id: 'cas_stair_post_landing', ...at(-24.7, 9.7), baseY: 0, topY: UPPER - 0.25, width: 0.35, depth: 0.35, color: 0x4b5153 },
  { id: 'cas_stair_post_walk', ...at(-24.7, -8.3), baseY: 0, topY: H - 0.35, width: 0.35, depth: 0.35, color: 0x4b5153 },
];

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route.
const frontIn = [p3(23, 1)];
const sideIn = [p3(22, 16), p3(SIDE_DOOR_X, 16)];
/** Into the yard through its gate */
const GATE = p3(0, -28);
const IN_GATE = p3(0, -22);
const yardIn = [GATE, IN_GATE, p3(SERVICE_DOOR_X, -18)];
const roofPath = [
  GATE, IN_GATE, p3(-20, -16), p3(-20, -14), p3(-20, -6.1), p3(-20, 6.1, UPPER), p3(-20, 7.5, UPPER), p3(-23.5, 7.5, UPPER),
  p3(-23.5, 6.1, UPPER), p3(-23.5, -6.1, H), p3(-22, -7, H), p3(-16, -7, H), p3(-9.75, -6.3, H),
];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
/** The vault racks' gaps, where the bags stand (lz, and which shelf from the floor): both racks alike */
export const VAULT_GAPS = [{ lz: 5.8, row: 2 }, { lz: 6.5, row: 1 }, { lz: 8.2, row: 2 }];
/** The bar door behind the blast door, in a run of fixed bars that closes off the vault's entrance (lx VAULT_BARS.x0..x1, lz 1..GATE_Z) */
export const GATE_X = -14.2, GATE_Z = 3.5;
export const VAULT_BARS = { x0: -16.64, x1: -12.05, width: 2 };
/** What the vault heist needs to know the place of (data/vaultHeist.ts): `walk_*` is where guards and officers walk */
const heistNodes: Record<string, SiteNode> = {
  // the alarm panel, on the wall of the security hub or just inside the service door
  alarm_security: node(-10.2, 0.83, Math.PI, UPPER + 1.5),
  alarm_back: node(-16.62, -9.7, Math.PI / 2, 1.5),
  // the way in that is chained today
  chain_side: node(SIDE_DOOR_X, 11, 0),
  chain_back: node(SERVICE_DOOR_X, -11, Math.PI),
  chain_roof: node(-9.75, -8.25, 0, H),
  vault_lock: node(-14.5, 0.35, Math.PI),
  gate_lock: node(GATE_X, GATE_Z - 0.25, Math.PI),
  /** The emergency release, on the vault's inside wall next to its door */
  vault_release: node(-12.85, 1.24, 0),
  /** Where security walks a visitor to */
  shown_out: node(13.4, 0, -Math.PI / 2),
  ...Object.fromEntries([-15.3, -8.7].flatMap((lx, i) => VAULT_GAPS.map(({ lz, row }, k) =>
    [`shelf_${i * 3 + k}`, node(lx, lz, lx < -12 ? Math.PI / 2 : -Math.PI / 2, 0.225 + row * 0.54)]))),
  ...Object.fromEntries(Object.entries({
    street: [21, 0], front: [16.2, 0], lobby: [14.6, 0], aisle_e: [10, 0], aisle_m: [4, 0], aisle_w: [-1, 0], floor_nw: [-1, -8.8],
    floor_n: [5, -8.9], floor_ne: [11.6, -8.8], desk: [14.6, -7.6], stair_foot: [10.6, 9.2], side_in: [14.6, 8.6], side_out: [14.6, 14],
    cage_door: [-6, -8.8], cage_n: [-7.7, -8.8], cage_s: [-7.7, -3.2], count_door: [-12, -3.2], count_e: [-13.2, -3.4], count: [-14.9, -3.4],
    vault_front: [-15.1, -1.35], vault_gate: [-14.6, 2.3], vault_in: [-14.2, 4.3], vault_m: [-12, 5.2], vault_s: [-12, 7.8],
    pass: [-12.9, -5.2], deliver: [-13.4, -7.4], service: [-14.5, -10], yard_s: [-14.5, -14], yard: [-14.5, -18], getaway: [-7, -18], gate: [0, -22], lane: [0, -28],
  }).map(([id, [lx, lz]]) => [`walk_${id}`, node(lx, lz, 0)])),
  ...Object.fromEntries(Object.entries({
    stair_top: [-4.25, 9.2], gallery: [-4.25, 0], mezz_w: [-4.25, -9.4], mezz_m: [7, -8.5], mezz_e: [14.6, -8.6], staff_door: [-6, -9.5],
    hub_n: [-7.4, -9.5], hub: [-8, -5.2], hub_w: [-13.2, -5.2], hub_s: [-8, -1], suite_n: [-8, 3], suite: [-10.6, 6],
  }).map(([id, [lx, lz]]) => [`walk_${id}`, node(lx, lz, 0, UPPER)])),
};
const site: Site = {
  id: ID, district: 'Tideline Boardwalk', tierHint: 'full_interior',
  nodes: {
    front_entry: node(17, 0, -Math.PI / 2, 0, { roadNodeId: FRONT_ROAD, via: frontIn }),
    side_entry: node(SIDE_DOOR_X, 11, Math.PI, 0, { roadNodeId: FRONT_ROAD, via: sideIn }),
    back_entry: node(SERVICE_DOOR_X, -11, 0, 0, { roadNodeId: YARD_ROAD, via: yardIn }),
    roof_entry: node(-9.75, -6.3, Math.PI, H, { roadNodeId: YARD_ROAD, via: roofPath }),
    getaway: node(-6, -18, Math.PI / 2, 0, { roadNodeId: YARD_ROAD, via: [GATE, IN_GATE] }),
    counter: node(-5.4, -2.5, -Math.PI / 2),
    roulette: node(-2.4, 0.25, Math.PI),
    roulette_2: node(-2.5, -4.85, Math.PI),
    ...Object.fromEntries(SLOT_BANKS.map(([id, lx, lz]) => [`slots_${id}`, node(lx, lz + 1, Math.PI)])),
    ...Object.fromEntries(BLACKJACK_TABLES.map(([lx, lz, side]) => [`blackjack_${lx}_${lz}`, node(lx, lz + side * 1.05, side > 0 ? Math.PI : 0)])),
    breach: node(-14.5, 1, Math.PI),
    vault: node(-12, 5, 0, 0, { roadNodeId: YARD_ROAD, via: [...yardIn, p3(SERVICE_DOOR_X, -8.5), p3(-12.9, -5.2), p3(-15.1, -2.0), p3(SERVICE_DOOR_X, 3), p3(GATE_X, 4.3)] }),
    security_office: node(-12, -6, -Math.PI / 2, UPPER),
    hotel_suite: node(-11, 6, Math.PI, UPPER),
    mezzanine: node(5, -8.5, Math.PI, UPPER, { roadNodeId: FRONT_ROAD, via: [...frontIn, p3(17, 0), p3(14.8, 0), p3(14.8, STAIR_Z),
      p3(9.6, STAIR_Z), p3(-2.4, STAIR_Z, UPPER), p3(-4.25, STAIR_Z, UPPER), p3(-4.25, -8.5, UPPER)] }),
    keycard_cage: node(-6, -8.8, -Math.PI / 2),
    keycard_staff: node(-6, -9.5, -Math.PI / 2, UPPER),
    guard_floor: node(4, 0, Math.PI / 2),
    guard_cage: node(-9, -9.5, Math.PI / 2),
    guard_yard: node(-6, -14, 0),
    camera_floor: node(11.4, -10.4, -Math.PI * 0.25, 3.6),
    camera_cage_door: node(-5.6, -10.4, -Math.PI * 0.25, 3.2),
    camera_count: node(-16.4, -10.4, Math.PI * 0.25, 3.2),
    camera_vault_door: node(-12.6, 0.5, -Math.PI * 0.5, 3.4),
    camera_vault: node(-16.4, 10.4, Math.PI * 0.75, 3.2),
    camera_side_door: node(12.3, 11.35, Math.PI * 0.25, 3.6),
    camera_front: node(17.7, -5.85, Math.PI * 0.25, 3.55),
    camera_service: node(-11.6, -11.3, -Math.PI * 0.75, 3.4),
    ...heistNodes,
  },
};

/** The blast door between the count room and the vault: open in business hours, until an alarm slams it */
const vaultDoor: SecurityDoorDef = {
  id: 'cas_vault_door', buildingId: ID, label: 'vault door', ...at(-14.5, 1), baseY: 0, nx: 0, nz: -1, width: 2, height: 3, vault: true, drawnBy: 'vaultHeistFx',
};

/** The bar door behind it, always locked */
const vaultGate: SecurityDoorDef = {
  id: 'cas_vault_gate', buildingId: ID, label: 'bar door', ...at(GATE_X, GATE_Z), baseY: 0, nx: 0, nz: -1, width: VAULT_BARS.width, height: 3, vault: true, drawnBy: 'vaultHeistFx',
};

export function addCasino(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    // the casino takes over the Pierlight Ballroom's lot
    // in the ballroom's place in the list, so the street layout around the rest of the boardwalk stays as it was
    buildings: city.buildings.map((b) => (b.id === 'tideline_ballroom' ? building : b)),
    sites: [...city.sites.filter(({ id }) => id !== 'tideline_ballroom'), site],
    placements: {
      ...city.placements,
      casino_counter: { siteId: ID, nodeId: 'counter' },
      casino_roulette: { siteId: ID, nodeId: 'roulette' },
      casino_roulette_2: { siteId: ID, nodeId: 'roulette_2' },
      ...Object.fromEntries(SLOT_BANKS.map(([id]) => [`casino_slots_${id}`, { siteId: ID, nodeId: `slots_${id}` }])),
      ...Object.fromEntries(BLACKJACK_TABLES.map(([lx, lz], i) => [`casino_blackjack_${i}`, { siteId: ID, nodeId: `blackjack_${lx}_${lz}` }])),
      casino_vault: { siteId: ID, nodeId: 'vault' },
      casino_getaway: { siteId: ID, nodeId: 'getaway' },
      casino_roof_entry: { siteId: ID, nodeId: 'roof_entry' },
    },
    securityDoors: [...(city.securityDoors ?? []), vaultDoor, vaultGate],
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars, ...pillars],
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries(decks.filter(({ topY }) => topY > UPPER).map(({ id }) => [id, { roadNodeId: YARD_ROAD, via: descend }])),
    },
  };
}

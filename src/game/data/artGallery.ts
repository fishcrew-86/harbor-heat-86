import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, DoorSide, ElevatorDef, PillarDef, PropDef, RampDef, SecurityDoorDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Tideline Art Gallery, "the Overhang" (#858, ADR-023, ADR-037): three floors on the Tideline waterfront inside
 * smooth stone bands that widen as they rise, the top floor out over the canal. Authored in local metres around the ground floor's middle (east = +x, south = +z,
 * the canal is south).
 *
 * Everything you can touch is axis-aligned. The curves are a drawn shell around the straight rooms, modelled in
 * art/baku/gallery.js and loaded by render/galleryShell.ts, so doors are deep: SHELL_SOLIDS keeps people out of the gap.
 *
 * Ground: entrance and sculpture court (front door, and a door to the quay), and a staff wing whose vault, loading room
 * and van bay lie on one straight line. First: the white hall, the neon room and the restoration studio around the
 * atrium. Second: the great hall over the water, the director's office and the security room. The drum's stair
 * climbs from the street to the terrace, where a last flight reaches the roof and its skylight.
 */
export const GALLERY_ID = 'bldg_art_gallery';
export const GALLERY_FIRST_ID = 'bldg_art_gallery_first';
export const GALLERY_SECOND_ID = 'bldg_art_gallery_second';
/** What you stand on at each level */
export const GALLERY_Y = { ground: 0, first: 5.6, second: 11.2, roof: 16.6 } as const;
/** World middle and size of each floor's straight rooms */
export const GALLERY_VOLUMES: Record<'ground' | 'first' | 'second', { x: number; z: number; w: number; d: number }> = {
  ground: { x: -264, z: 64, w: 42, d: 16 },
  first: { x: -261, z: 68, w: 44, d: 22 },
  second: { x: -266, z: 72, w: 24, d: 34 },
};

const { first: F, second: S, roof: R } = GALLERY_Y;
const { x: CX, z: CZ } = GALLERY_VOLUMES.ground;
const ROAD = 'tideline_east';
const DISTRICT = 'Tideline Boardwalk';
const FLOOR = 0.35;
const T = 0.36;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const STOREY = F - FLOOR + 0.01;
const TOP_STOREY = R - S - FLOOR + 0.01;
const TURN = F / 2;
const QUAY_Y = 0.06;
/** Low enough to step down into a boat, like the island docks (#657) */
const PONTOON_Y = -0.75;

const WHITE = 0xf2efe8;
const WARM = 0xd9d4c8;
const BRONZE = 0x5b4532;
const OAK = 0xa88460;
const CHARCOAL = 0x35322f;
const STEEL = 0x6d777a;
const CONCRETE = 0xa8a196;

const DOOR_H = 3;
const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const volume = (key: keyof typeof GALLERY_VOLUMES, id: string, name: string, baseY: number, height: number, color: number,
  interior: Partial<NonNullable<BuildingDef['interior']>> & { doorSide: DoorSide; label: string }): BuildingDef => {
  const { x, z, w, d } = GALLERY_VOLUMES[key];
  return {
    id, name, district: DISTRICT, x, z, baseY, width: w, depth: d, height, color, accentColor: 0xffe2b8, noNeonSign: true, noRoofBeacon: true,
    interior: { doorWidth: 3.6, doorHeight: 3, wallThickness: T, floorColor: 0x8a8378, role: 'big_score', ...interior },
  };
};
const buildings: BuildingDef[] = [
  volume('ground', GALLERY_ID, 'Tideline Art Gallery', 0, F, WARM, {
    doorSide: 'north', secondaryDoorSide: 'east', additionalDoorSides: ['south', 'west'], doorOffsets: { north: -7, east: -4, south: 3.6, west: 5.2 },
    label: 'GALLERY & VAULT', dressing: 'art_gallery', openAbove: true, dockSide: 'east',
    innerDoors: [{ id: 'gal_door_packing', ...at(13.15, 3.4), baseY: 0, nx: 1, nz: 0, width: 2.4, height: DOOR_H, wallThickness: 0.3, accent: STEEL }],
  }),
  volume('first', GALLERY_FIRST_ID, 'Tideline Art Gallery, first floor', F, S - F, WHITE, {
    doorSide: 'south', doorOffsets: { south: 10 }, label: 'WHITE HALL', dressing: 'art_gallery_first', openAbove: true,
  }),
  volume('second', GALLERY_SECOND_ID, 'Tideline Art Gallery, top floor', S, R - S, WHITE, {
    doorSide: 'west', secondaryDoorSide: 'east', doorOffsets: { west: -3.4, east: -8 }, doorSizes: { west: { width: 2, height: 2.6 } },
    label: 'GREAT HALL', dressing: 'art_gallery_second',
    innerDoors: [{ id: 'gal_door_office', ...at(0, -3.1), baseY: S, nx: 0, nz: 1, width: 2, height: DOOR_H, wallThickness: 0.3, accent: 0x6a4630 }],
  }),
];

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `gal_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
/** A wall along x at z, or along z at x, in pieces with the doorways left out between them */
const wallX = (id: string, z: number, spans: [number, number][], y = 0, height = STOREY, color = WHITE): PropDef[] =>
  spans.map(([a, b], i) => solid(`${id}_${i}`, 'partition', (a + b) / 2, z, b - a, 0.3, height, color, y));
const wallZ = (id: string, x: number, spans: [number, number][], y = 0, height = STOREY, color = WHITE): PropDef[] =>
  spans.map(([a, b], i) => solid(`${id}_${i}`, 'partition', x, (a + b) / 2, 0.3, b - a, height, color, y));
const railX = (id: string, z: number, a: number, b: number, y: number) => solid(id, 'railing', (a + b) / 2, z, b - a, 0.12, 1.1, STEEL, y);
const railZ = (id: string, x: number, a: number, b: number, y: number) => solid(id, 'railing', x, (a + b) / 2, 0.12, b - a, 1.1, STEEL, y);

/** The wall over each doorway inside, drawn by render/galleryInterior.ts: middle, width, height, depth, from DOOR_H up */
export const GALLERY_LINTELS: Record<keyof typeof GALLERY_VOLUMES, { x: number; z: number; w: number; h: number; d: number; y: number; color: number }[]> = (() => {
  const overZ = (x: number, a: number, b: number, y: number, storey: number, color = WHITE) => ({ x, z: (a + b) / 2, w: 0.3, d: b - a, h: storey - DOOR_H, y: y + DOOR_H, color });
  return {
    ground: [overZ(-14.75, 4.6, 6.8, 0, STOREY), overZ(6, 2.2, 4.2, 0, STOREY), overZ(13.15, -5.2, -2.8, 0, STOREY, STEEL), overZ(13.15, 2.2, 4.6, 0, STOREY)],
    first: [overZ(-14.75, 3.4, 5.4, F, STOREY)],
    second: [overZ(-9.35, -2.7, -0.7, S, TOP_STOREY), { x: 0, z: -3.1, w: 2, d: 0.3, h: TOP_STOREY - DOOR_H, y: S + DOOR_H, color: WHITE }],
  };
})();
/** Staff doors: a keycard from the public side, and always open to whoever is leaving. `out` is the way the public side lies */
const staffDoor = (id: string, buildingId: string, label: string, lx: number, lz: number, baseY: number, out: 1 | -1, width: number, more: Partial<SecurityDoorDef> = {}): SecurityDoorDef =>
  ({ id: `gal_door_${id}`, buildingId, label, ...at(lx, lz), baseY, nx: out, nz: 0, width, height: DOOR_H, vault: false, ...more });
const securityDoors: SecurityDoorDef[] = [
  // the red tower's street door leads up the service stair, so it wants the same card (#944)
  { ...staffDoor('tower_street', GALLERY_ID, 'service stair', -20.8, 5.2, 0, 1, 3.6), nx: -1, height: 3 },
  staffDoor('tower', GALLERY_ID, 'service stair', -14.75, 5.7, 0, 1, 2.2),
  staffDoor('wing', GALLERY_ID, 'staff wing', 6, 3.2, 0, -1, 2),
  staffDoor('vault', GALLERY_ID, 'vault door', 13.15, -4, 0, 1, 2.4, { vault: true, card: true }),
  staffDoor('studio', GALLERY_FIRST_ID, 'service stair', -14.75, 4.4, F, 1, 2),
  staffDoor('security', GALLERY_SECOND_ID, 'security room', -9.35, -1.7, S, 1, 2),
];

/** The elevator's cab, in local metres; its doors face south */
const CAB = { x: 4.4, z: -5.2, width: 2.6, depth: 2.2 };
export const GALLERY_ELEVATOR: ElevatorDef = {
  id: 'lift_art_gallery', buildingId: GALLERY_ID, label: 'Tideline Art Gallery', ...at(CAB.x, CAB.z), nx: 0, nz: 1, width: CAB.width, depth: CAB.depth,
  stops: [
    { id: 'ground', label: 'ENTRANCE & COURT', short: 'G', floor: 0, y: 0 },
    { id: 'first', label: 'WHITE HALL', short: '1', floor: 1, y: F },
    { id: 'second', label: 'GREAT HALL', short: '2', floor: 2, y: S },
  ],
};
/** The cab's walls at one stop, and the piers either side of its doors */
const shaft = (id: string, y: number, h: number): PropDef[] => {
  const front = CAB.z + CAB.depth / 2;
  const side = CAB.width / 2 + 0.1;
  const pier = side + 0.1 - 0.8;
  return [
    solid(`${id}_cab_w`, 'partition', CAB.x - side, CAB.z, 0.2, CAB.depth + 0.2, h, STEEL, y),
    solid(`${id}_cab_e`, 'partition', CAB.x + side, CAB.z, 0.2, CAB.depth + 0.2, h, STEEL, y),
    solid(`${id}_cab_n`, 'partition', CAB.x, CAB.z - CAB.depth / 2 - 0.1, CAB.width + 0.4, 0.2, h, STEEL, y),
    solid(`${id}_pier_w`, 'partition', CAB.x - (0.8 + side + 0.1) / 2, front, pier, 0.2, h, STEEL, y),
    solid(`${id}_pier_e`, 'partition', CAB.x + (0.8 + side + 0.1) / 2, front, pier, 0.2, h, STEEL, y),
  ];
};

/** Crates in store under the tower stair: x, z, width, depth, height. render/galleryInterior.ts battens and stencils them. */
export const GALLERY_UNDERSTAIR: readonly [number, number, number, number, number][] = [
  [-15.85, -1.35, 1.6, 1.25, 1.5], [-15.85, -0.2, 1.4, 1.05, 1.05],
  [-17.75, -1.2, 1.6, 1.5, 1.75], [-17.8, 0.3, 1.45, 1.55, 1.25], [-17.7, 1.97, 1.55, 1.81, 1.6],
];

const ground: PropDef[] = [
  ...shaft('g', 0, STOREY),
  // the tower's stair hall | the shop and court: a keycard door
  ...wallZ('g_tower', -14.75, [[-7.64, 4.6], [6.8, 7.64]]),
  // the court | the staff wing: a keycard door into the packing room
  ...wallZ('g_wing', 6, [[-7.64, 2.2], [4.2, 7.64]]),
  // the vault's own walls, its door on the straight line to the van bay
  ...wallX('g_vault_s', -0.5, [[6.15, 13.3]], 0, STOREY, STEEL),
  ...wallZ('g_vault_e', 13.15, [[-7.64, -5.2], [-2.8, -0.65]], 0, STOREY, STEEL),
  ...wallZ('g_packing_e', 13.15, [[-0.35, 2.2], [4.6, 7.64]]),
  // the shop's desk and shelves, and sculpture on plinths in the court (cover)
  // stores under the tower stair, so nobody walks beneath the flights (#944)
  ...GALLERY_UNDERSTAIR.map(([x, z, w, d, h], i) => solid(`understair_${i}`, 'crate', x, z, w, d, h, 0x9a7448)),
  solid('reception', 'counter', -11, -3.6, 1.1, 3.6, 1.1, OAK),
  solid('shop_shelf_n', 'partition', -13.9, -3, 0.7, 5, 2.1, OAK),
  solid('shop_table', 'counter', -11.4, 1.6, 2.4, 1.2, 0.95, OAK),
  solid('plinth_court_0', 'counter', -3.6, -4.4, 1.6, 1.6, 0.9, WHITE),
  solid('plinth_court_1', 'counter', -3.2, 1.2, 1.4, 1.4, 1.1, WHITE),
  solid('plinth_court_2', 'counter', 0.6, -5.4, 1.2, 1.2, 1.1, WHITE),
  // packing room, vault racks, loading room
  solid('packing_bench', 'table', 9.6, 6.6, 4.6, 1.2, 0.95, 0x7a5a3c),
  solid('packing_table', 'table', 9.8, 0.9, 2.6, 1, 0.95, 0x7a5a3c),
  solid('vault_rack_n', 'partition', 9.6, -7.1, 5.6, 0.8, 2.6, STEEL),
  solid('vault_rack_w', 'partition', 6.45, -3.7, 0.3, 5.2, 3.1, STEEL),
  solid('vault_plinth', 'counter', 9.6, -1.5, 1.4, 1, 0.95, WHITE),
  solid('crates_loading_0', 'crate', 16.6, 6.4, 2.2, 1.8, 1.9, 0x9a7448),
  solid('crates_loading_1', 'crate', 19.6, 1.6, 1.6, 2.4, 1.5, 0x9a7448),
  solid('crates_loading_2', 'crate', 16.4, -0.6, 1.4, 1.1, 1.2, 0x9a7448),
];

const first: PropDef[] = [
  ...shaft('f', F, STOREY),
  // the tower's stair | the balcony: a keycard door; it opens on to the studio, which is staff too
  ...wallZ('f_tower', -14.75, [[-6.64, 3.4], [5.4, 10.45]], F),
  ...wallX('f_studio_n', 10.3, [[-14.6, 4.65]], F),
  ...wallZ('f_neon_w', 4.5, [[7.35, 7.7], [10.15, 11.6], [13.6, 14.64]], F),
  ...wallX('f_neon_n', 7.5, [[4.65, 14], [17, 24.64]], F),
  ...wallZ('f_white_w', 7, [[-6.64, -1.7], [1.7, 7.35]], F),
  // the atrium's balcony
  railX('f_rail_n', -2.06, -9, 2.5, F), railZ('f_rail_e', 2.56, -2, 6.9, F), railZ('f_rail_w', -9.06, -2, 4.2, F), railX('f_rail_s', 6.96, -9, 2.5, F),
  // the tower stair's well
  // solid behind the tower stair: a strip of floor here had no way out
  solid('f_well_n', 'partition', -16.77, -5.45, 3.74, 2.38, STOREY, WHITE, F),
  // white hall: two free-standing walls and a bench (cover)
  solid('f_panel_0', 'partition', 12.6, -3.2, 0.35, 4, 3.2, WHITE, F),
  solid('f_panel_1', 'partition', 18, 2.6, 0.35, 4, 3.2, WHITE, F),
  solid('f_bench', 'counter', 15.4, -3.4, 0.8, 2.6, 0.55, CHARCOAL, F),
  // neon room: baffles to slip between
  solid('f_baffle_0', 'partition', 9, 10.6, 0.3, 2.8, 2.8, 0x23252b, F),
  solid('f_baffle_1', 'partition', 18.6, 12.8, 0.3, 3.4, 2.8, 0x23252b, F),
  solid('f_baffle_2', 'partition', 21.6, 9.4, 0.3, 3.2, 2.8, 0x23252b, F),
  // restoration studio
  solid('f_easel_table', 'table', -6.5, 13.4, 4, 1.4, 0.95, 0x7a5a3c, F),
  solid('f_solvent_bench', 'table', 0.4, 13.9, 3.4, 1, 0.95, 0x7a5a3c, F),
  solid('f_plan_chest', 'counter', -15.5, 13.8, 2.6, 1.2, 1.05, STEEL, F),
  // the canal balcony
  railX('f_canal_s', 17.82, 10, 16, F), railZ('f_canal_w', 10.06, 15, 17.9, F), railZ('f_canal_e', 15.94, 15, 17.9, F),
];

const second: PropDef[] = [
  ...shaft('s', S, TOP_STOREY),
  // security room | balcony: a keycard door
  ...wallZ('s_security_e', -9.35, [[-8.64, -2.7], [-0.7, 5.9]], S, TOP_STOREY),
  ...wallX('s_security_s', 5.9, [[-13.64, -9.2]], S, TOP_STOREY),
  // the director's office
  ...wallX('s_office_s', -3.1, [[-9.2, -1], [1, 2.7]], S, TOP_STOREY),
  ...wallZ('s_office_e', 2.75, [[-8.64, -2.95]], S, TOP_STOREY),
  // the great hall: a wide way in, and a staff passage at its west end
  ...wallX('s_hall_n', 10.6, [[-11.6, 2], [5.5, 9.64]], S, TOP_STOREY),
  // round the atrium, and round the stair's well
  railX('s_rail_n', -1.06, -7, 2.5, S), railX('s_rail_s', 5.06, -7, 2.5, S), railZ('s_rail_w', -7.06, -1, 5, S), railZ('s_rail_e', 2.56, -1, 5, S),
  railX('s_stair_n', 7.44, -10, 0, S), railX('s_stair_s', 9.96, -10, 0, S), railZ('s_stair_w', -10.06, 7.5, 9.9, S),
  solid('s_console', 'counter', -13, -4, 1, 4.2, 0.95, STEEL, S),
  solid('s_lockers', 'partition', -10.6, 0.8, 1.6, 0.6, 2, STEEL, S),
  solid('s_desk', 'table', -4.4, -6, 2.8, 1.3, 0.8, 0x4e3426, S),
  solid('s_bookcase', 'counter', -0.6, -8.2, 4, 0.6, 2.2, 0x4e3426, S),
  // the great hall: free walls for the big canvases, a centre plinth, benches
  solid('s_panel_0', 'partition', -6.5, 15.4, 5, 0.4, 3.4, WHITE, S),
  solid('s_panel_1', 'partition', 0.4, 19.4, 5, 0.4, 3.4, WHITE, S),
  solid('s_plinth', 'counter', -4.4, 20.6, 1.8, 1.8, 0.9, WHITE, S),
  solid('s_bench_0', 'counter', 6.6, 16.4, 0.8, 2.8, 0.55, CHARCOAL, S),
  solid('s_bench_1', 'counter', -9.6, 19.6, 0.8, 2.8, 0.55, CHARCOAL, S),
];

const outside: PropDef[] = [
  // the rails at the tower stair's well on the terrace
  railX('t_well_s', 2.86, -16.8, -14.9, S), railX('t_well_n', -4.26, -18.64, -14.9, S),
  // the roof: rails where the last flight lands
  railX('r_landing_n', 13.06, -17.1, -14, R), railX('r_landing_s', 14.94, -18.7, -14, R), railZ('r_landing_w', -18.64, 13, 15, R),
  solid('r_unit', 'crate', 0, 5, 2.6, 2, 1.4, 0xc4c9c6, R),
  // the quay: its face down into the water, so no boat slides under it, and a rail with a gap at the pontoon
  solid('q_face_s', 'partition', -3.5, 17.35, 41, 0.3, 1.86, CONCRETE, QUAY_Y - 1.86),
  railX('q_rail_s', 17.2, -24, 17, QUAY_Y), railZ('q_rail_w', -23.9, 8.6, 17.3, QUAY_Y),
  railZ('q_rail_pontoon', 16.94, 14.5, 17.3, QUAY_Y),
];

const slab = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number, thickness = FLOOR, color: number = WARM): DeckSlabDef => ({
  id: `gal_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
type Rect = [x0: number, x1: number, z0: number, z1: number];
/** A floor with wells cut out of it, in strips from north to south */
const floorWith = (id: string, label: string, [x0, x1, z0, z1]: Rect, wells: Rect[], topY: number): DeckSlabDef[] => {
  const cuts = [...new Set([z0, z1, ...wells.flatMap((w) => [w[2], w[3]])])].sort((a, b) => a - b);
  return cuts.slice(1).flatMap((to, i) => {
    const from = cuts[i];
    const open = wells.filter((w) => w[2] < to && w[3] > from).sort((a, b) => a[0] - b[0]);
    const edges = [x0, ...open.flatMap((w) => [w[0], w[1]]), x1];
    return edges.flatMap((a, k) => k % 2 || edges[k + 1] <= a ? [] : [slab(`${id}_${i}_${k / 2}`, label, a, edges[k + 1], from, to, topY)]);
  });
};
const TOWER_WELL: Rect = [-18.64, -14.9, -4.2, 2.8];
const STAIR_WELL: Rect = [-10, 0, 7.5, 9.9];
const HATCH: Rect = [5.5, 8.5, 1.8, 4.6];
const ATRIUM: Record<'first' | 'second', Rect> = { first: [-9, 2.5, -2, 6.9], second: [-7, 2.5, -1, 5] };
/** The holes in each floor: x from and to, z from and to, in local metres */
export const GALLERY_WELLS: Record<'first' | 'second' | 'roof', Rect[]> = {
  first: [TOWER_WELL, ATRIUM.first], second: [TOWER_WELL, ATRIUM.second, STAIR_WELL], roof: [HATCH],
};
const decks: DeckSlabDef[] = [
  ...floorWith('first', 'Gallery first floor', [-19, 25, -7, 15], GALLERY_WELLS.first, F),
  ...floorWith('second', 'Gallery top floor', [-19, 25, -7, 15], GALLERY_WELLS.second, S),
  slab('second_north', 'Gallery top floor', -14, 10, -9, -7, S),
  slab('second_overhang', 'Gallery great hall', -14, 10, 15, 25, S),
  ...floorWith('roof', 'Gallery roof', [-14, 10, -9, 25], GALLERY_WELLS.roof, R),
  slab('roof_landing', 'Gallery roof stair', -18.7, -14, 13, 15, R, 0.25, BRONZE),
  slab('turn_low', 'Gallery tower stair', -18.64, -14.9, -4.2, -2, TURN, 0.2, BRONZE),
  slab('turn_high', 'Gallery tower stair', -18.64, -14.9, -4.2, -2, F + TURN, 0.2, BRONZE),
  slab('canal_balcony', 'Gallery canal balcony', 10, 16, 15, 17.9, F),
  slab('quay_link', 'Gallery quay', -24, -21, 3, 17.5, QUAY_Y, 0.4, CONCRETE),
  slab('quay_west', 'Gallery quay', -21, 17, 8, 17.5, QUAY_Y, 0.4, CONCRETE),
  slab('quay_east', 'Gallery quay', 17, 23, 8, 14.5, QUAY_Y, 0.4, CONCRETE),
  slab('pontoon', 'Gallery pontoon', 17, 23, 14.5, 17.5, PONTOON_Y, 0.3, 0xb8a286),
];

const stair = (id: string, name: string, lx: number, lz: number, width: number, length: number, baseY: number, topY: number,
  dirX: number, dirZ: number, color: number, more: Partial<RampDef> = {}): RampDef => ({
  id: `gal_${id}`, name, category: 'return', ...at(lx, lz), width, length, baseY, topY, dirX, dirZ, solidBase: false, stairs: true,
  color, stripeColor: OAK, approachClearance: 1.9, ...more,
});
const ramps: RampDef[] = [
  stair('grand_stair', 'Gallery grand stair', -4, 5.6, 2.6, 10, 0, F, -1, 0, WHITE, { solidBase: true }),
  stair('second_stair', 'Gallery hall stair', -5, 8.7, 2.4, 10, F, S, 1, 0, WHITE),
  ...[0, F].flatMap((y, i) => [
    stair(`tower_${i}_up`, 'Gallery tower stair', -15.85, 0.4, 1.7, 4.8, y, y + TURN, 0, -1, BRONZE),
    stair(`tower_${i}_on`, 'Gallery tower stair', -17.75, 0.4, 1.7, 4.8, y + TURN, y + F, 0, 1, BRONZE),
  ]),
  stair('roof_stair', 'Gallery roof stair', -17.9, 8.5, 1.6, 9, S, R, 0, 1, BRONZE, { solidBase: true }),
];

const pillars: PillarDef[] = [
  ...[-11, 7].map((lx, i): PillarDef => ({ id: `gal_quay_post_${i}`, ...at(lx, 16), baseY: QUAY_Y, topY: S - FLOOR, width: 0.9, depth: 0.9, color: 0x2b2e33 })),
  ...[[-9.3, -2.4], [2.9, -2.4]].map(([lx, lz], i): PillarDef => ({ id: `gal_court_post_${i}`, ...at(lx, lz), baseY: 0, topY: F - FLOOR, width: 0.5, depth: 0.5, color: WHITE })),
];

/** How far out the great hall's shell stands on the terrace at a given z: the outline in art/baku/gallery.js */
const hallFace = (side: 'west' | 'east', lz: number) => {
  const [reach, n] = lz < 8 ? [19.8, 5] : [23.8, 3];
  const half = 14.2 * (1 - (Math.abs(lz - 8) / reach) ** n) ** (1 / n);
  return side === 'west' ? -2 - half - 0.1 : -2 + half + 0.35;
};
interface ShellSolid { name: string; x: number; z: number; w: number; d: number; y0: number; y1: number }
const block = (name: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): ShellSolid =>
  ({ name, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y0, y1 });
/** Middles of the roof lights over the great hall, north to south */
const ROOF_LIGHTS = [8.4, 11.6, 16.4, 19.4, 22.4];
/**
 * What the drawn shell needs people and cars to bump into. Never drawn itself (addRoomSolids). The space between the
 * straight walls and the curved shell is filled, and the doors are left open as deep ways through it.
 */
export const SHELL_SOLIDS: ShellSolid[] = [
  // round the ground floor
  block('north_w', -20.6, -8.9, -8.9, -8, 0, F), block('north_e', -5.1, 20.6, -8.9, -8, 0, F),
  block('south_w', -20.6, 1.7, 8, 8.9, QUAY_Y, F), block('south_e', 5.5, 20.6, 8, 8.9, QUAY_Y, F),
  block('west_n', -22.35, -21, -7.6, 3.3, 0, F), block('west_s', -22.35, -21, 7.1, 7.6, QUAY_Y, F),
  block('east_n', 21, 22.35, -7.6, -5.9, 0, F), block('east_s', 21, 22.35, -2.1, 7.6, 0, F),
  // round the great hall on the terrace, in 1 m steps
  ...(['west', 'east'] as const).flatMap((side) => {
    const door: [number, number] = side === 'west' ? [3.6, 5.6] : [-1.8, 1.8];
    const cuts = [...new Set([...Array.from({ length: 23 }, (_, i) => i - 7), ...door])].sort((a, b) => a - b);
    return cuts.slice(1).flatMap((z1, i) => {
      const z0 = cuts[i], face = hallFace(side, (z0 + z1) / 2);
      if (z0 >= door[0] && z1 <= door[1]) return [];
      // the drum stands here instead
      if (side === 'west' && z0 < 3.6) return [];
      return [side === 'west' ? block(`hall_w_${i}`, face, -14, z0, z1, S, R) : block(`hall_e_${i}`, 10, face, z0, z1, S, R)];
    });
  }),
  // stone between the roof stair and the hall, higher than anyone can jump from the step beside it, and under its landing
  block('stair_side', -17.05, -16.1, 6, 13, S, R + 1.7),
  block('stair_landing', -18.7, -16.1, 13, 15, S, R - 0.25),
  // beside the canal balcony's door
  block('canal_door_w', 10, 11.2, 15, 17.4, F, F + 3.2), block('canal_door_e', 14.8, 16, 15, 17.4, F, F + 3.2),
  // the drum round the tower stair, open to the south where the stair comes out
  block('drum_w', -19, -18.7, -4.4, 2.4, S, 20), block('drum_n', -19.4, -14, -5.8, -4.4, S, 20), block('drum_e', -14.9, -14, -4.4, 2.8, S, 20),
  // parapets: the terrace, then the roof with a gap where the last flight lands
  block('terrace_w', -19, -18.7, 2.8, 15, S, S + 1.1), block('terrace_e', 24.7, 25, -7, 15, S, S + 1.1),
  block('terrace_nw', -18.7, -14, -7, -6.7, S, S + 1.1), block('terrace_ne', 10, 24.7, -7, -6.7, S, S + 1.1),
  block('terrace_sw', -18.7, -14, 14.7, 15, S, S + 1.1), block('terrace_se', 10, 24.7, 14.7, 15, S, S + 1.1),
  block('roof_n', -14, 10, -9, -8.7, R, R + 1.1), block('roof_s', -14, 10, 24.7, 25, R, R + 1.1), block('roof_e', 9.7, 10, -8.7, 24.7, R, R + 1.1),
  block('roof_wn', -14, -13.7, -8.7, 13, R, R + 1.1), block('roof_ws', -14, -13.7, 15, 24.7, R, R + 1.1),
  ...ROOF_LIGHTS.map((z, i) => block(`roof_light_${i}`, -10.4, 6.4, z - 1.2, z + 1.2, R, R + 1.3)),
  // the bronze on the quay
  block('sculpture', 9.3, 11.7, 11.8, 14.2, QUAY_Y, 1.2),
];

/** Furniture drawn by render/galleryInterior.ts, solid here */
const piece = (name: string, x: number, z: number, w: number, d: number, y0: number, height: number): ShellSolid => ({ name, x, z, w, d, y0, y1: y0 + height });
export const GALLERY_FURNITURE: ShellSolid[] = [
  // director's office: sofa, low table, visitors' chairs, credenza, globe, drafting table, safe, plant
  piece('sofa', -8.65, -5.9, 1, 3, S, 0.85), piece('low_table', -7.35, -5.9, 0.8, 1.5, S, 0.55),
  piece('visitor_w', -5.95, -4.78, 0.8, 0.8, S, 0.9), piece('visitor_e', -2.85, -4.78, 0.8, 0.8, S, 0.9),
  piece('credenza', -4.4, -8.3, 2.6, 0.6, S, 1.05), piece('globe', 2.05, -3.85, 0.75, 0.75, S, 1.3),
  piece('drafting', 2.05, -5.9, 0.9, 1.6, S, 1.1), piece('safe', 2, -8.05, 1, 0.9, S, 1.4), piece('plant', -8.8, -3.7, 0.6, 0.6, S, 1.6),
  // vault: a picture screen pulled out of the rack, flat files, a strongroom safe, a crate being packed
  piece('screen', 8.2, -5.7, 0.16, 2, 0, 2.9), piece('files', 7.3, -1, 1.9, 0.62, 0, 1.4), piece('safe_vault', 11.8, -1.2, 2.1, 1, 0, 2.1), piece('packing', 12.45, -6.05, 0.9, 0.9, 0, 0.9),
];

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route.
const west = [p3(-23, -16), p3(-23, 2)];
const yard = [p3(24.5, -16), p3(24.5, -4)];
const towerStorey = (y: number) => [p3(-15.85, 3.4, y), p3(-15.85, 2.8, y), p3(-15.85, -2, y + TURN), p3(-15.85, -3.1, y + TURN),
  p3(-17.75, -3.1, y + TURN), p3(-17.75, -2, y + TURN), p3(-17.75, 2.8, y + F), p3(-17.75, 3.4, y + F)];
const roofPath = [...west, p3(-23, 5.2), p3(-19.4, 5.2), p3(-15.85, 5), ...towerStorey(0), ...towerStorey(F),
  p3(-17.9, 4, S), p3(-17.9, 13, R), p3(-17.9, 14, R), p3(-12, 14, R), p3(-11.5, 1, R)];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
export const GALLERY_SITE: Site = {
  id: GALLERY_ID, district: DISTRICT, tierHint: 'full_interior',
  nodes: {
    front_entry: node(-7, -8, 0, 0, { roadNodeId: ROAD, via: [p3(-7, -16)] }),
    back_entry: node(21, -4, W, 0, { roadNodeId: ROAD, via: yard }),
    side_entry: node(3.6, 8, N, 0, { roadNodeId: ROAD, via: [...west, p3(-23, 9.5), p3(3.6, 9.5)] }),
    tower_entry: node(-21, 5.2, E, 0, { roadNodeId: ROAD, via: [...west, p3(-23, 5.2)] }),
    roof_entry: node(4.6, 1, E, R, { roadNodeId: ROAD, via: roofPath }),
    getaway: node(24.5, -4, N, 0, { roadNodeId: ROAD, via: [yard[0]] }),
    breach: node(13.15, -4, W),
    vault: node(9.5, -4, E, 0, { roadNodeId: ROAD, via: yard }),
    counter: node(-9.8, -3.6, W),
    security_office: node(-11.6, -4, W, S),
    curator_office: node(-4.4, -4.6, N, S),
    mezzanine: node(-11.8, 0, E, F, { roadNodeId: ROAD, via: [p3(-7, -16), p3(-7, -1), p3(2.2, 0), p3(2.2, 5.6), p3(1, 5.6),
      p3(-9, 5.6, F), p3(-11.8, 5.6, F)] }),
    keycard_hall: node(6, 3.2, E),
    keycard_offices: node(-9.35, -1.7, W, S),
    skylight: node(7, 3.2, 0, R),
    quay_mooring: node(20, 20, W, -1.75),
    // the ways that shut when it goes loud (#860); each room keeps another way out
    shutter_0: node(7, 0, E, F),
    shutter_1: node(4.5, 8.92, E, F),
    shutter_2: node(3.75, 10.6, 0, S),
    shutter_3: node(20.82, -4, E),
    // where the pictures hang, facing out from the wall
    painting_0: node(16, -6.6, 0, F),
    painting_1: node(21.5, -6.6, 0, F),
    painting_2: node(24.6, 0, W, F),
    painting_3: node(12.4, -3.2, W, F),
    painting_4: node(18.2, 2.6, E, F),
    painting_5: node(-6.5, 15.2, N, S),
    painting_6: node(0.4, 19.2, N, S),
    painting_7: node(-2, 24.6, N, S),
    painting_8: node(9.6, 21, W, S),
    painting_9: node(-13.6, 16, E, S),
    guard_hall: node(-7, -1, E),
    guard_corridor: node(15.5, 3.4, W),
    guard_white_hall: node(15.5, 0.4, W, F),
    guard_great_hall: node(3.75, 14, 0, S),
    camera_hall: node(-14.3, 7.3, Math.PI * 0.75, 3.6),
    camera_keycard: node(5.6, 7.3, Math.PI * -0.75, 3.4),
    camera_corridor: node(20.3, 7.3, Math.PI * -0.85, 3.4),
    camera_vault_door: node(13.6, -7.3, Math.PI * 0.2, 3.4),
    camera_vault: node(10.8, -7.3, 0.25, 3.4), // over the racks: the safe fills the corner by the door
    camera_harbor_door: node(5.6, 4.6, Math.PI * -0.3, 3.4),
    camera_white_hall: node(24.3, -6.3, Math.PI * -0.25, F + 3.6),
    camera_neon: node(24.3, 14.3, Math.PI * -0.75, F + 3.2),
    camera_great_hall: node(9.3, 11.1, Math.PI * -0.2, S + 3.6),
  },
};

export function addArtGallery(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  const high = decks.filter(({ topY }) => topY >= S);
  return {
    ...city,
    buildings: [...city.buildings, ...buildings],
    sites: [...city.sites, GALLERY_SITE],
    placements: {
      ...city.placements,
      gallery_counter: { siteId: GALLERY_ID, nodeId: 'counter' },
      gallery_vault: { siteId: GALLERY_ID, nodeId: 'vault' },
      gallery_getaway: { siteId: GALLERY_ID, nodeId: 'getaway' },
      gallery_roof_entry: { siteId: GALLERY_ID, nodeId: 'roof_entry' },
    },
    props: [...city.props, ...ground, ...first, ...second, ...outside],
    decks: [...city.decks, ...decks],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars, ...pillars],
    securityDoors: [...(city.securityDoors ?? []), ...securityDoors],
    elevators: [...(city.elevators ?? []), GALLERY_ELEVATOR],
    gpsExits: { ...city.gpsExits, ...Object.fromEntries(high.map(({ id }) => [id, { roadNodeId: ROAD, via: descend }])) },
  };
}

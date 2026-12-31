import type { Site } from './sites';
import type { CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef, RoadGraphNode } from './types';
import type { SolidBox } from '../sim/math';

/**
 * The Ring Street building site (#643): an unfinished concrete frame, a tower crane and a stunt kicker on the block
 * between Casting Street and West Harbor Ave. Everything a car or a person can touch is laid out here, in world metres;
 * `render/constructionSiteArt.ts` draws the Blender model of each piece on the same spot.
 *
 * The jump runs west to east along `JUMP_Z`: in over the Casting Street kerb, off the kicker, over the open yard, and
 * down on the podium, whose haul ramp leads out to West Harbor Ave. A car that falls short comes down in the yard, or
 * rolls on under the podium, which has no walls.
 */
const ID = 'ring_street_works';
export const WORKS_ID = ID;
const DISTRICT = 'Ring Street Works';
const CONCRETE = 0xa9a297;
/** Where the fence stands, just inside the pavements */
export const FENCE = { x0: -245.1, x1: -131.9, z0: -120.35, z1: -56.9 };
/** Kept free of anything on the ground: the tunnel ramp will be dug here, inside the frame between two rows of columns, going down to the east */
export const PORTAL = { x0: -206, x1: -165, z0: -77, z1: -69.4 };

/* ---------------- the frame ---------------- */
export const FLOOR = 3.6;
export const SLAB = 0.35;
/** How far a floor's edge beam hangs below its top */
export const BEAM = 0.62;
export const FRAME = { x0: -199, x1: -162.2, z0: -77.4, z1: -60 };
/** Where the open top floor stops, partway along the frame */
export const TOP_X = -177.2;
const JUMP_Z = -84.5;
export const PODIUM = { x0: FRAME.x0, x1: FRAME.x1, z0: -91.6, z1: FRAME.z0 };
export const COLUMN = 0.7;
export const COLUMN_X = [0, 1, 2, 3, 4, 5].map((i) => FRAME.x0 + 0.45 + i * 7.18);
export const COLUMN_Z = [PODIUM.z0 + 0.45, FRAME.z0, -69, FRAME.z1 - 0.45];

const mid = (a: number, b: number) => (a + b) / 2;
const slab = (id: string, label: string, x0: number, x1: number, z0: number, z1: number, topY: number): DeckSlabDef =>
  ({ id: `${ID}_${id}`, label, x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0, topY, thickness: SLAB, color: CONCRETE });

/** Scaffold stairs up the east face: a flight, a landing, a flight, a landing */
const STAIR = { x: FRAME.x1 + 1.05, w: 1.9, run: 5.8, foot: -60.8, landing: 1.7 };
const stairTop = STAIR.foot - STAIR.run;
const secondFoot = stairTop - STAIR.landing;
const secondTop = secondFoot - STAIR.run;
export const decks: DeckSlabDef[] = [
  slab('podium', 'Ring Street Podium', PODIUM.x0, PODIUM.x1, PODIUM.z0, PODIUM.z1, FLOOR),
  slab('floor_1', 'Ring Street First Floor', FRAME.x0, FRAME.x1, FRAME.z0, FRAME.z1, FLOOR),
  slab('floor_2', 'Ring Street Second Floor', FRAME.x0, FRAME.x1, FRAME.z0 - 0.4, FRAME.z1, FLOOR * 2),
  slab('floor_3', 'Ring Street Top Floor', FRAME.x0, TOP_X, FRAME.z0 - 0.4, FRAME.z1, FLOOR * 3),
  slab('landing_1', 'Scaffold Landing', FRAME.x1, STAIR.x + STAIR.w / 2, secondFoot, stairTop, FLOOR),
  slab('landing_2', 'Scaffold Landing', FRAME.x1, STAIR.x + STAIR.w / 2, secondTop - STAIR.landing, secondTop, FLOOR * 2),
];
const pillars: PillarDef[] = [1, 2, 3].flatMap((floor) => COLUMN_Z.flatMap((z, row) => COLUMN_X.flatMap((x, i): PillarDef[] =>
  (floor > 1 && row === 0) || (floor === 3 && x > TOP_X) ? [] : [{
    id: `${ID}_column_${floor}_${row}_${i}`, x, z, baseY: (floor - 1) * FLOOR, topY: floor * FLOOR - SLAB,
    width: COLUMN, depth: COLUMN, color: CONCRETE,
  }])));

/* ---------------- ramps and stairs ---------------- */
const stair = (id: string, x: number, z: number, length: number, baseY: number, dirX: number, dirZ: number): RampDef => ({
  id: `${ID}_${id}`, name: 'Scaffold Stair', category: 'return', x, z, baseY, topY: baseY + FLOOR, length, width: STAIR.w,
  dirX, dirZ, solidBase: true, stairs: true, color: 0x8f8a7c, stripeColor: 0xd9b23c, approachClearance: 1.4,
});
export const KICKER: RampDef = {
  id: `${ID}_kicker`, build: 'dirt', name: 'Ring Street Kicker', category: 'stunt', x: -225.5, z: JUMP_Z, baseY: 0, topY: 1.95, length: 12, width: 6.5,
  dirX: 1, dirZ: 0, solidBase: true, color: 0xb9b4a6, stripeColor: 0xd9a13c, landingTargetId: `${ID}_podium`, approachClearance: 11,
};
export const HAUL_RAMP: RampDef = {
  id: `${ID}_haul_ramp`, build: 'dirt', name: 'Ring Street Haul Ramp', category: 'return', x: PODIUM.x1 + 8, z: JUMP_Z, baseY: 0, topY: FLOOR, length: 16, width: 8,
  dirX: -1, dirZ: 0, solidBase: true, color: CONCRETE, stripeColor: 0xd9b23c, landingTargetId: `${ID}_podium`, approachClearance: 9,
};
export const stairs: RampDef[] = [
  stair('stair_1', STAIR.x, STAIR.foot - STAIR.run / 2, STAIR.run, 0, 0, -1),
  stair('stair_2', STAIR.x, secondFoot - STAIR.run / 2, STAIR.run, FLOOR, 0, -1),
  stair('stair_3', TOP_X + 3.25, -73.2, 6.5, FLOOR * 2, -1, 0),
];

/* ---------------- things standing about ---------------- */
export type WorksModel = 'tank' | 'pipes' | 'culverts' | 'slabs' | 'cabin' | 'drum' | 'mixer' | 'loo' | 'skip' | 'heap' | 'floodlight' | 'barrier'
  | 'blocks' | 'timber' | 'rebar' | 'digger' | 'crane_base' | 'stub' | 'formwork' | 'jersey' | 'fuel' | 'cabins' | 'silo' | 'truss' | 'flag' | 'tower' | 'panels' | 'board_l' | 'board_r';
/** What each model blocks: along its length, up, and across. A heap's skirt of loose sand is left open. */
const SIZE: Record<WorksModel, [number, number, number]> = {
  tank: [8.2, 3.2, 3], pipes: [8, 1.5, 2.7], culverts: [5, 2.7, 3.3], slabs: [4.2, 1.9, 2.4], cabin: [7.2, 2.9, 2.7], drum: [1.7, 1.7, 1.1],
  mixer: [2, 1.6, 1.2], loo: [1.2, 2.4, 1.2], skip: [3.6, 1.35, 1.9], heap: [5, 1.5, 4.2], floodlight: [1.1, 7.6, 1.1], barrier: [2.4, 1, 0.5],
  blocks: [1.3, 1.25, 1.1], timber: [3, 0.9, 1.3], rebar: [6, 0.55, 1.1], digger: [6.4, 2.9, 2.5], crane_base: [5.2, 1.1, 5.2],
  stub: [COLUMN, 1.7, COLUMN], formwork: [7.18, 2.4, 0.2], jersey: [3, 0.82, 0.6], fuel: [2.2, 1.7, 1.3], cabins: [7.2, 5.7, 2.7], silo: [2.6, 8.4, 2.6], truss: [8, 2.35, 1.8], flag: [0.3, 5, 0.3],
  tower: [2.6, 7.4, 2.6], panels: [4, 3, 1.5], board_l: [2.3, 3.9, 2.3], board_r: [2.3, 3.9, 2.3],
};
export interface WorksPiece { id: string; model: WorksModel; x: number; z: number; y: number; /** quarter turns to the left */ turn: number }
let made = 0;
const at = (model: WorksModel, x: number, z: number, turn = 0, y = 0): WorksPiece => ({ id: `${ID}_${model}_${made++}`, model, x, z, y, turn });
export const CRANE = { x: -186, z: -99.4, mast: 52, reach: 45, tail: 13.5 };
/** The lamp mast that lights the top floor */
export const TOP_LAMP = { x: -188, z: -70.4 };
/** Offcuts, sacks and rubble along the inside of the fence: x, z, turn. Low enough to step and drive over. */
export const LITTER: [number, number, number][] = [[-243.4, -106.2, 0.3], [-240.2, -97.7, 1.2], [-243.9, -70, 0.9], [-233, -72, 0.2], [-242, -58.6, 0.1], [-236, -58.6, 2.2], [-224.4, -58.6, 1.1], [-219.6, -58.6, 0.4],
  [-213.4, -58.6, 2.7], [-201.4, -58.6, 1.8], [-227, -72.2, 0.5], [-214.6, -72.6, 1.6], [-232, -106, 0.2], [-204, -66.6, 2.4], [-160, -58.6, 0.2], [-134, -58.6, 1.3], [-131, -95, 0.6], [-176, -95.4, 2]];
export const pieces: WorksPiece[] = [
  at('crane_base', CRANE.x, CRANE.z),
  // the corner by Foundry Street, seen first from the road
  at('tank', -238.4, -64.6), at('tank', -238.4, -60.6), at('pipes', -238.6, -69.4), at('heap', -227, -60.4), at('pipes', -229, -69.4),
  at('panels', -243.6, -64, -1), at('tower', -231.6, -58.5),
  // precast stacks and the steel and formwork yard, clear of the straight way from the jump gate to the tunnel ramp
  at('slabs', -231.4, -66), at('slabs', -223.6, -66.4), at('slabs', -210.6, -67.4), at('truss', -217.4, -69.6), at('truss', -217.4, -66.6), at('silo', -221.4, -63.4), at('mixer', -218, -62.6), at('blocks', -223.8, -58.8),
  at('blocks', -215.4, -59), at('blocks', -213.6, -59), at('blocks', -215.4, -60.8), at('timber', -206.4, -66), at('timber', -206.4, -63.6), at('drum', -210.6, -62.4), at('drum', -208, -61.6), at('cabins', -206.8, -58.4),
  // painted boards either side of the jump gate, turned to the traffic
  at('board_l', -243.3, -73.1, -1.5), at('board_r', -243.3, -99.6, -0.5),
  // flags at the kicker's four corners, to be seen from the street
  ...[-1, 1].flatMap((side) => [KICKER.x - 5, KICKER.x + 5.8].map((x) => at('flag', x, JUMP_Z + side * (KICKER.width / 2 + 0.75)))),
  // barriers down both sides of the run-up point the way to the kicker
  ...[-242.6, -239.4, -236.2].flatMap((x) => [at('jersey', x, -75.4), at('jersey', x, -93.6)]),
  // the yard office and stores, north of the run-up
  at('cabins', -228.6, -103.4), at('cabin', -236.2, -103.4), at('loo', -224.1, -103.4), at('loo', -222.6, -103.4), at('fuel', -234.4, -99.6), at('tower', -243, -104.3), at('timber', -238.6, -96.4),
  at('digger', -225.4, -97.6), at('heap', -219, -101.4), at('culverts', -239, -99.6), at('drum', -232, -96), at('skip', -242.6, -95.9),
  // between the crane and the haul ramp
  at('pipes', -173.5, -98.4), at('culverts', -164.6, -98.6), at('digger', -153.6, -98.2), at('heap', -142.6, -97.6), at('rebar', -196.4, -100.6), at('blocks', -180.4, -97.6), at('blocks', -180.4, -99.4),
  // long stores along the north fence
  at('pipes', -200, -117.6), at('rebar', -190.6, -118.4), at('rebar', -190.6, -116.4), at('blocks', -183.6, -118), at('blocks', -181.8, -118), at('timber', -177.6, -117.8), at('drum', -173.6, -117.8), at('heap', -166, -116.6), at('slabs', -157, -117.8),
  // stores in the dry under the frame, clear of the ramp down
  at('timber', -194.6, -64.6), at('rebar', -187.8, -64.4), at('slabs', -180.6, -64.8), at('mixer', -173, -65), at('blocks', -168.4, -64.6), at('blocks', -166.6, -64.6),
  // the south yard, inside the Midtown Cross gate
  at('tank', -135.6, -70.4, 1), at('heap', -137.6, -61.8), at('slabs', -157.6, -67.6, 1), at('skip', -140.6, -74.6, 1), at('mixer', -141.4, -66.6),
  at('drum', -134.4, -99, 1), at('drum', -134.4, -101.2, 1), at('timber', -158.4, -77.2),
  at('floodlight', -233.8, -70.4), at('floodlight', -232.2, -97.8), at('floodlight', -211.4, -57.9), at('floodlight', -203.6, -104), at('floodlight', -148, -97.4), at('floodlight', -133.6, -78),
  at('barrier', -199.6, -67.8, 1),
  // up on the floors
  ...COLUMN_Z.slice(1).flatMap((z) => COLUMN_X.filter((x) => x < TOP_X).map((x) => at('stub', x, z, 0, FLOOR * 3))),
  ...COLUMN_Z.slice(1).flatMap((z) => COLUMN_X.filter((x) => x > TOP_X + 4).map((x) => at('stub', x, z, 0, FLOOR * 2))),
  at('formwork', (COLUMN_X[0] + COLUMN_X[1]) / 2, FRAME.z1 - 0.2, 0, FLOOR * 2), at('formwork', (COLUMN_X[2] + COLUMN_X[3]) / 2, FRAME.z1 - 0.2, 0, FLOOR),
  at('formwork', FRAME.x0 + 0.2, mid(COLUMN_Z[2], COLUMN_Z[3]), 3, FLOOR), at('formwork', FRAME.x0 + 0.2, mid(COLUMN_Z[1], COLUMN_Z[2]), 3, FLOOR * 2),
  at('blocks', -196, -73.4, 0, FLOOR), at('blocks', -194.2, -73.2, 0, FLOOR), at('timber', -186, -63, 0, FLOOR), at('mixer', -180.6, -71.8, 1, FLOOR),
  at('rebar', -190, -66, 0, FLOOR * 2), at('blocks', -181, -73.6, 0, FLOOR * 2), at('timber', -184.5, -63.4, 0, FLOOR * 3), at('blocks', -195.6, -72.6, 1, FLOOR * 3),
  at('floodlight', TOP_LAMP.x, TOP_LAMP.z, 0, FLOOR * 3),
  // concrete barriers keep a car that lands wide from going over the podium's north edge
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => at('jersey', -188.6 + i * 3.05, PODIUM.z0 + 1.2, 0, FLOOR)),
];
const pieceProps: PropDef[] = pieces.map(({ id, model, x, z, y, turn }) => {
  const [along, height, across] = SIZE[model];
  return { id, kind: 'crate', x, z, baseY: y, width: turn % 2 ? across : along, depth: turn % 2 ? along : across, height, yaw: 0, color: 0x9a8f7c, solid: true };
});

/** The fence: blue hoarding, or low block walls you can see over. The gaps between the runs are the ways in. */
export interface FenceRun { id: string; kind: 'hoarding' | 'wall'; axis: 'x' | 'z'; at: number; from: number; to: number }
export const FENCE_SIZE = { hoarding: { h: 2.4, t: 0.2 }, wall: { h: 1.05, t: 0.4 } } as const;
export const GATES = { portal: { z0: -119.2, z1: -107 }, jump: { z0: -92.6, z1: -76.4 }, haul: { z0: -91.4, z1: -79 }, south: { x0: -157, x1: -146.4 } };
/** What the street furniture leaves clear: each opening and a little to the sides, wider by the jump so the ramp is in plain view */
const kerbGates: NonNullable<CityConfig['kerbGates']> = [
  { axis: 'z', at: FENCE.x0, from: GATES.portal.z0 - 1, to: GATES.portal.z1 + 1 }, { axis: 'z', at: FENCE.x0, from: GATES.jump.z0 - 3.5, to: GATES.jump.z1 + 3.5 },
  { axis: 'z', at: FENCE.x1, from: GATES.haul.z0 - 1, to: GATES.haul.z1 + 1 }, { axis: 'x', at: FENCE.z1, from: GATES.south.x0, to: GATES.south.x1 },
];
const run = (kind: FenceRun['kind'], axis: FenceRun['axis'], line: number, from: number, to: number): FenceRun =>
  ({ id: `${ID}_${kind}_${axis}_${Math.round(-line)}_${Math.round(-from)}`, kind, axis, at: line, from, to });
export const fence: FenceRun[] = [
  // low by the jump, so whoever drives by sees the kicker
  run('wall', 'z', FENCE.x0, GATES.portal.z1, GATES.jump.z0),
  run('wall', 'z', FENCE.x0, GATES.jump.z1, -62), run('hoarding', 'z', FENCE.x0, -62, FENCE.z1),
  run('wall', 'x', FENCE.z1, FENCE.x0, -231), run('hoarding', 'x', FENCE.z1, -231, -219), run('wall', 'x', FENCE.z1, -219, -201), run('hoarding', 'x', FENCE.z1, -201, -183),
  run('wall', 'x', FENCE.z1, -183, -165), run('hoarding', 'x', FENCE.z1, -165, GATES.south.x0), run('hoarding', 'x', FENCE.z1, GATES.south.x1, -140.4), run('wall', 'x', FENCE.z1, -140.4, FENCE.x1),
  run('wall', 'z', FENCE.x1, -68, FENCE.z1), run('hoarding', 'z', FENCE.x1, GATES.haul.z1, -68), run('hoarding', 'z', FENCE.x1, -106, GATES.haul.z0), run('wall', 'z', FENCE.x1, FENCE.z0, -106),
  run('hoarding', 'x', FENCE.z0, -245.1, -218), run('wall', 'x', FENCE.z0, -218, -194), run('hoarding', 'x', FENCE.z0, -194, -167), run('wall', 'x', FENCE.z0, -167, -152), run('hoarding', 'x', FENCE.z0, -152, FENCE.x1),
];
const fenceProps: PropDef[] = fence.map(({ id, kind, axis, at: line, from, to }) => {
  const { h, t } = FENCE_SIZE[kind];
  const mid = (from + to) / 2, length = to - from;
  return { id, kind: 'partition', x: axis === 'x' ? mid : line, z: axis === 'x' ? line : mid, baseY: 0, width: axis === 'x' ? length : t, depth: axis === 'x' ? t : length, height: h, yaw: 0, color: 0x2f4f8f, solid: true };
});

/** Handrails round the landings */
export const RAIL_X = STAIR.x + STAIR.w / 2 - 0.05;
export const rails: PropDef[] = [[stairTop, FLOOR], [secondTop, FLOOR * 2]].map(([z, y], i): PropDef => (
  { id: `${ID}_landing_rail_${i}`, kind: 'railing', x: RAIL_X, z: z - STAIR.landing / 2, baseY: y, width: 0.08, depth: STAIR.landing, height: 1.05, yaw: 0, color: 0xd9b23c, solid: true }));
rails.push({ id: `${ID}_landing_rail_end`, kind: 'railing', x: STAIR.x, z: secondTop - STAIR.landing + 0.05, baseY: FLOOR * 2, width: STAIR.w, depth: 0.08, height: 1.05, yaw: 0, color: 0xd9b23c, solid: true });

/** Scaffold rail along part of the open floors, between the column stubs. The rest is still open. */
const guard = (floor: number, row: number, bay: number): PropDef => ({ id: `${ID}_guard_${floor}_${row}_${bay}`, kind: 'railing', x: mid(COLUMN_X[bay], COLUMN_X[bay + 1]), z: COLUMN_Z[row], baseY: floor * FLOOR,
  width: COLUMN_X[1] - COLUMN_X[0] - COLUMN, depth: 0.08, height: 1.05, yaw: 0, color: 0xd9b23c, solid: true });
rails.push(guard(3, 3, 0), guard(3, 3, 1), guard(3, 1, 0), guard(3, 1, 1), guard(2, 3, 3), guard(2, 1, 4));
rails.push({ id: `${ID}_guard_west`, kind: 'railing', x: COLUMN_X[0], z: mid(COLUMN_Z[2], COLUMN_Z[3]), baseY: FLOOR * 3, width: 0.08, depth: COLUMN_Z[3] - COLUMN_Z[2] - COLUMN, height: 1.05, yaw: 0, color: 0xd9b23c, solid: true });

/* ---------------- solids in the air ---------------- */
const beam = (id: string, minX: number, maxX: number, minZ: number, maxZ: number, top: number): SolidBox =>
  ({ id: `${ID}_beam_${id}`, minX, maxX, minZ, maxZ, minY: top - BEAM, maxY: top });
const aloft = (id: string, minX: number, maxX: number, half: number, minY: number, maxY: number): SolidBox =>
  ({ id: `${ID}_crane_${id}`, minX, maxX, minY, maxY, minZ: CRANE.z - half, maxZ: CRANE.z + half });
const solids: SolidBox[] = [
  // the podium's edge beams: a car that comes in too low hits the edge and drops into the yard, not through the slab
  beam('west', PODIUM.x0, PODIUM.x0 + 0.4, PODIUM.z0, FRAME.z1, FLOOR),
  beam('north', PODIUM.x0, PODIUM.x1, PODIUM.z0, PODIUM.z0 + 0.4, FLOOR),
  beam('south', FRAME.x0, FRAME.x1, FRAME.z1 - 0.4, FRAME.z1, FLOOR),
  aloft('mast', CRANE.x - 1, CRANE.x + 1, 1, 1, CRANE.mast + 6),
  aloft('jib', CRANE.x, CRANE.x + CRANE.reach, 0.7, CRANE.mast + 1.4, CRANE.mast + 3.2),
  aloft('tail', CRANE.x - CRANE.tail, CRANE.x, 1, CRANE.mast, CRANE.mast + 2.6),
];

/* ---------------- places ---------------- */
const yaw = { north: Math.PI, south: 0, east: Math.PI / 2, west: -Math.PI / 2 };
const street = 'old_town_approach', yard = 'old_town_yard_gate', midtown = 'n_mw';
const casting = -255, midtownCross = -44, harborAve = -120;
const gateX = (GATES.south.x0 + GATES.south.x1) / 2, portalZ = (PORTAL.z0 + PORTAL.z1) / 2, yardX = -211;
const foot = { x: STAIR.x, z: STAIR.foot + 1.6 };
const site: Site = {
  id: ID, district: DISTRICT, tierHint: 'exterior',
  nodes: {
    // straight on from Foundry Yard Lane
    gate_portal: { x: FENCE.x0, z: -115.6, baseY: 0, yaw: yaw.east, approach: { roadNodeId: yard, via: [{ x: casting, y: 0, z: -115.6 }] } },
    /** The head of the tunnel ramp, in front of the frame */
    portal: { x: PORTAL.x0, z: portalZ, baseY: 0, yaw: yaw.east, approach: { roadNodeId: yard, via: [{ x: casting, y: 0, z: -115.6 }, { x: yardX, y: 0, z: -107 }, { x: yardX, y: 0, z: portalZ }] } },
    gate_jump: { x: FENCE.x0, z: -82.2, baseY: 0, yaw: yaw.east, approach: { roadNodeId: street, via: [{ x: casting, y: 0, z: -82.2 }] } },
    kicker: { x: KICKER.x - KICKER.length / 2 - 1.5, z: JUMP_Z, baseY: 0, yaw: yaw.east, approach: { roadNodeId: street, via: [{ x: casting, y: 0, z: JUMP_Z }] } },
    recovery: { x: -210, z: JUMP_Z, baseY: 0, yaw: yaw.north },
    landing: { x: -190, z: JUMP_Z, baseY: FLOOR, yaw: yaw.east },
    gate_haul: { x: FENCE.x1, z: JUMP_Z, baseY: 0, yaw: yaw.west, approach: { roadNodeId: midtown, via: [{ x: harborAve, y: 0, z: JUMP_Z }] } },
    gate_south: { x: gateX, z: FENCE.z1, baseY: 0, yaw: yaw.north, approach: { roadNodeId: midtown, via: [{ x: gateX, y: 0, z: midtownCross }] } },
    south_yard: { x: gateX, z: -68, baseY: 0, yaw: yaw.north },
    stair_foot: { ...foot, baseY: 0, yaw: yaw.north, approach: { roadNodeId: midtown, via: [{ x: gateX, y: 0, z: midtownCross }, { x: gateX, y: 0, z: -60.4 }, { x: foot.x + 2, y: 0, z: -60.4 }] } },
    top_floor: { x: -186, z: -68, baseY: FLOOR * 3, yaw: yaw.north },
  },
};

/**
 * Ways into the yard for whoever drives by the road graph, so a police car comes in by a gate instead of nosing at the
 * fence. Two spurs that don't meet: nothing cuts through the site. None is a 'city' node, so patrols keep their usual rounds.
 */
const SOUTH_GATE = `${ID}_south_gate`;
const spur = (street: string, points: [number, number][]): RoadGraphNode[] => points.map(([x, z], i) => {
  const name = (k: number) => `${ID}_${street}_${k}`;
  return { id: name(i), x, z, zone: 'outskirts', neighbors: [i ? name(i - 1) : street, ...(i + 1 < points.length ? [name(i + 1)] : [])] };
});
const lanes = {
  [yard]: spur(yard, [[-238, -111], [yardX, -107], [yardX, JUMP_Z]]),
  [SOUTH_GATE]: spur(SOUTH_GATE, [[gateX, -70], [-141, JUMP_Z], [-152, PODIUM.z0 - 2], [-176, PODIUM.z0 - 2]]),
};
/** The street graph with the south gate as a junction on Midtown Cross, between the crossing and West Harbor Ave */
function withLanes(graph: RoadGraphNode[]): RoadGraphNode[] {
  const ends = ['old_town_crossing', midtown];
  return [
    ...graph.map((n) => {
      const other = ends.find((id) => id !== n.id)!;
      if (ends.includes(n.id)) return { ...n, neighbors: n.neighbors.map((id) => id === other ? SOUTH_GATE : id) };
      return n.id === yard ? { ...n, neighbors: [...n.neighbors, lanes[yard][0].id] } : n;
    }),
    { id: SOUTH_GATE, x: gateX, z: midtownCross, zone: 'outskirts', neighbors: [...ends, lanes[SOUTH_GATE][0].id] },
    ...lanes[yard], ...lanes[SOUTH_GATE],
  ];
}

export function addConstructionSite(city: CityConfig): CityConfig {
  return {
    ...city,
    // first, so it wins over the strip of pavement it shares with Old Town
    districts: [{ id: ID, name: DISTRICT, zone: 'city', naturalGround: true, sand: true, minX: -249, maxX: -128, minZ: -124, maxZ: -53, color: '#d8a53c' }, ...city.districts],
    decks: [...city.decks, ...decks],
    pillars: [...city.pillars, ...pillars],
    ramps: [...city.ramps, KICKER, HAUL_RAMP, ...stairs],
    props: [...city.props, ...pieceProps, ...fenceProps, ...rails],
    solids: [...(city.solids ?? []), ...solids],
    kerbGates: [...(city.kerbGates ?? []), ...kerbGates],
    roadGraph: withLanes(city.roadGraph),
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      works_portal: { siteId: ID, nodeId: 'portal' },
      works_kicker: { siteId: ID, nodeId: 'kicker' },
      works_landing: { siteId: ID, nodeId: 'landing' },
      works_recovery: { siteId: ID, nodeId: 'recovery' },
      works_top_floor: { siteId: ID, nodeId: 'top_floor' },
    },
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'RING STREET WORKS', sublabel: 'HARBOR TOWER - OPENING 1988', pos: { x: -224.6, y: 3.5, z: -57.4 }, baseY: 0, yaw: 0, width: 6.4, color: '#1f3a6e' },
    ],
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries(['podium', 'floor_1'].map((deck) => [`${ID}_${deck}`, { roadNodeId: midtown, via: [
        { x: PODIUM.x1, y: FLOOR, z: JUMP_Z }, { x: PODIUM.x1 + 17, y: 0, z: JUMP_Z }, { x: harborAve, y: 0, z: JUMP_Z }] }])),
    },
  };
}

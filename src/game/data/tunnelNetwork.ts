import { PORTAL } from './constructionSite';
import type { Site } from './sites';
import { digTunnel } from './tunnelDig';
import type { TunnelExit, TunnelFloor, TunnelLamp, TunnelRamp, TunnelRect } from './tunnels';
import type { CityConfig, DeckSlabDef, PropDef, RoadGraphNode } from './types';

/**
 * The tunnels under Harbor City (#643): service tunnels the city stopped paying for, dug out again from the Ring Street
 * building site. For people and smugglers, not for traffic. One loop north of the canal and five ways out:
 *
 *   Exchange ramp (north)
 *        |
 *   J1 --+---------------- J2
 *   |                       |
 *   J5 -- bay and portal    |     (west of J5, under the building site's frame)
 *   |                       |
 *   J3 ---- alley stairs -- J4 ---- port ramp (east)
 *   |
 *   canal drain (west, then south)
 *
 * The Cracker (#15) works in a hole off the north line, between J1 and J2.
 *
 * This is the plan in world metres; `tunnelDig.ts` works out the walls and ceilings, `render/tunnelMeshes.ts` and
 * `render/tunnelArt.ts` draw it.
 */
const ID = 'harbor_tunnels';
export const TUNNELS_ID = ID;
export const TUNNELS_NAME = 'Harbor Tunnels';
const DISTRICT = 'Ring Street Works';
export const FLOOR = -7;
export const ROOF = -1.6;
/** Two cars can pass, a truck and a car only slowly */
export const WIDE = 7.5;
export const HALL = 12;
const RAMP = 28; // 7 m over 28 m: 14 degrees
/** The drain comes out just above the water; the boats lie at -2 */
export const QUAY_Y = -1.1;

/* ---------------- the lines ---------------- */
const WEST = -138, EAST = -20, NORTH = -112, SOUTH = -44;
/** The junctions that are wider than the lines */
export const HALLS = [{ x: WEST, z: NORTH }, { x: EAST, z: NORTH }, { x: WEST, z: SOUTH }, { x: EAST, z: SOUTH }];
/** The way in goes down inside the unfinished frame, between two rows of its columns */
const WAY_IN = (PORTAL.z0 + PORTAL.z1) / 2, PORTAL_WIDE = 7;
const PORTAL_TOP = -197, PORTAL_FOOT = PORTAL_TOP + RAMP;
const EXCHANGE_FOOT = -146, EXCHANGE_TOP = EXCHANGE_FOOT - RAMP;
const PORT_X = 205, PORT_FOOT = 8, PORT_TOP = PORT_FOOT + RAMP;
const DRAIN_X = -238, DRAIN_Z = 65, DRAIN_FOOT = DRAIN_X + WIDE / 2, DRAIN_RUN = 23;
const BASIN = { x0: DRAIN_FOOT + DRAIN_RUN, x1: -200 }, DRAIN_TOP = BASIN.x1 + 5;
/** The canal wall stands at z 72 and the bank falls away behind it */
const WATERLINE = 72.6;
export const GATE = { x0: -209.2, x1: -201.2, wall: DRAIN_Z + WIDE / 2, sluice: 71.4 };
/** A side passage off the bay, just wide enough to walk */
const PASSAGE = { z0: WAY_IN - 23.2, z1: WAY_IN - 19.6 };
const STAIR = { x: -70, w: 2.6, foot: -24, run: 12 };
/** The bay lies along the north side of the way in from the portal */
export const BAY = { x0: -168, x1: -145, z0: WAY_IN - 29, z1: WAY_IN - WIDE / 2 };
/** The Cracker's den (#15): a hole in the south wall of the north line, under Credit Row and a long way from any way in */
export const DEN = { x0: -71, x1: -65, z0: NORTH + WIDE / 2, z1: NORTH + WIDE / 2 + 5 };
const DEN_X = (DEN.x0 + DEN.x1) / 2, DEN_BENCH = DEN.z1 - 2.2;

const box = (id: string, x0: number, x1: number, z0: number, z1: number): TunnelRect =>
  ({ id: `${ID}_${id}`, x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0 });
const room = (id: string, x0: number, x1: number, z0: number, z1: number, y = FLOOR): TunnelFloor => ({ ...box(id, x0, x1, z0, z1), y });
const h = WIDE / 2;
const eastWest = (id: string, z: number, x0: number, x1: number, w = h) => room(id, x0, x1, z - w, z + w);
const northSouth = (id: string, x: number, z0: number, z1: number, w = h) => room(id, x - w, x + w, z0, z1);
const hall = (id: string, x: number, z: number) => room(id, x - HALL / 2, x + HALL / 2, z - HALL / 2, z + HALL / 2);
const rooms = [
  eastWest('way_in', WAY_IN, PORTAL_FOOT, WEST), room('bay', BAY.x0, BAY.x1, BAY.z0, BAY.z1),
  eastWest('north_line', NORTH, WEST, EAST), eastWest('south_line', SOUTH, WEST, EAST),
  northSouth('west_line', WEST, NORTH, SOUTH), northSouth('east_line', EAST, NORTH, SOUTH),
  hall('hall_nw', WEST, NORTH), hall('hall_ne', EAST, NORTH), hall('hall_sw', WEST, SOUTH), hall('hall_se', EAST, SOUTH),
  room('bay_passage', BAY.x0 - 11, BAY.x0, PASSAGE.z0, PASSAGE.z1), room('den', DEN.x0, DEN.x1, DEN.z0, DEN.z1),
  northSouth('exchange_line', WEST, EXCHANGE_FOOT, NORTH),
  eastWest('port_line', SOUTH, EAST, PORT_X + h), northSouth('port_foot', PORT_X, SOUTH - h, PORT_FOOT),
  eastWest('drain_line', SOUTH, DRAIN_X - h, WEST), northSouth('drain_south', DRAIN_X, SOUTH - h, DRAIN_Z + h),
  northSouth('passage', STAIR.x, SOUTH + h, STAIR.foot, STAIR.w / 2),
  room('basin', BASIN.x0, BASIN.x1, DRAIN_Z - h, DRAIN_Z + h, QUAY_Y), room('drain_gate', GATE.x0, GATE.x1, DRAIN_Z + h, WATERLINE, QUAY_Y),
];

const ramp = (id: string, x: number, z: number, length: number, dirX: number, dirZ: number, baseY = FLOOR, topY = 0, width = WIDE): TunnelRamp =>
  ({ id: `${ID}_${id}`, x, z, length, width, dirX, dirZ, baseY, topY });
const ramps: TunnelRamp[] = [
  ramp('portal_ramp', (PORTAL_TOP + PORTAL_FOOT) / 2, WAY_IN, RAMP, -1, 0, FLOOR, 0, PORTAL_WIDE),
  ramp('exchange_ramp', WEST, (EXCHANGE_TOP + EXCHANGE_FOOT) / 2, RAMP, 0, -1),
  ramp('port_ramp', PORT_X, (PORT_FOOT + PORT_TOP) / 2, RAMP, 0, 1),
  ramp('drain_ramp', DRAIN_FOOT + DRAIN_RUN / 2, DRAIN_Z, DRAIN_RUN, 1, 0, FLOOR, QUAY_Y),
  ramp('drain_top', (BASIN.x1 + DRAIN_TOP) / 2, DRAIN_Z, DRAIN_TOP - BASIN.x1, 1, 0, QUAY_Y, 0),
  { ...ramp('alley_stairs', STAIR.x, STAIR.foot + STAIR.run / 2, STAIR.run, 0, 1, FLOOR, 0, STAIR.w), stairs: true },
];
const openings: TunnelRect[] = [
  box('portal_open', PORTAL_TOP, PORTAL_FOOT, WAY_IN - PORTAL_WIDE / 2, WAY_IN + PORTAL_WIDE / 2),
  box('exchange_open', WEST - h, WEST + h, EXCHANGE_TOP, EXCHANGE_FOOT),
  box('port_open', PORT_X - h, PORT_X + h, PORT_FOOT, PORT_TOP),
  box('drain_open', DRAIN_FOOT, DRAIN_TOP, DRAIN_Z - h, DRAIN_Z + h),
  box('gate_open', GATE.x0, GATE.x1, DRAIN_Z + h, WATERLINE),
  box('stairs_open', STAIR.x - STAIR.w / 2, STAIR.x + STAIR.w / 2, STAIR.foot, STAIR.foot + STAIR.run),
];

/* ---------------- ways out, and the roads to them ---------------- */
/** Bare walls that got sprayed: where, and the way they face */
export const MURALS = [
  { x: BAY.x0, z: WAY_IN - 11, nx: 1, nz: 0 }, { x: -156.6, z: BAY.z0, nx: 0, nz: 1, w: 5.4 }, { x: BAY.x1, z: WAY_IN - 22.5, nx: -1, nz: 0 }, { x: -96, z: NORTH + h, nx: 0, nz: -1 },
  { x: EAST + h, z: -80, nx: -1, nz: 0 }, { x: 60, z: SOUTH + h, nx: 0, nz: -1, art: 0 }, { x: DRAIN_X - h, z: 6, nx: 1, nz: 0, art: 2 },
];
/** Old switch boxes on the walls: where, and the way they face */
export const CABINETS = [
  { x: -84, z: NORTH - h, nx: 0, nz: 1 }, { x: EAST - h, z: -100, nx: -1, nz: 0 }, { x: DRAIN_X - h, z: 42.8, nx: 1, nz: 0 }, { x: -218, z: SOUTH - h, nx: 0, nz: 1 },
  ...[-40, 7.5, 97.5, 187.5].map((x) => ({ x, z: SOUTH + h, nx: 0, nz: -1 })),
];

export type ExitKey = 'works' | 'drain' | 'port' | 'exchange' | 'alley';
/** The word and the colour sprayed for each way out down there */
export const EXIT_SIGNS: Record<ExitKey, { text: string; color: string }> = {
  works: { text: 'BUILDING SITE', color: '#e8862e' }, exchange: { text: 'EXCHANGE', color: '#f2c832' }, port: { text: 'PORT', color: '#58b878' },
  drain: { text: 'CANAL', color: '#4fa6dc' }, alley: { text: 'STAIRS', color: '#e2dccb' },
};
const node = (key: string) => `${ID}_${key}`;
const exit = (key: ExitKey, name: string, x: number, z: number, fits: TunnelExit['fits'] = 'cars'): TunnelExit =>
  ({ id: `${ID}_exit_${key}`, name, x, z, y: 0, fits, roadNodeId: node(`${key}_top`) });
export const exits: TunnelExit[] = [
  exit('works', 'Building Site Portal', PORTAL_TOP, WAY_IN),
  exit('exchange', 'Exchange Ramp', WEST, EXCHANGE_TOP),
  exit('port', 'Port Ramp', PORT_X, PORT_TOP),
  exit('drain', 'Canal Drain', DRAIN_TOP, DRAIN_Z),
  exit('alley', 'Alley Stairs', STAIR.x, STAIR.foot + STAIR.run, 'foot'),
];
export const exitKey = (e: TunnelExit) => e.id.slice(`${ID}_exit_`.length) as ExitKey;

/** Both ends of every stretch; the first name is looked up in the street graph where it isn't one of ours */
const stretches: [string, string][] = [
  ['works_top', 'works_foot'], ['works_foot', 'w_mid'], ['nw', 'w_mid'], ['w_mid', 'sw'], ['nw', 'den_turn'], ['den_turn', 'ne'], ['ne', 'se'], ['sw', 'stairs_turn'], ['stairs_turn', 'se'],
  ['nw', 'exchange_foot'], ['exchange_foot', 'exchange_top'], ['se', 'port_turn'], ['port_turn', 'port_foot'], ['port_foot', 'port_top'], ['port_top', 'port_road'],
  ['sw', 'drain_turn'], ['drain_turn', 'drain_corner'], ['drain_corner', 'drain_foot'], ['drain_foot', 'drain_basin'], ['drain_basin', 'drain_top'], ['drain_top', 'drain_road'],
  ['stairs_turn', 'alley_foot'], ['alley_foot', 'alley_top'],
];
const WATERFRONT = 48;
type Spot = Pick<RoadGraphNode, 'x' | 'z' | 'zone' | 'baseY' | 'footOnly'>;
const below = (x: number, z: number, baseY = FLOOR): Spot => ({ x, z, zone: 'tunnel', baseY });
/** Street nodes here are not 'city' ones, so patrols keep their usual rounds */
const above = (x: number, z: number): Spot => ({ x, z, zone: 'outskirts' });
const spots: Record<string, Spot> = {
  works_top: above(PORTAL_TOP - 5, WAY_IN), works_foot: below(PORTAL_FOOT, WAY_IN), w_mid: below(WEST, WAY_IN),
  nw: below(WEST, NORTH), den_turn: below(DEN_X, NORTH), ne: below(EAST, NORTH), sw: below(WEST, SOUTH), se: below(EAST, SOUTH), stairs_turn: below(STAIR.x, SOUTH),
  exchange_foot: below(WEST, EXCHANGE_FOOT), exchange_top: above(WEST, EXCHANGE_TOP - 5),
  port_turn: below(PORT_X, SOUTH), port_foot: below(PORT_X, PORT_FOOT), port_top: above(PORT_X, PORT_TOP + 3), port_road: above(PORT_X, WATERFRONT),
  drain_turn: below(DRAIN_X, SOUTH), drain_corner: below(DRAIN_X, DRAIN_Z), drain_foot: below(DRAIN_FOOT, DRAIN_Z),
  drain_basin: { ...above((BASIN.x0 + BASIN.x1) / 2, DRAIN_Z), baseY: QUAY_Y }, drain_top: above(DRAIN_TOP + 3, DRAIN_Z), drain_road: above(DRAIN_TOP + 4, WATERFRONT),
  alley_foot: { ...below(STAIR.x, STAIR.foot), footOnly: true }, alley_top: { ...above(STAIR.x, STAIR.foot + STAIR.run + 2), footOnly: true },
};
/** Street nodes a way out joins, and streets that get a new junction on them */
const joins: [string, string][] = [['works_top', 'ring_street_works_old_town_yard_gate_2'], ['exchange_top', 'alder_link'], ['alley_top', 'n_mw']];
const splits: [string, string, string][] = [['port_road', 'n_we', 'port_gate'], ['drain_road', 'n_ww', 'tideline_east']];

function withTunnelRoads(graph: readonly RoadGraphNode[]): RoadGraphNode[] {
  const all = new Map(graph.map((n) => [n.id, { ...n, neighbors: [...n.neighbors] }]));
  for (const [key, spot] of Object.entries(spots)) all.set(node(key), { id: node(key), ...spot, neighbors: [] });
  const link = (a: string, b: string) => { all.get(a)!.neighbors.push(b); all.get(b)!.neighbors.push(a); };
  for (const [a, b] of stretches) link(node(a), node(b));
  for (const [a, b] of joins) link(node(a), b);
  for (const [key, a, b] of splits) {
    for (const [from, to] of [[a, b], [b, a]]) all.get(from)!.neighbors = all.get(from)!.neighbors.map((id) => (id === to ? node(key) : id));
    all.get(node(key))!.neighbors.push(a, b);
  }
  return [...all.values()];
}

/* ---------------- lamps ---------------- */
const LAMP_Y = -2.75;
const lamps: TunnelLamp[] = [];
const amber = (x: number, z: number, nx = 0, nz = 0, y = nx || nz ? LAMP_Y : ROOF - 0.35) => lamps.push({ id: `${ID}_lamp_${lamps.length}`, x, y, z, kind: 'amber', ...(nx || nz ? { nx, nz } : {}) });
/** Caged lamps on alternate walls, far enough apart that the dark in between is dark */
const row = (along: 'x' | 'z', line: number, from: number, to: number) => {
  const n = Math.max(1, Math.round((to - from) / 20));
  for (let i = 0; i < n; i++) {
    const t = from + ((i + 0.5) / n) * (to - from), side = (i % 2 ? 1 : -1) as number;
    if (along === 'x') amber(t, line + side * (h - 0.1), 0, -side);
    else amber(line + side * (h - 0.1), t, -side, 0);
  }
};
const c = HALL / 2;
row('x', NORTH, WEST + c, EAST - c); row('x', SOUTH, WEST + c, EAST - c); row('z', WEST, NORTH + c, SOUTH - c); row('z', EAST, NORTH + c, SOUTH - c);
row('x', SOUTH, EAST + c, PORT_X - h); row('z', PORT_X, SOUTH, PORT_FOOT); row('x', SOUTH, DRAIN_X + h, WEST - c); row('z', DRAIN_X, SOUTH, DRAIN_Z);
row('z', WEST, EXCHANGE_FOOT, NORTH - c);
for (const [x, z] of [[WEST, NORTH], [EAST, NORTH], [WEST, WAY_IN], [WEST, SOUTH], [EAST, SOUTH]]) amber(x, z);
amber(STAIR.x + STAIR.w / 2 - 0.1, STAIR.foot - 6, -1, 0);
// and one over every bend
for (const [x, z] of [[PORT_X, SOUTH], [DRAIN_X, SOUTH], [DRAIN_X, DRAIN_Z]]) amber(x, z);
// every way in: one inside the mouth, one over it on the street's side, and one on each of the ramp's walls
amber(PORTAL_FOOT - 0.1, WAY_IN, -1, 0, -0.75); amber(WEST, EXCHANGE_FOOT - 0.1, 0, -1, -0.75); amber(PORT_X, PORT_FOOT + 0.1, 0, 1, -0.75); amber(DRAIN_FOOT + 0.1, DRAIN_Z, 1, 0, -0.75);
for (const [up, side] of [[11, -1], [20, 1]]) {
  const y = up > 15 ? -0.45 : -1.6, off = side * (h - 0.1);
  amber(PORTAL_FOOT - up, WAY_IN + side * (PORTAL_WIDE / 2 - 0.1), 0, -side, y); amber(WEST + off, EXCHANGE_FOOT - up, -side, 0, y); amber(PORT_X + off, PORT_FOOT + up, -side, 0, y);
}
amber(DRAIN_FOOT + 14, DRAIN_Z - h + 0.1, 0, 1, -0.9);
for (const [x, z] of [[PORTAL_FOOT + 2.5, WAY_IN], [WEST, EXCHANGE_FOOT + 2.5], [PORT_X, PORT_FOOT - 2.5], [DRAIN_FOOT - 2.5, DRAIN_Z]]) amber(x, z);
// the bay: one on the north wall, one by the pipes, and the white light over the tables
amber(-155.4, BAY.z0 + 0.1, 0, 1); amber(BAY.x1 - 0.1, WAY_IN - 12, -1, 0); amber(BAY.x0 - 10.9, (PASSAGE.z0 + PASSAGE.z1) / 2, 1, 0);
// the Cracker works by two: over the customer's side of his bench, and on the wall beside it
amber(DEN_X, DEN_BENCH - 0.9); amber(DEN.x0 + 0.1, DEN.z0 + 1.3, 1, 0);
export const TRUCK = { x: -161.4, z: WAY_IN - 26.4, length: 7.4, width: 2.7, height: 3.1 };
export const WORK_LIGHT = { x: -163.4, z: WAY_IN - 21.2 };
lamps.push({ id: `${ID}_lamp_work`, x: WORK_LIGHT.x, y: FLOOR + 2.7, z: WORK_LIGHT.z, kind: 'work' });

/** Room to park in the bay: one place against the north wall, three against the west */
export const PARK = { wide: 3.4, long: 5.8 };
export const PARKING = [{ x: -153.4, z: BAY.z0 + 3.2, nose: 'north' }, { x: BAY.x0 + 3.2, z: WAY_IN - 17.4, nose: 'west' }, { x: BAY.x0 + 3.2, z: WAY_IN - 14, nose: 'west' }, { x: BAY.x0 + 3.2, z: WAY_IN - 10.6, nose: 'west' }] as const;

/* ---------------- things standing about ---------------- */
export type TunnelModel = 'truck' | 'table' | 'work_light' | 'cable_drum' | 'drum_flat' | 'pipe_stack' | 'pipe_elbow' | 'crates' | 'column' | 'jersey' | 'bollard' | 'parapet' | 'sluice' | 'stair_rail';
export interface TunnelPiece { id: string; model: TunnelModel; x: number; z: number; y: number; /** quarter turns to the left */ turn: number; width: number; depth: number; height: number; solid?: false }
export const pieces: TunnelPiece[] = [];
const put = (model: TunnelModel, x: number, z: number, [along, height, across]: readonly [number, number, number], turn = 0, y = FLOOR, solid = true) =>
  pieces.push({ id: `${ID}_${model}_${pieces.length}`, model, x, z, y, turn, width: turn % 2 ? across : along, depth: turn % 2 ? along : across, height, ...(solid ? {} : { solid: false as const }) });
put('truck', TRUCK.x, TRUCK.z, [TRUCK.length, TRUCK.height, TRUCK.width]);
put('table', -163.2, WAY_IN - 23.7, [1.9, 0.78, 0.8]); put('table', -161.1, WAY_IN - 23.6, [1.9, 0.78, 0.8]);
put('work_light', WORK_LIGHT.x, WORK_LIGHT.z, [0.7, 2.8, 0.7]);
put('crates', -166.8, WAY_IN - 25.4, [1.4, 1.5, 1.2], 1);
put('cable_drum', -146.6, WAY_IN - 7.2, [1.9, 1.9, 1.2], 1); put('cable_drum', -146.7, WAY_IN - 9.4, [1.9, 1.9, 1.2], 1); put('drum_flat', -151.7, WAY_IN - 19.9, [1.9, 1.2, 1.9]);
put('pipe_stack', -146.6, WAY_IN - 16.4, [6, 1.5, 2.2], 1);
put('pipe_elbow', -151.4, WAY_IN - 22.1, [1.6, 5.4, 1.6]); put('pipe_elbow', -146, WAY_IN - 27.9, [1.6, 5.4, 1.6]);
put('table', DEN_X, DEN_BENCH, [1.9, 0.78, 0.8]);
// his side of the bench, wall to wall: the crates, the safe and the tool chest are his, and nobody walks through them (#948)
put('table', DEN_X, (DEN_BENCH + 0.4 + DEN.z1) / 2, [DEN.x1 - DEN.x0, 1.8, DEN.z1 - DEN_BENCH - 0.4]);
for (const side of [-1, 1]) put('table', DEN_X + side * 1.975, DEN_BENCH, [2.05, 1.8, 0.8]);
for (const x of [-161, -153]) put('column', x, BAY.z1 - 0.6, [0.9, ROOF - FLOOR, 0.9]);

/** A low concrete wall round each hole in the street, open where you drive in */
const PARAPET = 0.95;
const guard = (id: string, x0: number, x1: number, z0: number, z1: number) => {
  const b = box(id, x0, x1, z0, z1);
  pieces.push({ id: `${b.id}_parapet`, model: 'parapet', x: b.x, z: b.z, y: 0, turn: 0, width: b.width, depth: b.depth, height: PARAPET });
};
const P = 0.35;
/** Along the two sides of an opening and across its deep end */
const guardSides = (id: string, o: TunnelRect, open: 'x-' | 'x+' | 'z-' | 'z+', skip: { x0: number; x1: number } | null = null) => {
  const x0 = o.x - o.width / 2, x1 = o.x + o.width / 2, z0 = o.z - o.depth / 2, z1 = o.z + o.depth / 2;
  if (open[0] === 'x') {
    guard(`${id}_n`, x0, x1, z0 - P, z0);
    if (skip) { guard(`${id}_s1`, x0, skip.x0, z1, z1 + P); guard(`${id}_s2`, skip.x1, x1, z1, z1 + P); } else guard(`${id}_s`, x0, x1, z1, z1 + P);
    guard(`${id}_end`, open === 'x-' ? x1 : x0 - P, open === 'x-' ? x1 + P : x0, z0 - P, z1 + P);
  } else {
    guard(`${id}_w`, x0 - P, x0, z0, z1); guard(`${id}_e`, x1, x1 + P, z0, z1);
    guard(`${id}_end`, x0 - P, x1 + P, open === 'z-' ? z1 : z0 - P, open === 'z-' ? z1 + P : z0);
  }
};
guardSides('portal', openings[0], 'x-');
guardSides('exchange', openings[1], 'z-');
guardSides('port', openings[2], 'z+');
guardSides('drain', openings[3], 'x+', GATE);
guardSides('stairs', openings[5], 'z+');
// two posts at the stairhead: people walk between them, cars don't
for (const side of [-1, 1]) put('bollard', STAIR.x + side * 0.7, STAIR.foot + STAIR.run + 0.7, [0.3, 1, 0.3], 0, 0);
// posts along the quay, near enough together to keep a car out of the canal
export const QUAY = { x0: GATE.x0 - 2, x1: GATE.x1 + 2, z0: WATERLINE, z1: 77.6 };
for (let x = QUAY.x0 + 0.4; x < QUAY.x1; x += 1.9) put('bollard', x, QUAY.z1 - 0.6, [0.3, 1, 0.3], 0, QUAY_Y);
put('sluice', (GATE.x0 + GATE.x1) / 2, GATE.sluice, [GATE.x1 - GATE.x0 + 2.4, 7.1, 1.2], 0, QUAY_Y, false);

const quay: DeckSlabDef = { id: `${ID}_quay`, label: 'Canal Drain Quay', x: (QUAY.x0 + QUAY.x1) / 2, z: (QUAY.z0 + QUAY.z1) / 2, width: QUAY.x1 - QUAY.x0, depth: QUAY.z1 - QUAY.z0, topY: QUAY_Y, thickness: 0.6, color: 0x9c968b };
const props: PropDef[] = pieces.map((p) => ({ id: p.id, kind: 'partition', x: p.x, z: p.z, baseY: p.y, width: p.width, depth: p.depth, height: p.height, yaw: 0, color: 0xa29c91, solid: p.solid !== false }));

export const HARBOR_TUNNELS = digTunnel({ id: ID, name: TUNNELS_NAME, rooms, ramps, openings, exits, lamps, ceilingY: ROOF,
  gaps: [box('gate_mouth', GATE.x0, GATE.x1, WATERLINE, WATERLINE + 1)] });

/* ---------------- places ---------------- */
const yaw = { north: Math.PI, south: 0, east: Math.PI / 2, west: -Math.PI / 2 };
const at = (x: number, z: number, facing: number, baseY = 0) => ({ x, z, baseY, yaw: facing });
/**
 * The Cracker's mark (#15), sprayed on the walls that lead to him: the spot on the wall, the way it faces and the floor
 * under it. Which way its arrow goes is worked out from the tunnels' roads (data/cracker.ts).
 */
const onRamp = (foot: number, up: number, length = RAMP, top = 0) => FLOOR + ((top - FLOOR) * Math.abs(up - foot)) / length;
const markAt = (x: number, z: number, nx: number, nz: number, floor = FLOOR) => at(x, z, Math.atan2(nx, nz), floor);
const CRACKER_MARKS: Record<string, ReturnType<typeof at>> = {
  // on the way down from the street, and again at the foot
  works_ramp: markAt(-182.5, WAY_IN + PORTAL_WIDE / 2, 0, -1, onRamp(PORTAL_FOOT, -182.5)), works_foot: markAt(-159, WAY_IN + h, 0, -1),
  exchange_ramp: markAt(WEST + h, -155, -1, 0, onRamp(EXCHANGE_FOOT, -155)), exchange_foot: markAt(WEST + h, -134, -1, 0),
  port_ramp: markAt(PORT_X - h, 17, 1, 0, onRamp(PORT_FOOT, 17)), port_foot: markAt(PORT_X - h, -10, 1, 0),
  drain_ramp: markAt(DRAIN_FOOT + 8, DRAIN_Z - h, 0, 1, onRamp(0, 8, DRAIN_RUN, QUAY_Y)), drain_foot: markAt(DRAIN_X + h, 22, -1, 0),
  stairs_foot: markAt(STAIR.x - STAIR.w / 2, -34, 1, 0),
  // along the lines, wherever you could take a wrong turn
  works_turn: markAt(WEST + h, WAY_IN - 4.6, -1, 0), stairs_turn: markAt(-63, SOUTH - h, 0, 1),
  drain_line: markAt(-190, SOUTH - h, 0, 1), drain_turn: markAt(WEST + h, -60, -1, 0),
  port_line: markAt(140, SOUTH - h, 0, 1), port_turn: markAt(30, SOUTH - h, 0, 1), east_line: markAt(EAST - h, -58, 1, 0),
  // and on his own line, from both ends
  north_west: markAt(-126, NORTH - h, 0, 1), north_mid: markAt(-106, NORTH + h, 0, -1), den_west: markAt(-74, NORTH + h, 0, -1),
  north_east: markAt(-32, NORTH - h, 0, 1), den_east: markAt(-62, NORTH + h, 0, -1),
};
const site: Site = {
  id: ID, district: DISTRICT, tierHint: 'exterior',
  nodes: {
    portal_foot: at(PORTAL_FOOT + 3, WAY_IN, yaw.east, FLOOR),
    bay: at(-156, WAY_IN - 16, yaw.north, FLOOR),
    /** Where a buyer stands at the armoured truck's side hatch (#397) */
    truck_counter: at(-162.2, WAY_IN - 22.6, yaw.north, FLOOR),
    truck_keeper: at(-162.2, WAY_IN - 24.6, yaw.south, FLOOR),
    /** The Cracker behind his bench, and where a customer stands */
    cracker: at(DEN_X, DEN_BENCH + 1, yaw.north, FLOOR),
    cracker_counter: at(DEN_X, DEN_BENCH - 1.05, yaw.south, FLOOR),
    ...Object.fromEntries(Object.entries(CRACKER_MARKS).map(([key, spot]) => [`cracker_mark_${key}`, spot])),
    ...Object.fromEntries(PARKING.map((p, i) => [`bay_parking_${i + 1}`, at(p.x, p.z, p.nose === 'north' ? yaw.north : yaw.west, FLOOR)])),
    exit_works: at(PORTAL_TOP - 5, WAY_IN, yaw.west),
    exit_exchange: { ...at(WEST, EXCHANGE_TOP - 5, yaw.north), approach: { roadNodeId: 'alder_link', via: [{ x: WEST + 6, y: 0, z: EXCHANGE_TOP - 7 }] } },
    exit_port: { ...at(PORT_X, PORT_TOP + 3, yaw.south), approach: { roadNodeId: node('port_road'), via: [] } },
    exit_drain: { ...at(DRAIN_TOP + 3, DRAIN_Z, yaw.east), approach: { roadNodeId: node('drain_road'), via: [] } },
    exit_alley: { ...at(STAIR.x, STAIR.foot + STAIR.run + 2, yaw.south), approach: { roadNodeId: 'n_mw', via: [{ x: STAIR.x - 3.2, y: 0, z: SOUTH }, { x: STAIR.x - 3.2, y: 0, z: STAIR.foot + STAIR.run + 2 }] } },
    quay: at((QUAY.x0 + QUAY.x1) / 2, QUAY.z0 + 2, yaw.north, QUAY_Y),
  },
};

export function addTunnelNetwork(city: CityConfig): CityConfig {
  return {
    ...city,
    tunnels: [...(city.tunnels ?? []), HARBOR_TUNNELS],
    decks: [...city.decks, quay],
    props: [...city.props, ...props],
    roadGraph: withTunnelRoads(city.roadGraph),
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      tunnel_portal: { siteId: ID, nodeId: 'portal_foot' },
      tunnel_bay: { siteId: ID, nodeId: 'bay' },
      tunnel_truck: { siteId: ID, nodeId: 'truck_counter' },
      cracker: { siteId: ID, nodeId: 'cracker' },
      cracker_counter: { siteId: ID, nodeId: 'cracker_counter' },
      ...Object.fromEntries(Object.keys(CRACKER_MARKS).map((key) => [`cracker_mark_${key}`, { siteId: ID, nodeId: `cracker_mark_${key}` }])),
      ...Object.fromEntries((Object.keys(EXIT_SIGNS) as ExitKey[]).map((key) => [`tunnel_exit_${key}`, { siteId: ID, nodeId: `exit_${key}` }])),
      tunnel_quay: { siteId: ID, nodeId: 'quay' },
    },
    // lamps and bins stay out of the way where a ramp meets the road
    kerbGates: [...(city.kerbGates ?? []), { axis: 'x', at: 40, from: PORT_X - 6, to: PORT_X + 6 }, { axis: 'x', at: 57, from: -198, to: -185 }, { axis: 'z', at: -127, from: -186, to: -175 }],
  };
}

import type { SolidBox } from '../sim/math';
import type { CityConfig, DeckSlabDef, ParapetDef, PillarDef, PropDef, RampDef, SpawnPointDef } from './types';
import type { Site } from './sites';

/**
 * The multi-storey car park between Harbor Blvd and the Scaffolding Alley (#642): two pairs of long ramps, one above
 * the other, either side of a flat middle. In from Midtown Cross, up the west side, round the north end and up the east
 * side to the roof. Then down the west side, round the south end, down the east side and out to the North Ring. The way
 * up and the way down only meet on the roof.
 */
export const GARAGE_ID = 'garage';
/** The outer edge, the middle between the ramps, and where the ramps start and stop */
export const HALL = { x0: 14, x1: 46, z0: -119, z1: -57 } as const;
export const MIDDLE = { x0: 22, x1: 38 } as const;
export const RAMPS = { north: -97.5, south: -73.5 } as const;
export const STOREY = 4;
export const THICK = 0.4;
/** The low walls along every open edge */
export const WALL = { height: 0.9, thick: 0.35 } as const;
export const LANE = { west: (HALL.x0 + MIDDLE.x0) / 2, east: (MIDDLE.x1 + HALL.x1) / 2, width: MIDDLE.x0 - HALL.x0 } as const;
/** The lowest headroom, where the roof reaches out over the foot of a ramp for the bridge to the scrapyard's roof */
export const LINTEL_Z = -93.1;
export const BRIDGE_Z = -96.4;
const BRIDGE = { z0: BRIDGE_Z - 3.2, z1: BRIDGE_Z + 3.2 } as const;
/** Up to here the slabs replace the old, smaller garage. Beyond it they are laid over pavement and lots. */
const OLD = { z0: -102, z1: -62 } as const;

const mid = (a: number, b: number) => (a + b) / 2;
const CONCRETE = [0x9b9994, 0xa8a6a1], WALLS = [0x8a8883, 0x96948e], COLUMN = 0x7c7b77;

const slab = (id: string, label: string, floor: 1 | 2, x0: number, x1: number, z0: number, z1: number, overStreet?: DeckSlabDef['overStreet']): DeckSlabDef => ({
  id: `${GARAGE_ID}_d${floor}_${id}`, label: `Garage Deck ${floor} ${label}`, x: mid(x0, x1), z: mid(z0, z1), topY: floor * STOREY, thickness: THICK,
  width: x1 - x0, depth: z1 - z0, color: CONCRETE[floor - 1], ...(overStreet ? { overStreet } : {}),
});
export const decks: DeckSlabDef[] = [
  slab('far_north', 'North End', 1, HALL.x0, HALL.x1, HALL.z0, OLD.z0, true),
  slab('north', 'North', 1, HALL.x0, HALL.x1, OLD.z0, RAMPS.north),
  slab('east', 'Middle', 1, MIDDLE.x0, MIDDLE.x1, RAMPS.north, RAMPS.south),
  slab('south', 'South', 1, HALL.x0, HALL.x1, RAMPS.south, OLD.z1, 'lamps'),
  slab('far_south', 'South End', 1, HALL.x0, HALL.x1, OLD.z1, HALL.z1, true),
  slab('far_north', 'North End', 2, HALL.x0, HALL.x1, HALL.z0, OLD.z0, true),
  slab('north', 'North', 2, HALL.x0, MIDDLE.x1, OLD.z0, RAMPS.north),
  slab('ne', 'Bridge Approach', 2, MIDDLE.x1, HALL.x1, OLD.z0, LINTEL_Z),
  slab('west', 'Middle', 2, MIDDLE.x0, MIDDLE.x1, RAMPS.north, RAMPS.south),
  slab('south', 'South', 2, HALL.x0, HALL.x1, RAMPS.south, OLD.z1),
  slab('far_south', 'South End', 2, HALL.x0, HALL.x1, OLD.z1, HALL.z1, true),
];

const ramp = (id: string, name: string, x: number, floor: 0 | 1, up: 'north' | 'south', to: string): RampDef => ({
  id: `ramp_garage_${id}`, name, category: 'garage', x, z: mid(RAMPS.north, RAMPS.south), baseY: floor * STOREY, topY: (floor + 1) * STOREY,
  length: RAMPS.south - RAMPS.north, width: LANE.width, dirX: 0, dirZ: up === 'north' ? -1 : 1, ease: 4, walled: true,
  // only the lower ones stand on the floor: there is a lane under each upper one
  solidBase: floor === 0, color: 0x7c7a75, stripeColor: 0xe6b43c, landingTargetId: `${GARAGE_ID}_${to}`, approachClearance: 7,
});
export const ramps: RampDef[] = [
  ramp('1', 'Garage Up Ramp 0 → 1', LANE.west, 0, 'north', 'd1_north'),
  ramp('2', 'Garage Up Ramp 1 → 2', LANE.east, 1, 'south', 'd2_south'),
  ramp('down_2', 'Garage Down Ramp 2 → 1', LANE.west, 1, 'north', 'd2_north'),
  ramp('down_1', 'Garage Down Ramp 1 → 0', LANE.east, 0, 'south', 'd1_south'),
];

/** Columns stand in the walls and between the parking bays, never on a lane */
const EDGE = 0.3;
export const COLUMN_X = [HALL.x0 + EDGE, MIDDLE.x0, mid(MIDDLE.x0, MIDDLE.x1), MIDDLE.x1, HALL.x1 - EDGE] as const;
/** Parking bays along the north end: their depth, and the row of columns at their mouth */
export const BAY = { depth: 5.2, width: 2.46 } as const;
const BAY_ROW = HALL.z0 + WALL.thick + BAY.depth;
const spots: [number, number][] = [
  ...COLUMN_X.map((x): [number, number] => [x, HALL.z0 + EDGE]),
  // none in the middle, where a fast car runs wide
  ...COLUMN_X.filter((_, i) => i !== 2).map((x): [number, number] => [x, BAY_ROW]),
  // at the ends of the ramps they stand back from the lane
  ...[RAMPS.north, RAMPS.south].flatMap((z) => [MIDDLE.x0 + 1, MIDDLE.x1 - 1].map((x): [number, number] => [x, z])),
  ...[MIDDLE.x0, MIDDLE.x1].map((x): [number, number] => [x, mid(RAMPS.north, RAMPS.south)]),
  ...COLUMN_X.map((x): [number, number] => [x, HALL.z1 - EDGE]),
];
export const pillars: PillarDef[] = [0, 1].flatMap((floor) => spots.map(([x, z], i) => ({
  id: `pil_${floor + 1}${String(i + 1).padStart(2, '0')}`, x, z, baseY: floor * STOREY, topY: (floor + 1) * STOREY - THICK, width: 0.6, depth: 0.6,
  color: COLUMN, ...(z < OLD.z0 || z > OLD.z1 ? { overStreet: true } : {}),
})));

const wall = (id: string, floor: 1 | 2, axis: 'x' | 'z', at: number, from: number, to: number): ParapetDef => ({
  id: `para_d${floor}_${id}`, x: axis === 'x' ? mid(from, to) : at, z: axis === 'x' ? at : mid(from, to), baseY: floor * STOREY, height: WALL.height,
  width: axis === 'x' ? to - from : WALL.thick, depth: axis === 'x' ? WALL.thick : to - from, color: WALLS[floor - 1],
});
const inset = WALL.thick / 2;
export const parapets: ParapetDef[] = ([1, 2] as const).flatMap((floor) => [
  wall('n', floor, 'x', HALL.z0 + inset, HALL.x0, HALL.x1), wall('s', floor, 'x', HALL.z1 - inset, HALL.x0, HALL.x1),
  wall('w_n', floor, 'z', HALL.x0 + inset, HALL.z0, RAMPS.north), wall('w_s', floor, 'z', HALL.x0 + inset, RAMPS.south, HALL.z1),
  wall('e_n', floor, 'z', HALL.x1 - inset, HALL.z0, floor === 2 ? BRIDGE.z0 : RAMPS.north), wall('e_s', floor, 'z', HALL.x1 - inset, RAMPS.south, HALL.z1),
  // either side of the middle, where a car would drop onto a ramp
  wall('m_w', floor, 'z', MIDDLE.x0, RAMPS.north, RAMPS.south), wall('m_e', floor, 'z', MIDDLE.x1, floor === 2 ? LINTEL_Z : RAMPS.north, RAMPS.south),
]).concat(
  // the closed ends of the roof's two openings
  wall('w_end', 2, 'x', RAMPS.south + inset, HALL.x0, MIDDLE.x0), wall('e_end', 2, 'x', LINTEL_Z - inset, MIDDLE.x1, HALL.x1),
);

/** Low walls at street level. The south side is open to Midtown Cross, and the north-east corner to the North Ring. */
const curb = (id: string, axis: 'x' | 'z', at: number, from: number, to: number): PropDef => ({
  id: `${GARAGE_ID}_wall_${id}`, kind: 'partition', x: axis === 'x' ? mid(from, to) : at, z: axis === 'x' ? at : mid(from, to), baseY: 0, height: WALL.height,
  width: axis === 'x' ? to - from : WALL.thick, depth: axis === 'x' ? WALL.thick : to - from, yaw: 0, color: 0x8a8883, solid: true,
});
export const BOOTH = { x: 24.1, z: HALL.z1 - 2.2, width: 1.8, depth: 2.6, height: 2.6 } as const;
export const props: PropDef[] = [
  curb('north', 'x', HALL.z0 + inset, HALL.x0, MIDDLE.x1), curb('west_n', 'z', HALL.x0 + inset, HALL.z0, RAMPS.north), curb('west_s', 'z', HALL.x0 + inset, RAMPS.south, HALL.z1),
  curb('south', 'x', HALL.z1 - inset, MIDDLE.x1, HALL.x1), curb('east_s', 'z', HALL.x1 - inset, RAMPS.south, HALL.z1),
  { id: `${GARAGE_ID}_booth`, kind: 'counter', ...BOOTH, baseY: 0, yaw: 0, color: 0xd8c48c, solid: true },
];

/** How high above its base a walled ramp's slope is, straight from one end to the other: close enough for its walls */
const SLICES = 24;
/** The walls down both sides of each ramp, in short pieces that climb with it */
export const solids: SolidBox[] = ramps.flatMap((r) => [-1, 1].flatMap((side) => Array.from({ length: SLICES }, (_, i): SolidBox => {
  const long = r.length / SLICES, z = r.z - r.length / 2 + long * i, up = r.dirZ > 0 ? i : SLICES - 1 - i;
  const at = r.x + side * (LANE.width / 2 - inset), low = r.baseY + (STOREY * up) / SLICES;
  return { id: `${r.id}_wall_${side}_${i}`, minX: at - inset, maxX: at + inset, minZ: z, maxZ: z + long, minY: low - THICK, maxY: low + WALL.height + STOREY / SLICES };
})));

/* ---------------- parking ---------------- */
/** A painted bay: its middle, and which way a parked car's nose points */
export interface ParkingBay { x: number; z: number; floor: 0 | 1 | 2; yaw: number }
const spread = (n: number, i: number, from: number, to: number) => from + ((to - from) * (i + 0.5)) / n;
/** Three bays between each two columns along the north end */
const northBays = (floor: 0 | 1 | 2, from: number, to: number): ParkingBay[] => [0, 1, 2, 3].slice(from, to).flatMap((k) =>
  [0, 1, 2].map((i) => ({ x: spread(3, i, COLUMN_X[k] + 0.3, COLUMN_X[k + 1] - 0.3), z: HALL.z0 + WALL.thick + BAY.depth / 2, floor, yaw: Math.PI })));
const MIDDLE_BAYS = 9;
const middleBays = (floor: 0 | 1 | 2, side: 'west' | 'east'): ParkingBay[] => Array.from({ length: MIDDLE_BAYS }, (_, i) => ({
  x: side === 'west' ? MIDDLE.x0 + WALL.thick / 2 + BAY.depth / 2 : MIDDLE.x1 - WALL.thick / 2 - BAY.depth / 2,
  z: spread(MIDDLE_BAYS, i, RAMPS.north + 0.4, RAMPS.south - 0.4), floor, yaw: side === 'west' ? -Math.PI / 2 : Math.PI / 2,
}));
export const bays: ParkingBay[] = [
  ...northBays(0, 0, 3), ...middleBays(0, 'west'), ...middleBays(0, 'east'),
  ...northBays(1, 0, 4), ...middleBays(1, 'west'), ...middleBays(1, 'east'),
  // the way across the roof needs the whole middle
  ...northBays(2, 0, 4),
];
const bay = (floor: number, x: number, z: number) => bays.filter((b) => b.floor === floor)
  .reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
const parked: { node: string; at: ParkingBay; car: Pick<SpawnPointDef, 'id' | 'archetype' | 'label' | 'color' | 'accentColor'> }[] = [
  { node: 'bay_ground', at: bay(0, 24, -90), car: { id: 'parked_garage_van', archetype: 'van', label: 'Courier Van', color: 0xd9d2c0, accentColor: 0x2f6fa8 } },
  { node: 'bay_first', at: bay(1, 35, -92), car: { id: 'parked_garage_coupe', archetype: 'coupe', label: 'Office Coupe', color: 0x7a2f3a, accentColor: 0xd8c48c } },
  { node: 'bay_roof', at: bay(2, 26, -118), car: { id: 'parked_garage_sedan', archetype: 'sedan', label: 'Long-Stay Sedan', color: 0x3f6f5f, accentColor: 0xe8e6df } },
];

/* ---------------- the way round ---------------- */
type Stop = [x: number, y: number, z: number];
const one = STOREY, two = STOREY * 2;
/** Half round an end of the building on one floor: from x `from` to x `to`, `deep` metres past z `at` */
const bend = (y: number, from: number, to: number, at: number, deep: number): Stop[] => Array.from({ length: 9 }, (_, i) => {
  const a = (Math.PI * i) / 8;
  return [mid(from, to) + ((from - to) / 2) * Math.cos(a), y, at + deep * Math.sin(a)];
});
/** Across the roof the lane swings from one side of the middle to the other, so both bends stay wide */
const SWING = { in: MIDDLE.x0 + 4, out: MIDDLE.x1 - 2.6 } as const;
const ACROSS = { from: RAMPS.south + 1, to: RAMPS.north - 3 } as const;
const across: Stop[] = Array.from({ length: 9 }, (_, i) => [
  mid(SWING.in, SWING.out) - ((SWING.out - SWING.in) / 2) * Math.cos((Math.PI * i) / 8), two, ACROSS.from + ((ACROSS.to - ACROSS.from) * i) / 8]);
/** Off the roof: a quarter turn that has the car straight again before the narrow scaffold bridge */
const TURN = 9;
const toBridge: Stop[] = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI * i) / 10;
  return [SWING.in + TURN * (1 - Math.cos(a)), two, BRIDGE_Z + TURN * (1 - Math.sin(a))];
});
/**
 * The middle of the lanes, for whoever wants to drive the whole way round and for the GPS: from the street up to the
 * roof, then down and out.
 */
export const LANES = {
  up: [
    [LANE.west, 0, -46], [LANE.west, 0, RAMPS.south], ...bend(one, LANE.west, LANE.east, RAMPS.north, -12),
    [LANE.east, two, RAMPS.south], ...bend(two, LANE.east, SWING.in, ACROSS.from, 8.6),
  ] as Stop[],
  down: [
    ...across, ...bend(two, SWING.out, LANE.west, ACROSS.to, -8.7).slice(1), [LANE.west, two, RAMPS.north],
    ...bend(one, LANE.west, LANE.east, RAMPS.south, 11),
    [LANE.east, 0, RAMPS.north], [LANE.east, 0, HALL.z0], [LANE.east, 0, -128],
  ] as Stop[],
  /** Off the roof, over the scaffold bridge */
  bridge: [[SWING.in, two, ACROSS.from], ...toBridge, [HALL.x1, two, BRIDGE_Z], [HALL.x1 + 14, two, BRIDGE_Z]] as Stop[],
};
const roofOut = LANES.down.slice(1, -1).map(([x, y, z]) => ({ x, y, z }));
/** Where the way down reaches the first floor */
const first = roofOut.findIndex((p) => p.y === one);
const exitFrom = (from: number) => ({ roadNodeId: 'n_nc', via: [...roofOut.slice(from), { x: LANE.east, y: 0, z: -132 }] });
/** The GPS finds its way out of the upper floors */
export const gpsExits: NonNullable<CityConfig['gpsExits']> = Object.fromEntries([
  ...decks.map((d) => [d.id, exitFrom(d.topY > STOREY ? 0 : first)]),
  ['ramp_garage_1', exitFrom(first)], ['ramp_garage_down_2', exitFrom(first)], ['ramp_garage_2', exitFrom(0)], ['ramp_garage_down_1', exitFrom(roofOut.length - 2)],
]);

/** Lamps and street furniture slide along the kerb to clear the way in and the way out */
const kerbGates: NonNullable<CityConfig['kerbGates']> = [
  { axis: 'x', at: -54.5, from: HALL.x0 + 0.5, to: MIDDLE.x0 + 0.5 }, { axis: 'x', at: -122.5, from: MIDDLE.x1 - 0.5, to: HALL.x1 + 0.5 },
];

/** Adds what the foundation layer has no list for: the parked cars, the exits and the kerbs */
export function addParkingGarage(city: CityConfig): CityConfig {
  const site: Site = {
    id: 'garage_floors', district: 'Scrapyard & Auto District', tierHint: 'exterior',
    nodes: {
      ...Object.fromEntries(parked.map(({ node, at }) => [node, { x: at.x, z: at.z, baseY: at.floor * STOREY, yaw: at.yaw }])),
      way_in: { x: LANE.west, z: -50, baseY: 0, yaw: Math.PI },
      way_out: { x: LANE.east, z: HALL.z0, baseY: 0, yaw: Math.PI },
      roof: { x: mid(MIDDLE.x0, MIDDLE.x1), z: mid(RAMPS.north, RAMPS.south), baseY: two, yaw: Math.PI },
    },
  };
  return {
    ...city,
    sites: [...city.sites, site],
    placements: { ...city.placements, ...Object.fromEntries(parked.map(({ node, car }) => [car.id, { siteId: site.id, nodeId: node }])) },
    spawns: [...city.spawns, ...parked.map(({ node, car }) => ({ ...car, kind: 'street_car' as const, ...site.nodes[node] }))],
    solids: [...(city.solids ?? []), ...solids],
    kerbGates: [...(city.kerbGates ?? []), ...kerbGates],
    gpsExits: { ...city.gpsExits, ...gpsExits },
  };
}

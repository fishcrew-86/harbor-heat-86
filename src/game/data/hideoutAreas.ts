import { ISLAND_DOCK_Y } from './exchangeTerrain';
import type { Site } from './sites';
import { starterBayPlacementIds } from './starterGarages';
import type { BuildingDef, CityConfig, DeckSlabDef, DistrictDef, DoorSide, PillarDef, PropDef, RampDef, RoadDef, VehicleArchetypeId } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Upgrade hideout areas (#108, ADR-018): a fenced compound of three or four drive-in units next to each other. Each
 * compound has one vehicle gate off the road (the chokepoint), a side gate for people on foot, cover in the yard, and
 * a stair up to a roof walk along the units, behind a parapet that looks out over the gate (overwatch).
 *
 * Authored in compound-local metres: u runs along the road fence, v runs from the road fence inward. Each unit is its
 * own garage bay (bayIndex 9 on), so a raid on one unit leaves its neighbours alone (#99), and `&bay=N` starts there.
 * A compound can stand on a raised podium (`level`), or back onto the water with a jetty (`jetty`).
 */
interface LocalBox {
  id: string;
  kind: PropDef['kind'];
  u: number;
  v: number;
  du: number;
  dv: number;
  height: number;
  color: number;
  solid?: boolean;
}

export interface HideoutArea {
  id: string;
  name: string;
  /** what each unit is called, numbered: its neon sign or door plate */
  unitName: string;
  district: string;
  zone: DistrictDef['zone'];
  /** the middle of the road fence, and which side of the compound the road is on */
  x: number;
  z: number;
  road: DoorSide;
  /** the road-graph node the way in starts from; an island compound starts from its `dock` instead (#109) */
  roadNode?: string;
  /** an island compound's dock Site: its `landing` node starts the way in, and a boat waits at its `berth` */
  dock?: string;
  /** world points (x, z, and y where it isn't the ground) from the road node or dock to the road outside the gate */
  roadVia: [number, number, number?][];
  units: number;
  unitW: number;
  unitD: number;
  unitH: number;
  yard: number;
  gateU: number;
  color: number;
  roofColor: number;
  accents: number[];
  cover: LocalBox[];
  street?: RoadDef;
  landmark?: BuildingDef;
  /** a raised podium: the whole compound stands this high on posts, reached by a car ramp up to the gate */
  level?: number;
  /** a boardwalk behind the units with a slip out over the water from each one */
  jetty?: boolean;
  /** cars left parked here that can be driven off (#942), on the compound's own ground or on the street level under its podium */
  cars?: ParkedCar[];
}
interface ParkedCar { id: string; archetype: VehicleArchetypeId; label: string; color: number; accentColor: number; u: number; v: number; nose: 'units' | 'road' | 'along'; under?: boolean }

const FENCE = 0x8a9396;
/** the sea's surface, where the boats at the jetty float */
const WATER_Y = -1.8;
/** how many of a jetty's slips hold a drivable speedboat (#233) */
const DRIVABLE_BOATS = 2;
const NORMAL: Record<DoorSide, [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const box = (id: string, kind: PropDef['kind'], u: number, v: number, du: number, dv: number, height: number, color: number): LocalBox =>
  ({ id, kind, u, v, du, dv, height, color });
/** a parked car or wreck: a low body with its cabin set back on top (the cabin box stands inside the body's footprint) */
const car = (id: string, u: number, v: number, alongU: boolean, color: number): LocalBox[] => {
  const [du, dv] = alongU ? [4.6, 1.9] : [1.9, 4.6];
  const [cu, cv] = alongU ? [2.3, 1.6] : [1.6, 2.3];
  return [box(`${id}_body`, 'crate', u, v, du, dv, 0.85, color),
    { ...box(`${id}_cabin`, 'crate', u - (alongU ? 0.3 : 0), v - (alongU ? 0 : 0.3), cu, cv, 1.4, 0x2a3038), solid: false }];
};
/** a parked van side-on to the yard: a tall box body you can crouch behind, read from the street over the fence */
const van = (id: string, u: number, v: number, alongU: boolean, color: number): LocalBox =>
  box(`${id}_van`, 'crate', u, v, alongU ? 5.2 : 2.1, alongU ? 2.1 : 5.2, 2.3, color);
/** a stack of loaded pallets, a cluster of oil drums and a stack of tyres: low cover dressed by hideoutAreaDressing */
const pallets = (id: string, u: number, v: number, height = 1.5): LocalBox => box(`${id}_pallets`, 'crate', u, v, 1.4, 1.2, height, 0x9a7a4e);
const drums = (id: string, u: number, v: number, color = 0x3f6b8a): LocalBox => box(`${id}_drums`, 'crate', u, v, 1.6, 1.6, 1.0, color);
const tyres = (id: string, u: number, v: number): LocalBox => box(`${id}_tyres`, 'crate', u, v, 2, 2, 1.1, 0x2a2a2a);
/** a row of concrete jersey barriers across the yard */
const barriers = (id: string, u: number, v: number, count: number): LocalBox[] =>
  Array.from({ length: count }, (_, i) => box(`${id}_${i}`, 'partition', u + (i - (count - 1) / 2) * 2.1, v, 1.9, 0.6, 0.9, 0xb9b4a8));

export const HIDEOUT_AREAS: HideoutArea[] = [
  {
    // behind the Saltway Motor Inn, where the Outskirts highway runs on west past the chop shop
    id: 'motel_annex', name: 'Saltway Motel Annex', unitName: 'Annex', district: 'Outskirts Settlement', zone: 'outskirts', x: -232, z: 136, road: 'north',
    roadNode: 'n_ow', roadVia: [[-230, 124]], units: 4, unitW: 14, unitD: 16, unitH: 6, yard: 22, gateU: 2,
    color: 0xd8c3a0, roofColor: 0x7d746a, accents: [0x2fb5a8, 0xe0703a, 0xd9b23c, 0xc0507a],
    cover: [
      ...car('car_a', -18, 7, false, 0x7a3b2f),
      ...car('car_b', 13, 9, true, 0x35506b),
      box('ice_machine', 'counter', -27.2, 21.3, 1.4, 1.2, 1.9, 0xdde4e6),
      box('dumpster', 'dumpster', -27.5, 8, 3.2, 1.6, 1.5, 0x3d6f8f),
      ...barriers('barrier', 24, 2, 3),
      // more cover along the road fence either side of the gate: pale vans side-on to the highway stand out against
      // the units' dark fronts, so the yard reads as defended from across the road (#229)
      van('van', -16.5, 3.3, true, 0xe8e2d0),
      van('van_e', 27, 3.6, true, 0xd8e0e2),
      ...barriers('barrier_w', -20, 0.9, 3),
      pallets('gate_w', -5.5, 2.2),
      tyres('gate_e', 20.5, 5.5),
      drums('fence_e', 14.5, 2.2, 0xc0392b),
      ...barriers('barrier_m', -14, 10.5, 2),
    ],
    street: { id: 'motel_annex_highway', name: 'Outskirts Highway', x: -231, z: 124, width: 66, depth: 16, orientation: 'ew' },
    landmark: {
      id: 'bldg_saltway_motor_inn', name: 'Saltway Motor Inn', district: 'Outskirts Settlement', x: -288, z: 158, baseY: 0,
      width: 22, depth: 40, height: 7.5, color: 0xe2cfa8, accentColor: 0x2fb5a8,
    },
  },
  {
    // the scrapyard's overflow, where Midtown Street runs on east past the auto tower
    id: 'salvage_shed', name: 'Eastside Salvage Sheds', unitName: 'Salvage Shed', district: 'Scrapyard & Auto District', zone: 'city', x: 236, z: -56, road: 'south',
    roadNode: 'n_me', roadVia: [[218, -44]], units: 4, unitW: 14, unitD: 16, unitH: 6.5, yard: 22, gateU: 18,
    color: 0x8f8a7c, roofColor: 0x5d5a52, accents: [0xd9822b, 0x4f8fb8, 0xb5b03a, 0xa84a3a],
    cover: [
      ...car('wreck_a', -14, 8, true, 0x6a4a36),
      ...car('wreck_b', 4, 8, true, 0x4d5560),
      box('container', 'container', -25, 6, 2.6, 6, 2.6, 0x9a4a32),
      box('tyres', 'crate', 10, 3, 2, 2, 1.1, 0x2a2a2a),
      box('scrap_bin', 'dumpster', 26, 18, 3.2, 1.6, 1.5, 0x5a6a3a),
      ...barriers('barrier', 24, 3, 3),
      van('wreck', -3, 3, true, 0x7a6a52),
      pallets('yard', 9.5, 8.5),
      drums('fence_w', -20, 2.4, 0x8a4a2a),
      ...barriers('barrier_w', -6, 11, 2),
    ],
    street: { id: 'salvage_shed_street', name: 'Midtown Street', x: 233, z: -44, width: 70, depth: 18, orientation: 'ew' },
  },
  {
    // on the South Marsh shore past the County Hangars: boathouses with their backs to the sea and a slip behind each
    id: 'marsh_boathouse', name: 'Marsh Point Boathouses', unitName: 'Boathouse', district: 'South Marsh', zone: 'outskirts', x: 458, z: 318, road: 'west',
    roadNode: 'county_airstrip_access', roadVia: [[451, 190], [451, 310]], units: 3, unitW: 14, unitD: 16, unitH: 6, yard: 22, gateU: 8,
    color: 0x8a7a62, roofColor: 0x5e5a50, accents: [0x3f9fb0, 0xd9a03a, 0x7aa84a], jetty: true,
    cover: [
      ...car('pickup', -14, 8, true, 0x5a6b4a),
      box('trailer', 'crate', -21.5, 7, 2.4, 6.4, 1.2, 0x9aa3a6),
      box('net_crates', 'crate', -18, 2.5, 3, 1.6, 1.3, 0x7a6448),
      box('bait_freezer', 'counter', 14, 19, 1.6, 1.2, 1.4, 0xdde4e6),
      ...barriers('barrier', -2, 2.5, 2),
      ...car('car_b', 21, 4.6, true, 0x8a5a2f),
      pallets('fence_w', -8, 2.6),
      drums('fence_e', 23.5, 2.2, 0x3f8a6a),
      tyres('yard_w', -10.5, 10),
      ...barriers('barrier_m', -1, 10, 2),
      van('van', -12.5, 4.2, true, 0xd4dcd0),
    ],
    street: { id: 'marsh_boathouse_lane', name: 'Boathouse Lane', x: 451, z: 249, width: 7, depth: 126, orientation: 'ns' },
  },
  {
    // east of the financial core, off East Coast Road: lofts on a podium deck over a car park, reached by a ramp
    id: 'rooftop_loft', name: 'Coast Road Lofts', unitName: 'Loft', district: 'North Exchange', zone: 'city', x: 270, z: -200, road: 'north',
    roadNode: 'exchange_coast_junction', roadVia: [[272, -224]], units: 4, unitW: 14, unitD: 16, unitH: 8, yard: 22, gateU: 2, level: 4,
    color: 0xb7b9b4, roofColor: 0x5d6266, accents: [0xd04a8a, 0x3fb0c8, 0xe0a030, 0x8a6ad0],
    cover: [
      box('planter_a', 'planter', -9, 2.5, 3.2, 1.1, 0.9, 0x6b6a62),
      box('planter_b', 'planter', 12, 2.5, 3.2, 1.1, 0.9, 0x6b6a62),
      box('vent_stack', 'crate', -26, 18, 2.2, 2.2, 2.2, 0xa9aca6),
      ...barriers('barrier', 24, 2.5, 3),
      ...barriers('barrier_mid', -5, 9, 2),
      box('crates', 'crate', -26, 4, 2.4, 1.6, 1.4, 0x8a6a4a),
      pallets('fence_e', 18.5, 2.6),
      drums('yard_w', -13, 3, 0x6a4a8a),
      pallets('yard_w', -14.5, 6.2),
      tyres('yard_e', 8.5, 9.5),
    ],
    cars: [
      { id: 'deck_sedan', archetype: 'sedan', label: 'Loft Sedan', color: 0x2f3a4a, accentColor: 0xb9b4a8, u: -17, v: 8, nose: 'units' },
      { id: 'deck_coupe', archetype: 'coupe', label: 'Loft Coupe', color: 0x8a2f2f, accentColor: 0xe8e6df, u: 14, v: 9, nose: 'along' },
      { id: 'deck_van', archetype: 'van', label: 'Harbor Freight Van', color: 0xe2ddcc, accentColor: 0x3fb0c8, u: -22.5, v: 5, nose: 'units' },
      // residents' cars under the podium, between its columns and clear of the ramp
      { id: 'under_sedan', archetype: 'sedan', label: 'Resident\'s Sedan', color: 0x6b2f2f, accentColor: 0xb9b4a8, u: -15.7, v: 6.5, nose: 'road', under: true },
      { id: 'under_coupe', archetype: 'coupe', label: 'Resident\'s Coupe', color: 0x2f4a6b, accentColor: 0xd8c48c, u: 7.2, v: 6.5, nose: 'road', under: true },
      { id: 'under_pickup', archetype: 'pickup', label: 'Resident\'s Pickup', color: 0x8a8478, accentColor: 0x2f3a4a, u: 26, v: 6.5, nose: 'road', under: true },
    ],
  },
  {
    // on Lighthouse Island, across the causeway: the old coastguard station on the east shore, its roof looking out
    // over the landing strip, reached by a short lane off the end of the causeway (#232)
    id: 'lighthouse_station', name: 'Old Coastguard Station', unitName: 'Unit', district: 'Lighthouse Island', zone: 'city', x: 640, z: -196, road: 'west',
    roadNode: 'lighthouse_strip_junction', roadVia: [[634.5, -224], [634.5, -212]], units: 3, unitW: 14, unitD: 16, unitH: 6, yard: 22, gateU: 14,
    color: 0xd9d4c4, roofColor: 0x6b6f72, accents: [0xc0392b, 0x2f5f8a, 0xd9b23c],
    cover: [
      ...car('car_a', -12, 8, true, 0x2f5f8a),
      box('fuel_tank', 'container', -19, 3.5, 6, 2.4, 2.4, 0xd9d4c4),
      box('crates', 'crate', 4, 3, 2.4, 1.6, 1.4, 0x8a6a4a),
      box('dumpster', 'dumpster', -22, 19, 3.2, 1.6, 1.5, 0x3d6f8f),
      ...barriers('barrier', 0, 2.5, 2),
    ],
    street: { id: 'lighthouse_station_lane', name: 'Coastguard Lane', x: 634.5, z: -211, width: 7, depth: 14, orientation: 'ns' },
  },
  {
    // Smugglers' Cay (#109): weathered net sheds beside the dirt strip, reached by boat — a track runs up from the
    // dock at the cay's south tip to the gate, and the roof looks out over the strip
    id: 'cay_sheds', name: 'Cay Net Sheds', unitName: 'Cay Shed', district: "Smugglers' Cay", zone: 'city', x: 640, z: 340, road: 'west',
    dock: 'smugglers_cay_dock', roadVia: [[626, 413.1, ISLAND_DOCK_Y], [626, 412, -0.38], [626, 408], [634.5, 397], [634.5, 354]], units: 3, unitW: 14, unitD: 16, unitH: 6,
    yard: 22, gateU: -14, color: 0x9c7862, roofColor: 0x5e5a50, accents: [0xd9a03a, 0x3f9fb0, 0xb94a3a],
    cover: [
      ...car('jeep', -2, 9, true, 0x5a6b4a),
      box('net_crates', 'crate', 16, 3, 3, 1.6, 1.3, 0x7a6448),
      box('tyres', 'crate', 8, 3, 2, 2, 1.1, 0x2a2a2a),
      box('bait_freezer', 'counter', -22, 19, 1.6, 1.2, 1.4, 0xdde4e6),
      ...barriers('barrier', 22, 2.5, 2),
    ],
    street: { id: 'cay_sheds_track', name: 'Cay Track', x: 634.5, z: 377, width: 6, depth: 46, orientation: 'ns', surface: 'dirt' },
  },
  {
    // Rocky Island (#109): concrete bunkers on the island's east shoulder, a short walk up from the new dock
    id: 'rocky_bunkers', name: 'Rocky Point Bunkers', unitName: 'Bunker', district: 'Rocky Island', zone: 'city', x: -615, z: -226, road: 'north',
    dock: 'rocky_island_dock', roadVia: [[-585, -236, ISLAND_DOCK_Y], [-588, -236], [-601, -236]], units: 3, unitW: 14, unitD: 16, unitH: 5.5,
    yard: 22, gateU: 14, color: 0x919c9e, roofColor: 0x5d6266, accents: [0xc0392b, 0xd9b23c, 0x3f8fa8],
    cover: [
      ...car('car_a', -12, 8, true, 0x6a4a36),
      box('container', 'container', -21, 5, 2.6, 6, 2.6, 0x5a6a3a),
      box('crates', 'crate', 4, 3, 2.4, 1.6, 1.4, 0x8a6a4a),
      box('dumpster', 'dumpster', -22, 19, 3.2, 1.6, 1.5, 0x3d6f8f),
      ...barriers('barrier', 24, 2.5, 2),
    ],
    street: { id: 'rocky_bunkers_track', name: 'Bunker Track', x: -597, z: -235, width: 11, depth: 6, orientation: 'ew', surface: 'dirt' },
  },
];

/** The first upgrade unit's bay number, after the eight starter garages */
export const FIRST_UNIT_BAY = 9;

/** A compound's frame and measurements, shared by the map data and its render dressing */
export function hideoutAreaFrame(area: HideoutArea) {
  const [nx, nz] = NORMAL[area.road];
  const [rx, rz] = [-nz, nx];
  const at = (u: number, v: number) => ({ x: area.x + u * rx - v * nx, z: area.z + u * rz - v * nz });
  /** the compound's ground: the podium deck when it is raised */
  const G = area.level ?? 0;
  const { units: n, unitW: W, unitD: D, yard: Y, gateU } = area;
  /** the roof walk's surface: its slab sits 5 cm above the units' own roofs, so the two never fight */
  const H = G + area.unitH + 0.05;
  const rowW = n * W;
  const u0 = -(rowW + 5) / 2;
  const laneU = u0 + rowW;
  return {
    nx, nz, rx, rz, at, G, n, W, D, Y, gateU, H, rowW, u0, laneU,
    stairU: laneU + 2.5,
    hw: (rowW + 5) / 2 + 1.5,
    back: Y + D,
    gate: 8,
    sideGate: { v0: Y - 5, v1: Y - 3.4 },
    roofV: Y + 1.2,
    /** a raised compound's car ramp runs from the kerb straight up to the gate */
    RAMP: 16,
    yaw: (dx: number, dz: number) => Math.atan2(dx, dz),
  };
}

/**
 * Whether a vehicle at (x, z), heading `yaw`, should have a raised compound's ramp boom up (#229): on the ramp, or
 * pulling up to its foot from the road and facing up it. Traffic passing along the road leaves the boom shut.
 */
export function atHideoutRamp(area: HideoutArea, x: number, z: number, yaw: number): boolean {
  const f = hideoutAreaFrame(area);
  const dx = x - area.x;
  const dz = z - area.z;
  const u = dx * f.rx + dz * f.rz;
  const v = -(dx * f.nx + dz * f.nz);
  if (Math.abs(u - f.gateU) >= 4.5 || v <= -f.RAMP - 10 || v >= 1) return false;
  if (v > -f.RAMP - 1) return true;
  return Math.sin(yaw) * -f.nx + Math.cos(yaw) * -f.nz > 0.5;
}

function build(area: HideoutArea, firstBay: number) {
  const { nx, nz, rx, rz, at, G, n, W, D, Y, gateU, H, rowW, u0, laneU, stairU, hw, back, gate, sideGate, roofV, RAMP, yaw } = hideoutAreaFrame(area);
  const p3 = (u: number, v: number, y = G) => ({ ...at(u, v), y });
  const inward = yaw(-nx, -nz);
  const outward = yaw(nx, nz);
  const prop = (b: LocalBox, baseY = G): PropDef => ({
    id: `${area.id}_${b.id}`, kind: b.kind, ...at(b.u, b.v), baseY, yaw: 0, solid: b.solid ?? true, height: b.height, color: b.color,
    width: Math.abs(rx) * b.du + Math.abs(nx) * b.dv, depth: Math.abs(rz) * b.du + Math.abs(nz) * b.dv,
  });
  const deck = (id: string, label: string, u0: number, u1: number, v0: number, v1: number, topY: number, thickness: number, color: number): DeckSlabDef => {
    const c = at((u0 + u1) / 2, (v0 + v1) / 2);
    return { id: `${area.id}_${id}`, label, ...c, width: Math.abs(rx) * (u1 - u0) + Math.abs(nx) * (v1 - v0),
      depth: Math.abs(rz) * (u1 - u0) + Math.abs(nz) * (v1 - v0), topY, thickness, color };
  };

  const buildings: BuildingDef[] = Array.from({ length: n }, (_, i) => ({
    id: `${area.id}_unit_${i + 1}`, name: `${area.unitName} ${i + 1}`, district: area.district,
    ...at(u0 + W * (i + 0.5), Y + D / 2), baseY: G,
    width: Math.abs(rx) * W + Math.abs(nx) * D, depth: Math.abs(rz) * W + Math.abs(nz) * D, height: area.unitH,
    // every unit's name goes on the plate over its door, not in neon
    color: area.color, accentColor: area.accents[i % area.accents.length], noRoofBeacon: true, noNeonSign: true,
    interior: { doorSide: area.road, doorWidth: 7, doorHeight: 4.2, wallThickness: 0.6, floorColor: 0x5c6066, role: 'hideout',
      label: `${area.unitName.toUpperCase()} ${i + 1} — HIDEOUT` },
  }));

  const intoYard = [...area.roadVia.map(([x, z, y = 0]) => ({ x, y, z })),
    ...(G ? [p3(gateU, -RAMP - 2, 0), p3(gateU, -RAMP, 0), p3(gateU, 0), p3(gateU, 4)] : [p3(gateU, -4), p3(gateU, 4)])];
  /** the way in from the road, or from the island's dock (#109) */
  const approach = (via: { x: number; y: number; z: number }[]): NonNullable<SiteNode['approach']> =>
    area.dock ? { dock: { siteId: area.dock, nodeId: 'landing' }, via } : { roadNodeId: area.roadNode, via };
  /** the drive lane along the units' doors, kept clear of cover */
  const lane = Y - 8;
  const sites: Site[] = buildings.map((b, i) => {
    const uc = u0 + W * (i + 0.5);
    const node = (v: number, y: number, approach?: SiteNode['approach']): SiteNode => ({ ...at(uc, v), baseY: G, yaw: y, ...(approach ? { approach } : {}) });
    return {
      id: b.id, district: area.district, tierHint: 'full_interior',
      nodes: {
        front_entry: node(Y, inward, approach([...intoYard, p3(gateU, lane), p3(uc, lane)])),
        packing_box: { ...at(uc + 2, Y - 2), baseY: G, yaw: outward },
        packing_crate: { ...at(uc + 3.1, Y - 2), baseY: G, yaw: outward },
        pickup_backup: { ...at(uc - 5, Y - 8), baseY: G, yaw: outward },
        return_parking: node(Y - 8, outward),
        return_walkway: node(Y + 4, inward),
        starter_parking: node(Y - 6, outward),
        parking: node(Y - 8, outward),
      },
    };
  });
  const roofRoute = [...intoYard, p3(stairU, Y - 12), p3(stairU, Y - 9.6), p3(stairU, Y + 4.6, H), p3(stairU, Y + 7, H),
    p3(laneU - 2, Y + 7, H), p3(laneU - 2, roofV, H)];
  /** the jetty: a boardwalk along the units' backs, and a slip out over the water behind each unit */
  const WALK = 4;
  const SLIP = 14;
  const JETTY_Y = 0.35;
  const slipUs = buildings.map((_, i) => u0 + W * (i + 0.5));
  const jettyRoute = [...intoYard, p3(gateU, Y - 12), p3(hw - 1.25, Y - 12), p3(hw - 1.25, back - 0.3, 0), p3(hw - 1.25, back + 0.3, JETTY_Y),
    p3(hw - 1.25, back + WALK / 2, JETTY_Y), p3(slipUs[0], back + WALK / 2, JETTY_Y)];
  const far = back + (area.jetty ? WALK + SLIP : 0);
  sites.push({
    id: area.id, district: area.district, tierHint: 'exterior',
    nodes: {
      gate: { ...at(gateU, 0), baseY: G, yaw: inward, approach: approach(intoYard.slice(0, -1)) },
      side_gate: { ...at(-hw, (sideGate.v0 + sideGate.v1) / 2), baseY: G, yaw: yaw(rx, rz) },
      overwatch: { ...at(laneU - 2, roofV), baseY: H, yaw: outward, approach: approach(roofRoute) },
      overwatch_west: { ...at(u0 + 3, roofV), baseY: H, yaw: outward },
      ...(area.jetty ? { jetty: { ...at(slipUs[0], far - 1.5), baseY: JETTY_Y, yaw: inward, approach: approach(jettyRoute) } } : {}),
    },
  });

  const fence = (id: string, ua: number, ub: number, va: number, vb: number): PropDef => prop(
    box(id, 'railing', (ua + ub) / 2, (va + vb) / 2, Math.max(Math.abs(ub - ua), 0.12), Math.max(Math.abs(vb - va), 0.12), 2.4, FENCE));
  const props: PropDef[] = [
    fence('fence_road_a', -hw, gateU - gate / 2, 0, 0),
    fence('fence_road_b', gateU + gate / 2, hw, 0, 0),
    // a jetty's fences run on down the boardwalk to the water, and leave its back open
    fence('fence_side_a', -hw, -hw, 0, sideGate.v0),
    fence('fence_side_b', -hw, -hw, sideGate.v1, area.jetty ? back + WALK : back),
    fence('fence_side_c', hw, hw, 0, area.jetty ? back + WALK : back),
    ...(area.jetty ? [] : [fence('fence_back', laneU, hw, back, back)]),
    { ...prop(box('yard_paving', 'rack_pad', 0, Y / 2, hw * 2 - 0.3, Y - 0.3, 0.04, 0x7c7d78)), solid: false },
    // the driveway in through the gate, darker than the yard, so the way in reads from the road
    { ...prop(box('driveway', 'rack_pad', gateU, (lane - (G ? 0 : 2.5)) / 2, gate - 0.4, lane + (G ? 0 : 2.5), 0.05, 0x3e4046)), solid: false },
    ...[-1, 1].map((side) => prop(box(`gatepost_${side}`, 'bollard', gateU + side * (gate / 2 + 0.25), 0, 0.5, 0.5, 2.4, 0xd9b23c))),
    // the sliding gate, in hazard yellow, run most of the way back along the inside of the fence: its end still
    // shows across the opening, so the way in reads as a gate that can shut
    prop(box('gate_leaf', 'partition', gateU + gate / 2 + 2.6, 0.45, gate, 0.1, 2.1, 0xd9b23c)),
    // yard lamps in the road-side corners, lighting the yard at night
    ...[-1, 1].map((side) => prop(box(`yard_lamp_${side}`, 'lamp', side * (hw - 0.6), 1, 0.3, 0.3, 4.6, 0x3a3f44))),
    // the side gate's posts, so the way in on foot reads from the street
    ...[sideGate.v0 - 0.25, sideGate.v1 + 0.25].map((v, i) => prop(box(`side_gatepost_${i}`, 'bollard', -hw, v, 0.4, 0.4, 2.4, 0xd9b23c))),
    ...area.cover.map((c) => prop(c)),
    // the roof walk: a parapet along the front and the far end (cover for overwatch), a railing round the stair head
    prop(box('parapet_front', 'partition', u0 + rowW / 2, Y + 0.15, rowW, 0.3, 1.05, 0x9d998f), H),
    prop(box('parapet_back', 'partition', u0 + rowW / 2, back - 0.15, rowW, 0.3, 0.7, 0x9d998f), H),
    prop(box('parapet_end', 'partition', u0 + 0.15, Y + D / 2, 0.3, D - 0.6, 1.05, 0x9d998f), H),
    prop(box('rail_stair_head', 'railing', hw - 0.4, Y + 4.6 + (D - 4.6) / 2, 0.15, D - 4.6, 1.1, 0x4b5153), H),
    prop(box('rail_stair_back', 'railing', (laneU + hw - 0.4) / 2, back - 0.1, hw - 0.4 - laneU, 0.15, 1.1, 0x4b5153), H),
    prop(box('roof_unit', 'crate', u0 + W * 1.5, Y + D * 0.6, 2.4, 1.8, 1.2, 0xb9bcb8), H),
    // a sandbag nest at each overwatch post: low walls either side of the firing spot behind the parapet
    ...[laneU - 2, u0 + 3].flatMap((u, i) => [-1, 1].map((side) =>
      prop(box(`sandbags_${i}_${side}`, 'partition', u + side * 1.6, roofV + 0.9, 0.7, 1.8, 0.95, 0xb8a47a), H))),
    // plant boxes behind the front parapet: cover along the roof walk
    ...[0.5, 2.5].map((k) => prop(box(`roof_plant_${k}`, 'planter', u0 + W * k, Y + 3, 2.2, 1.4, 1.1, 0x8f8c84), H)),
  ];
  const decks: DeckSlabDef[] = [
    deck('roof', `${area.name} roof`, u0, laneU, Y, back, H, 0.35, area.roofColor),
    deck('stair_head', `${area.name} roof walk`, laneU, hw - 0.3, Y + 4.6, back, H, 0.35, 0x5f6466),
  ];
  const ramps: RampDef[] = [{
    id: `${area.id}_roof_stair`, name: `${area.name} roof stair`, category: 'return', ...at(stairU, Y - 2.5), baseY: G, topY: H,
    length: 14.2, width: 3, dirX: -nx, dirZ: -nz, solidBase: false, stairs: true,
    color: 0x6c7173, stripeColor: area.accents[0], approachClearance: 3.2, landingTargetId: `${area.id}_stair_head`,
  }];
  const pillars: PillarDef[] = [
    { id: `${area.id}_stair_post`, ...at(hw - 0.5, back - 0.5), baseY: G, topY: H - 0.35, width: 0.35, depth: 0.35, color: 0x4b5153 },
  ];
  const post = (id: string, u: number, v: number, topY: number, size = 0.6): PillarDef =>
    ({ id: `${area.id}_${id}`, ...at(u, v), baseY: 0, topY, width: size, depth: size, color: 0x8d8b84 });
  if (G) {
    // the podium: one deck over the whole compound on a grid of columns, a car ramp up to the gate, and a stair
    // up the outside to the side gate
    const landing = { v0: sideGate.v0 - 1, v1: sideGate.v1 + 0.6 };
    decks.push(deck('podium', `${area.name} podium`, -hw, hw, 0, back, G, 0.5, 0x8f8e88),
      deck('side_landing', `${area.name} side stair`, -hw - 3.2, -hw, landing.v0, landing.v1, G, 0.25, 0x5f6466));
    ramps.push({
      id: `${area.id}_ramp`, name: `${area.name} ramp`, category: 'garage', ...at(gateU, -RAMP / 2), baseY: 0, topY: G, length: RAMP,
      width: 6.4, dirX: -nx, dirZ: -nz, solidBase: true, color: 0x7c7a75, stripeColor: 0xe6b43c, approachClearance: 10,
      landingTargetId: `${area.id}_podium`,
    }, {
      id: `${area.id}_side_stair`, name: `${area.name} side stair`, category: 'return', ...at(-hw - 1.6, landing.v0 - 6), baseY: 0, topY: G,
      length: 12, width: 2.4, dirX: -nx, dirZ: -nz, solidBase: false, stairs: true, color: 0x6c7173,
      stripeColor: area.accents[0], approachClearance: 3.2, landingTargetId: `${area.id}_side_landing`,
    });
    const cols = 6;
    const rows = 3;
    for (let i = 0; i <= cols; i++) {
      for (let j = 0; j <= rows; j++) pillars.push(post(`column_${i}_${j}`, -hw + 0.6 + (2 * hw - 1.2) * i / cols, 0.6 + (back - 1.2) * j / rows, G - 0.5));
    }
    // a guard booth at the foot of the ramp, beside its boom: the only way in for cars is watched
    props.push(prop(box('booth', 'crate', gateU - 6, -RAMP + 1.6, 2.2, 2.2, 2.7, 0xc9c6bd), 0));
    pillars.push(post('side_landing_post', -hw - 2.9, landing.v1 - 0.3, G - 0.25, 0.3));
  }
  if (area.jetty) {
    decks.push(deck('boardwalk', `${area.name} boardwalk`, -hw, hw, back, back + WALK, JETTY_Y, 0.3, 0x8e7453),
      ...slipUs.map((u, i) => deck(`slip_${i + 1}`, `${area.name} slip ${i + 1}`, u - 1.2, u + 1.2, back + WALK, far, JETTY_Y, 0.3, 0x8e7453)));
    // a boat tied up alongside each slip: a hull on the water with a wheelhouse on top; and each unit's boat door
    // in its back wall, opening onto its slip
    props.push(...slipUs.flatMap((u, i) => [
      prop(box(`boat_door_${i + 1}`, 'partition', u, back + 0.08, W - 5, 0.16, 4.4, 0x5f6e74), JETTY_Y),
      ...[-1, 1].map((side) => prop(box(`boat_door_${i + 1}_jamb_${side}`, 'partition', u + side * ((W - 5) / 2 + 0.25), back + 0.15, 0.5, 0.3, 4.8,
        area.accents[i % area.accents.length]), JETTY_Y)),
      // the first slips' boats are real speedboats you can take out (#233); the rest stay tied up
      ...(i < DRIVABLE_BOATS ? [] : [
        prop(box(`boat_${i + 1}_hull`, 'crate', u + 3.2, back + WALK + SLIP / 2, 2.6, 8, 1.75, [0xe8e4da, 0x2f5f8a, 0xb94a3a][i % 3]), WATER_Y),
        // the wheelhouse rises out of the hull, forward of the middle
        prop(box(`boat_${i + 1}_cabin`, 'crate', u + 3.2, back + WALK + SLIP / 2 + 1, 1.7, 2.3, 3.95, 0xd9d6cc), WATER_Y),
      ]),
      prop(box(`slip_${i + 1}_post`, 'bollard', u + 1, far - 0.4, 0.35, 0.35, 0.9, 0x5a4a38), JETTY_Y),
      // a dock lamp at the end of each slip
      prop(box(`slip_${i + 1}_lamp`, 'lamp', u - 1, far - 0.4, 0.25, 0.25, 3.2, 0x3a3f44), JETTY_Y),
    ]),
    // lamps along the boardwalk's water edge, between the slips and at either end
    ...Array.from({ length: n + 1 }, (_, i) =>
      prop(box(`boardwalk_lamp_${i}`, 'lamp', u0 + 0.6 + (rowW - 1.2) * i / n, back + WALK - 0.4, 0.25, 0.25, 3.6, 0x3a3f44), JETTY_Y)));
  }
  const [c0, c1] = [at(-hw - 2 - (G ? 4 : 0), G ? -RAMP - 2 : -2), at(hw + 2, far + 2)];
  const district: DistrictDef = {
    id: `dist_${area.id}`, name: area.name, zone: area.zone, color: '#c9a36a',
    minX: Math.min(c0.x, c1.x), maxX: Math.max(c0.x, c1.x), minZ: Math.min(c0.z, c1.z), maxZ: Math.max(c0.z, c1.z),
  };
  const bays = buildings.map((_, i) => {
    const { x, z, yaw: y } = sites[i].nodes.return_parking;
    return { bayIndex: firstBay + i, x, z, yaw: y, baseY: G, siteId: sites[i].id };
  });
  // a raised compound's sign stands at the foot of its ramp, clear of street poles; ground signs sit clear of the fence/gate
  const sign = { label: area.name.toUpperCase(), sublabel: `UNITS 1–${n}`,
    pos: G ? p3(gateU + 7.5, -RAMP + 1, 3.2) : p3(gateU + gate / 2 + 2.2, -1.6, 3.2), baseY: 0,
    yaw: outward, width: 3.6, color: '#2b3a3f' };
  // a compact number plate above the cyan lintel over each door
  const plates = buildings.map((b, i) => ({
    label: `${area.unitName.toUpperCase()} ${i + 1}`, sublabel: '', pos: p3(u0 + W * (i + 0.5), Y - 0.2, G + 5.75),
    baseY: G + 5.75 - 0.45, yaw: outward, width: 2.8, color: '#2b3a3f',
  }));
  const signs = [sign, ...plates];
  // each drivable boat's berth beside its slip, bow out to sea: a Site node, so its spawn goes through a Placement
  const boats = area.jetty ? slipUs.slice(0, DRIVABLE_BOATS).map((u, i) => {
    const nodeId = `boat_berth_${i + 1}`;
    sites.find(({ id }) => id === area.id)!.nodes[nodeId] = { ...at(u + 3.2, back + WALK + SLIP / 2), baseY: WATER_Y + 0.05, yaw: inward };
    return { placementId: `${area.id}_boat_${i + 1}`, siteId: area.id, nodeId, label: `${area.name.split(' ')[0]} Speedboat ${i + 1}` };
  }) : [];
  const cars = (area.cars ?? []).map(({ id, u, v, nose, under, ...car }) => {
    const nodeId = `parked_${id}`;
    sites.find((s) => s.id === area.id)!.nodes[nodeId] = { ...at(u, v), baseY: under ? 0 : G, yaw: { units: inward, road: outward, along: yaw(rx, rz) }[nose] };
    return { ...car, placementId: `parked_${area.id}_${id}`, siteId: area.id, nodeId };
  });
  return { buildings: area.landmark ? [...buildings, area.landmark] : buildings, sites, props, decks, ramps, pillars, district, bays, signs, boats, cars };
}

export function addHideoutAreas(city: CityConfig): CityConfig {
  let bay = FIRST_UNIT_BAY;
  const areas = HIDEOUT_AREAS.map((area) => {
    const built = build(area, bay);
    bay += area.units;
    return built;
  });
  const placements = { ...city.placements };
  for (const { bays } of areas) {
    for (const { bayIndex, siteId } of bays) {
      const ids = starterBayPlacementIds(bayIndex);
      placements[siteId + '_pickup_backup'] = { siteId, nodeId: 'pickup_backup' };
      placements[ids.entry] = { siteId, nodeId: 'front_entry' };
      placements[ids.parking] = { siteId, nodeId: 'return_parking' };
      placements[ids.returnWalkway] = { siteId, nodeId: 'return_walkway' };
    }
  }
  // an island compound's dock keeps a speedboat at its berth, so a crew whose home is out there can always get off it
  const islandBoats = HIDEOUT_AREAS.filter(({ dock }) => dock && city.sites.some(({ id }) => id === dock))
    .map((area) => ({ placementId: `${area.dock}_boat`, siteId: area.dock!, nodeId: 'mooring', label: `${area.district} Speedboat` }));
  const boats = [...areas.flatMap(({ boats }) => boats), ...islandBoats];
  for (const b of boats) placements[b.placementId] = { siteId: b.siteId, nodeId: b.nodeId };
  const sites = areas.flatMap(({ sites }) => sites);
  const cars = areas.flatMap(({ cars }) => cars);
  for (const c of cars) placements[c.placementId] = { siteId: c.siteId, nodeId: c.nodeId };
  return {
    ...city,
    spawns: [...city.spawns, ...boats.map((b) => {
      const node = [...sites, ...city.sites].find(({ id }) => id === b.siteId)!.nodes[b.nodeId];
      return { id: `spawn_${b.placementId}`, kind: 'vehicle' as const, archetype: 'boat' as const, x: node.x, z: node.z, baseY: node.baseY, yaw: node.yaw, label: b.label };
    }), ...cars.map(({ placementId, siteId, nodeId, ...car }) => {
      const { x, z, baseY, yaw } = sites.find(({ id }) => id === siteId)!.nodes[nodeId];
      return { ...car, id: placementId, kind: 'street_car' as const, x, z, baseY, yaw };
    })],
    roads: [...city.roads, ...HIDEOUT_AREAS.flatMap(({ street }) => street ? [street] : [])],
    districts: [...city.districts, ...areas.map(({ district }) => district)],
    buildings: [...city.buildings, ...areas.flatMap(({ buildings }) => buildings)],
    sites: [...city.sites, ...areas.flatMap(({ sites }) => sites)],
    placements,
    garageBays: [...city.garageBays, ...areas.flatMap(({ bays }) => bays.map(({ siteId: _, ...bay }) => bay))],
    props: [...city.props, ...areas.flatMap(({ props }) => props)],
    decks: [...city.decks, ...areas.flatMap(({ decks }) => decks)],
    ramps: [...city.ramps, ...areas.flatMap(({ ramps }) => ramps)],
    pillars: [...city.pillars, ...areas.flatMap(({ pillars }) => pillars)],
    wayfindingSigns: [...(city.wayfindingSigns ?? []), ...areas.flatMap(({ signs }) => signs)],
  };
}

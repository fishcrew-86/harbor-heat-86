import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PropDef } from './types';

/**
 * Private hangar lots at the Harbor County Airstrip (#234, part of #109): three fenced lots on the flat ground between
 * the marsh dirt track and the west side of the strip. Each lot has a hangar whose big door opens east onto a
 * concrete apron, and the apron runs straight out to the strip's edge, so a plane (later) or a car taxis in off the
 * runway. Each hangar has a small office in its back corner.
 *
 * Buying a lot and owning it come from the hideout purchase flow (#218) and crew ownership (#110, #227); aircraft and
 * off-map flight stay in their own issues. Each lot is a Site with named nodes, so those can place onto it (rule 5).
 */
const ROAD = 'county_airstrip_access';
/** the strip's west edge, and the lane cars taxi down along it from the access road */
const STRIP_EDGE = 428.5;
const TAXI_X = 425.5;
const LOT_LEN = 34;
const LOT_Z = [211, 245, 279];
const HANGAR = { x: 404, w: 20, d: 24, h: 9 };
const APRON = { x0: HANGAR.x + HANGAR.w / 2, x1: STRIP_EDGE };
const FENCE_X0 = 393;
const COLORS = [0xb8bcbc, 0xa9b2ad, 0xbdb5a6];
const ACCENTS = [0xd9822b, 0x3f8fa8, 0xc0392b];

function lot(i: number) {
  const z = LOT_Z[i];
  const id = `private_hangar_${i + 1}`;
  const doorX = HANGAR.x + HANGAR.w / 2;
  const building: BuildingDef = {
    id, name: `Private Hangar ${i + 1}`, district: 'Harbor County Airstrip', x: HANGAR.x, z, baseY: 0,
    width: HANGAR.w, depth: HANGAR.d, height: HANGAR.h, color: COLORS[i], accentColor: ACCENTS[i], noRoofBeacon: true, noNeonSign: true,
    interior: {
      doorSide: 'east', doorWidth: 16, doorHeight: 6.4, wallThickness: 0.5, floorColor: 0x6a6c6a, role: 'hangar',
      label: `PRIVATE HANGAR ${i + 1}`,
    },
  };
  const box = (pid: string, kind: PropDef['kind'], x: number, pz: number, width: number, depth: number, height: number, color: number, solid = true): PropDef =>
    ({ id: `${id}_${pid}`, kind, x, z: pz, baseY: 0, yaw: 0, width, depth, height, color, solid });
  // the office: a partitioned corner at the back of the hangar, its doorway facing the hangar floor
  const ox0 = HANGAR.x - HANGAR.w / 2 + 0.3;
  const ox1 = ox0 + 6;
  const oz0 = z + HANGAR.d / 2 - 0.3 - 6;
  const props: PropDef[] = [
    // its front wall leaves a doorway at the north end, off the hangar floor
    box('office_wall_x', 'partition', ox1, oz0 + 3.95, 0.2, 4.1, 2.8, 0xd7d2c4),
    box('office_wall_z', 'partition', (ox0 + ox1) / 2, oz0, 6, 0.2, 2.8, 0xd7d2c4),
    box('office_desk', 'table', ox0 + 1.6, oz0 + 4.4, 2.2, 1, 0.8, 0x7a5a3a),
    box('office_cabinet', 'counter', ox0 + 0.5, oz0 + 1.6, 0.6, 1.8, 1.6, 0x6b7a84),
    // the hangar floor: a workbench, a tool chest and fuel drums along the north wall, clear of the door and the bay
    box('workbench', 'table', HANGAR.x - 2, z - HANGAR.d / 2 + 1.2, 4, 1.2, 0.95, 0x8a6a4a),
    box('tool_chest', 'counter', HANGAR.x + 2.6, z - HANGAR.d / 2 + 0.9, 1.4, 0.7, 1.3, ACCENTS[i]),
    box('fuel_drums', 'crate', HANGAR.x + 6.5, z - HANGAR.d / 2 + 1.1, 2.2, 1.4, 1.1, 0x3d6f8f),
    // an aircraft tug and a load under a tarp along the south wall, waiting for a plane
    box('tug', 'crate', HANGAR.x + 5, z + HANGAR.d / 2 - 2.6, 2.4, 1.6, 1.2, 0xd9b23c),
    box('tarp_load', 'crate', HANGAR.x + 0.5, z + HANGAR.d / 2 - 2.4, 3, 2, 1.6, 0x6b6a4a),
    // the lot's fence: down each side to the strip, and along the back
    box('fence_back', 'railing', FENCE_X0, z, 0.12, LOT_LEN, 2.4, 0x8a9396),
    // a lamp beside each front corner of the hangar, lighting the apron, and a fuel bowser parked out by the strip
    box('apron_lamp_n', 'lamp', APRON.x0 - 0.6, z - HANGAR.d / 2 - 1.6, 0.3, 0.3, 6, 0x3a3f44),
    box('apron_lamp_s', 'lamp', APRON.x0 - 0.6, z + HANGAR.d / 2 + 1.6, 0.3, 0.3, 6, 0x3a3f44),
    { ...box('bowser', 'crate', TAXI_X - 2.6, z - 9, 2.2, 5, 2.2, 0xd9b23c), baseY: 0.03 },
  ];
  const apron: DeckSlabDef = {
    id: `${id}_apron`, label: `Private Hangar ${i + 1} apron`, x: (APRON.x0 + APRON.x1) / 2, z, width: APRON.x1 - APRON.x0, depth: LOT_LEN - 0.4,
    topY: 0.03, thickness: 0.03, color: 0x8f8e88, vehicleApron: true,
  };
  const via = [{ x: 436, y: 0, z: 190 }, { x: TAXI_X, y: 0, z: 196 }, { x: TAXI_X, y: 0, z }, { x: doorX + 4, y: 0, z }];
  const site: Site = {
    id, district: 'Harbor County Airstrip', tierHint: 'full_interior',
    nodes: {
      apron: { x: (APRON.x0 + APRON.x1) / 2, z, baseY: 0, yaw: -Math.PI / 2, approach: { roadNodeId: ROAD, via: via.slice(0, -1) } },
      hangar_door: { x: doorX, z, baseY: 0, yaw: -Math.PI / 2, approach: { roadNodeId: ROAD, via } },
      hangar_floor: { x: HANGAR.x + 2, z: z + 1, baseY: 0, yaw: Math.PI / 2 },
      // where the hangar's plane is parked, nose out towards the door (#255)
      plane_stand: { x: HANGAR.x + 2.5, z: z + 0.5, baseY: 0, yaw: Math.PI / 2 },
      office: { x: ox0 + 2.6, z: oz0 + 2.6, baseY: 0, yaw: Math.PI / 2,
        approach: { roadNodeId: ROAD, via: [...via, { x: doorX - 3, y: 0, z }, { x: ox1 + 1.5, y: 0, z: oz0 + 1 }, { x: ox1 - 1.2, y: 0, z: oz0 + 1 }] } },
    },
  };
  return { building, props, apron, site };
}

export function addHangarLots(city: CityConfig): CityConfig {
  const lots = LOT_Z.map((_, i) => lot(i));
  // the dividing fences between lots and at each end, from the back fence to the apron's edge
  const fences: PropDef[] = [LOT_Z[0] - LOT_LEN / 2, ...LOT_Z.map((z) => z + LOT_LEN / 2)].map((z, k) => ({
    id: `private_hangar_fence_${k}`, kind: 'railing', x: (FENCE_X0 + APRON.x0) / 2, z, baseY: 0, yaw: 0,
    width: APRON.x0 - FENCE_X0, depth: 0.12, height: 2.4, color: 0x8a9396, solid: true,
  }));
  return {
    ...city,
    buildings: [...city.buildings, ...lots.map(({ building }) => building)],
    sites: [...city.sites, ...lots.map(({ site }) => site)],
    props: [...city.props, ...lots.flatMap(({ props }) => props), ...fences],
    decks: [...city.decks, ...lots.map(({ apron }) => apron)],
    placements: {
      ...city.placements,
      ...Object.fromEntries(lots.flatMap(({ site }, i) => [
        [`private_hangar_${i + 1}_apron`, { siteId: site.id, nodeId: 'apron' }],
        [`private_hangar_${i + 1}_office`, { siteId: site.id, nodeId: 'office' }],
        [`private_hangar_${i + 1}_plane`, { siteId: site.id, nodeId: 'plane_stand' }],
      ])),
    },
    // a bush plane parked in each hangar, nose to the door (#255): free to fly until buying a lot is wired up
    spawns: [...city.spawns, ...lots.map(({ site }, i) => {
      const stand = site.nodes.plane_stand;
      return { id: `spawn_private_hangar_${i + 1}_plane`, kind: 'vehicle' as const, archetype: 'plane' as const, x: stand.x, z: stand.z,
        baseY: stand.baseY, yaw: stand.yaw, label: `Bush Plane ${i + 1}` };
    })],
    wayfindingSigns: [...(city.wayfindingSigns ?? []), ...lots.map(({ building }, i) => ({
      label: `PRIVATE HANGAR ${i + 1}`, sublabel: 'HARBOR COUNTY AIRSTRIP', pos: { x: APRON.x1 - 0.6, y: 3, z: building.z - LOT_LEN / 2 + 3.4 },
      baseY: 0, yaw: Math.PI / 2, width: 3.4, color: '#2b3a3f',
    }))],
  };
}

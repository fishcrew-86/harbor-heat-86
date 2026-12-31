import type { Heightfield } from './terrain';
import type { Site } from './sites';
import type { BuildingDef, CityConfig, RoadDef, RoadGraphNode } from './types';

export const MAINLAND = { minX: -500, maxX: 500, minZ: -400, maxZ: 350 };
const ISLANDS = [
  { id: 'lighthouse', name: 'Lighthouse Island', x: 624, z: -224, halfX: 65, halfZ: 90, runwayLength: 108 },
  { id: 'smugglers_cay', name: "Smugglers' Cay", x: 626, z: 340, halfX: 78, halfZ: 77, runwayLength: 92 },
  { id: 'rocky_island', name: 'Rocky Island', x: -656, z: -244, halfX: 75, halfZ: 93, runwayLength: 84 },
] as const;

const WATER_BED = -8;
/** The islands' docks run out level from partway down the shore, about a metre over the water */
export const ISLAND_DOCK_Y = -0.75;
const CELL = 4;

function height(x: number, z: number, canalMinZ: number, canalMaxZ: number): number {
  if (x >= MAINLAND.maxX && x <= ISLANDS[0].x && Math.abs(z - ISLANDS[0].z) <= 8) return 0;
  const island = ISLANDS.find((area) => Math.abs(x - area.x) <= area.halfX && Math.abs(z - area.z) <= area.halfZ);
  if (island) {
    const u = Math.abs(x - island.x) / island.halfX;
    const v = Math.abs(z - island.z) / island.halfZ;
    const edge = Math.max(u, v, (u + v) / 1.68);
    const cliff = island.id === 'rocky_island' ? Math.max(0, 1 - Math.hypot((x + 697) / 29, (z + 278) / 38)) * 12 : 0;
    return cliff + (edge > 0.92 ? -(edge - 0.92) * 25 : 0);
  }
  if (x >= MAINLAND.minX && x <= MAINLAND.maxX && z >= MAINLAND.minZ && z <= MAINLAND.maxZ) {
    if (z > canalMinZ && z < canalMaxZ) return WATER_BED;
    const hills = Math.max(0, 1 - Math.hypot((x + 365) / 116, (z + 225) / 135));
    const outland = Math.max(0, 1 - Math.hypot((x - 290) / 162, (z - 260) / 87));
    const airportClearance = Math.min(1, Math.max(0, (390 - x) / 20));
    // Preserve a level apron for the Old Town streets and ramp feet before the hill rises.
    const oldTownGrade = Math.min(1, Math.max(0, (-144 - z) / 32));
    const highGround = hills * 28 * oldTownGrade + outland * 12 * airportClearance;
    const pool = Math.min(Math.hypot((x - 316) / 39, (z - 254) / 26), Math.hypot((x - 320) / 31, (z - 327) / 17));
    const bank = Math.min(1, Math.max(0, (pool - 0.55) / 0.45));
    return -2.8 + (highGround + 2.8) * bank;
  }
  return WATER_BED;
}

export function addExchangeTerrain(city: CityConfig): CityConfig {
  const worldHalfX = 800;
  const worldHalfZ = 600;
  const heights: number[] = [];
  const terrain: Heightfield = {
    minX: -worldHalfX, minZ: -worldHalfZ, cellSize: CELL,
    columns: 1 + 2 * worldHalfX / CELL, rows: 1 + 2 * worldHalfZ / CELL,
    heights,
  };
  for (let row = 0; row < terrain.rows; row++) {
    for (let column = 0; column < terrain.columns; column++) {
      heights.push(height(terrain.minX + column * CELL, terrain.minZ + row * CELL, city.canalMinZ, city.canalMaxZ));
    }
  }

  const lighthouseZ = ISLANDS[0].z;
  const airportRoads: RoadDef[] = ISLANDS.map(({ id, name, x, z, runwayLength }) => ({
    id: `${id}_strip`, name: `${name} Landing Strip`, x, z, width: 10, depth: runwayLength, orientation: 'ns',
    ...(id === 'smugglers_cay' ? { surface: 'dirt' as const } : {}),
  }));
  airportRoads.push({ id: 'public_airstrip', name: 'Harbor County Airstrip', x: 436, z: 254, width: 15, depth: 140, orientation: 'ns' });
  // each island's hideout area is built by hideoutAreas.ts: the Old Coastguard Station (#232), the Cay Net Sheds and
  // the Rocky Point Bunkers (#109), the last two reached by boat from their docks
  const lighthouse: BuildingDef = {
    id: 'lighthouse_tower', name: 'North Light', district: 'lighthouse', x: 590, z: lighthouseZ - 50, baseY: 0,
    width: 12, depth: 12, height: 23, color: 0xe6dfc9, accentColor: 0xcf5546, hasRoofDetails: true,
  };
  const lighthouseHangars: BuildingDef[] = [
    {
      id: 'lighthouse_hangar_1', name: 'Lighthouse Hangar 1', district: 'lighthouse', x: 597, z: -198, baseY: 0,
      width: 18, depth: 20, height: 8.5, color: 0xb4b8b5, accentColor: 0xcf5546, noRoofBeacon: true, noNeonSign: true,
      interior: { doorSide: 'east', doorWidth: 14, doorHeight: 6.0, wallThickness: 0.5, floorColor: 0x666a6a, role: 'hangar', label: 'LIGHTHOUSE HANGAR 1' },
    },
    {
      id: 'lighthouse_hangar_2', name: 'Lighthouse Hangar 2', district: 'lighthouse', x: 597, z: -174, baseY: 0,
      width: 18, depth: 20, height: 8.5, color: 0xaab2b6, accentColor: 0x3f8fa8, noRoofBeacon: true, noNeonSign: true,
      interior: { doorSide: 'east', doorWidth: 14, doorHeight: 6.0, wallThickness: 0.5, floorColor: 0x666a6a, role: 'hangar', label: 'LIGHTHOUSE HANGAR 2' },
    },
  ];
  const hangars: BuildingDef[] = [0, 1, 2].map((unit) => ({
    id: `public_airstrip_hangar_${unit + 1}`, name: `County Hangar ${unit + 1}`, district: 'Harbor County Airstrip',
    x: 472, z: 220 + unit * 27, baseY: 0, width: 24, depth: 20, height: 8, color: 0xaab3b7,
  }));
  const sites: Site[] = [...hangars, lighthouse].map((building) => ({
    id: building.id, district: building.district, tierHint: 'exterior',
    nodes: { apron: { x: building.x, z: building.z + building.depth / 2 + 3, baseY: 0, yaw: Math.PI } },
  }));
  sites.push(...lighthouseHangars.map((b) => ({
    id: b.id, district: b.district, tierHint: 'full_interior' as const,
    nodes: {
      apron: { x: 612.5, z: b.z, baseY: 0, yaw: -Math.PI / 2 },
      hangar_door: { x: b.x + b.width / 2, z: b.z, baseY: 0, yaw: -Math.PI / 2 },
      hangar_floor: { x: b.x + 2, z: b.z, baseY: 0, yaw: Math.PI / 2 },
    },
  })));
  // the island docks a boat ties up at (#233), low enough to step down into one (#657): a landing on the deck to step off onto, and a berth alongside
  sites.push(
    { id: 'smugglers_cay_dock', district: 'smugglers_cay', tierHint: 'exterior', nodes: {
      landing: { x: 626, z: 424, baseY: ISLAND_DOCK_Y, yaw: Math.PI },
      berth: { x: 632.6, z: 424, baseY: city.waterY + 0.05, yaw: Math.PI },
      // the other side of the dock, where the cay's own boat waits, leaving the berth free for arrivals (#109)
      mooring: { x: 619.4, z: 424, baseY: city.waterY + 0.05, yaw: Math.PI },
      // a Locked Syndicate Tech Crate left on the deck for whoever gets there first (#15)
      crate_cache: { x: 627.5, z: 414, baseY: 0.35, yaw: 0 },
    } },
    { id: 'rocky_island_dock', district: 'rocky_island', tierHint: 'exterior', nodes: {
      landing: { x: -572, z: -236, baseY: ISLAND_DOCK_Y, yaw: -Math.PI / 2 },
      berth: { x: -572, z: -229.4, baseY: city.waterY + 0.05, yaw: -Math.PI / 2 },
      mooring: { x: -572, z: -242.6, baseY: city.waterY + 0.05, yaw: -Math.PI / 2 },
      // a Locked Black-Market Vault Crate, out on the far island (#15)
      crate_cache: { x: -586, z: -237.5, baseY: 0.35, yaw: Math.PI / 2 },
    } },
  );
  // an air drop beside each island strip (#256): where a smuggling run's crates are carried from the plane
  const drops = [
    { id: 'smuggle_drop_lighthouse', island: 'lighthouse', name: 'Lighthouse Island drop', x: 634, z: -262 },
    { id: 'smuggle_drop_cay', island: 'smugglers_cay', name: "Smugglers' Cay drop", x: 614, z: 300 },
    { id: 'smuggle_drop_rocky', island: 'rocky_island', name: 'Rocky Island drop', x: -644, z: -282 },
  ];
  sites.push(...drops.map(({ id, island, x, z }) => ({ id, district: island, tierHint: 'exterior' as const, nodes: {
    drop: { x, z, baseY: 0, yaw: 0 },
  } })));
  sites.push({
    id: 'port_buyer_berth', district: 'Container Port', tierHint: 'exterior',
    nodes: { freighter_apron: { x: 341, z: 68, baseY: 0.4, yaw: 0 } },
  });
  const roadGraph: RoadGraphNode[] = city.roadGraph.map((node) => {
    if (node.id === 'n_oe') return { ...node, neighbors: [...node.neighbors, 'county_airstrip_turnoff'] };
    if (node.id === 'n_we') return { ...node, neighbors: [...node.neighbors, 'port_gate'] };
    if (node.id === 'exchange_2_0') return { ...node, neighbors: node.neighbors.map((id) => id === 'exchange_2_1' ? 'exchange_coast_junction' : id) };
    if (node.id === 'exchange_2_1') return { ...node, neighbors: node.neighbors.map((id) => id === 'exchange_2_0' ? 'exchange_coast_junction' : id) };
    return node;
  });
  roadGraph.push(
    { id: 'exchange_coast_junction', x: 168, z: lighthouseZ, zone: 'city', neighbors: ['exchange_2_0', 'exchange_2_1', 'lighthouse_shore'] },
    { id: 'lighthouse_shore', x: 500, z: lighthouseZ, zone: 'city', neighbors: ['exchange_coast_junction', 'lighthouse_strip_junction'] },
    { id: 'lighthouse_strip_junction', x: ISLANDS[0].x, z: lighthouseZ, zone: 'city', neighbors: ['lighthouse_shore'] },
    { id: 'county_airstrip_turnoff', x: 436, z: 124, zone: 'outskirts', neighbors: ['n_oe', 'county_airstrip_access'] },
    { id: 'county_airstrip_access', x: 436, z: 184, zone: 'outskirts', neighbors: ['county_airstrip_turnoff'] },
    { id: 'port_gate', x: 320, z: 48, zone: 'city', neighbors: ['n_we'] },
  );
  return {
    ...city, terrain, worldHalfX, worldHalfZ, roadGraph,
    wayfindingSigns: [...(city.wayfindingSigns ?? []), ...drops.map(({ x, z, name }) => ({
      label: 'AIR DROP', sublabel: name.toUpperCase(), pos: { x: x - 3.2, y: 2.2, z: z + 2.8 }, baseY: 0, yaw: -Math.PI / 2, width: 2.6, color: '#2b3a3f',
    }))],
    landingStrips: airportRoads,
    buildings: [...city.buildings, ...hangars, ...lighthouseHangars, lighthouse],
    sites: [...city.sites, ...sites],
    placements: {
      ...city.placements,
      night_dockside_buyer: { siteId: 'port_buyer_berth', nodeId: 'freighter_apron' },
      ...Object.fromEntries(drops.map(({ id }) => [id, { siteId: id, nodeId: 'drop' }])),
      ...Object.fromEntries(lighthouseHangars.map((b) => [`${b.id}_apron`, { siteId: b.id, nodeId: 'apron' }])),
      smugglers_cay_berth: { siteId: 'smugglers_cay_dock', nodeId: 'berth' },
      rocky_island_berth: { siteId: 'rocky_island_dock', nodeId: 'berth' },
      crate_syndicate: { siteId: 'smugglers_cay_dock', nodeId: 'crate_cache' },
      crate_vault: { siteId: 'rocky_island_dock', nodeId: 'crate_cache' },
    },
    roads: [...city.roads, ...airportRoads,
      { id: 'exchange_coast_road', name: 'East Coast Road', x: 344, z: lighthouseZ, width: 332, depth: 12, orientation: 'ew' },
      { id: 'lighthouse_causeway', name: 'Lighthouse Causeway', x: 562, z: lighthouseZ, width: 124, depth: 12, orientation: 'ew' },
      { id: 'port_access_road', name: 'Container Port Access', x: 260, z: 48, width: 124, depth: 13, orientation: 'ew' },
      { id: 'county_highway_extension', name: 'County Airstrip Road', x: 320, z: 124, width: 244, depth: 12, orientation: 'ew' },
      { id: 'county_airstrip_access', name: 'Airfield Access', x: 436, z: 154, width: 12, depth: 60, orientation: 'ns' },
    ],
    decks: [...city.decks,
      { id: 'lighthouse_hangars_apron', label: 'Lighthouse Hangars Apron', x: 612.5, z: -186, width: 13, depth: 46, topY: 0.03, thickness: 0.03, color: 0x8f8e88, vehicleApron: true },
      { id: 'smugglers_cay_dock', label: 'Smugglers’ Cay Dock', x: 626, z: 421, width: 8, depth: 18, topY: ISLAND_DOCK_Y, thickness: 0.25, color: 0x8e7453 },
      { id: 'rocky_island_dock', label: 'Rocky Island Dock', x: -577, z: -236, width: 18, depth: 8, topY: ISLAND_DOCK_Y, thickness: 0.25, color: 0x8e7453 },
      { id: 'port_crane_catwalk', label: 'Container Crane Catwalk', x: 280, z: 32, width: 52, depth: 9, topY: 5, thickness: 0.45, color: 0x777f83 },
      { id: 'port_buyer_berth', label: 'Freighter Berth', x: 341, z: 68, width: 54, depth: 14, topY: 0.4, thickness: 0.4, color: 0x8b8b83 },
    ],
    pillars: [...city.pillars,
      { id: 'port_crane_west', x: 258, z: 28, baseY: 0, topY: 4.55, width: 2, depth: 1, color: 0xc18d38 },
      { id: 'port_crane_east', x: 302, z: 28, baseY: 0, topY: 4.55, width: 2, depth: 1, color: 0xc18d38 },
    ],
    parapets: [...city.parapets,
      { id: 'port_crane_north_rail', x: 280, z: 27.75, baseY: 5, height: 0.9, width: 52, depth: 0.5, color: 0xc18d38 },
      { id: 'port_crane_south_rail', x: 280, z: 36.25, baseY: 5, height: 0.9, width: 52, depth: 0.5, color: 0xc18d38 },
    ],
    ramps: [...city.ramps,
      { id: 'port_crane_entry', build: 'containers', name: 'Container Stack Approach', category: 'return', x: 244, z: 32, width: 7, length: 20, dirX: 1, dirZ: 0, baseY: 0, topY: 5, solidBase: true, color: 0x777f83, stripeColor: 0xc18d38, approachClearance: 7, landingTargetId: 'port_crane_catwalk' },
      { id: 'port_crane_return', build: 'hauler', name: 'Container Yard Return', category: 'return', x: 317, z: 32, width: 7, length: 22, dirX: -1, dirZ: 0, baseY: 0, topY: 5, solidBase: true, color: 0x777f83, stripeColor: 0xc18d38, approachClearance: 7, landingTargetId: 'port_crane_catwalk' },
    ],
    props: [...city.props,
      // Lighthouse Island hangars dressing: office corner (expected by role: 'hangar'), workbenches, fuel drums, lamps, and windsock mast
      ...lighthouseHangars.flatMap((b) => {
        const ox0 = b.x - b.width / 2 + 0.3;
        const ox1 = ox0 + 6;
        const oz0 = b.z + b.depth / 2 - 0.3 - 6;
        return [
          { id: `${b.id}_office_wall_x`, kind: 'partition' as const, x: ox1, z: oz0 + 3.95, baseY: 0, yaw: 0, width: 0.2, depth: 4.1, height: 2.8, color: 0xd7d2c4, solid: true },
          { id: `${b.id}_office_wall_z`, kind: 'partition' as const, x: (ox0 + ox1) / 2, z: oz0, baseY: 0, yaw: 0, width: 6, depth: 0.2, height: 2.8, color: 0xd7d2c4, solid: true },
          { id: `${b.id}_office_desk`, kind: 'table' as const, x: ox0 + 1.6, z: oz0 + 4.4, baseY: 0, yaw: 0, width: 2.2, depth: 1, height: 0.8, color: 0x7a5a3a, solid: true },
          { id: `${b.id}_office_cabinet`, kind: 'counter' as const, x: ox0 + 0.5, z: oz0 + 1.6, baseY: 0, yaw: 0, width: 0.6, depth: 1.8, height: 1.6, color: 0x6b7a84, solid: true },
          { id: `${b.id}_workbench`, kind: 'table' as const, x: b.x - 2, z: b.z - b.depth / 2 + 1.4, baseY: 0, yaw: 0, width: 3.6, depth: 1.1, height: 0.95, color: 0x8a6a4a, solid: true },
          { id: `${b.id}_tool_chest`, kind: 'counter' as const, x: b.x + 1.8, z: b.z - b.depth / 2 + 1.0, baseY: 0, yaw: 0, width: 1.4, depth: 0.7, height: 1.3, color: b.accentColor ?? 0xc4742c, solid: true },
          { id: `${b.id}_fuel_drums`, kind: 'crate' as const, x: b.x + 4.8, z: b.z - b.depth / 2 + 1.3, baseY: 0, yaw: 0, width: 2.2, depth: 1.4, height: 1.1, color: 0x3d6f8f, solid: true },
          { id: `${b.id}_tug`, kind: 'crate' as const, x: b.x + 4.5, z: b.z + b.depth / 2 - 2.6, baseY: 0, yaw: 0, width: 2.4, depth: 1.6, height: 1.2, color: 0xd9b23c, solid: true },
          { id: `${b.id}_tarp_load`, kind: 'crate' as const, x: b.x + 0.6, z: b.z + b.depth / 2 - 2.4, baseY: 0, yaw: 0, width: 3.0, depth: 2.0, height: 1.6, color: 0x6b6a4a, solid: true },
          { id: `${b.id}_lamp_n`, kind: 'lamp' as const, x: b.x + b.width / 2 - 0.6, z: b.z - b.depth / 2 - 0.9, baseY: 0, yaw: 0, width: 0.3, depth: 0.3, height: 5.5, color: 0x3a3f44, solid: true },
          { id: `${b.id}_lamp_s`, kind: 'lamp' as const, x: b.x + b.width / 2 - 0.6, z: b.z + b.depth / 2 + 0.9, baseY: 0, yaw: 0, width: 0.3, depth: 0.3, height: 5.5, color: 0x3a3f44, solid: true },
        ];
      }),
      { id: 'lighthouse_windsock_mast', kind: 'lamp', x: 610, z: -236, baseY: 0, yaw: 0, width: 0.3, depth: 0.3, height: 6.5, color: 0xcf5546, solid: true },
      // each air drop: a dark pad to set the crates on, a lamp over it, and a pile of empty crates beside it
      ...drops.flatMap(({ id, x, z }) => [
        { id: `${id}_pad`, kind: 'rack_pad' as const, x, z, baseY: 0, width: 5, depth: 5, height: 0.04, yaw: 0, color: 0xb8973a, solid: false },
        { id: `${id}_lamp`, kind: 'lamp' as const, x: x + 3.4, z: z - 2.6, baseY: 0, width: 0.3, depth: 0.3, height: 5, yaw: 0, color: 0x3a3f44, solid: true },
        // a small pile of empty crates beside the pad on its open side, away from the sign and lamp, so the pad
        // itself reads as empty and ready
        { id: `${id}_empties`, kind: 'crate' as const, x: x + 0.6, z: z - 4.6, baseY: 0, width: 1.6, depth: 1.2, height: 1, yaw: 0, color: 0xa88a5c, solid: true },
        { id: `${id}_empties_2`, kind: 'crate' as const, x: x - 1.3, z: z - 4.8, baseY: 0, width: 1.2, depth: 1.2, height: 0.8, yaw: 0, color: 0xb89a6a, solid: true },
        { id: `${id}_empties_3`, kind: 'crate' as const, x: x - 0.3, z: z - 6.2, baseY: 0, width: 1.4, depth: 1, height: 0.7, yaw: 0, color: 0x9a7c50, solid: true },
      ]),
      { id: 'port_refrigerated_container', kind: 'container', x: 272, z: 22, width: 11, depth: 3, baseY: 0, height: 3, yaw: 0, color: 0x789982, solid: true },
      { id: 'port_red_container', kind: 'container', x: 288, z: 22, width: 11, depth: 3, baseY: 0, height: 3, yaw: 0, color: 0xb05b44, solid: true },
      { id: 'port_red_top_container', kind: 'container', x: 288, z: 22, width: 11, depth: 3, baseY: 3, height: 3, yaw: 0, color: 0x946a4e, solid: true },
    ],
    districts: [...city.districts, {
      id: 'container_port', name: 'CONTAINER PORT', zone: 'city', minX: 204, maxX: 394, minZ: 12, maxZ: 72, color: '#c18d38',
    }, ...ISLANDS.map((island) => ({
      id: island.id,
      isolatedIsland: island.id !== 'lighthouse',
      name: island.name,
      zone: 'city' as const,
      minX: island.x - island.halfX,
      maxX: island.x + island.halfX,
      minZ: island.z - island.halfZ,
      maxZ: island.z + island.halfZ,
      color: '#adb6a1',
    }))],
  };
}

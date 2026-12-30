import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PropDef, RoadDef } from './types';

/**
 * Harbor Recycling Plant (#725): east of Outskirts Freight Dispatch HQ, south of County Airstrip Road.
 * Provides a drive-through tipping bay for the Municipal Garbage Truck and a truck purchase kiosk.
 * It takes trucks only: Community Service litter bags go to the counter in City Hall (cityHall.ts).
 */
const PLANT_ID = 'bldg_recycling_plant';
const CX = 192;
const CZ = 156;

export const RECYCLING_PLANT_BUILDING: BuildingDef = {
  id: PLANT_ID,
  name: 'Harbor Recycling Plant',
  district: 'Outskirts Settlement',
  x: CX,
  z: CZ,
  baseY: 0,
  width: 24,
  depth: 18,
  height: 9,
  color: 0x6f8a6e,
  accentColor: 0x22c55e,
  hasRoofDetails: true,
};

export function addRecyclingPlant(city: CityConfig): CityConfig {
  const apron: DeckSlabDef = {
    id: 'recycling_plant_apron',
    label: 'Harbor Recycling Plant Yard',
    x: CX,
    z: 139,
    width: 26,
    depth: 14,
    topY: 0.03,
    thickness: 0.03,
    color: 0x7b7e78,
    vehicleApron: true,
  };

  const roadStub: RoadDef = {
    id: 'recycling_plant_drive',
    name: 'Recycling Plant Drive',
    x: CX,
    z: 133,
    width: 12,
    depth: 10,
    orientation: 'ns',
  };

  const props: PropDef[] = [
    { id: 'recycling_skip_1', kind: 'dumpster', x: CX - 10, z: 141, baseY: 0.03, yaw: 0, width: 3.4, depth: 1.8, height: 1.6, color: 0x15803d, solid: true },
    { id: 'recycling_skip_2', kind: 'dumpster', x: CX - 10, z: 137, baseY: 0.03, yaw: 0, width: 3.4, depth: 1.8, height: 1.6, color: 0x166534, solid: true },
    { id: 'recycling_kiosk_box', kind: 'counter', x: CX + 10, z: 140.5, baseY: 0.03, yaw: 0, width: 2.2, depth: 1.4, height: 2.2, color: 0x3b6e4c, solid: true },
    { id: 'recycling_lamp_w', kind: 'lamp', x: CX - 13.8, z: 139, baseY: 0, yaw: 0, width: 0.3, depth: 0.3, height: 6, color: 0x3a3f44, solid: true },
    { id: 'recycling_lamp_e', kind: 'lamp', x: CX + 13.8, z: 139, baseY: 0, yaw: 0, width: 0.3, depth: 0.3, height: 6, color: 0x3a3f44, solid: true },
  ];

  const site: Site = {
    id: PLANT_ID,
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: {
      tipping_bay: { x: CX - 2, z: 139.5, baseY: 0.03, yaw: 0 },
      truck_kiosk: { x: CX + 10, z: 138.2, baseY: 0.03, yaw: Math.PI },
      truck_spawn: { x: CX + 4.5, z: 135.5, baseY: 0.03, yaw: 0 },
    },
  };

  return {
    ...city,
    buildings: [...city.buildings, RECYCLING_PLANT_BUILDING],
    decks: [...city.decks, apron],
    roads: [...city.roads, roadStub],
    props: [...city.props, ...props],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      recycling_plant_bay: { siteId: PLANT_ID, nodeId: 'tipping_bay' },
      recycling_plant_kiosk: { siteId: PLANT_ID, nodeId: 'truck_kiosk' },
      recycling_plant_spawn: { siteId: PLANT_ID, nodeId: 'truck_spawn' },
    },
    freightNodes: [
      ...city.freightNodes,
      {
        id: 'recycling_plant',
        name: 'Harbor Recycling Plant',
        district: 'Outskirts Settlement',
        kind: 'recycling',
        x: site.nodes.tipping_bay.x,
        baseY: 0,
        z: site.nodes.tipping_bay.z,
        radius: 6.5,
      },
    ],
    wayfindingSigns: [
      ...(city.wayfindingSigns ?? []),
      {
        label: 'RECYCLING PLANT',
        sublabel: 'DUMP LOADS · BUY TRUCK',
        pos: { x: CX, y: 4.5, z: CZ - 9.4 },
        baseY: 0,
        yaw: Math.PI,
        width: 8.5,
        color: '#1f5a3c',
      },
    ],
  };
}

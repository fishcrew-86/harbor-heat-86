import type { Site } from './sites';
import type { CityConfig, SpawnPointDef } from './types';

/** One of each of the less common cars, left parked around town to be driven off */
const spots: { site: Site; car: Omit<SpawnPointDef, 'x' | 'z' | 'baseY' | 'yaw'> }[] = [
  {
    site: { id: 'docks_loading_strip', district: 'Neon Pier Docks', tierHint: 'exterior', nodes: { parking: { x: 82, baseY: 0, z: 71, yaw: Math.PI / 2 } } },
    car: { id: 'parked_docks_pickup', kind: 'street_car', archetype: 'pickup', label: 'Dockhand Pickup', color: 0xa63c2e, accentColor: 0xf0ede2 },
  },
  {
    site: { id: 'foundry_yard_verge', district: 'Old Town', tierHint: 'exterior', nodes: { parking: { x: -269, baseY: 0, z: 111, yaw: Math.PI / 2 } } },
    car: { id: 'parked_foundry_muscle', kind: 'street_car', archetype: 'muscle', label: 'Foundry Muscle Car', color: 0xd9761e, accentColor: 0x1c1c22 },
  },
  {
    site: { id: 'marsh_road_verge', district: 'Marsh Road', tierHint: 'exterior', nodes: { parking: { x: 452, baseY: 0, z: 159, yaw: 0 } } },
    car: { id: 'parked_marsh_offroad', kind: 'street_car', archetype: 'offroad', label: 'Marsh Runner 4x4', color: 0x4f6b4a, accentColor: 0xe0b04a },
  },
  {
    site: { id: 'boardwalk_kerb', district: 'Tideline Boardwalk', tierHint: 'exterior', nodes: { parking: { x: -263, baseY: 0, z: 17, yaw: 0 } } },
    car: { id: 'parked_boardwalk_exotic', kind: 'street_car', archetype: 'exotic', label: 'Boardwalk Stiletto', color: 0xe8e6df, accentColor: 0xff3b7f },
  },
];

export function addParkedCars(city: CityConfig): CityConfig {
  return {
    ...city,
    sites: [...city.sites, ...spots.map((s) => s.site)],
    placements: { ...city.placements, ...Object.fromEntries(spots.map(({ site, car }) => [car.id, { siteId: site.id, nodeId: 'parking' }])) },
    spawns: [...city.spawns, ...spots.map(({ site, car }) => ({ ...car, ...site.nodes.parking }))],
  };
}

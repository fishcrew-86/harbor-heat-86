import type { Site } from './sites';
import type { CityConfig, VehicleArchetypeId } from './types';

/** Getaway driver (#810): the marked cars, where they wait and who wants them */
export interface GetawayJob {
  id: string;
  car: { archetype: VehicleArchetypeId; label: string; color: number; accentColor: number };
  /** Placements */
  pickup: string;
  drop: string;
  pickupName: string;
  dropName: string;
  /** Clean Cash for a car the police saw nothing of and that has a scratch or two */
  pay: number;
  /** From getting in to handing over (s) */
  limitSec: number;
}

/** Jobs come in after dark, a few a night. A night in town lasts a little over two minutes. */
export const GETAWAY_NIGHT = { from: 20, to: 5, offers: 3 } as const;
export const isGetawayHour = (hour: number): boolean => hour >= GETAWAY_NIGHT.from || hour < GETAWAY_NIGHT.to;

/** Metres: room the marked car needs, how far police can matter, how far off you have left it, and when it is collected */
export const CAR_SPOT = { clear: 5, sight: 40, leftBehind: 60, collected: 45 } as const;

const spots: Record<string, { district: string; x: number; z: number; yaw: number }> = {
  scrapyard: { district: 'Scrapyard & Auto District', x: 39, z: -95, yaw: Math.PI / 2 },
  exchange: { district: 'North Exchange', x: 153, z: -298, yaw: Math.PI / 2 },
  laundromat_row: { district: 'Chrome Alley', x: -107, z: 14, yaw: -Math.PI / 2 },
  alder_lane: { district: 'Alder Point', x: -131, z: -237, yaw: Math.PI / 2 },
  pier: { district: 'Neon Pier Docks', x: -95, z: 60, yaw: Math.PI },
  port: { district: 'Container Port', x: 248, z: 35, yaw: 0 },
  boardwalk: { district: 'Tideline Boardwalk', x: -324, z: 36, yaw: Math.PI },
  alder_court: { district: 'Alder Point', x: -176, z: -249, yaw: 0 },
  ferry_docks: { district: 'Neon Pier Docks', x: 97, z: 60, yaw: Math.PI / 2 },
  exchange_lot: { district: 'North Exchange', x: 39, z: -250, yaw: 0 },
};
const placementOf = (spot: string) => `getaway_${spot}`;

const job = (id: string, from: string, to: string, rest: Omit<GetawayJob, 'id' | 'pickup' | 'drop'>): GetawayJob =>
  ({ id, pickup: placementOf(from), drop: placementOf(to), ...rest });

export const GETAWAY_JOBS: readonly GetawayJob[] = [
  job('scrap_muscle', 'scrapyard', 'port', { pickupName: 'the Scrapyard', dropName: 'the Container Port', pay: 1000, limitSec: 90,
    car: { archetype: 'muscle', label: 'Black Muscle Car', color: 0x17181c, accentColor: 0xd9761e } }),
  job('row_sedan', 'laundromat_row', 'alder_court', { pickupName: 'Laundromat Row', dropName: 'Alder Point', pay: 1200, limitSec: 90,
    car: { archetype: 'sedan', label: 'Grey Sedan', color: 0x4a5058, accentColor: 0xc9ccd2 } }),
  job('exchange_exotic', 'exchange', 'boardwalk', { pickupName: 'North Exchange', dropName: 'the Boardwalk', pay: 1900, limitSec: 120,
    car: { archetype: 'exotic', label: 'Red Stiletto', color: 0xa3182a, accentColor: 0x111111 } }),
  job('pier_pickup', 'pier', 'exchange_lot', { pickupName: 'Neon Pier', dropName: 'North Exchange', pay: 1300, limitSec: 100,
    car: { archetype: 'pickup', label: 'Blue Pickup', color: 0x24466e, accentColor: 0xf0ede2 } }),
  job('alder_coupe', 'alder_lane', 'ferry_docks', { pickupName: 'Alder Point', dropName: 'the Ferry Docks', pay: 1400, limitSec: 100,
    car: { archetype: 'coupe', label: 'Green Coupe', color: 0x1f5a41, accentColor: 0xe6d9a8 } }),
];

export function addGetawayJobs(city: CityConfig): CityConfig {
  const sites: Site[] = Object.entries(spots).map(([id, { district, x, z, yaw }]) =>
    ({ id: placementOf(id), district, tierHint: 'exterior', nodes: { car: { x, baseY: 0, z, yaw } } }));
  return {
    ...city,
    sites: [...city.sites, ...sites],
    placements: { ...city.placements, ...Object.fromEntries(sites.map(({ id }) => [id, { siteId: id, nodeId: 'car' }])) },
  };
}

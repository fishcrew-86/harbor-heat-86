import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PropDef } from './types';

/**
 * Ironhook Wrecker Yard (#865): sells the tow truck. In the vacant lot beside the scrapyard, off Midtown Cross St, clear of
 * the run-up to the Midtown Gap Kicker further west.
 */
export const WRECKER_YARD_ID = 'bldg_wrecker_yard';
export const WRECKER_YARD_NAME = 'Ironhook Wrecker Yard';
const DISTRICT = 'Scrapyard & Auto District';
const CX = 98;
const OFFICE_Z = -79;
/** The wall you buy at */
const FRONT = OFFICE_Z + 3.5;
/** What the office and its driveway take up */
export const WRECKER_YARD_AREA = { x0: CX - 12, x1: CX + 12, z0: OFFICE_Z - 3.5, z1: -54 };

const OFFICE: BuildingDef = {
  id: WRECKER_YARD_ID, name: WRECKER_YARD_NAME, district: DISTRICT, x: CX, z: OFFICE_Z, baseY: 0, width: 14, depth: 7, height: 4.6,
  color: 0xb9a78c, accentColor: 0xd94343,
};

/**
 * The town without the yard, or null if it has none. Street furniture is dealt out in one long run, so a lamp less here would
 * move benches and bins all over town: it is laid out as if the yard weren't there, and what stands in its way is left out.
 */
export function beforeWreckerYard(city: CityConfig): CityConfig | null {
  if (!city.buildings.some((b) => b.id === WRECKER_YARD_ID)) return null;
  const others = (all: PropDef[]) => all.filter((p) => !p.id.startsWith('wrecker_'));
  return { ...city, buildings: city.buildings.filter((b) => b.id !== WRECKER_YARD_ID), decks: city.decks.filter((d) => d.id !== 'wrecker_yard_apron'), props: others(city.props) };
}

export function addWreckerYard(city: CityConfig): CityConfig {
  const apron: DeckSlabDef = {
    id: 'wrecker_yard_apron', label: WRECKER_YARD_NAME, x: CX, z: (FRONT - 54) / 2, width: 24, depth: -54 - FRONT, topY: 0.03, thickness: 0.03, color: 0x6d6a66, vehicleApron: true,
  };
  const solid = { baseY: 0.03, solid: true };
  const props: PropDef[] = [
    // these two are drawn as part of the shopfront (wreckerYardArt.ts)
    { id: 'wrecker_counter', kind: 'counter', x: CX - 3.5, z: FRONT + 0.63, yaw: 0, width: 2.9, depth: 0.94, height: 1.08, color: 0x9a3228, ...solid },
    { id: 'wrecker_tyres', kind: 'counter', x: CX - 5.9, z: FRONT + 0.66, yaw: 0, width: 1.3, depth: 0.8, height: 1.1, color: 0x202224, ...solid },
    { id: 'wrecker_skip', kind: 'dumpster', x: CX - 9.6, z: FRONT + 4, yaw: Math.PI / 2, width: 3.4, depth: 1.8, height: 1.6, color: 0x7a3b2c, ...solid },
  ];
  const site: Site = {
    id: WRECKER_YARD_ID, district: DISTRICT, tierHint: 'exterior',
    nodes: {
      counter: { x: CX - 3.5, z: FRONT + 1.85, baseY: 0.03, yaw: Math.PI },
      truck_bay: { x: CX + 5, z: -66, baseY: 0.03, yaw: 0 },
    },
  };
  return {
    ...city,
    buildings: [...city.buildings, OFFICE],
    decks: [...city.decks, apron],
    props: [...city.props, ...props],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      wrecker_yard_counter: { siteId: WRECKER_YARD_ID, nodeId: 'counter' },
      wrecker_yard_truck: { siteId: WRECKER_YARD_ID, nodeId: 'truck_bay' },
    },
  };
}

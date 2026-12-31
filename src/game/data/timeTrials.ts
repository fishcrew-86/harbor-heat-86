import { findPlacement, type Site } from './sites';
import type { CityConfig } from './types';

/** Time trials (#810): the circuits, where their gates stand and what the medals ask for */
export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];

export interface TrialCircuit {
  id: string;
  name: string;
  /** Street: the fastest time wins. Drift: the most points, inside the time limit. */
  kind: 'street' | 'drift';
  district: string;
  laps: number;
  /** Seconds for a street circuit, points for a drift one */
  medals: Record<Medal, number>;
  /** Clean Cash for each medal */
  pay: Record<Medal, number>;
  limitSec: number;
  /** The start line first, then the gates in the order you drive them. A lap ends at the start line. */
  gates: readonly TrialGate[];
}
/** The middle of the road, which way you drive through, and how far the posts stand apart */
export interface TrialGate { x: number; z: number; way: Way; width: number }
type Way = keyof typeof YAW;
const YAW = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 } as const;
export const gateYaw = (g: TrialGate): number => YAW[g.way];

const gate = (x: number, z: number, way: Way, width: number): TrialGate => ({ x, z, way, width });

export const TRIAL_CIRCUITS: readonly TrialCircuit[] = [
  {
    id: 'downtown', name: 'Downtown Loop', kind: 'street', district: 'Neon Pier Docks', laps: 1, limitSec: 90,
    medals: { gold: 40, silver: 46, bronze: 58 }, pay: { gold: 600, silver: 400, bronze: 200 },
    gates: [gate(60, 48, 'west', 16), gate(-60, 48, 'west', 16), gate(-120, 0, 'north', 16), gate(-120, -90, 'north', 16),
      gate(-60, -132, 'east', 16), gate(60, -132, 'east', 16), gate(120, -90, 'south', 16), gate(120, 0, 'south', 16)],
  },
  {
    id: 'exchange', name: 'Tower Run', kind: 'street', district: 'North Exchange', laps: 1, limitSec: 90,
    medals: { gold: 34, silver: 40, bronze: 50 }, pay: { gold: 600, silver: 400, bronze: 200 },
    gates: [gate(0, -224, 'north', 20), gate(0, -308, 'north', 20), gate(42, -350, 'east', 20), gate(84, -308, 'south', 20),
      gate(126, -266, 'east', 20), gate(168, -224, 'south', 20), gate(126, -182, 'west', 20), gate(42, -182, 'west', 20)],
  },
  {
    id: 'marsh', name: 'Marsh Rally', kind: 'street', district: 'Outskirts', laps: 1, limitSec: 100,
    medals: { gold: 37, silver: 43, bronze: 54 }, pay: { gold: 700, silver: 450, bronze: 250 },
    gates: [gate(280, 124, 'west', 12), gate(218, 170, 'south', 9), gate(235, 214, 'east', 9), gate(252, 255, 'south', 9), gate(313, 300, 'east', 9),
      gate(374, 236, 'north', 9), gate(391, 172, 'east', 9), gate(408, 152, 'north', 9), gate(345, 124, 'west', 12)],
  },
  {
    id: 'slide', name: 'Neon Slide', kind: 'drift', district: 'Scrapyard & Auto District', laps: 2, limitSec: 75,
    medals: { gold: 2600, silver: 1600, bronze: 800 }, pay: { gold: 600, silver: 400, bronze: 200 },
    gates: [gate(86, -44, 'east', 18), gate(120, 0, 'south', 16), gate(28, 48, 'west', 16), gate(0, 0, 'north', 18)],
  },
];

export const trialById = (id: string | undefined): TrialCircuit | undefined => TRIAL_CIRCUITS.find((c) => c.id === id);
const siteId = (id: string) => `trial_${id}`;
/** The placement of a circuit's gate; 0 is the start line */
export const gatePlacement = (id: string, i: number): string => `${siteId(id)}_${i}`;

export function addTimeTrials(city: CityConfig): CityConfig {
  const sites: Site[] = TRIAL_CIRCUITS.map((c) => ({
    id: siteId(c.id), district: c.district, tierHint: 'exterior',
    nodes: Object.fromEntries(c.gates.map((g, i) => [`gate_${i}`, { x: g.x, baseY: 0, z: g.z, yaw: gateYaw(g) }])),
  }));
  return {
    ...city,
    sites: [...city.sites, ...sites],
    placements: { ...city.placements, ...Object.fromEntries(TRIAL_CIRCUITS.flatMap((c) =>
      c.gates.map((_, i) => [gatePlacement(c.id, i), { siteId: siteId(c.id), nodeId: `gate_${i}` }]))) },
  };
}

/** How far beside the road the towers of a start banner stand */
export const START_TOWER = 0.75;
/** The circuits this map has a place for: a map without them has no trials */
export const circuitsOn = (city: CityConfig): TrialCircuit[] => TRIAL_CIRCUITS.filter((c) => city.placements[gatePlacement(c.id, 0)]);
/** The start lines this map has */
export function trialStarts(city: CityConfig): { id: string; x: number; y: number; z: number; yaw: number; width: number }[] {
  return circuitsOn(city).flatMap((c) => {
    const node = findPlacement(city.sites, city.placements[gatePlacement(c.id, 0)])?.node;
    return node ? [{ id: siteId(c.id), x: node.x, y: node.baseY, z: node.z, yaw: node.yaw ?? 0, width: c.gates[0].width }] : [];
  });
}

import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/**
 * Burst tyres (#47). A spike strip bursts each tyre that rolls over it, and the car drives on its rims until a repair:
 * lower, slower, with little grip, slow steering and long braking, and it won't hold a straight line.
 * `VehicleState.flats` has one bit per wheel, in the order of `wheelTravel`: front right, front left, rear right, rear left.
 */
export const ALL_FLAT = 0b1111;
/** How much lower a wheel sits on its rim (m) */
export const FLAT_DROP = 0.08;
/** What one new tyre adds to a repair (Clean Cash) */
export const TYRE_COST = 50;

type Tyred = Pick<VehicleState, 'flats'>;
type Placed = Pick<VehicleState, 'archetype' | 'pos' | 'yaw'>;

export const isFlat = (v: Tyred, wheel: number): boolean => (((v.flats ?? 0) >> wheel) & 1) === 1;
export const flatCount = (v: Tyred): number => [0, 1, 2, 3].filter((i) => isFlat(v, i)).length;
/** From a friend's game, which may send anything */
export const tyreBits = (n: unknown): number => (Number.isInteger(n) ? (n as number) & ALL_FLAT : 0);
export const newTyres = (v: Tyred): void => { v.flats = 0; };
export const needsRepair = (v: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled' | 'flats'>): boolean =>
  v.health < v.maxHealth || v.disabled || flatCount(v) > 0;

/** Where a wheel stands in the world */
export function wheelSpot(v: Placed, wheel: number): { x: number; z: number } {
  const { width, length } = VEHICLE_ARCHETYPES[v.archetype];
  const side = (wheel % 2 ? 1 : -1) * (width / 2 - 0.16), along = (wheel < 2 ? 1 : -1) * length * 0.31;
  const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  return { x: v.pos.x + side * cos + along * sin, z: v.pos.z - side * sin + along * cos };
}

export interface FlatHandling {
  /** shares of what the car has on good tyres */
  grip: number;
  agility: number;
  brakes: number;
  topSpeed: number;
  /** how it turns by itself at speed (radians a second, + = left) */
  pull: number;
}

const SOUND: FlatHandling = { grip: 1, agility: 1, brakes: 1, topSpeed: Infinity, pull: 0 };
const TOP_ON_RIMS = 14;

export function flatHandling(v: Pick<VehicleState, 'flats' | 'wheelSpin'>): FlatHandling {
  const n = flatCount(v);
  if (!n) return SOUND;
  const front = Number(isFlat(v, 0)) + Number(isFlat(v, 1));
  const left = Number(isFlat(v, 1)) + Number(isFlat(v, 3));
  return {
    grip: 1 - 0.175 * n,
    agility: 1 - 0.22 * front,
    brakes: 1 - 0.14 * n,
    topSpeed: TOP_ON_RIMS + (4 - n) * 3,
    // towards the side with more bare rims, and it wanders with the wheels' own turning
    pull: (left - (n - left)) * 0.09 + Math.sin(v.wheelSpin * 0.11) * 0.045 * n,
  };
}

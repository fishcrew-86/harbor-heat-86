import type { VehicleArchetypeId } from './types';

/** The road vehicles, modelled in Blender (art/baku/cars.js) as hollow shells with a furnished cabin */
export type RoadKind = Exclude<VehicleArchetypeId, 'boat' | 'plane'>;

/** Where things sit on each model; repeats the numbers in art/baku/cars.js. x is to the left, z forward. */
export interface RoadLayout {
  wheelR: number;
  /** Rear and front axle, and how far out the wheels stand */
  axles: [number, number];
  track: number;
  roof: number;
  /** Half width at the doors, and the height of the middle of the door */
  side: [number, number];
  /** Where the load goes: the floor of a hold or bed (`doors`), or the rim of a boot (`lid`) */
  cargo: [number, number, number];
  cargoStyle: 'doors' | 'lid';
  /** How far the boot lid lifts (+) or the tailgate drops (-) */
  opens: number;
  exhaust: [number, number, number];
}
export const ROAD_LAYOUT: Record<RoadKind, RoadLayout> = {
  coupe: { wheelR: 0.34, axles: [-1.28, 1.3], track: 0.77, roof: 1.27, side: [0.9, 0.53], cargo: [0, 0.8, -1.88], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.22, -2.16] },
  sedan: { wheelR: 0.335, axles: [-1.34, 1.36], track: 0.79, roof: 1.49, side: [0.94, 0.6], cargo: [0, 0.88, -2.0], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.25, -2.28] },
  police: { wheelR: 0.345, axles: [-1.36, 1.38], track: 0.8, roof: 1.52, side: [0.95, 0.63], cargo: [0, 0.89, -2.03], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.25, -2.3] },
  van: { wheelR: 0.37, axles: [-1.5, 1.55], track: 0.86, roof: 2.12, side: [1.01, 0.98], cargo: [0, 0.64, -2.38], cargoStyle: 'doors', opens: 0, exhaust: [-0.6, 0.3, -2.6] },
  truck: { wheelR: 0.44, axles: [-1.75, 1.95], track: 0.88, roof: 2.21, side: [1.03, 1.14], cargo: [0, 1.17, -2.65], cargoStyle: 'doors', opens: 0, exhaust: [-0.6, 0.5, -2.8] },
};

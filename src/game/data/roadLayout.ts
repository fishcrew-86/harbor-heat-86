import type { Vec3, VehicleArchetypeId } from './types';

/** The road vehicles, modelled in Blender (art/baku/cars.js) as hollow shells with a furnished cabin */
export type RoadKind = Exclude<VehicleArchetypeId, 'boat' | 'plane' | 'garbage_truck'>;

/** Where things sit on each model; repeats the numbers in art/baku/cars.js. x is to the left, z forward. */
export interface RoadLayout {
  wheelR: number;
  /** Rear and front axle, and how far out the wheels stand */
  axles: [number, number];
  track: number;
  roof: number;
  /** Half width at the doors, and the height of the middle of the door */
  side: [number, number];
  /** Where the load goes: the floor of a hold (`doors`), an open bed or a tall boot, or the rim of a low boot (`lid`) */
  cargo: [number, number, number];
  cargoStyle: 'doors' | 'lid' | 'bed' | 'boot';
  /** How far the boot lid lifts (+) or the tailgate drops (-) */
  opens: number;
  exhaust: [number, number, number];
  /** Heights inside the cabin; `rearRoof` is over the back seat, where the rear window slopes down */
  cabin: { floor: number; roof: number; rearRoof?: number };
}
export const ROAD_LAYOUT: Record<RoadKind, RoadLayout> = {
  coupe: { wheelR: 0.34, axles: [-1.28, 1.3], track: 0.77, roof: 1.27, side: [0.9, 0.53], cargo: [0, 0.8, -1.88], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.22, -2.16], cabin: { floor: 0.28, roof: 1.2 } },
  sedan: { wheelR: 0.335, axles: [-1.34, 1.36], track: 0.79, roof: 1.49, side: [0.94, 0.6], cargo: [0, 0.88, -2.0], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.25, -2.28], cabin: { floor: 0.31, roof: 1.42, rearRoof: 1.36 } },
  police: { wheelR: 0.345, axles: [-1.36, 1.38], track: 0.8, roof: 1.52, side: [0.95, 0.63], cargo: [0, 0.89, -2.03], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.25, -2.3], cabin: { floor: 0.31, roof: 1.44, rearRoof: 1.38 } },
  van: { wheelR: 0.37, axles: [-1.5, 1.55], track: 0.86, roof: 2.12, side: [1.01, 0.98], cargo: [0, 0.64, -2.38], cargoStyle: 'doors', opens: 0, exhaust: [-0.6, 0.3, -2.6], cabin: { floor: 0.4, roof: 2.05 } },
  truck: { wheelR: 0.44, axles: [-1.75, 1.95], track: 0.88, roof: 2.21, side: [1.03, 1.14], cargo: [0, 1.17, -2.65], cargoStyle: 'doors', opens: 0, exhaust: [-0.6, 0.5, -2.8], cabin: { floor: 0.6, roof: 2.16 } },
  pickup: { wheelR: 0.4, axles: [-1.6, 1.62], track: 0.87, roof: 1.77, side: [1.0, 0.78], cargo: [0, 0.71, -2.5], cargoStyle: 'bed', opens: -1.5, exhaust: [-0.62, 0.42, -2.7], cabin: { floor: 0.5, roof: 1.7 } },
  tow_truck: { wheelR: 0.44, axles: [-1.8, 1.95], track: 0.88, roof: 1.97, side: [1.02, 0.9], cargo: [0.835, 1.2, -2.05], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.93, 2.3, -0.4], cabin: { floor: 0.58, roof: 1.9 } },
  muscle: { wheelR: 0.36, axles: [-1.38, 1.42], track: 0.78, roof: 1.39, side: [0.91, 0.6], cargo: [0, 0.86, -2.18], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.5, 0.27, -2.45], cabin: { floor: 0.3, roof: 1.33 } },
  offroad: { wheelR: 0.42, axles: [-1.24, 1.3], track: 0.82, roof: 2.2, side: [0.95, 0.82], cargo: [0, 0.68, -1.9], cargoStyle: 'boot', opens: -1.5, exhaust: [-0.6, 0.42, -2.15], cabin: { floor: 0.54, roof: 1.8 } },
  exotic: { wheelR: 0.345, axles: [-1.28, 1.3], track: 0.83, roof: 1.16, side: [0.93, 0.6], cargo: [0, 0.84, -1.95], cargoStyle: 'lid', opens: 1.1, exhaust: [-0.25, 0.25, -2.2], cabin: { floor: 0.24, roof: 1.1 } },
};

/** The inside of a cab with windows, or undefined for a boat or plane. The garbage truck's repeats art/baku/garbageTruck.js. */
export const cabinOf = (kind: VehicleArchetypeId): RoadLayout['cabin'] | undefined =>
  kind === 'garbage_truck' ? { floor: 0.68, roof: 2.26 } : ROAD_LAYOUT[kind as RoadKind]?.cabin;

/**
 * Where the driver's eyes are, for the first-person view: in the left-hand seat (the boat's helm is on the right).
 * The truck's flat wheel sits low, so its driver looks further down (4th number, radians).
 */
export type DriverEye = [x: number, y: number, z: number, down?: number];
export const DRIVER_EYE: Partial<Record<VehicleArchetypeId, DriverEye>> = {
  coupe: [0.37, 1.0, -0.42],
  sedan: [0.37, 1.2, -0.36],
  police: [0.37, 1.22, -0.36],
  van: [0.47, 1.62, 0.7],
  truck: [0.5, 1.8, 1.5, 0.27],
  garbage_truck: [0.52, 1.9, 1.85, 0.25],
  pickup: [0.42, 1.45, -0.16],
  tow_truck: [0.42, 1.6, 0.18],
  muscle: [0.37, 1.12, -0.44],
  offroad: [0.42, 1.52, -0.34],
  exotic: [0.37, 0.93, -0.3],
  boat: [-0.4, 1.35, -1.4, 0.2],
};

/** The middle of the boat's helm seat, on the right */
export const HELM_SEAT: Vec3 = { x: -0.4, y: 0.75, z: -1.28 };

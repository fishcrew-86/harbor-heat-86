import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

const SLEEP_LIN_EPS = 0.02;
const SLEEP_ANG_EPS = 0.01;

/**
 * Pure sleep check for stationary, unpiloted, grounded land vehicles.
 * Sleeping vehicles skip full `stepVehiclePhysics` collider sweeps and `glass.ram` checks
 * until someone enters them, a collision wakes them (non-zero vel), or they leave the ground.
 * Boats (wave bobbing) and aircraft (throttle/lift dynamics) never sleep.
 */
export function canVehicleSleep(v: VehicleState): boolean {
  if (v.driverId !== null || !v.grounded || v.impounded) return false;
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  if (spec.water || spec.air) return false;
  if (v.impactFlash > 0) return false;
  if (Math.abs(v.speed) >= SLEEP_LIN_EPS) return false;
  if (
    Math.abs(v.vel.x) >= SLEEP_LIN_EPS ||
    Math.abs(v.vel.y) >= SLEEP_LIN_EPS ||
    Math.abs(v.vel.z) >= SLEEP_LIN_EPS
  ) {
    return false;
  }
  if (
    Math.abs(v.yawVel) >= SLEEP_ANG_EPS ||
    Math.abs(v.pitchVel) >= SLEEP_ANG_EPS ||
    Math.abs(v.rollVel) >= SLEEP_ANG_EPS
  ) {
    return false;
  }
  return true;
}

/** True when a vehicle is moving fast enough horizontally to possibly knock over street props. */
export function isVehicleMoving(v: Pick<VehicleState, 'vel'>, minSpeed = 0.05): boolean {
  return Math.abs(v.vel.x) > minSpeed || Math.abs(v.vel.z) > minSpeed;
}

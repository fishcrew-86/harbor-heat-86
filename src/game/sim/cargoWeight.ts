import { getItemWeightKg } from '../data/itemConfig';
import type { ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { clamp } from './math';

const FALLBACK_SLOT_WEIGHT_KG = 40;
const FALLBACK_MAX_CARGO_KG = 250;

export interface GroundCargoFactors {
  accelScale: number;
  maxSpeedScale: number;
  brakeScale: number;
  turnScale: number;
}

export interface PlaneCargoFactors {
  thrustScale: number;
  rotateSpeedScale: number;
  climbScale: number;
  stallSpeedScale: number;
  /** A loaded plane flies slower, which alone would turn it tighter and stop it shorter: these outweigh that */
  turnScale: number;
  brakeScale: number;
}

/**
 * Computes active cargo mass in kg for a vehicle/aircraft (#7, ADR-008).
 * Uses live ItemEntity weights when `items` is provided; otherwise uses `v.cargoMassKg`
 * or a conservative per-slot fallback. Always returns 0 when `trunkSlots` is empty.
 */
export function computeCargoMassKg(
  vehicle: Pick<VehicleState, 'trunkSlots' | 'cargoMassKg'>,
  items?: readonly Pick<ItemEntity, 'id' | 'kind' | 'consumed' | 'weightKg'>[],
): number {
  if (vehicle.trunkSlots.length === 0) return 0;
  if (items) {
    let total = 0;
    for (const id of vehicle.trunkSlots) {
      const it = items.find((x) => x.id === id && !x.consumed);
      total += it ? it.weightKg ?? getItemWeightKg(it.kind) : FALLBACK_SLOT_WEIGHT_KG;
    }
    return total;
  }
  if (typeof vehicle.cargoMassKg === 'number' && Number.isFinite(vehicle.cargoMassKg)) {
    return Math.max(0, vehicle.cargoMassKg);
  }
  return vehicle.trunkSlots.length * FALLBACK_SLOT_WEIGHT_KG;
}

/**
 * Normalized cargo load ratio `massKg / maxCargoKg`, clamped to `[0, 1.5]`.
 * At `0`, all handling factors equal `1.0` so empty vehicles behave identically.
 */
export function computeCargoLoadRatio(
  vehicle: Pick<VehicleState, 'archetype' | 'trunkSlots' | 'cargoMassKg'>,
  items?: readonly Pick<ItemEntity, 'id' | 'kind' | 'consumed' | 'weightKg'>[],
): number {
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  const maxKg = Math.max(1, spec?.maxCargoKg ?? FALLBACK_MAX_CARGO_KG);
  return clamp(computeCargoMassKg(vehicle, items) / maxKg, 0, 1.5);
}

/** Lightweight mass-ratio scalars for ground vehicles (vans, trucks, sedans, coupes). */
export function computeGroundCargoFactors(loadRatio: number): GroundCargoFactors {
  const r = clamp(loadRatio, 0, 1.5);
  return {
    accelScale: Math.max(0.62, 1 - 0.26 * r),
    maxSpeedScale: Math.max(0.82, 1 - 0.12 * r),
    brakeScale: Math.max(0.65, 1 - 0.24 * r),
    turnScale: Math.max(0.74, 1 - 0.18 * r),
  };
}

/** Lightweight mass-ratio scalars for smuggler aircraft (longer roll, higher rotate speed, shallower climb). */
export function computePlaneCargoFactors(loadRatio: number): PlaneCargoFactors {
  const r = clamp(loadRatio, 0, 1.5);
  return {
    thrustScale: Math.max(0.66, 1 - 0.24 * r),
    rotateSpeedScale: Math.min(1.24, 1 + 0.16 * r),
    climbScale: Math.max(0.60, 1 - 0.28 * r),
    stallSpeedScale: Math.min(1.16, 1 + 0.10 * r),
    turnScale: 1 - 0.32 * r,
    brakeScale: 1 - 0.15 * r,
  };
}

/** Formats the trunk/hold weight gauge (e.g. `180 / 250 kg`). */
export function formatCargoLoadGauge(
  vehicle: Pick<VehicleState, 'archetype' | 'trunkSlots' | 'cargoMassKg'>,
  items?: readonly Pick<ItemEntity, 'id' | 'kind' | 'consumed' | 'weightKg'>[],
): string {
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  const maxKg = Math.round(spec?.maxCargoKg ?? FALLBACK_MAX_CARGO_KG);
  const curKg = Math.round(computeCargoMassKg(vehicle, items));
  return `${curKg} / ${maxKg} kg`;
}

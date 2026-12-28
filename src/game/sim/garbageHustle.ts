import { LITTER as CS_LITTER } from '../data/constructionSite';
import {
  GARBAGE_ARM_DURATION_SEC,
  GARBAGE_BINS,
  GARBAGE_FULL_LOAD_BONUS,
  GARBAGE_PAY_PER_LOAD,
  GARBAGE_TRUCK_CAPACITY,
  GARBAGE_TRUCK_COST_CLEAN,
  type GarbageBinDef,
} from '../data/garbageRoute';
import { streetLayout } from '../data/streetLayout';
import type { CityConfig, Vec3, VehicleState } from '../data/types';

export {
  GARBAGE_ARM_DURATION_SEC,
  GARBAGE_BINS,
  GARBAGE_FULL_LOAD_BONUS,
  GARBAGE_PAY_PER_LOAD,
  GARBAGE_TRUCK_CAPACITY,
  GARBAGE_TRUCK_COST_CLEAN,
};
export type { GarbageBinDef };

export interface CollectableLitter {
  id: string;
  x: number;
  z: number;
}

/** Every visible ground litter patch in Harbor City: street props + Ring Street construction site litter (#725). */
export function allCollectableLitter(city: CityConfig): CollectableLitter[] {
  const street = streetLayout(city).props
    .filter((p) => p.asset === 'litter')
    .map((p) => ({ id: p.id, x: p.x, z: p.z }));
  const site = CS_LITTER.map(([x, z], i) => ({ id: `cs_litter_${i}`, x, z }));
  return [...street, ...site];
}

export function findNearestGarbageBin(
  pos: Vec3,
  collectedIds: ReadonlySet<string>,
  maxDist = 6.5,
): GarbageBinDef | null {
  let best: GarbageBinDef | null = null;
  let bestD = maxDist;
  for (const bin of GARBAGE_BINS) {
    if (collectedIds.has(bin.id)) continue;
    const d = Math.hypot(pos.x - bin.x, pos.z - bin.z);
    if (d < bestD) {
      bestD = d;
      best = bin;
    }
  }
  return best;
}

/** Calculate Clean Cash payout when emptying the Municipal Garbage Truck at Harbor Recycling Plant. */
export function garbageDumpPayout(load: number): { total: number; bonus: boolean } {
  const clamped = Math.max(0, Math.min(GARBAGE_TRUCK_CAPACITY, Math.floor(load)));
  if (clamped <= 0) return { total: 0, bonus: false };
  const bonus = clamped >= GARBAGE_TRUCK_CAPACITY;
  return { total: clamped * GARBAGE_PAY_PER_LOAD + (bonus ? GARBAGE_FULL_LOAD_BONUS : 0), bonus };
}

/** Advance active hydraulic arm animation timers on any garbage truck. */
export function stepGarbageTrucks(vehicles: readonly VehicleState[], dt: number): void {
  for (const v of vehicles) {
    if (v.archetype !== 'garbage_truck') continue;
    if ((v.garbageArmSec ?? 0) > 0) {
      v.garbageArmSec = Math.max(0, (v.garbageArmSec ?? 0) - dt);
      if (v.garbageArmSec === 0) {
        v.garbageArmBinId = undefined;
      }
    }
  }
}

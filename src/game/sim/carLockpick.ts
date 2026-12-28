import type { VehicleState } from '../data/types';

/**
 * 3-tumbler timing lockpick minigame and 30s car alarm (#723).
 * Success unlocks a parked car silently. Missing a tumbler or smashing the window
 * triggers a 30-second flashing/honking alarm that draws nearby police/witnesses.
 */

export const CAR_ALARM_SEC = 30;
export const LOCKPICK_TUMBLERS = 3;

export interface CarLockpickState {
  vehicleId: string;
  vehicleLabel: string;
  tumbler: number;
  totalTumblers: number;
  /** Oscillating pin position in [0, 1] */
  cursor: number;
  dir: 1 | -1;
  /** Sweet-spot center in [0.15, 0.85] */
  targetCenter: number;
  /** Half-width of the sweet spot */
  targetHalf: number;
  speed: number;
}

const TARGET_CENTERS = [0.58, 0.32, 0.68] as const;

export function startCarLockpick(vehicle: Pick<VehicleState, 'id' | 'label'>): CarLockpickState {
  return {
    vehicleId: vehicle.id,
    vehicleLabel: vehicle.label,
    tumbler: 0,
    totalTumblers: LOCKPICK_TUMBLERS,
    cursor: 0.1,
    dir: 1,
    targetCenter: TARGET_CENTERS[0],
    targetHalf: 0.14,
    speed: 1.15,
  };
}

export function stepCarLockpick(state: CarLockpickState, dt: number): void {
  state.cursor += state.dir * state.speed * dt;
  if (state.cursor >= 1) {
    state.cursor = 1;
    state.dir = -1;
  } else if (state.cursor <= 0) {
    state.cursor = 0;
    state.dir = 1;
  }
}

export function strikeCarLockpick(state: CarLockpickState): 'hit' | 'unlocked' | 'alarm' {
  if (Math.abs(state.cursor - state.targetCenter) > state.targetHalf) {
    return 'alarm';
  }
  state.tumbler += 1;
  if (state.tumbler >= state.totalTumblers) {
    return 'unlocked';
  }
  state.targetCenter = TARGET_CENTERS[state.tumbler % TARGET_CENTERS.length];
  state.targetHalf = Math.max(0.09, state.targetHalf - 0.02);
  state.speed = Math.min(1.65, state.speed + 0.18);
  return 'hit';
}

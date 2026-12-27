import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/** The car just sold to the chop shop (#668): it goes up on the lift, is stripped there, and is gone. Only for show. */
export interface LiftedCar extends Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper' | 'pos' | 'yaw'> {
  /** Seconds since it was sold */
  sec: number;
}

const RISE_SEC = 4;
const DOWN_SEC = 3;
/** Under the ceiling, whatever the car */
const TOP_M = 3.65;
const MOST_M = 1.7;

export class ChopLift {
  car: LiftedCar | null = null;

  /** `v` as it stands, before it is taken away */
  take(v: VehicleState): void {
    const { archetype, color, accentColor, hasRamBumper, pos, yaw } = v;
    this.car = { archetype, color, accentColor, hasRamBumper, pos: { ...pos }, yaw, sec: 0 };
  }

  /** `busySec` is how long the shop still needs for it */
  step(dt: number, busySec: number): void {
    if (!this.car) return;
    this.car.sec += dt;
    if (busySec <= 0) this.car = null;
  }

  /** How high the arms are, in metres */
  height(busySec: number): number {
    if (!this.car) return 0;
    const most = Math.min(MOST_M, TOP_M - VEHICLE_ARCHETYPES[this.car.archetype].height);
    // the first second rolls the car square onto the arms
    const k = Math.max(0, Math.min(1, (this.car.sec - 1) / RISE_SEC, busySec / DOWN_SEC));
    return most * k * k * (3 - 2 * k);
  }
}

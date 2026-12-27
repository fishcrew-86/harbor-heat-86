import type { VehicleState } from '../data/types';

/** The car just sold to the chop shop (#668): it goes up on the lift, is stripped there, and is gone. Only for show. */
export interface LiftedCar extends Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper' | 'pos' | 'yaw'> {
  /** Seconds since it was sold */
  sec: number;
}

const RISE_SEC = 4;
const DOWN_SEC = 3;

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

  /** How far up the arms are: 0 on the floor .. 1 as high as this car goes */
  raised(busySec: number): number {
    if (!this.car) return 0;
    // the first second rolls the car square onto the arms
    const k = Math.max(0, Math.min(1, (this.car.sec - 1) / RISE_SEC, busySec / DOWN_SEC));
    return k * k * (3 - 2 * k);
  }
}

import type { Vec3 } from '../data/types';
import { heardFrom, type Listener } from './engineSound';

/** A vehicle's noises besides its engine (#782): its horn, its tyres, its crashes and its bodywork on a wall */
export interface NoisyCar {
  id: string;
  kind: string;
  pos: Vec3;
  vel: Vec3;
  /** 0..1 */
  skid: number;
  scrape?: number;
  horn: boolean;
  /** Changes once for every crash; `power` is how hard, 0..1 */
  bump?: { n: number; power: number };
  /** The one the player drives or rides in: heard all around them */
  own: boolean;
}
export interface HeardCar { car: NoisyCar; level: number; pan: number; doppler: number }

const MOST = 4;
export const unit = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

/** What of `cars` reaches the ears: with the same falloff, side and range as their engines (engineSound.ts) */
export function audibleCarNoises(cars: readonly NoisyCar[], listener: Listener): HeardCar[] {
  const heard: HeardCar[] = [];
  for (const car of cars) {
    const at = car.own ? { level: 1, pan: 0, doppler: 1 } : heardFrom(car.pos, car.vel, listener);
    if (at) heard.push({ car, ...at });
  }
  return heard.sort((a, b) => b.level - a.level).slice(0, MOST);
}

/** Whether a car's crash count says it crashed again. One met for the first time, or joining mid-crash, has none. */
export class BumpEar {
  private last: number | null = null;
  heard(n: number | undefined): boolean {
    if (n === undefined || !Number.isInteger(n)) return false;
    const again = this.last !== null && n !== this.last;
    this.last = n;
    return again;
  }
}


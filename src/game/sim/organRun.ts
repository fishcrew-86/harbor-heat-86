import type { FreightTemplate } from '../data/economyConfig';
import type { FreightJobState, Vec3, VehicleState } from '../data/types';

/**
 * The organ cooler run (#396): an illegal, transport-only freight contract. It rides in any vehicle or in your hands,
 * loses value once it warms up, and hates being knocked about. Numbers are placeholders until the balance pass.
 */

/** What a warm cooler is still worth */
const WARM_VALUE = 0.25;
/** A change of speed this sudden (m/s, within a tenth of a second) is a crash or a hard landing: full throttle is about 3, a handbrake turn up to 7 */
export const KNOCK_SPEED = 8;
const KNOCK_LOSS_PER_MS = 2.5;
const KNOCK_WINDOW_SEC = 0.1;
/** Knocks can't make it any worse than this */
export const LOWEST_CONDITION = 25;

/** Share of the pay the cooler's temperature leaves: all of it until the deadline, then down to WARM_VALUE at twice that */
export function coolerFreshness(job: Pick<FreightJobState, 'transitSec'>, offer: Pick<FreightTemplate, 'deadline'>): number {
  const over = Math.max(0, (job.transitSec ?? 0) - offer.deadline) / offer.deadline;
  return Math.max(WARM_VALUE, 1 - over * (1 - WARM_VALUE));
}

/** Feels knocks to the vehicle that carries the cooler: walls, other cars, hard landings, all the same way */
export class KnockMeter {
  private vehicleId = '';
  private past: { vel: Vec3; age: number }[] = [];

  /** Condition lost since the last step */
  step(vehicle: Pick<VehicleState, 'id' | 'vel'> | null, dt: number): number {
    if (!vehicle || vehicle.id !== this.vehicleId) {
      this.vehicleId = vehicle?.id ?? '';
      this.past = [];
    }
    if (!vehicle) return 0;
    for (const p of this.past) p.age += dt;
    this.past = this.past.filter((p) => p.age <= KNOCK_WINDOW_SEC + 1e-6);
    const { x, y, z } = vehicle.vel;
    const knock = Math.max(0, ...this.past.map((p) => Math.hypot(x - p.vel.x, y - p.vel.y, z - p.vel.z)));
    if (knock > KNOCK_SPEED) {
      this.past = [{ vel: { x, y, z }, age: 0 }]; // one knock counts once
      return Math.round(knock * KNOCK_LOSS_PER_MS);
    }
    this.past.push({ vel: { x, y, z }, age: 0 });
    return 0;
  }
}

export const knockedCondition = (condition: number, loss: number): number => Math.max(LOWEST_CONDITION, condition - loss);

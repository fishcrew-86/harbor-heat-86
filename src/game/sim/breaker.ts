import type { Vec3 } from '../data/types';
import type { StoreCrew } from './storeCrew';

/** The breaker box of a place that can be robbed (#798): tripping it brings the nearest guard over, gun away, and no alarm */
export const BREAKER = {
  /** Until a guard notices, and until another one looks in if the first never got there */
  noticeSec: 1.2, againSec: 12,
  /** Putting it back */
  resetSec: 6,
  /** They come this often; then they lock it */
  visits: 2,
} as const;

export interface Breaker { off: boolean; visits: number }
type Spot = Vec3 & { yaw: number };

export const breakerLocked = (b?: Breaker) => Boolean(b && !b.off && b.visits >= BREAKER.visits);

/** What [E] does at the box. Nothing once the alarm is out. */
export function breakerLabel(b: Breaker | undefined): { label: string; flips: boolean } {
  if (b?.off) return { label: 'The breaker is off: a guard will come to put it back', flips: false };
  return breakerLocked(b) ? { label: 'The guards have locked the breaker box', flips: false } : { label: 'Trip the breaker: the nearest guard comes to look', flips: true };
}

/** Host only: who goes, and when */
export class BreakerWatch {
  private sec = 0;

  flip(s: { breaker?: Breaker }): boolean {
    if (s.breaker?.off || breakerLocked(s.breaker)) return false;
    s.breaker = { off: true, visits: s.breaker?.visits ?? 0 };
    this.sec = BREAKER.noticeSec;
    return true;
  }

  step(s: { breaker?: Breaker }, at: Spot, crew: StoreCrew, dt: number): void {
    if (!s.breaker?.off || crew.onErrand || (this.sec -= dt) > 0) return;
    this.sec = BREAKER.againSec;
    crew.lure(at, BREAKER.resetSec, () => { s.breaker = { off: false, visits: (s.breaker?.visits ?? 0) + 1 }; });
  }
}

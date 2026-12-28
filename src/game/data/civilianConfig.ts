/** How civilians take a hit (#335). Starting numbers, to be tuned after playing. Speeds in m/s, times in s. */
export const CIVILIAN_TUNING = {
  health: 150,
  massKg: 75,
  /** Vehicle closing speed: below `nudge` only a stumble, above `fatal` a death, and between them rising damage */
  nudgeSpeed: 3,
  fatalSpeed: 18,
  minCarDamage: 10,
  maxCarDamage: 140,
  /** A single shot this strong knocks someone down; a weaker one makes them stumble */
  shotKnockdown: 60,
  /** Bot bodies retain their original impulse while pedestrians react more strongly (m/s). */
  shotPush: 2.5,
  pedestrianShotPush: 5.5,
  /** Knockdown shot impulse (m/s) and falloff radius (m) so torso leads hips cleanly */
  shotKnockdownPush: 4.1,
  shotKnockdownLift: 1.7,
  shotPushRadius: 1.15,
  /** One source hurts the same person at most this often */
  hitCooldownSec: 1,
  /** Below this health people limp, at this share of their pace */
  limpHealth: 75,
  limpPace: 0.6,
  stumbleSec: 0.6,
  /** Lying still before getting up: this long, plus up to `downExtraSec` more for the worst survivable hit */
  downSec: 1,
  downExtraSec: 2,
  riseSec: 2,
  /** How far someone looks for a clear way back to a sidewalk */
  returnRange: 25,
  /** A body stays this long, then goes once nobody can see it; in plain sight it fades at `bodyMaxSec` */
  bodyMinSec: 60,
  bodyMaxSec: 180,
  bodyFadeSec: 2,
  maxBodies: 8,
  maxAwake: 8,
  /** Nobody farther than this from a player is seen or can be hit */
  sightRange: 150,
} as const;

/** Damage from a vehicle closing on someone at this speed */
export function vehicleDamage(closing: number): number {
  const t = CIVILIAN_TUNING;
  if (closing < t.nudgeSpeed) return 0;
  if (closing > t.fatalSpeed) return Infinity;
  return t.minCarDamage + ((closing - t.nudgeSpeed) / (t.fatalSpeed - t.nudgeSpeed)) * (t.maxCarDamage - t.minCarDamage);
}

/** Street hold-ups (#380). Placeholders until the balance pass. Metres and seconds. */
export const HOLD_UP = {
  /** Aiming at someone this close, within this cone (cosine), holds them up */
  range: 8,
  aimCos: 0.96,
  /** How long they stay put once the gun stops covering them */
  coverSec: 2,
  /** Close enough to take the wallet, and how long [E] is held for it */
  reach: 3,
  takeSec: 1.5,
  /** Farther than this and they run */
  releaseRange: 10,
  /** Running off, at this pace for this long */
  fleePace: 3.6,
  fleeSec: 8,
  heat: 2,
} as const;

/** What someone carries: usually $20-$250, about one in twelve a fat $600 wallet. Fixed per person, so tests agree. */
export function walletCash(id: number): number {
  const h = Math.imul(id + 1, 2654435761) >>> 0;
  return h % 12 === 0 ? 600 : 20 + 10 * (h % 24);
}

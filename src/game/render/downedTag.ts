import type { Vec3 } from '../data/types';
import { AGENT_STANDING } from '../sim/botBodies';
import { JOINTS, type Joint } from '../sim/ragdoll';

/** Getting up: from the limp pose into the standing one (s), for the body (limpRigs.ts) and its name tag alike */
export const RISE_SEC = 0.8;
export const smoothStep = (t: number): number => t * t * (3 - 2 * t);

const J = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>;
/** Standing, how high the head is: the tag keeps the same height over it when they lie down */
const HEAD_UP = AGENT_STANDING[J.head][1];

/**
 * Where a knocked-down friend's name tag stands (#776). The tag goes this spot's tagHeight() up, so standing it is their
 * feet. Lying limp (their packet's `fallen` joints, centimetres from their feet), the spot is under the middle of head
 * and hips, as far below whichever is higher as a standing head is above the feet, so the tag sits just over the
 * body. Getting up, it comes back to their feet as the body does.
 */
export class DownedTag {
  /** The last lying spot, from their feet */
  private lying: Vec3 | null = null;
  private rise = 1;

  spot(feet: Vec3, fallen: readonly number[] | undefined, dt: number): Vec3 {
    const body = fallen && fallen.length === JOINTS.length * 3 && fallen.every(Number.isFinite) ? fallen : null;
    if (body) {
      const at = (j: Joint, k: number) => body[J[j] * 3 + k] / 100;
      const hips = (k: number) => (at('hipL', k) + at('hipR', k)) / 2;
      this.lying = { x: (at('head', 0) + hips(0)) / 2, y: Math.max(at('head', 1), hips(1)) - HEAD_UP, z: (at('head', 2) + hips(2)) / 2 };
      this.rise = 0;
    } else if (this.lying) this.rise = Math.min(1, this.rise + dt / RISE_SEC);
    if (!this.lying) return feet;
    const keep = 1 - smoothStep(this.rise), { x, y, z } = this.lying;
    if (keep <= 0) this.lying = null;
    return { x: feet.x + x * keep, y: feet.y + y * keep, z: feet.z + z * keep };
  }
}

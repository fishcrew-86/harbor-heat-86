/** How much of a shot's kick (radians) your aim climbs, and how much of it stays a jump of the view that aims nothing (#982) */
const CLIMB = 0.6;
export const VIEW_KICK = 0.5;
/** Down the sights the gun sits in both hands */
const AIMED = 0.7;
/** How far a shot pushes sideways, as a share of its rise */
const SIDE = 0.3;
/** The rise reaches your aim as a shove, not a jump (1/s) */
const RISE_RATE = 28;
/** Your aim starts coming back this long after the gun could have fired again, at this rate (1/s) */
const HOLD_SEC = 0.09;
const RECOVER_RATE = 7;

/**
 * Recoil that moves your real aim (#982): each shot pushes it up and a little sideways, and it comes back once you stop.
 * Pulling the mouse down uses up the rise, so letting go doesn't drop your aim below where you held it.
 */
export class RecoilClimb {
  private pending = { up: 0, side: 0 };
  private risen = { up: 0, side: 0 };
  private wait = 0;

  /** `kick` in radians; `interval` is the gun's time between shots */
  shot(kick: number, interval: number, aiming: boolean, seq: number): void {
    const up = kick * CLIMB * (aiming ? AIMED : 1);
    this.pending.up += up;
    this.pending.side += up * SIDE * Math.sin(seq * 2.4);
    this.wait = interval + HOLD_SEC;
  }

  /**
   * The turn to add to your aim this frame, in radians up and to the right. `pulled` is how far you moved it down
   * yourself since the last call, `room` how much further up it can go.
   */
  step(dt: number, pulled: number, room: number): { up: number; side: number } {
    if (pulled > 0) this.risen.up = Math.max(0, this.risen.up - pulled);
    const turn = { up: 0, side: 0 };
    const rise = 1 - Math.exp(-RISE_RATE * dt);
    this.wait -= dt;
    const back = this.wait <= 0 ? 1 - Math.exp(-RECOVER_RATE * dt) : 0;
    for (const k of ['up', 'side'] as const) {
      const push = this.pending[k] * rise, fall = this.risen[k] * back;
      this.pending[k] -= push;
      turn[k] = (k === 'up' ? Math.min(push, Math.max(0, room)) : push) - fall;
      this.risen[k] += turn[k];
    }
    return turn;
  }

  reset(): void {
    this.pending = { up: 0, side: 0 };
    this.risen = { up: 0, side: 0 };
  }
}

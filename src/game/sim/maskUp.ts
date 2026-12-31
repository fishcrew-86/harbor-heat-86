import type { AgentState, MaskUpState } from '../data/types';

/**
 * Putting the Mask on or taking it off (#545): hold [X] while a ring fills, then the pull runs by itself. The agent
 * stays what they were, civilian or masked, until the pull ends.
 */
export const MASK_HOLD_SEC = 2;
export const MASK_PULL_SEC = 1.25;
const TOTAL_SEC = MASK_HOLD_SEC + MASK_PULL_SEC;

/** How far the hold is, 0..1 */
export const maskHold = (m: MaskUpState): number => Math.min(1, m.sec / MASK_HOLD_SEC);

/** How far the pull is, 0..1, or null while [X] is still being held or nothing is happening */
export const maskPull = (m: MaskUpState | undefined): number | null =>
  m && m.sec >= MASK_HOLD_SEC ? Math.min(1, (m.sec - MASK_HOLD_SEC) / MASK_PULL_SEC) : null;

/** The pull is running, with both hands on the mask */
export const handsOnMask = (a: Pick<AgentState, 'maskUp'>): boolean => maskPull(a.maskUp) !== null;

/** Both hands are taken, by the mask or a held [E] (#869): the gun is away, so no aiming, firing or reloading */
export const handsBusy = (a: Pick<AgentState, 'maskUp' | 'holdingUse'>): boolean => handsOnMask(a) || Boolean(a.holdingUse);

export function startMaskUp(a: AgentState): void {
  a.maskUp ??= { to: !a.masked, sec: 0, vehicleId: a.vehicleId };
}

/** One tick. Returns true on the tick the mask is fully on or off; the caller then changes `masked`. */
export function stepMaskUp(a: AgentState, held: boolean, allowed: boolean, dt: number): boolean {
  const m = a.maskUp;
  if (!m) return false;
  if (!allowed || !a.alive || a.vehicleId !== m.vehicleId || (!held && m.sec < MASK_HOLD_SEC)) {
    a.maskUp = undefined;
    return false;
  }
  m.sec += dt;
  if (m.sec < TOTAL_SEC - 1e-6) return false;
  a.maskUp = undefined;
  return true;
}

/** A friend's progress between their packets: runs on by itself, and jumps only when it has drifted */
export function followMaskUp(shown: MaskUpState | undefined, sent: MaskUpState | undefined, dt: number): MaskUpState | undefined {
  if (!sent || typeof sent.to !== 'boolean' || !Number.isFinite(sent.sec) || sent.sec < 0) return undefined;
  if (!shown || shown.to !== sent.to || Math.abs(shown.sec - sent.sec) > 0.25) return { to: sent.to, sec: Math.min(sent.sec, TOTAL_SEC) };
  return { to: shown.to, sec: Math.min(shown.sec + dt, TOTAL_SEC) };
}

/**
 * The gearbox of everything on wheels. It only sets the revs you hear and see, never how hard a car pulls.
 * Each number is the speed, as a share of top speed, at which that gear would hit the redline: the last one is
 * never reached, so flat out the engine settles well below its limit.
 */
const GEAR_REDLINE = [0.4, 0.68, 1, 1.5];
const SHIFT_UP_AT = 0.82;
/** Shifts back down this far below the speed it shifted up at, so it never hunts between two gears */
const SHIFT_DOWN = 0.8;
export const IDLE_REVS = 0.15;
export const TOP_GEAR = GEAR_REDLINE.length;

const upAt = (gear: number) => GEAR_REDLINE[gear - 1] * SHIFT_UP_AT;

/** Gear (1 up) at this share of top speed, coming from `current` */
export function gearAt(share: number, current = 1): number {
  let gear = Math.max(1, Math.min(TOP_GEAR, current));
  while (gear < TOP_GEAR && share > upAt(gear)) gear++;
  while (gear > 1 && share < upAt(gear - 1) * SHIFT_DOWN) gear--;
  return gear;
}

/** 0.15 (idle) to 1 (redline) */
export const revsIn = (gear: number, share: number): number => Math.max(IDLE_REVS, Math.min(1, share / GEAR_REDLINE[gear - 1]));

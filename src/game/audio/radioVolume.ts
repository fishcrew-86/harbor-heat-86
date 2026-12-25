const KEY = 'hh-radio-volume';
const STEPS = 10;
let level: number | undefined;

/** This player's radio volume, 0..1. It never affects anyone else in the car. */
export function radioVolume(): number {
  if (level === undefined) {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const n = saved === null ? NaN : Number(saved);
    level = n >= 0 && n <= 1 ? n : 0.7;
  }
  return level;
}

export function stepRadioVolume(step: number): void {
  level = Math.max(0, Math.min(STEPS, Math.round(radioVolume() * STEPS) + step)) / STEPS;
  if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, String(level));
}

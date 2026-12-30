import type { CareerEconomyState, CityConfig } from '../data/types';

/** Dirty cash each front takes per day (#21) */
export const FRONT_DAILY_LAUNDER_CAP = 10000;
/** Dirty cash goes through in loads this big. A full day's drop takes one day, on the player's own day clock (placeholder until the balance pass). */
const LOAD = 500;

type PushEvent = (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void;

const loadSec = (state: CareerEconomyState): number => state.dayLengthSec * (LOAD / FRONT_DAILY_LAUNDER_CAP);

/** Dirty cash still in a front's safe */
export const cashInFrontSafe = (state: CareerEconomyState, frontId: string): number => state.frontSafes[frontId]?.dirty ?? 0;

/** Dirty cash in all of the player's front safes */
export const cashInFrontSafes = (state: CareerEconomyState): number =>
  Object.values(state.frontSafes).reduce((sum, safe) => sum + safe.dirty, 0);

/** Seconds of City time until a front's safe is empty */
export function launderSecLeft(state: CareerEconomyState, frontId: string): number {
  const safe = state.frontSafes[frontId];
  return safe ? Math.max(0, Math.ceil(safe.dirty / LOAD) * loadSec(state) - safe.loadSec) : 0;
}

/** "4:30" for a counter or a phone line */
export const launderTimeLeft = (sec: number): string => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function putInFrontSafe(state: CareerEconomyState, frontId: string, amount: number): void {
  const safe = (state.frontSafes[frontId] ??= { dirty: 0, loadSec: 0, paid: 0 });
  safe.dirty += amount;
}

/** Launders what's in each front's safe, a load at a time, into the Bank. Returns whether a load finished. A front being raided stands still. */
export function tickFrontSafes(state: CareerEconomyState, city: CityConfig, dt: number, pushEvent: PushEvent): boolean {
  let finished = false;
  for (const [id, safe] of Object.entries(state.frontSafes)) {
    const front = city.frontBusinesses.find((f) => f.id === id);
    if (!front || state.activeRaid?.frontId === id) continue;
    safe.loadSec += dt;
    while (safe.dirty > 0 && safe.loadSec >= loadSec(state)) {
      safe.loadSec -= loadSec(state);
      const load = Math.min(LOAD, safe.dirty);
      const clean = Math.round(load * front.launderRate);
      safe.dirty -= load;
      safe.paid += clean;
      state.bankCash += clean;
      finished = true;
    }
    if (safe.dirty > 0) continue;
    pushEvent(`Laundering done! ${front.name} put +$${safe.paid.toLocaleString()} Clean in the Bank`, 'success');
    delete state.frontSafes[id];
  }
  return finished;
}

/** Clean cash paid out so far by each front that's still laundering */
export const paidSoFar = (state: CareerEconomyState): Record<string, number> =>
  Object.fromEntries(Object.entries(state.frontSafes).map(([id, safe]) => [id, safe.paid]));

/** Clean cash gained since `before`, with laundering counted once, in full, when a front finishes instead of load by load */
export function cleanGainToShow(dClean: number, before: Record<string, number>, now: Record<string, number>): number {
  let gain = dClean;
  for (const [id, paid] of Object.entries(now)) gain -= Math.max(0, paid - (before[id] ?? 0));
  if (dClean > 0) for (const id of Object.keys(before)) if (!(id in now)) gain += before[id]; // a safe the police emptied pays nothing
  return gain;
}

/** Police empty a front's safe. Returns the dirty cash they took. */
export function seizeFrontSafe(state: CareerEconomyState, frontId: string): number {
  const taken = cashInFrontSafe(state, frontId);
  delete state.frontSafes[frontId];
  return taken;
}

/** Hands back the cash of any front the player no longer has (a front can disappear when the map changes) */
export function returnLostFrontSafes(state: CareerEconomyState): void {
  for (const [id, safe] of Object.entries(state.frontSafes)) {
    if (state.ownedFrontIds.includes(id)) continue;
    state.dirtyCash += safe.dirty;
    delete state.frontSafes[id];
  }
}

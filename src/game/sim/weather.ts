import type { BuildingDef, Vec3 } from '../data/types';
import { createSimRng, townHours, type TownClock } from './simClock';

/**
 * Town weather (#864, ADR-038). It is worked out from the Town Clock alone, which everyone in a room already shares, so
 * there is nothing to send or to save. It changes sight, sound and looks, never driving.
 */
export type WeatherKind = 'clear' | 'fog' | 'storm';
type Clock = Pick<TownClock, 'timeSec' | 'dayLengthSec' | 'day'>;

/** Starting numbers, to be tuned after playing. Real seconds. */
export const WEATHER = {
  /** The first days of a career are always clear */
  clearDays: 2,
  fogShare: 0.16,
  stormShare: 0.14,
  /** How long it takes to roll in after dawn, and to clear before the next */
  inSec: 25,
  outSec: 18,
  /** Outdoors, how much of their usual distance people see in thick fog */
  fogSight: 0.5,
  /** From this hour the radio knows tomorrow's */
  forecastHour: 17,
} as const;

/** Lightning first, then always the same wait for the clap: count it, and make your noise under the thunder */
export const THUNDER = {
  flashSec: 0.55,
  delaySec: 2,
  coverSec: 3,
  gapMin: 13,
  gapMax: 30,
} as const;

export function weatherOn(day: number): WeatherKind {
  if (day <= WEATHER.clearDays) return 'clear';
  const roll = createSimRng(Math.imul(day, 0x9e3779b1) ^ 0x864).next();
  return roll < WEATHER.fogShare ? 'fog' : roll < WEATHER.fogShare + WEATHER.stormShare ? 'storm' : 'clear';
}

/** What it is like now: `amount` rises after dawn and falls before the next one */
export function weatherAt(clock: Clock, kind = weatherOn(clock.day)): { kind: WeatherKind; amount: number } {
  if (kind === 'clear') return { kind, amount: 0 };
  return { kind, amount: Math.max(0, Math.min(1, clock.timeSec / WEATHER.inSec, (clock.dayLengthSec - clock.timeSec) / WEATHER.outSec)) };
}

let strikesOf = { day: -1, length: 0, at: [] as number[] };
/** When lightning strikes on a stormy day, in seconds after dawn */
export function strikes(day: number, dayLengthSec: number): readonly number[] {
  if (strikesOf.day !== day || strikesOf.length !== dayLengthSec) {
    const rng = createSimRng(Math.imul(day, 0x85ebca6b) ^ 0x57), at: number[] = [];
    for (let t = WEATHER.inSec; t < dayLengthSec - WEATHER.outSec; t += THUNDER.gapMin + rng.next() * (THUNDER.gapMax - THUNDER.gapMin)) at.push(t);
    strikesOf = { day, length: dayLengthSec, at };
  }
  return strikesOf.at;
}

/** The last strike: which it was, and seconds since. Null on days without. */
export function lastStrike(clock: Clock, kind = weatherOn(clock.day)): { index: number; age: number } | null {
  if (kind !== 'storm') return null;
  const all = strikes(clock.day, clock.dayLengthSec);
  let index = all.length - 1;
  while (index >= 0 && all[index] > clock.timeSec) index--;
  return index < 0 ? null : { index, age: clock.timeSec - all[index] };
}

/** What the weather does to eyes and ears */
export interface Air {
  /** Share of the usual distance people see, by where the thing they look at is */
  sight(at: Vec3): number;
  /** Lightning: the night is as bright as day */
  lit: boolean;
  /** A clap of thunder drowns out every noise */
  thunder: boolean;
}

const insideAny = (buildings: readonly BuildingDef[], p: Vec3): boolean =>
  buildings.some((b) => Math.abs(p.x - b.x) < b.width / 2 && Math.abs(p.z - b.z) < b.depth / 2 && p.y > b.baseY - 1 && p.y < b.baseY + b.height);

export function airAt(clock: Clock, buildings: readonly BuildingDef[], kind = weatherOn(clock.day)): Air | undefined {
  const { amount } = weatherAt(clock, kind);
  if (!amount) return undefined;
  const age = lastStrike(clock, kind)?.age ?? Infinity;
  const thick = kind === 'fog' ? 1 - (1 - WEATHER.fogSight) * amount : 1;
  return {
    sight: (at) => (thick < 1 && !insideAny(buildings, at) ? thick : 1),
    lit: age < THUNDER.flashSec,
    thunder: age >= THUNDER.delaySec && age < THUNDER.delaySec + THUNDER.coverSec,
  };
}

const ON_AIR: Record<WeatherKind, { now: string; next: string }> = {
  clear: { now: '', next: '' },
  fog: { now: 'Thick fog all day. Nobody sees far out there.', next: 'Thick fog on the way tomorrow.' },
  storm: { now: 'Storm all day. Loud thunder.', next: 'A storm rolls in tomorrow.' },
};
/** What the car radio says about the weather: today's, and from the afternoon on tomorrow's. Empty when there is nothing to say. */
export function forecast(clock: Clock, kind = weatherOn(clock.day)): string {
  const hour = townHours(clock), late = hour >= WEATHER.forecastHour || hour < 6;
  return (late && ON_AIR[weatherOn(clock.day + 1)].next) || ON_AIR[kind].now;
}

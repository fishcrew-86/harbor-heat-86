/** Shared world clock (ADR-025), seeded PRNG, and monotonic ID generator for deterministic sim state. */

export interface TownClock {
  timeSec: number;
  dayLengthSec: number;
  day: number;
}

export function createTownClock(dayLengthSec = 360, timeSec = 0, day = 1): TownClock {
  return { timeSec, dayLengthSec, day };
}

export function tickTownClock(clock: TownClock, dt: number): void {
  if (dt <= 0 || clock.dayLengthSec <= 0) return;
  clock.timeSec += dt;
  while (clock.timeSec >= clock.dayLengthSec) {
    clock.timeSec -= clock.dayLengthSec;
    clock.day += 1;
  }
}

/** 0..24 hour clock starting at 06:00 when timeSec === 0 (matches economy.ts gameHours). */
export function townHours(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): number {
  const frac = Math.min(0.9999, Math.max(0, clock.timeSec / clock.dayLengthSec));
  return (6 + frac * 24) % 24;
}

export function formatTownClock(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): string {
  const totalMinutes = Math.floor(townHours(clock) * 60);
  const hh = Math.floor(totalMinutes / 60) % 24;
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export interface SimRng {
  next(): number;
  int(max: number): number;
}

/** Mulberry32 deterministic PRNG in [0, 1). */
export function createSimRng(seed = 0x861986): SimRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(max: number): number {
      if (max <= 1) return 0;
      return Math.floor(next() * max);
    },
  };
}

export interface SimIdGen {
  nextId(prefix: string): string;
  readonly seq: number;
}

export function createIdGen(startSeq = 0): SimIdGen {
  let seq = Math.max(0, Math.floor(startSeq));
  return {
    nextId(prefix: string): string {
      seq += 1;
      return `${prefix}_${seq}`;
    },
    get seq(): number {
      return seq;
    },
  };
}

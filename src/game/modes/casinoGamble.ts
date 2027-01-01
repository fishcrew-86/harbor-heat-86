import type { CareerEconomyState } from '../data/types';
import { careerDay } from '../sim/secretStash';
import { saveCareerToStorage } from './economy';

/**
 * Casino money (#729, #868, ADR-015). Players bet Dirty Cash at the Pierlight Casino's tables and slot machines (sim/slots.ts) and are paid their
 * winnings in Clean Cash. Every game has the odds of the real one: the house wins over time, by a real casino's edge.
 * That is kinder than a Front, so the casino only takes so much Dirty Cash a day, and more on High Roller days.
 */

/** What each chip is worth */
export const CASINO_BETS = [250, 1000, 2500] as const;

/** Dirty Cash the whole casino takes from you per work day (placeholders until the balance pass) */
export const CASINO_DAILY_CAP = 10_000;
export const HIGH_ROLLER_CAP = 25_000;

type Today = Pick<CareerEconomyState, 'week' | 'day' | 'casinoBets'>;

/**
 * Two days in every seven, on different ones from week to week. `n` counts days straight through from the start of the
 * career, so this holds however many days the career's own week has.
 */
export function highRoller(n: number): boolean {
  const week = Math.floor(n / 7);
  const first = (week * 3 + 2) % 7, second = (first + 2 + (week % 4)) % 7;
  return n % 7 === first || n % 7 === second;
}
export const isHighRollerDay = (today: Pick<Today, 'week' | 'day'>): boolean => highRoller(careerDay(today) - 1);
export const casinoCap = (today: Pick<Today, 'week' | 'day'>): number => (isHighRollerDay(today) ? HIGH_ROLLER_CAP : CASINO_DAILY_CAP);

/** What the casino will still take today */
export function casinoRoomLeft(today: Today): number {
  const { week, day, casinoBets: b } = today;
  return Math.max(0, casinoCap(today) - (b && b.week === week && b.day === day ? b.dirty : 0));
}

/** Why this much more can't be bet right now, or null. `laid`: chips already on a table and not taken yet. */
export function casinoBlocked(state: CareerEconomyState, bet: number, laid = 0): string | null {
  const room = casinoRoomLeft(state) - laid;
  if (room <= 0) return 'Daily limit reached. Come back tomorrow';
  if (bet > room) return `Only $${room.toLocaleString('en-US')} left of today's limit`;
  return state.dirtyCash < laid + bet ? `Need $${bet.toLocaleString('en-US')} more Dirty Cash` : null;
}

/** One bet's odds as the real game has them: `ways` winning outcomes out of `outOf`. The rest go to the house. */
export interface CasinoGame {
  ways: number;
  outOf: number;
  /** Clean Cash per $1 bet on a win, the bet included */
  winPays: number;
}

/** Every casino bet, so the scenario that keeps the house ahead covers new ones too. A wheel has 38 pockets with 0 and 00. */
export const CASINO_GAMES = {
  /** Red, black, odd, even, 1 to 18, 19 to 36: 1 to 1 */
  roulette_even_money: { ways: 18, outOf: 38, winPays: 2 },
  /** Twelve numbers or a column: 2 to 1 */
  roulette_dozen: { ways: 12, outOf: 38, winPays: 3 },
  /** Two rows of three: 5 to 1 */
  roulette_line: { ways: 6, outOf: 38, winPays: 6 },
  /** 0, 00, 1, 2 and 3: 6 to 1, the one bet on a real table with worse odds than the rest */
  roulette_five: { ways: 5, outOf: 38, winPays: 7 },
  /** Four numbers round a corner: 8 to 1 */
  roulette_corner: { ways: 4, outOf: 38, winPays: 9 },
  /** A row of three: 11 to 1 */
  roulette_street: { ways: 3, outOf: 38, winPays: 12 },
  /** Two neighbours: 17 to 1 */
  roulette_split: { ways: 2, outOf: 38, winPays: 18 },
  /** One number: 35 to 1 */
  roulette_number: { ways: 1, outOf: 38, winPays: 36 },
} satisfies Record<string, CasinoGame>;

/** Average Clean Cash back per $1 of Dirty Cash bet. */
export function casinoReturn(game: CasinoGame): number {
  return (game.ways / game.outOf) * game.winPays;
}

/**
 * The house takes the bets, and what they will win is written down at once: closing the game while the ball or
 * the reels still turn neither saves a losing bet nor costs a winning one. False when the player can't cover them.
 */
export function takeCasinoBets(state: CareerEconomyState, dirty: number, wins: number): boolean {
  if (dirty <= 0 || dirty > casinoRoomLeft(state) || dirty > state.dirtyCash) return false;
  state.casinoBets = { week: state.week, day: state.day, dirty: casinoCap(state) - casinoRoomLeft(state) + dirty };
  state.dirtyCash -= dirty;
  state.casinoOwes = (state.casinoOwes ?? 0) + wins || undefined;
  saveCareerToStorage(state);
  return true;
}

/** A bet already taken now wins something else: a blackjack hand was played on */
export function reviseCasinoWins(state: CareerEconomyState, was: number, now: number): void {
  state.casinoOwes = Math.max(0, (state.casinoOwes ?? 0) + now - was) || undefined;
  saveCareerToStorage(state);
}

/** Pays out what the casino owes, in Clean Cash, apart from `inAir`: what a ball, reels or a hand still in play have won */
export function payCasinoWins(state: CareerEconomyState, inAir = 0): number {
  const wins = (state.casinoOwes ?? 0) - inAir;
  if (wins <= 0) return 0;
  state.casinoOwes = inAir || undefined;
  state.cleanCash += wins;
  saveCareerToStorage(state);
  return wins;
}

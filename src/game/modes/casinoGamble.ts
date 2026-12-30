import type { CareerEconomyState } from '../data/types';
import { saveCareerToStorage } from './economy';

/**
 * Casino dirty-cash gambling / laundering (#729, #868, ADR-015).
 * Players wager Dirty Cash at the Pierlight Casino and are paid their winnings in Clean Cash. Every game has the
 * odds of the real one: the house wins over time, by a real casino's edge. That is kinder than a Front, so the casino
 * only takes so much Dirty Cash a day.
 */

export const CASINO_BETS = [250, 1000, 2500] as const;

/** Dirty Cash the whole casino takes from you per work day: as much as one Front (placeholder until the balance pass) */
export const CASINO_DAILY_CAP = 10_000;

/** What the casino will still take today */
export function casinoRoomLeft({ week, day, casinoBets: b }: Pick<CareerEconomyState, 'week' | 'day' | 'casinoBets'>): number {
  return Math.max(0, CASINO_DAILY_CAP - (b && b.week === week && b.day === day ? b.dirty : 0));
}

/** Why this bet can't be placed right now, or null */
export function casinoBlocked(state: CareerEconomyState, bet: number): string | null {
  const room = casinoRoomLeft(state);
  if (!room) return 'Daily limit reached. Come back tomorrow';
  if (bet > room) return `Only $${room.toLocaleString()} left of today's limit`;
  return state.dirtyCash < bet ? `Need $${bet.toLocaleString()} Dirty Cash` : null;
}

/** One game's odds as the real game has them: `ways` winning outcomes out of `outOf`. The rest go to the house. */
export interface CasinoGame {
  name: string;
  ways: number;
  outOf: number;
  /** Clean Cash per $1 bet on a win, the bet included */
  winPays: number;
}

/** Every casino game, so the scenario that keeps the house ahead covers new ones too. */
export const CASINO_GAMES = {
  /** Red or black on an American wheel: 18 of its 38 pockets, as 0 and 00 are neither */
  table: { name: 'red or black on a double-zero wheel', ways: 18, outOf: 38, winPays: 2 },
} satisfies Record<string, CasinoGame>;

/** Average Clean Cash back per $1 of Dirty Cash bet. */
export function casinoReturn(game: CasinoGame): number {
  return (game.ways / game.outOf) * game.winPays;
}

/** The odds as the player reads them, e.g. "47.4% win 2× Clean". */
export function casinoOddsText(game: CasinoGame): string {
  const win = (100 * game.ways) / game.outOf;
  return `${win.toFixed(1)}% win ${game.winPays}× Clean · ${(100 - win).toFixed(1)}% house wins`;
}

export interface CasinoGambleResult {
  ok: boolean;
  won: boolean;
  wager: number;
  payoutClean: number;
  msg: string;
}

export function gambleDirtyCash(
  state: CareerEconomyState,
  wager: number,
  roll: () => number = Math.random,
): CasinoGambleResult {
  if (!Number.isFinite(wager) || wager <= 0) {
    return { ok: false, won: false, wager: 0, payoutClean: 0, msg: 'Choose a valid bet amount.' };
  }
  const amount = Math.round(wager);
  const blocked = casinoBlocked(state, amount);
  if (blocked) {
    return {
      ok: false,
      won: false,
      wager: amount,
      payoutClean: 0,
      msg: `${blocked}.`,
    };
  }
  state.casinoBets = { week: state.week, day: state.day, dirty: CASINO_DAILY_CAP - casinoRoomLeft(state) + amount };
  state.dirtyCash -= amount;
  const game = CASINO_GAMES.table;
  let payoutClean = 0;
  let won = false;
  let msg: string;
  if (roll() < game.ways / game.outOf) {
    payoutClean = Math.round(amount * game.winPays);
    won = true;
    state.cleanCash += payoutClean;
    msg = `CASINO WIN! Wagered $${amount.toLocaleString()} Dirty — won $${payoutClean.toLocaleString()} Clean Cash.`;
  } else {
    msg = `HOUSE WINS — lost $${amount.toLocaleString()} Dirty Cash.`;
  }
  saveCareerToStorage(state);
  return { ok: true, won, wager: amount, payoutClean, msg };
}

import type { CareerEconomyState } from '../data/types';
import { saveCareerToStorage } from './economy';

/**
 * Casino dirty-cash gambling / laundering (#729, ADR-015).
 * Players wager Dirty Cash at the Pierlight Casino; any winnings or house-push
 * rebates are paid out in Clean Cash.
 */

export const CASINO_BETS = [250, 1000, 2500] as const;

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
  if (state.dirtyCash < amount) {
    return {
      ok: false,
      won: false,
      wager: amount,
      payoutClean: 0,
      msg: `Need $${amount.toLocaleString()} Dirty Cash to play this hand.`,
    };
  }
  state.dirtyCash -= amount;
  const r = roll();
  let payoutClean = 0;
  let won = false;
  let msg: string;
  if (r < 0.48) {
    payoutClean = amount * 2;
    won = true;
    state.cleanCash += payoutClean;
    msg = `CASINO WIN! Wagered $${amount.toLocaleString()} Dirty — won $${payoutClean.toLocaleString()} Clean Cash.`;
  } else if (r < 0.56) {
    payoutClean = Math.round(amount * 0.8);
    won = true;
    state.cleanCash += payoutClean;
    msg = `HOUSE PUSH — cleaned $${payoutClean.toLocaleString()} Clean Cash from $${amount.toLocaleString()} Dirty.`;
  } else {
    msg = `HOUSE WINS — lost $${amount.toLocaleString()} Dirty Cash.`;
  }
  saveCareerToStorage(state);
  return { ok: true, won, wager: amount, payoutClean, msg };
}

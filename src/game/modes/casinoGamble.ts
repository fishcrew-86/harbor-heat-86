import type { CareerEconomyState } from '../data/types';
import { saveCareerToStorage } from './economy';

/**
 * Casino dirty-cash gambling / laundering (#729, ADR-015).
 * Players wager Dirty Cash at the Pierlight Casino; any winnings or house-push
 * rebates are paid out in Clean Cash. The house wins over time: every game returns
 * less on average than the lowest Front's `launderRate`, because it is fast and uncapped.
 */

export const CASINO_BETS = [250, 1000, 2500] as const;

/** One game's odds. Whatever is left after the win and the push goes to the house. */
export interface CasinoGame {
  winChance: number;
  winPays: number; // Clean Cash per $1 bet
  pushChance: number;
  pushPays: number;
}

/** Every casino game, so the scenario that keeps the house ahead covers new ones too. */
export const CASINO_GAMES = {
  table: { winChance: 0.36, winPays: 2, pushChance: 0.08, pushPays: 0.8 },
} satisfies Record<string, CasinoGame>;

/** Average Clean Cash back per $1 of Dirty Cash bet. */
export function casinoReturn(game: CasinoGame): number {
  return game.winChance * game.winPays + game.pushChance * game.pushPays;
}

/** The odds as the player reads them, e.g. "36% win 2× Clean". */
export function casinoOddsText(game: CasinoGame): string {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  return `${pct(game.winChance)} win ${game.winPays}× Clean · ${pct(game.pushChance)} push ${pct(game.pushPays)} Clean · ${pct(1 - game.winChance - game.pushChance)} house wins`;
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
  const game = CASINO_GAMES.table;
  const r = roll();
  let payoutClean = 0;
  let won = false;
  let msg: string;
  if (r < game.winChance) {
    payoutClean = Math.round(amount * game.winPays);
    won = true;
    state.cleanCash += payoutClean;
    msg = `CASINO WIN! Wagered $${amount.toLocaleString()} Dirty — won $${payoutClean.toLocaleString()} Clean Cash.`;
  } else if (r < game.winChance + game.pushChance) {
    payoutClean = Math.round(amount * game.pushPays);
    won = true;
    state.cleanCash += payoutClean;
    msg = `HOUSE PUSH — cleaned $${payoutClean.toLocaleString()} Clean Cash from $${amount.toLocaleString()} Dirty.`;
  } else {
    msg = `HOUSE WINS — lost $${amount.toLocaleString()} Dirty Cash.`;
  }
  saveCareerToStorage(state);
  return { ok: true, won, wager: amount, payoutClean, msg };
}

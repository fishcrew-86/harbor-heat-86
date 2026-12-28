/** Rat ranching (#395): what a Rat Pen costs, how fast rats breed and what they sell for. Rats are legal, so it all runs on Clean Cash. */
export type RatKind = 'feeder' | 'fancy';
export type RatFeed = 'chow' | 'premium';
export type RatCount = Record<RatKind, number>;
export type RatPenStatus = 'breeding' | 'full' | 'no_feed' | 'no_power';

/** One pen's animals and feed. It stays with the pen when it is packed up, moved or saved. */
export interface RatPenState {
  /** Seconds of breeding left in the hopper */
  feedSec: number;
  feed: RatFeed;
  /** How long the litter in the nest has been growing */
  litterSec: number;
  /** This litter ate some plain chow, so it won't be fancy */
  litterAteChow: boolean;
  /** Grown rats in the cages. The breeding pair is extra, and always stays. */
  grown: RatCount;
  /** Rare Show Rats grown/boxed from every SHOW_RAT_EVERY-th Premium Mix litter (#734) */
  grownShow?: number;
  boxedShow?: number;
  fancyLitters?: number;
  /** Rats in boxes on the bottom shelf, ready to sell */
  boxed: RatCount;
  status: RatPenStatus;
}

export const SHOW_RAT_PRICE = 280;
export const SHOW_RAT_EVERY = 4;

export const RAT_PEN = {
  costClean: 1500,
  power: 1,
  size: [1.2, 1.5, 0.68] as [number, number, number],
  /** A litter this big grows up every LITTER_SEC */
  litter: 3,
  litterSec: 90,
  /** Grown rats the cages hold: one in-game day of litters */
  room: 12,
  /** A full hopper lasts one in-game day of breeding */
  hopperSec: 360,
};

export const RAT_FEEDS: Record<RatFeed, { label: string; costClean: number; raises: RatKind }> = {
  chow: { label: 'Rat Chow', costClean: 60, raises: 'feeder' },
  premium: { label: 'Premium Mix', costClean: 240, raises: 'fancy' },
};

export const RATS: Record<RatKind, { label: string; plural: string; price: number; buyer: string }> = {
  feeder: { label: 'Feeder Rat', plural: 'Feeder Rats', price: 55, buyer: 'For the reptile shop' },
  fancy: { label: 'Fancy Rat', plural: 'Fancy Rats', price: 95, buyer: 'For the pet dealer' },
};

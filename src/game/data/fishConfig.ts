import type { FishMove } from '../sim/fishFight';

/** The fish you can catch (#556). Weights in pounds. */
export const FISH_IDS = ['mullet', 'catfish', 'bass', 'butterfly'] as const;
export type FishId = (typeof FISH_IDS)[number];
export interface CaughtFish { fish: FishId; lb: number }

export interface FishSpec {
  label: string;
  /** Lightest, usual and heaviest */
  lb: readonly [number, number, number];
  /** Clean Cash for one of the usual weight */
  price: number;
  /** Pull at the usual weight, as a share of the line's strength */
  power: number;
  /** Seconds of pressure to tire one of the usual weight */
  stamina: number;
  moves: readonly FishMove[];
  softMouth: number;
  /** Seconds between its nibbles, before the real take. A mullet barely hesitates, a catfish mouths the bait. */
  nibbles: readonly number[];
  /** Chance next to the others, by hour and fishing spot */
  chance: (hour: number, spot: string) => number;
  /** Length in metres at the usual weight */
  length: number;
}

const night = (h: number) => h >= 20 || h < 5;
const lowSun = (h: number) => (h >= 5 && h < 9) || (h >= 17 && h < 21);

export const FISH: Record<FishId, FishSpec> = {
  mullet: {
    label: 'Harbor mullet', lb: [0.6, 2, 7], price: 90, power: 0.3, stamina: 4, moves: ['turn'], softMouth: 1,
    nibbles: [0.7], chance: () => 50, length: 0.38,
  },
  catfish: {
    label: 'Canal catfish', lb: [3, 11, 48], price: 190, power: 0.86, stamina: 17, moves: ['headShake', 'dive', 'headShake'], softMouth: 1,
    nibbles: [0.8, 1.1, 0.9], chance: (h, spot) => (night(h) ? 34 : 8) * (spot === 'bank_fishing' ? 1.6 : 1), length: 0.7,
  },
  bass: {
    label: 'Striped bass', lb: [3, 9, 52], price: 180, power: 0.92, stamina: 16, moves: ['run', 'wrap', 'run'], softMouth: 1,
    nibbles: [0.6], chance: (h) => (lowSun(h) ? 40 : 18), length: 0.66,
  },
  butterfly: {
    label: 'Butterflyfish', lb: [0.3, 0.8, 2.4], price: 750, power: 0.42, stamina: 9, moves: ['turn', 'turn', 'headShake'], softMouth: 2.1,
    nibbles: [0.4, 0.3, 0.45], chance: (h, spot) => (night(h) ? 0 : spot === 'pier_fishing' ? 6 : 3), length: 0.2,
  },
};

/** How big against the usual one. Sizes stay readable: a giant pulls harder, but never past what the line can take. */
export const sizeOf = ({ fish, lb }: CaughtFish) => lb / FISH[fish].lb[1];
export const fishPrice = (c: CaughtFish) => Math.round((FISH[c.fish].price * sizeOf(c) ** 0.8) / 5) * 5;
export const fishLength = (c: CaughtFish) => FISH[c.fish].length * Math.cbrt(sizeOf(c));
export const lbText = (lb: number) => `${lb.toFixed(1)} lb`;

/**
 * The free rod on the rack outside every bait shop (#811), so nobody has to buy one to start fishing. It reels slower than
 * the Harbor Rod, and its light line only tempts smaller fish. Placeholders until the balance pass.
 */
export const LOANER_ROD = { label: 'Loaner Rod', reel: 0.65, maxLb: 8 };

/** Most are near the usual weight; about one in twenty is a giant. */
export function rollWeight(fish: FishId, roll: () => number, maxLb = Infinity): number {
  const [lo, mid, hi] = FISH[fish].lb;
  const r = roll();
  // a light rod: the same spread, squeezed under what it can take
  if (hi > maxLb) return Math.round((lo + (maxLb - lo) * r) * 10) / 10;
  const lb = r < 0.55 ? lo + (mid - lo) * (r / 0.55) : mid + (hi - mid) * ((r - 0.55) / 0.45) ** 3;
  return Math.round(lb * 10) / 10;
}

export function pickFish(hour: number, spot: string, roll: () => number): FishId {
  const weights = FISH_IDS.map((id) => FISH[id].chance(hour, spot));
  let r = roll() * weights.reduce((a, b) => a + b, 0);
  return FISH_IDS.find((_, i) => (r -= weights[i]) < 0) ?? 'mullet';
}

export function fightFish(c: CaughtFish) {
  const spec = FISH[c.fish];
  const k = sizeOf(c);
  return { power: Math.min(1.2, spec.power * k ** 0.2), stamina: spec.stamina * k ** 0.5, moves: spec.moves, softMouth: spec.softMouth };
}

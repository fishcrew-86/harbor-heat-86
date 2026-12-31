import type { ItemEntity, ItemKind, LockedCrateKind } from '../data/types';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import { createSimRng } from './simClock';

/**
 * Locked Smuggled Crates (#15, ADR-009 item 8): a pure, seeded roll. The sim draws one seed when the Cracker opens a crate,
 * this module turns it into the rarity, the loot and the reel strip the reveal UI shows. Same seed, same result.
 * It is a gamble, not a hustle: like the casino, it loses money on average (ADR-009).
 *
 * Every prize is an item that already sells today:
 * - Scrap: an E-Waste bag with one load in it (Recycling, Clean Cash) or a few loose bills
 * - Street: a wad of Dirty Cash (stash it at home like any other)
 * - Deluxe / Prototype / Mythic: a Tech Stash Crate under a new name, worth what it says (the Fence pays item value)
 */

export const LOCKED_CRATE_KINDS: readonly LockedCrateKind[] = ['crate_dockside', 'crate_syndicate', 'crate_vault'];
export const isLockedCrate = (kind: ItemKind): kind is LockedCrateKind => (LOCKED_CRATE_KINDS as readonly string[]).includes(kind);

export type CrateRarity = 'scrap' | 'street' | 'deluxe' | 'prototype' | 'mythic';
export const RARITIES: readonly CrateRarity[] = ['scrap', 'street', 'deluxe', 'prototype', 'mythic'];

export const RARITY_STYLE: Record<CrateRarity, { label: string; color: string }> = {
  scrap: { label: 'SCRAP', color: '#8d939c' },
  street: { label: 'STREET', color: '#2fd6d0' },
  deluxe: { label: 'DELUXE', color: '#4d8dff' },
  prototype: { label: 'PROTOTYPE', color: '#ff2e88' },
  mythic: { label: 'MYTHIC', color: '#ffd23f' },
};

/**
 * Odds of each rarity, per crate tier. Each row sums to 1 (checked in a scenario).
 * The house wins over time: on every tier the average payout is under the Cracker's fee, and most openings lose.
 * A lucky pull still pays big (a Mythic is 1 in 2,000 Dockside, 1 in 500 Syndicate, 1 in 333 Vault), and the
 * harder-to-reach crates give back more.
 */
export const CRATE_ODDS: Record<LockedCrateKind, Record<CrateRarity, number>> = {
  crate_dockside: { scrap: 0.85, street: 0.135, deluxe: 0.012, prototype: 0.0025, mythic: 0.0005 },
  crate_syndicate: { scrap: 0.85, street: 0.12, deluxe: 0.022, prototype: 0.006, mythic: 0.002 },
  crate_vault: { scrap: 0.865, street: 0.09, deluxe: 0.03, prototype: 0.012, mythic: 0.003 },
};

export interface CrateLoot {
  id: string;
  rarity: CrateRarity;
  /** the real item it lands as */
  kind: Extract<ItemKind, 'garbage_bag' | 'cash_dirty' | 'cyber_stash'>;
  label: string;
  /** what it pays where it sells (for an E-Waste bag: one load at Recycling, $600 Clean) */
  value: number;
  /** loads already in an E-Waste bag */
  trash?: number;
}

export const CRATE_LOOT: Record<CrateRarity, readonly CrateLoot[]> = {
  scrap: [
    { id: 'vcr_parts', rarity: 'scrap', kind: 'garbage_bag', label: 'Busted VCR Parts (E-Waste)', value: 600, trash: 1 },
    { id: 'loose_bills', rarity: 'scrap', kind: 'cash_dirty', label: '$400 Loose Bills', value: 400 },
  ],
  street: [
    { id: 'street_wad', rarity: 'street', kind: 'cash_dirty', label: '$1,500 Street Wad', value: 1500 },
    { id: 'street_roll', rarity: 'street', kind: 'cash_dirty', label: '$2,200 Rubber-Banded Roll', value: 2200 },
  ],
  deluxe: [
    { id: 'deluxe_phone', rarity: 'deluxe', kind: 'cyber_stash', label: 'Brick Cell Phone', value: 4000 },
    { id: 'deluxe_camera', rarity: 'deluxe', kind: 'cyber_stash', label: 'TV Studio Camera', value: 4800 },
  ],
  prototype: [
    { id: 'proto_console', rarity: 'prototype', kind: 'cyber_stash', label: 'Prototype Game Console', value: 9500 },
    { id: 'proto_laptop', rarity: 'prototype', kind: 'cyber_stash', label: 'Prototype Laptop Computer', value: 11000 },
  ],
  mythic: [
    { id: 'mythic_watch', rarity: 'mythic', kind: 'cyber_stash', label: 'Diamond Gold Watch', value: 26000 },
    { id: 'mythic_guitar', rarity: 'mythic', kind: 'cyber_stash', label: 'Stolen Rock Star Guitar', value: 32000 },
  ],
};

/** The prizes with a model of their own (#895) */
export const PRIZE_IDS = ['deluxe_phone', 'deluxe_camera', 'proto_console', 'proto_laptop', 'mythic_watch', 'mythic_guitar'] as const;
export type PrizeId = (typeof PRIZE_IDS)[number];
const PRIZE_BY_NAME = new Map<string, PrizeId>(PRIZE_IDS.map((id) => [Object.values(CRATE_LOOT).flat().find((l) => l.id === id)!.label, id]));
/**
 * Which prize an item is, or null. Its name says so: that is saved with it, and goes along to trunks, friends and the
 * ground, so prizes from before they had their own look have it too.
 */
export const prizeOf = (item: Pick<ItemEntity, 'kind'> & { label?: string }): PrizeId | null =>
  (item.kind === 'cyber_stash' && PRIZE_BY_NAME.get(item.label ?? '')) || null;
/** What to call an item in a sentence: a prize by its own name */
export const spokenName = (item: Pick<ItemEntity, 'kind'> & { label?: string }): string =>
  (prizeOf(item) ? item.label! : ITEM_TEMPLATES[item.kind]?.shortLabel ?? item.label ?? item.kind);

/** Cells on the reel and the one it stops on: room for a long, fast spin that eases onto the prize. */
export const REEL_CELLS = 44;
export const REEL_STOP = 36;
export const REEL_SPIN_SEC = 5;
/** After the reel stops: the crate opens, the prize floats out and drifts to whoever paid, then a fade. The reel is up for all of it. */
export const REEL_HOLD_SEC = 4;
export const REEL_FADE_SEC = 0.4;
export const REEL_SHOWN_SEC = REEL_SPIN_SEC + REEL_HOLD_SEC + REEL_FADE_SEC;
/** When the prize is in your hands, from the moment the reel stops */
export const PRIZE_OUT_SEC = 3.6;
/** Share of the spin spent on the main run; the rest is a small overshoot easing back onto the prize. */
export const REEL_MAIN_SHARE = 0.84;

export interface CrateRoll {
  seed: number;
  tier: LockedCrateKind;
  rarity: CrateRarity;
  loot: CrateLoot;
  /** the whole reel, left to right; `strip[stopIndex]` is the prize */
  strip: CrateLoot[];
  stopIndex: number;
  /** where inside the winning cell the marker lands, 0..1 (so it never stops dead centre every time) */
  stopOffset: number;
}

function pickRarity(tier: LockedCrateKind, u: number): CrateRarity {
  const odds = CRATE_ODDS[tier];
  let acc = 0;
  for (const r of RARITIES) {
    acc += odds[r];
    if (u < acc) return r;
  }
  return 'scrap';
}

function pickLoot(rarity: CrateRarity, u: number): CrateLoot {
  const pool = CRATE_LOOT[rarity];
  return pool[Math.min(pool.length - 1, Math.floor(u * pool.length))];
}

/** The roll: rarity and loot first, then the filler cells around it, all from the one seed. */
export function rollCrate(tier: LockedCrateKind, seed: number): CrateRoll {
  const rng = createSimRng(seed);
  const rarity = pickRarity(tier, rng.next());
  const loot = pickLoot(rarity, rng.next());
  const strip: CrateLoot[] = [];
  for (let i = 0; i < REEL_CELLS; i++) {
    strip.push(i === REEL_STOP ? loot : pickLoot(pickRarity(tier, rng.next()), rng.next()));
  }
  return { seed: seed >>> 0, tier, rarity, loot, strip, stopIndex: REEL_STOP, stopOffset: 0.4 + rng.next() * 0.2 };
}

export function averageLootValue(rarity: CrateRarity): number {
  const pool = CRATE_LOOT[rarity];
  return pool.reduce((sum, l) => sum + l.value, 0) / pool.length;
}

/** Expected payout of one crate, before the Cracker's fee */
export function expectedCrateValue(tier: LockedCrateKind): number {
  return RARITIES.reduce((sum, r) => sum + CRATE_ODDS[tier][r] * averageLootValue(r), 0);
}

/** Reel position 0..1 over the spin: a fast start that eases out onto the prize (quartic ease-out). */
export function reelEase(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 4;
}

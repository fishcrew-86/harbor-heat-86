import type { CareerEconomyState, EssentialKind, ItemKind } from './types';

export const ESSENTIALS = {
  bed_mattress: { label: 'Dirty Mattress', cost: 0, tier: 1, capacity: 0, size: [1.14, .34, 1.93] },
  bed_mid: { label: 'Harbor Twin', cost: 2500, tier: 2, capacity: 0, size: [1.17, 1, 2.05] },
  bed_top: { label: 'Regency Bed', cost: 7500, tier: 3, capacity: 0, size: [1.17, 1, 2.05] },
  shoebox: { label: 'Shoebox', cost: 250, tier: 0, capacity: 5000, size: [.49, .31, .33] },
  lockbox: { label: 'Lockbox', cost: 1250, tier: 0, capacity: 20000, size: [.61, .42, .41] },
  strongbox: { label: 'Strongbox', cost: 5000, tier: 0, capacity: 75000, size: [.81, .53, .54] },
} satisfies Record<EssentialKind, { label: string; cost: number; tier: number; capacity: number; size: [number, number, number] }>;

export const isEssential = (kind: ItemKind): kind is EssentialKind => Object.hasOwn(ESSENTIALS, kind);
export const isBed = (kind: ItemKind) => isEssential(kind) && ESSENTIALS[kind].tier > 0;
export const activeEssential = (c: CareerEconomyState, bed: boolean) =>
  c.placedHideoutItems.find(p => p.hideoutId === c.activeHideoutId && isEssential(p.kind) && isBed(p.kind) === bed);

export function stashRoom(c: CareerEconomyState): number {
  const stash = activeEssential(c, false);
  return stash && isEssential(stash.kind)
    ? Math.max(0, ESSENTIALS[stash.kind].capacity - c.hideoutDirtyCash - c.reservedDirtyCash) : 0;
}

export const actionRate = (c: CareerEconomyState) => c.restedTier >= 2 && c.restedSec > 0 ? 1.25 : 1;
export const payRate = (c: CareerEconomyState) => c.restedTier === 3 && c.restedSec > 0 ? 1.1 : 1;

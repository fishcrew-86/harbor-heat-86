import { FREIGHT_JOBS } from '../data/economyConfig';

/**
 * Motor Town-style town supply boosts and closed-loop freight return-load chains (#732, ADR-002).
 * Pure, deterministic, zero Three.js, zero Math.random().
 */

export type SupplyHubId = 'freight_east_depot' | 'freight_dock_bay' | 'freight_outskirts_yard' | 'fish_market';

export interface TownSupplyState {
  day: number;
  stocked: SupplyHubId[];
}

export const RETURN_LOAD_BONUS = 1.15;
export const RETURN_LOAD_WINDOW_SEC = 20;
export const FISH_SUPPLY_MIN_CLEAN = 200;

const HUB_LABELS: Record<SupplyHubId, string> = {
  freight_east_depot: 'East Depot',
  freight_dock_bay: 'Neon Pier',
  freight_outskirts_yard: 'Outskirts Yard',
  fish_market: 'Pier Fish Market',
};

const FREIGHT_HUBS = new Set<string>(['freight_east_depot', 'freight_dock_bay', 'freight_outskirts_yard']);

export function activeHubs(supply: TownSupplyState | undefined, day: number): SupplyHubId[] {
  return supply && supply.day === day ? supply.stocked : [];
}

function addHub(
  supply: TownSupplyState | undefined,
  hub: SupplyHubId,
  day: number,
  detail: string
): { next: TownSupplyState; newlyStocked: boolean; message: string | null } {
  const current = activeHubs(supply, day);
  if (current.includes(hub)) {
    return { next: { day, stocked: [...current] }, newlyStocked: false, message: null };
  }
  const stocked = [...current, hub];
  return {
    next: { day, stocked },
    newlyStocked: true,
    message: `TOWN SUPPLY BOOST: ${HUB_LABELS[hub]} stocked! ${detail}`,
  };
}

export function recordFreightSupply(
  supply: TownSupplyState | undefined,
  dropoffNodeId: string,
  day: number
): { next: TownSupplyState; newlyStocked: boolean; message: string | null } {
  if (!FREIGHT_HUBS.has(dropoffNodeId)) {
    return { next: { day, stocked: [...activeHubs(supply, day)] }, newlyStocked: false, message: null };
  }
  const hub = dropoffNodeId as SupplyHubId;
  const detail =
    hub === 'freight_outskirts_yard'
      ? 'Front revenue +10% & Freight +10% today.'
      : 'Front revenue +10%, Taxi +15% & Street Orders +15% today.';
  return addHub(supply, hub, day, detail);
}

export function recordFishSupply(
  supply: TownSupplyState | undefined,
  soldClean: number,
  day: number
): { next: TownSupplyState; newlyStocked: boolean; message: string | null } {
  if (soldClean < FISH_SUPPLY_MIN_CLEAN) {
    return { next: { day, stocked: [...activeHubs(supply, day)] }, newlyStocked: false, message: null };
  }
  return addHub(supply, 'fish_market', day, 'Front revenue +10%, Taxi +5% & Freight +5% today.');
}

export function supplyMultiplier(
  supply: TownSupplyState | undefined,
  day: number,
  kind: 'front' | 'taxi' | 'street' | 'freight'
): number {
  const hubs = activeHubs(supply, day);
  if (!hubs.length) return 1;
  const hasEast = hubs.includes('freight_east_depot');
  const hasPier = hubs.includes('freight_dock_bay');
  const hasYard = hubs.includes('freight_outskirts_yard');
  const hasFish = hubs.includes('fish_market');
  if (kind === 'front') return 1 + Math.min(0.25, hubs.length * 0.1);
  if (kind === 'taxi') return 1 + (hasEast || hasPier ? 0.15 : 0) + (hasFish ? 0.05 : 0);
  if (kind === 'street') return 1 + (hasEast || hasPier ? 0.15 : 0);
  return 1 + (hasYard ? 0.1 : 0) + (hasFish ? 0.05 : 0);
}

/** First unlocked outbound contract leaving this depot (prefers legal loads, falls back to any unlocked offer). */
export function findReturnLoadOffer(dropoffNodeId: string, freightCompleted: number): number | null {
  const legalIdx = FREIGHT_JOBS.findIndex(
    (offer) => offer.unlock <= freightCompleted && offer.pickupNodeId === dropoffNodeId && !offer.illegal
  );
  if (legalIdx >= 0) return legalIdx;
  const anyIdx = FREIGHT_JOBS.findIndex(
    (offer) => offer.unlock <= freightCompleted && offer.pickupNodeId === dropoffNodeId
  );
  return anyIdx >= 0 ? anyIdx : null;
}

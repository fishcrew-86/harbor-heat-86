import { FREIGHT_JOBS, type FreightTemplate } from '../data/economyConfig';
import type { CareerEconomyState, FreightJobState } from '../data/types';

/**
 * Motor Town-style town supply boosts and closed-loop freight return-load chains (#732, ADR-002).
 * Pure, deterministic, zero Three.js, zero Math.random().
 * In co-op every player has their own town supply: your deliveries lift your pay, and nobody else's goes up or down.
 */

export type SupplyHubId = 'freight_east_depot' | 'freight_dock_bay' | 'freight_outskirts_yard' | 'fish_market';

export interface TownSupplyState {
  day: number;
  stocked: SupplyHubId[];
}

export const RETURN_LOAD_BONUS = 1.15;
/** Long enough to park, get out or open the phone (s) */
export const RETURN_LOAD_WINDOW_SEC = 60;
export const FISH_SUPPLY_MIN_CLEAN = 200;
/** How long Well Rested lasts, and how much longer on a day the diners have your fish (s) */
export const REST_BUFF_SEC = 600;
export const FISH_REST_SEC = 120;

const HUB_LABELS: Record<SupplyHubId, string> = {
  freight_east_depot: 'East Depot',
  freight_dock_bay: 'Neon Pier',
  freight_outskirts_yard: 'Outskirts Yard',
  fish_market: 'Pier Fish Market',
};

const SHORT_HUB_LABELS: Record<SupplyHubId, string> = {
  freight_east_depot: 'East',
  freight_dock_bay: 'Pier',
  freight_outskirts_yard: 'Yard',
  fish_market: 'Fish',
};

export type SupplyJobContext =
  | { kind: 'street' }
  | { kind: 'taxi' }
  | { kind: 'freight'; illegal?: boolean };

export interface SupplyHudReadout {
  label: string;
  value: string;
  title: string;
}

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
  return addHub(supply, 'fish_market', day, 'Front revenue +10%, Taxi +5%, Freight +5% & Well Rested +2 min today.');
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

/** HUD readout for supplied hubs: shows the active job's boost if it has one, or supplied hub names otherwise. */
export function formatSupplyHud(
  supply: TownSupplyState | undefined,
  day: number,
  job: SupplyJobContext | null = null
): SupplyHudReadout | null {
  const hubs = activeHubs(supply, day);
  if (!hubs.length) return null;
  const names = hubs.map((h) => HUB_LABELS[h]).join(', ');
  const frontPct = Math.round((supplyMultiplier(supply, day, 'front') - 1) * 100);
  const taxiPct = Math.round((supplyMultiplier(supply, day, 'taxi') - 1) * 100);
  const streetPct = Math.round((supplyMultiplier(supply, day, 'street') - 1) * 100);
  const freightPct = Math.round((supplyMultiplier(supply, day, 'freight') - 1) * 100);
  const title = `Supplied: ${names} · Front +${frontPct}%, Taxi +${taxiPct}%, Street +${streetPct}%, Freight +${freightPct}%`;

  if (job) {
    const pct = job.kind === 'freight' && job.illegal ? 0 : Math.round((supplyMultiplier(supply, day, job.kind) - 1) * 100);
    if (!pct) return null; // nothing extra on this job
    const label = job.kind === 'taxi' ? 'TAXI SUPPLY' : job.kind === 'street' ? 'STREET SUPPLY' : 'FREIGHT SUPPLY';
    return { label, value: `+${pct}%`, title };
  }

  const value = hubs.length === 1 ? HUB_LABELS[hubs[0]] : hubs.map((h) => SHORT_HUB_LABELS[h]).join(', ');
  return { label: 'TOWN SUPPLY', value, title };
}

/** How long a rest lasts today: the diners cook what you sold at the pier */
export function restBuffSec(supply: TownSupplyState | undefined, day: number): number {
  return REST_BUFF_SEC + (activeHubs(supply, day).includes('fish_market') ? FISH_REST_SEC : 0);
}

/** What a return load and today's supply do to a freight run's pay. Illegal runs get neither. */
export function freightRate(
  job: Pick<FreightJobState, 'offerIndex' | 'returnLoadBonus'>,
  supply: TownSupplyState | undefined,
  day: number
): number {
  if (FREIGHT_JOBS[job.offerIndex ?? 0]?.illegal) return 1;
  return (job.returnLoadBonus ?? 1) * supplyMultiplier(supply, day, 'freight');
}

/** The open freight or cab job with today's boosts in its pay, for showing */
export function jobPaidToday(c: Pick<CareerEconomyState, 'activeFreightJob' | 'townSupply' | 'day'>): FreightJobState | null {
  const job = c.activeFreightJob;
  if (!job) return null;
  if (job.kind === 'taxi') return { ...job, payoutClean: Math.round(job.payoutClean * supplyMultiplier(c.townSupply, c.day, 'taxi')) };
  return { ...job, payoutClean: job.payoutClean * freightRate(job, c.townSupply, c.day) };
}

/** A street order's pay with today's boost, in round tens like every order */
export function suppliedOrderPay(quote: number, c: Pick<CareerEconomyState, 'townSupply' | 'day'>): number {
  const mult = supplyMultiplier(c.townSupply, c.day, 'street');
  return mult > 1 ? Math.round((quote * mult) / 10) * 10 : quote;
}

/** "+15%" for the phone, or null on a day without a boost */
export function supplyTag(c: Pick<CareerEconomyState, 'townSupply' | 'day'>, kind: 'taxi' | 'street' | 'freight'): string | null {
  const pct = Math.round((supplyMultiplier(c.townSupply, c.day, kind) - 1) * 100);
  return pct > 0 ? `+${pct}%` : null;
}

/** First unlocked legal contract out of this depot that you can haul (illegal jobs never receive return-load bonuses). */
export function findReturnLoadOffer(
  dropoffNodeId: string,
  freightCompleted: number,
  canHaul: (cargo: FreightTemplate['cargo']) => boolean = () => true
): number | null {
  const legalIdx = FREIGHT_JOBS.findIndex(
    (offer) => offer.unlock <= freightCompleted && offer.pickupNodeId === dropoffNodeId && !offer.illegal && canHaul(offer.cargo)
  );
  return legalIdx >= 0 ? legalIdx : null;
}

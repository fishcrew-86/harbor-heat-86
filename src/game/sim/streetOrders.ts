import { deliveryPay, inCurfew } from '../data/curfew';

/**
 * Standalone Schedule I Burner-Deck street order & alley dead-drop engine (Queue 2 independent MVP).
 * Shares curfew payout math with src/game/data/curfew.ts; zero dependency on simulation.ts.
 */

export interface DeadDropSpot {
  readonly id: string;
  readonly label: string;
  readonly district: string;
}

export type StreetOrderStatus = 'pending' | 'accepted' | 'completed' | 'expired';

export interface StreetOrder {
  id: string;
  buyerName: string;
  itemLabel: string;
  dropId: string;
  dropLabel: string;
  district: string;
  basePayDirty: number;
  deadlineSec: number;
  remainingSec: number;
  status: StreetOrderStatus;
}

export interface StreetOrderInbox {
  offers: StreetOrder[];
  activeOrderId: string | null;
  completedCount: number;
}

const BUYERS = ['Sal', 'Rico', 'Tessa', 'Vinnie', 'Marisol', 'Bennie'] as const;
const PACKAGES = [
  { label: 'Unmarked Parcel', basePay: 900, deadlineSec: 150 },
  { label: 'Back-Alley Stash', basePay: 1350, deadlineSec: 180 },
  { label: 'Night Drop Satchel', basePay: 1800, deadlineSec: 210 },
] as const;

const MAX_INBOX_OFFERS = 3;

export function createStreetOrderInbox(): StreetOrderInbox {
  return { offers: [], activeOrderId: null, completedCount: 0 };
}

export function streetOrderQuote(order: Pick<StreetOrder, 'basePayDirty'>, hour: number): number {
  return deliveryPay(order.basePayDirty, hour);
}

export function generateStreetOrder(
  inbox: StreetOrderInbox,
  drops: readonly DeadDropSpot[],
  opts: { hour: number; roll?: () => number; nextId?: (prefix: string) => string }
): StreetOrder | null {
  if (drops.length === 0 || inbox.offers.length >= MAX_INBOX_OFFERS) return null;
  const roll = opts.roll ?? Math.random;
  const nextId = opts.nextId ?? ((prefix: string) => `${prefix}_${Date.now()}`);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(roll() * arr.length) % arr.length];
  const drop = pick(drops);
  const pkg = pick(PACKAGES);
  const buyerName = pick(BUYERS);
  const order: StreetOrder = {
    id: nextId('street'),
    buyerName,
    itemLabel: pkg.label,
    dropId: drop.id,
    dropLabel: drop.label,
    district: drop.district,
    basePayDirty: pkg.basePay,
    deadlineSec: pkg.deadlineSec,
    remainingSec: pkg.deadlineSec,
    status: 'pending',
  };
  inbox.offers.push(order);
  return order;
}

export function acceptStreetOrder(inbox: StreetOrderInbox, orderId: string): boolean {
  if (inbox.activeOrderId !== null) return false;
  const offer = inbox.offers.find((o) => o.id === orderId && o.status === 'pending');
  if (!offer) return false;
  offer.status = 'accepted';
  inbox.activeOrderId = offer.id;
  return true;
}

export function declineStreetOrder(inbox: StreetOrderInbox, orderId: string): boolean {
  const idx = inbox.offers.findIndex((o) => o.id === orderId && o.status === 'pending');
  if (idx < 0) return false;
  inbox.offers.splice(idx, 1);
  return true;
}

export function completeStreetOrder(
  inbox: StreetOrderInbox,
  orderId: string,
  dropId: string,
  hour: number
): { ok: boolean; payoutDirty: number; curfewBonus: boolean } {
  if (inbox.activeOrderId !== orderId) return { ok: false, payoutDirty: 0, curfewBonus: false };
  const idx = inbox.offers.findIndex((o) => o.id === orderId && o.status === 'accepted');
  if (idx < 0) return { ok: false, payoutDirty: 0, curfewBonus: false };
  const order = inbox.offers[idx];
  if (order.dropId !== dropId) return { ok: false, payoutDirty: 0, curfewBonus: false };
  order.status = 'completed';
  inbox.offers.splice(idx, 1);
  inbox.activeOrderId = null;
  inbox.completedCount += 1;
  return {
    ok: true,
    payoutDirty: streetOrderQuote(order, hour),
    curfewBonus: inCurfew(hour),
  };
}

export function stepStreetOrderInbox(inbox: StreetOrderInbox, dt: number): { expiredIds: string[] } {
  const expiredIds: string[] = [];
  if (dt <= 0) return { expiredIds };
  for (let i = inbox.offers.length - 1; i >= 0; i--) {
    const o = inbox.offers[i];
    o.remainingSec -= dt;
    if (o.remainingSec <= 0) {
      o.status = 'expired';
      expiredIds.push(o.id);
      if (inbox.activeOrderId === o.id) inbox.activeOrderId = null;
      inbox.offers.splice(i, 1);
    }
  }
  return { expiredIds };
}

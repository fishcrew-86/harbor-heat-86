import { deliveryPay, inCurfew } from '../data/curfew';
import { launderTimeLeft } from '../modes/frontSafe';

/**
 * Street orders (#3): the customers who text the burner phone. This file is the bookkeeping only (offers, deadlines,
 * pay); streetOrderRuns.ts puts it in the world. Pay goes through the shared curfew helper in data/curfew.ts.
 */

export interface DeadDropSpot {
  readonly id: string;
  readonly label: string;
}

export interface StreetOrder {
  id: string;
  buyerName: string;
  itemLabel: string;
  /** The supplier's dead-drop, where the package waits */
  supplierId: string;
  supplierLabel: string;
  /** Where the customer wants it */
  dropId: string;
  dropLabel: string;
  /** The customer waits there in person, or wants it left at the spot */
  handoff: 'meet' | 'drop';
  basePayDirty: number;
  deadlineSec: number;
  /** Until the text lapses while pending, until the deadline once accepted */
  remainingSec: number;
  status: 'pending' | 'accepted';
  /** The package has left the supplier's drop */
  pickedUp: boolean;
}

export interface StreetOrderInbox {
  offers: StreetOrder[];
  completedCount: number;
  /** Seconds of quiet left before the next text */
  nextTextSec: number;
  /** Texts so far, so every order gets its own id and its own dice, also after a reload */
  seq: number;
}

const BUYERS = ['Sal', 'Rico', 'Tessa', 'Vinnie', 'Marisol', 'Bennie'] as const;
const PACKAGES = [
  { label: 'Untaxed Smokes', pay: 1, time: 1 },
  { label: 'Bootleg Tapes', pay: 1, time: 1 },
  { label: 'Hot Car Radios', pay: 1.1, time: 0.85 },
  { label: 'Fake IDs', pay: 1.25, time: 0.7 },
] as const;

/** Open at once, texts and accepted orders together */
export const MAX_OPEN_ORDERS = 2;
/** An unanswered text lapses after this */
export const OFFER_SEC = 75;
export const FIRST_TEXT_SEC = 45;
/** Seconds past the deadline a picked-up order stays open at a graded payout cut (-10% to -40%) */
export const LATE_GRACE_SEC = 60;
const BASE_PAY = 500;
const PAY_PER_METRE = 6;
/** Streets are longer than the straight line, a walker does 5.4 m/s, and everyone gets this much slack */
const DETOUR = 1.35;
const WALK_MPS = 5.4;
const SLACK_SEC = 75;

export function createStreetOrderInbox(): StreetOrderInbox {
  return { offers: [], completedCount: 0, nextTextSec: FIRST_TEXT_SEC, seq: 0 };
}

export function streetOrderLateFactor(order: Pick<StreetOrder, 'remainingSec' | 'pickedUp'>): number {
  if (!order.pickedUp || order.remainingSec >= 0) return 1;
  const lateFrac = Math.min(1, Math.max(0, -order.remainingSec / LATE_GRACE_SEC));
  return 0.9 - 0.3 * lateFrac;
}

export function streetOrderQuote(order: Pick<StreetOrder, 'basePayDirty'> & Partial<Pick<StreetOrder, 'remainingSec' | 'pickedUp'>>, hour: number): number {
  const base = deliveryPay(order.basePayDirty, hour);
  const factor = streetOrderLateFactor({ remainingSec: order.remainingSec ?? 1, pickedUp: order.pickedUp ?? false });
  return factor === 1 ? base : Math.round((base * factor) / 10) * 10;
}

/** Formats remaining time on an open street order, switching to "LATE · 0:48" (grace left) once past the deadline. */
export function streetOrderTimeText(order: Pick<StreetOrder, 'remainingSec'>): string {
  if (order.remainingSec < 0) return `LATE · ${launderTimeLeft(Math.max(0, LATE_GRACE_SEC + order.remainingSec))}`;
  return launderTimeLeft(order.remainingSec);
}

/** Job-card kicker for an active street order. */
export function streetOrderJobKicker(order: Pick<StreetOrder, 'remainingSec'>): string {
  const clock = streetOrderTimeText(order);
  return order.remainingSec < 0 ? clock : `ORDER · ${clock}`;
}

/** What the supplier wants for a package you took and never delivered */
export const packageCost = (order: Pick<StreetOrder, 'basePayDirty'>): number => Math.round(order.basePayDirty * 0.02) * 10;

/** Quiet time after a text (0..1 roll); taking the order brings the next one within KEEN_GAP_SEC */
export const textGap = (roll: number): number => 180 + roll * 45;
export const KEEN_GAP_SEC = 75;

export function generateStreetOrder(
  inbox: StreetOrderInbox,
  drops: readonly DeadDropSpot[],
  opts: {
    roll?: () => number;
    nextId?: (prefix: string) => string;
    /** Straight-line metres between two drops, or from the player when `from` is null */
    metres?: (from: string | null, to: string) => number;
  } = {}
): StreetOrder | null {
  if (inbox.offers.length >= MAX_OPEN_ORDERS) return null;
  const roll = opts.roll ?? Math.random;
  const metres = opts.metres ?? (() => 100);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(roll() * arr.length) % arr.length];
  // two orders never share a spot, as long as there are enough of them
  const free = drops.filter((d) => !inbox.offers.some((o) => o.supplierId === d.id || o.dropId === d.id));
  const spots = free.length >= 2 ? free : drops;
  if (spots.length < 2) return null;
  // one of the two suppliers closest to you, so nobody needs a car to get started
  const supplier = pick([...spots].sort((a, b) => metres(null, a.id) - metres(null, b.id)).slice(0, 2));
  const drop = pick(spots.filter((d) => d !== supplier));
  const pkg = pick(PACKAGES);
  const buyerName = pick(BUYERS.filter((name) => !inbox.offers.some((o) => o.buyerName === name)));
  const handoff = roll() < 0.6 ? 'meet' : 'drop';
  const leg = metres(supplier.id, drop.id);
  const walkSec = ((metres(null, supplier.id) + leg) * DETOUR) / WALK_MPS;
  inbox.seq += 1;
  const order: StreetOrder = {
    id: opts.nextId ? opts.nextId('street') : `street_${inbox.seq}`,
    buyerName,
    itemLabel: pkg.label,
    supplierId: supplier.id,
    supplierLabel: supplier.label,
    dropId: drop.id,
    dropLabel: drop.label,
    handoff,
    basePayDirty: Math.round(((BASE_PAY + leg * PAY_PER_METRE) * pkg.pay) / 10) * 10,
    deadlineSec: Math.ceil(((walkSec + SLACK_SEC) * pkg.time) / 5) * 5,
    remainingSec: OFFER_SEC,
    status: 'pending',
    pickedUp: false,
  };
  inbox.offers.push(order);
  return order;
}

export function acceptStreetOrder(inbox: StreetOrderInbox, orderId: string): boolean {
  const offer = inbox.offers.find((o) => o.id === orderId && o.status === 'pending');
  if (!offer) return false;
  offer.status = 'accepted';
  offer.remainingSec = offer.deadlineSec;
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
  const idx = inbox.offers.findIndex((o) => o.id === orderId && o.status === 'accepted');
  if (idx < 0 || inbox.offers[idx].dropId !== dropId) return { ok: false, payoutDirty: 0, curfewBonus: false };
  const [order] = inbox.offers.splice(idx, 1);
  inbox.completedCount += 1;
  return { ok: true, payoutDirty: streetOrderQuote(order, hour), curfewBonus: inCurfew(hour) };
}

/** Runs every clock and takes out the orders whose time is up */
export function stepStreetOrderInbox(inbox: StreetOrderInbox, dt: number): StreetOrder[] {
  if (dt <= 0) return [];
  for (const o of inbox.offers) o.remainingSec -= dt;
  const isExpired = (o: StreetOrder) =>
    o.status === 'accepted' && o.pickedUp ? o.remainingSec <= -LATE_GRACE_SEC : o.remainingSec <= 0;
  const expired = inbox.offers.filter(isExpired);
  if (expired.length) inbox.offers = inbox.offers.filter((o) => !isExpired(o));
  return expired;
}

/** An inbox from a save, or a fresh one when it's missing or damaged. Orders whose spots are gone are dropped. */
export function readStreetOrderInbox(saved: unknown, drops: readonly DeadDropSpot[]): StreetOrderInbox {
  const fresh = createStreetOrderInbox();
  if (!saved || typeof saved !== 'object') return fresh;
  const raw = saved as Partial<StreetOrderInbox>;
  const count = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : fallback);
  const known = (id: unknown) => drops.some((d) => d.id === id);
  const text = (...values: unknown[]) => values.every((v) => typeof v === 'string');
  const offers = (Array.isArray(raw.offers) ? raw.offers : []).filter((o) =>
    o && text(o.id, o.buyerName, o.itemLabel, o.supplierLabel, o.dropLabel) && known(o.supplierId) && known(o.dropId) &&
    count(o.basePayDirty, 0) > 0 && count(o.deadlineSec, 0) > 0 &&
    typeof o.remainingSec === 'number' && Number.isFinite(o.remainingSec) &&
    (o.status === 'accepted' && o.pickedUp ? o.remainingSec > -LATE_GRACE_SEC : o.remainingSec > 0) &&
    (o.status === 'pending' || o.status === 'accepted'));
  return {
    offers: offers.slice(0, MAX_OPEN_ORDERS),
    completedCount: count(raw.completedCount, 0),
    nextTextSec: count(raw.nextTextSec, fresh.nextTextSec),
    seq: Math.floor(count(raw.seq, 0)),
  };
}

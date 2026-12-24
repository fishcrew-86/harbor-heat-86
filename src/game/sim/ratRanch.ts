import { RAT_FEEDS, RAT_PEN, RATS, type RatCount, type RatFeed, type RatKind, type RatPenState } from '../data/ratPen';
import type { AgentState, CareerEconomyState, PlacedHideoutItem } from '../data/types';
import { cleanFunds, payClean } from '../modes/economy';
import { boxGrown, fillCost, fillHopper, newRatPen, ratTotal } from '../modes/ratPens';
import type { ScreenMain } from './itemScreens';

/** What you do at a Rat Pen and with its rats on the laptop (#395). Each action changes the career; the caller saves it. */
const REACH = 2.6;
/** [E] tops up the hopper once this little is left; the buttons do it any time */
const REFILL_BELOW = 0.9;
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
type Career = CareerEconomyState;
export interface RanchResult { ok: boolean; msg: string }

const homePens = (c: Career) => c.placedHideoutItems.filter((p) => p.kind === 'rat_pen' && p.hideoutId === c.activeHideoutId);
const penOf = (placed: PlacedHideoutItem): RatPenState => (placed.ratPen ??= newRatPen());

/** Pens close enough to use */
export function pensInReach(c: Career, me: AgentState): PlacedHideoutItem[] {
  return homePens(c).filter((p) => Math.hypot(p.x - me.pos.x, p.z - me.pos.z) <= REACH && Math.abs(p.y - me.pos.y) < 2);
}

export function penById(c: Career, id: string): PlacedHideoutItem | undefined {
  return homePens(c).find((p) => p.id === id);
}

/** After the name in the [E] prompt */
export function penNote(placed: PlacedHideoutItem): string {
  const pen = penOf(placed), ready = ratTotal(pen.grown);
  const state = { breeding: '', full: 'full', no_feed: 'needs feed', no_power: 'no power' }[pen.status];
  return [ready ? `${ready} grown` : '', state].filter(Boolean).map((s) => ` · ${s}`).join('');
}

export function penView(placed: PlacedHideoutItem) {
  const pen = penOf(placed);
  return {
    status: pen.status, feed: pen.feed, grown: pen.grown, boxed: pen.boxed,
    feedLeft: pen.feedSec / RAT_PEN.hopperSec,
    /** Until the litter in the nest is grown */
    litterSec: Math.ceil(RAT_PEN.litterSec - pen.litterSec),
    raising: pen.litterAteChow || pen.feed === 'chow' ? 'feeder' as const : 'fancy' as const,
    fills: { chow: fillCost(pen, 'chow'), premium: fillCost(pen, 'premium') } satisfies Record<RatFeed, number>,
  };
}
export type RatPenView = ReturnType<typeof penView>;

export function penMain(c: Career, placed: PlacedHideoutItem): ScreenMain {
  const pen = penOf(placed), ready = ratTotal(pen.grown);
  if (ready) return { action: 'box', key: '', label: `Box up ${ready} ${ready === 1 ? 'rat' : 'rats'}` };
  if (pen.feedSec < RAT_PEN.hopperSec * REFILL_BELOW) {
    const cost = fillCost(pen, pen.feed);
    return { action: 'feed', key: pen.feed, label: `Fill with ${RAT_FEEDS[pen.feed].label} · ${usd(cost)}`, blocked: cleanFunds(c) < cost ? 'Not enough Clean Cash' : undefined };
  }
  return { action: 'box', key: '', label: 'Box up the rats', blocked: 'None are grown yet' };
}

export function feedPen(c: Career, placed: PlacedHideoutItem, feed: string): RanchResult | null {
  if (!Object.hasOwn(RAT_FEEDS, feed)) return null;
  const pen = penOf(placed), kind = feed as RatFeed, { label } = RAT_FEEDS[kind];
  const cost = fillCost(pen, kind);
  if (!cost) return { ok: false, msg: 'The hopper is full.' };
  if (!payClean(c, cost)) return { ok: false, msg: `Need ${usd(cost)} Clean Cash for ${label}.` };
  fillHopper(pen, kind);
  return { ok: true, msg: `Filled the hopper with ${label} for ${usd(cost)}.` };
}

export function boxPen(placed: PlacedHideoutItem): RanchResult {
  const n = boxGrown(penOf(placed));
  return n ? { ok: true, msg: `Boxed ${n} ${n === 1 ? 'rat' : 'rats'}. Sell them on your laptop, in Darkweb.` } : { ok: false, msg: 'No rats are grown yet.' };
}

/** The pen goes back into storage with its rats, feed and boxes, ready to place again */
export function packPen(c: Career, placed: PlacedHideoutItem): RanchResult {
  c.placedHideoutItems = c.placedHideoutItems.filter((p) => p !== placed);
  c.placeableInventory.push({ id: placed.id, kind: placed.kind, value: placed.value, ratPen: placed.ratPen });
  return { ok: true, msg: 'Packed up the Rat Pen, rats and all. Place it again with [B].' };
}

/** Boxed rats in the pens standing in your Hideout */
export function boxedRats(c: Career): RatCount {
  const all: RatCount = { feeder: 0, fancy: 0 };
  for (const p of homePens(c)) {
    all.feeder += p.ratPen?.boxed.feeder ?? 0;
    all.fancy += p.ratPen?.boxed.fancy ?? 0;
  }
  return all;
}

/** Legal pay goes to the Bank (ADR-026) */
export function sellRats(c: Career, kind: string): RanchResult | null {
  if (!Object.hasOwn(RATS, kind)) return null;
  const { label, plural, price } = RATS[kind as RatKind];
  const n = boxedRats(c)[kind as RatKind];
  if (!n) return { ok: false, msg: `No boxed ${plural} to sell.` };
  for (const p of homePens(c)) if (p.ratPen) p.ratPen.boxed[kind as RatKind] = 0;
  c.bankCash += n * price;
  return { ok: true, msg: `Sold ${n} ${n === 1 ? label : plural}: +${usd(n * price)} Clean Cash to the Bank` };
}

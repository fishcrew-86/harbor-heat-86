import { RAT_FEEDS, RAT_PEN, type RatCount, type RatFeed, type RatPenState, type RatPenStatus } from '../data/ratPen';
import type { CareerEconomyState } from '../data/types';
import { poweredItems } from './coolerPower';

/** Rat Pen rules (#395): litters grow in real play time, like the money printers, and only on feed and power. */
const EPS = 1e-6;

type PushEvent = (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void;

export const newRatPen = (): RatPenState => ({
  feedSec: 0, feed: 'chow', litterSec: 0, litterAteChow: false, grown: { feeder: 0, fancy: 0 }, boxed: { feeder: 0, fancy: 0 }, status: 'no_feed',
});

export const ratTotal = (n: RatCount): number => n.feeder + n.fancy;

/** Clean Cash to fill the hopper: you pay for the missing part. Changing feed empties it first. */
export function fillCost(pen: RatPenState, feed: RatFeed): number {
  const left = pen.feed === feed ? pen.feedSec : 0;
  return Math.round(RAT_FEEDS[feed].costClean * (1 - left / RAT_PEN.hopperSec));
}

export function fillHopper(pen: RatPenState, feed: RatFeed): void {
  pen.feed = feed;
  pen.feedSec = RAT_PEN.hopperSec;
}

/** Every grown rat goes from the cages into boxes, which makes room for more. The breeding pair stays. */
export function boxGrown(pen: RatPenState): number {
  const n = ratTotal(pen.grown);
  pen.boxed.feeder += pen.grown.feeder;
  pen.boxed.fancy += pen.grown.fancy;
  pen.grown = { feeder: 0, fancy: 0 };
  return n;
}

const ALERTS: Partial<Record<RatPenStatus, string>> = {
  full: 'Your Rat Pen is full. Box up the rats to keep them breeding.',
  no_feed: 'Your Rat Pen is out of feed.',
  no_power: 'Your Rat Pen has no power. Your hideout is at its Power Limit.',
};

/** Runs your placed pens wherever you are. Nothing dies or leaves: without feed, power or room they just stop breeding. */
export function tickRatPens(state: CareerEconomyState, dt: number, pushEvent: PushEvent): void {
  if (!state.placedHideoutItems.some((p) => p.kind === 'rat_pen')) return;
  const { powered } = poweredItems(state);
  for (const placed of state.placedHideoutItems) {
    if (placed.kind !== 'rat_pen') continue;
    const pen = (placed.ratPen ??= newRatPen());
    if (powered.has(placed.id)) breed(pen, dt);
    const status: RatPenStatus = ratTotal(pen.grown) >= RAT_PEN.room ? 'full' : !powered.has(placed.id) ? 'no_power' : pen.feedSec <= EPS ? 'no_feed' : 'breeding';
    const alert = ALERTS[status];
    // a pen you just boxed up or placed doesn't need a text about its empty hopper: you're standing there
    const news = status !== pen.status && (status !== 'no_feed' || pen.status === 'breeding');
    if (news && alert) pushEvent(`PHONE: ${alert}`, status === 'no_power' ? 'alert' : 'gold');
    pen.status = status;
  }
}

function breed(pen: RatPenState, dt: number): void {
  let left = dt;
  while (left > EPS && pen.feedSec > EPS && ratTotal(pen.grown) < RAT_PEN.room) {
    const step = Math.min(left, pen.feedSec, RAT_PEN.litterSec - pen.litterSec);
    left -= step;
    pen.feedSec -= step;
    pen.litterSec += step;
    if (pen.feed === 'chow') pen.litterAteChow = true;
    if (pen.litterSec < RAT_PEN.litterSec - EPS) continue;
    const kind = pen.litterAteChow ? 'feeder' : 'fancy';
    pen.grown[kind] += Math.min(RAT_PEN.litter, RAT_PEN.room - ratTotal(pen.grown));
    pen.litterSec = 0;
    pen.litterAteChow = false;
  }
  if (pen.feedSec <= EPS) pen.feedSec = 0;
}

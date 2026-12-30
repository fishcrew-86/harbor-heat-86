import { GETAWAY_NIGHT, isGetawayHour } from '../data/getawayJobs';
import type { CareerEconomyState } from '../data/types';
import { getawayOffers, type GetawayView } from '../sim/getaway';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** What the objective card says on a getaway job (#810) */
export function getawayCard(g: GetawayView): { kicker: string; main: string; sub: string; alert: boolean } {
  const left = `${Math.ceil(g.leftSec)}s`;
  const pay = `<span class="sr-obj-pay">${money(g.pay)}</span>`;
  if (g.stage === 'pickup') {
    return { kicker: `GETAWAY · ${left} TO REACH IT`, main: `Find the <b>${g.job.car.label}</b>`, sub: `At ${g.job.pickupName} ${pay}`, alert: false };
  }
  const state = `${g.seen ? `Seen ${g.seen}×` : 'Unseen'} · car ${Math.round(g.condition * 100)}% ${pay}`;
  if (g.outSec !== null) return { kicker: `GETAWAY · ${left}`, main: `Get back in the car: <b>${Math.ceil(g.outSec)}s</b>`, sub: state, alert: true };
  return {
    kicker: `GETAWAY · ${left}${g.watched ? ' · POLICE IN VIEW' : ''}`,
    main: g.tooHot ? 'Lose the police, then deliver' : `Stop at <b>${g.job.dropName}</b>`,
    sub: state, alert: g.watched || g.tooHot,
  };
}

/** Tonight's getaway jobs for the phone, or a line saying when they come in */
export function getawayRows(career: CareerEconomyState, day: number, now: number): { rows: string; note: string } {
  if (career.getaway?.run) return { rows: '', note: '' };
  if (!isGetawayHour(now)) return { rows: '', note: `<p>Getaway jobs: ${hour(GETAWAY_NIGHT.from)}–${hour(GETAWAY_NIGHT.to)}.</p>` };
  const offers = getawayOffers(career, day, now);
  if (!offers.length) return { rows: '', note: '<p>No more getaway jobs tonight.</p>' };
  return {
    rows: `<header><small>GETAWAY · TONIGHT</small></header>
    ${offers.map((j) => `<button class="bp-load" data-action="getaway-accept-${j.id}">
      <b>${j.car.label}</b><strong>${money(j.pay)}</strong>
      <span>${j.pickupName} → ${j.dropName}</span><em>${j.limitSec}s</em></button>`).join('')}
    <p>Less pay if police see the car or you damage it.</p>`,
    note: '',
  };
}

/** One line for the Journal and the phone's own job card */
export const getawayDetail = ({ job, stage, pay }: GetawayView): string =>
  `${stage === 'pickup' ? `Get the ${job.car.label} at ${job.pickupName}` : `Take the ${job.car.label} to ${job.dropName}`} · ${money(pay)}`;

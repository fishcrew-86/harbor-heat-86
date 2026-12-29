import type { CareerEconomyState } from '../data/types';
import { FARES, fareMode, farePay, rideComfort, VIP_WALKOUT, type FareMode } from '../sim/fareModes';
import type { TaxiShift } from '../sim/taxi';

/** The night cab on the phone and on the job card (#812): which kind of fare it is, and what the way you drive is worth. */

type CabJob = CareerEconomyState['activeFreightJob'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** What the extra on top is called, and how big it can get */
const EXTRA: Record<FareMode, string> = {
  comfort: `Tip up to ${percent(FARES.comfort.topExtra)}`,
  urgent: `Early bonus up to ${percent(FARES.urgent.topExtra)}`,
  vip: `Tip up to ${percent(FARES.vip.topExtra)}`,
};

/** Jobly's list of fares to go on duty for */
export function cabJobs(vipLock: string | null): string {
  const row = (action: string, name: string, extra: string, pitch: string, note: string, locked = false) =>
    `<button class="bp-load" ${locked ? 'disabled' : `data-action="cab-${action}"`}><b>${name}</b><strong>${extra}</strong><span>${pitch}</span><em>${esc(note)}</em></button>`;
  return '<div class="bp-runs"><header><small>NIGHT CAB</small></header>'
    + row('start', 'Comfort fare', `Up to +${percent(FARES.comfort.topExtra)}`, FARES.comfort.pitch, 'Tip · no rush')
    + row('urgent', 'Urgent fare', `Up to +${percent(FARES.urgent.topExtra)}`, FARES.urgent.pitch, 'Early bonus · short clock')
    + row('vip', 'VIP fare', vipLock ? 'Locked' : `+${percent(FARES.vip.pay - 1)} pay`, FARES.vip.pitch, vipLock ?? EXTRA.vip, !!vipLock)
    + row('wanted', 'Wanted rider', '+60% pay', 'Urgent, with police after them.', '+1 Heat')
    + '<p>Sedan or coupe. VIPs also like a Stiletto.</p></div>';
}

/** Jobly while you are on duty */
export function cabOnDuty(ride: TaxiShift, job: CabJob): string {
  const mode = fareMode(ride);
  return `<small>${FARES[mode].name.toUpperCase()} FARE / ON DUTY</small><h2>${esc(ride.destination.name)}</h2>`
    + `<p>${money(job?.payoutClean ?? 0)} · ${EXTRA[mode]}<br>${FARES[mode].pitch}</p>`;
}

/** The job card's top line and bottom line. `rate` is what today does to every fare (cabRate). */
export function cabCard(ride: TaxiShift, job: NonNullable<CabJob>, rate: number): { kicker: string; sub: string } {
  const mode = fareMode(ride), { name } = FARES[mode];
  const sum = (n: number) => money(Math.round(n * rate));
  if (!job.pickedUp) {
    return { kicker: `${name} cab · ${Math.ceil(ride.patience)}s`.toUpperCase(), sub: `${EXTRA[mode]} <span class="sr-obj-pay">${sum(job.payoutClean)}</span>` };
  }
  const { fare, extra } = farePay(ride, job.payoutClean);
  const late = ride.patience < 0;
  const share = mode === 'urgent' ? Math.max(0, ride.patience / ride.budget) : rideComfort(ride);
  const low = share < (mode === 'urgent' ? 0.25 : VIP_WALKOUT);
  const meter = `<span class="sr-cab-meter"><i class="${low ? 'low' : ''}" style="width:${percent(share)}"></i></span>`;
  const label = mode === 'urgent' ? 'Early' : 'Comfort';
  const extraText = extra ? ` + ${sum(extra)} ${mode === 'urgent' ? 'bonus' : 'tip'}` : '';
  return {
    kicker: `${name} cab · ${late ? 'late, fare falling' : `${Math.ceil(ride.patience)}s`}`.toUpperCase(),
    sub: `${late ? '' : `${label}${meter}`}<span class="sr-obj-pay">${sum(fare)}${extraText}</span>`,
  };
}

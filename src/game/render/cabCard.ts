import type { CareerEconomyState } from '../data/types';
import { CAB_NIGHT_BONUS, callFare, callRefusal, isCabNight, sortedCalls } from '../sim/cabBoard';
import { FARES, fareMode, farePay, rideComfort, vipRefusal, VIP_WALKOUT, type FareMode } from '../sim/fareModes';
import { cleanFunds, shortBy } from '../modes/economy';
import { townHours } from '../sim/simClock';
import type { SimSnapshot } from '../sim/simulation';
import { MEDALLION_PRICE, type TaxiShift } from '../sim/taxi';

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

interface FareFields {
  mode: FareMode;
  wanted: boolean;
  name?: string;
  fare: number;
  pickup: { name: string };
  destination: { name: string };
  meters?: number;
  away: string;
}

type Spot = { x: number; z: number };
const metres = (n: number) => `${n.toLocaleString('en-US')} m`;
const metresTo = (a: Spot, b: Spot) => metres(Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 10) * 10);

/** What a fare says about itself. Every fare has every slot, filled or not, so the columns line up from row to row. */
const fareFields = (f: FareFields): string =>
  `<span class="bp-who"><i data-mode="${f.wanted ? 'wanted' : f.mode}">${f.wanted ? 'WANTED' : FARES[f.mode].name.toUpperCase()}</i><b>${esc(f.name ?? 'Your rider')}</b><strong>${money(f.fare)}</strong></span>
  <span class="bp-way"><span>${esc(f.pickup.name)}</span><u>→</u><span>${esc(f.destination.name)}</span></span>
  <span class="bp-facts"><span>${f.meters === undefined ? '' : `${metres(f.meters)} trip`}</span><span>${f.away}</span><span class="bp-heat">${f.wanted ? '+1 Heat' : ''}</span><span>${f.mode === 'urgent' ? 'Fast' : 'Smooth'}: up to +${percent(FARES[f.mode].topExtra)}</span></span>`;

/** The Taxi app while you are free: a licence to buy, or the riders waiting for a cab, nearest first */
export function cabApp(s: Pick<SimSnapshot, 'career' | 'cabCalls' | 'localVehicle' | 'localAgent' | 'townClock'>): string {
  const c = s.career, car = s.localVehicle, me = car?.pos ?? s.localAgent.pos, hour = townHours(s.townClock);
  if (!c.taxiMedallion) {
    const short = shortBy(cleanFunds(c), MEDALLION_PRICE);
    return `<h2>Drive a cab</h2><p>Pick up riders all over town, day or night, in any sedan or coupe. It takes a license, called a medallion. You buy it once.</p>
      <button data-action="cab-buy">Buy the medallion · ${money(MEDALLION_PRICE)}</button>${short ? `<p class="bp-short">${short}</p>` : ''}`;
  }
  const locked = vipRefusal(c, car);
  const rows = sortedCalls(s.cabCalls, me, !!locked).map((call) => {
    const no = callRefusal(call, c, car);
    return `<button class="bp-load bp-ride" ${no ? 'disabled' : `data-action="cab-take:${call.id}"`}>${fareFields({ ...call, wanted: call.rider === 'Wanted', fare: callFare(call, hour), away: `${metresTo(me, call.pickup)} away` })}${no ? `<span class="bp-why">${esc(no)}</span>` : ''}</button>`;
  }).join('');
  const how = (['comfort', 'urgent', 'vip'] as const).map((m) => `<p><b>${FARES[m].name}</b> ${FARES[m].pitch} ${EXTRA[m]}.</p>`).join('')
    + '<p><b>Wanted</b> Pays more, in a hurry like Urgent. +1 Heat when they get in.</p>';
  return `<div class="bp-runs bp-rides"><header><small>${s.cabCalls.length} WAITING FOR A CAB</small>${isCabNight(hour) ? `<small>NIGHT +${CAB_NIGHT_BONUS}%</small>` : ''}</header>${rows}${how}</div>`;
}

/** What the app shows depends on this; the phone redraws when it changes */
export const cabAppSig = (s: Pick<SimSnapshot, 'career' | 'cabCalls' | 'localVehicle' | 'localAgent' | 'townClock' | 'taxi'>): string => {
  const me = s.localVehicle?.pos ?? s.localAgent.pos;
  return [vipRefusal(s.career, s.localVehicle), isCabNight(townHours(s.townClock)), !!s.taxi, ...s.cabCalls.map((c) => c.id), Math.round(me.x / 20), Math.round(me.z / 20)].join();
};

/** The Taxi app while you are on duty: the fare you took, laid out as it was on the list */
export function cabOnDuty(ride: TaxiShift, job: CabJob, me: Spot): string {
  const mode = fareMode(ride), aboard = !!job?.pickedUp;
  const away = aboard ? `${metresTo(me, ride.destination)} to go` : `${metresTo(me, ride.pickup)} away`;
  return `<div class="bp-runs bp-rides"><header><small>ON DUTY</small><small>${aboard ? 'RIDER ABOARD' : 'GO TO THE PICKUP'}</small></header>
    <div class="bp-load bp-ride">${fareFields({ ...ride, mode, wanted: ride.rider === 'Wanted', fare: job?.payoutClean ?? 0, away })}</div>
    <p>${FARES[mode].pitch} ${EXTRA[mode]}.</p></div>`
    + (!aboard ? '<button data-action="cab-skip">Decline and find another</button>' : '')
    + '<button data-action="cab-stop">Go off duty and cancel</button>';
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
    kicker: `${name} cab · ${late ? 'late' : `${Math.ceil(ride.patience)}s`}`.toUpperCase(),
    sub: `${late ? 'Fare falling ' : `${label}${meter}`}<span class="sr-obj-pay">${sum(fare)}${extraText}</span>`,
  };
}

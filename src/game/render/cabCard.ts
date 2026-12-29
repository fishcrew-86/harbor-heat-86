import type { CareerEconomyState } from '../data/types';
import { CAB_NIGHT_BONUS, callFare, callRefusal, isCabNight, sortedCalls } from '../sim/cabBoard';
import { FARES, fareMode, farePay, rideComfort, vipRefusal, VIP_WALKOUT, type FareMode } from '../sim/fareModes';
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

/** The Taxi app while you are free: a licence to buy, or the riders waiting for a cab, nearest first */
export function cabApp(s: Pick<SimSnapshot, 'career' | 'cabCalls' | 'localVehicle' | 'localAgent' | 'townClock'>): string {
  const c = s.career, car = s.localVehicle, me = car?.pos ?? s.localAgent.pos, hour = townHours(s.townClock);
  if (!c.taxiMedallion) {
    return `<h2>Drive a cab</h2><p>Pick up riders all over town, day or night, in any sedan or coupe. It takes a license, called a medallion. You buy it once.</p>
      <button data-action="cab-buy">Buy the medallion · ${money(MEDALLION_PRICE)}</button>`;
  }
  const locked = vipRefusal(c, car);
  const rows = sortedCalls(s.cabCalls, me, !!locked).map((call) => {
    const no = callRefusal(call, c, car), wanted = call.rider === 'Wanted';
    const away = Math.round(Math.hypot(call.pickup.x - me.x, call.pickup.z - me.z) / 10) * 10;
    return `<button class="bp-load bp-ride" ${no ? 'disabled' : `data-action="cab-take:${call.id}"`}>
      <b><i data-mode="${wanted ? 'wanted' : call.mode}">${wanted ? 'WANTED' : FARES[call.mode].name.toUpperCase()}</i>${esc(call.name)}</b><strong>${money(callFare(call, hour))}</strong>
      <span>${esc(call.pickup.name)} <u>→</u> ${esc(call.destination.name)}</span>
      <em>${no ? esc(no) : `${wanted ? '+1 Heat · ' : ''}${call.meters} m trip · ${away} m away`}</em>${no ? '' : `<s>${call.mode === 'urgent' ? 'Fast' : 'Smooth'}: up to +${percent(FARES[call.mode].topExtra)}</s>`}</button>`;
  }).join('');
  const how = (['comfort', 'urgent', 'vip'] as const).map((m) => `<p><b>${FARES[m].name}</b> ${FARES[m].pitch} ${EXTRA[m]}.</p>`).join('');
  return `<div class="bp-runs bp-rides"><header><small>${s.cabCalls.length} WAITING FOR A CAB</small>${isCabNight(hour) ? `<small>NIGHT +${CAB_NIGHT_BONUS}%</small>` : ''}</header>${rows}${how}</div>`;
}

/** What the app shows depends on this; the phone redraws when it changes */
export const cabAppSig = (s: Pick<SimSnapshot, 'career' | 'cabCalls' | 'localVehicle' | 'localAgent' | 'townClock' | 'taxi'>): string => {
  const me = s.localVehicle?.pos ?? s.localAgent.pos;
  return [vipRefusal(s.career, s.localVehicle), isCabNight(townHours(s.townClock)), !!s.taxi, ...s.cabCalls.map((c) => c.id), Math.round(me.x / 20), Math.round(me.z / 20)].join();
};

/** The Taxi app while you are on duty */
export function cabOnDuty(ride: TaxiShift, job: CabJob): string {
  const mode = fareMode(ride);
  return `<small>${FARES[mode].name.toUpperCase()} FARE / ON DUTY</small><h2>${ride.name ? `${esc(ride.name)}: ` : ''}${esc(ride.pickup.name)} → ${esc(ride.destination.name)}</h2>`
    + `<p>${money(job?.payoutClean ?? 0)} · ${EXTRA[mode]}<br>${FARES[mode].pitch}</p>`
    + (!job?.pickedUp ? '<button data-action="cab-skip">Decline and find another</button>' : '')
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
    kicker: `${name} cab · ${late ? 'late, fare falling' : `${Math.ceil(ride.patience)}s`}`.toUpperCase(),
    sub: `${late ? '' : `${label}${meter}`}<span class="sr-obj-pay">${sum(fare)}${extraText}</span>`,
  };
}

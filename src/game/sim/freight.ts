import { FREIGHT_JOBS } from '../data/economyConfig';
import { coolerFreshness } from './organRun';
import type { FreightJobState, ItemEntity } from '../data/types';

export function freightQuote(job: FreightJobState, cargo: ItemEntity[]) {
  const offer = FREIGHT_JOBS[job.offerIndex ?? 0];
  const condition = Math.min(...cargo.map(item => item.freightIntegrity ?? 100));
  const integrity = Math.max(.25, 1 - (100 - condition) / 100 * (offer.cargo === 'fragile' ? 2 : 1));
  const late = (job.transitSec ?? 0) > offer.deadline;
  // nobody asks which way an organ cooler came
  const detour = !offer.illegal && (job.traveled ?? 0) > offer.routeMeters;
  const timeFactor = offer.cargo === 'organ' ? coolerFreshness(job, offer) : !late ? 1 : offer.cargo === 'chilled' ? .5 : .9;
  const amount = job.payoutClean * integrity * timeFactor * (detour ? .9 : 1);
  return { amount, condition, late, detour, spill: offer.cargo === 'hazard' && condition < 75 };
}

/** Share of an organ cooler's pay that is left right now, cold and knocks included; every other load shows its full pay */
export function coolerPayLeft(job: FreightJobState, items: readonly ItemEntity[]): number {
  if (FREIGHT_JOBS[job.offerIndex ?? 0].cargo !== 'organ') return 1;
  const cargo = items.filter((i) => i.freightJobId === job.id && !i.consumed);
  return cargo.length ? freightQuote(job, cargo).amount / job.payoutClean : 1;
}

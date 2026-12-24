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

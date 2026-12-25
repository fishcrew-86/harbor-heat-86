import type { CareerEconomyState, CityConfig } from '../data/types';

/**
 * Which job the objective card shows: true for the smuggling run, false for the freight or cab job. With both open it
 * follows the waypoint, so the text and the arrow are always about the same job. In the air it stays on the run,
 * because the card is where the pilot reads how to drop a crate.
 */
export function cardShowsSmuggleRun(city: CityConfig, career: CareerEconomyState, airborne: boolean): boolean {
  const { activeSmuggleRun: run, activeFreightJob: job, pinnedWaypoint: pin } = career;
  if (!run || !job || airborne) return Boolean(run);
  const drop = city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
  return Boolean(pin && drop && Math.hypot(pin.x - drop.x, pin.z - drop.z) < 1);
}

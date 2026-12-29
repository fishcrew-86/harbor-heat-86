import type { CareerEconomyState, CityConfig } from '../data/types';

/**
 * Which job the objective card shows: true for the smuggling run, false for the freight or cab job. With both open it
 * follows the waypoint, so the text and the arrow are always about the same job. In the air it stays on the run,
 * because the card is where the pilot reads how to drop a crate.
 */
export function cardShowsSmuggleRun(city: CityConfig, career: CareerEconomyState, airborne: boolean): boolean {
  const { activeSmuggleRun: run, activeFreightJob: job, pinnedWaypoint: pin } = career;
  if (!run || !job || airborne) return Boolean(run);
  if (pin?.label.startsWith('AIRSTRIP ESCROW')) return true;
  const drop = city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
  return Boolean(pin && drop && Math.hypot(pin.x - drop.x, pin.z - drop.z) < 1);
}

/** Where the freight or cab job goes next */
export function freightPin(city: CityConfig, { activeFreightJob: job }: CareerEconomyState): CareerEconomyState['pinnedWaypoint'] {
  const stop = job && city.freightNodes.find((n) => n.id === (job.pickedUp ? job.dropoffNodeId : job.pickupNodeId));
  return stop ? { label: `${job.pickedUp ? 'DELIVER' : 'PICKUP'}: ${stop.name}`, x: stop.x, z: stop.z } : null;
}

/** Taking off with both jobs open turns the arrow to the island too, unless it points somewhere you chose yourself */
export function pinRunInTheAir(city: CityConfig, career: CareerEconomyState): void {
  const { activeSmuggleRun: run, pinnedWaypoint: pin } = career;
  const freight = freightPin(city, career);
  const drop = run && city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
  if (!run || !drop || !freight || !pin || Math.hypot(pin.x - freight.x, pin.z - freight.z) >= 1) return;
  career.pinnedWaypoint = { label: `AIR DROP: ${run.dropName}`, x: drop.x, z: drop.z };
}

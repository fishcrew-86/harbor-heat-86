import type { CityConfig } from '../data/types';
import { GETAWAY_JOBS } from '../data/getawayJobs';
import { resolveCityPlacementVec3 } from '../data/sites';
import { DROP_LABEL } from '../sim/storefront';
import { clockText, DUFFEL_PIN } from '../sim/bustPenalty';
import { SERVICE_PIN } from '../sim/custody';
import { isParcel, PARCEL_PIN } from '../sim/storeParcel';
import type { SimSnapshot } from '../sim/simulation';
import type { Waypoint } from './gpsMinimap';

/** What's yours on the map (#398): your Hideout, vehicles and fronts, and where the job you're on wants you. */
export type OwnMarkerKind = 'hideout' | 'vehicle' | 'impounded' | 'pickup' | 'dropoff' | 'front' | 'seized' | 'cab' | 'litter' | 'bin';
/** The label is also what the waypoint is called when you pin it, so jobs use the same words as their own pins. */
export interface OwnMarker extends Waypoint {
  kind: OwnMarkerKind;
  /** A few characters under the badge: time left */
  note?: string;
}

export const OWN_LEGEND: readonly [OwnMarkerKind, string][] = [
  ['hideout', 'Your hideout'],
  ['vehicle', 'Your vehicle'],
  ['impounded', 'Impounded'],
  ['front', 'Front you own'],
  ['pickup', 'Job pick-up'],
  ['dropoff', 'Job drop-off'],
  ['seized', 'Seized goods, time left'],
  ['cab', 'Cab waiting for you'],
  ['litter', 'Litter to pick up'],
  ['bin', 'Bin for your bag'],
];

export type OwnMarkerSource = Pick<SimSnapshot, 'career' | 'vehicles' | 'localAgent' | 'fleetRuns' | 'items'> & Partial<Pick<SimSnapshot, 'seizedGoods' | 'quickCab' | 'custody'>>;

const spotOf = (city: CityConfig, placement: string) => {
  const { x, z } = resolveCityPlacementVec3(city, placement);
  return { x, z };
};

/** Worked out from the live game each time, so nothing here can go stale. When badges crowd, later ones make way. */
export function ownMarkers(city: CityConfig, { career, vehicles, localAgent, fleetRuns, items, seizedGoods, quickCab, custody }: OwnMarkerSource): OwnMarker[] {
  const out: OwnMarker[] = [];
  // first in line for a place on the map: they are gone in minutes
  for (const { mine, name, leftSec, pos } of seizedGoods ?? []) {
    out.push({ kind: 'seized', label: mine ? DUFFEL_PIN : `${name}'s seized goods`, x: pos.x, z: pos.z, note: clockText(leftSec) });
  }
  if (quickCab) out.push({ kind: 'cab', label: 'Cab back into town', x: quickCab.pos.x, z: quickCab.pos.z });
  if (custody?.stage === 'service') {
    for (const { x, z } of custody.targets) out.push(custody.bin ? { kind: 'bin', label: SERVICE_PIN, x, z } : { kind: 'litter', label: SERVICE_PIN, x, z });
  }
  for (const front of city.frontBusinesses) {
    if (career.ownedFrontIds.includes(front.id)) out.push({ kind: 'front', label: `${front.name} · yours`, x: front.x, z: front.z });
  }
  if (city.placements.hideout) {
    const { x, z } = resolveCityPlacementVec3(city, 'hideout');
    out.push({ kind: 'hideout', label: 'Your Hideout', x, z });
  }

  const job = career.activeFreightJob;
  if (job) {
    const taxi = job.kind === 'taxi';
    const pickup = job.pickedUp ? undefined : city.freightNodes.find((n) => n.id === job.pickupNodeId);
    const drop = city.freightNodes.find((n) => n.id === job.dropoffNodeId);
    if (pickup) out.push({ kind: 'pickup', label: `PICKUP: ${pickup.name}`, x: pickup.x, z: pickup.z });
    if (drop) out.push({ kind: 'dropoff', label: `${taxi ? 'TAXI DROP' : 'DELIVER'}: ${drop.name}`, x: drop.x, z: drop.z });
  }
  const getaway = career.getaway?.run;
  const drive = getaway && GETAWAY_JOBS.find((j) => j.id === getaway.id);
  if (drive) {
    // the labels are the ones the job's own pin has
    if (getaway.stage === 'pickup') out.push({ kind: 'pickup', label: `GETAWAY CAR: ${drive.car.label}`, ...spotOf(city, drive.pickup) });
    out.push({ kind: 'dropoff', label: `GETAWAY DROP: ${drive.dropName}`, ...spotOf(city, drive.drop) });
  }
  const run = career.activeSmuggleRun;
  const pad = run && city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
  if (run && pad) out.push({ kind: 'dropoff', label: `AIR DROP: ${run.dropName}`, x: pad.x, z: pad.z });
  // once you have the parcel it goes to your Hideout, which is marked already, unless you left it lying somewhere
  if (career.order && !career.order.carrier) {
    const { x, z } = resolveCityPlacementVec3(city, career.order.drop);
    out.push({ kind: 'pickup', label: DROP_LABEL, x, z });
  }
  const parcel = career.order?.carrier ? items.find((i) => isParcel(i) && !i.consumed && !i.holderId && !i.inVehicleTrunkId) : undefined;
  if (parcel) out.push({ kind: 'pickup', label: PARCEL_PIN, x: parcel.pos.x, z: parcel.pos.z });
  if (career.moving?.length) {
    // boxes still waiting at the old place, one marker for the pile
    const box = items.find((i) => i.movingOwner === localAgent.id && !i.consumed && !i.holderId && !i.inVehicleTrunkId);
    if (box) out.push({ kind: 'pickup', label: 'MOVING DAY', x: box.pos.x, z: box.pos.z });
  }

  for (const v of vehicles) {
    // the one you're in is your own arrow, and hired vans report to the Fleet Screen (ADR-025)
    if (v.ownerId !== localAgent.id || !v.isPersonalOwned || v.id === localAgent.vehicleId) continue;
    if (fleetRuns.some((r) => r.van.id === v.id)) continue;
    out.push(v.impounded
      ? { kind: 'impounded', label: `${v.label} · impounded`, x: v.pos.x, z: v.pos.z }
      : { kind: 'vehicle', label: v.label, x: v.pos.x, z: v.pos.z });
  }
  return out;
}

export interface Spot { x: number; y: number; r: number }

const AROUND = [[0, -1], [1, 0], [-1, 0], [0, 1], [0.7, -0.7], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]];

/** Where to draw a badge of radius `r` so it hides none of the `taken` spots: in place, or the nearest free spot around it. */
export function freeSpot(x: number, y: number, r: number, taken: readonly Spot[], width: number, height: number): Spot {
  const free = (px: number, py: number) => !taken.some((t) => Math.hypot(t.x - px, t.y - py) < t.r + r);
  if (free(x, y)) return { x, y, r };
  for (let ring = 2.2; ring <= 9; ring += 1.1) {
    for (const [dx, dy] of AROUND) {
      const px = x + dx * ring * r, py = y + dy * ring * r;
      if (px >= r && py >= r && px <= width - r && py <= height - r && free(px, py)) return { x: px, y: py, r };
    }
  }
  return { x, y, r };
}

const INK = '#202524', CREAM = '#f9f3e6', GOLD = '#ffd15b', RED = '#e2574a', BLUE = '#2f6fe0', GREEN = '#8fd18a';

/** Yours are round, jobs are square, and each has its own picture, so no two depend on colour. */
export function drawOwnIcon(ctx: CanvasRenderingContext2D, kind: OwnMarkerKind, x: number, y: number, r: number): void {
  const jobIcon = kind === 'pickup' || kind === 'dropoff';
  const fill = kind === 'impounded' ? RED : kind === 'seized' ? BLUE : kind === 'cab' ? GOLD : kind === 'litter' || kind === 'bin' ? GREEN : CREAM;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 9, r / 9);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (jobIcon) ctx.rect(-8, -8, 16, 16);
  else ctx.arc(0, 0, 8.4, 0, Math.PI * 2);
  ctx.fillStyle = jobIcon ? INK : fill;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = jobIcon ? GOLD : INK;
  ctx.stroke();
  const glyph = jobIcon ? GOLD : kind === 'impounded' || kind === 'seized' ? CREAM : INK;
  ctx.fillStyle = ctx.strokeStyle = glyph;
  ctx.beginPath();
  if (kind === 'hideout') {
    ctx.moveTo(0, -5.8);
    ctx.lineTo(5.8, -0.4);
    ctx.lineTo(4, -0.4);
    ctx.lineTo(4, 4.6);
    ctx.lineTo(-4, 4.6);
    ctx.lineTo(-4, -0.4);
    ctx.lineTo(-5.8, -0.4);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.fillRect(-1.3, 1, 2.6, 3.6);
  } else if (kind === 'vehicle') {
    // a car from the side
    ctx.moveTo(-6.2, 2.4);
    ctx.lineTo(-6.2, -0.6);
    ctx.lineTo(-3.6, -1);
    ctx.lineTo(-2, -3.8);
    ctx.lineTo(2.2, -3.8);
    ctx.lineTo(4, -1);
    ctx.lineTo(6.2, -0.4);
    ctx.lineTo(6.2, 2.4);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-3.2, 2.6, 1.9, 0, Math.PI * 2);
    ctx.arc(3.2, 2.6, 1.9, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'impounded') {
    // a padlock
    ctx.fillRect(-4.2, -0.8, 8.4, 5.6);
    ctx.lineWidth = 1.7;
    ctx.arc(0, -1.4, 2.7, Math.PI, 0);
    ctx.stroke();
  } else if (kind === 'seized') {
    // a duffel bag with its handles up
    ctx.beginPath();
    ctx.ellipse(0, 1.7, 6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -0.6, 3.2, Math.PI, 0);
    ctx.stroke();
  } else if (kind === 'litter') {
    // a crumpled can
    ctx.fillRect(-2.8, -4.4, 5.6, 8.8);
    ctx.fillStyle = GREEN;
    ctx.fillRect(-2.8, -1.4, 5.6, 1.4);
  } else if (kind === 'bin') {
    // a bin with its lid
    ctx.fillRect(-4.8, -4.8, 9.6, 1.7);
    ctx.moveTo(-3.9, -2.2);
    ctx.lineTo(3.9, -2.2);
    ctx.lineTo(3, 5);
    ctx.lineTo(-3, 5);
    ctx.fill();
  } else if (kind === 'cab') {
    ctx.font = '800 7px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAB', 0, 0.6);
  } else if (kind === 'front') {
    // a dollar sign over the shop
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', 0, 0.8);
  } else if (kind === 'pickup') {
    // a taped box
    ctx.lineWidth = 1.7;
    ctx.strokeRect(-4.8, -4.4, 9.6, 9);
    ctx.moveTo(-4.8, -1);
    ctx.lineTo(4.8, -1);
    ctx.moveTo(0, -4.4);
    ctx.lineTo(0, -1);
    ctx.stroke();
  } else {
    // a flag
    ctx.fillRect(-4.2, -5.6, 1.7, 11.4);
    ctx.moveTo(-2.5, -5.6);
    ctx.lineTo(5.2, -2.6);
    ctx.lineTo(-2.5, 0.6);
    ctx.fill();
  }
  ctx.restore();
}

import type { CityConfig } from '../data/types';

/**
 * Where the Coast Guard boats and their searchlights are. The visuals and the smuggling rules both read this, so players
 * are only ever caught by a light they can see. Pure and deterministic: no Three.js, no randomness, no wall clock.
 */

export interface PatrolRoute {
  siteId: string;
  phase: number;
  padX: number;
  padZ: number;
  seaCenterX: number;
  seaCenterZ: number;
}

/** Shared by every boat. Curfew speeds the patrol up, so angles are added up step by step: scaling the whole elapsed time by a new speed would make the boats jump. */
export interface PatrolClock {
  patrolAngle: number;
  sweepAngle: number;
  /** 0 = day patrol, 1 = curfew patrol; null until the first step, which starts at the right one */
  alert: number | null;
}

export interface PatrolPose {
  boatX: number;
  boatZ: number;
  velX: number;
  velZ: number;
  /** Centre of the light on the ground */
  lightX: number;
  lightZ: number;
  /** Size of the light on the ground, against its daytime size */
  lightScale: number;
}

const SEA_OFFSET_Z: Record<string, number> = {
  smuggle_drop_lighthouse: -82,
  smuggle_drop_cay: -72,
  smuggle_drop_rocky: -86,
};
export const PATROL_SITE_IDS = Object.keys(SEA_OFFSET_Z);

/** How long the patrol takes to change pace when curfew starts or ends */
const CURFEW_EASE_SEC = 5;
/** Metres west of the pad the light may sweep, where a cliff would swallow it */
const SWEEP_WEST_LIMIT: Record<string, number> = { smuggle_drop_rocky: 14 };
const PATROL_HALF_X = 56;
const PATROL_HALF_Z = 14;
/** Radius of the light's bright part; the drawn disc is 15 m and fades out over its edge */
export const LIGHT_RADIUS_M = 12;

export const patrolEase = (clock: PatrolClock, day: number, curfew: number) => day + (curfew - day) * (clock.alert ?? 0);

export function createPatrolClock(): PatrolClock {
  return { patrolAngle: 0, sweepAngle: 0, alert: null };
}

export function stepPatrolClock(clock: PatrolClock, dt: number, inCurfew: boolean): void {
  const step = Math.max(0, dt);
  const target = inCurfew ? 1 : 0;
  const most = step / CURFEW_EASE_SEC;
  clock.alert = clock.alert === null ? target : clock.alert + Math.max(-most, Math.min(most, target - clock.alert));
  clock.patrolAngle += patrolEase(clock, 0.15, 0.26) * step;
  clock.sweepAngle += patrolEase(clock, 0.42, 0.72) * step;
}

function hashPhase(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 360) * (Math.PI / 180);
}

/** The offshore route by a drop pad, or null when the map has no such pad */
export function patrolRoute(city: CityConfig, siteId: string): PatrolRoute | null {
  const drop = city.sites.find((s) => s.id === siteId)?.nodes.drop;
  if (!drop || SEA_OFFSET_Z[siteId] === undefined) return null;
  return { siteId, phase: hashPhase(siteId), padX: drop.x, padZ: drop.z, seaCenterX: drop.x, seaCenterZ: drop.z + SEA_OFFSET_Z[siteId] };
}

/** An offshore ellipse in deep water, with the light sweeping across the pad */
export function patrolPose(route: PatrolRoute, clock: PatrolClock): PatrolPose {
  const t = clock.patrolAngle + route.phase;
  const speed = patrolEase(clock, 0.15, 0.26);
  const east = patrolEase(clock, 36, 26);
  const west = Math.min(east, SWEEP_WEST_LIMIT[route.siteId] ?? east);
  return {
    boatX: route.seaCenterX + Math.cos(t) * PATROL_HALF_X,
    boatZ: route.seaCenterZ + Math.sin(t) * PATROL_HALF_Z,
    velX: -Math.sin(t) * PATROL_HALF_X * speed,
    velZ: Math.cos(t) * PATROL_HALF_Z * speed,
    lightX: route.padX + ((Math.sin(clock.sweepAngle + route.phase) + 1) / 2) * (east + west) - west,
    lightZ: route.padZ,
    lightScale: patrolEase(clock, 1, 1.25),
  };
}

export function isInPatrolLight(pos: { x: number; z: number }, pose: PatrolPose): boolean {
  return Math.hypot(pos.x - pose.lightX, pos.z - pose.lightZ) <= LIGHT_RADIUS_M * pose.lightScale;
}

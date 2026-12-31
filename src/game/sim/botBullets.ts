import type { BotBulletWire } from '../../../server/types';
import type { Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import type { RayHit } from './ballistics';
import { bulletDamage, CAR_BULLETS, landsOn, shootCar, shootCars } from './carBullets';
import type { FriendCruisers } from './friendCruisers';
import { distXZ } from './math';
import { trafficKind, type TrafficFleet } from './traffic';

/** They all fire the pistol, so to a car it is any pistol's bullet. What one costs a person is their own (onFootAI.ts). */
const BULLET = bulletDamage('sidearm', false);
/** The most one costs a person (a gang's), which is as much as another game may say it cost the driver */
const ON_PERSON = 14;
/** They open fire within 16 m of a player (onFootAI.ts); where friends stand is a moment old (m) */
const FIRES_WITHIN = 24;
/** A car on the move has gone this much further in its own game by the time the news arrives (s) */
const NEWS_SEC = 0.3;

/** The cars this game runs */
interface OwnCars {
  vehicles: readonly VehicleState[];
  /** null while another game runs the traffic */
  traffic: TrafficFleet | null;
}

/**
 * Bullets of the police and the gangs on cars (#750). Only the game whose member fired works out what a bullet hits. A car
 * it runs is hurt there and then; any other is for the game that runs it, and this returns what to tell that one.
 * `damage`: what it costs a person, and so a friend at the wheel if it reaches them.
 */
export function botBulletOnCar(hit: RayHit, from: Vec3, damage: number, own: OwnCars, cruisers: FriendCruisers): BotBulletWire | null {
  shootCars([hit], BULLET, own.vehicles, own.traffic);
  const ends = { from: { ...from }, to: { ...hit.point } };
  if (hit.traffic !== undefined) return own.traffic ? null : { ...ends, traffic: hit.traffic };
  if (!hit.vehicle || own.vehicles.includes(hit.vehicle)) return null;
  const [cruiser] = cruisers.shot([hit], BULLET);
  if (cruiser) return { ...ends, peer: cruiser.owner, cop: cruiser.car };
  const driver = damage * (hit.driver ?? 0);
  return hit.vehicle.ownerId ? { ...ends, peer: hit.vehicle.ownerId, ...(driver > 0 ? { driver } : {}) } : null;
}

/** Fired near a player, as they do, and landing on this car */
const counts = (b: BotBulletWire, players: readonly Vec3[], car: { archetype: VehicleArchetypeId; pos: Vec3; speed: number }) =>
  players.some((p) => distXZ(p, b.from) <= FIRES_WITHIN) && landsOn(b.to, car, CAR_BULLETS.hitSlack + Math.abs(car.speed) * NEWS_SEC);

/** One that hit a car or cruiser of yours. True when it hurt it. */
export function botBulletOnYours(b: BotBulletWire, players: readonly Vec3[], car: VehicleState | null | undefined): boolean {
  if (!car || car.disabled || !counts(b, players, car)) return false;
  shootCar(car, BULLET);
  return true;
}

/** What one that hit your car costs you at the wheel */
export const botBulletOnDriver = (b: BotBulletWire): number => (Number.isFinite(b.driver) ? Math.max(0, Math.min(ON_PERSON, b.driver!)) : 0);

/** One that hit the traffic this game runs */
export function botBulletOnTraffic(b: BotBulletWire, players: readonly Vec3[], fleet: TrafficFleet): void {
  const car = fleet.cars.find((c) => c.id === b.traffic);
  if (car && counts(b, players, { archetype: trafficKind(car.id), pos: car.pos, speed: car.speed })) fleet.shoot(car.id, BULLET * CAR_BULLETS.share);
}

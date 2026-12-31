import type { ShotWire } from '../../../server/types';
import { GUNS, SUPPRESSED_DAMAGE } from '../data/gunConfig';
import type { GunItemKind, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { RayHit } from './ballistics';
import { distXZ } from './math';
import type { TrafficFleet } from './traffic';
import { damageRammed, SMOKES_BELOW } from './vehiclePhysics';

/**
 * What bullets do to cars (#750): one rule for every car in the game, so how many shots stop one depends only on its
 * class's health and the gun. Placeholders until the balance pass.
 */
export const CAR_BULLETS = {
  /** A bullet costs the car this share of what it costs a person */
  share: 0.2,
  /** How far from where their game last put them a friend's shot may start, and past the gun's reach it may still land (m) */
  fromSlack: 4,
  /** How far outside a car a friend's hit may land in this game: they see it a moment late (m) */
  hitSlack: 3,
} as const;

/** What one bullet costs a person */
export const bulletDamage = (gun: GunItemKind, suppressed: boolean): number => GUNS[gun].damage * (suppressed ? SUPPRESSED_DAMAGE : 1);

/** `damage`: what the bullets would cost a person. The car is out at 0, and a wreck takes no more. */
export function shootCar(car: VehicleState, damage: number): void {
  if (!car.disabled && damage > 0) damageRammed(car, damage * CAR_BULLETS.share);
}

/**
 * This player's bullets on the cars this game runs: its own, the police, the gangs, the parked ones and its traffic.
 * Friends' cars, and the police and traffic other games run, are for those games to hurt.
 */
export function shootCars(hits: readonly RayHit[], damage: number, vehicles: readonly VehicleState[], traffic: TrafficFleet | null): void {
  for (const hit of hits) {
    if (hit.vehicle && vehicles.includes(hit.vehicle)) shootCar(hit.vehicle, damage);
    else if (hit.traffic !== undefined) traffic?.shoot(hit.traffic, damage * CAR_BULLETS.share);
  }
}

/** Whether a bullet that another game says hit this car landed on it here, give or take `slack` m */
export function landsOn(to: Vec3, car: { archetype: VehicleArchetypeId; pos: Vec3 }, slack: number): boolean {
  const body = VEHICLE_ARCHETYPES[car.archetype];
  return distXZ(to, car.pos) < body.length / 2 + slack && to.y > car.pos.y - 0.5 && to.y < car.pos.y + body.height + 1;
}

/**
 * What a friend's shot would cost a person, over all its bullets that `struck` this car. 0 unless it was fired from where
 * they stand, within the gun's reach, and landed on the car as this game has it.
 */
export function friendBullets(
  shooter: { pos: Vec3 } | undefined, shot: ShotWire, car: { archetype: VehicleArchetypeId; pos: Vec3 }, struck: (hit: ShotWire['hits'][number]) => boolean,
): number {
  const spec = Object.hasOwn(GUNS, shot.gun) ? GUNS[shot.gun as GunItemKind] : null;
  if (!shooter || !spec) return 0;
  if (distXZ(shot.from, shooter.pos) > CAR_BULLETS.fromSlack || distXZ(shot.from, car.pos) > spec.range + CAR_BULLETS.fromSlack) return 0;
  const bullets = shot.hits.slice(0, spec.pellets).filter((h) => struck(h) && landsOn(h.to, car, CAR_BULLETS.hitSlack)).length;
  return bullets * bulletDamage(shot.gun as GunItemKind, shot.suppressed);
}

/** ...and what those that reached its driver would cost them */
export function friendBulletsOnDriver(shooter: { pos: Vec3 } | undefined, shot: ShotWire, car: { archetype: VehicleArchetypeId; pos: Vec3 }, struck: (hit: ShotWire['hits'][number]) => boolean): number {
  const spec = Object.hasOwn(GUNS, shot.gun) ? GUNS[shot.gun as GunItemKind] : null;
  if (!spec || !friendBullets(shooter, shot, car, struck)) return 0;
  const reached = shot.hits.slice(0, spec.pellets).filter((h) => struck(h) && landsOn(h.to, car, CAR_BULLETS.hitSlack));
  return reached.reduce((n, h) => n + (Number.isFinite(h.driver) ? Math.max(0, Math.min(1, h.driver!)) : 0), 0) * bulletDamage(shot.gun as GunItemKind, shot.suppressed);
}

/** A car's health as friends are told it: rounded up, so only a wreck is at 0. Nothing for a car without a scratch. */
export function tellHealth(car: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled'>): { health?: number; damaged?: true } {
  if (!car.disabled && car.health >= car.maxHealth) return {};
  const health = car.disabled ? 0 : Math.ceil(car.health * 100) / 100;
  return { health, ...(car.disabled || car.health < car.maxHealth * SMOKES_BELOW ? { damaged: true } : {}) };
}

/** ...and back. An older game only says whether it smokes. */
export function toldHealth(told: { health?: number; damaged?: boolean } | undefined, maxHealth: number): Pick<VehicleState, 'health' | 'maxHealth' | 'disabled'> {
  const health = Number.isFinite(told?.health) ? Math.max(0, Math.min(maxHealth, told!.health!)) : maxHealth * (told?.damaged ? SMOKES_BELOW * 0.9 : 1);
  return { health, maxHealth, disabled: health <= 0 };
}

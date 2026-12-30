import type { CarRamWire, ShotWire } from '../../../server/types';
import { GUNS, SUPPRESSED_DAMAGE } from '../data/gunConfig';
import type { GunItemKind, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { PeerStatePacket } from '../net/roomSync';
import type { FriendPoses } from './friendPoses';
import { distXZ } from './math';
import { standIn } from './rideAlong';
import { damageRammed, damageRammer, RAM_SPEED, ramDamage, vehicleContact } from './vehiclePhysics';

/** Friends' cars shot and rammed (#750). Placeholders until the balance pass. */
export const FRIEND_CAR_HIT = {
  /** A bullet costs the car this share of what it costs a person */
  bulletShare: 0.2,
  /** And the driver this share */
  driverShare: 0.12,
  /** A ram costs the driver this share of what it costs the car */
  ramDriverShare: 0.25,
  /** Shots and rams on your car never take the driver below this (HP): you can't be knocked out in a seat */
  driverFloor: 10,
  /** One ram a car this often, however long the bumpers touch (s) */
  ramEverySec: 0.8,
  /** How far from where their game last put them a shot may start, and past the gun's reach it may still land (m) */
  fromSlack: 4,
  /** How far outside your car a hit may land in your game: they see it a moment late (m) */
  hitSlack: 3,
  /** How much faster than the two cars were going they may say they met (m/s) */
  speedSlack: 4,
} as const;

/** What a friend's shot or ram did to your car */
export interface CarHurt {
  car: VehicleState;
  carDamage: number;
  /** 0 when nobody sits in it */
  driverDamage: number;
}

/**
 * Bullets and bumpers on friends' cars (#750). The shooter's or rammer's game sees the hit and tells the owner; the
 * owner's game checks it against where it has both of them and applies it to its own car, as any hit is.
 */
export class FriendCarDamage {
  /** When you last rammed each friend's car, by its id */
  private rammed = new Map<string, number>();
  /** When each friend last rammed yours */
  private rammedBy = new Map<string, number>();

  /** Friends' cars a bullet or a bumper can hit: those they drive, where you see them, and those they got out of. Their `ownerId` is the friend. */
  targets(peers: Iterable<PeerStatePacket>, parked: readonly VehicleState[], ridingWith: string | null, poses: FriendPoses): VehicleState[] {
    const out = [...parked];
    for (const p of peers) {
      if (p.inVehicle && !p.riding && p.peerId !== ridingWith && Object.hasOwn(VEHICLE_ARCHETYPES, p.archetype)) out.push(standIn(p, poses.of(p)));
    }
    return out;
  }

  /**
   * Your car driving into friends' ones: a ram to report for each you hit harder than they hit you, and your own share.
   * Only a car a friend sits at the wheel of: one they left stops you like a wall and is never hurt by it (#25).
   */
  rams(mine: VehicleState | null, targets: readonly VehicleState[], nowSec: number): CarRamWire[] {
    const out: CarRamWire[] = [];
    if (!mine) return out;
    for (const other of targets) {
      if (!other.ownerId || !other.driverId || Math.abs(mine.pos.y - other.pos.y) > 2.2) continue;
      const hit = vehicleContact(mine, other);
      if (!hit) continue;
      const into = mine.vel.x * hit.nx + mine.vel.z * hit.nz;
      const theirs = -(other.vel.x * hit.nx + other.vel.z * hit.nz);
      const speed = into + theirs;
      if (speed <= RAM_SPEED || into < theirs || nowSec - (this.rammed.get(other.id) ?? -Infinity) < FRIEND_CAR_HIT.ramEverySec) continue;
      this.rammed.set(other.id, nowSec);
      damageRammer(mine, ramDamage(speed));
      const at = { x: (mine.pos.x + other.pos.x) / 2, y: (mine.pos.y + other.pos.y) / 2 + 0.7, z: (mine.pos.z + other.pos.z) / 2 };
      out.push({ peer: other.ownerId, speed: Math.round(speed * 100) / 100, at });
    }
    return out;
  }

  /** A friend's shot on your car. Counts only bullets fired from where they stand, within the gun's reach, landing on it. */
  shot(shooter: PeerStatePacket | undefined, shot: ShotWire, me: string, car: VehicleState | null, driven: boolean): CarHurt | null {
    const spec = GUNS[shot.gun as GunItemKind];
    if (!shooter || !car || !spec || car.disabled) return null;
    if (distXZ(shot.from, shooter.pos) > FRIEND_CAR_HIT.fromSlack || distXZ(shot.from, car.pos) > spec.range + FRIEND_CAR_HIT.fromSlack) return null;
    const body = VEHICLE_ARCHETYPES[car.archetype];
    const struck = shot.hits.slice(0, spec.pellets).filter((h) => h.peer === me && h.car && distXZ(h.to, car.pos) < body.length / 2 + FRIEND_CAR_HIT.hitSlack
      && h.to.y > car.pos.y - 0.5 && h.to.y < car.pos.y + body.height + 1).length;
    if (!struck) return null;
    const per = spec.damage * (shot.suppressed ? SUPPRESSED_DAMAGE : 1);
    return this.hurt(car, struck * per * FRIEND_CAR_HIT.bulletShare, driven ? struck * per * FRIEND_CAR_HIT.driverShare : 0);
  }

  /** A friend says they rammed the car you drive. Counts only if they are at it in your game, no faster than the two of you were going. */
  ram(rammer: PeerStatePacket | undefined, ram: CarRamWire, car: VehicleState | null, driven: boolean, nowSec: number): CarHurt | null {
    const theirs = rammer && VEHICLE_ARCHETYPES[rammer.archetype];
    if (!rammer || !theirs || !car || !driven || !rammer.inVehicle || rammer.riding) return null;
    const body = VEHICLE_ARCHETYPES[car.archetype];
    if (distXZ(rammer.pos, car.pos) > (body.length + theirs.length) / 2 + FRIEND_CAR_HIT.hitSlack) return null;
    if (distXZ(ram.at, car.pos) > body.length / 2 + FRIEND_CAR_HIT.hitSlack || Math.abs(ram.at.y - car.pos.y) > 3) return null;
    if (!(ram.speed >= RAM_SPEED)) return null; // or no number at all: only the crew server checks it on the way
    if (ram.speed > Math.abs(rammer.speed) + Math.abs(car.speed) + FRIEND_CAR_HIT.speedSlack) return null;
    if (nowSec - (this.rammedBy.get(rammer.peerId) ?? -Infinity) < FRIEND_CAR_HIT.ramEverySec) return null;
    this.rammedBy.set(rammer.peerId, nowSec);
    const dmg = ramDamage(ram.speed);
    return this.hurt(car, dmg, dmg * FRIEND_CAR_HIT.ramDriverShare);
  }

  clear(): void {
    this.rammed.clear();
    this.rammedBy.clear();
  }

  private hurt(car: VehicleState, carDamage: number, driverDamage: number): CarHurt {
    damageRammed(car, carDamage);
    return { car, carDamage, driverDamage };
  }
}

/** The driver's health after a friend's hit on their car */
export const driverAfter = (health: number, damage: number): number =>
  health <= FRIEND_CAR_HIT.driverFloor ? health : Math.max(FRIEND_CAR_HIT.driverFloor, health - damage);

import type { CopHitWire, CruiserWire } from '../../../server/types';
import type { AgentState, CityConfig, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import type { RayHit } from './ballistics';
import { shootCar, toldHealth } from './carBullets';
import { distXZ } from './math';
import { standIn } from './rideAlong';
import { cruisersAfter } from './sharedPolice';
import { resolveVehicleToVehicleCollisions, vehicleContact, type VehicleCollisionEvent } from './vehiclePhysics';

/** The driver of every stand-in: nobody in this game, so a bullet stops at the car instead of hitting someone here */
export const FRIEND_COP = 'friend_cop';
/** As vehiclePhysics.ts rolls every wheel */
const WHEEL_RADIUS = 0.38;
/** The same cruiser counts one ram in this long, while its owner's answer is on the way (s) */
const RAM_GAP_SEC = 0.5;
/** How far from where its owner has the cruiser a friend may have hit it: with a delay they see it a little off (m) */
const NEAR_CAR = 15;
/** And how far the friend may be from it: as far as the longest gun reaches, or right beside it for a ram (m) */
const SHOT_REACH = 240;
const RAM_REACH = 20;
/** The hardest ram does 38, the harder shove ~1.1 × the closing speed */
const MAX_RAM = 40;
const MAX_SHOVE = 30;
const MAX_SHOT = 130;

const round = (n: number) => Math.round(n * 100) / 100;
const vec = (v: Vec3) => ({ x: round(v.x), y: round(v.y), z: round(v.z) });

interface Followed {
  owner: string;
  id: string;
  heard: CruiserWire;
  packet: PeerStatePacket;
  motion: RemotePeerMotion;
  wheelSpin: number;
}

/** A cruiser as a friend's own vehicle is told of, so it moves like one */
const packetOf = (peer: PeerStatePacket, c: CruiserWire): PeerStatePacket => ({
  ...peer, peerId: c.id, archetype: 'police', inVehicle: true, riding: undefined, car: undefined,
  pos: c.pos, yaw: c.yaw, pitch: c.pitch, roll: c.roll, speed: c.speed,
});

/**
 * The police cars chasing your friends (#763), where their games have them. Their games run them: here they are solid
 * stand-ins to drive into and shoot at, and what you do to them goes to the friend they chase, whose game applies it.
 */
export class FriendCruisers {
  /** Stand-ins, never simulated and never part of the town's own vehicles */
  cars: VehicleState[] = [];
  private readonly followed = new Map<string, Followed>();
  private readonly rammedAt = new Map<string, number>();
  private clock = 0;

  step(peers: Iterable<PeerStatePacket>, dt: number, city?: CityConfig): void {
    this.clock += dt;
    const now = new Set<string>();
    for (const peer of peers) {
      for (const c of cruisersAfter(peer)) {
        const key = `cop_${peer.peerId}_${c.id}`;
        now.add(key);
        let f = this.followed.get(key);
        if (!f) {
          const packet = packetOf(peer, c);
          f = { owner: peer.peerId, id: c.id, heard: c, packet, motion: createRemotePeerMotion(packet), wheelSpin: 0 };
          this.followed.set(key, f);
        } else if (f.heard !== c) {
          f.heard = c;
          f.packet = packetOf(peer, c);
        }
      }
    }
    for (const key of this.followed.keys()) if (!now.has(key)) this.followed.delete(key);
    for (const [key, at] of this.rammedAt) if (!now.has(key) || this.clock - at > RAM_GAP_SEC) this.rammedAt.delete(key);
    this.cars = [];
    for (const [key, f] of this.followed) {
      stepRemotePeerMotion(f.motion, f.packet, dt, city);
      f.wheelSpin += (f.packet.speed / WHEEL_RADIUS) * dt;
      this.cars.push({
        ...standIn(f.packet, f.motion), id: key, ownerId: f.owner, driverId: FRIEND_COP, label: 'police', locked: true,
        color: 0x16181d, accentColor: 0x1d4ed8, hasRamBumper: true, sirenActive: f.heard.siren, wheelSpin: f.wheelSpin,
        ...toldHealth(f.heard, VEHICLE_ARCHETYPES.police.maxHealth),
      });
    }
  }

  /**
   * Your vehicle meets a friend's cruiser as it would one of your own: the same shove and the same damage. The cruiser
   * isn't moved here (its own game does that), so your vehicle takes all the give. Returns the rams: `hit` for this game,
   * `news` for the cruiser's owner.
   */
  ram(v: VehicleState | null): { hit: VehicleCollisionEvent; news: CopHitWire }[] {
    const out: { hit: VehicleCollisionEvent; news: CopHitWire }[] = [];
    if (!v || v.disabled) return out;
    for (const cop of this.cars) {
      if (Math.abs(v.pos.y - cop.pos.y) > 2.2 || !vehicleContact(v, cop)) continue;
      const health = cop.health, vel = { ...cop.vel }, before = { health: v.health, disabled: v.disabled };
      const [hit] = resolveVehicleToVehicleCollisions([v, cop]);
      const left = vehicleContact(v, cop);
      if (left) {
        v.pos.x -= left.nx * left.overlap;
        v.pos.z -= left.nz * left.overlap;
      }
      v.speed = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw);
      if (!hit) continue;
      if (this.rammedAt.has(cop.id)) {
        // still the same ram: the cruiser only gives way once its owner's game has heard of it
        Object.assign(v, before);
        continue;
      }
      this.rammedAt.set(cop.id, this.clock);
      const f = this.followed.get(cop.id)!;
      out.push({
        hit,
        news: {
          owner: f.owner, car: f.id, kind: 'ram', damage: round(health - cop.health),
          at: vec(hit.midpoint), dv: vec({ x: cop.vel.x - vel.x, y: 0, z: cop.vel.z - vel.z }),
        },
      });
    }
    return out;
  }

  /** The bullets that stopped at a friend's cruiser, one report a cruiser. `damage`: what each one does to a person. */
  shot(hits: readonly RayHit[], damage: number): CopHitWire[] {
    const out = new Map<string, CopHitWire>();
    for (const hit of hits) {
      const f = hit.vehicle && this.followed.get(hit.vehicle.id);
      if (!f || hit.vehicle?.driverId !== FRIEND_COP) continue;
      const was = out.get(hit.vehicle!.id);
      const driver = damage * (hit.driver ?? 0);
      if (was) Object.assign(was, { damage: round(was.damage + damage), driver: round(was.driver! + driver) });
      else out.set(hit.vehicle!.id, { owner: f.owner, car: f.id, kind: 'shot', damage: round(damage), driver: round(driver), at: vec(hit.point), dv: { x: 0, y: 0, z: 0 } });
    }
    return [...out.values()];
  }
}

/**
 * A friend's ram or shot on one of your cruisers, applied here where it is yours. A relay passes on anything, so a car
 * that isn't one of yours chasing you, or a hit nowhere near it or the friend, changes nothing. A ram takes the damage
 * off the car and shoves it; a shot hurts the car, and the officer at the wheel, as one into your own police car would: that one is
 * returned for the game to shoot.
 */
export function applyCopHit(
  hit: CopHitWire, friendAt: Vec3 | undefined, vehicles: readonly VehicleState[], agents: readonly AgentState[], chasing: (carId: string) => boolean,
): { officer: AgentState; damage: number } | null {
  const car = vehicles.find((v) => v.id === hit.car);
  if (!car || car.archetype !== 'police' || !chasing(car.id) || !friendAt) return null;
  if (!hit.at || !hit.dv) return null;
  const nums = [hit.damage, hit.at.x, hit.at.y, hit.at.z, hit.dv.x, hit.dv.y, hit.dv.z];
  if (!nums.every(Number.isFinite) || hit.damage < 0) return null;
  if (distXZ(hit.at, car.pos) > NEAR_CAR || Math.abs(hit.at.y - car.pos.y) > NEAR_CAR) return null;
  if (distXZ(friendAt, car.pos) > (hit.kind === 'ram' ? RAM_REACH : SHOT_REACH)) return null;
  if (hit.kind === 'ram') {
    if (car.disabled) return null;
    const shove = Math.hypot(hit.dv.x, hit.dv.z), scale = shove > MAX_SHOVE ? MAX_SHOVE / shove : 1;
    car.vel.x += hit.dv.x * scale;
    car.vel.z += hit.dv.z * scale;
    car.speed = car.vel.x * Math.sin(car.yaw) + car.vel.z * Math.cos(car.yaw);
    car.health = Math.max(0, car.health - Math.min(hit.damage, MAX_RAM));
    if (car.health <= 0) car.disabled = true;
    car.impactFlash = 1;
    return null;
  }
  if (hit.kind !== 'shot') return null;
  const damage = Math.min(hit.damage, MAX_SHOT);
  shootCar(car, damage);
  const officer = car.driverId ? agents.find((a) => a.id === car.driverId && a.isPolice && a.alive) : undefined;
  const onOfficer = Math.max(0, Math.min(Number.isFinite(hit.driver) ? hit.driver! : damage, damage)); // an older game: all of it
  return officer && onOfficer > 0 ? { officer, damage: onOfficer } : null;
}

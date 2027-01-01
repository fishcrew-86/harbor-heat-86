import { tellPaint } from '../data/carPaint';
import { tyreBits } from './flatTyres';
import type { AgentState, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createRemotePeerMotion } from '../net/remotePeerState';
import type { ParkedCar, PeerStatePacket } from '../net/roomSync';
import type { RadioNow } from './carRadio';
import { distXZ } from './math';
import { standIn } from './rideAlong';
import { tellHealth } from './carBullets';
import { vehicleContact } from './vehiclePhysics';
import { isGuest } from './winch';

/** Every player's town has its own copy of each parked car: a friend's this close to one of yours is drawn once (m) */
const SAME_SPOT = 2;
const PROMPT_REACH = 3.8;
/** A friend at the wheel slower than this stands still, so where they are is certain, whatever the delay (m/s) */
const STANDS = 0.5;
/** Deeper inside than you drove in this step, and this much more (m), it was put on top of you: then it doesn't stop you */
const SLACK = 0.3;
/** Pushing this long against it gets you past, so that nobody can be shut in (s) */
const LET_PAST_SEC = 2.5;

/**
 * The vehicles friends got out of (#25). Each player's game says where their own one stands, so it is also right for who
 * joins later and gone when they leave. The others see it and walk around it, but it stays its owner's: nobody else can
 * drive it or load it, and their bullets and bumpers hurt it only in its owner's game (friendCarDamage.ts). It stops your
 * vehicle like a wall; driving ones don't, because with a delay they are never quite where you see them.
 */
export class FriendCars {
  /** Stand-ins, never simulated and never part of the town's own vehicles */
  cars: VehicleState[] = [];
  /** Those and the ones friends sit in without driving */
  private standing: VehicleState[] = [];
  private readonly past = new Set<string>();
  private pushedSec = 0;
  private mine: string | null = null;

  /** The vehicle this player got out of, as the others see it (#750: what their bullets hit) */
  get left(): string | null {
    return this.mine;
  }

  /** This player's own vehicle for the others: the last one they drove, or after a reload the nearest they own. `radioOf`: what it plays (#757). */
  news(local: AgentState, vehicles: readonly VehicleState[], radioOf?: (car: VehicleState) => RadioNow | null): ParkedCar | undefined {
    if (local.vehicleId) {
      if (vehicles.some((v) => v.id === local.vehicleId)) this.mine = local.vehicleId;
      return undefined;
    }
    // someone working their tow truck stands by that, wherever else they last parked (#865)
    this.mine = vehicles.find((v) => v.winch && v.winch.mode !== 'home' && !isGuest(v))?.id ?? this.mine;
    this.mine ??= vehicles.filter((v) => v.ownerId === local.id).sort((a, b) => distXZ(local.pos, a.pos) - distXZ(local.pos, b.pos))[0]?.id ?? null;
    const car = vehicles.find((v) => v.id === this.mine);
    if (!car || car.driverId || car.impounded) return undefined;
    const { archetype, pos, yaw, pitch, roll, hasRamBumper, flats } = car;
    const radio = radioOf?.(car);
    return { id: car.id, archetype, pos: { ...pos }, yaw, pitch, roll, ...tellPaint(car), ram: hasRamBumper, ...tellHealth(car), ...(flats && { flats }), ...(radio && { radio }) };
  }

  step(peers: Iterable<PeerStatePacket>, own: readonly VehicleState[], towed: (peerId: string, carId?: string) => boolean = () => false): void {
    this.cars = [];
    this.standing = this.cars;
    const waiting: VehicleState[] = [];
    for (const peer of peers) {
      if (peer.inVehicle && Math.abs(peer.speed) < STANDS) waiting.push(standIn(peer, createRemotePeerMotion(peer)));
      const { parked } = peer;
      if (!parked || peer.inVehicle || !Object.hasOwn(VEHICLE_ARCHETYPES, parked.archetype) || towed(peer.peerId, parked.id)) continue;
      if (own.some((v) => !v.driverId && distXZ(v.pos, parked.pos) < SAME_SPOT && Math.abs(v.pos.y - parked.pos.y) < SAME_SPOT)) continue;
      const { archetype, pos, yaw, pitch, roll, color, accent, finish, ram, damaged = false, health, flats } = parked;
      const there = { ...peer, archetype, pos, yaw, pitch, roll, speed: 0, inVehicle: true, car: { color, accent, finish, ram, steer: 0, damaged, health } };
      this.cars.push({
        ...standIn(there, createRemotePeerMotion(there)),
        id: `parked_${peer.peerId}_${archetype}_${ram}`, driverId: null, locked: true,
        label: archetype, color, accentColor: accent, hasRamBumper: ram, flats: tyreBits(flats),
      });
    }
    if (waiting.length) this.standing = [...this.cars, ...waiting];
  }

  /** Keeps the vehicle you drive out of friends' standing ones. Only your own way in is stopped: nothing is ever shoved. */
  block(v: VehicleState | null, throttle: number, dt: number): void {
    let pushing = false;
    for (const other of this.standing) {
      const hit = v && (v.grounded || !VEHICLE_ARCHETYPES[v.archetype].air) && Math.abs(v.pos.y - other.pos.y) < 1.8 ? vehicleContact(v, other) : null;
      if (!hit || !v) {
        this.past.delete(other.id);
        continue;
      }
      if (this.past.has(other.id)) continue;
      const { nx, nz, overlap } = hit;
      if (overlap > Math.hypot(v.vel.x, v.vel.z) * dt * 1.5 + SLACK) {
        this.past.add(other.id);
        continue;
      }
      const into = v.vel.x * nx + v.vel.z * nz;
      if (into <= 0) continue;
      v.pos.x -= nx * overlap;
      v.pos.z -= nz * overlap;
      const bounce = into > 2.5 ? 1.12 : 1.0;
      const j = into * bounce;
      v.vel.x -= nx * j;
      v.vel.z -= nz * j;
      if (into > 2.5) {
        const hitX = (v.pos.x + other.pos.x) * 0.5 - v.pos.x;
        const hitZ = (v.pos.z + other.pos.z) * 0.5 - v.pos.z;
        const cross = hitZ * (-nx * j) - hitX * (-nz * j);
        v.yaw += Math.max(-0.22, Math.min(0.22, cross * 0.012));
      }
      v.speed = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw);
      if (into > 4.5) v.impactFlash = 0.6;
      pushing ||= Math.abs(throttle) > 0.1;
      if (this.pushedSec > LET_PAST_SEC) this.past.add(other.id);
    }
    this.pushedSec = pushing ? this.pushedSec + dt : Math.max(0, this.pushedSec - 2 * dt);
  }

  prompt(local: AgentState, peers: ReadonlyMap<string, PeerStatePacket>): string | null {
    if (local.vehicleId) return null;
    const car = this.cars.find((v) => distXZ(local.pos, v.pos) < PROMPT_REACH && Math.abs(local.pos.y - v.pos.y) < 2.2);
    const name = car && peers.get(car.ownerId!)?.name;
    return name ? `${name}'s ${car.label} · only ${name} can drive it` : null;
  }
}

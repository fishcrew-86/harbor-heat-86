import { tellPaint } from '../data/carPaint';
import type { AgentState, CityConfig, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { TowWire } from '../../../server/types';
import { createRemotePeerMotion, lerpAngle, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { tellHealth } from './carBullets';
import { distXZ } from './math';
import { PROP_HOOK, type PropField } from './propCollision';
import { standIn } from './rideAlong';
import type { Towing } from './towing';
import { GUEST, newWinch, vehicleHook, type HookPoint, type WinchState } from './winch';

/**
 * Friends' tow trucks (#865). The game of whoever works a truck moves what is on its hook, and says where that is as
 * seen from the truck, so on every screen the load stays behind the truck however late the news is. The others put
 * their own copy of it there: a street prop, a car parked around town, or their own car. Anything else they draw as told.
 *
 * Two hooks never hold one thing. When two go on at the same moment, the player whose id sorts first keeps it.
 */

/** How fast what the news says is taken over (1/s) */
const EASE = 12;
const WHEEL_RADIUS = 0.38;
/** A friend's car you let go of stays here until their own game says where it stands, or this long (s) */
const HANDOVER_SEC = 1.5;
const FORGET_M = 80;

type Quat = { w: number; x: number; y: number; z: number };
type Load = NonNullable<TowWire['load']>;
interface Pose { pos: Vec3; yaw: number; pitch: number }

interface Seen {
  motion: RemotePeerMotion;
  mode: TowWire['mode'];
  winch: WinchState;
  truck: Pose;
  /** What it holds here: drawn, or a copy of this game's own */
  key: string | null;
  car: VehicleState | null;
  rel: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; q: Quat | null } | null;
  end: 1 | -1;
}

export interface FriendTow {
  peerId: string;
  winch: WinchState;
  /** The cable goes to this, or to the hand of whoever has the hook */
  point: HookPoint | null;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

export class FriendTows {
  /** What hangs on friends' hooks and has no copy in this game */
  cars: VehicleState[] = [];
  private readonly seen = new Map<string, Seen>();
  private readonly claims = new Map<string, string>();
  /** Friends' cars on this player's hook, or just off it */
  private readonly guests = new Map<string, { owner: string; carId: string; off: number }>();

  constructor(private readonly towing: Towing, private readonly city: () => CityConfig, private readonly isTownCar: (id: string) => boolean) {}

  /** What this player's truck is doing, for the others. `truck`: the one they drive or stand by */
  news(truck: VehicleState | null, vehicles: readonly VehicleState[], props: PropField): TowWire | undefined {
    const w = truck?.winch;
    if (!truck || !w || (w.mode === 'home' && w.out === 0)) return undefined;
    const tow: TowWire = { mode: w.mode, out: round(w.out), reel: w.reel, raised: round(w.raised), ...(w.lifts ? { lifts: true } : {}) };
    const from = (pos: Vec3) => {
      const x = pos.x - truck.pos.x, z = pos.z - truck.pos.z, sin = Math.sin(truck.yaw), cos = Math.cos(truck.yaw);
      return { x: round(x * cos - z * sin), y: round(pos.y - truck.pos.y), z: round(x * sin + z * cos) };
    };
    const load = this.towing.load(truck, vehicles);
    if (load) {
      const { car, end } = load, guest = this.guests.get(car.id);
      tow.load = {
        id: guest?.carId ?? car.id, ...(guest ? { owner: guest.owner } : {}), end, ...from(car.pos), yaw: round(lerpAngle(0, car.yaw - truck.yaw, 1)), pitch: round(car.pitch), roll: round(car.roll),
        car: { archetype: car.archetype, ...tellPaint(car), ram: car.hasRamBumper, ...tellHealth(car), ...(car.flats ? { flats: car.flats } : {}) },
      };
    } else if (w.on?.startsWith(PROP_HOOK)) {
      const id = w.on.slice(PROP_HOOK.length), body = props.bodies.find((b) => b.id === id)?.rigid;
      const at = body?.pos ?? this.towing.held(truck, vehicles)?.at();
      if (at) tow.load = { id, end: 1, ...from(at), yaw: 0, pitch: 0, roll: 0, ...(body ? { q: { ...body.q } } : {}) };
    }
    return tow;
  }

  /** Before this game's own vehicles move */
  step(peers: Iterable<PeerStatePacket>, me: { id: string; agent: AgentState }, vehicles: VehicleState[], props: PropField, now: number, dt: number): void {
    const here = [...peers].sort((a, b) => (a.peerId < b.peerId ? -1 : 1));
    this.claims.clear();
    this.cars = [];
    const still = new Set<string>();
    for (const peer of here) {
      const tow = usable(peer.tow) ? peer.tow : null, truck = tow && truckOf(peer);
      if (!tow || !truck) continue;
      still.add(peer.peerId);
      const s = this.follow(peer, tow, truck, dt);
      this.take(s, peer, tow, me, vehicles, props, now, dt);
    }
    for (const [id, s] of this.seen) {
      if (still.has(id)) continue;
      this.letGo(s, props, now);
      this.seen.delete(id);
    }
    this.stepGuests(new Map(here.map((p) => [p.peerId, p])), me.agent, vehicles, dt);
  }

  private follow(peer: PeerStatePacket, tow: TowWire, truck: Pose, dt: number): Seen {
    let s = this.seen.get(peer.peerId);
    if (!s) this.seen.set(peer.peerId, s = { motion: createRemotePeerMotion(peer), mode: 'home', winch: newWinch(), truck, key: null, car: null, rel: null, end: 1 });
    stepRemotePeerMotion(s.motion, peer, dt, this.city());
    s.truck = peer.inVehicle ? s.motion : truck;
    const w = s.winch, k = 1 - Math.exp(-EASE * dt);
    Object.assign(w, { mode: tow.mode, reel: tow.reel, lifts: tow.lifts, by: tow.mode === 'held' ? peer.peerId : undefined, on: tow.load?.id });
    w.out += (tow.out - w.out) * k;
    w.raised += (tow.raised - w.raised) * k;
    if (s.mode !== tow.mode) {
      const kind = tow.mode === 'held' ? 'take' : tow.mode === 'hooked' ? 'hook' : tow.mode === 'lifted' ? 'lifted' : 'release';
      this.towing.sounds.push({ kind, at: { ...s.truck.pos } });
      s.mode = tow.mode;
    }
    return s;
  }

  private take(s: Seen, peer: PeerStatePacket, tow: TowWire, me: { id: string; agent: AgentState }, vehicles: VehicleState[], props: PropField, now: number, dt: number): void {
    const load = tow.load, key = load ? keyOf(load) : null;
    const taken = key !== null && this.claims.has(key);
    if (s.key !== key || taken) this.letGo(s, props, now);
    if (!load || !key || taken) return;
    const mine = this.localHook(load, vehicles);
    if (mine) {
      if (me.id < peer.peerId) return; // theirs lets go when it hears of ours
      this.towing.free(mine, vehicles, 'friend');
    }
    this.claims.set(key, peer.peerId);
    const to = { x: load.x, y: load.y, z: load.z, yaw: load.yaw, pitch: load.pitch, roll: load.roll, q: load.q ?? null };
    const r = s.rel, k = 1 - Math.exp(-EASE * dt);
    s.key = key;
    s.end = load.end;
    s.rel = r ? {
      x: r.x + (to.x - r.x) * k, y: r.y + (to.y - r.y) * k, z: r.z + (to.z - r.z) * k,
      yaw: lerpAngle(r.yaw, to.yaw, k), pitch: r.pitch + (to.pitch - r.pitch) * k, roll: r.roll + (to.roll - r.roll) * k, q: blend(r.q, to.q, k),
    } : to;
    const at = compose(s.truck, s.rel), speed = peer.inVehicle ? peer.speed : 0;
    if (!load.car) {
      if (s.rel.q) props.follow(load.id, at.pos, s.rel.q, now);
      return;
    }
    const own = load.owner === me.id ? vehicles.find((v) => v.id === load.id && v.driverId !== me.agent.id)
      : !load.owner && this.isTownCar(load.id) ? vehicles.find((v) => v.id === load.id && !v.driverId && !v.ownerId && !v.impounded) : undefined;
    const car = own ?? (s.car && !vehicles.includes(s.car) ? s.car : null) ?? this.drawn(peer, load.car, s);
    const spin = car.wheelSpin + (speed / WHEEL_RADIUS) * dt;
    Object.assign(car, {
      pos: at.pos, yaw: at.yaw, pitch: s.rel.pitch, roll: s.rel.roll, speed, wheelSpin: spin, yawVel: 0, steerAngle: 0, grounded: true,
      vel: { x: Math.sin(s.truck.yaw) * speed, y: 0, z: Math.cos(s.truck.yaw) * speed }, lastSafePos: { ...at.pos }, lastSafeYaw: at.yaw,
    });
    if (VEHICLE_ARCHETYPES[car.archetype].water) car.ashore = true;
    s.car = car;
    if (!own) this.cars.push(car);
  }

  /** What this player's own hook has that a friend's says it has too */
  private localHook(load: Load, vehicles: readonly VehicleState[]): VehicleState | string | null {
    if (!load.car) return this.towing.holdsProp(load.id, vehicles) ? load.id : null;
    const guest = [...this.guests].find(([, g]) => g.owner === load.owner && g.carId === load.id)?.[0];
    const car = vehicles.find((v) => v.id === (load.owner ? guest : this.isTownCar(load.id) ? load.id : undefined));
    return car && this.towing.towedBy(car, vehicles) ? car : null;
  }

  private drawn(peer: PeerStatePacket, look: NonNullable<Load['car']>, s: Seen): VehicleState {
    const archetype = look.archetype as VehicleArchetypeId;
    const as = { ...peer, archetype, inVehicle: true, car: { color: look.color, accent: look.accent, finish: look.finish, ram: look.ram, steer: 0, damaged: look.damaged === true, health: look.health, flats: look.flats } };
    return { ...standIn(as, s.motion), id: `towed_${peer.peerId}_${archetype}_${look.color}_${look.accent}_${look.ram}`, driverId: null, locked: true, label: VEHICLE_ARCHETYPES[archetype].name };
  }

  /** Off the hook, it stays where it was put */
  private letGo(s: Seen, props: PropField, now: number): void {
    if (s.key?.startsWith(PROP_HOOK)) props.unfollow(s.key.slice(PROP_HOOK.length), now);
    if (s.car) Object.assign(s.car, { speed: 0, vel: { x: 0, y: 0, z: 0 }, grounded: false }); // awake, so that it comes down onto its wheels
    s.key = s.car = s.rel = null;
  }

  /** Is this one of ours that a friend's truck has hold of? Then it goes where their game says. */
  holds(v: VehicleState): boolean {
    for (const s of this.seen.values()) if (s.car === v) return true;
    return false;
  }

  /** Is this up on a friend's lift? */
  lifts(v: VehicleState): boolean {
    for (const s of this.seen.values()) if (s.car === v) return s.mode === 'lifted';
    return false;
  }

  /** Whose truck has this car, or this street prop (`prop:` and its id) */
  holder(what: VehicleState | string): string | null {
    if (typeof what === 'string') return this.claims.get(what) ?? null;
    for (const [id, s] of this.seen) if (s.car === what) return id;
    return null;
  }

  /** Is the car this friend got out of on someone's hook? */
  tows(owner: string, carId: string | undefined): boolean {
    return carId !== undefined && (this.claims.has(`own:${owner}:${carId}`) || [...this.guests.values()].some((g) => g.owner === owner && g.carId === carId));
  }

  /** What to draw between this friend's truck and what it holds */
  of(peerId: string, props: PropField): FriendTow | null {
    const s = this.seen.get(peerId);
    if (!s) return null;
    const point = s.car ? vehicleHook(s.car, s.end) : s.key?.startsWith(PROP_HOOK) ? props.hookPoint(s.key.slice(PROP_HOOK.length)) : null;
    return { peerId, winch: s.winch, point };
  }

  /** This player hooks the car a friend got out of: a copy of it goes on the hook, and the friend's game follows */
  adopt(car: VehicleState, owner: string, carId: string, name: string, vehicles: VehicleState[]): VehicleState {
    const id = `${GUEST}${owner}_${carId}`;
    const was = vehicles.find((v) => v.id === id);
    if (was) return was;
    const guest: VehicleState = { ...car, id, ownerId: owner, label: `${name}'s ${VEHICLE_ARCHETYPES[car.archetype].name}`, isPersonalOwned: true, isStolen: false, locked: true, pos: { ...car.pos }, vel: { x: 0, y: 0, z: 0 }, speed: 0, trunkSlots: [], lastSafePos: { ...car.pos }, lastSafeYaw: car.yaw };
    vehicles.push(guest);
    this.guests.set(id, { owner, carId, off: 0 });
    return guest;
  }

  private stepGuests(peers: ReadonlyMap<string, PeerStatePacket>, me: AgentState, vehicles: VehicleState[], dt: number): void {
    for (const [id, g] of this.guests) {
      const i = vehicles.findIndex((v) => v.id === id), car = vehicles[i], owner = peers.get(g.owner);
      const drivesIt = !!car && !!owner?.inVehicle && owner.archetype === car.archetype && distXZ(owner.pos, car.pos) < 5;
      if (car && owner && !drivesIt) {
        g.off = this.towing.towedBy(car, vehicles) ? 0 : g.off + dt;
        const told = owner.parked?.id === g.carId;
        const settled = told && Math.hypot(car.vel.x, car.vel.z) < 0.3 && distXZ(owner.parked!.pos, car.pos) < 1;
        if (g.off === 0 || !(settled || (told && g.off > HANDOVER_SEC) || distXZ(me.pos, car.pos) > FORGET_M)) continue;
      }
      if (car) {
        this.towing.free(car, vehicles, drivesIt ? 'owner' : undefined);
        vehicles.splice(i, 1);
      }
      this.guests.delete(id);
    }
  }
}

const keyOf = (load: Load): string => (!load.car ? PROP_HOOK + load.id : load.owner ? `own:${load.owner}:${load.id}` : `car:${load.id}`);

/** Where a friend's tow truck is: under them, or where they got out of it */
function truckOf(peer: PeerStatePacket): Pose | null {
  if (peer.inVehicle) return peer.archetype === 'tow_truck' ? peer : null;
  return peer.parked?.archetype === 'tow_truck' ? peer.parked : null;
}

function compose(truck: Pose, rel: { x: number; y: number; z: number; yaw: number }): { pos: Vec3; yaw: number } {
  const sin = Math.sin(truck.yaw), cos = Math.cos(truck.yaw);
  return { pos: { x: truck.pos.x + rel.x * cos + rel.z * sin, y: truck.pos.y + rel.y, z: truck.pos.z - rel.x * sin + rel.z * cos }, yaw: truck.yaw + rel.yaw };
}

function blend(a: Quat | null, b: Quat | null, k: number): Quat | null {
  if (!a || !b) return b;
  const sign = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z < 0 ? -1 : 1;
  const q = { w: a.w + (sign * b.w - a.w) * k, x: a.x + (sign * b.x - a.x) * k, y: a.y + (sign * b.y - a.y) * k, z: a.z + (sign * b.z - a.z) * k };
  const n = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / n, x: q.x / n, y: q.y / n, z: q.z / n };
}

/** Tabs and relays pass on what any game says */
function usable(t: TowWire | undefined): t is TowWire {
  if (!t || ![t.out, t.raised, t.reel].every(Number.isFinite)) return false;
  const l = t.load;
  return !l || ([l.x, l.y, l.z, l.yaw, l.pitch, l.roll].every(Number.isFinite) && (!l.car || Object.hasOwn(VEHICLE_ARCHETYPES, l.car.archetype)) && (!l.q || [l.q.w, l.q.x, l.q.y, l.q.z].every(Number.isFinite)));
}

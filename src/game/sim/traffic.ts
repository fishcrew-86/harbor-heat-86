import { rng, type Crosswalk } from '../data/streetLayout';
import type { Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { Lane } from '../harness/bakeLanes';
import type { TrafficBody } from './pedestrians';

type Point = Pick<Vec3, 'x' | 'z'>;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x-a.x)*t, z: a.z + (b.z-a.z)*t });
const GAP = 6; // centre to centre for a stopped queue
const BRAKE = 5;
const EMERGENCY_BRAKE = 16;
const REQUEST_AFTER = 3; // Ask for a crossing gap when a blocked driver first tries another exit.
const REQUEST_SECONDS = 10;
const PATIENCE = 10; // s at the line, after which a driver asks for both crossings of a turn, without a break
/** Nobody waits this long at a crossing or a junction: whoever does is stuck behind something */
const JAM_SECONDS = 45;
/** A car that was shot until it stopped is off the street this soon, once nobody is looking (#750) */
const WRECK_SECONDS = 15;

/** How many cars this game's traffic has. In a shared town one game runs it and the others show it (#764). */
export function trafficCount(params: URLSearchParams): number {
  const override = params.get('traffic');
  if (override !== null) return ['5', '15', '25'].includes(override) ? Number(override) : 0;
  return 15;
}
const MERGE = 14;

function lateralRadius(body: TrafficBody, yaw: number) {
  if (!body.vehicle) return body.radius;
  const angle = body.vehicle.yaw - yaw;
  return Math.abs(Math.sin(angle))*body.radius + Math.abs(Math.cos(angle))*body.vehicle.width/2;
}

function onStrip({ strip: r }: Crosswalk, people: readonly Vec3[]) {
  return people.some(p => Math.abs(p.y) < 2 && p.x >= r.x0 && p.x <= r.x1 &&
    p.z >= r.z0 && p.z <= r.z1);
}

// A junction crossing starts 2.5 m before the lane end, with 3.5 m of clearance.
function junctionLine(lane: Lane, length: number) {
  return lane.stops.find(s => length - s.distance <= 6)?.distance ?? length - 3;
}

// Sample the quadratic by arc length so tight corners don't change the car's speed.
function route(lane: Lane, lanes: Lane[], exit: Lane['exits'][number]) {
  const length = distance(lane.start, lane.end);
  const samples = [{ p: lane.start, s: 0 }, { p: lane.end, s: length }];
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const p = mix(mix(lane.end, exit.control, t), mix(exit.control, lanes[exit.next].start, t), t);
    const last = samples[samples.length - 1];
    samples.push({ p, s: last.s + distance(last.p, p) });
  }
  const out = lanes[exit.next];
  const turn = Math.sign((lane.end.x-lane.start.x)*(out.end.z-out.start.z) -
    (lane.end.z-lane.start.z)*(out.end.x-out.start.x));
  return { next: exit.next, turn, control: exit.control, length, total: samples[samples.length - 1].s, samples };
}

interface Driver extends TrafficBody {
  district?: Set<number>;
  stopped?: number;
  id: number;
  lane: number;
  path: ReturnType<typeof route>;
  s: number;
  speed: number;
  yaw: number;
  blockedSeconds?: number;
  lineWait?: number;
  ticket: number;
  change?: { lane: number; start: number; x: number; z: number; signal: number };
  trips: number;
  previous: { x: number; z: number; yaw: number };
  braking: boolean;
  travel: number;
  obstructed: number;
  /** Bumped by a friend's car (#764): stands still this much longer */
  halt?: number;
  /** How far it could go on before it has to stand, after its last step (m) */
  room?: number;
  /** Following another game's traffic: where it last said this car was, and when that was heard (this fleet's clock) */
  told?: Place & { speed: number; room: number; at: number };
  /** What is left of it once it has been shot (#750). At 0 it rolls to a stop and stands there. */
  health?: number;
}

/** Where on the lanes a car is */
interface Place {
  lane: number;
  path: ReturnType<typeof route>;
  s: number;
  change?: Driver['change'];
}

/**
 * A car as the game that runs the traffic tells the others (#764), all whole numbers: id, lane, exit, s (cm),
 * speed (cm/s), flags, the lane it is changing to (+1, or 0), where that change began (cm), how long it has been held
 * up by a car (0.1 s), the two crossings it holds for walkers (+1, or 0), and how far it can go before it must stand (cm,
 * up to ROOM_M): a car that has to stop for somebody stops in the same place everywhere.
 */
export const TRAFFIC_ROW = 12;
const ROOM_M = 100;
const BRAKING = 1, SIGNAL_LEFT = 2, SIGNAL_RIGHT = 4;
/** Following: how far ahead of where it was last told a car is let go before that word is old */
const STALE_SEC = 0.25;
/** Following: farther off on its lane than this, a car jumps into place */
const SNAP_M = 4;
/** A car a friend has run into stops where it is for this long */
const BUMP_HALT_SEC = 1;

function pose(car: Driver) {
  const { samples } = car.path;
  let i = 1;
  while (i < samples.length - 1 && samples[i].s < car.s) i++;
  const a = samples[i-1], b = samples[i];
  const fraction = (car.s-a.s)/(b.s-a.s);
  if (i === 1) {
    Object.assign(car.pos, mix(a.p, b.p, fraction));
    car.yaw = Math.atan2(b.p.x-a.p.x, b.p.z-a.p.z);
    if (car.change) {
      const { start, x, z } = car.change;
      const t = (car.s-start)/MERGE;
      const offset = t*t*(3-2*t), slope = 6*t*(1-t)/MERGE;
      car.pos.x += offset*x;
      car.pos.z += offset*z;
      car.yaw = Math.atan2(Math.sin(car.yaw)+slope*x, Math.cos(car.yaw)+slope*z);
    }
  } else {
    // Evaluate the curve and its tangent between arc-length samples to avoid
    // stepping through 16 discrete headings during a turn.
    const t = (i - 2 + fraction)/(samples.length - 2);
    const p = mix(samples[1].p, car.path.control, t);
    const q = mix(car.path.control, samples[samples.length-1].p, t);
    Object.assign(car.pos, mix(p, q, t));
    car.yaw = Math.atan2(q.x-p.x, q.z-p.z);
  }
  car.vel.x = Math.sin(car.yaw)*car.speed;
  car.vel.z = Math.cos(car.yaw)*car.speed;
}

/** What each civilian drives */
export const TRAFFIC_KINDS = ['sedan', 'coupe', 'pickup', 'muscle', 'offroad'] as const;
const MIX = ['coupe', 'sedan', 'pickup', 'sedan', 'offroad', 'sedan', 'coupe', 'pickup', 'muscle', 'sedan'] as const;
export const trafficKind = (id: number): (typeof TRAFFIC_KINDS)[number] => MIX[id % MIX.length];

const PAINTS = [0x982f31, 0x3b8291, 0xe5c898, 0x434e75, 0xce6829, 0x40725e, 0xb8c2ca, 0x693c53];
export const trafficPaint = (id: number): number => PAINTS[id % PAINTS.length];

/** Host-only lane simulation. Traffic never occupies an owned vehicle slot. */
export class TrafficFleet {
  readonly cars: Driver[] = [];
  // Patrols share queues and reservations but already have physical vehicles,
  // meshes and sounds. Only civilians belong in the public cars array.
  private readonly patrols = new Map<VehicleState, Driver>();
  private drivers = this.cars;
  private readonly random = rng(290);
  private readonly paths: ReturnType<typeof route>[][];
  private readonly owners = new Map<string, Driver>();
  private readonly busy = new Set<number>();
  private readonly requested = new Set<Crosswalk>();
  private sequence = 0;
  private clock = 0;
  /** A car stopped short since this was last asked: the others should hear of it now, not at the next snapshot */
  private jolted = false;
  /** As many cars as this game can show: another game's traffic is cut to this */
  readonly capacity: number;

  constructor(private lanes: Lane[], private crossings: Crosswalk[], count = 5) {
    this.capacity = count;
    this.paths = lanes.map(l => l.exits.map(e => route(l, lanes, e)));
    const pool = lanes.map((_, i) => i);
    if (count > pool.length) throw new Error('Not enough lanes for traffic');
    for (let id = 0; id < count; id++) {
      const [lane] = pool.splice(Math.floor(this.random()*pool.length), 1);
      const path = this.choose(lane);
      this.cars.push(this.newCar(id, { lane, path, s: path.length * 0.4 }));
    }
  }

  private newCar(id: number, at: Place): Driver {
    const car: Driver = { id, ...at, speed: 0, yaw: 0, ticket: 0, trips: 0,
      previous: { x: 0, z: 0, yaw: 0 }, braking: false, travel: 0, obstructed: 0,
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 2.3 };
    pose(car);
    Object.assign(car.previous, { x: car.pos.x, z: car.pos.z, yaw: car.yaw });
    return car;
  }

  /**
   * A car stuck behind something for good finds another way once nobody is looking: it starts again on a clear lane far
   * from the jam. `seen` covers where it stands and where it turns up.
   */
  clearJams(dt: number, occupied: readonly Point[], seen: (p: Vec3) => boolean) {
    for (const car of this.cars) {
      car.stopped = car.speed < 0.1 ? (car.stopped ?? 0)+dt : 0;
      const patience = car.health === 0 ? WRECK_SECONDS : JAM_SECONDS;
      if (car.stopped < patience) continue;
      const moved = !seen(car.pos) && this.replace(car, { ...car.pos }, occupied, seen);
      car.stopped = moved ? 0 : patience-2; // look again in two seconds
    }
  }

  // Lane drivers stay on their paths. Resolve the host against each moving
  // rectangle along its shallowest separating axis, preserving tangential speed.
  resolveContact(player: VehicleState): { id: number; closing: number }[] {
    const contacts: { id: number; closing: number }[] = [];
    const a = VEHICLE_ARCHETYPES[player.archetype];
    const ax = Math.sin(player.yaw), az = Math.cos(player.yaw);
    for (const car of this.cars) {
      const b = VEHICLE_ARCHETYPES[trafficKind(car.id)];
      const dx = player.pos.x - car.pos.x, dz = player.pos.z - car.pos.z;
      if (player.pos.y >= car.pos.y + b.height || car.pos.y >= player.pos.y + a.height ||
          dx*dx + dz*dz > ((a.length + a.width + b.length + b.width) / 2) ** 2) continue;
      const bx = Math.sin(car.yaw), bz = Math.cos(car.yaw);
      let depth = Infinity, nx = 0, nz = 0;
      for (const [x, z] of [[ax, az], [az, -ax], [bx, bz], [bz, -bx]]) {
        const gap = dx*x + dz*z;
        const overlap = (a.length*Math.abs(ax*x + az*z) + a.width*Math.abs(az*x - ax*z) +
          b.length*Math.abs(bx*x + bz*z) + b.width*Math.abs(bz*x - bx*z)) / 2 - Math.abs(gap);
        if (overlap < depth) {
          depth = overlap;
          nx = gap < 0 ? -x : x;
          nz = gap < 0 ? -z : z;
        }
      }
      if (depth <= 0) continue;
      player.pos.x += nx*depth;
      player.pos.z += nz*depth;
      const closing = (player.vel.x-car.vel.x)*nx + (player.vel.z-car.vel.z)*nz;
      contacts.push({ id: car.id, closing: Math.max(0, -closing) });
      player.rub = Math.max(player.rub ?? 0, Math.abs((player.vel.x-car.vel.x)*nz - (player.vel.z-car.vel.z)*nx));
      if (closing < 0) {
        player.vel.x -= closing*nx;
        player.vel.z -= closing*nz;
        // Off-center hard contacts deflect yaw, brake the struck ambient car, and flash impact (#704)
        // Straight-on contacts preserve bumper speed matching (#296).
        if (-closing > 2.5) {
          const hitX = (player.pos.x + car.pos.x) * 0.5 - player.pos.x;
          const hitZ = (player.pos.z + car.pos.z) * 0.5 - player.pos.z;
          const cross = hitZ * (-closing * nx) - hitX * (-closing * nz);
          if (Math.abs(cross) > 0.2) {
            player.yaw += Math.max(-0.08, Math.min(0.08, cross * 0.005));
          }
          const carPush = (closing * nx) * Math.sin(car.yaw) + (closing * nz) * Math.cos(car.yaw);
          car.speed = Math.max(0, car.speed + carPush * 0.55);
          car.braking = true;
        }
        if (-closing > 4.5) player.impactFlash = Math.max(player.impactFlash, 0.6);
        player.speed = player.vel.x*Math.sin(player.yaw) + player.vel.z*Math.cos(player.yaw);
      }
    }
    return contacts;
  }

  bodies() {
    return this.cars.map(({ id, pos, yaw }) => ({ id, archetype: trafficKind(id), pos, yaw }));
  }

  /** This traffic as this game tells the others (#764): a row of TRAFFIC_ROW whole numbers for each car */
  rows(): number[][] {
    const crossing = (c?: Crosswalk) => (c ? this.crossings.indexOf(c) + 1 : 0);
    const cm = (m: number) => Math.max(0, Math.round(m * 100));
    return this.cars.map((car) => {
      const signal = car.change?.signal ?? 0;
      const flags = (car.braking ? BRAKING : 0) | (signal < 0 ? SIGNAL_LEFT : signal > 0 ? SIGNAL_RIGHT : 0);
      return [car.id, car.lane, Math.max(0, this.paths[car.lane].indexOf(car.path)), cm(car.s), cm(car.speed), flags,
        car.change ? car.change.lane + 1 : 0, car.change ? cm(car.change.start) : 0, Math.min(99_999, Math.round(car.obstructed * 10)),
        crossing(car.reserved), crossing(car.alsoReserved), cm(car.room ?? ROOM_M)];
    });
  }

  /** The cars that have been shot, as this game tells the others (#750): id, and what is left in hundredths */
  hurt(): number[][] {
    return this.cars.flatMap((c) => (c.health === undefined ? [] : [[c.id, Math.round(c.health * 100)]]));
  }

  /** A bullet took this much off a car (#750) */
  shoot(id: number, damage: number): void {
    const car = this.cars.find((c) => c.id === id);
    if (!car || car.health === 0 || !(damage > 0)) return;
    const left = (car.health ?? VEHICLE_ARCHETYPES[trafficKind(id)].maxHealth) - damage;
    car.health = left < 0.005 ? 0 : left; // as the others are told it, so nobody has it at 0 before it is
    this.jolted = true;
  }

  /** Has a car stopped short since this was last asked? */
  takeJolt(): boolean {
    const was = this.jolted;
    this.jolted = false;
    return was;
  }

  /** A row another game sent, if it fits this town's lanes */
  private read(row: readonly number[]) {
    if (!Array.isArray(row) || row.length !== TRAFFIC_ROW || !row.every((n) => Number.isInteger(n) && n >= 0)) return null;
    const [id, lane, exit, s, speed, flags, change, start, obstructed, reserved, also, room] = row;
    const path = this.paths[lane]?.[exit];
    const from = this.lanes[lane], to = change ? this.lanes[change - 1] : undefined;
    if (!path || s / 100 > path.total + 1 || speed > 5_000 || (change && !to) ||
        reserved > this.crossings.length || also > this.crossings.length) return null;
    const signal = flags & SIGNAL_LEFT ? -1 : flags & SIGNAL_RIGHT ? 1 : 0;
    return {
      id, speed: speed / 100, room: Math.min(ROOM_M, room / 100), braking: Boolean(flags & BRAKING), obstructed: obstructed / 10,
      reserved: reserved ? this.crossings[reserved - 1] : undefined, alsoReserved: also ? this.crossings[also - 1] : undefined,
      place: { lane, path, s: s / 100, change: to ? { lane: change - 1, start: start / 100, x: to.start.x - from.start.x, z: to.start.z - from.start.z, signal } : undefined } as Place,
    };
  }

  /**
   * The traffic as the game that runs it tells it (#764): the same cars, as many as this game can show. Whoever is new
   * starts where they are told, and whoever that game no longer has is gone. False, and nothing changes, if it doesn't fit
   * this town.
   */
  follow(rows: readonly (readonly number[])[], hurt: readonly (readonly number[])[] = []): boolean {
    const read = rows.slice(0, this.capacity).map((row) => this.read(row));
    if (read.some((r) => !r) || new Set(read.map((r) => r!.id)).size !== read.length) return false;
    const old = new Map(this.cars.map((c) => [c.id, c]));
    // tabs and relays pass on what any game says
    const left = new Map(hurt.filter((h) => Array.isArray(h) && h.length === 2 && h.every((n) => Number.isInteger(n) && n >= 0)).map(([id, health]) => [id, health / 100]));
    this.cars.length = 0;
    this.owners.clear();
    for (const r of read) {
      const { id, place, speed, room, ...shown } = r!;
      const car = old.get(id) ?? this.newCar(id, place);
      const first = !car.told;
      const max = VEHICLE_ARCHETYPES[trafficKind(id)].maxHealth;
      Object.assign(car, shown, { halt: undefined, health: left.has(id) ? Math.min(max, left.get(id)!) : undefined });
      car.told = { ...place, speed, room, at: this.clock };
      if (first) {
        // first word of it: no sliding in from where this game had it
        Object.assign(car, place, { speed });
        pose(car);
        Object.assign(car.previous, { x: car.pos.x, z: car.pos.z, yaw: car.yaw });
      }
      this.cars.push(car);
    }
    return true;
  }

  /** Where a car `ds` metres on from `p` is, along the lanes. Where it turns at the end of a lane, nobody has said yet. */
  private advance(p: Place, ds: number): Place {
    let { lane, path, s, change } = p;
    s += ds;
    for (let i = 0; i < 4; i++) {
      if (change && s >= change.start + MERGE) {
        lane = change.lane;
        path = this.paths[lane][0];
        change = undefined;
      } else if (s >= path.total) {
        s -= path.total;
        lane = path.next;
        path = this.paths[lane][0];
        change = undefined;
      } else break;
    }
    return { lane, path, s, change };
  }

  /**
   * Following another game's traffic (#764): each car moves on as fast as it was last told, and closes in on where that
   * puts it by now. A car heard nothing of for a while waits where it should be.
   */
  stepFollowing(dt: number) {
    this.clock += dt;
    const k = Math.min(1, dt * 10);
    for (const car of this.cars) {
      const f = car.told;
      if (!f) continue;
      Object.assign(car.previous, { x: car.pos.x, z: car.pos.z, yaw: car.yaw });
      // never on past where the owner's car has to stand
      const since = this.clock - f.at, ahead = Math.min(f.room, f.speed * Math.min(since, STALE_SEC));
      const going = since < STALE_SEC ? Math.max(0, Math.min(f.speed * dt, f.s + f.room - car.s)) : 0;
      const aim = this.advance(f, ahead);
      const here = this.advance(car, car.lane === f.lane ? going : f.speed * dt);
      const close = here.lane === aim.lane && !here.change === !aim.change && Math.abs(here.s - aim.s) <= SNAP_M;
      Object.assign(car, aim, { s: close ? here.s + (aim.s - here.s) * k : aim.s, speed: f.speed });
      car.travel += going;
      pose(car);
    }
  }

  /** The game that ran the traffic has gone: this one runs it on from where every car is now */
  takeOver() {
    for (const car of this.cars) Object.assign(car, { told: undefined, ticket: 0, lineWait: 0, blockedSeconds: 0, stopped: 0, halt: undefined });
    // whoever is past the line has the junction, or it would stop halfway round the corner for good
    for (const car of this.cars) {
      const lane = this.lanes[car.lane];
      if (car.s <= junctionLine(lane, car.path.length) + 0.1) continue;
      const other = this.owners.get(lane.junction);
      if (!other || car.s - car.path.length > other.s - other.path.length) this.owners.set(lane.junction, car);
    }
  }

  /** A friend's car ran into this one at `at` (#764). It stops there, if it is anywhere near. */
  bump(id: number, at: Point, reach = 10): boolean {
    const car = this.cars.find((c) => c.id === id);
    if (!car || distance(car.pos, at) > reach) return false;
    car.halt = BUMP_HALT_SEC;
    return true;
  }

  // Prune dead ends until every remaining lane has a way to stay local.
  // A nearby exit alone can force a long detour through the next district.
  private district(home: Point) {
    const lanes = new Set<number>();
    this.lanes.forEach((l,i) => {
      if (distance(l.end, home) <= 150) lanes.add(i);
    });
    let previous;
    do {
      previous = lanes.size;
      for (const i of lanes) {
        if (!this.paths[i].some(p => lanes.has(p.next))) lanes.delete(i);
      }
    } while (lanes.size < previous);
    return lanes;
  }

  private choose(lane: number, district?: Set<number>) {
    const choices = this.paths[lane];
    if (district) {
      const local = choices.filter(p => district.has(p.next));
      if (local.length) return local[Math.floor(this.random()*local.length)];
    }
    return choices[Math.floor(this.random()*choices.length)];
  }

  /**
   * Somebody has taken this car (#397). Its place in traffic starts again on a clear lane as far off as there is one,
   * out of `seen`. False if the town has no such lane just now.
   */
  replace(car: Driver, from: Point, occupied: readonly Point[], seen: (p: Vec3) => boolean): boolean {
    let lane = -1, farthest = 100;
    for (const [i, l] of this.lanes.entries()) {
      const p = { ...mix(l.start, l.end, 0.4), y: 0 };
      const d = distance(p, from);
      if (d <= farthest || this.cars.some(o => o !== car && (o.lane === i || distance(o.pos, p) < 12)) ||
          occupied.some(o => distance(o, p) < 12) || seen(p)) continue;
      farthest = d;
      lane = i;
    }
    if (lane < 0) return false;
    for (const [key, owner] of this.owners) if (owner === car) this.owners.delete(key);
    const path = this.choose(lane);
    Object.assign(car, { lane, path, s: path.length*0.4, speed: 0, ticket: 0, change: undefined, reserved: undefined,
      lineWait: 0, blockedSeconds: 0, obstructed: 0, braking: false, health: undefined });
    pose(car);
    Object.assign(car.previous, { x: car.pos.x, z: car.pos.z, yaw: car.yaw });
    return true;
  }

  releasePatrol(v: VehicleState) {
    const car = this.patrols.get(v);
    if (!car) return;
    for (const [key, owner] of this.owners) if (owner === car) this.owners.delete(key);
    this.patrols.delete(v);
  }

  patrolBody(v: VehicleState): TrafficBody | undefined {
    return this.patrols.get(v);
  }

  // Project the authored spawn or the end of a pursuit onto a clear lane.
  // Never recover a stalled patrol through a queue in front of the player.
  patrol(v: VehicleState, home: Point | undefined, observer: Point, vehicles: VehicleState[],
    people: readonly Vec3[], initial: boolean): Point | undefined {
    const current = this.patrols.get(v);
    const distant = distance(v.pos, observer) > 100;
    const stuck = current && (current.stopped ?? 0) > 30 && distant;
    if (current && !stuck && distance(current.pos, v.pos) < 1) return;
    this.releasePatrol(v);
    const district = home && this.district(home);
    let best = Infinity, lane = -1, s = 0;
    for (const [i, l] of this.lanes.entries()) {
      if (district?.size && !district.has(i) && (initial || distant)) continue;
      const length = this.paths[i][0].length;
      const dx = (l.end.x-l.start.x)/length, dz = (l.end.z-l.start.z)/length;
      const along = Math.max(8, Math.min(length-14, (v.pos.x-l.start.x)*dx+(v.pos.z-l.start.z)*dz));
      const p = mix(l.start, l.end, along/length);
      const gap = distance(p, v.pos);
      const cost = gap + 4*(1-dx*Math.sin(v.yaw)-dz*Math.cos(v.yaw));
      if (cost >= best || (stuck && gap < 12) || (distant && !initial && distance(p, observer) < 90)) continue;
      if (vehicles.some(o => o !== v && !o.impounded && distance(p,o.pos) < 9) ||
          this.cars.some(o => distance(p,o.pos) < 10) ||
          [...this.patrols.values()].some(o => distance(p,o.pos) < 10) ||
          people.some(o => distance(p,o) < 4)) continue;
      best = cost;
      lane = i;
      s = along;
    }
    if (lane < 0) return v.pos;
    const l = this.lanes[lane], length = this.paths[lane][0].length;
    const pos = { ...mix(l.start, l.end, s/length), y: 0 };
    // never lifted onto the lane from a tunnel under it (#643)
    if (!initial && !distant && (distance(v.pos,pos) > 1 || Math.abs(v.pos.y) >= 2))
      return mix(l.start,l.end,(s+6)/length);
    const path = this.choose(lane, district);
    const car: Driver = { id: -1, lane, path, district, s, speed: Math.max(0, Math.min(v.speed, 12)),
      yaw: 0, ticket: 0, trips: 0, previous: { ...pos, yaw: v.yaw }, braking: false,
      travel: 0, obstructed: 0, pos, vel: { ...v.vel }, radius: VEHICLE_ARCHETYPES[v.archetype].length/2 };
    pose(car);
    this.patrols.set(v, car);
  }

  private exitClear(next: number, obstacles: readonly TrafficBody[]) {
    const mouth = this.lanes[next].start;
    if (obstacles.some(b => Math.abs(b.pos.y) < 2 && distance(b.pos, mouth) < b.radius + 2.5)) return false;
    return !this.drivers.some(c => c.lane === next && c.s < GAP + 3) &&
      !this.lanes[next].stops.some(s => s.distance < GAP + 3 && this.busy.has(s.crossing));
  }

  private tryPass(car: Driver, obstacles: readonly TrafficBody[]) {
    const lane = this.lanes[car.lane], next = lane.adjacent;
    if (next === undefined || car.change || car.s < 10 || car.s + MERGE + 14 > car.path.length) return;
    const target = this.lanes[next];
    if (car.district?.has(car.lane) && !car.district.has(next)) return;
    if (target.heading !== lane.heading || target.roadId !== lane.roadId) return;
    const near = (s: Lane['stops'][number]) => s.distance >= car.s-10 && s.distance <= car.s+MERGE+4;
    if (lane.stops.some(near) || target.stops.some(near)) return;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const x = target.start.x-lane.start.x, z = target.start.z-lane.start.z;
    const side = x*fz-z*fx;
    let parked = false;
    for (const body of obstacles) {
      if (Math.abs(body.pos.y) >= 2) continue;
      const dx = body.pos.x-car.pos.x, dz = body.pos.z-car.pos.z;
      const ahead = dx*fx+dz*fz, lateral = dx*fz-dz*fx;
      const rear = GAP + Math.max(0, body.vel.x*fx+body.vel.z*fz-car.speed)*3;
      if (ahead < -rear || ahead > MERGE+12) continue;
      const clearance = lateralRadius(body, car.yaw)+1.3;
      if (Math.abs(lateral-side) < clearance) return;
      if (Math.abs(lateral) >= clearance || ahead <= 0) continue;
      if (!body.vehicle || Math.hypot(body.vel.x,body.vel.z) > 0.1 ||
          ahead < MERGE+body.radius+car.radius+1) return;
      parked = true;
    }
    if (!parked) return;
    for (const other of this.drivers) {
      if (other === car) continue;
      const gap = other.s-car.s;
      if (other.lane === car.lane && gap > 0 && gap < MERGE+GAP) return;
      if ((other.lane === next || other.change?.lane === next || other.change?.lane === car.lane) &&
          gap > -GAP-Math.max(0, other.speed-car.speed)*3 && gap < MERGE+12) return;
    }
    car.change = { lane: next, start: car.s, x, z, signal: -Math.sign(side) };
  }

  step(dt: number, people: readonly Vec3[], obstacles: readonly TrafficBody[] = []) {
    this.clock += dt;
    this.drivers = this.patrols.size ? [...this.cars, ...this.patrols.values()] : this.cars;
    const wrecks = this.cars.filter((c) => c.health === 0 && c.speed < 0.01);
    if (wrecks.length) {
      // a wreck is no longer a driver but something parked in the road: the others stop for it, or go round
      this.drivers = this.drivers.filter((c) => !wrecks.includes(c));
      for (const [key, owner] of this.owners) if (wrecks.includes(owner)) this.owners.delete(key);
      for (const car of wrecks) {
        Object.assign(car.previous, { x: car.pos.x, z: car.pos.z, yaw: car.yaw });
        Object.assign(car, { speed: 0, room: 0, braking: false, obstructed: 0, ticket: 0, reserved: undefined, alsoReserved: undefined });
        pose(car);
      }
      obstacles = [...obstacles, ...wrecks.map((c) => ({ pos: c.pos, vel: c.vel, radius: VEHICLE_ARCHETYPES[trafficKind(c.id)].length/2 + 0.35,
        vehicle: { yaw: c.yaw, width: VEHICLE_ARCHETYPES[trafficKind(c.id)].width } }))];
    }
    if (this.patrols.size) {
      const positions = new Set([...this.patrols.keys()].map(v => v.pos));
      obstacles = obstacles.filter(b => !positions.has(b.pos));
    }
    // A walker yielding on the kerb can be inside the approach buffer. Only
    // trim the ends after walkers have seen a request on the preceding tick.
    // Keep the side margins and the whole painted crossing protected.
    this.requested.clear();
    for (const car of this.drivers) {
      if (car.reserved && (car.lineWait ?? 0) >= REQUEST_AFTER) this.requested.add(car.reserved);
      if (car.alsoReserved) this.requested.add(car.alsoReserved);
    }
    this.busy.clear();
    this.crossings.forEach((crossing, i) => {
      const { strip: r } = crossing;
      const held = this.requested.has(crossing);
      const alongX = r.x1-r.x0 > r.z1-r.z0;
      const mx = held && alongX ? 0 : 0.4, mz = held && !alongX ? 0 : 0.4;
      if (people.some(p => Math.abs(p.y) < 2 && p.x >= r.x0-mx && p.x <= r.x1+mx &&
          p.z >= r.z0-mz && p.z <= r.z1+mz)) this.busy.add(i + 1);
    });
    // Retain the junction until the rear bumper clears the outgoing lane mouth.
    for (const [key, car] of this.owners) {
      if (this.lanes[car.lane].junction !== key && car.s > car.radius) this.owners.delete(key);
    }
    const waiting: Driver[] = [];
    for (const car of this.drivers) {
      const remaining = car.path.length - car.s;
      const lane = this.lanes[car.lane];
      const atLine = Math.abs(junctionLine(lane, car.path.length) - car.s) < 0.01 && car.speed < 0.01;
      // a crossing in the middle of a street counts too
      const atCrossing = car.speed < 0.01 && lane.stops.some(s => Math.abs(s.distance-car.s) < 0.01);
      car.lineWait = atLine || atCrossing ? (car.lineWait ?? 0) + dt : 0;
      if (remaining > 12 || remaining < 0) continue;
      if (!car.ticket) car.ticket = ++this.sequence;
      const crossing = lane.stops.some(s => s.distance >= car.s && this.busy.has(s.crossing));
      let blocked = crossing || !this.exitClear(car.path.next, obstacles);
      // Change intent only while stopped at the line, never mid-turn or for a pedestrian.
      car.blockedSeconds = blocked && !crossing && atLine ? (car.blockedSeconds ?? 0) + dt : 0;
      if (car.blockedSeconds >= REQUEST_AFTER) {
        const alternate = this.paths[car.lane].find(path =>
          (!car.district?.has(car.lane) || car.district.has(path.next)) && this.exitClear(path.next, obstacles));
        if (alternate) {
          car.path = alternate;
          car.blockedSeconds = 0;
          blocked = false;
        }
      }
      if (blocked && junctionLine(lane, car.path.length) - car.s >= car.speed*car.speed/(2*BRAKE) &&
          this.owners.get(lane.junction) === car) this.owners.delete(lane.junction);
      if (!blocked && !this.drivers.some(c => c.lane === car.lane && c.s > car.s)) waiting.push(car);
    }
    for (const car of waiting.sort((a, b) => a.ticket-b.ticket)) {
      const key = this.lanes[car.lane].junction;
      if (!this.owners.has(key)) this.owners.set(key, car);
    }
    for (const car of this.drivers) {
      if (obstacles.length) this.tryPass(car, obstacles);
      const lane = this.lanes[car.lane], path = car.path;
      const remaining = path.length - car.s;
      let gap = Infinity;
      const owns = this.owners.get(lane.junction) === car;
      if (!owns) gap = junctionLine(lane, path.length) - car.s;
      const exit = this.lanes[path.next].stops.find(s => s.distance === 0);
      car.reserved = owns && exit ? this.crossings[exit.crossing - 1] : undefined;
      // Give a long-waiting driver a gap between groups of walkers. A request
      // only affects new arrivals at the kerb. Occupied crossings still block.
      // Still waiting after that, it asks again.
      const wait = (car.lineWait ?? 0) % (REQUEST_AFTER + REQUEST_SECONDS);
      if (!owns && wait >= REQUEST_AFTER) {
        const entry = lane.stops.find(s => Math.abs(s.distance-car.s) < 0.01 && this.busy.has(s.crossing));
        const stop = entry ?? exit;
        if (stop) car.reserved = this.crossings[stop.crossing - 1];
      }
      // While it waited for people on one crossing of the turn, others kept stepping out onto the other
      car.alsoReserved = undefined;
      if ((car.lineWait ?? 0) >= PATIENCE) {
        const entry = lane.stops.find(s => Math.abs(s.distance-car.s) < 0.01);
        if (exit) car.reserved = this.crossings[exit.crossing - 1];
        if (entry) car.alsoReserved = this.crossings[entry.crossing - 1];
      }
      // A walker can enter after the driver commits. The baked exit stop is
      // clamped to zero, so leave room for the nose before the lane mouth.
      // A walker waiting at the kerb must not deadlock with our reservation.
      if (owns && exit && car.reserved && this.busy.has(exit.crossing) && onStrip(car.reserved, people))
        gap = Math.min(gap, path.total-car.s-3);
      for (const stop of lane.stops) {
        const ahead = stop.distance - car.s;
        if (ahead < -3.5 || !this.busy.has(stop.crossing)) continue;
        // A walker at the kerb can arrive too late for normal braking. The
        // swept footprint keeps them waiting, but never ignore someone on the strip.
        if (ahead < car.speed * car.speed / (2 * BRAKE) &&
            !onStrip(this.crossings[stop.crossing - 1], people)) continue;
        gap = Math.min(gap, ahead);
      }
      for (const other of this.drivers) {
        if (other.s > car.s && (other.lane === car.lane || other.change?.lane === car.lane ||
            other.lane === car.change?.lane)) gap = Math.min(gap, other.s-car.s-GAP);
        if (other.lane === path.next) gap = Math.min(gap, path.total-car.s+other.s-GAP);
      }
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      let vehicleBlock = false;
      let personGap = Infinity;
      for (const body of obstacles) {
        const previousGap = gap;
        const dx = body.pos.x-car.pos.x, dz = body.pos.z-car.pos.z;
        const ahead = dx*fx + dz*fz;
        if (ahead > 0 && Math.abs(body.pos.y) < 2 && Math.abs(dx*fz-dz*fx) < lateralRadius(body, car.yaw)+1) {
          const bodyGap = ahead-body.radius-car.radius-1;
          gap = Math.min(gap, bodyGap);
          if (!body.vehicle) personGap = Math.min(personGap, bodyGap);
        }
        if (gap < previousGap) vehicleBlock = !!body.vehicle && Math.hypot(body.vel.x, body.vel.z) < 0.1;
      }
      car.obstructed = vehicleBlock && gap < 0.1 && car.speed < 0.1 ? car.obstructed+dt : 0;
      // shaken by a friend's car, as it would be by this player's own, which it sees without a delay (#764)
      const halted = Boolean(car.halt);
      if (car.halt) {
        gap = 0;
        car.halt = Math.max(0, car.halt-dt);
      }
      // Leave enough distance after this step to brake from the new speed.
      const decel = BRAKE * dt;
      // Straight movements can clear the shared junction faster than turns.
      const junctionSpeed = path.turn ? 6 : 8;
      const target = car.health === 0 ? 0 : Math.min(remaining < 12 ? junctionSpeed : 12,
        Math.sqrt(decel*decel + 2*BRAKE*Math.max(0, gap)) - decel);
      car.previous.x = car.pos.x;
      car.previous.z = car.pos.z;
      car.previous.yaw = car.yaw;
      car.braking = target < car.speed - 0.01 || gap < 0.1;
      const prevSpeed = car.speed;
      car.speed += Math.max(-BRAKE*dt, Math.min(3*dt, target-car.speed));
      // Bound sudden obstacle stops by emergency braking instead of snapping to zero in one tick (#707),
      // while keeping the hard stop for pedestrians and friend-bump halts (#764).
      let emergencyBraking = false;
      const gapLimit = Math.max(0, gap) / dt;
      if (gapLimit < car.speed) {
        car.speed = halted
          ? gapLimit
          : Math.max(gapLimit, Math.max(0, prevSpeed - EMERGENCY_BRAKE * dt));
        emergencyBraking = !halted && car.speed > gapLimit;
      }
      if (personGap < Infinity) {
        const personLimit = Math.max(0, personGap) / dt;
        if (personLimit <= car.speed) {
          car.speed = personLimit;
          emergencyBraking = false;
        }
      }
      if (prevSpeed - car.speed > BRAKE*dt + 0.5) this.jolted = true;
      car.s += car.speed * dt;
      car.travel += car.speed * dt;
      // a wreck rolls to a stop, a hard-braking car still needs its stopping distance
      const roll = car.speed * car.speed / 2;
      car.room = Math.min(ROOM_M, Math.max(0, Math.min(emergencyBraking ? roll / EMERGENCY_BRAKE : gap - car.speed*dt, car.health === 0 ? roll / BRAKE : Infinity)));
      if (car.change && car.s >= car.change.start + MERGE) {
        car.lane = car.change.lane;
        car.path = this.choose(car.lane, car.district);
        car.change = undefined;
      }
      if (car.s >= path.total) {
        car.lineWait = 0;
        car.s -= path.total;
        car.lane = path.next;
        car.path = this.choose(car.lane, car.district);
        car.ticket = 0;
        car.trips++;
      }
      pose(car);
    }
    for (const [v, car] of this.patrols) {
      car.stopped = car.speed < 0.1 ? (car.stopped ?? 0)+dt : 0;
      Object.assign(v.pos, car.pos);
      Object.assign(v.vel, car.vel);
      v.yaw = car.yaw;
      v.speed = car.speed;
      v.wheelSpin += car.speed*dt/0.38;
      v.pitch = v.roll = v.steerAngle = 0;
      v.grounded = true;
      v.drifting = false;
    }
  }
}

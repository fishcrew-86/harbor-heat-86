import { HEAT } from '../data/heatRules';
import type { CityConfig, Vec3 } from '../data/types';
import { isBelowGround } from './belowGround';
import type { SolidBox } from './math';
import type { SearchZone } from './perception';

/**
 * The police helicopter (#47). At Heat 4 it lifts off the precinct roof and flies to where the police last knew you
 * to be. It only knows what it sees: from up there it holds you in its searchlight until a roof or a building comes
 * between you. Then it goes on to where you were heading and sweeps the streets of the police's Search Zone
 * (perception.ts) until the light falls on you again, or until an officer on the ground reports where you are.
 * While the light is on you the police can see you, so Heat won't cool. When Heat drops below 4 it flies home.
 * Pure state: simulation.ts calls `step` and reads `spotting`; the renderer reads `pos`, `yaw`, `light`, `active`.
 */

/** Cruising height above the street (m) */
export const HELI_ALTITUDE = 34;
/** Top speed (m/s): a fast car on a straight can pull away from it */
const HELI_SPEED = 26;
const HELI_CLIMB = 8;
/** It circles you this far out (m), once round every ORBIT_SEC */
const ORBIT_RADIUS = 16;
const ORBIT_SEC = 24;
/** The light's pool on the ground slides toward you this fast (m/s) and lights this radius (m) */
const LIGHT_SPEED = 14;
export const LIGHT_RADIUS = 6;
/** The pool stays within this distance of the point under the helicopter (m) */
const BEAM_REACH = 28;
/** It can follow you with its eyes from this close, horizontally (m) */
const SPOT_RANGE = 70;
/** Searching, the crew notice you this close to the middle of the pool: a street from wall to wall (m) */
const NOTICE_M = 13;
/** The light sweeps the streets this fast (m/s) */
const SWEEP_SPEED = 11;
/** Out of its sight for this long and it has lost you (s) */
const LOSE_SEC = 1;
/** It first looks this far on, the way you were going (m) */
const LEAD_M = 28;
/** Streets are swept in stops this far apart (m) */
const SWEEP_STEP_M = 22;
/** Room it leaves over the roofs in its way (m) */
const ROOF_ROOM_M = 9;
/** Two crews' helicopters keep this far apart in height (m) */
const STACK_M = 9;

export interface HeliTarget {
  pos: Vec3;
  /** under a roof: indoors, in a tunnel, or with a deck or bridge overhead (underCover) */
  covered: boolean;
}

/** What it needs to know of the town */
export interface HeliWorld {
  /** the police's Search Zone for you */
  zone?: Pick<SearchZone, 'pos' | 'radius'>;
  /** the first thing in the way from one point to another, or null */
  block(from: Vec3, to: Vec3): Vec3 | null;
  /** the highest roof within `r` metres of a spot (m) */
  roof(x: number, z: number, r: number): number;
  /** the height of the street, deck or hill the light falls on */
  ground(x: number, z: number): number;
  /** other crews' helicopters under this one: it flies above them, and waits for a clear pad */
  others?: readonly { pos: Vec3 }[];
}

type Spot = { x: number; z: number };
const sweeps = new WeakMap<CityConfig, Spot[]>();
/** Every stop on the town's streets for the light to look at */
export function streetStops(city: CityConfig): Spot[] {
  let out = sweeps.get(city);
  if (out) return out;
  out = [];
  const nodes = new Map(city.roadGraph.map((n) => [n.id, n]));
  for (const a of city.roadGraph) {
    if (a.zone === 'tunnel') continue;
    out.push({ x: a.x, z: a.z });
    for (const id of a.neighbors) {
      const b = nodes.get(id);
      if (!b || b.zone === 'tunnel' || id < a.id) continue;
      const n = Math.floor(Math.hypot(b.x - a.x, b.z - a.z) / SWEEP_STEP_M);
      for (let i = 1; i < n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    }
  }
  sweeps.set(city, out);
  return out;
}

/** Down in the tunnels, or with something solid overhead: a garage deck or a bridge (`solids`: walls and floor slabs) */
export function underCover(city: CityConfig, pos: Vec3, solids: readonly SolidBox[]): boolean {
  if (isBelowGround(city, pos)) return true;
  return solids.some((b) => b.minY > pos.y + 1.9 && pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ);
}

export class PoliceHelicopter {
  public active = false;
  public pos: Vec3 = { x: 0, y: 0, z: 0 };
  public yaw = 0;
  /** where the searchlight's beam lands */
  public light: Vec3 = { x: 0, y: 0, z: 0 };
  public lightOn = false;
  /** the light is on you and nothing covers you */
  public spotting = false;
  /** it has you in sight; otherwise it is searching */
  public following = false;
  /** heading home to land */
  public returning = false;
  private orbit = 0;
  /** where the light points on the ground */
  private aim: Spot = { x: 0, z: 0 };
  private lastSeen?: Vec3;
  private heading: Spot = { x: 0, z: 0 };
  private unseen = 0;
  /** where it is looking next, and the stops it has looked at since it lost you */
  private next?: Spot;
  private lead?: Spot;
  private readonly looked = new Set<Spot>();
  /** where the police last put you, to notice when an officer reports you somewhere else */
  private known?: Spot;

  public reset(): void {
    this.active = this.returning = this.spotting = this.following = this.lightOn = false;
    this.lastSeen = this.next = this.lead = this.known = undefined;
    this.unseen = 0;
    this.looked.clear();
  }

  public step(heat: number, target: HeliTarget, pad: Vec3, stops: readonly Spot[], world: HeliWorld, dt: number): void {
    const { zone } = world;
    this.spotting = false;
    if (heat >= HEAT.helicopter) {
      if (!this.active) {
        // it goes where the police last knew you to be, and not while another crew's is over the pad
        if (!zone || world.others?.some((o) => flat(o.pos, pad) < 14 && o.pos.y < pad.y + 25)) return;
        this.reset();
        this.active = true;
        this.pos = { ...pad };
        this.aim = { x: pad.x, z: pad.z };
        this.yaw = Math.atan2(zone.pos.x - pad.x, zone.pos.z - pad.z);
      }
      this.returning = false;
    } else if (this.active) this.returning = true;
    if (!this.active) return;

    const high = this.pos.y >= pad.y + 10;
    if (this.returning) this.following = false;
    else this.look(target, high, stops, world, dt);

    // It circles what it is looking at
    let goal: Spot = pad;
    if (!this.returning) {
      this.orbit += (dt / ORBIT_SEC) * Math.PI * 2;
      const over = this.following ? this.lastSeen! : this.aim;
      goal = { x: over.x + Math.cos(this.orbit) * ORBIT_RADIUS, z: over.z + Math.sin(this.orbit) * ORBIT_RADIUS };
    }
    const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz);
    const ux = d > 0.01 ? dx / d : 0, uz = d > 0.01 ? dz / d : 0;
    const under = (world.others ?? []).filter((o) => flat(o.pos, this.pos) < 45).length * STACK_M;
    const roofs = Math.max(world.roof(this.pos.x, this.pos.z, 9), world.roof(this.pos.x + ux * Math.min(d, 22), this.pos.z + uz * Math.min(d, 22), 14));
    const cruise = Math.max((this.following ? this.lastSeen!.y : 0) + HELI_ALTITUDE + under, pad.y + 12, roofs + ROOF_ROOM_M);
    // Climb first off the pad, then fly; it waits short of a roof it isn't above yet
    const clear = this.pos.y > world.roof(this.pos.x + ux * 9, this.pos.z + uz * 9, 7) + 3 || flat(this.pos, pad) < 12;
    if ((this.returning || high) && clear && d > 0.01) {
      const step = Math.min(d, HELI_SPEED * dt);
      this.pos.x += ux * step;
      this.pos.z += uz * step;
      if (d > 2) this.yaw = turn(this.yaw, Math.atan2(dx, dz), 1.6 * dt);
    }
    const wantY = this.returning && d <= 2 ? pad.y : cruise;
    this.pos.y += Math.sign(wantY - this.pos.y) * Math.min(Math.abs(wantY - this.pos.y), HELI_CLIMB * dt);

    this.lightOn = high && !this.returning;
    if (this.returning && d < 0.5 && Math.abs(this.pos.y - pad.y) < 0.2) return this.reset();
    this.shine(target, world);
  }

  /** Keep the light on you while it sees you; otherwise search */
  private look(target: HeliTarget, high: boolean, stops: readonly Spot[], world: HeliWorld, dt: number): void {
    const { pos } = target, { zone } = world;
    const body = { ...pos, y: pos.y + 1.2 };
    const inSight = high && !target.covered && flat(this.pos, pos) <= SPOT_RANGE && !world.block(this.pos, body);
    if (inSight && (this.following || flat(this.aim, pos) <= NOTICE_M)) {
      if (this.lastSeen && this.following) {
        const ease = Math.min(1, dt * 3);
        this.heading.x += ((pos.x - this.lastSeen.x) / dt - this.heading.x) * ease;
        this.heading.z += ((pos.z - this.lastSeen.z) / dt - this.heading.z) * ease;
      } else this.heading = { x: 0, z: 0 };
      this.following = true;
      this.unseen = 0;
      this.lastSeen = { ...pos };
      this.known = zone && { x: zone.pos.x, z: zone.pos.z };
    } else if (this.following && (this.unseen += dt) >= LOSE_SEC) {
      this.following = false;
      const speed = Math.hypot(this.heading.x, this.heading.z), on = speed > 1 ? LEAD_M / speed : 0;
      this.goLook({ x: this.lastSeen!.x + this.heading.x * on, z: this.lastSeen!.z + this.heading.z * on });
    }
    if (this.following) {
      this.slide(this.lastSeen!, LIGHT_SPEED * dt);
      return;
    }
    // An officer, a witness or a camera has put you somewhere new: look there first
    if (zone && (!this.known || flat(this.known, zone.pos) > 1)) {
      this.known = { x: zone.pos.x, z: zone.pos.z };
      this.goLook(this.known);
    }
    if (!this.next || this.slide(this.next, (flat(this.pos, this.next) > BEAM_REACH ? HELI_SPEED : SWEEP_SPEED) * dt)) this.next = this.choose(stops, zone);
  }

  private goLook(at: Spot): void {
    this.lead = this.next = at;
    this.looked.clear();
  }

  /** The nearest stop in the Search Zone it hasn't looked at, those near where you were last known first */
  private choose(stops: readonly Spot[], zone: HeliWorld['zone']): Spot | undefined {
    if (!zone) return undefined;
    for (const s of stops) if (flat(s, this.aim) < LIGHT_RADIUS) this.looked.add(s);
    const from = this.lead ?? zone.pos;
    let best: Spot | undefined, least = Infinity;
    for (const s of stops) {
      if (this.looked.has(s) || flat(s, zone.pos) > zone.radius) continue;
      const cost = flat(s, this.aim) + 0.6 * flat(s, from);
      if (cost < least) [best, least] = [s, cost];
    }
    if (!best) this.looked.clear(); // the whole zone: start over
    return best;
  }

  /** Slides the light towards a spot; true when it is there */
  private slide(to: Spot, step: number): boolean {
    const d = flat(this.aim, to), k = d > step ? step / d : 1;
    this.aim.x += (to.x - this.aim.x) * k;
    this.aim.z += (to.z - this.aim.z) * k;
    return k === 1;
  }

  /** Where the beam lands, and whether that is on you */
  private shine(target: HeliTarget, world: HeliWorld): void {
    // it only reaches so far from under the helicopter: on the way in, the pool rides along with it
    const off = flat(this.aim, this.pos);
    if (off > BEAM_REACH) {
      this.aim.x = this.pos.x + ((this.aim.x - this.pos.x) / off) * BEAM_REACH;
      this.aim.z = this.pos.z + ((this.aim.z - this.pos.z) / off) * BEAM_REACH;
    }
    const ground = { x: this.aim.x, y: this.following ? this.lastSeen!.y : world.ground(this.aim.x, this.aim.z), z: this.aim.z };
    this.light = (this.lightOn && world.block(this.pos, { ...ground, y: ground.y + 0.4 })) || ground;
    this.spotting = this.lightOn && this.following && this.unseen === 0 && flat(this.aim, target.pos) <= LIGHT_RADIUS;
  }
}

const flat = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

function turn(from: number, to: number, max: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-max, Math.min(max, d));
}

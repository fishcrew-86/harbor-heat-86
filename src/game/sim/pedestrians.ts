import { rng, type Crosswalk } from '../data/streetLayout';
import { CIVILIAN_TUNING as TUNING, HOLD_UP } from '../data/civilianConfig';
import type { Vec3 } from '../data/types';
import type { SolidBox } from './math';
import { hipCentre, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, torsoForward, type Ragdoll, type RagdollWorld } from './ragdoll';
import { centre, gridProvider, type Bake, type NavProvider } from './pedestrianNav';

export interface TrafficBody {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  reserved?: Crosswalk;
  alsoReserved?: Crosswalk;
  vehicle?: { yaw: number; width: number };
  /** Left standing with nobody at the wheel, so it isn't about to drive over a crossing */
  parked?: boolean;
}

/** The second line is what a hit puts people through (#335) */
export type CivilianState = 'idle' | 'planning' | 'walking' | 'waiting' | 'heldUp'
  | 'stumbling' | 'ragdoll' | 'down' | 'gettingUp' | 'returning' | 'dead';

export interface Pedestrian {
  call?: { source: Vec3; identifies: boolean; run: number; remaining: number };
  id: number;
  pos: Vec3;
  yaw: number;
  speed: number;
  near: boolean;
  state: CivilianState;
  health: number;
  /** Body size, around 1 */
  scale: number;
  /** The limp body, from the hit until back on their feet */
  ragdoll?: Ragdoll;
  /** 0..1 while getting up */
  rise: number;
  /** Lying on their back */
  faceUp: boolean;
  /** 1 = solid, 0 = gone */
  fade: number;
  /** Already robbed (#380): they won't hand over a second wallet */
  robbed?: boolean;
  /** Works or shops indoors (#564), away from the sun and street lamps */
  indoors?: boolean;
}

export interface CivilianHit {
  /** What hit them: the same source hurts them at most once a second */
  sourceId: string;
  byPlayer: boolean;
  point: Vec3;
  /** Velocity change at the point (m/s) */
  dv: Vec3;
  damage: number;
  /** Off their feet, rather than only staggered */
  knockdown: boolean;
  /** A vehicle knocked them down at this speed (m/s), which is heard */
  struck?: number;
  /** Impulse falloff radius passed to pushRagdoll (m); defaults to 0.5 */
  radius?: number;
}

export interface CivilianEvent {
  seq: number;
  /** A vehicle's blow, the body landing, or a death */
  type: 'struck' | 'impact' | 'killed';
  id: number;
  pos: Vec3;
  speed: number;
  byPlayer: boolean;
}

interface Walker extends Pedestrian {
  pace: number;
  pause: number;
  stalled: number;
  anchor: Vec3;
  trail: Vec3[];
  /** The nearest they have been to the next point of their path, and for how long they have come no nearer */
  closest?: { to: Vec3; gap: number; sec: number };
  path: Vec3[];
  /** When they last looked for a way round a standing car */
  rerouted: number;
  /** The last trip had no way through (cars at both ends, say): only a short stroll next */
  shutIn: boolean;
  /** The crossing they gave up waiting at, for their next trip to avoid */
  shunned?: Crosswalk;
  search?: ReturnType<NavProvider['requestPath']>;
  pending: number;
  waiting: number;
  /** When each source last hurt them */
  hurtAt: Map<string, number>;
  /** What knocked them down last */
  fellTo?: string;
  /** Seconds left of the current stumble or lying still */
  timer: number;
  stumble: Vec3;
  /** Where they are walking back to */
  way?: Vec3;
  hitByPlayer: boolean;
  lastThud: number;
  /** How long something has stood in their way back */
  blocked: number;
  /** When they died, or turned out to be unable to get back to the streets: they go like a body does */
  goneAt?: number;
  /** Going although someone can see it */
  fading: boolean;
  /** Held up: seconds left before they bolt, and the gun they face */
  cover: number;
  threat?: Vec3;
  /** Seconds left of looking at a noise */
  glance: number;
  /** Seconds left of running away */
  fleeSec: number;
  /** Following another game's crowd (#663): until then this game shows what its own player did to them */
  ownUntil?: number;
  /** ...and how the crowd's owner last said they were, and how fast a limp body was going then */
  told?: Followed & { at: number; age: number; vel?: Vec3 };
}

/** A person as the game that runs the crowd tells the others (#663, sim/sharedCrowd.ts) */
export interface Followed {
  id: number;
  pos: Vec3;
  yaw: number;
  speed: number;
  state: CivilianState;
  health: number;
  fade: number;
  robbed: boolean;
  indoors: boolean;
  faceUp: boolean;
  rise: number;
  /** The limp body's joints, while there is one */
  points?: Vec3[];
}

/** How long this game's own hit, hold-up or robbery is shown before the crowd's owner has its say */
const OWN_HIT_SEC = 1.2;
const OWN_ACT_SEC = 0.5;
/** Following: farther off than this they jump into place */
const SNAP_M = 4;

const HIT_STATES: ReadonlySet<CivilianState> = new Set(['stumbling', 'ragdoll', 'down', 'gettingUp', 'returning', 'dead']);
const THUD_SPEED = 2; // m/s: softer contacts make no sound
const CHECK_TICKS = 30; // how often bodies look for a chance to go unseen
const BLOCKED_SEC = 2; // how long someone waits for their way back to clear before looking for another
const PATIENCE_SEC = 30; // lying under something that will not move

/** A new person at their starting place */
function makeWalker(id: number, pos: Vec3, pace: number, pause: number): Walker {
  return {
    id, pos: { ...pos }, anchor: pos, trail: [pos], yaw: 0, speed: 0, near: false, state: 'idle',
    pace, pause, stalled: 0, path: [], rerouted: -Infinity, shutIn: false, pending: 0, waiting: 0,
    health: TUNING.health, scale: 0.94 + (id * 7 % 13) / 100, rise: 0, faceUp: false, fade: 1,
    hurtAt: new Map(), timer: 0, stumble: { x: 0, y: 0, z: 0 }, hitByPlayer: false, lastThud: -1, blocked: 0, fading: false, cover: 0, glance: 0, fleeSec: 0,
  };
}

/** A standing person (0.25 m around, knee to head) against a wall or prop */
function bumps(b: SolidBox, x: number, y: number, z: number, radius = 0.25): boolean {
  return y + 1.7 > b.minY && y + 0.42 < b.maxY && x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius;
}

const clampSpeed = (v: Vec3, most: number): Vec3 => {
  const s = Math.hypot(v.x, v.y, v.z);
  return s > most ? { x: (v.x / s) * most, y: (v.y / s) * most, z: (v.z / s) * most } : v;
};

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Would going from p to q bring someone within `radius` of b, and nearer than they are now? */
const closer = (p: Vec3, b: Vec3, q: Vec3, radius: number) => Math.abs(b.y - p.y) < 2 &&
  distance(b, q) < radius && distance(b, q) < distance(b, p);

/** ...or of a car, where it is or (when `ahead`) anywhere it will pass in the next second */
const carComing = (p: Vec3, q: Vec3, cars: TrafficBody[], ahead = true) => cars.some((car) => {
  // Reject points outside the one-second sweep before doing distance and projection work.
  if (Math.abs(q.x-car.pos.x) > car.radius + (ahead ? Math.abs(car.vel.x) : 0) ||
      Math.abs(q.z-car.pos.z) > car.radius + (ahead ? Math.abs(car.vel.z) : 0)) return false;
  if (closer(p, car.pos, q, car.radius)) return true;
  if (!ahead || Math.abs(car.pos.y - p.y) > 2) return false;
  const { x: vx, z: vz } = car.vel;
  const t = ((p.x - car.pos.x) * vx + (p.z - car.pos.z) * vz) / (vx * vx + vz * vz || 1);
  return t > 0 && t <= 1 && closer(p, { x: car.pos.x + vx * t, z: car.pos.z + vz * t, y: car.pos.y }, q, car.radius);
});

const CAR_GAP = 0.35; // m that a TrafficBody's radius reaches past the bumpers
const REROUTE_SEC = 3; // how soon someone looks again for a way round a standing car

/** How far (x, z) is inside the outline of a car, grown by `gap` */
function insideCar(car: TrafficBody, x: number, z: number, gap: number): number {
  const { yaw, width } = car.vehicle!, s = Math.sin(yaw), k = Math.cos(yaw);
  const dx = x - car.pos.x, dz = z - car.pos.z;
  return Math.min(width / 2 + gap - Math.abs(dx * k - dz * s), car.radius - CAR_GAP + gap - Math.abs(dx * s + dz * k));
}

/** Would going from p to q bring someone up against a standing car, or farther into it? */
const intoStanding = (p: Vec3, q: Vec3, standing: TrafficBody[]) => standing.some((car) => {
  if (Math.abs(q.x - car.pos.x) > car.radius + 1 || Math.abs(q.z - car.pos.z) > car.radius + 1 || Math.abs(car.pos.y - p.y) > 2) return false;
  const depth = insideCar(car, q.x, q.z, 0.3);
  return depth > 0 && depth > insideCar(car, p.x, p.z, 0.3);
});

// Swept vehicle footprint against the entire crossing, including approaching traffic.
export function crossingBusy(crossing: Crosswalk, cars: TrafficBody[], y: number) {
  const { strip } = crossing;
  return cars.some(({ pos, vel, radius, reserved, alsoReserved, parked }) => {
    if (parked) return false; // walked round, like on the pavement
    if (Math.abs(pos.y - y) > 2.5) return false;
    if (reserved === crossing || alsoReserved === crossing) return true;
    let enter = 0, exit = 2.5;
    for (const axis of ['x', 'z'] as const) {
      const min = strip[`${axis}0`] - radius, max = strip[`${axis}1`] + radius;
      const v = vel[axis], p = pos[axis];
      if (Math.abs(v) < 0.001) {
        if (p < min || p > max) return false;
      } else {
        const a = (min - p) / v, b = (max - p) / v;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
    }
    return enter <= exit;
  });
}

export class PedestrianPopulation {
  private readonly walkers: Walker[] = [];
  private readonly random = rng(162);
  /** Cars standing still, which people walk round by their outline, and the rest, which they keep well clear of */
  private standing: TrafficBody[] = [];
  private moving: TrafficBody[] = [];
  private tick = 0;
  private cursor = 0;
  /** Separate from `random`, so people nobody has hit walk exactly as they would anyway */
  private readonly hitRandom = rng(1216);
  private now = 0;
  private eventSeq = 0;
  private readonly deaths: { id: number; byPlayer: boolean }[] = [];
  private readonly connected = new Map<string, boolean>();
  /** The newest impacts and deaths */
  readonly events: CivilianEvent[] = [];
  get people(): readonly Pedestrian[] { return this.walkers; }

  private nextId: number;
  /** Another game runs these people, and this one shows them as it is told (#663) */
  following = false;

  /** `newStart` picks a random place on the connected sidewalks, for people who replace the dead */
  constructor(private nav: NavProvider, private crossings: Crosswalk[], starts: Vec3[],
    private newStart: (random: () => number) => Vec3 = (random) => starts[Math.floor(random() * starts.length)]) {
    starts.forEach((pos, id) => this.walkers.push(makeWalker(id, pos, 1.1 + this.random() * 0.6, id / 60)));
    this.nextId = starts.length;
  }

  /** Put someone somewhere, standing still for a while (tests and captures) */
  place(id: number, pos: Vec3, pauseSec: number): void {
    const w = this.walkers.find((p) => p.id === id);
    if (!w) return;
    Object.assign(w, { pos: { ...pos }, anchor: { ...pos }, trail: [{ ...pos }], path: [], search: undefined, speed: 0, pause: pauseSec, state: 'idle', near: true,
      health: TUNING.health, ragdoll: undefined, rise: 0, fade: 1, fading: false, goneAt: undefined, way: undefined });
    w.hurtAt.clear();
  }

  /** Someone a hold-up can stop: standing or walking, not hurt or already fleeing a robbery */
  canHoldUp(id: number): boolean {
    const w = this.walkers.find((p) => p.id === id);
    return Boolean(w && w.near && !HIT_STATES.has(w.state) && !w.ragdoll && !(w.told && HIT_STATES.has(w.told.state)));
  }

  /**
   * A masked gun pointed at them (#380). They freeze, face it and put their hands up, and stay that way while it
   * keeps covering them. Someone already robbed runs instead.
   */
  holdUp(id: number, from: Vec3): 'heldUp' | 'fled' | 'ignored' {
    const w = this.walkers.find((p) => p.id === id);
    if (!w || !this.canHoldUp(id)) return 'ignored';
    if (this.following && (w.robbed || w.told?.robbed)) return 'fled'; // the crowd's owner says where to
    this.mine(w, OWN_ACT_SEC);
    if (w.robbed) {
      if (w.fleeSec <= 0) this.flee(w, from);
      return 'fled';
    }
    if (w.state !== 'heldUp') Object.assign(w, { state: 'heldUp', path: [], search: undefined, call: undefined, speed: 0, fleeSec: 0 });
    w.cover = HOLD_UP.coverSec;
    w.threat = { ...from };
    w.yaw = Math.atan2(from.x - w.pos.x, from.z - w.pos.z);
    return 'heldUp';
  }

  /** A small noise (#885): whoever is near stops and turns to look. Nobody stops in the road for it. */
  glance(at: Vec3, radius: number, sec: number): void {
    if (this.following) return; // the crowd's owner turns them
    for (const w of this.walkers) {
      if ((w.state !== 'walking' && w.state !== 'idle' && w.state !== 'planning') || w.call || w.fleeSec > 0 || distance(w.pos, at) > radius || this.nav.crossingAt(w.pos.x, w.pos.z)) continue;
      w.yaw = Math.atan2(at.x - w.pos.x, at.z - w.pos.z);
      w.glance = sec;
    }
  }

  /** They hand over their wallet and run. False if they weren't being held up. */
  rob(id: number, from: Vec3): boolean {
    const w = this.walkers.find((p) => p.id === id);
    if (!w || w.state !== 'heldUp' || w.told?.robbed) return false;
    this.mine(w, OWN_ACT_SEC);
    w.robbed = true;
    this.flee(w, from);
    // once clear, they phone it in (ADR-027)
    w.call = { source: { ...from }, identifies: true, run: HOLD_UP.fleeSec / 2, remaining: 10 };
    return true;
  }

  /**
   * Pulled out of their own car (#397): somebody out of everyone's range steps in as the driver. They stagger away from
   * it, get off the road and phone it in once clear (ADR-027). Null if everyone in town is close by.
   */
  throwOut(door: Vec3, car: Vec3): number | null {
    const far = this.walkers.filter((p) => !p.near && !p.call && !HIT_STATES.has(p.state) && p.state !== 'heldUp');
    if (!far.length) return null;
    const w = far.reduce((a, b) => (distance(b.pos, car) > distance(a.pos, car) ? b : a));
    this.place(w.id, door, 0);
    const d = Math.max(distance(door, car), 0.01);
    const stumble = { x: ((door.x - car.x) / d) * 2, y: 0, z: ((door.z - car.z) / d) * 2 };
    Object.assign(w, { state: 'stumbling', timer: TUNING.stumbleSec, stumble, yaw: Math.atan2(stumble.x, stumble.z), hitByPlayer: false,
      fleeSec: HOLD_UP.fleeSec, call: { source: { ...car }, identifies: false, run: HOLD_UP.fleeSec / 2, remaining: 10 } });
    return w.id;
  }

  /** The gun has gone: they run without paying */
  release(id: number): void {
    const w = this.walkers.find((p) => p.id === id);
    if (w?.state !== 'heldUp') return;
    this.mine(w, OWN_ACT_SEC);
    this.flee(w, w.threat ?? w.pos);
  }

  private mine(w: Walker, sec: number): void {
    if (this.following) w.ownUntil = Math.max(w.ownUntil ?? 0, this.now + sec);
  }

  /** Off at a run, to the reachable spot that takes them farthest from `from`, and not back past it if there's a choice */
  private flee(w: Walker, from: Vec3): void {
    let goal: Vec3 | null = null, best = -Infinity;
    for (let i = 0; i < 6; i++) {
      const p = this.nav.randomReachablePoint(w.pos, 15, 40, this.hitRandom);
      if (!p) continue;
      const past = (p.x - w.pos.x) * (from.x - w.pos.x) + (p.z - w.pos.z) * (from.z - w.pos.z) > 0;
      const score = distance(p, from) - (past ? 100 : 0);
      if (score > best) {
        best = score;
        goal = p;
      }
    }
    Object.assign(w, { state: 'idle', path: [], search: undefined, pause: 0, stalled: 0, waiting: 0, anchor: w.pos, trail: [w.pos], fleeSec: HOLD_UP.fleeSec, threat: undefined });
    if (!goal) return;
    const search = this.route(w.pos, goal);
    let result = search.next();
    for (let i = 0; !result.done && i < 400; i++) result = search.next();
    if (!result.done) {
      // a long way round: the planner finishes it over the next ticks
      w.search = search;
      w.state = 'planning';
      return;
    }
    w.path = result.value ?? [];
    if (w.path.length > 1 && distance(w.pos, w.path[0]) < 0.36) w.path.shift();
    w.state = w.path.length ? 'walking' : 'idle';
  }

  /** Deaths since the last call */
  takeDeaths(): { id: number; byPlayer: boolean }[] {
    return this.deaths.splice(0);
  }

  /** Has this source struck them within the last second? */
  /** Is this still the fall that the source caused, or too soon after it? */
  strikingStill(id: number, sourceId: string): boolean {
    const w = this.walkers.find((p) => p.id === id);
    if (!w) return false;
    return Boolean(w.ragdoll && !w.ragdoll.asleep && w.fellTo === sourceId) || this.now - (w.hurtAt.get(sourceId) ?? -Infinity) < TUNING.hitCooldownSec;
  }

  /** Height of the pavement or crossing at a point, if there is one */
  pavementAt(x: number, z: number, y: number): number | undefined {
    return this.nav.isWalkable(x, z) ? this.nav.nearestWalkable({ x, y, z }, 0.36)?.y : undefined;
  }

  /** Every blow to a civilian comes through here: cars, and later shots, shoves and debris */
  hit(id: number, hit: CivilianHit): 'ignored' | 'stumbled' | 'down' | 'killed' {
    const w = this.walkers.find((p) => p.id === id);
    if (!w || !w.near) return 'ignored';
    this.mine(w, OWN_HIT_SEC);
    const fresh = this.now - (w.hurtAt.get(hit.sourceId) ?? -Infinity) >= TUNING.hitCooldownSec;
    if (fresh && hit.damage > 0) w.hurtAt.set(hit.sourceId, this.now);
    const damage = fresh && w.state !== 'dead' ? Math.max(0, hit.damage) : 0;
    if (damage > 0) {
      w.health = Math.max(0, w.health - damage);
    }
    if (w.state !== 'dead') w.hitByPlayer = hit.byPlayer;
    if (hit.knockdown) w.fellTo = hit.sourceId;
    const killed = w.health <= 0 && w.state !== 'dead';
    // more than half-way up counts as standing, and before that a nudge changes nothing
    if (w.state === 'gettingUp') {
      if (w.rise >= 0.5) w.ragdoll = undefined;
      else if (!hit.knockdown && !killed) return damage > 0 ? 'stumbled' : 'ignored';
    }
    const onFeet = !w.ragdoll;
    if (onFeet && !hit.knockdown && !killed) {
      w.rise = 0;
      w.state = 'stumbling';
      w.timer = TUNING.stumbleSec;
      w.stumble = { ...hit.dv };
      w.speed = 0;
      return 'stumbled';
    }
    if (onFeet) {
      w.ragdoll = makeRagdoll(standingPoints(w.pos, w.yaw, w.scale), { x: Math.sin(w.yaw) * w.speed, y: 0, z: Math.cos(w.yaw) * w.speed });
    }
    pushRagdoll(w.ragdoll!, hit.point, hit.dv, hit.radius ?? 0.5);
    if (hit.struck) this.report('struck', w, hit.struck);
    w.path = [];
    w.search = undefined;
    w.way = undefined;
    w.speed = 0;
    w.rise = 0;
    if (damage > 0 || onFeet) w.timer = TUNING.downSec + TUNING.downExtraSec * Math.min(1, damage / TUNING.maxCarDamage);
    if (killed) {
      this.die(w);
      return 'killed';
    }
    if (w.state !== 'dead') w.state = 'ragdoll';
    return 'down';
  }

  private die(w: Walker): void {
    w.health = 0;
    w.state = 'dead';
    w.goneAt = this.now;
    this.report('killed', w, 0);
    this.deaths.push({ id: w.id, byPlayer: w.hitByPlayer });
  }

  private report(type: CivilianEvent['type'], w: Walker, speed: number): void {
    this.events.push({ seq: ++this.eventSeq, type, id: w.id, pos: { ...w.pos }, speed, byPlayer: w.hitByPlayer });
    if (this.events.length > 32) this.events.shift();
  }

  /** One step of whatever a hit has put them through. Runs near and far alike, so nobody is left lying there. */
  private recover(w: Walker, dt: number, bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld): void {
    if (w.state === 'stumbling') {
      const k = w.timer / TUNING.stumbleSec;
      const x = w.pos.x + w.stumble.x * k * dt, z = w.pos.z + w.stumble.z * k * dt;
      const walkable = this.nav.nearestWalkable({ x, y: w.pos.y, z }, 0.36);
      const ground = world.groundAt(x, z, w.pos.y + 1);
      const y = this.nav.isWalkable(x, z) && walkable ? walkable.y : ground.y;
      // pushed off the kerb if need be, but never through a wall, off a ledge or into the water
      const wall = world.boxes.some((b) => bumps(b, x, y, z) && !bumps(b, w.pos.x, w.pos.y, w.pos.z));
      if (!ground.isWater && Math.abs(y - w.pos.y) < 0.3 && !wall) w.pos = { x, y, z };
      w.timer -= dt;
      if (w.timer > 0) return;
      if (w.way) w.state = 'returning';
      else if ((w.path.length || w.search) && this.nav.isWalkable(w.pos.x, w.pos.z)) w.state = w.path.length ? 'walking' : 'planning';
      else this.stand(w, w.pos, world);
      return;
    }
    if (w.state === 'returning') {
      this.walkBack(w, dt, bodies, cars, world);
      return;
    }
    const body = w.ragdoll!;
    if (w.state === 'gettingUp') {
      w.rise = Math.min(1, w.rise + dt / TUNING.riseSec);
      if (w.rise >= 1) this.stand(w, w.pos, world);
      return;
    }
    stepRagdoll(body, world, dt);
    if (!body.asleep || w.state === 'ragdoll') {
      const hips = hipCentre(body);
      w.pos = { x: hips.x, y: world.groundAt(hips.x, hips.z, hips.y).y, z: hips.z };
    }
    if (body.impact > THUD_SPEED && this.now - w.lastThud > 0.25) {
      w.lastThud = this.now;
      this.report('impact', w, body.impact);
    }
    if (w.state === 'ragdoll' && body.asleep) {
      if (body.inWater) this.die(w);
      else w.state = 'down';
    } else if (w.state === 'down') {
      if (!body.asleep) {
        w.state = 'ragdoll'; // what they lay on has gone
        return;
      }
      w.timer -= dt;
      if (w.timer > 0) return;
      if (w.timer < -PATIENCE_SEC) w.goneAt ??= this.now;
      const { x, y, z } = w.pos;
      if (world.cars.some((c) => {
        const dx = x - c.pos.x, dz = z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
        return Math.abs(dx * k - dz * s) < c.width / 2 + 0.35 && Math.abs(dx * s + dz * k) < c.length / 2 + 0.35 && Math.abs(c.pos.y - y) < 2;
      })) return;
      const room = this.roomToStand(w.pos, world);
      if (!room) {
        w.goneAt ??= this.now;
        return;
      }
      w.pos = room;
      const head = body.points[0], hips = hipCentre(body);
      w.faceUp = torsoForward(body).y > 0;
      // sitting up from the back they face their feet; pushing up from the front, the way their head points
      const sign = w.faceUp ? -1 : 1;
      w.yaw = Math.atan2((head.x - hips.x) * sign, (head.z - hips.z) * sign);
      w.rise = 0;
      w.state = 'gettingUp';
    }
  }

  /** Bodies go once nobody can see them, or fade if somebody always can. A new person takes each one's place. */
  private clearBodies(dt: number, seen: (p: Vec3) => boolean): void {
    for (const w of this.walkers) if (w.fading) w.fade = Math.max(0, w.fade - dt / TUNING.bodyFadeSec);
    const check = this.tick % CHECK_TICKS === 0;
    if (!check && !this.walkers.some((w) => w.fading && w.fade === 0)) return;
    const bodies = this.walkers.filter((w) => w.state === 'dead').sort((a, b) => a.goneAt! - b.goneAt!);
    // the ones already fading are on their way out
    let extra = bodies.filter((w) => !w.fading).length - TUNING.maxBodies;
    for (const w of bodies) {
      const age = this.now - w.goneAt!;
      if (age >= TUNING.bodyMaxSec) w.fading = true;
      if (!w.fading && (age >= TUNING.bodyMinSec || extra > 0) && !seen(w.pos) && this.replace(w, seen)) extra--;
    }
    // too many, all in plain sight: the oldest starts to fade
    if (extra > 0 && !bodies.some((w) => w.fading)) bodies[0].fading = true;
    for (const w of this.walkers) {
      if (w.goneAt === undefined) continue;
      if (w.state !== 'dead' && this.now - w.goneAt >= TUNING.bodyMaxSec) w.fading = true;
      if (w.fading ? w.fade === 0 : w.state !== 'dead' && !seen(w.pos)) this.replace(w, seen);
    }
  }

  private replace(w: Walker, seen: (p: Vec3) => boolean): boolean {
    for (let tries = 0; tries < 40; tries++) {
      const pos = this.newStart(this.hitRandom);
      if (seen(pos) || this.walkers.some((o) => distance(o.pos, pos) < 3)) continue;
      this.walkers[this.walkers.indexOf(w)] = makeWalker(this.nextId++, pos, 1.1 + this.hitRandom() * 0.6, 0);
      return true;
    }
    return false; // tried again at the next check
  }

  /** Over the cap, whoever has been tumbling longest settles where they lie. Never mid-air or on their feet. */
  private limitAwake(world: RagdollWorld): void {
    const awake = this.walkers.filter((w) => w.ragdoll && !w.ragdoll.asleep);
    if (awake.length <= TUNING.maxAwake) return;
    let extra = awake.length - TUNING.maxAwake;
    for (const { ragdoll } of awake.sort((a, b) => b.ragdoll!.awakeFor - a.ragdoll!.awakeFor)) {
      if (extra <= 0) return;
      const hips = hipCentre(ragdoll!);
      if (Math.max(hips.y, ragdoll!.points[0].y) > world.groundAt(hips.x, hips.z, hips.y).y + 0.35) continue;
      ragdoll!.asleep = true;
      for (const v of ragdoll!.vel) v.x = v.y = v.z = 0;
      extra--;
    }
  }

  /** Where someone lying at `pos` can stand: there, or within a step or two of it */
  private roomToStand(pos: Vec3, world: RagdollWorld): Vec3 | undefined {
    const near = world.boxes.filter((b) => bumps(b, pos.x, pos.y, pos.z, 1.5));
    const free = (p: Vec3) => !near.some((b) => bumps(b, p.x, p.y, p.z, 0.05));
    if (free(pos)) return pos;
    for (let d = 0.25; d <= 1.2; d += 0.25) for (let i = 0; i < 8; i++) {
      const x = pos.x + Math.sin((i * Math.PI) / 4) * d, z = pos.z + Math.cos((i * Math.PI) / 4) * d;
      const ground = world.groundAt(x, z, pos.y + 1);
      const spot = { x, y: ground.y, z };
      if (!ground.isWater && Math.abs(ground.y - pos.y) < 0.35 && free(spot)) return spot;
    }
    return undefined;
  }

  /** Back on their feet at `pos`: set off for the pavement */
  private stand(w: Walker, pos: Vec3, world: RagdollWorld): void {
    w.ragdoll = undefined;
    w.path = [];
    w.search = undefined;
    w.rise = 0;
    w.blocked = 0;
    w.way = this.onPavement(pos.x, pos.z, pos.y) && this.leadsOn(pos) ? { ...pos } : this.wayBack(pos, world, []);
    w.state = 'returning';
    if (!w.way) w.goneAt ??= this.now;
  }

  /** Is this part of the streets, rather than a cut-off scrap of pavement? Remembered per 4 m tile: asking is slow. */
  private leadsOn(p: Vec3): boolean {
    const tile = `${Math.round(p.x / 4)},${Math.round(p.z / 4)}`;
    let known = this.connected.get(tile);
    if (known === undefined) {
      known = [0, 1, 2].some(() => this.nav.randomReachablePoint(p, 12, 65, this.hitRandom));
      this.connected.set(tile, known);
    }
    return known;
  }

  /** With a height, pavement a storey overhead doesn't count: someone in a tunnel under it isn't on it */
  onPavement(x: number, z: number, y?: number): boolean {
    return this.nav.isWalkable(x, z) && this.nav.crossingAt(x, z) === null &&
      (y === undefined || (this.nav.nearestWalkable({ x, y, z }, 0.36)?.y ?? y) - y < 3);
  }

  /** The nearest pavement in a straight clear line, out of 16 directions: no walls, water, drops or `avoid` on the way */
  private wayBack(from: Vec3, world: RagdollWorld, avoid: readonly { pos: Vec3; radius: number }[]): Vec3 | undefined {
    const range = TUNING.returnRange + 1;
    const boxes = world.boxes.filter((b) => b.minX < from.x + range && b.maxX > from.x - range && b.minZ < from.z + range && b.maxZ > from.z - range)
      .map((b) => ({ b, radius: bumps(b, from.x, from.y, from.z) ? 0.05 : 0.25 })); // already against this one
    const ways = Array.from({ length: 16 }, (_, i) => ({ x: Math.sin((i * Math.PI) / 8), z: Math.cos((i * Math.PI) / 8), y: from.y, open: true }));
    for (let d = 0.25; d <= TUNING.returnRange; d += 0.25) {
      for (const way of ways) {
        if (!way.open) continue;
        const x = from.x + way.x * d, z = from.z + way.z * d;
        const ground = world.groundAt(x, z, way.y + 1);
        const last = { x: x - way.x * 0.25, y: way.y, z: z - way.z * 0.25 };
        if (ground.isWater || Math.abs(ground.y - way.y) > 0.35 || avoid.some((a) => closer(last, a.pos, { x, y: way.y, z }, a.radius)) || boxes.some(({ b, radius }) => bumps(b, x, ground.y, z, radius))) {
          way.open = false;
          continue;
        }
        way.y = ground.y;
        if (!this.onPavement(x, z, way.y)) continue;
        const goal = this.nav.nearestWalkable({ x, y: way.y, z }, 0.36);
        if (goal && this.leadsOn(goal)) return goal;
      }
    }
    return undefined;
  }

  private walkBack(w: Walker, dt: number, bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld): void {
    w.speed = 0;
    if (!w.way || w.blocked >= BLOCKED_SEC) {
      // look for a way round whatever is standing there
      w.way = this.wayBack(w.pos, world, [...cars.filter((c) => Math.hypot(c.vel.x, c.vel.z) < 0.5), ...bodies.map((pos) => ({ pos, radius: 0.7 }))]) ?? w.way;
      w.blocked = 0;
    }
    if (!w.way) {
      w.goneAt ??= this.now; // as when they first stood up with nowhere to go
      w.blocked += dt;
      return;
    }
    const goal = w.way, left = distance(w.pos, goal);
    const stride = Math.min(left, this.paceOf(w) * dt);
    if (left > 0.02) {
      const yaw = Math.atan2(goal.x - w.pos.x, goal.z - w.pos.z);
      const x = w.pos.x + Math.sin(yaw) * stride, z = w.pos.z + Math.cos(yaw) * stride;
      const q = { x, y: w.pos.y, z };
      w.yaw = yaw;
      if (carComing(w.pos, q, this.moving) || intoStanding(w.pos, q, this.standing) || bodies.some((b) => closer(w.pos, b, q, 0.6))) {
        w.blocked += dt;
        return;
      }
      w.blocked = 0;
      w.pos = { x, y: world.groundAt(x, z, w.pos.y + 1).y, z };
      w.speed = stride / dt;
      return;
    }
    const spot = this.nav.nearestWalkable(w.pos, 0.36);
    w.pos = { ...w.pos, y: spot?.y ?? w.pos.y };
    Object.assign(w, { state: 'idle', way: undefined, goneAt: w.fading ? w.goneAt : undefined, pause: 0.3, stalled: 0, waiting: 0, pending: 0, anchor: w.pos, trail: [w.pos] });
  }

  private paceOf(w: Walker): number {
    if (w.fleeSec > 0 && w.health >= TUNING.limpHealth) return HOLD_UP.fleePace;
    if (w.call && w.health >= TUNING.limpHealth) return 3.2;
    return w.health < TUNING.limpHealth ? w.pace * TUNING.limpPace : w.pace;
  }

  private see(cars: TrafficBody[]): void {
    const stands = (c: TrafficBody) => c.vehicle && Math.hypot(c.vel.x, c.vel.z) < 0.3;
    this.standing = cars.filter(stands);
    this.moving = cars.filter((c) => !stands(c));
  }

  /** Somewhere to stroll to, 3 to 12 m off. Asking the navigation for so near a point means a search of the whole town. */
  private closeBy(p: Vec3): Vec3 | null {
    for (let i = 0; i < 30; i++) {
      const angle = this.random() * Math.PI * 2, d = 3 + this.random() * 9;
      const x = p.x + Math.sin(angle) * d, z = p.z + Math.cos(angle) * d;
      if (this.nav.isWalkable(x, z) && this.nav.crossingAt(x, z) === null) return { x, y: p.y, z };
    }
    return null;
  }

  /** A path round the cars standing near, and not over the crossing `shunned` */
  private route(from: Vec3, to: Vec3, shunned?: Crosswalk): ReturnType<NavProvider['requestPath']> {
    const blocked = new Set<number>();
    for (const car of this.standing) {
      if (Math.abs(car.pos.y - from.y) > 2 || distance(car.pos, from) > 80) continue;
      const reach = car.radius + 0.5;
      for (let dx = -reach; dx <= reach; dx += 0.5) for (let dz = -reach; dz <= reach; dz += 0.5) {
        const x = Math.floor((car.pos.x + dx) * 2) / 2 + 0.25, z = Math.floor((car.pos.z + dz) * 2) / 2 + 0.25; // cell centres
        if (insideCar(car, x, z, 0.5) > 0) blocked.add(this.nav.cellAt(x, z));
      }
    }
    if (shunned) {
      const { x0, x1, z0, z1 } = shunned.strip;
      for (let x = x0; x <= x1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) blocked.add(this.nav.cellAt(x, z));
    }
    return this.nav.requestPath(from, to, blocked);
  }

  // Run one bounded search slice per tick. A long trip never monopolizes the queue.
  private plan() {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[this.cursor++ % this.walkers.length];
      if ((w.pause > 0 && !w.call) || w.path.length || HIT_STATES.has(w.state) || w.state === 'heldUp') continue;
      if (this.following && (w.ownUntil ?? 0) <= this.now) continue; // the crowd's owner says where they go
      if (!w.search) {
        const goal = w.shutIn ? this.closeBy(w.pos) : this.nav.randomReachablePoint(w.pos, 12, 65, this.random);
        if (!goal) { w.pause = 1; w.shutIn = false; continue; }
        w.search = this.route(w.pos, goal, w.shunned);
        w.shunned = undefined;
        w.state = 'planning';
      }
      const result = w.search.next();
      if (result.done) {
        w.search = undefined;
        w.path = result.value ?? [];
        w.shutIn = !result.value;
        if (w.shutIn) w.pause = 0.5;
        // The first point is the current cell centre. Returning to it
        // after a sidestep can pin a pair of neighbours together.
        if (w.path.length > 1 && distance(w.pos, w.path[0]) < 0.36) w.path.shift();
        w.state = w.path.length ? 'walking' : 'idle';
      }
      return;
    }
  }

  /**
   * The crowd as its owner tells it (#663): the same people, in the same order. Whoever is new is added where they are,
   * and whoever the owner no longer has is gone.
   */
  follow(list: readonly Followed[], age: number): void {
    this.following = true;
    const old = new Map(this.walkers.map((w) => [w.id, w]));
    this.walkers.length = 0;
    for (const f of list) {
      let w = old.get(f.id);
      if (!w) {
        w = makeWalker(f.id, f.pos, 1.3, 0);
        this.nextId = Math.max(this.nextId, f.id + 1);
      }
      if (!w.told) w.pos = { ...f.pos }; // first word of them: no sliding in from where this game had them
      // timed by the owner's clock: two words can arrive together
      const was = w.told, since = was ? age - was.age : 0;
      // a body thrown or carried along keeps going between words, as walkers do
      const hips = (q: Vec3[]) => ({ x: (q[9].x + q[10].x) / 2, y: (q[9].y + q[10].y) / 2, z: (q[9].z + q[10].z) / 2 });
      const [h0, h1] = was?.points && f.points ? [hips(was.points), hips(f.points)] : [];
      const vel = h0 && h1 && since > 0.02 ? clampSpeed({ x: (h1.x - h0.x) / since, y: (h1.y - h0.y) / since, z: (h1.z - h0.z) / since }, 30) : undefined;
      // a friend has robbed or downed whoever this player is holding up
      if (w.state === 'heldUp' && ((f.robbed && !w.robbed) || HIT_STATES.has(f.state))) w.ownUntil = undefined;
      w.told = { ...f, pos: { ...f.pos }, at: this.now, age, vel };
      this.walkers.push(w);
    }
  }

  /** What happened to them in the owner's game, to be heard here (by nobody's hand in this game) */
  hearEvents(list: readonly Omit<CivilianEvent, 'seq' | 'byPlayer'>[]): void {
    for (const e of list) {
      const w = this.walkers.find((p) => p.id === e.id);
      if (!w || (w.ownUntil ?? 0) > this.now) continue; // this game made its own sound for it
      this.events.push({ ...e, pos: { ...e.pos }, seq: ++this.eventSeq, byPlayer: false });
      if (this.events.length > 32) this.events.shift();
    }
  }

  /**
   * Following: everyone moves toward where the owner last had them. Someone this game's player has just hit or held
   * up does what this game says until the owner's word catches up.
   */
  stepFollowing(dt: number, observers: Vec3[], bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld = this.bareWorld): void {
    this.see(cars);
    this.plan();
    this.tick++;
    this.now += dt;
    for (const w of this.walkers) {
      w.near = observers.some((p) => distance(p, w.pos) <= TUNING.sightRange);
      if ((w.ownUntil ?? 0) > this.now) {
        if (HIT_STATES.has(w.state)) this.recover(w, dt, bodies, cars, world);
        else if (w.state !== 'heldUp' && w.path.length) this.move(w, dt, bodies, cars);
        continue;
      }
      const f = w.told;
      if (!f) continue;
      Object.assign(w, { state: f.state, health: f.health, fade: f.fade, fading: f.fade < 1, robbed: f.robbed || undefined,
        indoors: f.indoors || undefined, faceUp: f.faceUp, rise: f.rise, speed: f.speed, path: [], search: undefined });
      const k = Math.min(1, dt * 10);
      // Each step they move as fast as the owner last had them going, and close in on where that puts them by now
      if (!f.points) w.ragdoll = undefined;
      const late = Math.min(this.now - f.at, 0.25), going = late < 0.25 ? dt : 0;
      const v = f.vel ?? (f.points ? { x: 0, y: 0, z: 0 } : { x: Math.sin(f.yaw) * f.speed, y: 0, z: Math.cos(f.yaw) * f.speed });
      const lead = (q: Vec3, to: Vec3, vy = 0): Vec3 => ({
        x: q.x + v.x * going + (to.x + v.x * late - q.x - v.x * going) * k,
        y: q.y + vy * going + (to.y + vy * late - q.y - vy * going) * k,
        z: q.z + v.z * going + (to.z + v.z * late - q.z - v.z * going) * k,
      });
      if (f.points) {
        if (!w.ragdoll) w.ragdoll = makeRagdoll(standingPoints(w.pos, w.yaw, w.scale), { x: 0, y: 0, z: 0 });
        const r = w.ragdoll;
        r.prev = r.points.map((q) => ({ ...q }));
        // falling, but never through the ground they will land on
        r.points = r.points.map((q, i) => {
          const p = lead(q, f.points![i], v.y);
          return { ...p, y: Math.max(p.y, Math.min(f.points![i].y, f.pos.y + 0.05)) };
        });
        r.asleep = f.state === 'down' || f.state === 'dead';
      }
      w.pos = distance(w.pos, f.pos) > SNAP_M || Math.abs(w.pos.y - f.pos.y) > SNAP_M
        ? { x: f.pos.x + v.x * late, y: f.pos.y, z: f.pos.z + v.z * late } : lead(w.pos, f.pos);
      let turn = f.yaw - w.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      w.yaw += turn * k;
    }
  }

  /**
   * The crowd's owner has gone (#663): this game runs them from where they are now. Each one starts afresh on their own
   * feet, or carries on lying, getting up or being dead.
   */
  takeOver(): void {
    this.following = false;
    for (const w of this.walkers) {
      Object.assign(w, { anchor: { ...w.pos }, trail: [{ ...w.pos }], path: [], search: undefined, pending: 0, waiting: 0, stalled: 0,
        closest: undefined, told: undefined, ownUntil: undefined, cover: 0, threat: undefined, way: undefined, blocked: 0 });
      if (w.ragdoll) {
        w.ragdoll.vel = w.ragdoll.points.map(() => ({ x: 0, y: 0, z: 0 }));
        w.ragdoll.prev = w.ragdoll.points.map((q) => ({ ...q }));
      }
      // lying down needs a body to lie in: one that fell from standing, should the owner not have said how they lay
      if (!w.ragdoll && (w.state === 'ragdoll' || w.state === 'down' || w.state === 'dead')) w.ragdoll = makeRagdoll(standingPoints(w.pos, w.yaw, w.scale), { x: 0, y: 0, z: 0 });
      if (w.state === 'dead' || w.fading) w.goneAt ??= this.now;
      if (w.state === 'dead') continue;
      if (w.state === 'ragdoll' || w.state === 'down') w.timer = TUNING.downSec;
      else if (w.state === 'gettingUp' && !w.ragdoll) w.state = 'returning';
      else if (w.state === 'stumbling') Object.assign(w, { timer: 0.01, stumble: { x: 0, y: 0, z: 0 } });
      else if (w.state !== 'returning' && w.state !== 'gettingUp') {
        // drawn a little off the pavement between two words: from there no step leads anywhere
        const at = this.nav.isWalkable(w.pos.x, w.pos.z) ? w.pos : this.nav.nearestWalkable(w.pos, 1) ?? w.pos;
        Object.assign(w, { state: 'idle', speed: 0, pause: this.hitRandom(), pos: { ...at }, anchor: { ...at }, trail: [{ ...at }] });
      }
    }
  }

  step(dt: number, observers: Vec3[], bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld = this.bareWorld,
    seen: (p: Vec3) => boolean = (p) => observers.some((o) => distance(o, p) <= TUNING.sightRange)) {
    this.see(cars);
    this.plan();
    this.tick++;
    this.now += dt;
    for (const w of this.walkers) {
      const near = observers.some((p) => distance(p, w.pos) <= TUNING.sightRange);
      if (near && !w.near) w.pending = 0;
      w.near = near;
      if (HIT_STATES.has(w.state)) {
        this.recover(w, dt, bodies, cars, world);
        continue;
      }
      if (w.state === 'heldUp') {
        // hands up and still: no phone call while a gun is on them
        w.speed = 0;
        w.pending = 0;
        w.call = undefined;
        if ((w.cover -= dt) <= 0) this.flee(w, w.threat ?? w.pos);
        continue;
      }
      if (w.fleeSec > 0) w.fleeSec = Math.max(0, w.fleeSec - dt);
      // Finish crossing before stopping to make the call.
      if (w.call?.run === 0 && !this.nav.crossingAt(w.pos.x, w.pos.z)) {
        w.speed = 0;
        w.pending = 0;
        continue;
      }
      if (w.glance > 0 && !w.call && w.fleeSec <= 0) {
        w.glance -= dt;
        w.speed = w.pending = 0;
        continue;
      }
      if (w.pause > 0) w.pause -= dt;
      if (!w.path.length) { w.speed = 0; continue; }
      w.pending += dt;
      if (!w.near && (this.tick + w.id) % 12) continue;
      // Keep each far update shorter than a grid cell, even while hurrying.
      while (w.pending > 1e-6 && w.path.length) {
        const slice = Math.min(w.pending, w.near ? dt : 0.1);
        this.move(w, slice, bodies, cars);
        w.pending -= slice;
      }
      w.pending = 0;
    }
    this.limitAwake(world);
    this.clearBodies(dt, seen);
  }

  /** Open ground at pavement height, for callers that have no city around them */
  private readonly bareWorld: RagdollWorld = {
    groundAt: (x, z, y) => ({ y: this.nav.nearestWalkable({ x, y, z }, 0.36)?.y ?? 0, isWater: false }),
    boxes: [],
    cars: [],
  };

  private move(w: Walker, dt: number, bodies: Vec3[], cars: TrafficBody[]) {
    const p = w.pos;
    while (w.path.length && distance(p, w.path[0]) < 0.04) w.path.shift();
    if (!w.path.length) {
      w.state = 'idle';
      w.speed = 0;
      w.pause = 0.4 + this.random() * 1.6;
      return;
    }
    const goal = w.path[0], remaining = distance(p, goal);
    // Two people can sidestep each other for ever without standing still: one that gets no nearer goes somewhere else
    if (w.closest?.to !== goal || remaining < w.closest.gap - 0.3) w.closest = { to: goal, gap: remaining, sec: 0 };
    else if (w.state !== 'waiting' && (w.closest.sec += dt) > 3) {
      Object.assign(w, { path: [], closest: undefined, state: 'idle', speed: 0, stalled: 0, pause: this.random() });
      return;
    }
    let heading = Math.atan2(goal.x - p.x, goal.z - p.z);
    const crossing = this.nav.crossingAt(p.x, p.z);
    // Pick a passing line before contact. Keep opposite directions on opposite
    // sides of a narrow crossing and stay on that line until past the obstacle.
    if (crossing) {
      const { strip, from, to } = this.crossings[crossing - 1];
      const alongZ = from.x === to.x;
      const axis = alongZ ? 'z' : 'x', lateral = alongZ ? 'x' : 'z';
      const sign = Math.sign(goal[axis] - p[axis]);
      const ahead = (q: Vec3) => Math.abs(q.y - p.y) < 2 &&
        Math.abs(q[lateral] - p[lateral]) < 1.1 && (q[axis] - p[axis]) * sign > -0.4 &&
        (q[axis] - p[axis]) * sign < 2.5;
      const body = bodies.find(ahead);
      const other = this.walkers.find((o) => o !== w && ahead(o.pos));
      if (sign && (body || other)) {
        const mid = (strip[`${lateral}0`] + strip[`${lateral}1`]) / 2;
        const lane = body ? (body[lateral] >= mid ? -0.8 : 0.8) : sign * 0.57;
        const shift = mid + lane - p[lateral];
        heading = alongZ ? Math.atan2(shift, 0.45 * sign) : Math.atan2(0.45 * sign, shift);
      }
    }
    const pace = this.paceOf(w) * (crossing ? 1.35 : 1);
    const stride = Math.min(remaining, pace * dt);
    w.speed = 0;
    for (const turn of [0, 1.1, -1.1, Math.PI / 2, -Math.PI / 2, 2, -2]) {
      const yaw = heading + turn;
      const x = p.x + Math.sin(yaw) * stride, z = p.z + Math.cos(yaw) * stride;
      if (!this.nav.isWalkable(x, z) || !this.nav.isWalkable(x, p.z) || !this.nav.isWalkable(p.x, z)) continue;
      const next = this.nav.crossingAt(x, z);
      // Navigation cells extend onto the kerb. A car can pull away between
      // entering that apron and reaching the road, especially on distant ticks.
      // Recheck at the paint edge without stopping walkers already on the road.
      const strip = next && this.crossings[next - 1].strip;
      const entering = strip && x >= strip.x0 && x <= strip.x1 && z >= strip.z0 && z <= strip.z1 &&
        (p.x < strip.x0 || p.x > strip.x1 || p.z < strip.z0 || p.z > strip.z1);
      if (next && (next !== crossing || entering) && crossingBusy(this.crossings[next - 1], cars, p.y)) {
        w.state = 'waiting';
        w.waiting += dt;
        if (w.waiting > 4) {
          w.waiting = 0;
          w.shunned = this.crossings[next - 1];
          w.path = [];
          w.state = 'idle';
        }
        return;
      }
      const q = { x, z, y: p.y };
      if (w.near && bodies.some((b) => closer(p, b, q, 0.85))) continue;
      if (!crossing && carComing(p, q, this.moving, w.near)) continue;
      if (intoStanding(p, q, this.standing)) {
        if (this.now - w.rerouted < REROUTE_SEC) continue;
        // parked there since they set out: the same trip, round it
        Object.assign(w, { rerouted: this.now, search: this.route(p, w.path[w.path.length - 1]), path: [], state: 'planning', stalled: 0 });
        return;
      }
      if (this.walkers.some((other) => other !== w && Math.abs(other.pos.x - x) < 0.75 &&
          Math.abs(other.pos.z - z) < 0.75 && closer(p, other.pos, q, 0.75))) continue;
      const height = this.nav.nearestWalkable(q, 0.36);
      if (!height || Math.abs(height.y - p.y) > 0.3) continue;
      w.pos = { x, z, y: height.y };
      w.waiting = 0;
      w.speed = stride / dt;
      w.yaw = yaw;
      w.state = 'walking';
      break;
    }
    // Count displacement, not attempts: alternating sidesteps can otherwise
    // keep a blocked route alive indefinitely.
    if (distance(w.anchor, w.pos) > 0.65) {
      if (!crossing) {
        w.trail.push(w.anchor);
        if (w.trail.length > 6) w.trail.shift();
      } else w.trail.length = 0;
      w.anchor = w.pos;
      w.stalled = 0;
    } else w.stalled += dt;
    if (w.stalled > 1.4) {
      // Back out along known pavement in single-file gaps before replanning.
      w.path = crossing ? [] : w.trail.splice(0).reverse();
      w.stalled = 0;
      w.state = w.path.length ? 'walking' : 'idle';
    }
  }
}

export function createPopulation(data: Bake, crossings: Crosswalk[], count = 50) {
  const nav = gridProvider(data);
  const random = rng(251), starts: Vec3[] = [];
  const sizes = new Map<number, number>();
  for (const [, n, region] of data.runs) sizes.set(region, (sizes.get(region) ?? 0) + n);
  const runs = data.runs.filter(([, , region, crossing]) => !crossing && sizes.get(region)! >= 1000);
  if (!runs.length) throw new Error('No connected sidewalks for pedestrians');
  const pick = (random: () => number) => {
    const [id, length, , , , cm] = runs[Math.floor(random() * runs.length)];
    return centre(data.width, id + Math.floor(random() * length), cm);
  };
  for (let tries = 0; starts.length < count && tries < count * 100; tries++) {
    const p = pick(random);
    if (starts.every((s) => distance(p, s) > 3)) starts.push(p);
  }
  if (starts.length !== count) throw new Error('Insufficient sidewalk space for pedestrian population');
  return new PedestrianPopulation(nav, crossings, starts, pick);
}

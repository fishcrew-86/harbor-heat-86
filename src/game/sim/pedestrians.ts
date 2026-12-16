import { rng, type Crosswalk } from '../data/streetLayout';
import { CIVILIAN_TUNING as TUNING } from '../data/civilianConfig';
import type { Vec3 } from '../data/types';
import type { SolidBox } from './math';
import { hipCentre, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, torsoForward, type Ragdoll, type RagdollWorld } from './ragdoll';
import { centre, gridProvider, type Bake, type NavProvider } from './pedestrianNav';

export interface TrafficBody {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  reserved?: Crosswalk;
}

/** The second line is what a hit puts people through (#335) */
export type CivilianState = 'idle' | 'planning' | 'walking' | 'waiting'
  | 'stumbling' | 'ragdoll' | 'down' | 'gettingUp' | 'returning' | 'dead';

export interface Pedestrian {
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
}

export interface CivilianEvent {
  seq: number;
  type: 'impact' | 'killed';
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
  path: Vec3[];
  search?: ReturnType<NavProvider['requestPath']>;
  pending: number;
  waiting: number;
  /** When each source last hurt them */
  hurtAt: Map<string, number>;
  /** Seconds left of the current stumble or lying still */
  timer: number;
  stumble: Vec3;
  /** Where they are walking back to */
  way?: Vec3;
  hitByPlayer: boolean;
  lastThud: number;
  /** Cannot get back to the streets: replace them once out of sight */
  retire: boolean;
  diedAt: number;
  /** A body going although someone can see it */
  fading: boolean;
}

const HIT_STATES: ReadonlySet<CivilianState> = new Set(['stumbling', 'ragdoll', 'down', 'gettingUp', 'returning', 'dead']);
const THUD_SPEED = 2; // m/s: softer contacts make no sound
const CHECK_TICKS = 30; // how often bodies look for a chance to go unseen

/** A new person at their starting place */
function makeWalker(id: number, pos: Vec3, pace: number, pause: number): Walker {
  return {
    id, pos: { ...pos }, anchor: pos, trail: [pos], yaw: 0, speed: 0, near: false, state: 'idle',
    pace, pause, stalled: 0, path: [], pending: 0, waiting: 0,
    health: TUNING.health, scale: 0.94 + (id * 7 % 13) / 100, rise: 0, faceUp: false, fade: 1,
    hurtAt: new Map(), timer: 0, stumble: { x: 0, y: 0, z: 0 }, hitByPlayer: false, lastThud: -1, retire: false, diedAt: 0, fading: false,
  };
}

/** A standing person (0.25 m around, knee to head) against a wall or prop */
function bumps(b: SolidBox, x: number, y: number, z: number, radius = 0.25): boolean {
  return y + 1.7 > b.minY && y + 0.42 < b.maxY && x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Would going from p to q bring someone within `radius` of b, and nearer than they are now? */
const closer = (p: Vec3, b: Vec3, q: Vec3, radius: number) => Math.abs(b.y - p.y) < 2 &&
  distance(b, q) < radius && distance(b, q) < distance(b, p);

/** ...or of a car, where it is or (when `ahead`) anywhere it will pass in the next second */
const carComing = (p: Vec3, q: Vec3, cars: TrafficBody[], ahead = true) => cars.some((car) => {
  if (closer(p, car.pos, q, car.radius)) return true;
  if (!ahead || Math.abs(car.pos.y - p.y) > 2) return false;
  const { x: vx, z: vz } = car.vel;
  const t = ((p.x - car.pos.x) * vx + (p.z - car.pos.z) * vz) / (vx * vx + vz * vz || 1);
  return t > 0 && t <= 1 && closer(p, { x: car.pos.x + vx * t, z: car.pos.z + vz * t, y: car.pos.y }, q, car.radius);
});

// Swept vehicle footprint against the entire crossing, including approaching traffic.
export function crossingBusy(crossing: Crosswalk, cars: TrafficBody[], y: number) {
  const { strip } = crossing;
  return cars.some(({ pos, vel, radius, reserved }) => {
    if (Math.abs(pos.y - y) > 2.5) return false;
    if (reserved === crossing) return true;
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
  private tick = 0;
  private cursor = 0;
  /** Separate from `random`, so people nobody has hit walk exactly as they would anyway */
  private readonly hitRandom = rng(1216);
  private now = 0;
  private eventSeq = 0;
  /** The newest impacts and deaths */
  readonly events: CivilianEvent[] = [];
  get people(): readonly Pedestrian[] { return this.walkers; }

  private nextId: number;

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
    Object.assign(w, { pos: { ...pos }, anchor: { ...pos }, trail: [{ ...pos }], path: [], search: undefined, speed: 0, pause: pauseSec, state: 'idle', near: true });
  }

  /** Every blow to a civilian comes through here: cars, and later shots, shoves and debris */
  hit(id: number, hit: CivilianHit): 'ignored' | 'stumbled' | 'down' | 'killed' {
    const w = this.walkers.find((p) => p.id === id);
    if (!w || !w.near) return 'ignored';
    const fresh = this.now - (w.hurtAt.get(hit.sourceId) ?? -Infinity) >= TUNING.hitCooldownSec;
    const damage = fresh && w.state !== 'dead' ? Math.max(0, hit.damage) : 0;
    if (damage > 0) {
      w.hurtAt.set(hit.sourceId, this.now);
      w.health = Math.max(0, w.health - damage);
      w.hitByPlayer = hit.byPlayer;
    }
    const killed = w.health <= 0 && w.state !== 'dead';
    const onFeet = !w.ragdoll;
    if (onFeet && !hit.knockdown && !killed) {
      w.state = 'stumbling';
      w.timer = TUNING.stumbleSec;
      w.stumble = { ...hit.dv };
      w.speed = 0;
      return 'stumbled';
    }
    if (onFeet) {
      w.ragdoll = makeRagdoll(standingPoints(w.pos, w.yaw, w.scale), { x: Math.sin(w.yaw) * w.speed, y: 0, z: Math.cos(w.yaw) * w.speed });
    }
    pushRagdoll(w.ragdoll!, hit.point, hit.dv, 0.5);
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
    w.diedAt = this.now;
    this.report('killed', w, 0);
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
      if (this.nav.isWalkable(x, z) && walkable && Math.abs(walkable.y - w.pos.y) < 0.3) w.pos = { x, y: walkable.y, z };
      w.timer -= dt;
      if (w.timer > 0) return;
      if (w.way) w.state = 'returning';
      else w.state = w.path.length ? 'walking' : 'idle';
      return;
    }
    if (w.state === 'returning') {
      this.walkBack(w, dt, bodies, cars, world);
      return;
    }
    const body = w.ragdoll!;
    if (w.state === 'gettingUp') {
      w.rise = Math.min(1, w.rise + dt / TUNING.riseSec);
      if (w.rise >= 1) this.stand(w, world);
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
      w.timer -= dt;
      if (w.timer > 0) return;
      const { x, y, z } = w.pos;
      if (world.cars.some((c) => {
        const dx = x - c.pos.x, dz = z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
        return Math.abs(dx * k - dz * s) < c.width / 2 + 0.35 && Math.abs(dx * s + dz * k) < c.length / 2 + 0.35 && Math.abs(c.pos.y - y) < 2;
      })) return;
      if (world.boxes.some((b) => bumps(b, x, y, z, 0.05))) {
        w.retire = true; // nowhere to stand up
        return;
      }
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
    const bodies = this.walkers.filter((w) => w.state === 'dead').sort((a, b) => a.diedAt - b.diedAt);
    // the ones already fading are on their way out
    let extra = bodies.filter((w) => !w.fading).length - TUNING.maxBodies;
    for (const w of bodies) {
      const age = this.now - w.diedAt;
      if (age >= TUNING.bodyMaxSec) w.fading = true;
      if (w.fading) {
        if (w.fade === 0) this.replace(w, seen);
      } else if ((age >= TUNING.bodyMinSec || extra > 0) && !seen(w.pos) && this.replace(w, seen)) extra--;
    }
    // too many, all in plain sight: the oldest starts to fade
    if (extra > 0 && !bodies.some((w) => w.fading)) bodies[0].fading = true;
    for (const w of this.walkers) if (w.retire && !seen(w.pos)) this.replace(w, seen);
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

  private stand(w: Walker, world: RagdollWorld): void {
    w.ragdoll = undefined;
    w.rise = 0;
    w.way = this.onPavement(w.pos.x, w.pos.z) ? { ...w.pos } : this.wayBack(w.pos, world);
    if (w.way) {
      w.state = 'returning';
      return;
    }
    w.state = 'idle';
    w.retire = true;
    w.pause = Infinity;
  }

  private onPavement(x: number, z: number): boolean {
    return this.nav.isWalkable(x, z) && this.nav.crossingAt(x, z) === null;
  }

  /** The nearest pavement in a straight clear line, out of 16 directions: no walls, water or drops on the way */
  private wayBack(from: Vec3, world: RagdollWorld): Vec3 | undefined {
    const range = TUNING.returnRange + 1;
    const boxes = world.boxes.filter((b) => b.minX < from.x + range && b.maxX > from.x - range && b.minZ < from.z + range && b.maxZ > from.z - range)
      .map((b) => ({ b, radius: bumps(b, from.x, from.y, from.z) ? 0.05 : 0.25 })); // already against this one
    const ways = Array.from({ length: 16 }, (_, i) => ({ x: Math.sin((i * Math.PI) / 8), z: Math.cos((i * Math.PI) / 8), y: from.y, open: true }));
    for (let d = 0.25; d <= TUNING.returnRange; d += 0.25) {
      for (const way of ways) {
        if (!way.open) continue;
        const x = from.x + way.x * d, z = from.z + way.z * d;
        const ground = world.groundAt(x, z, way.y + 1);
        if (ground.isWater || Math.abs(ground.y - way.y) > 0.35 || boxes.some(({ b, radius }) => bumps(b, x, ground.y, z, radius))) {
          way.open = false;
          continue;
        }
        way.y = ground.y;
        if (!this.onPavement(x, z)) continue;
        const goal = this.nav.nearestWalkable({ x, y: way.y, z }, 0.36);
        // not a cut-off scrap of pavement: they must be able to walk on from there
        if (goal && [0, 1, 2].some(() => this.nav.randomReachablePoint(goal, 12, 65, this.hitRandom))) return goal;
      }
    }
    return undefined;
  }

  private walkBack(w: Walker, dt: number, bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld): void {
    const goal = w.way!, left = distance(w.pos, goal);
    const stride = Math.min(left, this.paceOf(w) * dt);
    w.speed = 0;
    if (left > 0.02) {
      const yaw = Math.atan2(goal.x - w.pos.x, goal.z - w.pos.z);
      const x = w.pos.x + Math.sin(yaw) * stride, z = w.pos.z + Math.cos(yaw) * stride;
      const q = { x, y: w.pos.y, z };
      w.yaw = yaw;
      if (carComing(w.pos, q, cars) || bodies.some((b) => closer(w.pos, b, q, 0.6))) return;
      w.pos = { x, y: world.groundAt(x, z, w.pos.y + 1).y, z };
      w.speed = stride / dt;
      return;
    }
    const spot = this.nav.nearestWalkable(w.pos, 0.36);
    w.pos = { ...w.pos, y: spot?.y ?? w.pos.y };
    Object.assign(w, { state: 'idle', way: undefined, pause: 0.3, stalled: 0, waiting: 0, pending: 0, anchor: w.pos, trail: [w.pos] });
  }

  private paceOf(w: Walker): number {
    return w.health < TUNING.limpHealth ? w.pace * TUNING.limpPace : w.pace;
  }

  // Run one bounded search slice per tick. A long trip never monopolizes the queue.
  private plan() {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[this.cursor++ % this.walkers.length];
      if (w.pause > 0 || w.path.length || HIT_STATES.has(w.state)) continue;
      if (!w.search) {
        const goal = this.nav.randomReachablePoint(w.pos, 12, 65, this.random);
        if (!goal) { w.pause = 1; continue; }
        w.search = this.nav.requestPath(w.pos, goal);
        w.state = 'planning';
      }
      const result = w.search.next();
      if (result.done) {
        w.search = undefined;
        w.path = result.value ?? [];
        // The first point is the current cell centre. Returning to it
        // after a sidestep can pin a pair of neighbours together.
        if (w.path.length > 1 && distance(w.pos, w.path[0]) < 0.36) w.path.shift();
        w.state = w.path.length ? 'walking' : 'idle';
      }
      return;
    }
  }

  step(dt: number, observers: Vec3[], bodies: Vec3[], cars: TrafficBody[], world: RagdollWorld = this.bareWorld,
    seen: (p: Vec3) => boolean = (p) => observers.some((o) => distance(o, p) <= TUNING.sightRange)) {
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
      if (next && next !== crossing && crossingBusy(this.crossings[next - 1], cars, p.y)) {
        w.state = 'waiting';
        w.waiting += dt;
        if (w.waiting > 4) {
          w.waiting = 0;
          w.path = [];
          w.state = 'idle';
        }
        return;
      }
      const q = { x, z, y: p.y };
      if (w.near && bodies.some((b) => closer(p, b, q, 0.85))) continue;
      if (!crossing && carComing(p, q, cars, w.near)) continue;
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

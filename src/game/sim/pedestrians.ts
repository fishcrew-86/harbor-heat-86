import { rng, type Crosswalk } from '../data/streetLayout';
import type { Vec3 } from '../data/types';
import { centre, gridProvider, type Bake, type NavProvider } from './pedestrianNav';

export interface TrafficBody {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  reserved?: Crosswalk;
  vehicle?: { yaw: number; width: number };
}

export interface Pedestrian {
  id: number;
  pos: Vec3;
  yaw: number;
  speed: number;
  near: boolean;
  state: 'idle' | 'planning' | 'walking' | 'waiting';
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
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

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
  get people(): readonly Pedestrian[] { return this.walkers; }

  constructor(private nav: NavProvider, private crossings: Crosswalk[], starts: Vec3[]) {
    starts.forEach((pos, id) => this.walkers.push({
      id, pos: { ...pos }, anchor: pos, trail: [pos], yaw: 0, speed: 0, near: false, state: 'idle',
      pace: 1.1 + this.random() * 0.6, pause: id / 60, stalled: 0, path: [], pending: 0, waiting: 0,
    }));
  }

  // Run one bounded search slice per tick. A long trip never monopolizes the queue.
  private plan() {
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[this.cursor++ % this.walkers.length];
      if (w.pause > 0 || w.path.length) continue;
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

  step(dt: number, observers: Vec3[], bodies: Vec3[], cars: TrafficBody[]) {
    this.plan();
    this.tick++;
    for (const w of this.walkers) {
      const near = observers.some((p) => distance(p, w.pos) <= 150);
      if (near && !w.near) w.pending = 0;
      w.near = near;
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
  }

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
    const pace = crossing ? w.pace * 1.35 : w.pace;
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
      const closer = (b: Vec3, radius: number) => Math.abs(b.y - p.y) < 2 &&
        distance(b, q) < radius && distance(b, q) < distance(b, p);
      if (w.near && bodies.some((b) => closer(b, 0.85))) continue;
      if (!crossing && cars.some((car) => {
        if (closer(car.pos, car.radius)) return true;
        if (!w.near || Math.abs(car.pos.y - p.y) > 2) return false;
        const { x: vx, z: vz } = car.vel;
        const t = ((p.x - car.pos.x) * vx + (p.z - car.pos.z) * vz) / (vx * vx + vz * vz || 1);
        return t > 0 && t <= 1 && closer({ x: car.pos.x + vx * t, z: car.pos.z + vz * t, y: car.pos.y }, car.radius);
      })) continue;
      if (this.walkers.some((other) => other !== w && Math.abs(other.pos.x - x) < 0.75 &&
          Math.abs(other.pos.z - z) < 0.75 && closer(other.pos, 0.75))) continue;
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
  for (let tries = 0; starts.length < count && tries < count * 100; tries++) {
    const [id, length, , , , cm] = runs[Math.floor(random() * runs.length)];
    const p = centre(data.width, id + Math.floor(random() * length), cm);
    if (starts.every((s) => distance(p, s) > 3)) starts.push(p);
  }
  if (starts.length !== count) throw new Error('Insufficient sidewalk space for pedestrian population');
  return new PedestrianPopulation(nav, crossings, starts);
}

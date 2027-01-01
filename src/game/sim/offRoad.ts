import type { CityConfig, Vec3 } from '../data/types';
import { querySupportSurface, type SolidBox } from './math';

/**
 * The way across open ground to somebody who is not on a street (#940), for cruisers after them. Outwards from the goal
 * over a grid of spots a car fits on, so every cruiser near it shares one search. Never through water, walls or shops,
 * and never up or down more than a car climbs.
 */

type Point = Pick<Vec3, 'x' | 'z'>;

/** Side of a grid square (m), and how many of them each way from the goal */
const CELL = 2.5;
const REACH = 32;
const WIDE = REACH * 2 + 1;
/** Room a cruiser needs either side of its middle (m) */
const CAR_HALF = 1.45;
/** And over the ground (m): under a ramp is no way through */
const HEADROOM = 2.6;
/** Steepest it drives from one square to the next (m) */
const CLIMB = 0.9;
/** The goal itself may stand against a wall: the way then ends this many squares from it at most */
const NEAR_GOAL = 3;
/** The search is done again once the goal has moved this far (m), but not more often than this (s) */
const MOVED_M = 5;
const AGAIN_SEC = 0.75;

const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;

export class OffRoad {
  private goal: Vec3 | null = null;
  private mid: Point = { x: 0, z: 0 };
  private atSec = -Infinity;
  /** The goal is in a building, where no car goes */
  public indoors = false;
  /** from each square: metres left to the goal, and the next square on the way */
  private left = new Float64Array(WIDE * WIDE);
  private next = new Int32Array(WIDE * WIDE);
  /** where each cruiser leaves the road, so it doesn't change its mind on the way there */
  private readonly exits = new Map<string, Point | null>();

  /** Looks for the ways to `goal`, unless the last search still holds */
  public aimFor(city: CityConfig, goal: Vec3, walls: () => readonly SolidBox[], nowSec: number): void {
    const moved = this.goal ? Math.hypot(goal.x - this.goal.x, goal.z - this.goal.z) + Math.abs(goal.y - this.goal.y) : Infinity;
    const since = nowSec - this.atSec;
    // out of a door counts at once: they come on again
    if (moved < (this.indoors ? 1 : MOVED_M) || (since >= 0 && since < AGAIN_SEC)) return;
    this.goal = { ...goal };
    this.atSec = nowSec;
    this.exits.clear();
    // the squares lie still on the map, so a gap a car got in by is a gap it gets out by
    this.mid = { x: Math.round(goal.x / CELL) * CELL, z: Math.round(goal.z / CELL) * CELL };
    const boxes = walls();
    this.indoors = boxes.some((b) => b.id.startsWith('no_cars_') && goal.x > b.minX && goal.x < b.maxX && goal.z > b.minZ && goal.z < b.maxZ && goal.y > b.minY - 1 && goal.y < b.maxY);
    this.search(city, goal.y, this.mid, boxes);
  }

  private cell(p: Point): number {
    const i = Math.round((p.x - this.mid.x) / CELL) + REACH, j = Math.round((p.z - this.mid.z) / CELL) + REACH;
    return i < 0 || j < 0 || i >= WIDE || j >= WIDE ? -1 : j * WIDE + i;
  }

  private point(c: number): Point {
    return { x: this.mid.x + ((c % WIDE) - REACH) * CELL, z: this.mid.z + (Math.floor(c / WIDE) - REACH) * CELL };
  }

  private search(city: CityConfig, level: number, goal: Point, walls: readonly SolidBox[]): void {
    const { left, next } = this;
    left.fill(Infinity);
    next.fill(-1);
    const far = REACH * CELL + CAR_HALF;
    // the boxes over each square, for the height a car takes up there
    const over = new Map<number, SolidBox[]>();
    for (const b of walls) {
      if (b.ceiling || b.maxX < goal.x - far || b.minX > goal.x + far || b.maxZ < goal.z - far || b.minZ > goal.z + far) continue;
      const from = (v: number) => Math.max(0, Math.ceil((v - CAR_HALF) / CELL) + REACH), to = (v: number) => Math.min(WIDE - 1, Math.floor((v + CAR_HALF) / CELL) + REACH);
      for (let j = from(b.minZ - goal.z); j <= to(b.maxZ - goal.z); j++) {
        for (let i = from(b.minX - goal.x); i <= to(b.maxX - goal.x); i++) {
          const c = j * WIDE + i, list = over.get(c);
          if (list) list.push(b); else over.set(c, [b]);
        }
      }
    }
    const height = new Float32Array(WIDE * WIDE), wet = new Uint8Array(WIDE * WIDE);
    /** The ground in a square as seen from height `y`, or NaN when no car can stand there */
    const ground = (c: number, y: number): number => {
      const p = this.point(c), s = querySupportSurface(city, p.x, p.z, y);
      wet[c] = s.isWater ? 1 : 2;
      if (s.isWater || Math.abs(s.y - y) > CLIMB) return NaN;
      // a whole square away from the water's edge
      for (const d of [1, -1, WIDE, -WIDE]) {
        const n = c + d;
        if (n < 0 || n >= wet.length) continue;
        if (!wet[n]) { const q = this.point(n); wet[n] = querySupportSurface(city, q.x, q.z, s.y).isWater ? 1 : 2; }
        if (wet[n] === 1) return NaN;
      }
      return over.get(c)?.some((b) => b.maxY > s.y + 0.4 && b.minY < s.y + HEADROOM) ? NaN : s.y;
    };
    const heap: [number, number][] = [];
    const push = (d: number, c: number) => {
      let k = heap.push([d, c]) - 1;
      for (let up; k && heap[(up = (k - 1) >> 1)][0] > heap[k][0]; k = up) [heap[up], heap[k]] = [heap[k], heap[up]];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let k = 0; ;) {
          let low = k;
          for (const kid of [2 * k + 1, 2 * k + 2]) if (kid < heap.length && heap[kid][0] < heap[low][0]) low = kid;
          if (low === k) break;
          [heap[low], heap[k]] = [heap[k], heap[low]];
          k = low;
        }
      }
      return top;
    };
    // from the goal, or as near to it as a car gets
    for (let ring = 0; ring <= NEAR_GOAL && !heap.length; ring++) {
      for (let j = -ring; j <= ring; j++) {
        for (let i = -ring; i <= ring; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          const c = (j + REACH) * WIDE + i + REACH, y = ground(c, level);
          if (Number.isNaN(y)) continue;
          height[c] = y;
          left[c] = Math.hypot(i, j) * CELL;
          push(left[c], c);
        }
      }
    }
    while (heap.length) {
      const [d, c] = pop();
      if (d > left[c]) continue;
      const i = c % WIDE, j = Math.floor(c / WIDE), y = height[c];
      for (const [di, dj, len] of STEPS) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= WIDE || nj >= WIDE) continue;
        const n = nj * WIDE + ni, nd = d + len * CELL;
        if (nd >= left[n]) continue;
        const ny = ground(n, y);
        // round a corner, not through it
        if (Number.isNaN(ny) || (di && dj && (Number.isNaN(ground(j * WIDE + ni, y)) || Number.isNaN(ground(nj * WIDE + i, y))))) continue;
        height[n] = ny;
        left[n] = nd;
        next[n] = c;
        push(nd, n);
      }
    }
  }

  /** The way from `from` to the goal over open ground; null when it is out of reach from there */
  public way(from: Point): Point[] | null {
    if (!this.goal) return null;
    let c = this.cell(from);
    if (c >= 0 && !Number.isFinite(this.left[c])) {
      // brushing past something: on from the nearest square beside it
      const i = c % WIDE, j = Math.floor(c / WIDE);
      c = -1;
      for (const [di, dj] of STEPS) {
        const n = (j + dj) * WIDE + i + di;
        if (i + di < 0 || j + dj < 0 || i + di >= WIDE || j + dj >= WIDE || !Number.isFinite(this.left[n])) continue;
        if (c < 0 || this.left[n] < this.left[c]) c = n;
      }
    }
    if (c < 0 || !Number.isFinite(this.left[c])) return null;
    const out: Point[] = [];
    for (; c >= 0; c = this.next[c]) out.push(this.point(c));
    return out;
  }

  /** Where a cruiser still outside the search leaves the road: the best of `streets` (points on them), or null */
  public exit(id: string, from: Point, streets: () => readonly Point[]): Point | null {
    if (!this.goal) return null;
    const known = this.exits.get(id);
    if (known !== undefined) return known;
    let best: Point | null = null, least = Infinity;
    for (const p of streets()) {
      const c = this.cell(p);
      if (c < 0 || !Number.isFinite(this.left[c])) continue;
      const cost = this.left[c] * 1.5 + Math.hypot(p.x - from.x, p.z - from.z);
      if (cost < least) [best, least] = [p, cost];
    }
    this.exits.set(id, best);
    return best;
  }
}

/** The way back to the streets for cars that left them, found once per car and then driven to its end */
export class WayBack {
  private readonly ways = new Map<string, Point[]>();
  /** when a car without a way looks again */
  private readonly again = new Map<string, number>();

  /** What is left of the way for car `id`; null when there is none to be found */
  public from(id: string, pos: Vec3, city: CityConfig, walls: () => readonly SolidBox[], streets: () => readonly Point[], nowSec: number): Point[] | null {
    let way = this.ways.get(id);
    const gap = (p: Point) => Math.hypot(p.x - pos.x, p.z - pos.z);
    if (!way || (way.length ? Math.min(...way.map(gap)) > 12 : nowSec >= (this.again.get(id) ?? 0))) {
      const search = new OffRoad();
      search.aimFor(city, pos, walls, 0);
      const exit = search.exit(id, pos, streets);
      way = (exit && search.way(exit)) ?? [];
      way.reverse();
      this.ways.set(id, way);
      this.again.set(id, nowSec + 4);
    }
    if (!way.length) return null;
    // on from the nearest point
    way.splice(0, way.reduce((best, p, i) => (gap(p) < gap(way![best]) ? i : best), 0));
    return way;
  }

  /** It is on a street again */
  public done(id: string): void {
    this.ways.delete(id);
  }
}

import type { Vec3 } from '../data/types';

export interface NavProvider {
  /** A route that keeps out of the `blocked` cells (see `cellAt`), or null when there is none of a sensible length */
  requestPath(from: Vec3, to: Vec3, blocked?: ReadonlySet<number>): Generator<void, Vec3[] | null>;
  cellAt(x: number, z: number): number;
  nearestWalkable(p: Vec3, radius: number): Vec3 | null;
  randomReachablePoint(p: Vec3, min: number, max: number, random: () => number): Vec3 | null;
  isWalkable(x: number, z: number): boolean;
  crossingAt(x: number, z: number): number | null;
}

// Cell centres are offset by half a cell. A run stores consecutive cells in one row.
export const step = 0.5;
export type Bake = {
  lanes: import('../harness/bakeLanes').Lane[];
  hash: string;
  width: number;
  runs: [start: number, length: number, region: number, crossing: number, links: number, cm: number][];
};
export function cell(width: number, x: number, z: number) {
  const col = Math.floor(x / step) + width / 2;
  return col < 0 || col >= width ? NaN : Math.floor(z / step) * width + col;
}
export function centre(width: number, id: number, cm = 0): Vec3 {
  const row = Math.floor(id / width);
  return { x: (id - row * width - width / 2 + 0.5) * step, z: (row + 0.5) * step, y: cm / 100 };
}
export const offsets = (w: number) => [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1];

export async function loadPedestrianNav(url: string): Promise<NavProvider> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load pedestrian navigation: ${response.status}`);
  return gridProvider(await response.json());
}

export function gridProvider(data: Bake): NavProvider {
  const { width, runs } = data;
  const cells = new Map<number, typeof runs[number]>();
  for (const run of runs) for (let i = 0; i < run[1]; i++) cells.set(run[0] + i, run);
  const point = (id: number) => centre(width, id, cells.get(id)![5]);
  const ids = [...cells.keys()];
  const key = (p: Vec3) => cell(width, p.x, p.z);
  const deltas = offsets(width);
  const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
  return {
    cellAt: (x, z) => cell(width, x, z),
    isWalkable: (x, z) => cells.has(cell(width, x, z)),
    crossingAt: (x, z) => cells.get(cell(width, x, z))?.[3] || null,
    nearestWalkable(p, radius) {
      let best = null;
      const range = Math.ceil(radius / step);
      for (let i = -range; i <= range; i++) for (let j = -range; j <= range; j++) {
        const id = cell(width, p.x + i * step, p.z + j * step);
        if (!cells.has(id)) continue;
        const q = point(id), d = distance(p, q);
        if (d <= radius) { best = q; radius = d; }
      }
      return best;
    },
    randomReachablePoint(p, min, max, random) {
      const region = cells.get(key(p))?.[2];
      // Rejection sampling avoids scanning the city for typical local trips.
      // Keep the exact reservoir fallback for small or isolated regions.
      for (let i = 0; i < 512; i++) {
        const id = ids[Math.floor(random() * ids.length)];
        const run = cells.get(id);
        if (!run || run[2] !== region || run[3]) continue;
        const q = point(id), d = distance(p, q);
        if (d >= min && d <= max) return q;
      }
      let count = 0, chosen = null;
      for (const run of runs) {
        if (run[2] !== region || run[3]) continue;
        for (let i = 0; i < run[1]; i++) {
          const q = point(run[0] + i), d = distance(p, q);
          if (d >= min && d <= max && random() * ++count < 1) chosen = q;
        }
      }
      return chosen;
    },
    *requestPath(from, to, blocked) {
      const start = key(from), goal = key(to);
      if (!cells.has(start) || cells.get(start)![2] !== cells.get(goal)?.[2] || blocked?.has(goal)) return null;
      const cost = new Map([[start, 0]]), prev = new Map<number, number>();
      const target = point(goal);
      // Descending priority, cheapest at the end. Yield after a fixed amount of work.
      const open = [{ id: start, g: 0, f: 0 }];
      // round something in the way, but not halfway across town
      const longest = distance(point(start), target) * 2.5 + 40;
      let met = false, budget = 512;
      while (open.length) {
        if (!budget--) { yield; budget = 512; }
        const { id, g, f: length } = open.pop()!;
        if (met && length > longest) return null;
        if (cost.get(id) !== g) continue;
        if (id === goal) {
          const path = [point(id)];
          let direction = 0;
          for (let at = id; at !== start; at = prev.get(at)!) {
            const delta = at - prev.get(at)!;
            if (direction && direction !== delta) path.push(point(at));
            direction = delta;
          }
          if (id !== start) path.push(point(start));
          return path.reverse();
        }
        const links = cells.get(id)![4];
        deltas.forEach((delta, i) => {
          if (!(links & (1 << i))) return;
          const next = id + delta;
          // someone already up against it may still step out
          if (blocked?.has(next) && !blocked.has(id)) { met = true; return; }
          const score = g + (i < 4 ? step : step * Math.SQRT2) + (blocked?.has(next) ? 10 : 0);
          if (score >= (cost.get(next) ?? Infinity)) return;
          cost.set(next, score);
          prev.set(next, id);
          const f = score + distance(point(next), target);
          let lo = 0, hi = open.length;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (open[mid].f > f) lo = mid + 1;
            else hi = mid;
          }
          open.splice(lo, 0, { id: next, g: score, f });
        });
      }
      return null;
    },
  };
}

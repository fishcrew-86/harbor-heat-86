import type { TunnelDef, TunnelRect, TunnelWall } from './tunnels';

/** What a tunnel is made of before anyone works out its walls: rooms (they may overlap), ramps, holes in the street */
export interface TunnelPlan extends Pick<TunnelDef, 'id' | 'name' | 'ramps' | 'openings' | 'exits' | 'lamps'> {
  rooms: TunnelDef['floors'];
  /** Edges inside these stay without a wall: where a floor goes on as something else (a quay) */
  gaps?: TunnelRect[];
  /** Underside of every ceiling */
  ceilingY: number;
}

const WALL = 1;
const EPS = 1e-4;
const edges = (r: TunnelRect) => ({ x0: r.x - r.width / 2, x1: r.x + r.width / 2, z0: r.z - r.depth / 2, z1: r.z + r.depth / 2 });
const rect = (id: string, x0: number, x1: number, z0: number, z1: number): TunnelRect => ({ id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0 });
const has = (r: TunnelRect, x: number, z: number) => Math.abs(x - r.x) < r.width / 2 && Math.abs(z - r.z) < r.depth / 2;
const ground = (r: TunnelDef['ramps'][number]): TunnelRect =>
  ({ id: r.id, x: r.x, z: r.z, width: r.dirX ? r.length : r.width, depth: r.dirX ? r.width : r.length });

/** Cuts the plan into pieces that don't overlap, roofs what has no hole over it and puts a wall along every open edge */
export function digTunnel(plan: TunnelPlan): TunnelDef {
  const { id, name, ramps, openings, exits, lamps, rooms, gaps = [], ceilingY } = plan;
  const slopes = ramps.map(ground);
  const all = [...rooms, ...slopes, ...openings, ...gaps].map(edges);
  const lines = (values: number[]) => values.sort((a, b) => a - b).filter((v, i, list) => !i || v - list[i - 1] > EPS);
  const xs = lines(all.flatMap((e) => [e.x0, e.x1])), zs = lines(all.flatMap((e) => [e.z0, e.z1]));
  const mid = (list: number[], i: number) => (list[i] + list[i + 1]) / 2;
  const slopeAt = (x: number, z: number) => ramps[slopes.findIndex((r) => has(r, x, z))];
  const roomAt = (x: number, z: number) => (slopeAt(x, z) ? undefined : rooms.find((r) => has(r, x, z)));
  const dug = (x: number, z: number) => !!(slopeAt(x, z) || roomAt(x, z));

  /** Cells with the same key, joined into as few rectangles as a sweep finds */
  const join = (keyAt: (x: number, z: number) => string | undefined) => {
    const used = new Set<number>(), out: { key: string; x0: number; x1: number; z0: number; z1: number }[] = [];
    const key = (i: number, j: number) => (i < xs.length - 1 && j < zs.length - 1 && !used.has(i * zs.length + j) ? keyAt(mid(xs, i), mid(zs, j)) : undefined);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const k = key(i, j);
      if (k === undefined) continue;
      let wide = 1, deep = 1;
      while (key(i, j + deep) === k) deep++;
      while (Array.from({ length: deep }, (_, d) => key(i + wide, j + d)).every((other) => other === k)) wide++;
      for (let a = 0; a < wide; a++) for (let b = 0; b < deep; b++) used.add((i + a) * zs.length + j + b);
      out.push({ key: k, x0: xs[i], x1: xs[i + wide], z0: zs[j], z1: zs[j + deep] });
    }
    return out;
  };

  const floors = join((x, z) => { const y = roomAt(x, z)?.y; return y === undefined ? undefined : String(y); })
    .map((p, i) => ({ ...rect(`${id}_floor_${i}`, p.x0, p.x1, p.z0, p.z1), y: Number(p.key) }));
  const ceilings = join((x, z) => (dug(x, z) && !openings.some((o) => has(o, x, z)) ? 'roof' : undefined))
    .map((p, i) => ({ ...rect(`${id}_ceiling_${i}`, p.x0, p.x1, p.z0, p.z1), y: ceilingY }));

  const walls: TunnelWall[] = [];
  const isDug = (r: TunnelRect) => {
    const e = edges(r);
    return xs.some((x, i) => i < xs.length - 1 && x < e.x1 - EPS && xs[i + 1] > e.x0 + EPS &&
      zs.some((z, j) => j < zs.length - 1 && z < e.z1 - EPS && zs[j + 1] > e.z0 + EPS && dug(mid(xs, i), mid(zs, j))));
  };
  const base = (x: number, z: number) => (slopeAt(x, z)?.baseY ?? roomAt(x, z)!.y) - 0.5;
  /** The top of a ramp opens onto the street or the next floor up */
  const isTop = (x: number, z: number, dx: number, dz: number) => { const r = slopeAt(x, z); return !!r && r.dirX === dx && r.dirZ === dz; };
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const across = dx ? xs : zs, along = dx ? zs : xs;
    for (let i = 0; i < across.length; i++) {
      const line = across[i];
      let run: { from: number; to: number; base: number } | undefined;
      const end = () => {
        if (!run) return;
        const wall = (from: number, to: number) => {
          const [a, b] = dx + dz > 0 ? [line, line + WALL] : [line - WALL, line];
          return dx ? rect('', a, b, from, to) : rect('', from, to, a, b);
        };
        // round an outer corner the walls meet; at an inner one they stop
        const from = isDug(wall(run.from - WALL, run.from)) ? run.from : run.from - WALL, to = isDug(wall(run.to, run.to + WALL)) ? run.to : run.to + WALL;
        walls.push({ ...wall(from, to), id: `${id}_wall_${walls.length}`, baseY: run.base, topY: 0 });
        run = undefined;
      };
      for (let j = 0; j < along.length - 1; j++) {
        const t = mid(along, j), into = line - (dx + dz) * 0.01, out = line + (dx + dz) * 0.01;
        const [ix, iz, ox, oz] = dx ? [into, t, out, t] : [t, into, t, out];
        if (!dug(ix, iz) || dug(ox, oz) || isTop(ix, iz, dx, dz) || gaps.some((g) => has(g, ox, oz))) { end(); continue; }
        const y = base(ix, iz);
        if (run && Math.abs(run.base - y) > EPS) end();
        run = { from: run?.from ?? along[j], to: along[j + 1], base: y };
      }
      end();
    }
  }
  return { id, name, floors, ramps, walls, ceilings, openings, exits, ...(lamps && { lamps }) };
}

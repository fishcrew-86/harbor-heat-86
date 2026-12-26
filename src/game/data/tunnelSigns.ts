import type { TunnelDef } from './tunnels';
import type { RoadGraphNode } from './types';

/**
 * Which way each way out is, worked out from the tunnels' own roads (#643), so a mark can never point the wrong way.
 * Nobody put up signs down here: whoever uses the tunnels sprayed a word and an arrow on the wall, before every junction,
 * now and then in between, and an arrow alone where the tunnel only turns.
 */
/** As you stand facing the wall. 'in' is along the wall and then away into the opening beyond it. */
export type Arrow = 'left' | 'right' | 'left_in' | 'right_in';
export interface SignLine { arrow: Arrow; exits: { id: string; metres: number }[] }
export interface TunnelSign {
  kind: 'junction' | 'between' | 'turn';
  x: number; z: number;
  /** The way it faces */
  nx: number; nz: number;
  lines: SignLine[];
}

interface Way { to: string; length: number }

/** Where you go when you turn from `dx, dz` to `ex, ez`, with x east and z south */
export function turnOf(dx: number, dz: number, ex: number, ez: number): 'left' | 'right' | 'ahead' {
  const cross = dx * ez - dz * ex;
  return Math.abs(cross) < 0.5 ? 'ahead' : cross > 0 ? 'right' : 'left';
}

/** How long a junction's mark is */
export const MARK = 4.4;

export function tunnelSigns(graph: readonly RoadGraphNode[], tunnel: TunnelDef, halls: readonly { x: number; z: number }[], hall: number, wide: number): TunnelSign[] {
  const nodes = new Map(graph.map((n) => [n.id, n]));
  const tops = new Map(tunnel.exits.map((e) => [e.roadNodeId!, e.id]));
  const ours = (id: string) => nodes.get(id)?.zone === 'tunnel' || tops.has(id) || nodes.get(id)?.baseY !== undefined;
  const ways = (id: string): Way[] => (tops.has(id) ? [] : nodes.get(id)!.neighbors.filter(ours).map((to) => ({ to, length: gap(id, to) })));
  function gap(a: string, b: string) { const p = nodes.get(a)!, q = nodes.get(b)!; return Math.hypot(p.x - q.x, p.z - q.z); }
  /** How far every exit is from `start` when you may not go through `closed` */
  const reach = (start: string, closed: string) => {
    const far = new Map([[start, 0]]), open = [start];
    while (open.length) {
      const id = open.sort((a, b) => far.get(b)! - far.get(a)!).pop()!;
      for (const { to, length } of ways(id)) {
        const d = far.get(id)! + length;
        if (to === closed || d >= (far.get(to) ?? Infinity)) continue;
        far.set(to, d);
        open.push(to);
      }
    }
    return [...tops].flatMap(([top, id]) => (far.has(top) ? [{ id, metres: far.get(top)! }] : []));
  };
  const heading = (a: string, b: string) => { const p = nodes.get(a)!, q = nodes.get(b)!, d = gap(a, b); return { x: (q.x - p.x) / d, z: (q.z - p.z) / d }; };

  const signs: TunnelSign[] = [];
  const onFoot = new Set(tunnel.exits.filter((e) => nodes.get(e.roadNodeId!)?.footOnly).map((e) => e.id));
  const below = graph.filter((n) => n.zone === 'tunnel' && ours(n.id));
  for (const n of below) {
    const around = ways(n.id);
    for (const { to: from } of around) {
      if (nodes.get(from)!.footOnly) continue;
      const dir = heading(from, n.id);
      const onward = around.filter((w) => w.to !== from);
      const half = (halls.some((r) => Math.abs(r.x - n.x) < 1 && Math.abs(r.z - n.z) < 1) ? hall : wide) / 2;
      if (onward.length > 1) {
        // every way out goes on the arm that gets there first; one behind you is left off, not sent round the loop
        const best = new Map<string, { arm: string; metres: number }>();
        for (const { to, length } of around) for (const e of reach(to, n.id)) {
          const metres = e.metres + length;
          if (metres < (best.get(e.id)?.metres ?? Infinity)) best.set(e.id, { arm: to, metres });
        }
        const arms = onward.map(({ to }) => {
          const out = heading(n.id, to);
          return { way: turnOf(dir.x, dir.z, out.x, out.z), exits: [...best].filter(([, b]) => b.arm === to).map(([id, b]) => ({ id, metres: b.metres })).sort((a, b) => a.metres - b.metres) };
        }).filter((l) => l.exits.length);
        const stem = arms.find((l) => l.way !== 'ahead'), through = onward.some(({ to }) => { const out = heading(n.id, to); return turnOf(dir.x, dir.z, out.x, out.z) === 'ahead'; });
        if (!through) {
          // the wall ahead has room for both ways
          signs.push({ kind: 'junction', x: n.x + dir.x * half, z: n.z + dir.z * half, nx: -dir.x, nz: -dir.z, lines: arms.map(({ way, exits }) => ({ arrow: way as Arrow, exits })) });
        } else {
          // on the side that opens, just before it does
          const side = stem?.way === 'left' ? -1 : 1, back = half + MARK / 2 + 0.6;
          const wall = { x: -dir.z * side, z: dir.x * side }, on = side > 0 ? 'left' : 'right';
          signs.push({ kind: 'junction', x: n.x - dir.x * back + wall.x * wide / 2, z: n.z - dir.z * back + wall.z * wide / 2, nx: -wall.x, nz: -wall.z,
            lines: arms.map(({ way, exits }): SignLine => ({ arrow: way === 'ahead' ? on : `${on}_in`, exits })) });
        }
      } else if (onward.length === 1) {
        const out = heading(n.id, onward[0].to), arrow = turnOf(dir.x, dir.z, out.x, out.z);
        if (arrow !== 'ahead') signs.push({ kind: 'turn', x: n.x + dir.x * half, z: n.z + dir.z * half, nx: -dir.x, nz: -dir.z, lines: [{ arrow, exits: [] }] });
      }
    }
  }
  for (const a of below) for (const { to, length } of ways(a.id)) {
    const b = nodes.get(to)!;
    if (a.id > to || b.zone !== 'tunnel' || a.footOnly || b.footOnly || length < 40) continue;
    const dir = heading(a.id, to), count = Math.max(1, Math.round(length / 45));
    for (let i = 0; i < count; i++) {
      const along = ((i + 0.5) / count) * length, side = i % 2 ? 1 : -1;
      // facing the wall on that side, is `to` on your right?
      const wall = { x: -dir.z * side, z: dir.x * side };
      const right = turnOf(wall.x, wall.z, dir.x, dir.z) === 'right';
      const from = (start: string, closed: string, extra: number) => reach(start, closed).filter((e) => !onFoot.has(e.id)).map((e) => ({ ...e, metres: e.metres + extra }));
      const back = from(a.id, to, along), on = from(to, a.id, length - along);
      // the nearest exit each way, of those that way is the shorter one for
      const nearest = (these: typeof back, those: typeof back) => these.filter((e) => !those.some((o) => o.id === e.id && o.metres < e.metres)).sort((p, q) => p.metres - q.metres).slice(0, 1);
      signs.push({
        kind: 'between', x: a.x + dir.x * along + wall.x * wide / 2, z: a.z + dir.z * along + wall.z * wide / 2, nx: -wall.x, nz: -wall.z,
        lines: [
          { arrow: right ? 'left' : 'right', exits: nearest(back, on) },
          { arrow: right ? 'right' : 'left', exits: nearest(on, back) },
        ].filter((l) => l.exits.length) as SignLine[],
      });
    }
  }
  return signs;
}

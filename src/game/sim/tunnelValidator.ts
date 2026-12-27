import { SIDEWALK_W, streetLayout } from '../data/streetLayout';
import { propColliderBox } from '../data/propLibrary';
import { sampleHeightfield } from '../data/terrain';
import { TUNNEL_CLEAR_HEIGHT, TUNNEL_MAX_SLOPE_DEG, TUNNEL_MAX_STAIR_DEG, type TunnelDef, type TunnelRect } from '../data/tunnels';
import type { CityConfig, SpatialIssue } from '../data/types';
import { inRect, rampRect, tunnelRamps } from './belowGround';
import { buildSolidColliders, sampleRampSurface } from './math';
import { findConnectedRoadPath } from './pathfinding';

/** Earth over a ceiling, so that wheels and bodies on the street always find the street first */
/** What starts this high over an opening is a floor above it, or stands on one: a truck gets under */
const OVERHEAD = 2.9;
const MIN_SLAB = 1.2;
const FLUSH = 0.03;
/** How far outside an edge its wall or its neighbour is looked for */
const OUTSIDE = 0.3;

const steps = (from: number, to: number) => {
  const n = Math.max(1, Math.ceil((to - from) / 1));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
};
const overlap = (a: TunnelRect, b: { minX: number; maxX: number; minZ: number; maxZ: number }, pad = 0) =>
  a.x - a.width / 2 < b.maxX + pad && a.x + a.width / 2 > b.minX - pad && a.z - a.depth / 2 < b.maxZ + pad && a.z + a.depth / 2 > b.minZ - pad;

/** `verify:spatial` for what lies below the street (#643): room, slopes, joints, walls, ways out, and what is above */
export function validateTunnels(city: CityConfig): SpatialIssue[] {
  if (!city.tunnels?.length) return [];
  const issues: SpatialIssue[] = [];
  const seen = new Set<string>();
  const solids = buildSolidColliders({ ...city, tunnels: undefined });
  const props = streetLayout(city).props.flatMap((p) => propColliderBox(p) ?? []).filter((b) => b.minY < OVERHEAD);
  const roads = city.roads.map((r) => ({ id: r.id, minX: r.x - r.width / 2, maxX: r.x + r.width / 2, minZ: r.z - r.depth / 2, maxZ: r.z + r.depth / 2 }));
  const streetY = (x: number, z: number) => (city.terrain ? sampleHeightfield(city.terrain, x, z)?.y : 0) ?? -Infinity;
  for (const t of city.tunnels) check(t);
  return issues;

  function check(t: TunnelDef) {
    const report = (code: string, id: string, message: string) => {
      if (seen.has(code + id)) return; // once per piece, not per sample
      seen.add(code + id);
      issues.push({ severity: 'error', code, entityId: id, message: `${t.name}: ${id} ${message}` });
    };
    const ramps = tunnelRamps([t]);
    const pieces = [
      ...t.floors.map((f) => ({ rect: f as TunnelRect, at: () => f.y as number })),
      ...ramps.map((r) => ({ rect: rampRect(r), at: (x: number, z: number) => sampleRampSurface(r, x, z)?.y ?? NaN })),
    ];
    const heightsAt = (x: number, z: number) => pieces.filter((p) => inRect(p.rect, x, z)).map((p) => p.at(x, z));
    const meets = (x: number, z: number, y: number, by = FLUSH) => heightsAt(x, z).some((h) => Math.abs(h - y) <= by);
    const isStreet = (x: number, z: number, y: number) => Math.abs(streetY(x, z) - y) <= FLUSH;

    for (const r of t.ramps) {
      if (Math.abs(Math.abs(r.dirX) + Math.abs(r.dirZ) - 1) > 1e-6 || r.topY <= r.baseY) report('TUNNEL_RAMP_BAD', r.id, 'must run along x or z, up from baseY to topY');
      const slope = (Math.atan2(r.topY - r.baseY, r.length) * 180) / Math.PI;
      const most = r.stairs ? TUNNEL_MAX_STAIR_DEG : TUNNEL_MAX_SLOPE_DEG;
      if (slope > most) report('TUNNEL_RAMP_TOO_STEEP', r.id, `climbs at ${slope.toFixed(1)} degrees, at most ${most}`);
      for (const [end, y] of [[1, r.topY], [-1, r.baseY]]) for (const across of [-0.4, 0, 0.4]) {
        const out = end * (r.length / 2 + OUTSIDE), x = r.x + r.dirX * out - r.dirZ * across * r.width, z = r.z + r.dirZ * out + r.dirX * across * r.width;
        if (!meets(x, z, y) && !(end > 0 && isStreet(x, z, y))) report('TUNNEL_RAMP_DISCONNECTED', r.id, `ends in nothing at y ${y}, ${end > 0 ? 'top' : 'foot'}`);
      }
    }

    for (const { rect, at } of pieces) {
      const xs = steps(rect.x - rect.width / 2 + 0.05, rect.x + rect.width / 2 - 0.05), zs = steps(rect.z - rect.depth / 2 + 0.05, rect.z + rect.depth / 2 - 0.05);
      for (const x of xs) for (const z of zs) {
        const y = at(x, z), ground = streetY(x, z);
        // a floor above the water may come out through the canal wall
        if (ground < city.waterY || (y < city.waterY && z > city.canalMinZ && z < city.canalMaxZ)) report('TUNNEL_IN_CANAL', rect.id, 'runs under water');
        if (t.openings.some((o) => inRect(o, x, z))) continue;
        const roof = t.ceilings.find((c) => inRect(c, x, z));
        if (!roof) report('TUNNEL_UNCOVERED', rect.id, `has neither a ceiling nor an opening over (${x.toFixed(1)}, ${z.toFixed(1)})`);
        else if (roof.y - y < TUNNEL_CLEAR_HEIGHT) report('TUNNEL_LOW_CEILING', rect.id, `has ${(roof.y - y).toFixed(2)} m of headroom, needs ${TUNNEL_CLEAR_HEIGHT}`);
        else if (ground - roof.y < MIN_SLAB) report('TUNNEL_CEILING_TOO_THIN', roof.id, `is ${(ground - roof.y).toFixed(2)} m thick, needs ${MIN_SLAB}`);
      }
      // every edge has a wall, the next piece, or (the top of a ramp) the street
      const x0 = rect.x - rect.width / 2, x1 = rect.x + rect.width / 2, z0 = rect.z - rect.depth / 2, z1 = rect.z + rect.depth / 2;
      const edge: [number, number, number, number][] = [
        ...zs.flatMap((z): typeof edge => [[x0 + 0.05, z, -1, 0], [x1 - 0.05, z, 1, 0]]),
        ...xs.flatMap((x): typeof edge => [[x, z0 + 0.05, 0, -1], [x, z1 - 0.05, 0, 1]]),
      ];
      for (const [x, z, dx, dz] of edge) {
        const y = at(x, z), ox = x + dx * OUTSIDE, oz = z + dz * OUTSIDE;
        if (meets(ox, oz, y, 0.35) || isStreet(ox, oz, y) || streetY(ox, oz) - y < 0.5) continue;
        const open = t.openings.some((o) => inRect(o, x, z));
        const top = open ? streetY(ox, oz) : t.ceilings.find((c) => inRect(c, x, z))?.y ?? 0;
        if (!t.walls.some((w) => inRect(w, ox, oz) && w.baseY <= y + FLUSH && w.topY >= top - FLUSH)) {
          report('TUNNEL_NO_WALL', rect.id, `is open to the earth at (${ox.toFixed(1)}, ${oz.toFixed(1)})`);
        }
      }
    }

    for (const o of t.openings) {
      for (const x of steps(o.x - o.width / 2 + 0.05, o.x + o.width / 2 - 0.05)) for (const z of steps(o.z - o.depth / 2 + 0.05, o.z + o.depth / 2 - 0.05)) {
        if (!heightsAt(x, z).length) report('TUNNEL_OPENING_BOTTOMLESS', o.id, `has no ramp or floor under (${x.toFixed(1)}, ${z.toFixed(1)})`);
        // the bank may already be falling to the water, as long as there is still something to dig away
        const lowest = Math.min(0, ...heightsAt(x, z));
        if (streetY(x, z) > FLUSH || streetY(x, z) < lowest - FLUSH) report('TUNNEL_OPENING_UNEVEN', o.id, 'must lie in flat, dry ground at y 0');
      }
      const over = [...solids.filter((b) => b.minY < OVERHEAD), ...props].find((b) => overlap(o, b)) ??
        roads.find((r) => overlap(o, r, SIDEWALK_W));
      if (over) report('TUNNEL_OPENING_BLOCKED', o.id, `has ${over.id} over it`);
    }
    // nothing of the city reaches down into it
    for (const r of [...pieces.map((p) => p.rect), ...t.walls]) {
      const deep = solids.find((b) => b.minY < -MIN_SLAB && b.maxY > -MIN_SLAB && overlap(r, b));
      if (deep) report('TUNNEL_HITS_SOLID', r.id, `runs through ${deep.id}`);
    }

    // walk it from each way out: the whole tunnel must be in reach
    const touch = (a: (typeof pieces)[number], b: (typeof pieces)[number]) => {
      const x0 = Math.max(a.rect.x - a.rect.width / 2, b.rect.x - b.rect.width / 2), x1 = Math.min(a.rect.x + a.rect.width / 2, b.rect.x + b.rect.width / 2);
      const z0 = Math.max(a.rect.z - a.rect.depth / 2, b.rect.z - b.rect.depth / 2), z1 = Math.min(a.rect.z + a.rect.depth / 2, b.rect.z + b.rect.depth / 2);
      if (x1 - x0 < -0.05 || z1 - z0 < -0.05 || Math.max(x1 - x0, z1 - z0) < 1) return false;
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      const height = (p: typeof a) => p.at(Math.max(p.rect.x - p.rect.width / 2, Math.min(p.rect.x + p.rect.width / 2, x)), Math.max(p.rect.z - p.rect.depth / 2, Math.min(p.rect.z + p.rect.depth / 2, z)));
      return Math.abs(height(a) - height(b)) <= 0.35;
    };
    if (!t.exits.length) report('TUNNEL_EXIT_DISCONNECTED', t.id, 'has no way out');
    for (const e of t.exits) {
      const reached = new Set(pieces.filter((p) => inRect(p.rect, e.x, e.z, 1) &&
        Math.abs(p.at(Math.max(p.rect.x - p.rect.width / 2, Math.min(p.rect.x + p.rect.width / 2, e.x)), Math.max(p.rect.z - p.rect.depth / 2, Math.min(p.rect.z + p.rect.depth / 2, e.z))) - e.y) < 0.35));
      for (const p of reached) for (const q of pieces) if (!reached.has(q) && touch(p, q)) reached.add(q);
      const cut = pieces.find((p) => !reached.has(p));
      if (cut) report('TUNNEL_EXIT_DISCONNECTED', e.id, reached.size ? `does not lead to ${cut.rect.id}` : 'is not on a floor or ramp of the tunnel');
      if (e.fits !== 'cars') continue;
      const node = city.roadGraph.find((n) => n.id === e.roadNodeId);
      if (!node || Math.hypot(node.x - e.x, node.z - e.z) > 12) report('TUNNEL_EXIT_NO_ROAD', e.id, 'needs a roadNodeId at its top');
      else for (const other of t.exits) {
        const to = city.roadGraph.find((n) => n.id === other.roadNodeId);
        if (to && !findConnectedRoadPath(city, { x: node.x, y: 0, z: node.z }, { x: to.x, y: 0, z: to.z })) report('TUNNEL_EXIT_NO_ROAD', e.id, `has no road to ${other.id}`);
      }
    }
  }
}

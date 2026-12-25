import type { TunnelCeiling, TunnelDef, TunnelFloor, TunnelRect } from '../data/tunnels';
import type { CityConfig, RampDef, Vec3 } from '../data/types';
import { sampleRampSurface, type SolidBox, type SurfaceHit } from './math';

/**
 * Below the street (#643). The street stays the ground for everyone on it; whoever is under it stands on the tunnel.
 * Which of the two counts depends only on where you are and how high, so every caller of `querySupportSurface` gets
 * it. Nothing here runs in a city without tunnels.
 */

const CELL = 16;
/** How far past a tunnel's edge (inside its walls, in the earth) a wheel or a limb still belongs to the tunnel */
const MARGIN = 3;
/** Same step up as every other surface */
const STEP_UP = 1.25;
/** Someone this far into the slab over a tunnel is on the street, sunk a little */
const SLAB_GRACE = 0.2;
/** Deeper than this in a tunnel's area counts as below ground */
const BELOW = -1.2;

interface Near {
  floors: TunnelFloor[];
  ramps: RampDef[];
  ceilings: TunnelCeiling[];
  openings: TunnelRect[];
}
interface Built { cells: Map<number, Near>; ramps: RampDef[] }

const built = new WeakMap<readonly TunnelDef[], Built>();
const cellKey = (cx: number, cz: number) => cx * 65536 + cz;

export const inRect = (r: TunnelRect, x: number, z: number, margin = 0) =>
  Math.abs(x - r.x) <= r.width / 2 + margin && Math.abs(z - r.z) <= r.depth / 2 + margin;

/** The ground a ramp covers (they run along x or z) */
export const rampRect = (r: { id: string; x: number; z: number; length: number; width: number; dirX: number }): TunnelRect =>
  Math.abs(r.dirX) > 0.5 ? { id: r.id, x: r.x, z: r.z, width: r.length, depth: r.width } : { id: r.id, x: r.x, z: r.z, width: r.width, depth: r.length };

function build(tunnels: readonly TunnelDef[]): Built {
  const hit = built.get(tunnels);
  if (hit) return hit;
  const cells = new Map<number, Near>();
  const put = <K extends keyof Near>(kind: K, thing: Near[K][number], r: TunnelRect) => {
    const w = r.width / 2 + MARGIN, d = r.depth / 2 + MARGIN;
    for (let cx = Math.floor((r.x - w) / CELL); cx <= Math.floor((r.x + w) / CELL); cx++) {
      for (let cz = Math.floor((r.z - d) / CELL); cz <= Math.floor((r.z + d) / CELL); cz++) {
        const key = cellKey(cx, cz);
        let near = cells.get(key);
        if (!near) cells.set(key, near = { floors: [], ramps: [], ceilings: [], openings: [] });
        (near[kind] as Near[K][number][]).push(thing);
      }
    }
  };
  const ramps: RampDef[] = [];
  for (const t of tunnels) {
    for (const f of t.floors) put('floors', f, f);
    for (const c of t.ceilings) put('ceilings', c, c);
    for (const o of t.openings) put('openings', o, o);
    for (const r of t.ramps) {
      const ramp: RampDef = { ...r, name: t.name, category: 'return', solidBase: false, color: 0, stripeColor: 0, approachClearance: 0 };
      ramps.push(ramp);
      put('ramps', ramp, rampRect(r));
    }
  }
  const made = { cells, ramps };
  built.set(tunnels, made);
  return made;
}

const nearAt = (tunnels: readonly TunnelDef[], x: number, z: number) =>
  build(tunnels).cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));

export const tunnelRamps = (tunnels: readonly TunnelDef[]): readonly RampDef[] => build(tunnels).ramps;

export const inOpening = (tunnels: readonly TunnelDef[], x: number, z: number): boolean =>
  !!nearAt(tunnels, x, z)?.openings.some((o) => inRect(o, x, z));

/** The tunnel's floor or ramp that holds up something at this height, or null where the street does */
export function tunnelSupport(tunnels: readonly TunnelDef[], x: number, z: number, currentY: number, streetY: number): SurfaceHit | null {
  const near = nearAt(tunnels, x, z);
  if (!near) return null;
  if (!near.openings.some((o) => inRect(o, x, z))) {
    const roof = near.ceilings.find((c) => inRect(c, x, z));
    if (currentY >= (roof ? roof.y + SLAB_GRACE : streetY - STEP_UP)) return null;
  }
  // The highest one in reach, or else the lowest there is. In the earth beside the tunnel, the nearest edge.
  let best: SurfaceHit | null = null, bestOff = Infinity;
  const consider = (off: number, y: number, normal: Vec3, id: string, ramp?: RampDef) => {
    if (off > MARGIN || off > bestOff + 1e-6) return;
    if (best && off > bestOff - 1e-6) {
      const reach = y <= currentY + STEP_UP, had = best.y <= currentY + STEP_UP;
      if (reach === had ? (reach ? y <= best.y : y >= best.y) : had) return;
    }
    bestOff = off;
    best = { y, normal, surfaceId: id, isRamp: !!ramp, isWater: false, ramp };
  };
  const clampTo = (r: TunnelRect) => ({
    x: Math.max(r.x - r.width / 2, Math.min(r.x + r.width / 2, x)),
    z: Math.max(r.z - r.depth / 2, Math.min(r.z + r.depth / 2, z)),
  });
  for (const f of near.floors) {
    const p = clampTo(f);
    consider(Math.hypot(x - p.x, z - p.z), f.y, { x: 0, y: 1, z: 0 }, f.id);
  }
  for (const r of near.ramps) {
    const p = clampTo(rampRect(r));
    const hit = sampleRampSurface(r, p.x, p.z);
    if (hit) consider(Math.hypot(x - p.x, z - p.z), hit.y, hit.normal, r.id, r);
  }
  return best;
}

/** The underside of the ceiling over someone in a tunnel */
export function tunnelCeiling(tunnels: readonly TunnelDef[], x: number, z: number, y: number, margin = 0): number | null {
  const roof = nearAt(tunnels, x, z)?.ceilings.find((c) => inRect(c, x, z, Math.min(margin, MARGIN)));
  return roof && y < roof.y + SLAB_GRACE ? roof.y : null;
}

/**
 * Keeps a head or a roof under the ceiling. It ducks what is up to a metre too high, also just before the portal, so a
 * hop at the foot of a ramp scrapes in under the edge instead of stopping dead against it.
 */
export function duckUnderCeiling(city: CityConfig, body: { pos: Vec3; vel: Vec3 }, height: number, radius: number): void {
  const roof = city.tunnels && tunnelCeiling(city.tunnels, body.pos.x, body.pos.z, body.pos.y, radius);
  if (roof == null) return;
  const over = body.pos.y + height - roof;
  if (over <= 0 || (over > 1 && tunnelCeiling(city.tunnels!, body.pos.x, body.pos.z, body.pos.y) === null)) return;
  body.pos.y -= over;
  body.vel.y = Math.min(0, body.vel.y);
}

/** Down in a tunnel or well down its ramp. The canal and the sea don't count. */
export function isBelowGround(city: CityConfig, pos: Vec3): boolean {
  return !!city.tunnels && pos.y < BELOW && tunnelSupport(city.tunnels, pos.x, pos.z, pos.y, 0) !== null;
}

/** False for two things on top of each other with the street between them */
export function sameLevel(city: CityConfig, a: Vec3, b: Vec3): boolean {
  return !city.tunnels || Math.abs(a.y - b.y) < 3 || isBelowGround(city, a) === isBelowGround(city, b);
}

/** Tunnel walls and ceilings as solid boxes. They end at the street, so they never touch anyone on it. */
export function tunnelSolids(tunnels: readonly TunnelDef[]): SolidBox[] {
  const box = (r: TunnelRect, minY: number, maxY: number): SolidBox => ({
    id: r.id, minX: r.x - r.width / 2, maxX: r.x + r.width / 2, minY, maxY, minZ: r.z - r.depth / 2, maxZ: r.z + r.depth / 2,
  });
  return tunnels.flatMap((t) => [
    ...t.walls.map((w) => box(w, w.baseY, w.topY)),
    ...t.ceilings.map((c) => ({ ...box(c, c.y, 0), ceiling: true })),
  ]);
}

/** The ground plan of everything below, walls included */
export const tunnelFootprints = (tunnels: readonly TunnelDef[]): TunnelRect[] =>
  tunnels.flatMap((t) => [...t.floors, ...t.ramps.map(rampRect), ...t.openings, ...t.walls, ...t.ceilings]);

/** How deep under a ceiling something is, 0 in the open to 1 some metres past the portal: how little daylight gets there */
export function tunnelCover(tunnels: readonly TunnelDef[], pos: Vec3): number {
  if (tunnelCeiling(tunnels, pos.x, pos.z, pos.y) === null) return 0;
  let gap = 8;
  for (const t of tunnels) for (const o of t.openings) {
    gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(pos.x - o.x) - o.width / 2), Math.max(0, Math.abs(pos.z - o.z) - o.depth / 2)));
  }
  return gap / 8;
}

/** Tunnel floors as thin slabs, so shots stop on them */
export const tunnelFloorBoxes = (tunnels: readonly TunnelDef[]): SolidBox[] => tunnels.flatMap((t) => t.floors.map((f) => ({
  id: `${f.id}_floor`, minX: f.x - f.width / 2, maxX: f.x + f.width / 2, minY: f.y - 0.5, maxY: f.y, minZ: f.z - f.depth / 2, maxZ: f.z + f.depth / 2,
})));

import type { CityConfig } from '../data/types';

/**
 * Secret ways through town stay off the map until you have been there (#803): the ways into the tunnels, the tunnels
 * themselves stretch by stretch, and the canal jump. What you found is a list of ids saved with your career.
 */
export const FOUND_WITHIN_M = 25;
/** A friend's pin counts when it sits on the way in itself, not somewhere down the street */
const PIN_ON_IT_M = 4;
/** From the roof above or a plane you don't see a way in */
const SAME_LEVEL_M = 12;
const SECRET_RAMPS = ['ramp_canal_stunt'];

export interface Shortcut { id: string; name: string; x: number; y: number; z: number }
type Spot = { x: number; y?: number; z: number };

/** The road nodes above ground that belong to a way in: its top, and any step between that and the tunnel (the drain's basin) */
function waysDown(city: CityConfig, exits: readonly { id: string; roadNodeId?: string }[]): Map<string, string> {
  const nodes = new Map(city.roadGraph.map((n) => [n.id, n]));
  const isTunnel = (id: string) => nodes.get(id)?.zone === 'tunnel';
  return new Map(exits.flatMap((e) => {
    const top = e.roadNodeId ? nodes.get(e.roadNodeId) : undefined;
    if (!top) return [];
    const between = top.neighbors.filter((id) => !isTunnel(id) && nodes.get(id)?.neighbors.some(isTunnel));
    return [top.id, ...between].map((id) => [id, e.id] as const);
  }));
}

const known = new WeakMap<CityConfig, { named: Shortcut[]; bends: Shortcut[]; tops: Map<string, string> }>();
function shortcutsOf(city: CityConfig) {
  let all = known.get(city);
  if (!all) {
    const exits = (city.tunnels ?? []).flatMap((t) => t.exits);
    all = {
      named: [...exits.map(({ id, name, x, y, z }) => ({ id, name, x, y, z })),
        ...city.ramps.filter((r) => SECRET_RAMPS.includes(r.id)).map((r) => ({ id: r.id, name: r.name, x: r.x, y: r.baseY, z: r.z }))],
      bends: city.roadGraph.filter((n) => n.zone === 'tunnel').map((n) => ({ id: n.id, name: '', x: n.x, y: n.baseY ?? 0, z: n.z })),
      tops: waysDown(city, exits),
    };
    known.set(city, all);
  }
  return all;
}

/** Shortcuts the map shows by name */
export const namedShortcuts = (city: CityConfig): readonly Shortcut[] => shortcutsOf(city).named;

/** What you find now, standing at `spots` (you and your friends) or by a friend's `pins` */
export function findShortcuts(city: CityConfig, found: readonly string[], spots: readonly Spot[], pins: readonly Spot[] = []): Shortcut[] {
  const { named, bends } = shortcutsOf(city);
  const near = (s: Shortcut, p: Spot, reach: number) => Math.hypot(p.x - s.x, p.z - s.z) < reach;
  const seen = (s: Shortcut) => spots.some((p) => near(s, p, FOUND_WITHIN_M) && Math.abs((p.y ?? 0) - s.y) < SAME_LEVEL_M);
  return [
    ...named.filter((s) => !found.includes(s.id) && (seen(s) || pins.some((p) => near(s, p, PIN_ON_IT_M)))),
    // the bends down there only by being down there, or the street above would give them away
    ...bends.filter((s) => !found.includes(s.id) && spots.some((p) => near(s, p, FOUND_WITHIN_M) && Math.abs((p.y ?? 0) - s.y) < 3)),
  ];
}

/** Whether two road nodes above ground are steps of the same way in */
export function sameWayIn(city: CityConfig, a: string, b: string): boolean {
  const { tops } = shortcutsOf(city), way = tops.get(a);
  return way !== undefined && way === tops.get(b);
}

/** Whether a road node underground, or at the top of a way in, is on your map */
export function nodeFound(city: CityConfig, found: ReadonlySet<string>, nodeId: string): boolean {
  const exit = shortcutsOf(city).tops.get(nodeId);
  return found.has(nodeId) || (exit !== undefined && found.has(exit));
}

/** Tunnel nodes the GPS won't send you by, because you don't know them yet */
export function unknownTunnelNodes(city: CityConfig, found: ReadonlySet<string>): Set<string> {
  return new Set(shortcutsOf(city).bends.filter((b) => !found.has(b.id)).map((b) => b.id));
}

/** How many of the ways into the tunnels you know, for the map's tunnel layer */
export function waysInFound(city: CityConfig, found: ReadonlySet<string>): { found: number; of: number } {
  const exits = (city.tunnels ?? []).flatMap((t) => t.exits);
  return { found: exits.filter((e) => found.has(e.id)).length, of: exits.length };
}

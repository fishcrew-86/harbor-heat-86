import type { CityConfig, Vec3 } from './types';

/** Robbing the Harbor Gem Exchange (#558): what is in it, how long each job takes and what it pays. Positions are Site nodes. */
export const GEM_ID = 'bldg_jewelry_exchange';
export const GEM = {
  smallPay: 900, trayPay: 4000, safePay: 9000, trays: 2,
  fitSec: 1.5, drillSec: 60, fixSec: 3, traySec: 1.5, tieSec: 2,
  warningSec: 12,
  /** Officers set off this long after the bell, and need a few seconds to walk in */
  officersSec: 18, nextOfficersSec: 40,
  emptySec: 60, reopenSec: 600,
  /** How close to the store still counts as being about it (#939) */
  nearM: 30,
  /** However the police get on, an abandoned store closes after this long */
  abandonedSec: 180,
  guardHealth: 100, holdUpRange: 5, surrenderSec: 4,
  /** How far off a drill pushed to its limit is heard; left alone, nobody hears it behind the manager's door */
  pushHeard: 20,
  pullSec: 4, shutSec: 3, seizeSec: 2,
} as const;

export const BOX_SPOTS = ['alley', 'corridor', 'offices', 'security', 'manager'] as const;
export const CASE_SIZE = { width: 3, depth: 1.2, height: 1.1 };

/** Where the guards and officers walk: every line between two of these is clear floor, doorway or stair */
const WALKS = [
  'street front lobby', 'far_alley alley_mouth alley back corridor', 'lobby floor_w floor_m floor_e aisle_e stair_foot stair_top balcony gallery_w gallery offices',
  'lobby aisle_w aisle_1 aisle_2 aisle_e', 'floor_w aisle_1', 'floor_m aisle_2', 'lobby staff_door corridor corridor_e', 'offices offices_w',
  'offices security manager_door manager_n manager_s at_safe',
].map((line) => line.split(' '));

export type Walk = { nodes: Record<string, Vec3>; next: Record<string, string[]> };
export interface GemPlaces {
  cases: Vec3[];
  safe: Vec3 & { yaw: number };
  boxes: (Vec3 & { yaw: number })[];
  /** The breaker box (#798), at eye height */
  breaker: Vec3 & { yaw: number };
  walk: Walk;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export function gemPlaces(city: CityConfig): GemPlaces | null {
  const site = city.sites.find(({ id }) => id === GEM_ID);
  const shell = city.buildings.find(({ id }) => id === GEM_ID);
  if (!site || !shell) return null;
  const at = (id: string) => {
    const n = site.nodes[id];
    if (!n) throw new Error(`Gem Exchange has no node ${id}`);
    return { x: n.x, y: n.baseY ?? 0, z: n.z, yaw: n.yaw };
  };
  const walk: Walk = { nodes: {}, next: {} };
  for (const line of WALKS) line.forEach((id, i) => {
    walk.nodes[id] = at(`walk_${id}`);
    const next = walk.next[id] ??= [];
    for (const other of [line[i - 1], line[i + 1]]) if (other && !next.includes(other)) next.push(other);
  });
  return {
    cases: [0, 1, 2, 3, 4, 5].map((i) => at(`case_${i}`)),
    safe: at('safe'),
    breaker: at('breaker'),
    boxes: BOX_SPOTS.map((spot) => at(`alarm_${spot}`)),
    walk,
    bounds: { minX: shell.x - shell.width / 2, maxX: shell.x + shell.width / 2, minZ: shell.z - shell.depth / 2, maxZ: shell.z + shell.depth / 2 },
  };
}

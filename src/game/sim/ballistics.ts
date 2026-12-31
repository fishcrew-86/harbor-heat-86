import type { Air } from './weather';
import type { AgentState, CityConfig, RampDef, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { TunnelDef } from '../data/tunnels';
import { inOpening, tunnelFloorBoxes, tunnelRamps } from './belowGround';
import { reachesDriver } from './driverHit';
import { sampleRampSurface, type SolidBox } from './math';
import type { Pedestrian } from './pedestrians';

/** Upright cylinder used as a person's hitbox (metres). */
export const AGENT_HIT_RADIUS = 0.38;
export const AGENT_HIT_HEIGHT = 1.8;
/** Around each joint of someone lying down */
const LIMB_HIT_RADIUS = 0.2;

export interface RayHit {
  /** Distance along the ray (metres) */
  t: number;
  point: Vec3;
  kind: 'agent' | 'vehicle' | 'world' | 'none';
  /** The agent hit; null when it was a civilian */
  agent: AgentState | null;
  vehicle: VehicleState | null;
  civilian?: Pedestrian;
  /** The friend hit (#720): their peer id */
  friend?: string;
  /** The traffic car hit (#750): its id in the fleet. `vehicle` is null then. */
  traffic?: number;
  /** How much of the bullet reaches whoever drives the vehicle hit (#750), 0..1: none past the engine. Not set when nobody does. */
  driver?: number;
}

/** What it takes to hit a car */
type CarBox = { archetype: VehicleArchetypeId; pos: Vec3; yaw: number };

export interface RayWorld {
  /** Walls, props, barricades, and walkable floor slabs (see buildShotFloorBoxes) */
  colliders: readonly SolidBox[];
  /** Sloped ramp surfaces, tested by sampling along the ray */
  ramps?: readonly RampDef[];
  /** Below the street: their openings let a shot through the ground */
  tunnels?: readonly TunnelDef[];
  vehicles: readonly VehicleState[];
  agents: readonly AgentState[];
  /** Pedestrians who can be shot (#639). Left out of sight checks. */
  civilians?: readonly Pedestrian[];
  /** Never hit this agent (the shooter) */
  ignoreAgentId: string | null;
  /** Today's weather, for people's eyes and ears (#864). Bullets don't mind it. */
  air?: Air;
  /** Friends on foot, where you see them (#720) */
  friends?: readonly { id: string; pos: Vec3 }[];
  /** Civilian traffic (#750) */
  traffic?: readonly ({ id: number } & CarBox)[];
}

/** Slab test: distance where the ray enters the box, or null. A ray starting inside a box ignores that box. */
function rayAabb(o: Vec3, d: Vec3, minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, maxT: number): number | null {
  let t0 = 0;
  let t1 = maxT;
  const axes: [number, number, number, number][] = [
    [o.x, d.x, minX, maxX],
    [o.y, d.y, minY, maxY],
    [o.z, d.z, minZ, maxZ],
  ];
  for (const [oa, da, lo, hi] of axes) {
    if (Math.abs(da) < 1e-9) {
      if (oa < lo || oa > hi) return null;
      continue;
    }
    let ta = (lo - oa) / da;
    let tb = (hi - oa) / da;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return t0 > 0 ? t0 : null;
}

/**
 * First entry of the ray into a capped upright cylinder (a person), or null: through the side wall, or through
 * the top/bottom cap (steep shots from a deck above, straight up/down rays). A ray that starts inside the body
 * hits at t = 0 only if it is heading into it (point-blank target in front); one heading out (a bystander
 * touching the shooter from behind or beside) is ignored.
 */
function rayCylinder(o: Vec3, d: Vec3, cx: number, cz: number, y0: number, y1: number, r: number, maxT: number): number | null {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const r2 = r * r;
  const a = d.x * d.x + d.z * d.z;
  if (ox * ox + oz * oz <= r2 && o.y >= y0 && o.y <= y1) {
    // Heading into it: the body's axis lies ahead along the shot (5 cm margin, so someone exactly beside the
    // shooter, or behind, never counts).
    return ox * d.x + oz * d.z < -0.05 * Math.sqrt(a) ? 0 : null;
  }
  let best: number | null = null;
  const take = (t: number) => {
    if (t > 0 && t <= maxT && (best === null || t < best)) best = t;
  };
  // Side wall
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z);
    const c = ox * ox + oz * oz - r2;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * t;
      if (y >= y0 && y <= y1) take(t);
    }
  }
  // Caps: the top when coming down from above, the bottom when coming up from below
  if (Math.abs(d.y) > 1e-9) {
    const capY = d.y < 0 ? y1 : y0;
    const t = (capY - o.y) / d.y;
    const px = ox + d.x * t;
    const pz = oz + d.z * t;
    if (px * px + pz * pz <= r2) take(t);
  }
  return best;
}

/** Where the ray enters a car's body, or null */
function rayCar(o: Vec3, d: Vec3, v: CarBox, maxT: number): number | null {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  if (!spec) return null;
  // Into the car's own frame (x = across, z = along), where its body is an axis-aligned box.
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const rx = o.x - v.pos.x;
  const rz = o.z - v.pos.z;
  const lo = { x: rx * c - rz * s, y: o.y, z: rx * s + rz * c };
  const ld = { x: d.x * c - d.z * s, y: d.y, z: d.x * s + d.z * c };
  const hw = spec.width * 0.5;
  const hl = spec.length * 0.5;
  return rayAabb(lo, ld, -hw, hw, v.pos.y, v.pos.y + spec.height, -hl, hl, maxT);
}

/**
 * Casts a ray (unit `dir`) up to `maxDist` and returns the first thing it meets: a wall or prop (static
 * colliders and bridge barricades), a vehicle body (and its driver, when the bullet reaches them), a person
 * on foot, or the ground plane. Hits closer than `minDist` are skipped (camera rays start behind the player).
 */
export function castRay(world: RayWorld, origin: Vec3, dir: Vec3, maxDist: number, minDist = 0): RayHit {
  let best: RayHit = { t: maxDist, point: at(origin, dir, maxDist), kind: 'none', agent: null, vehicle: null };
  const consider = (t: number | null, kind: RayHit['kind'], agent: AgentState | null, vehicle: VehicleState | null, civilian?: Pedestrian, friend?: string, traffic?: number) => {
    if (t === null || t < minDist || t >= best.t || (t === best.t && best.kind !== 'none')) return;
    best = { t, point: at(origin, dir, t), kind, agent, vehicle, civilian, friend, traffic };
  };

  for (const b of world.colliders) {
    consider(rayAabb(origin, dir, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ, best.t), 'world', null, null);
  }

  for (const v of world.vehicles) {
    const t = rayCar(origin, dir, v, best.t);
    if (t === null) continue;
    const driver = v.driverId ? world.agents.find((a) => a.id === v.driverId && a.alive && a.id !== world.ignoreAgentId) ?? null : null;
    const reach = v.driverId ? reachesDriver(origin, dir, v) : undefined;
    consider(t, driver && reach ? 'agent' : 'vehicle', reach ? driver : null, v);
    if (best.vehicle === v) best.driver = reach;
  }

  for (const c of world.traffic ?? []) consider(rayCar(origin, dir, c, best.t), 'vehicle', null, null, undefined, undefined, c.id);

  for (const a of world.agents) {
    if (!a.alive || a.vehicleId || a.id === world.ignoreAgentId) continue;
    consider(rayCylinder(origin, dir, a.pos.x, a.pos.z, a.pos.y, a.pos.y + AGENT_HIT_HEIGHT, AGENT_HIT_RADIUS, best.t), 'agent', a, null);
  }

  for (const f of world.friends ?? []) {
    consider(rayCylinder(origin, dir, f.pos.x, f.pos.z, f.pos.y, f.pos.y + AGENT_HIT_HEIGHT, AGENT_HIT_RADIUS, best.t), 'agent', null, null, undefined, f.id);
  }

  for (const p of world.civilians ?? []) {
    if (!p.near || p.state === 'dead') continue;
    if (!p.ragdoll) {
      const height = AGENT_HIT_HEIGHT * p.scale;
      consider(rayCylinder(origin, dir, p.pos.x, p.pos.z, p.pos.y, p.pos.y + height, AGENT_HIT_RADIUS, best.t), 'agent', null, null, p);
      continue;
    }
    // knocked down: a small target around each joint
    for (const q of p.ragdoll.points) {
      consider(rayCylinder(origin, dir, q.x, q.z, q.y - LIMB_HIT_RADIUS, q.y + LIMB_HIT_RADIUS, LIMB_HIT_RADIUS, best.t), 'agent', null, null, p);
    }
  }

  // Ground plane (street level); raised decks and bridges are slabs in `colliders`, ramps are sampled.
  // Below ground a shot meets the tunnel's own walls, slabs and ramps, and it goes through the street where that is open.
  const street = dir.y < -1e-6 ? -origin.y / dir.y : -1;
  if (street >= 0 && !(world.tunnels && inOpening(world.tunnels, origin.x + dir.x * street, origin.z + dir.z * street))) {
    consider(street, 'world', null, null);
  }
  if (world.tunnels) for (const r of tunnelRamps(world.tunnels)) consider(rayRamp(origin, dir, r, Math.min(best.t, maxDist)), 'world', null, null);
  for (const r of world.ramps ?? []) consider(rayRamp(origin, dir, r, Math.min(best.t, maxDist)), 'world', null, null);

  return best;
}

/**
 * Where the ray first enters a ramp's solid wedge (base level up to the sloped surface), or null: down through
 * the driving surface, or level through the tall back face or a side. Sampled every 0.25 m, then bisected to
 * the entry point. A ray that starts inside the wedge only counts if it leaves and enters again.
 */
function rayRamp(o: Vec3, d: Vec3, r: RampDef, maxT: number): number | null {
  // Skip ramps the ray passes nowhere near (distance in plan view from the ramp centre to the ray).
  const reach = Math.hypot(r.length, r.width) * 0.5 + 0.5;
  const hz = Math.hypot(d.x, d.z);
  if (hz > 1e-6) {
    const tc = ((r.x - o.x) * d.x + (r.z - o.z) * d.z) / (hz * hz);
    const t = Math.max(0, Math.min(maxT, tc));
    if (Math.hypot(o.x + d.x * t - r.x, o.z + d.z * t - r.z) > reach) return null;
  } else if (Math.hypot(o.x - r.x, o.z - r.z) > reach) {
    return null;
  }
  const inside = (t: number): boolean => {
    const hit = sampleRampSurface(r, o.x + d.x * t, o.z + d.z * t);
    if (!hit) return false;
    const y = o.y + d.y * t;
    return y <= hit.y && y >= r.baseY;
  };
  const step = 0.25;
  let prevT = 0;
  let prevIn = inside(0);
  for (let t = step; t <= maxT + step - 1e-6; t += step) {
    const tt = Math.min(t, maxT);
    const cur = inside(tt);
    if (cur && !prevIn) {
      let lo = prevT;
      let hi = tt;
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) * 0.5;
        if (inside(m)) hi = m;
        else lo = m;
      }
      return hi;
    }
    prevT = tt;
    prevIn = cur;
    if (tt >= maxT) break;
  }
  return null;
}

/** Garage deck and bridge floors as thin solid slabs, so bullets stop on (and under) them. */
export function buildShotFloorBoxes(city: CityConfig): SolidBox[] {
  const out: SolidBox[] = [];
  for (const d of city.decks) {
    out.push({ id: `${d.id}_floor`, minX: d.x - d.width * 0.5, maxX: d.x + d.width * 0.5, minY: d.topY - Math.max(0.15, d.thickness), maxY: d.topY, minZ: d.z - d.depth * 0.5, maxZ: d.z + d.depth * 0.5 });
  }
  for (const br of city.bridges) {
    out.push({ id: `${br.id}_floor`, minX: br.x - br.lengthX * 0.5, maxX: br.x + br.lengthX * 0.5, minY: br.topY - Math.max(0.15, br.thickness), maxY: br.topY, minZ: br.z - br.widthZ * 0.5, maxZ: br.z + br.widthZ * 0.5 });
  }
  if (city.tunnels) out.push(...tunnelFloorBoxes(city.tunnels));
  return out;
}

function at(o: Vec3, d: Vec3, t: number): Vec3 {
  return { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
}

const GOLDEN_ANGLE = 2.39996;
/**
 * Bullet `i` of `count` in a shot, strayed from `dir` by up to `spread` (a slope). A shotgun's pellets fill the
 * circle evenly with the first dead centre; single bullets wander from shot to shot. No randomness, so replays agree.
 */
export function strayed(dir: Vec3, spread: number, i: number, count: number, shot: number): Vec3 {
  if (spread === 0) return dir;
  const r = spread * Math.sqrt(count > 1 ? i / (count - 1) : (shot * 0.618034) % 1);
  const angle = GOLDEN_ANGLE * (i + shot);
  // sideways and upward from the aim; straight up or down, any sideways will do
  const flat = Math.hypot(dir.x, dir.z);
  const side = flat > 1e-4 ? { x: dir.z / flat, z: -dir.x / flat } : { x: 1, z: 0 };
  const up = { x: dir.y * side.z, y: dir.z * side.x - dir.x * side.z, z: -dir.y * side.x };
  const a = Math.cos(angle) * r;
  const b = Math.sin(angle) * r;
  const x = dir.x + side.x * a + up.x * b;
  const y = dir.y + up.y * b;
  const z = dir.z + side.z * a + up.z * b;
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
}

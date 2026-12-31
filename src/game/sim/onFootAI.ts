import type { AgentState, Vec3 } from '../data/types';
import { HEAT } from '../data/heatRules';
import type { RayWorld } from './ballistics';
import { canSee, type SearchZone } from './perception';

/**
 * Stateless on-foot cop/guard/gang AI loop (Queue 2 independent MVP engine).
 * Intentionally kept behind a thin interface so ADR-029 (Mistreevous/Yuka) can replace it post-MVP.
 */

export type OnFootRole = 'guard' | 'police' | 'gang';
export type OnFootMode = 'patrol' | 'investigate' | 'chase' | 'shoot';

export interface OnFootGuardState {
  agentId: string;
  role: OnFootRole;
  mode: OnFootMode;
  waypoints: readonly Vec3[];
  waypointIndex: number;
  pauseSec: number;
  lastSeenPos: Vec3 | null;
  loseSightSec: number;
  fireCooldownSec: number;
  engageRangeM: number;
  shotDamage: number;
  fireIntervalSec: number;
}

export interface OnFootTarget {
  id: string;
  pos: Vec3;
  alive: boolean;
  hostile: boolean;
  heat: number;
}

export interface OnFootDecision {
  mode: OnFootMode;
  moveDir: { x: number; z: number };
  sprint: boolean;
  lookYaw: number;
  fireAt: Vec3 | null;
  targetId: string | null;
  damage: number;
}

const WAYPOINT_ARRIVE_M = 0.8;
const WAYPOINT_PAUSE_SEC = 1.5;
const LAST_SEEN_MEMORY_SEC = 6.0;
const SEARCH_ZONE_RANGE_M = 60.0;
const SEARCH_ZONE_HOLD_M = 2.0;

export function createOnFootGuard(
  agentId: string,
  role: OnFootRole,
  waypoints: readonly Vec3[],
  opts?: Partial<Pick<OnFootGuardState, 'engageRangeM' | 'shotDamage' | 'fireIntervalSec'>>
): OnFootGuardState {
  return {
    agentId,
    role,
    mode: 'patrol',
    waypoints: waypoints.map((w) => ({ ...w })),
    waypointIndex: 0,
    pauseSec: 0,
    lastSeenPos: null,
    loseSightSec: 0,
    fireCooldownSec: 0,
    engageRangeM: opts?.engageRangeM ?? (role === 'police' ? 16 : 14),
    shotDamage: opts?.shotDamage ?? (role === 'gang' ? 14 : 12),
    fireIntervalSec: opts?.fireIntervalSec ?? 0.9,
  };
}

function isTargetValidForRole(role: OnFootRole, t: OnFootTarget): boolean {
  if (!t.alive) return false;
  if (role === 'police') return t.hostile || t.heat >= HEAT.shoot;
  return t.hostile;
}

function steerXZ(from: Vec3, to: Vec3): { dx: number; dz: number; dist: number; yaw: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  const yaw = dist > 1e-6 ? Math.atan2(dx, dz) : 0;
  return { dx, dz, dist, yaw };
}

export function stepOnFootGuard(
  guard: OnFootGuardState,
  observer: AgentState,
  targets: readonly OnFootTarget[],
  zones: readonly SearchZone[],
  hour: number,
  world: RayWorld,
  dt: number
): OnFootDecision {
  const idle = (mode: OnFootMode, lookYaw = observer.yaw): OnFootDecision => ({
    mode,
    moveDir: { x: 0, z: 0 },
    sprint: false,
    lookYaw,
    fireAt: null,
    targetId: null,
    damage: 0,
  });

  if (!observer.alive) return idle(guard.mode);
  guard.fireCooldownSec = Math.max(0, guard.fireCooldownSec - Math.max(0, dt));

  // 1. Check LOS to nearest valid hostile target
  let visibleTarget: OnFootTarget | null = null;
  let bestDist = Infinity;
  for (const t of targets) {
    if (!isTargetValidForRole(guard.role, t)) continue;
    const dist = Math.hypot(t.pos.x - observer.pos.x, t.pos.z - observer.pos.z);
    if (dist >= bestDist) continue;
    const aimPoint: Vec3 = { x: t.pos.x, y: t.pos.y + 1.0, z: t.pos.z };
    if (canSee(observer, aimPoint, hour, world)) {
      bestDist = dist;
      visibleTarget = t;
    }
  }

  if (visibleTarget) {
    guard.lastSeenPos = { ...visibleTarget.pos };
    guard.loseSightSec = 0;
    const { dx, dz, dist, yaw } = steerXZ(observer.pos, visibleTarget.pos);
    if (dist <= guard.engageRangeM) {
      guard.mode = 'shoot';
      const canFire = guard.fireCooldownSec <= 0;
      if (canFire) guard.fireCooldownSec = guard.fireIntervalSec;
      return {
        mode: 'shoot',
        moveDir: { x: 0, z: 0 },
        sprint: false,
        lookYaw: yaw,
        fireAt: canFire ? { ...visibleTarget.pos } : null,
        targetId: visibleTarget.id,
        damage: canFire ? guard.shotDamage : 0,
      };
    }
    guard.mode = 'chase';
    return {
      mode: 'chase',
      moveDir: dist > 1e-6 ? { x: dx / dist, z: dz / dist } : { x: 0, z: 0 },
      sprint: true,
      lookYaw: yaw,
      fireAt: null,
      targetId: visibleTarget.id,
      damage: 0,
    };
  }

  // 2. Investigate last seen position while memory is fresh
  if (guard.lastSeenPos) {
    guard.loseSightSec += Math.max(0, dt);
    const { dx, dz, dist, yaw } = steerXZ(observer.pos, guard.lastSeenPos);
    if (guard.loseSightSec >= LAST_SEEN_MEMORY_SEC || dist <= 1.2) {
      guard.lastSeenPos = null;
    } else {
      guard.mode = 'investigate';
      return {
        mode: 'investigate',
        moveDir: { x: dx / dist, z: dz / dist },
        sprint: false,
        lookYaw: yaw,
        fireAt: null,
        targetId: null,
        damage: 0,
      };
    }
  }

  // 3. Investigate nearest Search Zone within range (police & guards)
  if (guard.role !== 'gang' && zones.length > 0) {
    let bestZone: SearchZone | null = null;
    let bestZoneDist = SEARCH_ZONE_RANGE_M;
    for (const z of zones) {
      const d = Math.hypot(z.pos.x - observer.pos.x, z.pos.z - observer.pos.z);
      if (d < bestZoneDist) {
        bestZoneDist = d;
        bestZone = z;
      }
    }
    if (bestZone) {
      guard.mode = 'investigate';
      const { dx, dz, dist, yaw } = steerXZ(observer.pos, bestZone.pos);
      if (dist <= SEARCH_ZONE_HOLD_M) return idle('investigate', yaw);
      return {
        mode: 'investigate',
        moveDir: { x: dx / dist, z: dz / dist },
        sprint: false,
        lookYaw: yaw,
        fireAt: null,
        targetId: null,
        damage: 0,
      };
    }
  }

  // 4. Patrol waypoints
  guard.mode = 'patrol';
  if (guard.waypoints.length === 0) return idle('patrol');
  const wp = guard.waypoints[guard.waypointIndex % guard.waypoints.length];
  const { dx, dz, dist, yaw } = steerXZ(observer.pos, wp);
  if (dist <= WAYPOINT_ARRIVE_M) {
    guard.pauseSec += Math.max(0, dt);
    if (guard.pauseSec >= WAYPOINT_PAUSE_SEC) {
      guard.pauseSec = 0;
      if (guard.waypoints.length > 1) {
        guard.waypointIndex = (guard.waypointIndex + 1) % guard.waypoints.length;
      }
    }
    return idle('patrol');
  }
  guard.pauseSec = 0;
  return {
    mode: 'patrol',
    moveDir: { x: dx / dist, z: dz / dist },
    sprint: false,
    lookYaw: yaw,
    fireAt: null,
    targetId: null,
    damage: 0,
  };
}

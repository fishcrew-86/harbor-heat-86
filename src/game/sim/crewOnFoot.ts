import type { AgentState, PlayerInput, Vec3, VehicleState } from '../data/types';
import { HEAT } from '../data/heatRules';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { RayWorld } from './ballistics';
import { isRaidCrew } from './frontRaidTeam';
import { canSee, type SearchZone } from './perception';
import { createOnFootGuard, stepOnFootGuard, type OnFootDecision, type OnFootGuardState } from './onFootAI';

/**
 * Police and gang drivers step out of their cars and act on foot (#461).
 *
 * The drivers already exist as crew characters riding in their cars; this decides when one gets out, steers them on
 * foot with the shared on-foot brain (onFootAI), and walks them back to their car when you're gone. simulation.ts only
 * calls `updateSeats`, `step` and `aimShot`, and applies the results.
 */

/** Police get out when their cruiser is this close to you, slow, and you have Heat and are on foot or stopped */
export const POLICE_OUT_M = 15;
/** Hostile gangs get out when this close to you while you're on foot */
export const GANG_OUT_M = 20;
/** Their car must be this slow to get out (m/s); the car brakes once the driver leaves */
const OUT_MAX_CAR_SPEED = 8;
/** You count as stopped in a car below this (m/s) */
const PLAYER_STOPPED = 3.5;
/** They head back to their car once you're this far away, or driving faster than BACK_IN_PLAYER_SPEED */
export const BACK_IN_M = 40;
const BACK_IN_PLAYER_SPEED = 8;
/** Close enough to the car to get back in */
const SEAT_REACH_M = 1.4;
/** A cop running in to arrest stops this close, inside the bust radius */
const ARREST_STOP_M = 1.1;
/** The officers who aren't cuffing you stay this far off */
const STAND_OFF_M = 4;
/** How far an arresting cop notices you */
const ARREST_SIGHT_M = 30;
/** Turn rate on foot (rad/s), so they don't snap round */
const TURN_RATE = 7;
/** Stay out at least this long before heading back, so they don't hop in and out */
const MIN_OUT_SEC = 2;

export interface CrewMember {
  agentId: string;
  carId: string;
  guard: OnFootGuardState;
  returning: boolean;
  outSec: number;
}

export interface CrewContext {
  local: AgentState;
  localCar: VehicleState | null;
  heat: number;
  /** Police don't work the Outskirts (no busts there), so they stay in their cars */
  inOutskirts: boolean;
  /** You lie critically injured (#47). `bust`: police come to cuff you, and `officer` is the one who does; everyone else is done with you. */
  down?: { bust: boolean; officer: string | null } | null;
}

function flat(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Whether a police or gang driver should step out of their car now */
export function wantsOut(bot: AgentState, car: VehicleState, ctx: CrewContext): boolean {
  if (!bot.alive || !bot.isBot || bot.isFleetDriver || car.disabled || car.impounded) return false;
  if (Math.abs(car.speed) > OUT_MAX_CAR_SPEED || !ctx.local.alive) return false;
  if (car.archetype === 'boat' || car.archetype === 'plane') return false;
  const d = flat(car.pos, ctx.local.pos);
  if (ctx.down && !(bot.isPolice && ctx.down.bust)) return false;
  if (bot.isPolice) {
    const stopped = !ctx.localCar || Math.abs(ctx.localCar.speed) < PLAYER_STOPPED;
    return ctx.heat >= HEAT.chase && !ctx.inOutskirts && d <= POLICE_OUT_M && stopped;
  }
  return !!bot.gang && !!bot.botHostileToLocal && !ctx.localCar && d <= GANG_OUT_M;
}

/** Whether someone on foot should give up and walk back to their car */
export function wantsBackIn(bot: AgentState, ctx: CrewContext): boolean {
  if (flat(bot.pos, ctx.local.pos) > BACK_IN_M) return true;
  if (ctx.localCar && Math.abs(ctx.localCar.speed) > BACK_IN_PLAYER_SPEED) return true;
  if (!ctx.local.alive || (ctx.down && !(bot.isPolice && ctx.down.bust))) return true;
  if (bot.isPolice) return (ctx.heat < HEAT.chase || ctx.inOutskirts) && !bot.botHostileToLocal;
  return !bot.botHostileToLocal;
}

/** Turn a world-space move direction into the on-foot stick input, facing `yaw` */
export function moveInput(yaw: number, dir: { x: number; z: number }, sprint: boolean, aim = false): Pick<PlayerInput, 'throttle' | 'steer' | 'strafe' | 'lookDeltaX' | 'lookDeltaY' | 'sprint' | 'aim'> {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  return {
    throttle: dir.x * fx + dir.z * fz,
    strafe: dir.x * rx + dir.z * rz,
    steer: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprint,
    aim,
  };
}

function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}

/** Where the driver stands after stepping out: beside the driver's door */
function doorSpot(car: VehicleState): Vec3 {
  const spec = VEHICLE_ARCHETYPES[car.archetype];
  const side = (spec ? spec.width * 0.5 : 1.0) + 0.7;
  return { x: car.pos.x + Math.cos(car.yaw) * side, y: car.pos.y, z: car.pos.z - Math.sin(car.yaw) * side };
}

/** 2D slab ray/segment intersection against axis-aligned box [-hx, hx] x [-hz, hz]. Returns entry t in [0, maxT] or null. */
function hitLocalBox(ox: number, oz: number, dx: number, dz: number, hx: number, hz: number, maxT: number): { enter: number; exit: number } | null {
  let t0 = 0;
  let t1 = maxT;
  const o = [ox, oz];
  const d = [dx, dz];
  const e = [hx, hz];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (Math.abs(o[i]) > e[i]) return null;
      continue;
    }
    let ta = (-e[i] - o[i]) / d[i];
    let tb = (e[i] - o[i]) / d[i];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return { enter: t0, exit: t1 };
}

/**
 * Steer an on-foot move direction cleanly around the nearest blocking vehicle OBB (#675).
 * Returns the original `dir` when no vehicle blocks the short look-ahead toward `target`.
 */
export function steerAroundVehicles(
  pos: Vec3,
  dir: { x: number; z: number },
  target: Vec3 | null,
  vehicles: readonly VehicleState[],
): { x: number; z: number } {
  const len = Math.hypot(dir.x, dir.z);
  if (len < 1e-6) return dir;
  const ndx = dir.x / len;
  const ndz = dir.z / len;
  const maxDist = target ? Math.min(3.5, flat(pos, target)) : 3.5;
  if (maxDist < 0.25) return dir;

  let blocker: {
    fx: number; fz: number; rx: number; rz: number;
    lx: number; lz: number; ldx: number; ldz: number;
    hx: number; hz: number; tEnter: number;
  } | null = null;

  for (const v of vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    if (!spec) continue;
    const dx = pos.x - v.pos.x;
    const dz = pos.z - v.pos.z;
    if (dx * dx + dz * dz > 100) continue;
    if (pos.y > v.pos.y + spec.height - 0.2 || pos.y + 1.8 < v.pos.y) continue;

    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    const lx = dx * rx + dz * rz;
    const lz = dx * fx + dz * fz;
    const ldx = ndx * rx + ndz * rz;
    const ldz = ndx * fx + ndz * fz;
    const hx = spec.width * 0.5 + 0.55;
    const hz = spec.length * 0.5 + 0.55;

    const hit = hitLocalBox(lx, lz, ldx, ldz, hx, hz, maxDist);
    if (!hit) continue;
    // Ignore vehicles we are already moving away from when grazing the inflated box
    if (hit.enter === 0 && lx * ldx + lz * ldz >= 0) continue;
    if (!blocker || hit.enter < blocker.tEnter) {
      blocker = { fx, fz, rx, rz, lx, lz, ldx, ldz, hx, hz, tEnter: hit.enter };
    }
  }

  if (!blocker) return dir;

  const { fx, fz, rx, rz, lx, lz, ldx, ldz, hx, hz } = blocker;
  let tx: number;
  let tz: number;
  if (target) {
    const tdx = target.x - (pos.x - (lx * rx + lz * fx));
    const tdz = target.z - (pos.z - (lx * rz + lz * fz));
    tx = tdx * rx + tdz * rz;
    tz = tdx * fx + tdz * fz;
  } else {
    tx = lx + ldx * 4;
    tz = lz + ldz * 4;
  }

  const cx = hx + 0.35;
  const cz = hz + 0.35;
  const corners: [number, number][] = [
    [cx, cz],
    [-cx, cz],
    [cx, -cz],
    [-cx, -cz],
  ];
  const innerX = hx - 0.15;
  const innerZ = hz - 0.15;
  const farEnough = corners.filter(([px, pz]) => Math.hypot(px - lx, pz - lz) >= 0.45);
  const clearCorners = farEnough.filter(([px, pz]) => {
    const sdx = px - lx;
    const sdz = pz - lz;
    return !hitLocalBox(lx, lz, sdx, sdz, innerX, innerZ, 1);
  });
  const candidates = clearCorners.length > 0 ? clearCorners : (farEnough.length > 0 ? farEnough : corners);

  const remDist = (c: [number, number]): number => {
    if (!hitLocalBox(c[0], c[1], tx - c[0], tz - c[1], innerX, innerZ, 1)) {
      return Math.hypot(tx - c[0], tz - c[1]);
    }
    let bestHop = Infinity;
    for (const c2 of corners) {
      if (c2 === c) continue;
      if (hitLocalBox(c[0], c[1], c2[0] - c[0], c2[1] - c[1], innerX, innerZ, 1)) continue;
      const d = Math.hypot(c2[0] - c[0], c2[1] - c[1]) + Math.hypot(tx - c2[0], tz - c2[1]);
      if (d < bestHop) bestHop = d;
    }
    return bestHop;
  };

  let best: [number, number] = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    // Tiny deterministic tie-breaker avoids front/rear oscillation on exact broadside cases
    const tie = c[1] < 0 ? 0.05 : 0;
    const score = Math.hypot(c[0] - lx, c[1] - lz) + remDist(c) + tie;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const slx = best[0] - lx;
  const slz = best[1] - lz;
  const slen = Math.hypot(slx, slz);
  if (slen < 1e-6) return dir;
  const wx = (slx * rx + slz * fx) / slen;
  const wz = (slx * rz + slz * fz) / slen;
  return { x: wx, z: wz };
}

export class CrewOnFoot {
  public readonly members = new Map<string, CrewMember>();

  /** Is this agent a police or gang member currently out of their car? */
  public isOut(agentId: string): boolean {
    return this.members.has(agentId);
  }

  /** Did someone get out of this car, and are they still on foot? */
  public leftCar(carId: string): boolean {
    for (const m of this.members.values()) if (m.carId === carId) return true;
    return false;
  }

  public clear(): void {
    this.members.clear();
  }

  /**
   * Get drivers out, and back in. Returns who stepped out, with a line for the event log.
   */
  public updateSeats(agents: readonly AgentState[], vehicles: VehicleState[], ctx: CrewContext, dt: number): { agentId: string; text: string }[] {
    const events: { agentId: string; text: string }[] = [];
    // Forget anyone who left the world, died, or was put back in a car by something else (respawn, retire)
    for (const [id, m] of this.members) {
      const a = agents.find((x) => x.id === id);
      if (!a || !a.alive || a.vehicleId) this.members.delete(id);
      else m.outSec += dt;
    }
    for (const bot of agents) {
      if (!bot.isBot || bot.isFleetDriver || (!bot.isPolice && !bot.gang) || isRaidCrew(bot.id)) continue; // a raid crew is there for the safe (#517)
      const m = this.members.get(bot.id);
      if (!m) {
        if (!bot.vehicleId) continue;
        const car = vehicles.find((v) => v.id === bot.vehicleId);
        if (!car || car.driverId !== bot.id || !wantsOut(bot, car, ctx)) continue;
        car.driverId = null;
        car.sirenActive = car.archetype === 'police' && ctx.heat >= HEAT.chase;
        bot.vehicleId = null;
        bot.pos = doorSpot(car);
        bot.vel = { x: 0, y: 0, z: 0 };
        bot.yaw = Math.atan2(ctx.local.pos.x - bot.pos.x, ctx.local.pos.z - bot.pos.z);
        bot.grounded = true;
        this.members.set(bot.id, {
          agentId: bot.id,
          carId: car.id,
          guard: createOnFootGuard(bot.id, bot.isPolice ? 'police' : 'gang', []),
          returning: false,
          outSec: 0,
        });
        events.push({ agentId: bot.id, text: bot.isPolice ? `${bot.name} is out of the cruiser on foot!` : `${bot.name} jumped out. They're coming for you!` });
        continue;
      }
      const car = vehicles.find((v) => v.id === m.carId);
      if (!m.returning && m.outSec >= MIN_OUT_SEC && wantsBackIn(bot, ctx)) m.returning = true;
      else if (m.returning && !wantsBackIn(bot, ctx)) m.returning = false;
      if (!m.returning || !car) continue;
      if (car.disabled || car.impounded || (car.driverId && car.driverId !== bot.id)) continue;
      if (flat(bot.pos, doorSpot(car)) <= SEAT_REACH_M || flat(bot.pos, car.pos) <= SEAT_REACH_M) {
        car.driverId = bot.id;
        bot.vehicleId = car.id;
        bot.aiming = false;
        bot.pos = { ...car.pos };
        this.members.delete(bot.id);
      }
    }
    return events;
  }

  /**
   * One on-foot decision for a crew member who is out of their car: where to move, and whether to fire.
   * The caller steps the body with the returned input and resolves the shot.
   */
  public step(
    bot: AgentState,
    vehicles: readonly VehicleState[],
    ctx: CrewContext,
    hour: number,
    zones: readonly SearchZone[],
    sight: RayWorld,
    dt: number
  ): { input: ReturnType<typeof moveInput>; decision: OnFootDecision } {
    const m = this.members.get(bot.id)!;
    const car = vehicles.find((v) => v.id === m.carId);
    let decision: OnFootDecision;
    let steerTarget: Vec3 | null = null;
    const still: OnFootDecision = { mode: 'patrol', moveDir: { x: 0, z: 0 }, sprint: false, lookYaw: bot.yaw, fireAt: null, targetId: null, damage: 0 };
    if (m.returning && car && !car.disabled && !(car.driverId && car.driverId !== bot.id)) {
      // Head for the driver's door, not the middle of the car (the car body would hold them off its nose)
      const door = doorSpot(car);
      steerTarget = door;
      const dx = door.x - bot.pos.x, dz = door.z - bot.pos.z, d = Math.hypot(dx, dz) || 1;
      decision = { ...still, mode: 'patrol', moveDir: { x: dx / d, z: dz / d }, sprint: d > 6, lookYaw: Math.atan2(dx, dz) };
    } else if (bot.isPolice && ctx.down?.bust) {
      steerTarget = ctx.local.pos;
      decision = this.cuff(bot, ctx, still);
    } else if (bot.isPolice && ctx.heat < HEAT.shoot && !bot.botHostileToLocal) {
      steerTarget = ctx.local.pos;
      decision = this.arrest(bot, m, ctx, hour, zones, sight, dt) ?? still;
    } else {
      const target = { id: ctx.local.id, pos: ctx.local.pos, alive: ctx.local.alive && !ctx.down, hostile: !!bot.botHostileToLocal, heat: ctx.heat };
      // your own car doesn't hide you: they shoot it to a stop with you in it (#750)
      const open = { ...sight, vehicles: sight.vehicles.filter((v) => v.id !== ctx.local.vehicleId) };
      decision = stepOnFootGuard(m.guard, bot, [target], zones, hour, open, dt);
      steerTarget = m.guard.lastSeenPos ?? ctx.local.pos;
    }
    if (decision.moveDir.x !== 0 || decision.moveDir.z !== 0) {
      decision.moveDir = steerAroundVehicles(bot.pos, decision.moveDir, steerTarget, vehicles);
      if (m.returning) decision.lookYaw = Math.atan2(decision.moveDir.x, decision.moveDir.z);
    }
    bot.yaw = turnToward(bot.yaw, decision.lookYaw, TURN_RATE * dt);
    return { input: moveInput(bot.yaw, decision.moveDir, decision.sprint, decision.mode === 'shoot'), decision };
  }

  /** You are on the ground: one officer walks over to cuff you, and the others stand off */
  private cuff(bot: AgentState, ctx: CrewContext, still: OnFootDecision): OnFootDecision {
    const dx = ctx.local.pos.x - bot.pos.x, dz = ctx.local.pos.z - bot.pos.z, d = Math.hypot(dx, dz);
    const lookYaw = d > 1e-6 ? Math.atan2(dx, dz) : bot.yaw;
    if (d <= (ctx.down!.officer === bot.id ? ARREST_STOP_M : STAND_OFF_M)) return { ...still, mode: 'chase', lookYaw };
    return { ...still, mode: 'chase', moveDir: { x: dx / d, z: dz / d }, lookYaw };
  }

  /** Below Heat 3 a cop runs in to arrest you rather than shoot: the bust timer does the rest */
  private arrest(bot: AgentState, m: CrewMember, ctx: CrewContext, hour: number, zones: readonly SearchZone[], sight: RayWorld, dt: number): OnFootDecision | null {
    const you = ctx.local.pos;
    const dx = you.x - bot.pos.x, dz = you.z - bot.pos.z, d = Math.hypot(dx, dz);
    const yaw = d > 1e-6 ? Math.atan2(dx, dz) : bot.yaw;
    // Facing doesn't matter for noticing someone you just pulled over: check line of sight as if facing them
    const facing = { ...bot, yaw };
    if (d <= ARREST_SIGHT_M && canSee(facing, { x: you.x, y: you.y + 1, z: you.z }, hour, sight)) {
      m.guard.lastSeenPos = { ...you };
      m.guard.loseSightSec = 0;
      if (d <= ARREST_STOP_M) return { mode: 'chase', moveDir: { x: 0, z: 0 }, sprint: false, lookYaw: yaw, fireAt: null, targetId: ctx.local.id, damage: 0 };
      return { mode: 'chase', moveDir: { x: dx / d, z: dz / d }, sprint: d > 3, lookYaw: yaw, fireAt: null, targetId: ctx.local.id, damage: 0 };
    }
    // Lost sight: search where they last saw you
    return stepOnFootGuard(m.guard, bot, [], zones, hour, sight, dt);
  }
}

/**
 * Where an on-foot shot goes. Close shots land more often; a miss is aimed a little wide so the tracer reads as a
 * miss. `roll` in [0, 1) comes from the caller so the sim stays deterministic.
 */
export function aimShot(from: Vec3, target: Vec3, roll: number): { dir: Vec3; range: number; aimedToHit: boolean } {
  const to = { x: target.x, y: target.y + 1.2, z: target.z };
  const dist = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
  const hitChance = Math.max(0.3, Math.min(0.8, 1 - dist / 25));
  const aimedToHit = roll < hitChance;
  if (!aimedToHit) {
    // Wide by about a body width to the side and a little high
    const side = roll < (1 + hitChance) / 2 ? 1 : -1;
    const fx = (to.x - from.x) / dist, fz = (to.z - from.z) / dist;
    to.x += -fz * 0.9 * side;
    to.z += fx * 0.9 * side;
    to.y += 0.35;
  }
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { dir: { x: dx / len, y: dy / len, z: dz / len }, range: len + 20, aimedToHit };
}

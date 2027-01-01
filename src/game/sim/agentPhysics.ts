import { MAINLAND } from '../data/exchangeTerrain';
import { resolveRampSides, resolveStairRails } from './rampSides';
import type { AgentState, CityConfig, ItemEntity, PlayerInput, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { handsBusy } from './maskUp';
import { duckUnderCeiling } from './belowGround';
import {
  clamp,
  distXZ,
  getContainingInteriorBuilding,
  querySupportSurface,
  resolveHorizontalCollisions,
  type SolidBox,
  perches,
} from './math';

export const AGENT_RADIUS = 0.48;
/** How far the walk cycle (`walkPhase`) runs a metre walked; a friend's drawn walk and footsteps run at the same rate */
export const WALK_PHASE_PER_M = 2.2;
const AGENT_HEIGHT = 1.75;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 8.6;
/** Walking speed multiplier while aiming (no sprinting) */
const AIM_SPEED_K = 0.55;
const GRAVITY = 22.0;
/** Take-off speed (m/s): about a 1.1 m hop, enough for a kerb, crate or low wall */
const JUMP_SPEED = 7.0;
/** Ground acceleration toward the wanted velocity, speeding up and slowing down (m/s^2) */
const GROUND_ACCEL = 42;
const GROUND_DECEL = 60;
/** Steering in the air is weak: you commit to a jump */
const AIR_ACCEL = 9;
/** Mouse-look sensitivity (radians per pixel). The renderer uses the same values to preview un-simulated look. */
export const LOOK_SENS_X = 0.0026;
export const LOOK_SENS_Y = 0.0024;
export const PITCH_LIMIT = 1.22;
/** How far past the edge of a thing your middle can be while you still stand on it (m) */
const PERCH_LEAN = 0.1;

/**
 * WASD + mouse-look on-foot locomotion: W/S walk forward/back, A/D strafe left/right relative to where the
 * player faces (the mouse turns), Shift sprints, Space jumps, holding aim slows the walk. Speed ramps up and
 * down quickly instead of snapping. Also tracks whether the agent is inside one of the 5 Walkable Hero
 * Interiors for the First-Person camera mode.
 */
export function stepAgentOnFoot(
  agent: AgentState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'strafe' | 'lookDeltaX' | 'lookDeltaY' | 'sprint'> & Partial<Pick<PlayerInput, 'jump' | 'aim'>>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  carryWeightPenalty = 1.0
): void {
  if (!agent.alive) return;

  // Mouse look (if pointer locked / dragging) + keyboard turn fallback (steer without strafe, e.g. the harness)
  if (Math.abs(input.lookDeltaX) > 1e-4 || Math.abs(input.lookDeltaY) > 1e-4) {
    agent.yaw -= input.lookDeltaX * LOOK_SENS_X;
    agent.pitch = clamp(agent.pitch - input.lookDeltaY * LOOK_SENS_Y, -PITCH_LIMIT, PITCH_LIMIT);
  } else if (Math.abs(input.strafe) < 0.05 && Math.abs(input.steer) > 0.05) {
    agent.yaw -= input.steer * 2.5 * dt;
  }

  agent.aiming = Boolean(input.aim && (!agent.isLocal || (agent.masked && !handsBusy(agent))));
  const grounded = agent.grounded ?? true;
  const baseSpeed = agent.aiming ? WALK_SPEED * AIM_SPEED_K : input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const speed = baseSpeed * carryWeightPenalty;
  const fwdInput = clamp(input.throttle, -0.8, 1.0);
  const strafeInput = clamp(input.strafe, -1.0, 1.0);

  // Facing and the player's right-hand side. Forward is (sin yaw, cos yaw); with +Y up, the right-hand side
  // of that is (-cos yaw, sin yaw), so D (+strafe) steps to the right on screen.
  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  const rightX = -Math.cos(agent.yaw);
  const rightZ = Math.sin(agent.yaw);

  let wx = fwdX * fwdInput + rightX * strafeInput;
  let wz = fwdZ * fwdInput + rightZ * strafeInput;
  const len = Math.hypot(wx, wz);
  if (len > 1) {
    wx /= len;
    wz /= len;
  }
  wx *= speed;
  wz *= speed;

  // Ease the horizontal velocity toward the wanted one (snappy, but no instant stop/start).
  const dvx = wx - agent.vel.x;
  const dvz = wz - agent.vel.z;
  const dv = Math.hypot(dvx, dvz);
  const speeding = wx * agent.vel.x + wz * agent.vel.z > 0 && Math.hypot(wx, wz) >= Math.hypot(agent.vel.x, agent.vel.z);
  const accel = grounded ? (speeding ? GROUND_ACCEL : GROUND_DECEL) : AIR_ACCEL;
  if (dv > 1e-6) {
    const k = Math.min(1, (accel * dt) / dv);
    agent.vel.x += dvx * k;
    agent.vel.z += dvz * k;
  }

  if (input.jump && grounded) {
    agent.vel.y = JUMP_SPEED;
    agent.grounded = false;
  }

  const previousX = agent.pos.x;
  const previousZ = agent.pos.z;
  agent.pos.x += agent.vel.x * dt;
  agent.pos.z += agent.vel.z * dt;

  agent.pos.x = clamp(agent.pos.x, -(city.worldHalfX - 3), city.worldHalfX - 3);
  agent.pos.z = clamp(agent.pos.z, -(city.worldHalfZ - 3), city.worldHalfZ - 3);

  const surf = querySupportSurface(city, agent.pos.x, agent.pos.z, agent.pos.y);
  let under: SolidBox[] = [];
  if (surf.isWater) {
    if (city.terrain) {
      const previous = querySupportSurface(city, previousX, previousZ, agent.pos.y);
      // Already on the water (shoved in by a car, say): step back to the nearest shore, or there is no way off (#475)
      const shore = previous.isWater ? nearestDryGround(city, { x: previousX, y: agent.pos.y, z: previousZ }, colliders) : null;
      agent.pos.x = shore?.x ?? previousX;
      agent.pos.z = shore?.z ?? previousZ;
      if (shore) agent.pos.y = shore.y;
      else if (!previous.isWater) agent.pos.y = previous.y;
      agent.vel.x = 0;
      agent.vel.z = 0;
    } else {
      const shoreZ = agent.pos.z < (city.canalMinZ + city.canalMaxZ) * 0.5 ? city.canalMinZ - 1.5 : city.canalMaxZ + 1.5;
      agent.pos.z = shoreZ;
      agent.pos.y = 0;
    }
    agent.vel.y = 0;
    agent.grounded = true;
  } else {
    const feetY = agent.pos.y;
    // above the ground: what is there to land or stand on? (#942)
    if (feetY > surf.y + 0.05) under = perches(colliders, agent.pos, AGENT_RADIUS, feetY, surf.y);
    const top = Math.max(-Infinity, ...under.filter((b) => agent.pos.x > b.minX - PERCH_LEAN && agent.pos.x < b.maxX + PERCH_LEAN && agent.pos.z > b.minZ - PERCH_LEAN && agent.pos.z < b.maxZ + PERCH_LEAN).map((b) => b.standY ?? b.maxY));
    agent.vel.y -= GRAVITY * dt;
    agent.pos.y += agent.vel.y * dt;
    if (agent.pos.y <= top && agent.vel.y <= 0) {
      agent.pos.y = top;
      agent.vel.y = 0;
      agent.grounded = true;
    } else if (agent.pos.y <= surf.y + 0.05 && agent.vel.y <= 0) {
      agent.pos.y = surf.y;
      agent.vel.y = 0;
      agent.grounded = true;
    } else {
      agent.grounded = false;
    }
  }

  duckUnderCeiling(city, agent, AGENT_HEIGHT, 0);
  // on a bench you reach no higher over things than from the ground beside it, so nothing is a step over a fence
  if (agent.grounded) agent.lastGroundY = under.length ? Math.min(surf.y, agent.pos.y) : agent.pos.y;
  const before = { x: agent.pos.x, z: agent.pos.z };
  // Horizontal resolution already allows a 0.50 m step. Only count the extra
  // clearance earned in the air, capped below the bridge and rooftop railings.
  const groundRef = agent.lastGroundY ?? agent.pos.y;
  const jumpProbeY = !agent.grounded && agent.pos.y > groundRef + 0.5
    ? Math.min(agent.pos.y - 0.5, groundRef + 0.3)
    : Math.min(agent.pos.y, groundRef);
  const probe = { x: agent.pos.x, y: jumpProbeY, z: agent.pos.z };
  resolveHorizontalCollisions(probe, AGENT_RADIUS, AGENT_HEIGHT, colliders, under);
  const railProbe = { x: probe.x, y: Math.min(agent.pos.y, groundRef), z: probe.z };
  resolveRampSides(railProbe, AGENT_RADIUS, AGENT_HEIGHT, city.ramps);
  resolveStairRails(railProbe, AGENT_RADIUS, AGENT_HEIGHT, city.ramps);
  agent.pos.x = railProbe.x;
  agent.pos.z = railProbe.z;
  // Pushed back by a wall: drop the velocity into it so the player slides along instead of sticking.
  const px = agent.pos.x - before.x;
  const pz = agent.pos.z - before.z;
  const push = Math.hypot(px, pz);
  if (push > 1e-5) {
    const nx = px / push;
    const nz = pz / push;
    const into = agent.vel.x * nx + agent.vel.z * nz;
    if (into < 0) {
      agent.vel.x -= into * nx;
      agent.vel.z -= into * nz;
    }
  }

  // Detect if agent stepped inside any of the 5 Walkable Hero Interiors
  const inside = getContainingInteriorBuilding(city, agent.pos);
  agent.insideBuildingId = inside ? inside.id : null;

  const horiz = Math.hypot(agent.vel.x, agent.vel.z);
  if (horiz > 0.3 && agent.grounded) agent.walkPhase += horiz * dt * WALK_PHASE_PER_M;
}

/** What a body on foot bumps into: a player's or bot's car, or one in the traffic */
export type CarBody = Pick<VehicleState, 'archetype' | 'pos' | 'yaw'>;

/**
 * Keeps an on-foot agent outside every car body (oriented footprint inflated by the body radius): walking
 * into a van slides you along its side instead of through it, so you stand at the bumper, not inside it.
 * Agents standing on a roof (above the body) are left alone.
 */
export function pushAgentOutOfVehicles(agent: AgentState, vehicles: readonly CarBody[], walls: SolidBox[] = [], onContact?: (car: CarBody) => void): void {
  if (agent.vehicleId || !agent.alive) return;
  const from = { ...agent.pos };
  const r = AGENT_RADIUS * 0.75;
  for (const v of vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    if (!spec) continue;
    const dx = agent.pos.x - v.pos.x;
    const dz = agent.pos.z - v.pos.z;
    if (dx * dx + dz * dz > 36) continue;
    if (agent.pos.y > v.pos.y + spec.height - 0.2 || agent.pos.y + AGENT_HEIGHT < v.pos.y) continue;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    const lx = dx * rx + dz * rz;
    const lz = dx * fx + dz * fz;
    const penX = spec.width * 0.5 + r - Math.abs(lx);
    const penZ = spec.length * 0.5 + r - Math.abs(lz);
    if (penX <= 0 || penZ <= 0) continue;
    onContact?.(v);
    // Shortest way out: across the side or past the bumper.
    if (penX < penZ) {
      const s = lx >= 0 ? 1 : -1;
      agent.pos.x += rx * penX * s;
      agent.pos.z += rz * penX * s;
    } else {
      const s = lz >= 0 ? 1 : -1;
      agent.pos.x += fx * penZ * s;
      agent.pos.z += fz * penZ * s;
    }
  }
  stopAtWalls(agent, from, r, walls);
}

/** Nothing ever shoves anyone into or through a wall (#485): on the way from `from`, they stop at the last clear step */
export function stopAtWalls(agent: AgentState, from: Vec3, r: number, walls: SolidBox[]): void {
  const dx = agent.pos.x - from.x;
  const dz = agent.pos.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.1);
  for (let i = 1; i <= steps && walls.length; i++) {
    const probe = { x: from.x + (dx * i) / steps, y: from.y, z: from.z + (dz * i) / steps };
    if (!resolveHorizontalCollisions({ ...probe }, r, AGENT_HEIGHT, walls).hit) continue;
    agent.pos.x = from.x + (dx * (i - 1)) / steps;
    agent.pos.z = from.z + (dz * (i - 1)) / steps;
    return;
  }
}

/**
 * Returns the nearest vehicle whose rear bumper is within 2.9m of an on-foot agent (for hinged trunk loading!).
 */
export function findNearestVehicleRearTrunk(agent: AgentState, vehicles: VehicleState[]): VehicleState | null {
  if (agent.vehicleId) return null;
  let best: VehicleState | null = null;
  let bestD = 3.0;
  for (const v of vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    // the winch has the back of a tow truck, so its load goes in the locker down the driver's side (#865)
    const [back, left, reach] = v.archetype === 'tow_truck' ? [2.05, 1.6, 1.1] : [spec.length * 0.5 + 0.55, 0, bestD];
    const rearX = v.pos.x - Math.sin(v.yaw) * back + Math.cos(v.yaw) * left;
    const rearZ = v.pos.z - Math.cos(v.yaw) * back - Math.sin(v.yaw) * left;
    const d = Math.hypot(agent.pos.x - rearX, agent.pos.z - rearZ);
    // like boarding, a boat's hold is reached from the dock above it
    if (d < Math.min(bestD, reach) && Math.abs(agent.pos.y - v.pos.y) < (spec.water ? 2.8 : 1.8)) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

export function tryToggleEnterExitVehicle(
  agent: AgentState,
  vehicles: VehicleState[],
  items: ItemEntity[] = [],
  city?: CityConfig,
  colliders: SolidBox[] = [],
  rider?: Rider
): { action: 'entered' | 'exited' | 'locked' | 'impounded' | 'bulk' | 'no_landing' | 'none'; vehicle?: VehicleState; item?: ItemEntity } {
  if (agent.vehicleId) {
    const v = vehicles.find((c) => c.id === agent.vehicleId);
    if (v) {
      // a plane (#255) only lets you out on the ground
      if (VEHICLE_ARCHETYPES[v.archetype].air && !v.grounded) return { action: 'no_landing', vehicle: v };
      // a boat (#233) only lets you off where there's something to stand on: a dock or the shore alongside
      const landing = VEHICLE_ARCHETYPES[v.archetype].water && city ? findBoatLanding(city, v) : null;
      if (VEHICLE_ARCHETYPES[v.archetype].water && city && !landing) return { action: 'no_landing', vehicle: v };
      v.driverId = null;
      agent.pos = (landing && city && roomBeside(city, landing, colliders, rider)) ?? (city && findExitSpot(city, v, colliders, rider)) ?? besideVehicle(v, EXIT_SIDE_M, 0);
      agent.vel = { x: 0, y: 0, z: 0 };
      agent.yaw = v.yaw;
      agent.pitch = 0;
      agent.grounded = true;
      agent.aiming = false;
      agent.vehicleId = null;
      return { action: 'exited', vehicle: v };
    }
    agent.vehicleId = null;
    return { action: 'exited' };
  }

  let best: VehicleState | null = null;
  let bestDist = 4.4;
  for (const v of vehicles) {
    if (v.driverId) continue;
    const d = distXZ(agent.pos, v.pos);
    // a boat bobs on the swell a couple of metres below its dock, so it can be boarded from a little higher up
    if (d < bestDist && Math.abs(agent.pos.y - v.pos.y) < (VEHICLE_ARCHETYPES[v.archetype].water ? 2.8 : 2.2)) {
      bestDist = d;
      best = v;
    }
  }

  if (!best) return { action: 'none' };
  if (best.impounded) return { action: 'impounded', vehicle: best };
  if (best.locked && best.ownerId !== agent.id) {
    return { action: 'locked', vehicle: best };
  }
  // Bulk freight never rides in the cabin: it has to go in a van or truck trunk
  const bulk = items.find((it) => it.category === 'bulk' && agent.slots.includes(it.id));
  if (bulk) return { action: 'bulk', vehicle: best, item: bulk };

  best.driverId = agent.id;
  if (!best.ownerId) best.ownerId = agent.id;
  agent.vehicleId = best.id;
  agent.insideBuildingId = null;
  agent.pos = { ...best.pos };
  agent.yaw = best.yaw;
  return { action: 'entered', vehicle: best };
}

/** Somebody getting out of a friend's vehicle: which passenger seat they leave, and where others already stand */
export interface Rider { seat: number; others: readonly Vec3[] }
/** Two people this close stand inside each other (m) */
const BODY_ROOM = 0.9;
const isFree = (spot: Vec3, others: readonly Vec3[]) => others.every((o) => Math.abs(o.y - spot.y) > 1.5 || distXZ(o, spot) >= BODY_ROOM);

/** On a dock everybody steps off at the same place, so a rider takes the nearest room beside it, each seat its own way */
function roomBeside(city: CityConfig, landing: Vec3, colliders: SolidBox[], rider?: Rider): Vec3 {
  if (!rider) return landing;
  const others = [landing, ...rider.others];
  for (const r of [1, 1.8, 2.6]) {
    for (let k = 0; k < 12; k++) {
      const a = ((k + rider.seat * 3) / 12) * Math.PI * 2;
      const spot = { x: landing.x + Math.sin(a) * r, y: landing.y, z: landing.z + Math.cos(a) * r };
      const s = querySupportSurface(city, spot.x, spot.z, landing.y);
      if (!s.isWater && Math.abs(s.y - landing.y) < 0.3 && isFree(spot, others) && bodyFits(spot, AGENT_RADIUS, colliders)) return spot;
    }
  }
  return landing;
}

/** How far from the middle of a car you step out, to the side (m) */
const EXIT_SIDE_M = 2.2;
/** You never step out onto ground this much lower than what the car stands on (m) */
const EXIT_MAX_DROP = 1.2;

function besideVehicle(v: VehicleState, side: number, ahead: number): Vec3 {
  const sin = Math.sin(v.yaw);
  const cos = Math.cos(v.yaw);
  return { x: v.pos.x + cos * side + sin * ahead, y: v.pos.y, z: v.pos.z - sin * side + cos * ahead };
}

export function bodyFits(spot: Vec3, radius: number, colliders: SolidBox[]): boolean {
  return !resolveHorizontalCollisions({ ...spot }, radius, AGENT_HEIGHT, colliders).hit;
}

/**
 * Where to stand after getting out (#475): the driver's side (#942), else the other side, behind, in front, then anywhere
 * close. The spot has to be dry, not a drop, and not on the far side of a wall or barrier. Null if there is none.
 * A rider gets out on their own seat's side, and never where the driver or anyone else stands.
 */
function findExitSpot(city: CityConfig, v: VehicleState, colliders: SolidBox[], rider?: Rider): Vec3 | null {
  const end = VEHICLE_ARCHETYPES[v.archetype].length * 0.5 + 0.9;
  const floor = querySupportSurface(city, v.pos.x, v.pos.z, v.pos.y).y;
  const near = colliders.filter((b) =>
    b.maxX > v.pos.x - 8 && b.minX < v.pos.x + 8 && b.maxZ > v.pos.z - 8 && b.minZ < v.pos.z + 8);
  const spots = [besideVehicle(v, EXIT_SIDE_M, 0), besideVehicle(v, -EXIT_SIDE_M, 0), besideVehicle(v, 0, -end), besideVehicle(v, 0, end)];
  for (const r of [end, end + 1.5]) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      spots.push(besideVehicle(v, Math.sin(a) * r, Math.cos(a) * r));
    }
  }
  const others = rider ? [spots[0], ...rider.others] : [];
  if (rider) spots.unshift(besideVehicle(v, rider.seat % 2 ? -EXIT_SIDE_M : EXIT_SIDE_M, -1.2 * Math.ceil(rider.seat / 2)));
  for (const spot of spots) {
    if (!isFree(spot, others)) continue;
    const s = querySupportSurface(city, spot.x, spot.z, v.pos.y);
    if (s.isWater || s.y < floor - EXIT_MAX_DROP) continue;
    const stand = { x: spot.x, y: Math.max(v.pos.y, s.y), z: spot.z };
    if (!bodyFits(stand, AGENT_RADIUS, near)) continue;
    // walk the line from the car to the spot, so a thin wall in between counts too
    const steps = Math.ceil(distXZ(v.pos, spot) / 0.25);
    let clear = true;
    for (let i = 1; i < steps && clear; i++) {
      const t = i / steps;
      clear = bodyFits({ x: v.pos.x + (spot.x - v.pos.x) * t, y: stand.y, z: v.pos.z + (spot.z - v.pos.z) * t }, 0.2, near);
    }
    if (clear) return stand;
  }
  return null;
}

/** The closest dry spot with room to stand, searching outward from a point on the water (#475) */
export function nearestDryGround(city: CityConfig, from: Vec3, colliders: SolidBox[]): Vec3 | null {
  for (let r = 0.5; r < Math.max(city.worldHalfX, city.worldHalfZ); r += r < 20 ? 0.5 : 4) {
    const n = Math.max(16, Math.ceil(r * 2));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = from.x + Math.sin(a) * r;
      const z = from.z + Math.cos(a) * r;
      if (Math.abs(x) > city.worldHalfX - 3 || Math.abs(z) > city.worldHalfZ - 3) continue;
      // look from quay height: whoever is in the water stands lower than the dock beside them
      const s = querySupportSurface(city, x, z, Math.max(from.y, 1.5));
      if (!s.isWater && bodyFits({ x, y: s.y, z }, AGENT_RADIUS, colliders)) return { x, y: s.y, z };
    }
  }
  return null;
}

/**
 * A wrecked boat can't be sailed anywhere, so someone gives its driver a lift to the closest mainland shore (#480).
 * Never to an island: without a boat there is no way off one. False if there is nowhere to put them.
 */
export function liftAshore(agent: AgentState, v: VehicleState, city: CityConfig, colliders: SolidBox[]): boolean {
  const from = { x: clamp(v.pos.x, MAINLAND.minX, MAINLAND.maxX), z: clamp(v.pos.z, MAINLAND.minZ, MAINLAND.maxZ) };
  for (let r = 0; r <= 60; r += 1) {
    const n = Math.max(1, Math.ceil(r * 4));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = from.x + Math.sin(a) * r;
      const z = from.z + Math.cos(a) * r;
      if (x < MAINLAND.minX || x > MAINLAND.maxX || z < MAINLAND.minZ || z > MAINLAND.maxZ) continue;
      const s = querySupportSurface(city, x, z, 1.5);
      if (s.isWater || s.y < city.waterY + 1.2 || s.isRamp) continue;
      const spot = { x, y: s.y, z };
      if (resolveHorizontalCollisions({ ...spot }, AGENT_RADIUS, AGENT_HEIGHT, colliders).hit) continue;
      v.driverId = null;
      agent.vehicleId = null;
      agent.pos = spot;
      agent.vel = { x: 0, y: 0, z: 0 };
      agent.pitch = 0;
      agent.grounded = true;
      agent.lastGroundY = spot.y;
      agent.aiming = false;
      return true;
    }
  }
  return false;
}

/** The nearest dry spot beside a boat to step off onto (a dock or the shore), or null out in open water (#233). */
export function findBoatLanding(city: CityConfig, v: VehicleState): { x: number; y: number; z: number } | null {
  let best: { x: number; y: number; z: number } | null = null;
  let bestD = Infinity;
  for (const r of [2.2, 3, 3.8, 4.6]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = v.pos.x + Math.sin(a) * r;
      const z = v.pos.z + Math.cos(a) * r;
      const s = querySupportSurface(city, x, z, 1.5);
      // a quay may lie lower than the banks: built to stand on
      if (s.isWater || s.y < city.waterY + (s.surfaceId === 'ground' ? 1 : 0.6) || s.isRamp) continue;
      if (r < bestD) {
        bestD = r;
        best = { x, y: s.y, z };
      }
    }
    if (best) return best;
  }
  return best;
}

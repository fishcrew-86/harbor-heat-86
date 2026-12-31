import type { CityConfig, PlayerInput, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { clamp, lerp, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';

/**
 * Arcade speedboat (#233): it rides the sea and the canal at the water's surface, planes up as it picks up speed,
 * drifts wide through turns, and stops dead at the shore — it never drives onto land. Docks are decks above the
 * water, so the boat runs alongside and under their edges; the player steps off onto them (agentPhysics).
 */
const WATER_DRAG = 0.55;
const COAST_DRAG = 4.5;
const REVERSE_MAX = 7;
/** where the boat's waterline origin rides relative to the sea's surface */
export const DRAFT = -0.22;
/** each boat's own clock for the swell it bobs on (deterministic: it advances with the sim's steps) */
const swellClock = new Map<string, number>();

/** Is the water deep enough to float a boat here? */
export function isNavigableWater(city: CityConfig, x: number, z: number): boolean {
  return querySupportSurface(city, x, z, city.waterY).isWater;
}

export function stepBoatPhysics(
  v: VehicleState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake'>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  onMapEdge?: (v: VehicleState) => void,
): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const elapsed = (swellClock.get(v.id) ?? 0) + dt;
  swellClock.set(v.id, elapsed);
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);
  const throttle = v.disabled ? 0 : input.throttle;
  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);
  let fwd = v.vel.x * fwdX + v.vel.z * fwdZ;
  let lat = v.vel.x * rightX + v.vel.z * rightZ;

  const health = v.disabled ? 0 : 0.75 + 0.25 * (v.health / v.maxHealth);
  const maxSpeed = spec.maxSpeed * health * (1 - Math.min(0.1, v.trunkSlots.length * 0.03));
  if (throttle > 0.05) fwd += throttle * spec.accelForce * dt * (fwd < 0 ? 2 : 1);
  else if (throttle < -0.05) fwd += throttle * (fwd > 0.5 ? 14 : 6) * dt;
  else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), COAST_DRAG * dt);
  fwd -= fwd * WATER_DRAG * (Math.abs(fwd) / Math.max(1, maxSpeed)) * dt;
  fwd = clamp(fwd, -REVERSE_MAX, maxSpeed);

  // steering bites harder as the boat gets going, and the hull slides wide through the turn (a handbrake-style
  // cut of the throttle tightens it into a spin)
  v.steerAngle = lerp(v.steerAngle, clamp(input.steer, -1, 1), clamp(dt * 6, 0, 1));
  const bite = clamp(Math.abs(fwd) / 6, 0, 1) * lerp(1, 0.6, clamp(Math.abs(fwd) / spec.maxSpeed, 0, 1));
  const turn = (input.handbrake ? 1.5 : 1) * 1.7;
  v.yaw += -v.steerAngle * turn * bite * (fwd >= -0.1 ? 1 : -1) * dt;
  v.drifting = Math.abs(lat) > 3;
  lat *= Math.exp(-(input.handbrake ? 0.9 : 2.2) * dt);

  const nFwdX = Math.sin(v.yaw);
  const nFwdZ = Math.cos(v.yaw);
  const nRightX = Math.cos(v.yaw);
  const nRightZ = -Math.sin(v.yaw);
  v.vel.x = nFwdX * fwd + nRightX * lat;
  v.vel.z = nFwdZ * fwd + nRightZ * lat;
  v.vel.y = 0;

  // move, but never onto land: the bow and the hull's centre both have to stay over water, or the boat stops at
  // the shoreline and loses the speed it had into it
  const prev = { ...v.pos };
  const next = { x: v.pos.x + v.vel.x * dt, z: v.pos.z + v.vel.z * dt };
  const half = spec.length * 0.5;
  const bowX = next.x + nFwdX * half * Math.sign(fwd || 1);
  const bowZ = next.z + nFwdZ * half * Math.sign(fwd || 1);
  const limX = city.worldHalfX - 4;
  const limZ = city.worldHalfZ - 4;
  const inside = Math.abs(next.x) < limX && Math.abs(next.z) < limZ;
  if (inside && isNavigableWater(city, next.x, next.z) && isNavigableWater(city, bowX, bowZ)) {
    v.pos.x = next.x;
    v.pos.z = next.z;
  } else {
    if (!inside) onMapEdge?.(v);
    const impact = Math.hypot(v.vel.x, v.vel.z);
    v.vel.x *= -0.15;
    v.vel.z *= -0.15;
    if (impact > 12) {
      v.health = Math.max(0, v.health - (impact - 10) * 1.2);
      v.impactFlash = 1;
      if (v.health <= 0) v.disabled = true;
    }
  }

  // other solid things standing in the water (moored hulls, pilings) knock it back like a car hits a wall
  const swell = Math.sin(elapsed * 1.7 + v.pos.x * 0.11) * 0.06 + Math.sin(elapsed * 2.6 + v.pos.z * 0.09) * 0.04;
  // the hull sits down in the water: about half its depth below the surface, keel out of sight
  v.pos.y = city.waterY + DRAFT + swell;
  const col = resolveHorizontalCollisions(v.pos, spec.radius, spec.height, colliders);
  if (col.hit) {
    const vn = v.vel.x * col.normalX + v.vel.z * col.normalZ;
    if (vn < 0) {
      v.vel.x -= col.normalX * vn * 1.3;
      v.vel.z -= col.normalZ * vn * 1.3;
    }
    if (!isNavigableWater(city, v.pos.x, v.pos.z)) v.pos = { ...prev };
  }

  v.grounded = true;
  v.ashore = undefined;
  v.airTime = 0;
  v.lastLaunchPos = null;
  v.lastSafePos = { x: v.pos.x, y: city.waterY + DRAFT, z: v.pos.z };
  v.lastSafeYaw = v.yaw;

  const speed = v.vel.x * nFwdX + v.vel.z * nFwdZ;
  v.speed = speed;
  v.gear = speed < -0.5 ? -1 : 1;
  v.rpm = clamp(0.2 + Math.abs(throttle) * 0.5 + (Math.abs(speed) / spec.maxSpeed) * 0.4, 0.15, 1);
  v.wheelSpin += (speed / 0.4) * dt;
  // the bow lifts as the hull climbs onto the plane, then settles a little at full speed; the hull leans into turns
  const plane = clamp(speed / 10, 0, 1) - clamp((speed - 18) / 30, 0, 0.5);
  v.pitch = lerp(v.pitch, -0.13 * plane - swell * 0.6, clamp(dt * 3, 0, 1));
  v.roll = lerp(v.roll, clamp(v.steerAngle * (speed / 22) * 0.34, -0.32, 0.32), clamp(dt * 4, 0, 1));
}

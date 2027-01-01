import type { CityConfig, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { DRAFT } from './boatPhysics';
import { clamp, lerp, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';

/** How fast each slows down, along itself and sideways (m/s²): a plane rolls on its wheels, a keel scrapes */
const PLANE_GRIP = { along: 0.8, across: 9 };
const KEEL_GRIP = { along: 4, across: 5 };
/** Afloat it glides, and slows by this share of its speed a second */
const AFLOAT = 0.8;
/** A boat's keel is this far under its waterline (m): ashore it stands on that */
const KEEL = 0.32;

/** A boat or plane on a tow truck's cable (#865), and a boat left ashore: no engine or wings, it goes where it is pulled */
export function stepTowedHull(v: VehicleState, city: CityConfig, walls: SolidBox[], dt: number): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  let along = v.vel.x * fx + v.vel.z * fz, across = v.vel.x * fz - v.vel.z * fx;
  const under = querySupportSurface(city, v.pos.x, v.pos.z, v.pos.y + 0.6);
  if (under.isWater) {
    along *= Math.exp(-AFLOAT * dt);
    across *= Math.exp(-AFLOAT * 2 * dt);
  } else {
    const grip = spec.water ? KEEL_GRIP : PLANE_GRIP;
    along -= clamp(along, -grip.along * dt, grip.along * dt);
    across -= clamp(across, -grip.across * dt, grip.across * dt);
  }
  v.vel = { x: fx * along + fz * across, y: 0, z: fz * along - fx * across };
  v.yaw += v.yawVel * dt;
  v.yawVel *= Math.exp(-(under.isWater ? 1.5 : 4) * dt);

  v.pos.x = clamp(v.pos.x + v.vel.x * dt, 6 - city.worldHalfX, city.worldHalfX - 6);
  v.pos.z = clamp(v.pos.z + v.vel.z * dt, 6 - city.worldHalfZ, city.worldHalfZ - 6);
  const hit = resolveHorizontalCollisions(v.pos, spec.radius, spec.height, walls);
  const into = v.vel.x * hit.normalX + v.vel.z * hit.normalZ;
  if (hit.hit && into < 0) {
    v.vel.x -= hit.normalX * into;
    v.vel.z -= hit.normalZ * into;
  }
  const at = querySupportSurface(city, v.pos.x, v.pos.z, v.pos.y + 0.6);
  const rests = at.isWater ? city.waterY + DRAFT : at.y + (spec.water ? KEEL : 0);
  const settle = 1 - Math.exp(-10 * dt);
  v.pos.y = lerp(v.pos.y, rests, settle);
  // it lies along whatever is under its two ends
  const [bow, stern] = [1, -1].map((end) => {
    const s = querySupportSurface(city, v.pos.x + fx * end * spec.length * 0.3, v.pos.z + fz * end * spec.length * 0.3, v.pos.y + 0.9);
    return s.isWater ? Math.min(city.waterY + DRAFT, at.y) : s.y;
  });
  const slope = spec.water ? clamp(Math.atan2(bow - stern, spec.length * 0.6), -0.35, 0.35) : 0;
  v.pitch = lerp(v.pitch, -slope, settle * 0.4);
  v.roll = lerp(v.roll, spec.water && !at.isWater ? 0.12 : 0, settle * 0.4); // ashore it leans on its side
  v.speed = v.vel.x * fx + v.vel.z * fz;
  v.ashore = (spec.water && !at.isWater) || undefined;
  v.steerAngle = 0;
  v.power = spec.air ? 0 : v.power;
  v.grounded = true;
  v.airTime = 0;
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);
}

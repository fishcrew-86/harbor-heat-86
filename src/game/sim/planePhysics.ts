import type { CityConfig, PlayerInput, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { computeCargoLoadRatio, computePlaneCargoFactors } from './cargoWeight';
import { clamp, lerp, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';

/**
 * Arcade bush plane (#255, ADR-008): fun first, like the cars and the boat.
 * - W/S set the engine's power; on the ground the plane taxis, A/D steer the nosewheel and Space brakes. Holding S
 *   once it stands still backs it up slowly, or one that rolled nose first up to a wall could never leave.
 * - Past rotation speed, pulling the nose up (mouse up, or R) lifts it off.
 * - In the air A/D bank it into a turn, the nose follows pitch input, and with the controls let go it rolls level
 *   and eases into level flight. Too slow and it stalls: the nose drops until it has the speed to fly again.
 * - It lands on any flat, dry ground (strips, roads, fields) when it comes down gently, nose up and wings level.
 *   Coming down too hard, nose first, in a steep bank, on water or into a building is a crash: it loses health
 *   and the pilot recovers at the last place it sat safely on the ground.
 */
export const ROTATE_SPEED = 23;
export const STALL_SPEED = 19;
/** What a crash costs, in health points */
export const CRASH_DAMAGE = 45;
const GRAVITY = 9.8;
const CEILING = 260;
const DRAG = 13 / (62 * 62);
const LAND_SINK = 4.5;
const LAND_NOSE = 0.28;
const LAND_ROLL = 0.35;
const TURN_BOOST = 2.5;
/** Backing up on the ground (m/s) */
const REVERSE_MAX = 2.5;
/** Dry ground a recovered plane needs ahead of its nose, or it is back in the water before the pilot can react (m) */
const SAFE_ROOM = 24;

/** Already the spot to recover to. A parked plane is on it all the time, so it needn't look ahead again. */
function onSafeSpot(v: VehicleState, y: number): boolean {
  const p = v.lastSafePos;
  return p.x === v.pos.x && p.y === y && p.z === v.pos.z && v.lastSafeYaw === v.yaw;
}

function roomAhead(v: VehicleState, city: CityConfig): boolean {
  for (let m = SAFE_ROOM; m > 0; m -= 6) {
    if (querySupportSurface(city, v.pos.x + Math.sin(v.yaw) * m, v.pos.z + Math.cos(v.yaw) * m, v.pos.y).isWater) return false;
  }
  return true;
}

export interface PlaneStepEvents {
  onCrash?: (v: VehicleState, why: string) => void;
  onMapEdge?: (v: VehicleState) => void;
}

export function stepPlanePhysics(
  v: VehicleState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake' | 'flightPitch'>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  events?: PlaneStepEvents,
): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);
  const alive = !v.disabled;
  // the engine's power follows the throttle keys and stays where it's left
  v.power = clamp((v.power ?? 0) + (alive ? input.throttle : -1) * 0.55 * dt, 0, 1);
  const pitchIn = alive ? clamp(input.flightPitch ?? 0, -1, 1) : 0;
  const steer = alive ? clamp(input.steer, -1, 1) : 0;
  v.steerAngle = lerp(v.steerAngle, steer, clamp(dt * 6, 0, 1));
  // v.pitch is drawn with + = nose down, so the climb angle is its negative
  let climb = -v.pitch;
  let speed = v.grounded ? v.speed : Math.max(0, v.speed);
  const health = 0.75 + 0.25 * (v.health / v.maxHealth);
  const cargo = computePlaneCargoFactors(computeCargoLoadRatio(v));
  const effRotateSpeed = ROTATE_SPEED * cargo.rotateSpeedScale;
  const effStallSpeed = STALL_SPEED * cargo.stallSpeedScale;
  const thrust = (v.power ?? 0) * spec.accelForce * health * cargo.thrustScale;

  if (v.grounded) {
    // taxi and take-off roll
    const back = alive && input.throttle < -0.05 && (v.power ?? 0) <= 0.01;
    if (speed <= 0 && back && !input.handbrake) {
      speed = Math.max(-REVERSE_MAX, speed - 3 * dt);
    } else if (speed < 0) {
      speed = Math.min(0, speed + (thrust + (input.handbrake ? 12 * cargo.brakeScale : 3)) * dt);
    } else {
      speed += (thrust - DRAG * speed * speed - (input.handbrake ? 12 * cargo.brakeScale : 0.6)) * dt;
      if (back) speed -= 6 * dt;
      speed = Math.max(0, speed);
    }
    const steerRate = clamp(speed / 6, -1, 1) * lerp(1, 0.25, clamp(speed / effRotateSpeed, 0, 1));
    v.yaw += -v.steerAngle * 1.1 * steerRate * dt;
    v.roll = lerp(v.roll, 0, clamp(dt * 6, 0, 1));
    // a tail-dragger sits a little nose-up until the tail lifts on the roll
    const restClimb = 0.08 * (1 - clamp(speed / 15, 0, 1));
    climb = lerp(climb, pitchIn > 0.2 && speed > effRotateSpeed ? 0.2 * cargo.climbScale : restClimb, clamp(dt * 4, 0, 1));
    if (pitchIn > 0.2 && speed > effRotateSpeed) {
      v.grounded = false;
      v.airTime = 0;
      v.lastLaunchPos = { ...v.pos };
    }
  } else {
    v.airTime += dt;
    const stalled = speed < effStallSpeed;
    // bank to turn: roll follows the steer; the plane yaws with the bank, harder the slower it flies
    const targetRoll = steer * 0.75;
    v.roll = lerp(v.roll, targetRoll, clamp(dt * (Math.abs(steer) > 0.05 ? 2.2 : 1.4), 0, 1));
    // arcade: a turn about 2.5x tighter than real physics, so a full circle fits over a few city blocks
    v.yaw += -(TURN_BOOST * cargo.turnScale * GRAVITY * Math.tan(v.roll) / Math.max(speed, 16)) * dt;
    // pitch: the stick moves the nose; let go and it settles into gentle level flight; a stall drops it
    let climbTarget = pitchIn > 0 ? pitchIn * 0.55 * cargo.climbScale : pitchIn * 0.55;
    if (Math.abs(pitchIn) < 0.05) climbTarget = 0.02;
    if (stalled) climbTarget = Math.min(climbTarget, -0.35);
    if (v.pos.y > CEILING) climbTarget = Math.min(climbTarget, -0.05);
    climb = lerp(climb, climbTarget, clamp(dt * (stalled ? 1.6 : 1.1), 0, 1));
    // climbing trades speed for height, diving the other way; drag holds top speed near the spec
    speed += (thrust - DRAG * speed * speed - GRAVITY * Math.sin(climb)) * dt;
    speed = clamp(speed, 0, spec.maxSpeed * 1.25);
  }

  v.speed = speed;
  v.pitch = -climb;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  const horiz = speed * Math.cos(climb);
  v.vel.x = fx * horiz;
  v.vel.z = fz * horiz;
  // in the air the plane follows its nose; a stall adds a sink on top of that
  v.vel.y = v.grounded ? 0 : speed * Math.sin(climb) - (speed < effStallSpeed ? (effStallSpeed - speed) * 0.6 : 0);

  const prev = { ...v.pos };
  v.pos.x += v.vel.x * dt;
  v.pos.z += v.vel.z * dt;
  v.pos.y += v.vel.y * dt;
  const limX = city.worldHalfX - 6;
  const limZ = city.worldHalfZ - 6;
  if (Math.abs(v.pos.x) > limX || Math.abs(v.pos.z) > limZ) {
    // the edge of the map turns the plane back round
    v.pos.x = clamp(v.pos.x, -limX, limX);
    v.pos.z = clamp(v.pos.z, -limZ, limZ);
    v.yaw += Math.PI;
    events?.onMapEdge?.(v);
  }

  const crash = (why: string) => {
    v.health = Math.max(0, v.health - CRASH_DAMAGE);
    v.impactFlash = 1;
    events?.onCrash?.(v, why);
    recoverPlane(v, city);
  };

  const surf = querySupportSurface(city, v.pos.x, v.pos.z, v.grounded ? v.pos.y : Math.max(prev.y, v.pos.y));
  if (v.grounded) {
    if (surf.isWater) {
      crash('ran off into the water');
      return;
    }
    // roll along the ground, over kerbs and deck seams
    if (surf.y - v.pos.y > 1.25) {
      v.pos = { ...prev };
      v.speed = 0;
    } else {
      v.pos.y = surf.y;
      // only firm, dry ground well above the sea counts as somewhere safe to recover to (not a marsh bank), with
      // room ahead: put back at the very edge with power still on, one mistake used to wreck the whole plane
      if (!surf.isRamp && surf.y > city.waterY + 1.2 && v.speed < 30 && !onSafeSpot(v, surf.y) && roomAhead(v, city)) {
        v.lastSafePos = { x: v.pos.x, y: surf.y, z: v.pos.z };
        v.lastSafeYaw = v.yaw;
      }
    }
  } else if (v.pos.y <= surf.y) {
    // touchdown: a gentle, level, nose-up arrival on dry ground lands; anything else is a crash
    const sink = -v.vel.y;
    const gentle = sink < LAND_SINK && climb > -LAND_NOSE && Math.abs(v.roll) < LAND_ROLL;
    if (surf.isWater || !gentle) {
      crash(surf.isWater ? 'went into the water' : 'came down too hard');
      return;
    }
    v.pos.y = surf.y;
    v.grounded = true;
    v.airTime = 0;
    v.lastLaunchPos = null;
    v.roll = 0;
  }

  // buildings, hangars and props: brushing them on the ground stops the plane; hitting one in flight is a crash
  const col = resolveHorizontalCollisions(v.pos, spec.radius, spec.height, colliders);
  if (col.hit) {
    if (!v.grounded && speed > 12) {
      crash('hit a building');
      return;
    }
    const vn = v.vel.x * col.normalX + v.vel.z * col.normalZ;
    // only the part going into the wall is lost, so a plane squeezed in between two things can still crawl out
    if (vn < 0) v.speed -= vn * (fx * col.normalX + fz * col.normalZ);
  }

  v.gear = 1;
  v.rpm = clamp(0.25 + (v.power ?? 0) * 0.75, 0.15, 1);
  v.wheelSpin += (0.4 + (v.power ?? 0) * 3) * 30 * dt; // the propeller
  v.drifting = false;
  v.airTilt = 0;
}

/** Back on the last stretch of ground the plane sat on safely, engine idling, wings level. */
export function recoverPlane(v: VehicleState, _city?: CityConfig): void {
  v.pos = { ...v.lastSafePos };
  v.yaw = v.lastSafeYaw;
  v.vel = { x: 0, y: 0, z: 0 };
  v.speed = 0;
  v.pitch = 0;
  v.roll = 0;
  v.power = 0;
  v.grounded = true;
  v.airTime = 0;
  v.lastLaunchPos = null;
  if (v.health <= 0) v.disabled = true;
}

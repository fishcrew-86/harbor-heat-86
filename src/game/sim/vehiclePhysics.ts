import { stepTowedHull } from './towedHull';
import type { CityConfig, PlayerInput, RampDef, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { duckUnderCeiling, isBelowGround } from './belowGround';
import { clamp, distXZ, lerp, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';
import { resolveRampSides } from './rampSides';
import { settleBody, stepSprungBody } from './sprungBody';
import { flatHandling } from './flatTyres';
import { isNavigableWater, stepBoatPhysics } from './boatPhysics';
import { computeCargoLoadRatio, computeGroundCargoFactors } from './cargoWeight';
import { recoverPlane, stepPlanePhysics } from './planePhysics';

/** A vehicle with less than this share of its health left smokes */
export const SMOKES_BELOW = 0.45;

export interface VehicleCollisionEvent {
  attackerId: string;
  victimId: string;
  impactSpeed: number;
  midpoint: { x: number; y: number; z: number };
}

export interface StuntLandingEvent {
  vehicleId: string;
  distanceMeters: number;
  airTime: number;
  surfaceId: string;
  clearedCanal: boolean;
}

export interface VehicleStepCallbacks {
  onStuntLanding?: (ev: StuntLandingEvent) => void;
  onBarricadeSmash?: (vehicle: VehicleState, bridgeId: string) => void;
  onCanalSplash?: (vehicle: VehicleState) => void;
  /** a plane came down too hard, nose first, on water or into a building (#255) */
  onPlaneCrash?: (vehicle: VehicleState, why: string) => void;
  /** a boat or plane reached the edge of the map and was stopped or turned round */
  onMapEdge?: (vehicle: VehicleState) => void;
}

/** A grounded car follows a surface that drops away by up to this much in one step (kerbs, deck seams)... */
const STEP_DOWN = 0.35;
/**
 * Crest take-off (#135): where the road falls away at the top of a drive-up ramp or a hill, the car is held down this
 * hard (m/s²) while its wheels still reach the ground, so ordinary speeds stay planted and only fast cars fly. A stunt
 * ramp has no such mercy: the car leaves at the lip's own angle (#515).
 */
const CREST_PULL = 43;
/** Sideways grip (m/s²) with the handbrake locking the rear wheels (#515); `HANDLING` has it for free-rolling tyres */
const GRIP_HANDBRAKE = 8;
/** How far a car can tip with its middle still on solid ground (radians) */
const SILL_LEAN = 0.42;
/** How fast a car that has tipped over an edge slides off it (m/s) */
const EDGE_SLIDE = 2.5;
/** How quickly the car takes up the turn the front wheels ask for (per second) */
const TURN_IN = 22;
const TURN_IN_HEAVY = 15;
/** Share of the engine's pull that is gone by top speed: quick off the line, then it has to work for it */
const PULL_FADE = 0.65;

/** No drop or water within 3 m: somewhere a car can be put back without rolling straight off again */
function solidAround(city: CityConfig, x: number, z: number, y: number): boolean {
  return [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => {
    const s = querySupportSurface(city, x + dx, z + dz, y);
    return !s.isWater && s.y > y - 1;
  });
}

export function stepVehiclePhysics(
  v: VehicleState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'recover' | 'flightPitch'> & {
    /** on a winch's hook: a wreck's wheels roll instead of staying locked (#865) */
    towed?: boolean;
  },
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  canFreeRecover = true,
  callbacks?: VehicleStepCallbacks
): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  // a plane flies by its own rules (#255); recovering one sets it down on its last safe ground
  if (spec.air && input.towed && v.grounded) {
    stepTowedHull(v, city, colliders, dt);
    return;
  }
  if (spec.air) {
    if (input.recover && canFreeRecover && !v.disabled) {
      recoverPlane(v, city);
      return;
    }
    stepPlanePhysics(v, input, city, colliders, dt, { onCrash: callbacks?.onPlaneCrash, onMapEdge: callbacks?.onMapEdge });
    return;
  }
  // a boat rides the water by its own rules (#233); recovering one puts it back on its last stretch of water
  if (spec.water) {
    if (input.recover && canFreeRecover && !v.disabled) {
      recoverVehicle(v);
      return;
    }
    // on a tow truck's cable it comes ashore, and stays there until it is pulled or put back (#865)
    if (input.towed || !isNavigableWater(city, v.pos.x, v.pos.z)) stepTowedHull(v, city, colliders, dt);
    else stepBoatPhysics(v, input, city, colliders, dt, callbacks?.onMapEdge);
    return;
  }
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);

  if (input.recover && canFreeRecover && !v.disabled) {
    recoverVehicle(v);
    return;
  }

  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  let fwdSpeed = v.vel.x * fwdX + v.vel.z * fwdZ;
  let latSpeed = v.vel.x * rightX + v.vel.z * rightZ;

  // Disabled vehicle coasts to a halt until repaired
  const effThrottle = v.disabled ? 0 : input.throttle;
  const effHandbrake = v.disabled ? !input.towed : input.handbrake;

  if (input.shiftUp && v.gear < 5) v.gear = v.gear === -1 ? 1 : v.gear + 1;
  else if (input.shiftDown && v.gear > -1) v.gear = v.gear === 1 ? -1 : v.gear - 1;

  const gearCaps = [0, spec.maxSpeed * 0.3, spec.maxSpeed * 0.5, spec.maxSpeed * 0.72, spec.maxSpeed * 0.9, spec.maxSpeed];
  if (fwdSpeed < -0.8 || (effThrottle < -0.2 && fwdSpeed < 0.8)) {
    v.gear = -1;
  } else {
    const absFwd = Math.max(0, fwdSpeed);
    let desired = 1;
    for (let g = 1; g <= 5; g++) {
      if (absFwd > gearCaps[g] - 2.0 && g < 5) desired = g + 1;
    }
    v.gear = Math.max(1, Math.min(5, desired));
  }

  // Physical cargo weight scales accel, top speed, braking and turn radius (#7, ADR-008)
  const cargo = computeGroundCargoFactors(computeCargoLoadRatio(v));
  const healthFactor = v.disabled ? 0 : 0.72 + 0.28 * (v.health / v.maxHealth);
  const rims = flatHandling(v);
  const maxSpeed = input.towed && v.disabled ? 11 : Math.min(rims.topSpeed, spec.maxSpeed * healthFactor * cargo.maxSpeedScale);
  const reverseMax = 11.0;

  const targetSteer = clamp(input.steer, -1, 1);
  v.steerAngle = lerp(v.steerAngle, targetSteer, clamp(dt * 10, 0, 1));
  const before = { x: v.vel.x, z: v.vel.z };
  v.drifting = v.grounded && effHandbrake && Math.abs(fwdSpeed) > 6.5;

  if (v.grounded) {
    const accelForce = spec.accelForce * healthFactor * cargo.accelScale;
    const brakeForce = 25.0 * cargo.brakeScale * rims.brakes;

    if (effThrottle > 0.05) {
      if (fwdSpeed < -0.5) fwdSpeed += brakeForce * dt;
      else fwdSpeed += effThrottle * accelForce * (1 - PULL_FADE * clamp(fwdSpeed / spec.maxSpeed, 0, 1) ** 2) * dt;
    } else if (effThrottle < -0.05) {
      if (fwdSpeed > 0.5) fwdSpeed -= brakeForce * dt;
      else fwdSpeed += effThrottle * 12.5 * dt;
    } else {
      const drag = Math.abs(fwdSpeed) < 0.4 ? 10 : 3.2;
      if (fwdSpeed > 0) fwdSpeed = Math.max(0, fwdSpeed - drag * dt);
      else if (fwdSpeed < 0) fwdSpeed = Math.min(0, fwdSpeed + drag * dt);
    }

    if (effHandbrake) fwdSpeed *= Math.max(0, 1 - dt * 1.6);
    // bare rims scrub off what they can't carry instead of stopping the car dead
    const fastest = Math.max(maxSpeed, rims.topSpeed < Infinity ? fwdSpeed - 14 * dt : 0);
    fwdSpeed = clamp(fwdSpeed, -reverseMax, fastest);

    const speedNorm = clamp(Math.abs(fwdSpeed) / 7.0, 0, 1);
    const highSpeedDamp = lerp(1.0, 0.65, clamp(Math.abs(fwdSpeed) / 32.0, 0, 1));
    const { agility: nimble = 1, grip: rubber = 43 } = HANDLING[v.archetype] ?? {};
    const agility = nimble * rims.agility, tyres = rubber * rims.grip;
    const driftTurnBoost = v.drifting ? 1.42 : 1.0;
    const turnDir = fwdSpeed >= -0.1 ? 1 : -1;
    // The front wheels ask for a turn, the body takes it up with some inertia, and the tyres can only bend the
    // car's path so hard: past that it runs wide and slides instead of pivoting (#515). A load widens every turn (#7).
    const heavy = v.archetype === 'van' || v.archetype === 'truck' || v.archetype === 'tow_truck';
    const grip = v.drifting ? GRIP_HANDBRAKE : tyres;
    const wanted = -v.steerAngle * 2.4 * agility * speedNorm * highSpeedDamp * driftTurnBoost * turnDir + rims.pull * speedNorm * turnDir;
    const most = (tyres * (v.drifting ? 1.5 : 1.08)) / Math.max(1, Math.abs(fwdSpeed));
    v.yawVel += (clamp(wanted, -most, most) * cargo.turnScale - v.yawVel) * (1 - Math.exp(-(heavy ? TURN_IN_HEAVY : TURN_IN) * dt));
    v.yaw += v.yawVel * dt;

    const nFwdX = Math.sin(v.yaw);
    const nFwdZ = Math.cos(v.yaw);
    const nRightX = Math.cos(v.yaw);
    const nRightZ = -Math.sin(v.yaw);
    // turning the nose leaves the car moving partly sideways; the tyres pull that out as fast as they can grip
    const turned = v.yawVel * dt;
    latSpeed = latSpeed * Math.cos(turned) - fwdSpeed * Math.sin(turned);
    latSpeed -= clamp(latSpeed * (1 - Math.exp(-14 * dt)), -grip * dt, grip * dt);
    v.vel.x = nFwdX * fwdSpeed + nRightX * latSpeed;
    v.vel.z = nFwdZ * fwdSpeed + nRightZ * latSpeed;
    v.airTilt = 0;
    v.gasHeld = effThrottle > 0;
  } else {
    // Modest air control (#135): A/D turns a little, W/S tips the nose down/up. The car still lands on its wheels.
    v.yawVel += (-v.steerAngle * 0.55 - v.yawVel) * (1 - Math.exp(-2.5 * dt));
    v.yaw += v.yawVel * dt;
    // gas still held from the run-up isn't a tilt: W tips the nose only once it has been let go and pressed again
    if (effThrottle <= 0) v.gasHeld = false;
    v.airTilt = clamp(v.airTilt + (v.gasHeld ? 0 : effThrottle) * 0.5 * dt, -0.35, 0.35);
    v.vel.x *= Math.max(0, 1 - dt * 0.06);
    v.vel.z *= Math.max(0, 1 - dt * 0.06);
  }

  const pushX = (v.vel.x - before.x) / dt;
  const pushZ = (v.vel.z - before.z) / dt;

  const prev = { ...v.pos };
  v.pos.x += v.vel.x * dt;
  v.pos.z += v.vel.z * dt;

  // World bounds
  const limX = city.worldHalfX - 4;
  const limZ = city.worldHalfZ - 4;
  if (Math.abs(v.pos.x) > limX) {
    v.pos.x = clamp(v.pos.x, -limX, limX);
    v.vel.x *= -0.35;
  }
  if (Math.abs(v.pos.z) > limZ) {
    v.pos.z = clamp(v.pos.z, -limZ, limZ);
    v.vel.z *= -0.35;
  }

  const surf = querySupportSurface(city, v.pos.x, v.pos.z, v.pos.y);

  const wasGrounded = v.grounded;

  // Check Canal Water splash! Recover back to the launch shore (never let a short splash cheat across the canal!)
  if (surf.isWater && v.pos.y <= city.waterY + 0.35) {
    const midCanal = (city.canalMinZ + city.canalMaxZ) * 0.5;
    const refZ = v.lastLaunchPos ? v.lastLaunchPos.z : v.pos.z;
    const shoreZ = refZ < midCanal ? city.canalMinZ - 8 : city.canalMaxZ + 8;
    if (city.terrain) {
      v.pos = { ...v.lastSafePos, y: v.lastSafePos.y + 0.1 };
      v.yaw = v.lastSafeYaw;
    } else {
      v.pos = { x: v.pos.x, y: 0.1, z: shoreZ };
    }
    v.vel = { x: 0, y: 0, z: 0 };
    settleBody(v);
    v.grounded = true;
    v.airTime = 0;
    v.lastLaunchPos = null;
    callbacks?.onCanalSplash?.(v);
    return;
  }

  // Where the road turns away under the car (the top of a drive-up ramp, a crest) the springs follow it down instead
  // of throwing the car. A stunt ramp's lip is the exception: there the car keeps everything it has.
  const climb = surf.normal.y > 0.2 && !surf.isWater ? -(surf.normal.x * v.vel.x + surf.normal.z * v.vel.z) / surf.normal.y : 0;
  const was = wasGrounded ? querySupportSurface(city, prev.x, prev.z, prev.y) : surf;
  const onKicker = isKicker(surf.ramp) || isKicker(was.ramp);
  if (wasGrounded && !onKicker && !surf.isWater && v.pos.y > surf.y + 0.03 && v.pos.y - surf.y < STEP_DOWN) {
    v.vel.y -= clamp(v.vel.y - climb, 0, CREST_PULL * dt);
  }

  const { touching, hit, perch } = stepSprungBody(v, spec, city, pushX * fwdX + pushZ * fwdZ, pushX * rightX + pushZ * rightZ, dt);
  // a belly never sinks into a roof edge or a ramp's lip
  if (!surf.isWater && v.pos.y < surf.y - 0.3) {
    v.pos.y = surf.y - 0.3;
    v.vel.y = Math.max(v.vel.y, climb);
  }

  // A wheel or two off an edge, but solid ground under the middle: it comes to rest on its sill
  if (touching && touching < 4 && surf.y > perch - 0.25 && v.pos.y < surf.y + 0.35) {
    if (Math.abs(v.roll) > SILL_LEAN) {
      v.roll = Math.sign(v.roll) * SILL_LEAN;
      v.rollVel = 0;
    }
    if (Math.abs(v.pitch) > SILL_LEAN) {
      v.pitch = Math.sign(v.pitch) * SILL_LEAN;
      v.pitchVel = 0;
    }
  }
  // Tipped over an edge, the car slides off it instead of hanging there by the wheels still on top
  if (touching && touching < 4 && Math.max(Math.abs(v.pitch), Math.abs(v.roll)) > 0.5) {
    const along = Math.abs(v.pitch) > 0.5 ? Math.sign(v.pitch) : 0;
    const across = Math.abs(v.roll) > 0.5 ? -Math.sign(v.roll) : 0;
    const outX = Math.sin(v.yaw) * along + Math.cos(v.yaw) * across;
    const outZ = Math.cos(v.yaw) * along - Math.sin(v.yaw) * across;
    // the ground on the low side, a little out from the middle
    if (querySupportSurface(city, v.pos.x + outX * 0.8, v.pos.z + outZ * 0.8, v.pos.y).y < perch - 0.25) {
      v.pos.x += outX * EDGE_SLIDE * dt;
      v.pos.z += outZ * EDGE_SLIDE * dt;
    }
  }

  if (touching) {
    if (!wasGrounded) {
      if (v.airTime > 0.35 && v.lastLaunchPos && callbacks?.onStuntLanding) {
        const jumpDist = Math.hypot(v.pos.x - v.lastLaunchPos.x, v.pos.z - v.lastLaunchPos.z);
        const clearedCanal = v.lastLaunchPos.z <= city.canalMinZ + 2 && v.pos.z >= city.canalMaxZ - 2;
        if (jumpDist > 6.0) {
          callbacks.onStuntLanding({ vehicleId: v.id, distanceMeters: jumpDist, airTime: v.airTime, surfaceId: surf.surfaceId, clearedCanal });
        }
      }
      landVehicle(v, hit);
    }
    v.grounded = true;
    v.airTime = 0;
    v.lastLaunchPos = null;
    const safeGround = (city.terrain ? surf.surfaceId === 'ground' : v.pos.y <= 0.15) || isBelowGround(city, v.pos);
    if (touching === 4 && !surf.isRamp && !surf.isWater && safeGround && distXZ(v.pos, v.lastSafePos) > 1 && solidAround(city, v.pos.x, v.pos.z, surf.y)) {
      v.lastSafePos = { x: v.pos.x, y: surf.y, z: v.pos.z };
      v.lastSafeYaw = v.yaw;
    }
  } else {
    if (wasGrounded) {
      v.lastLaunchPos = prev;
      if (onKicker) v.pitchVel *= 0.15; // the back wheels' last kick off the lip would tip the nose down at once
      v.pitchVel = clamp(v.pitchVel, -0.8, 0.8); // nor does rolling off a roof edge throw it into a dive
    }
    v.grounded = false;
    v.airTime += dt;
  }

  duckUnderCeiling(city, v, spec.height, spec.radius);
  // Horizontal solid wall/building/pillar/barricade collisions
  const wall = resolveHorizontalCollisions(v.pos, spec.radius, spec.height, colliders);
  const side = resolveRampSides(v.pos, spec.radius, spec.height, city.ramps);
  const col = side.hit && !wall.hit ? { ...wall, ...side } : wall;
  v.rub = col.hit ? Math.abs(v.vel.x * col.normalZ - v.vel.z * col.normalX) : 0;
  if (col.hit) {
    const vn = v.vel.x * col.normalX + v.vel.z * col.normalZ;
    // Armored Ram Bumper on Van/Truck can punch straight through a Bridge Roadblock Barricade at speed!
    if (col.hitBarricadeBridgeId && v.hasRamBumper && Math.abs(v.speed) > 12.0 && callbacks?.onBarricadeSmash) {
      v.health = Math.max(15, v.health - 42);
      v.vel.x *= 0.68;
      v.vel.z *= 0.68;
      v.impactFlash = 1.0;
      callbacks.onBarricadeSmash(v, col.hitBarricadeBridgeId);
    } else if (vn < 0) {
      const impact = -vn;
      v.vel.x -= col.normalX * vn * 1.3;
      v.vel.z -= col.normalZ * vn * 1.3;
      v.vel.x *= 0.85;
      v.vel.z *= 0.85;
      if (impact > 10.0) {
        v.health = Math.max(0, v.health - (impact - 9.0) * 1.3);
        v.impactFlash = 1.0;
        if (v.health <= 0) v.disabled = true;
      }
    }
  }

  const horizSpeed = Math.hypot(v.vel.x, v.vel.z);
  const signedFwd = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw);
  v.speed = signedFwd;
  v.wheelSpin += (signedFwd / 0.38) * dt;

  const gearCap = v.gear === -1 ? reverseMax : gearCaps[clamp(v.gear, 1, 5)];
  const prevGearCap = v.gear <= 1 ? 0 : gearCaps[v.gear - 1] * 0.6;
  v.rpm = clamp((horizSpeed - prevGearCap) / Math.max(3, gearCap - prevGearCap), 0.15, 1.0);

  if (v.pos.y < -6 && !isBelowGround(city, v.pos)) recoverVehicle(v);
}

// How eagerly each one turns, and how much sideways grip (m/s²) its tyres have before they let go (#515); the sedan is the
// yardstick. The muscle car lets its tail go early and the exotic sticks. How far each one leans comes from its springs.
const HANDLING: Partial<Record<VehicleArchetypeId, { agility?: number; grip?: number }>> = {
  coupe: { agility: 1.12, grip: 56 },
  police: { grip: 48 },
  van: { agility: 0.84, grip: 32 },
  truck: { agility: 0.84, grip: 29 },
  pickup: { agility: 0.92, grip: 39 },
  muscle: { agility: 1.02, grip: 35 },
  offroad: { agility: 0.98, grip: 41 },
  exotic: { agility: 1.16, grip: 62 },
  tow_truck: { agility: 0.9, grip: 34 },
};

// Match the bumper overhangs of the models in art/baku/cars.js.
// A push bar extends only the nose, so the footprint centre moves forward.
function roadBody(v: VehicleState) {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const cargo = v.archetype === 'truck' || v.archetype === 'van';
  const rear = cargo ? 0.16 : 0.155;
  const front = v.hasRamBumper ? (cargo ? 0.43 : 0.3) : v.archetype === 'police' ? 0.245 : rear;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  return {
    fx, fz,
    x: v.pos.x + fx * (front - rear) / 2,
    z: v.pos.z + fz * (front - rear) / 2,
    halfLength: (spec.length + front + rear) / 2,
    halfWidth: spec.width / 2 + (cargo ? 0.03 : 0.02),
  };
}

function projectedRadius(body: ReturnType<typeof roadBody>, x: number, z: number): number {
  return body.halfLength * Math.abs(body.fx * x + body.fz * z)
    + body.halfWidth * Math.abs(body.fz * x - body.fx * z);
}

/** What a car rammed at this closing speed (m/s) loses, above `RAM_SPEED` */
export const ramDamage = (impactSpeed: number): number => clamp((impactSpeed - 4.0) * 2.1, 4, 38);
/** Slower than this (m/s), cars only bump */
export const RAM_SPEED = 4.5;

/** The car that was hit loses `dmg`, and is out at 0 */
export function damageRammed(victim: VehicleState, dmg: number): void {
  victim.health = Math.max(0, victim.health - dmg);
  if (victim.health <= 0) victim.disabled = true;
  victim.impactFlash = 1.0;
}

/** The car that rammed it loses a share: ramming alone never finishes off the rammer, and never mends a car already below that */
export function damageRammer(attacker: VehicleState, dmg: number): void {
  attacker.health = Math.min(attacker.health, Math.max(10, attacker.health - dmg * (attacker.hasRamBumper ? 0.15 : 0.35)));
  attacker.impactFlash = 0.6;
}

const reaches = new Map<VehicleState['archetype'], number>();
/** From the middle of the car to the tip of its bumper's corner (m) */
function cornerReach(kind: VehicleState['archetype']): number {
  let reach = reaches.get(kind);
  if (reach === undefined) reaches.set(kind, reach = Math.hypot(VEHICLE_ARCHETYPES[kind].length / 2 + 0.43, VEHICLE_ARCHETYPES[kind].width / 2 + 0.12));
  return reach;
}

export function vehicleContact(a: VehicleState, b: VehicleState) {
  const sa = VEHICLE_ARCHETYPES[a.archetype];
  const sb = VEHICLE_ARCHETYPES[b.archetype];
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  if (sa.air || sb.air || sa.water || sb.water) {
    const dist = Math.hypot(dx, dz);
    const overlap = (sa.radius + sb.radius) * 1.01 - dist;
    return overlap > 0 && dist > 1e-4 ? { nx: dx / dist, nz: dz / dist, overlap } : null;
  }

  // Reject distant pairs before doing trigonometry. Include bumper and corner reach.
  const reach = cornerReach(a.archetype) + cornerReach(b.archetype);
  if (dx * dx + dz * dz > reach * reach) return null;

  const u = roadBody(a);
  const v = roadBody(b);
  let overlap = Infinity;
  let nx = 0;
  let nz = 0;
  // Separating axis test on both cars' forward and lateral axes.
  for (const [x, z] of [[u.fx, u.fz], [u.fz, -u.fx], [v.fx, v.fz], [v.fz, -v.fx]]) {
    const separation = (v.x - u.x) * x + (v.z - u.z) * z;
    const depth = projectedRadius(u, x, z) + projectedRadius(v, x, z) - Math.abs(separation);
    if (depth <= 0) return null;
    if (depth < overlap) {
      overlap = depth;
      nx = separation < 0 ? -x : x;
      nz = separation < 0 ? -z : z;
    }
  }
  return { nx, nz, overlap };
}

/** `joined`: two that are fixed together, so they can't collide */
export function resolveVehicleToVehicleCollisions(vehicles: VehicleState[], joined?: (a: VehicleState, b: VehicleState) => boolean): VehicleCollisionEvent[] {
  const events: VehicleCollisionEvent[] = [];

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      if (Math.abs(a.pos.y - b.pos.y) > 2.2) continue;

      const specA = VEHICLE_ARCHETYPES[a.archetype];
      const specB = VEHICLE_ARCHETYPES[b.archetype];
      const contact = vehicleContact(a, b);
      if (contact && !joined?.(a, b)) {
        const { nx, nz, overlap } = contact;
        const totalMass = specA.mass + specB.mass;
        const ratioA = specB.mass / totalMass;
        const ratioB = specA.mass / totalMass;

        a.pos.x -= nx * overlap * ratioA;
        a.pos.z -= nz * overlap * ratioA;
        b.pos.x += nx * overlap * ratioB;
        b.pos.z += nz * overlap * ratioB;

        const rvx = b.vel.x - a.vel.x;
        const rvz = b.vel.z - a.vel.z;
        const relNormal = rvx * nx + rvz * nz;
        const along = Math.abs(rvx * nz - rvz * nx);
        a.rub = Math.max(a.rub ?? 0, along);
        b.rub = Math.max(b.rub ?? 0, along);

        if (relNormal < 0) {
          // who rammed whom: the one driving into the other faster, going in (the hit itself passes that speed on)
          const intoB = a.vel.x * nx + a.vel.z * nz;
          const intoA = -(b.vel.x * nx + b.vel.z * nz);
          const impulse = -relNormal * 1.18;
          a.vel.x -= nx * impulse * ratioA;
          a.vel.z -= nz * impulse * ratioA;
          b.vel.x += nx * impulse * ratioB;
          b.vel.z += nz * impulse * ratioB;

          const impactSpeed = -relNormal;
          // Off-center hits impart yaw torque/spin proportional to lever arm and mass ratio (#704)
          if (impactSpeed > 2.5) {
            const midX = (a.pos.x + b.pos.x) * 0.5;
            const midZ = (a.pos.z + b.pos.z) * 0.5;
            const rxA = midX - a.pos.x, rzA = midZ - a.pos.z;
            const rxB = midX - b.pos.x, rzB = midZ - b.pos.z;
            const crossA = rzA * (-nx) - rxA * (-nz);
            const crossB = rzB * nx - rxB * nz;
            a.yaw += clamp(crossA * impulse * 0.018 * ratioA, -0.32, 0.32);
            b.yaw += clamp(crossB * impulse * 0.018 * ratioB, -0.32, 0.32);
          }
          a.speed = a.vel.x * Math.sin(a.yaw) + a.vel.z * Math.cos(a.yaw);
          b.speed = b.vel.x * Math.sin(b.yaw) + b.vel.z * Math.cos(b.yaw);
          if (impactSpeed > RAM_SPEED) {
            const attacker = intoB >= intoA ? a : b;
            const victim = attacker === a ? b : a;
            const dmg = ramDamage(impactSpeed);
            damageRammed(victim, dmg);
            damageRammer(attacker, dmg);
            events.push({
              attackerId: attacker.id,
              victimId: victim.id,
              impactSpeed,
              midpoint: { x: (a.pos.x + b.pos.x) * 0.5, y: (a.pos.y + b.pos.y) * 0.5 + 0.7, z: (a.pos.z + b.pos.z) * 0.5 },
            });
          }
        }
      }
    }
  }
  return events;
}

export function recoverVehicle(v: VehicleState): void {
  v.pos = { x: v.lastSafePos.x, y: v.lastSafePos.y + 0.05, z: v.lastSafePos.z };
  v.yaw = v.lastSafeYaw;
  v.vel = { x: 0, y: 0, z: 0 };
  v.speed = 0;
  v.grounded = true;
  v.airTime = 0;
  settleBody(v);
}

const isKicker = (ramp?: RampDef) => ramp?.category === 'stunt' || ramp?.category === 'canal_stunt';

/**
 * Touchdown (#135): the springs take the hit, the car keeps most of its speed, and only a very hard nose-down landing
 * costs health. `hit` is how fast the first wheel met the ground (m/s).
 */
function landVehicle(v: VehicleState, hit: number): void {
  if (hit > 2) v.landing = 0.4;
  if (hit > 1.2) {
    const scrub = 1 - Math.min(0.12, hit * 0.008);
    v.vel.x *= scrub;
    v.vel.z *= scrub;
    // only a very hard landing with the nose deliberately tipped down hurts
    if (hit > 13 && v.airTilt > 0.3) {
      v.health = Math.max(0, v.health - (hit - 11) * 4);
      v.impactFlash = 1.0;
      if (v.health <= 0) v.disabled = true;
    }
  }
  v.airTilt = 0;
}

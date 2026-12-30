import { CIVILIAN_TUNING as TUNING, vehicleDamage } from '../data/civilianConfig';
import type { AgentState, PlayerInput, Vec3 } from '../data/types';
import { AGENT_STANDING } from './botBodies';
import { runOver, vehicleContact } from './civilianHits';
import type { CarBody } from './propCollision';
import { hipCentre, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, type Ragdoll, type RagdollWorld } from './ragdoll';

/**
 * A player knocked off their feet (#719): thrown limp by a vehicle the way civilians are (civilianHits.ts), then back up
 * after a few seconds. It costs nothing but health and the time on the ground. Friends draw the same body from the
 * joints in the player's packet (`fallenPose`).
 */

export const KNOCKDOWN = {
  /** Lying still this long before getting up, and this much longer when the hit took them to 0 HP */
  downSec: 1.5,
  outSec: 3,
  /** Getting back up: still not moving */
  riseSec: 0.8,
  /** Never longer on the ground than this, even on something that keeps rocking */
  maxSec: 10,
  /** Health after a hit that took all of it */
  wakeHealth: 25,
  /** A player has less health than a civilian: the same hit costs the same share of it */
  damageScale: 100 / TUNING.health,
  /** One vehicle hurts a player at most this often */
  cooldownSec: 1,
} as const;

const THROW = 1.1; // as civilianHits.ts
const lift = (closing: number) => Math.min(10, closing * 0.12 + Math.max(0, closing - 12));

/** A vehicle that can run a player down: its id keeps one pass to one blow */
export interface Striker extends CarBody {
  id: string;
}

export interface Knockdown {
  ragdoll: Ragdoll;
  /** Seconds since the blow */
  sec: number;
  /** Seconds lying still */
  still: number;
  /** Took all their health */
  out: boolean;
  /** 0 while on the ground, then up to 1 getting up */
  rise: number;
}

export interface CarHit {
  damage: number;
  closing: number;
  by: string;
  /** Where the vehicle was */
  from: Vec3;
}

export class PlayerKnockdown {
  state: Knockdown | null = null;
  private readonly hurtAt = new Map<string, number>();
  private now = 0;

  get down(): boolean {
    return this.state !== null;
  }

  clear(): void {
    this.state = null;
    this.hurtAt.clear();
  }

  /** On their feet at once, as when they are put somewhere else. Knocked out, that is still on low health. */
  stand(a: AgentState): void {
    if (this.state?.out) a.health = Math.max(a.health, KNOCKDOWN.wakeHealth);
    this.state = null;
  }

  /** Starts getting up now, on at least `health` (a friend's hand, #753). False when not lying there. */
  getUp(a: AgentState, health: number): boolean {
    const s = this.state;
    if (!s || s.rise > 0) return false;
    a.health = Math.max(a.health, health);
    s.rise = Number.EPSILON;
    a.lastGroundY = a.pos.y;
    return true;
  }

  /** Throws `a` limp with a shove `dv` at `point` (m/s). A second blow while down shoves the same body. */
  knock(a: AgentState, point: Vec3, dv: Vec3, out: boolean): void {
    if (!this.state || this.state.rise > 0) {
      const ragdoll = makeRagdoll(standingPoints(a.pos, a.yaw, 1, AGENT_STANDING), a.vel);
      this.state = { ragdoll, sec: 0, still: 0, out, rise: 0 };
    }
    a.aiming = false;
    this.state.out ||= out;
    this.state.still = 0;
    pushRagdoll(this.state.ragdoll, point, dv, 0.5);
  }

  /**
   * Every moving vehicle against `a` on foot. A slow brush is left to pushAgentOutOfVehicles; anything faster knocks
   * them down and hurts them by its speed. Returns the hit, if there was one, after `a.health` has taken it.
   */
  strike(a: AgentState, cars: readonly Striker[], dt: number): CarHit | null {
    this.now += dt;
    if (a.vehicleId || !a.alive) return null;
    const lying = this.state && this.state.rise === 0 ? this.state.ragdoll : undefined;
    for (const car of cars) {
      const reach = car.length / 2 + 2;
      if (Math.abs(a.pos.x - car.pos.x) > reach || Math.abs(a.pos.z - car.pos.z) > reach) continue;
      if (this.now - (this.hurtAt.get(car.id) ?? -Infinity) < KNOCKDOWN.cooldownSec) continue;
      const speed = Math.hypot(a.vel.x, a.vel.z);
      const touch = vehicleContact(car, { pos: a.pos, yaw: speed > 0.01 ? Math.atan2(a.vel.x, a.vel.z) : a.yaw, speed, ragdoll: lying }, dt);
      if (!touch || touch.closing < TUNING.nudgeSpeed) continue;
      // lying down, one pass is one blow, as for civilians: the solver does the rest of the shoving
      if (lying && (!lying.asleep || hipCentre(lying).y > a.pos.y + 0.6)) continue;
      this.hurtAt.set(car.id, this.now);
      const { normal, closing, point } = touch;
      const damage = Math.min(a.health, vehicleDamage(closing) * KNOCKDOWN.damageScale);
      a.health = Math.max(0, a.health - damage);
      const push = closing * THROW;
      const dv = lying ? runOver(normal, closing) : { x: normal.x * push, y: lift(closing), z: normal.z * push };
      this.knock(a, point, dv, a.health <= 0);
      return { damage, closing, by: car.id, from: { ...car.pos } };
    }
    return null;
  }

  /** Moves the body and `a` with it. Returns true on the step they are back on their feet. */
  step(a: AgentState, world: RagdollWorld, dt: number): boolean {
    const s = this.state;
    if (!s) return false;
    s.sec += dt;
    a.vel = { x: 0, y: 0, z: 0 };
    a.grounded = true;
    if (s.rise > 0) {
      s.rise = Math.min(1, s.rise + dt / KNOCKDOWN.riseSec);
      if (s.rise < 1) return false;
      this.state = null;
      return true;
    }
    stepRagdoll(s.ragdoll, world, dt);
    const hips = hipCentre(s.ragdoll);
    const ground = world.groundAt(hips.x, hips.z, hips.y + 0.3);
    a.pos = { x: hips.x, y: ground.y, z: hips.z };
    s.still = s.ragdoll.asleep || s.ragdoll.calmFor > 0.4 ? s.still + dt : 0;
    const wait = KNOCKDOWN.downSec + (s.out ? KNOCKDOWN.outSec : 0);
    if (s.still >= wait || s.sec >= KNOCKDOWN.maxSec) {
      if (s.out) a.health = Math.max(a.health, KNOCKDOWN.wakeHealth);
      s.rise = Number.EPSILON;
      a.lastGroundY = a.pos.y;
    }
    return false;
  }
}

/** The joints relative to `pos` in centimetres, for a friend's game to draw */
export function fallenPose(r: Ragdoll, pos: Vec3): number[] {
  return r.points.flatMap((p) => [Math.round((p.x - pos.x) * 100), Math.round((p.y - pos.y) * 100), Math.round((p.z - pos.z) * 100)]);
}

/** A friend's body from their packet, still as it was sent, around a spot turned by `yaw` (as a rig is) */
export function ragdollFromPose(pose: readonly number[], yaw = 0): Ragdoll | null {
  if (pose.length !== AGENT_STANDING.length * 3 || !pose.every(Number.isFinite)) return null;
  const s = Math.sin(-yaw), c = Math.cos(-yaw);
  const points = AGENT_STANDING.map((_, i) => {
    const x = pose[i * 3] / 100, z = pose[i * 3 + 2] / 100;
    return { x: x * c + z * s, y: pose[i * 3 + 1] / 100, z: z * c - x * s };
  });
  const r = makeRagdoll(points, { x: 0, y: 0, z: 0 });
  r.asleep = true;
  return r;
}

/** What a player on the ground can do: nothing. The view stays put too, so friends see the body lie still. */
export function onTheGround(input: PlayerInput): PlayerInput {
  return {
    ...input, lookDeltaX: 0, lookDeltaY: 0, throttle: 0, steer: 0, strafe: 0, handbrake: false, sprint: false, shiftUp: false, shiftDown: false,
    enterExitVehicle: false, interact: false, interactHeld: false, drop: false, trade: false, toggleMask: false, maskHeld: false,
    fireSidearm: false, fireHeld: false, toggleSuppressor: false, jump: false, aim: false, aimOrigin: null, aimDir: null,
    wheel: 0, recover: false, lockCar: false, tuneRadio: 0, selectSlot: null, flightPitch: 0,
  };
}

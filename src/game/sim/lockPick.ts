import type { PlayerInput, VehicleArchetypeId, Vec3 } from '../data/types';
import { distXZ } from './math';
import { createSimRng } from './simClock';

/**
 * Picking a lock (#885): one lock, used for parked cars and shop tills. Pure and deterministic, and its state is plain
 * data that the view, the sounds and a test all read.
 *
 * The mouse is the pick. Sideways goes from pin to pin, up lifts the one it is under. Only one pin binds at a time: the
 * others are loose on their springs, and the binding one is stiff. Lift that one until it is level, keep it there a
 * moment and it sets. Lift it too far and the pick slips: the first time it skids, loud enough to turn heads, and costs you
 * one pin. The second time costs you all of them.
 */
export interface LockGrade {
  pins: number;
  /** Half the height, out of 1, at which a pin is level */
  half: number;
}
export type LockKind = 'car' | 'till';

export const TILL_LOCK: LockGrade = { pins: 3, half: 0.085 };
const COMMON: LockGrade = { pins: 3, half: 0.08 };
const CAR_LOCKS: Partial<Record<VehicleArchetypeId, LockGrade>> = {
  coupe: { pins: 4, half: 0.075 },
  muscle: { pins: 4, half: 0.07 },
  exotic: { pins: 5, half: 0.055 },
};
export const carLock = (archetype: VehicleArchetypeId): LockGrade => CAR_LOCKS[archetype] ?? COMMON;

/** Pixels of mouse from pin to pin, and from rest to the top for a loose pin */
const STEP_PX = 70;
const LIFT_PX = 200;
/** The binding pin moves at this share of the speed: you feel it before you can overshoot */
const STIFF = 0.5;
/** Seconds a pin has to be held level before it sets */
export const SET_SEC = 0.18;
/** From this far below level the pick trembles */
const NEAR = 0.24;
/** How long a car's alarm sounds after a slip or a smashed window (#723) */
export const CAR_ALARM_SEC = 30;
export const TURN_SEC = 0.35;
/** How far off people hear a first slip, and turn to look */
export const SCRAPE_HEARD_M = 8;
/** Pins drop when you slip, and it takes this long to feel for them again */
const DROP_SEC = 0.6;

export interface LockState {
  id: string;
  kind: LockKind;
  label: string;
  half: number;
  /** The height at which each pin is level, from the front of the lock */
  level: number[];
  /** Which pin binds first, second and so on */
  order: number[];
  /** How many of `order` are set */
  set: number;
  /** The pin the pick is under, and how far it is lifted, 0 to 1 */
  on: number;
  lift: number;
  /** Mouse travel towards the next pin */
  side: number;
  /** Seconds the binding pin has been level */
  held: number;
  /** Seconds until the pins can be felt again after a slip */
  drop: number;
  /** Seconds the plug has been turning, once every pin is set */
  turning: number;
  /** Slips so far: the second is the one that costs you */
  slips: number;
}

export function startLock(id: string, kind: LockKind, label: string, grade: LockGrade, seed: number, slips = 0): LockState {
  const rng = createSimRng(seed);
  const order = Array.from({ length: grade.pins }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const level = order.map(() => 0.42 + rng.int(37) / 100);
  return { id, kind, label, half: grade.half, level, order, set: 0, on: 0, lift: 0, side: 0, held: 0, drop: 0, turning: 0, slips };
}

export const isOpen = (s: LockState): boolean => s.set >= s.order.length;
export const pinSet = (s: LockState, pin: number): boolean => s.order.indexOf(pin) < s.set;
export const binds = (s: LockState): boolean => !isOpen(s) && s.order[s.set] === s.on;
/** What the pick feels: nothing, a loose pin, a stiff one, how close that is to level (0 to 1), or that it is level */
export function feel(s: LockState): { at: 'rest' | 'loose' | 'stiff' | 'level'; near: number } {
  if (s.lift < 0.03 || s.drop > 0) return { at: 'rest', near: 0 };
  if (!binds(s)) return { at: 'loose', near: 0 };
  const below = s.level[s.on] - s.half - s.lift;
  return below <= 0 ? { at: 'level', near: 1 } : { at: 'stiff', near: Math.max(0, 1 - below / NEAR) };
}

export type LockNews = 'moved' | 'set' | 'scrape' | 'slip' | 'turn' | 'open' | null;

export function stepLock(s: LockState, dx: number, dy: number, dt: number): LockNews {
  if (isOpen(s)) {
    s.turning += dt;
    return s.turning >= TURN_SEC ? 'open' : null;
  }
  if (s.drop > 0) {
    s.drop = Math.max(0, s.drop - dt);
    return null;
  }
  // a pin that is up holds the pick: only a clear sideways pull takes it on to the next
  if (s.lift < 0.08 || Math.abs(dx) > 2 * Math.abs(dy)) s.side += dx;
  else s.side *= 0.8;
  const way = Math.sign(s.side);
  if (Math.abs(s.side) >= STEP_PX) {
    s.side = 0;
    const next = s.on + way;
    if (next >= 0 && next < s.order.length) {
      s.on = next;
      s.lift = s.held = 0;
      return 'moved';
    }
  }
  if (pinSet(s, s.on)) {
    s.lift = 0;
    return null;
  }
  s.lift = Math.min(1, Math.max(0, s.lift - (dy / LIFT_PX) * (binds(s) ? STIFF : 1)));
  if (!binds(s)) return null;
  const off = s.lift - s.level[s.on];
  if (off > s.half) {
    const first = s.slips === 0;
    Object.assign(s, { set: first ? Math.max(0, s.set - 1) : 0, slips: first ? 1 : 0, lift: 0, held: 0, side: 0, drop: DROP_SEC });
    return first ? 'scrape' : 'slip';
  }
  if (off < -s.half) {
    s.held = 0;
    return null;
  }
  s.held += dt;
  if (s.held < SET_SEC) return null;
  s.set++;
  s.lift = s.held = 0;
  return isOpen(s) ? 'turn' : 'set';
}

/** Where a lock sits in the world, and which way the plug points into it (a level unit vector) */
export interface LockSpot { at: Vec3; into: { x: number; z: number }; kind: LockKind }

/** A front door's lock is this far behind the front seat (m) */
const BEHIND_SEAT = 0.15;
/** And this far above its cushion, under the window, but no lower off the ground than you can kneel to (m) */
const ABOVE_SEAT = 0.25, LOWEST = 0.62;

/** The lock in the front door on your side of a car. `seat`: where the car's front seats are, from its middle on the ground */
export function carLockSpot(me: Vec3, car: { pos: Vec3; yaw: number }, width: number, seat: { y: number; z: number }): LockSpot {
  const right = { x: Math.cos(car.yaw), z: -Math.sin(car.yaw) }, ahead = { x: Math.sin(car.yaw), z: Math.cos(car.yaw) };
  const dx = me.x - car.pos.x, dz = me.z - car.pos.z;
  const side = dx * right.x + dz * right.z < 0 ? -1 : 1;
  const along = seat.z - BEHIND_SEAT, out = (side * width) / 2;
  return {
    at: { x: car.pos.x + right.x * out + ahead.x * along, y: car.pos.y + Math.max(LOWEST, seat.y + ABOVE_SEAT), z: car.pos.z + right.z * out + ahead.z * along },
    into: { x: -side * right.x, z: -side * right.z }, kind: 'car',
  };
}

/** Step back this far and the wrench falls out */
const REACH_M = 1.5;
/** How long you take to turn to the lock */
const FACE_SEC = 0.4;

export class LockPicking {
  active: LockState | null = null;
  /** Where the lock is. It stays after you stop, for the view to lean back out from. */
  door: LockSpot | null = null;
  /** Holding right click to look round */
  looked = false;
  /** Counts the slips, for the view */
  slips = 0;
  private spot: Vec3 | null = null;
  private face: Vec3 | null = null;
  private facing = 0;
  /** Locks with a first slip on them: stepping away doesn't wipe it */
  private readonly slipped = new Set<string>();
  /** They have let go of the movement keys since they began */
  private still = false;

  start(id: string, kind: LockKind, label: string, grade: LockGrade, me: Vec3, at: Vec3, door: LockSpot): void {
    // the same lock is the same inside every time, so what you learned of it still holds
    let seed = 7;
    for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) % 2_147_483_647;
    this.active = startLock(id, kind, label, grade, seed, this.slipped.has(id) ? 1 : 0);
    this.spot = { ...me };
    this.door = door;
    this.face = { ...at };
    this.facing = FACE_SEC;
    this.still = this.looked = false;
  }

  stop(): void {
    this.active = this.spot = this.face = null;
    this.looked = false;
  }

  prompt(loud: string | null): string | null {
    if (!this.active) return null;
    if (isOpen(this.active)) return 'It turns';
    return `Mouse: lift the stiff pin · Hold right click: look round · ${loud ? `[G] ${loud} · ` : ''}[E] Stop`;
  }

  /** What the rest of the game may still do with the player's input. Holding right click turns your head as usual. */
  steer(input: PlayerInput): PlayerInput {
    const look = input.aim;
    return {
      ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, interact: false, interactHeld: false, drop: false, give: false,
      fireSidearm: false, fireHeld: false, aim: false, lookDeltaX: look ? input.lookDeltaX : 0, lookDeltaY: look ? input.lookDeltaY : 0,
    };
  }

  /** They turn to face the lock as they start, and again after a look round */
  turn(me: Vec3, yaw: number, dt: number): number {
    if (this.facing <= 0 || !this.face || this.looked) return yaw;
    const off = Math.atan2(this.face.x - me.x, this.face.z - me.z) - yaw;
    const step = Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt / this.facing);
    this.facing -= dt;
    return yaw + step;
  }

  /** Call only while `active`. 'left' means they stepped away. */
  step(me: Vec3, input: PlayerInput, dt: number): LockNews | 'left' {
    const s = this.active!;
    const walking = Boolean(input.throttle || input.strafe || input.jump);
    if (!walking) this.still = true;
    if (input.interact || (walking && this.still) || distXZ(me, this.spot!) > REACH_M) {
      this.stop();
      return 'left';
    }
    if (this.looked && !input.aim) this.facing = FACE_SEC; // back to the lock
    this.looked = input.aim;
    const news = input.aim ? stepLock(s, 0, 0, dt) : stepLock(s, input.lookDeltaX, input.lookDeltaY, dt);
    if (news === 'scrape' || news === 'slip') this.slips++;
    if (news === 'scrape') this.slipped.add(s.id);
    if (news === 'slip' || news === 'open') this.slipped.delete(s.id);
    if (news === 'open') this.stop();
    return news;
  }
}

import * as THREE from 'three';
import { castCameraBoom, type CameraCollisionWorld } from './cameraCollision';

/** A wall that moves the lens more than this (metres) in one frame starts a glide; anything slower passes straight through. */
const GLIDE_STEP = 0.07;
/** How quickly a glide settles (1/s, critically damped: about 0.4 s from start to rest) */
const GLIDE_RATE = 13;
/** The same for a wall that turns the lens round the player (radians) */
const GLIDE_TURN = 0.1;
/** How far (radians) the lens may swing round the player to keep them in sight past a building corner */
const DODGE_MAX = 1.5;
const DODGE_STEP = 0.05;
/** The most the swing may change in one frame (radians) */
const DODGE_GROW = 0.3;
const DODGE_RELEASE = 9;

/**
 * Turning beside a wall, or stepping round a corner, can block the on-foot boom from one frame to the next. The
 * lens used to snap in by metres (#547). This takes up the snap and lets it out over a few tenths of a second.
 * The lens always keeps a clear line to the player, so it can never pass through a wall on the way. With no wall
 * involved the pose is left exactly as it was.
 */
export class WallGlide {
  /** How far the wall currently holds the lens from its free spot: outward from the player and up (metres), and round them (radians) */
  private lastOut = 0;
  private lastUp = 0;
  private lastTurn = 0;
  /** What is left of the snap, and how fast it is closing */
  private out = 0;
  private up = 0;
  private outV = 0;
  private upV = 0;
  private dodge = 0;
  private readonly probe = new THREE.Vector3();

  public reset(): void {
    this.out = this.up = this.outV = this.upV = this.dodge = 0;
  }

  /**
   * Moves `pos` (the lens after walls). `free` is where it would sit with no wall, `eye` the point it circles.
   * `settled` is false on the first frame of the on-foot view, when there is nothing to glide from. On stairs and
   * ramps (`level` false) no new glide starts: the floors above and below leave the lens no room to swing.
   */
  public apply(world: CameraCollisionWorld, eye: THREE.Vector3, free: THREE.Vector3, pos: THREE.Vector3, dt: number, settled: boolean, level = true): void {
    const dist = Math.hypot(pos.x - eye.x, pos.z - eye.z);
    const freeBearing = Math.atan2(free.x - eye.x, free.z - eye.z);
    const bearing = dist > 0.05 ? Math.atan2(pos.x - eye.x, pos.z - eye.z) : freeBearing;
    const heldTurn = wrap(bearing - freeBearing);
    const heldOut = dist - Math.hypot(free.x - eye.x, free.z - eye.z);
    const heldUp = pos.y - free.y;
    if (!settled) this.reset();
    else if (level) {
      const jumpOut = heldOut - this.lastOut;
      const jumpUp = heldUp - this.lastUp;
      if (Math.abs(jumpOut) > GLIDE_STEP) this.out -= jumpOut;
      if (Math.abs(jumpUp) > GLIDE_STEP) this.up -= jumpUp;
      const jumpTurn = wrap(heldTurn - this.lastTurn);
      if (Math.abs(jumpTurn) > GLIDE_TURN) this.dodge = wrap(this.dodge - jumpTurn);
    }
    this.lastOut = heldOut;
    this.lastUp = heldUp;
    this.lastTurn = heldTurn;
    if (this.out === 0 && this.up === 0 && this.dodge === 0) return;

    [this.out, this.outV] = settle(this.out, this.outV, dt);
    [this.up, this.upV] = settle(this.up, this.upV, dt);
    const reach = Math.max(0.3, dist + this.out);
    const y = pos.y + this.up;
    const clearAt = (swing: number): number => {
      this.probe.set(eye.x + Math.sin(bearing + swing) * reach, y, eye.z + Math.cos(bearing + swing) * reach);
      const hit = castCameraBoom(world, eye, this.probe);
      return hit.len > 1e-3 ? hit.dist / hit.len : 1;
    };
    // The smallest swing that sees the player, starting from an easing-back version of the last one
    const eased = this.dodge * Math.exp(-DODGE_RELEASE * dt);
    const last = this.dodge;
    let swing = Math.abs(eased) < 1e-3 ? 0 : eased;
    let clear = clearAt(swing);
    for (let k = 1; clear < 1 && k * DODGE_STEP <= DODGE_MAX; k++) {
      for (const side of last < 0 ? [-1, 1] : [1, -1]) {
        const s = eased + side * k * DODGE_STEP;
        if (Math.abs(s) > DODGE_MAX || Math.abs(s - last) > DODGE_GROW) continue;
        const c = clearAt(s);
        if (c > clear) {
          clear = c;
          swing = s;
        }
        if (c >= 1) break;
      }
    }
    this.dodge = swing;
    clearAt(swing);
    pos.copy(eye).lerp(this.probe, clear);
    if (clear < 1) {
      // No swing keeps the whole distance: carry on from where the wall stopped the lens
      this.out = Math.min(this.out, Math.hypot(pos.x - eye.x, pos.z - eye.z) - dist);
      this.up = pos.y - (y - this.up);
    }
  }
}

/** An angle brought into -PI..PI */
function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** One step of a critically damped return to zero */
function settle(x: number, v: number, dt: number): [number, number] {
  const c = v + GLIDE_RATE * x;
  const e = Math.exp(-GLIDE_RATE * dt);
  const nx = (x + c * dt) * e;
  const nv = (v - c * GLIDE_RATE * dt) * e;
  return Math.abs(nx) < 1e-3 && Math.abs(nv) < 1e-2 ? [0, 0] : [nx, nv];
}

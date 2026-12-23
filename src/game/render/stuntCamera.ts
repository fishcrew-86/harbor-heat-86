import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { castCameraBoom, type CameraCollisionWorld } from './cameraCollision';

/** Only a jump that will stay up this long is filmed (seconds) */
const MIN_AIR = 1.25;
/** The roadside shot holds this long after touchdown, so the landing is seen, then cuts back behind the car */
const HOLD_AFTER_LANDING = 0.8;
/** Share of the flight the lens must see for the shot to be worth cutting to */
const MIN_CLEAR = 0.9;

/** One long lens for the whole shot: the car starts small, fills the frame as it passes, then shrinks away */
const LENS = 23;

const POST_HEIGHT = 7;

interface ArcPoint { x: number; y: number; z: number; t: number }

/** The path a car just leaving a ramp will fly, up to where it comes down */
export function flightArc(v: VehicleState, groundAt: CameraCollisionWorld['groundAt']): ArcPoint[] {
  const arc: ArcPoint[] = [];
  for (let t = 0; t < 6; t += 0.08) {
    const p = { x: v.pos.x + v.vel.x * t, y: v.pos.y + v.vel.y * t - 4.9 * t * t, z: v.pos.z + v.vel.z * t, t };
    if (t > 0.2 && p.y <= groundAt(p.x, p.z, p.y)) break;
    arc.push(p);
  }
  return arc;
}

/** Whether a street lamp stands between the lens and the car */
function postBetween(world: CameraCollisionWorld, eye: THREE.Vector3, p: ArcPoint): boolean {
  const dx = p.x - eye.x, dz = p.z - eye.z;
  const len = Math.hypot(dx, dz);
  return (world.posts ?? []).some((post) => {
    const along = ((post.x - eye.x) * dx + (post.z - eye.z) * dz) / len;
    if (along < 0 || along > len) return false;
    const off = Math.abs((post.x - eye.x) * dz - (post.z - eye.z) * dx) / len;
    return off < 1.2 && eye.y + ((p.y - eye.y) * along) / len < post.y + POST_HEIGHT;
  });
}

/**
 * The stunt-jump camera (#515): when a car leaves a ramp for a proper jump, the view cuts to a fixed spot beside the
 * flight. The lens pans and zooms with the car until it has landed, then hands back to the chase camera.
 */
export class StuntCamera {
  readonly pos = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  fov = LENS;
  private vehicleId: string | null = null;
  private landedFor = 0;
  private judged = false;
  private fall = 0;
  /** The ground jolting the camera as the car comes down (metres), fading out */
  private jolt = 0;
  private joltTime = 0;

  /** Moves the shot along. False when there is none: the chase camera has the view. */
  update(v: VehicleState, world: CameraCollisionWorld | null, dt: number): boolean {
    if (v.grounded) this.judged = false;
    if (this.vehicleId !== null && this.vehicleId !== v.id) this.stop();
    if (this.vehicleId === null) {
      if (!world || v.grounded || this.judged || v.airTime < 0.06) return false;
      this.judged = true; // one decision a jump
      if (v.airTime > 0.4 || !this.place(v, world)) return false;
      this.vehicleId = v.id;
      this.landedFor = 0;
      this.aim(v, 1);
      return true;
    }
    if (v.grounded && this.landedFor === 0) {
      this.jolt = 0.22 * THREE.MathUtils.clamp((this.fall - 2) / 8, 0, 1);
      this.joltTime = 0;
    }
    if (!v.grounded) this.fall = -v.vel.y;
    if (v.grounded || this.landedFor > 0) this.landedFor += dt; // a hop after touchdown doesn't restart the shot
    if (this.landedFor > HOLD_AFTER_LANDING || this.pos.distanceToSquared(v.pos as THREE.Vector3) > 120 * 120) {
      this.stop();
      return false;
    }
    this.aim(v, 1 - Math.exp(-30 * dt));
    this.joltTime += dt;
    this.jolt *= Math.exp(-7 * dt);
    this.look.y += Math.sin(this.joltTime * 45) * this.jolt;
    return true;
  }

  stop(): void {
    this.vehicleId = null;
  }

  private aim(v: VehicleState, k: number): void {
    this.look.lerp(new THREE.Vector3(v.pos.x, v.pos.y + 0.6, v.pos.z), k);
    // only a very close or very far car needs the zoom's help
    const far = this.pos.distanceTo(this.look);
    this.fov = THREE.MathUtils.clamp(LENS * (10 / far), LENS, 34) * THREE.MathUtils.clamp(45 / far, 0.6, 1);
  }

  /** Picks the spot beside the flight with the clearest view of it; false when nowhere sees enough */
  private place(v: VehicleState, world: CameraCollisionWorld): boolean {
    const arc = flightArc(v, world.groundAt);
    const last = arc[arc.length - 1];
    const speed = Math.hypot(v.vel.x, v.vel.z);
    if (!last || last.t < MIN_AIR || speed < 8) return false;
    const nx = v.vel.x / speed, nz = v.vel.z / speed;
    let best = 0;
    let bestScore = 0;
    const spot = new THREE.Vector3();
    for (const along of [0.66, 0.72, 0.6, 0.78, 0.54, 0.45]) {
      const mid = arc[Math.floor((arc.length - 1) * along)];
      for (const out of [10.5, 8, 13]) {
        for (const side of [1, -1]) {
          for (const up of [-1.2, 0.4, 2, 4]) {
            spot.set(mid.x + nz * out * side, mid.y + up, mid.z - nx * out * side);
            spot.y = Math.max(spot.y, world.groundAt(spot.x, spot.z, spot.y + 2) + 1.7);
            const clear = (p: ArcPoint, y: number) => {
              const hit = castCameraBoom(world, { x: p.x, y: p.y + y, z: p.z }, spot);
              return hit.dist >= hit.len - 0.05;
            };
            // the landing is the point of the shot: its wheels must be in view, not hidden behind a roof edge
            if (spot.y < last.y + 1.2 || !clear(last, 0.45)) continue;
            const seen = arc.filter((p) => clear(p, 0.8) && !postBetween(world, spot, p)).length / arc.length;
            // looking down on the car makes the jump look low, so a high spot has to be a much clearer one; between
            // equals the first spots are the best framed
            const score = seen - 0.05 * Math.max(0, spot.y - mid.y);
            if (seen < MIN_CLEAR || score <= bestScore + 0.02) continue;
            bestScore = score;
            best = seen;
            this.pos.copy(spot);
          }
        }
      }
    }
    return best >= MIN_CLEAR;
  }
}

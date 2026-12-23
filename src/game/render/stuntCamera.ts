import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { castCameraBoom, type CameraCollisionWorld } from './cameraCollision';

/** Only a jump that will stay up this long is filmed (seconds) */
const MIN_AIR = 1.25;
/** The roadside shot holds this long after touchdown, so the landing is seen, then cuts back behind the car */
const HOLD_AFTER_LANDING = 0.55;
/** Share of the flight the lens must see for the shot to be worth cutting to */
const MIN_CLEAR = 0.9;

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

/**
 * The stunt-jump camera (#515): when a car leaves a ramp for a proper jump, the view cuts to a fixed spot beside the
 * flight. The lens pans and zooms with the car until it has landed, then hands back to the chase camera.
 */
export class StuntCamera {
  readonly pos = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  fov = 40;
  private vehicleId: string | null = null;
  private landedFor = 0;
  private judged = false;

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
    this.landedFor = v.grounded ? this.landedFor + dt : 0;
    if (this.landedFor > HOLD_AFTER_LANDING || this.pos.distanceToSquared(v.pos as THREE.Vector3) > 120 * 120) {
      this.stop();
      return false;
    }
    this.aim(v, 1 - Math.exp(-14 * dt));
    return true;
  }

  stop(): void {
    this.vehicleId = null;
  }

  private aim(v: VehicleState, k: number): void {
    this.look.lerp(new THREE.Vector3(v.pos.x, v.pos.y + 0.6, v.pos.z), k);
    const far = this.pos.distanceTo(this.look);
    const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(4.2 / far)), 20, 46);
    this.fov += (fov - this.fov) * k;
  }

  /** Picks the spot beside the flight with the clearest view of it; false when nowhere sees enough */
  private place(v: VehicleState, world: CameraCollisionWorld): boolean {
    const arc = flightArc(v, world.groundAt);
    const last = arc[arc.length - 1];
    const speed = Math.hypot(v.vel.x, v.vel.z);
    if (!last || last.t < MIN_AIR || speed < 8) return false;
    const nx = v.vel.x / speed, nz = v.vel.z / speed;
    let best = 0;
    const spot = new THREE.Vector3();
    for (const along of [0.58, 0.7, 0.45]) {
      const mid = arc[Math.floor((arc.length - 1) * along)];
      for (const out of [10, 14, 8]) {
        for (const side of [1, -1]) {
          for (const up of [-1.2, 0.8, 3]) {
            spot.set(mid.x + nz * out * side, mid.y + up, mid.z - nx * out * side);
            spot.y = Math.max(spot.y, world.groundAt(spot.x, spot.z, spot.y + 2) + 1.4);
            const seen = arc.filter((p) => {
              const hit = castCameraBoom(world, { x: p.x, y: p.y + 0.8, z: p.z }, spot);
              return hit.dist >= hit.len - 0.05;
            }).length / arc.length;
            if (seen <= best + 0.02) continue; // the first spots are the best framed: only a clearer view beats them
            best = seen;
            this.pos.copy(spot);
          }
        }
      }
    }
    return best >= MIN_CLEAR;
  }
}

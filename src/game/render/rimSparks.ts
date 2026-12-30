import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import type { VehicleState } from '../data/types';
import { isFlat, wheelSpot } from '../sim/flatTyres';

const MAX = 160;
const LIFE = 0.45;
const NEAR = 90;
/** Sparks a second from one rim, at full speed */
const RATE = 55;
type Rolling = Pick<VehicleState, 'id' | 'archetype' | 'pos' | 'yaw' | 'vel' | 'speed' | 'grounded' | 'flats'>;

/** Sparks off bare rims, and the burst itself: scraps of rubber and the bang (#47) */
export class RimSparks {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits = Array.from({ length: MAX }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), born: -9, rubber: false }));
  private readonly known = new Map<string, number>();
  private next = 0;
  private last = 0;
  private owed = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3(0, 0, 1);

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.count = 0;
  }

  update(cars: readonly Rolling[], now: number, eye: THREE.Vector3): void {
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    this.owed += dt * RATE;
    const each = Math.floor(this.owed);
    this.owed -= each;
    const seen = new Set<string>();
    for (const v of cars) {
      seen.add(v.id);
      const flats = v.flats ?? 0, before = this.known.get(v.id);
      this.known.set(v.id, flats);
      const away = Math.hypot(v.pos.x - eye.x, v.pos.y - eye.y, v.pos.z - eye.z);
      if (!flats || away > NEAR) continue;
      const popped = before === undefined ? 0 : flats & ~before;
      if (popped) playGameSfx('tyre_burst', Math.max(0.05, 1 - away / NEAR));
      const roll = Math.min(1, Math.abs(v.speed) / 12);
      for (let i = 0; i < 4; i++) {
        if (!isFlat(v, i)) continue;
        const at = wheelSpot(v, i);
        if ((popped >> i) & 1) for (let n = 0; n < 9; n++) this.throw(at, v, now, true);
        if (v.grounded && roll > 0.25) for (let n = 0; n < each; n++) if (Math.random() < roll) this.throw(at, v, now, false);
      }
    }
    for (const id of this.known.keys()) if (!seen.has(id)) this.known.delete(id);
    this.draw(dt, now);
  }

  private throw(at: { x: number; z: number }, v: Rolling, now: number, rubber: boolean): void {
    const bit = this.bits[(this.next = (this.next + 1) % MAX)];
    const r = () => Math.random() - 0.5;
    bit.pos.set(at.x + r() * 0.15, v.pos.y + 0.14, at.z + r() * 0.15);
    // thrown back off the wheel: the road gets them moving the car's way only a little
    bit.vel.set(v.vel.x * 0.35 + r() * 3.4, 1 + Math.random() * (rubber ? 3.5 : 2.2), v.vel.z * 0.35 + r() * 3.4);
    bit.born = now - Math.random() * 0.12;
    bit.rubber = rubber;
  }

  private draw(dt: number, now: number): void {
    let n = 0;
    for (const bit of this.bits) {
      const age = (now - bit.born) / (bit.rubber ? LIFE * 2 : LIFE);
      if (age < 0 || age >= 1) continue;
      bit.vel.y -= 11 * dt;
      bit.pos.addScaledVector(bit.vel, dt);
      if (bit.pos.y < 0.03 && bit.vel.y < 0 && bit.pos.y > -0.3) bit.vel.y *= -0.35;
      const speed = bit.vel.length() || 1;
      this.q.setFromUnitVectors(this.ahead, this.size.copy(bit.vel).divideScalar(speed));
      const w = bit.rubber ? 2.6 : 1 - age * 0.6;
      this.m.compose(bit.pos, this.q, this.size.set(w, w, bit.rubber ? 0.14 : Math.min(0.5, 0.05 + speed * 0.035) * (1 - age * 0.5)));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, bit.rubber ? RUBBER : this.hot.copy(HOT).lerp(COOL, age));
      n++;
    }
    this.mesh.count = n;
    if (!n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  private readonly hot = new THREE.Color();
}
const HOT = new THREE.Color(0xfff0b8), COOL = new THREE.Color(0xff6a1a), RUBBER = new THREE.Color(0x15161a);

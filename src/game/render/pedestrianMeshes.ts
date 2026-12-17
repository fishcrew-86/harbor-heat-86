import * as THREE from 'three';
import type { Pedestrian } from '../sim/pedestrians';

// Matching jacket, trim, trousers and hair. Wardrobes stay tied to stable sim IDs.
const outfits = [
  [0x168b89, 0xffbb53, 0x253455, 0x331e20],
  [0xb44a59, 0xffecc5, 0x405680, 0x241a21],
  [0xf0ae3c, 0x733d54, 0x354460, 0x613629],
  [0x5666a1, 0x93ebdd, 0x2c3443, 0xc5813d],
  [0xf1debe, 0x287c90, 0x774436, 0x332928],
  [0x7c497d, 0xf48169, 0x263956, 0x1d1723],
  [0x356188, 0xe9e0c1, 0x735446, 0x45302a],
];
const skin = [0xbf7853, 0xe8a477, 0x814831, 0xf4bc8e, 0xa75d41];
const tau = Math.PI * 2;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Pose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  remaining: number;
  yaw: number;
  phase: number;
  weight: number;
}

/** One instanced body batch and one contact-shadow batch for the entire population. */
export class PedestrianMeshes {
  readonly root = new THREE.Group();
  private poses = new Map<number, Pose>();
  private parts: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private local = new THREE.Object3D();
  private world = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private colour = new THREE.Color();
  private time = 0;

  constructor(capacity = 50) {
    this.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ roughness: 0.95 }), capacity * 48);
    this.parts.receiveShadow = true;
    this.shade = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x151228, transparent: true, opacity: 0.28, depthWrite: false }), capacity);
    for (const mesh of [this.parts, this.shade]) {
      mesh.count = 0;
      mesh.frustumCulled = false; // The batch spans the city and its bounds change every frame.
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }
  }

  dispose() {
    for (const mesh of [this.parts, this.shade]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }

  private box(colour: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    const part = this.local;
    part.position.set(x, y, z);
    part.rotation.x = tilt;
    part.scale.set(w, h, d);
    part.updateMatrix();
    const i = this.parts.count++;
    this.parts.setMatrixAt(i, this.matrix.multiplyMatrices(this.world.matrix, part.matrix));
    this.parts.setColorAt(i, this.colour.setHex(colour));
  }

  update(people: readonly Pedestrian[], eye: THREE.Vector3, time: number) {
    const dt = Math.min(0.25, Math.max(0, time - this.time));
    this.time = time;
    this.parts.count = this.shade.count = 0;
    for (const p of people) {
      let pose = this.poses.get(p.id);
      if (!pose) {
        const start = new THREE.Vector3().copy(p.pos);
        pose = { pos: start, target: start.clone(), remaining: 0, yaw: p.yaw, phase: (p.id * 0.37) % 1, weight: 0 };
        this.poses.set(p.id, pose);
      }
      const { scale } = p;
      const { pos } = pose;
      // The far simulation advances every 12 ticks. Consume each new sample
      // at constant speed so the stride doesn't speed up and slow down at 5 Hz.
      if (!pose.target.equals(p.pos)) {
        pose.target.copy(p.pos);
        pose.remaining = p.near ? 1 / 30 : 0.2;
      }
      const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z;
      const blend = pose.remaining > 0 ? Math.min(1, dt / pose.remaining) : 0;
      pose.remaining = Math.max(0, pose.remaining - dt);
      const distance = Math.hypot(dx, dz) * blend;
      pos.lerp(p.pos, blend);
      if (distance > 0.0001) pose.yaw += turn(Math.atan2(dx, dz) - pose.yaw) * (1 - Math.exp(-dt * 11));
      pose.phase = (pose.phase + distance / (1.24 * scale)) % 1;
      pose.weight += ((p.speed > 0 ? 1 : 0) - pose.weight) * (1 - Math.exp(-dt * 14));
      const range = pos.distanceTo(eye);
      this.world.position.copy(pos);
      if (p.pos.y === 0) this.world.position.y = Math.max(pos.y, 0.026); // asphalt top
      this.world.rotation.y = pose.yaw;
      this.world.scale.setScalar(scale);
      this.world.updateMatrix();
      this.draw(p.id, pose, range, p.call?.run === 0);
      if (range < 70) {
        this.matrix.makeScale(0.29 * scale, 1, 0.39 * scale);
        this.matrix.setPosition(pos.x, this.world.position.y + 0.012, pos.z);
        this.shade.setMatrixAt(this.shade.count++, this.matrix);
      }
    }
    this.parts.instanceMatrix.needsUpdate = this.shade.instanceMatrix.needsUpdate = true;
    if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;
  }

  private draw(id: number, { phase, weight }: Pose, range: number, calling: boolean) {
    const [jacket, trim, pants, hair] = outfits[id % outfits.length];
    const face = skin[id % skin.length], cap = id % 4 === 0;
    const bob = -0.026 * Math.cos(phase * 2 * tau) * weight;
    const hip = 0.91 - 0.035 * weight + bob;
    const shirt = id % 3 === 1 ? 0xefe2ca : jacket;
    const width = 0.38 + (id % 3) * 0.025;
    this.box(jacket, 0, hip + 0.305, 0, width, 0.54, 0.25);
    this.box(face, 0, hip + 0.76, 0.01, 0.24, 0.275, 0.234);
    this.box(cap ? trim : hair, 0, hip + 0.894, 0, 0.269, 0.11, 0.27);
    this.box(pants, 0, hip + 0.01, 0, 0.365, 0.18, 0.24);
    if (range < 65) {
      this.box(face, 0, hip + 0.599, 0, 0.14, 0.11, 0.14);
      this.box(hair, 0, hip + 0.785, -0.105, 0.258, 0.175, 0.075);
      if (cap) this.box(trim, 0, hip + 0.853, 0.145, 0.25, 0.027, 0.132);
      else if (id % 3 === 2) {
        this.box(hair, 0, hip + 0.681, -0.13, 0.285, 0.25, 0.105);
        this.box(hair, 0, hip + 0.854, -0.021, 0.308, 0.135, 0.28);
        this.box(trim, 0, hip + 0.897, -0.021, 0.313, 0.025, 0.284);
      } else {
        this.box(hair, -0.031, hip + 0.944, 0.018, 0.192, 0.07, 0.185, -0.21);
      }
      this.box(shirt, 0, hip + 0.345, 0.13, 0.152, 0.425, 0.019);
      this.box(trim, 0, hip + 0.496, 0.143, width, 0.052, 0.018);
      this.box(trim, 0, hip + 0.496, -0.127, width, 0.052, 0.014);
      this.box(0x352839, 0, hip + 0.093, 0, 0.396, 0.048, 0.26);
      if (range < 22) {
        this.box(0xf3d28a, 0, hip + 0.093, 0.136, 0.072, 0.046, 0.016);
        this.box(trim, 0, hip + 0.31, 0.142, 0.016, 0.36, 0.01);
        this.box(face, 0, hip + 0.74, 0.138, 0.042, 0.048, 0.043);
        for (const side of [-1, 1]) {
          const shades = id % 3 === 0;
          this.box(0x261d2b, side * 0.057, hip + 0.782, 0.132, shades ? 0.106 : 0.027, shades ? 0.058 : 0.024, 0.016);
          this.box(face, side * 0.125, hip + 0.742, 0, 0.029, 0.063, 0.042);
        }
      }
    }
    for (const side of [-1, 1]) {
      // During stance the shoe travels backward at the walker's forward speed.
      // In swing it clears the ground. Solve the knee between hip and ankle.
      const t = (phase + (side < 0 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, (t - 0.5) * 2);
      const ankleZ = (t < 0.5 ? 0.31 - 1.24 * t : -0.31 * Math.cos(Math.PI * swing)) * weight;
      const ankleY = 0.087 + 0.146 * Math.sin(Math.PI * swing) * weight;
      const x = side * 0.101;
      const rise = hip - ankleY, length = Math.hypot(rise, ankleZ);
      const bend = Math.sqrt(Math.max(0, 0.414 ** 2 - length ** 2)) / length;
      const kneeY = (hip + ankleY) / 2 + ankleZ * bend, kneeZ = ankleZ / 2 + rise * bend;
      if (range < 85) {
        this.box(pants, x, (hip + kneeY) / 2, kneeZ / 2, 0.162, 0.45, 0.18, -Math.atan2(kneeZ, hip - kneeY));
        this.box(pants, x, (kneeY + ankleY) / 2, (kneeZ + ankleZ) / 2, 0.14, 0.44, 0.147,
          Math.atan2(kneeZ - ankleZ, kneeY - ankleY));
        this.box(0x282435, x, ankleY - 0.027, ankleZ + 0.052, 0.155, 0.102, 0.266);
        this.box(0xeee4ce, x, ankleY - 0.074, ankleZ + 0.052, 0.16, 0.026, 0.272);
      } else this.box(pants, x, hip / 2, ankleZ / 2, 0.156, hip, 0.17, -Math.atan2(ankleZ, hip));
      const arm = side * (width / 2 + 0.065);
      const phone = calling && side > 0;
      const a = phone ? 1.24 : -ankleZ * 1.24 - 0.085;
      const elbowY = hip + 0.49 - 0.298 * Math.cos(a), elbowZ = 0.298 * Math.sin(a);
      this.box(jacket, arm, (hip + 0.49 + elbowY) / 2, elbowZ / 2, 0.148, 0.365, 0.167, -a);
      const fore = phone ? 3.94 : a + 0.29;
      if (phone) {
        this.box(0x171a2a, 0.17, hip + 0.69, 0.06, 0.09, 0.29, 0.11, -0.25);
        this.box(0x252b36, 0.17, hip + 0.88, 0.009, 0.025, 0.14, 0.025, -0.25);
      }
      this.box(shirt, arm, elbowY - 0.136 * Math.cos(fore), elbowZ + 0.136 * Math.sin(fore), 0.119, 0.31, 0.132, -fore);
      if (range < 65) {
        this.box(trim, arm, elbowY - 0.251 * Math.cos(fore), elbowZ + 0.251 * Math.sin(fore), 0.128, 0.053, 0.141, -fore);
        this.box(face, arm, elbowY - 0.311 * Math.cos(fore), elbowZ + 0.311 * Math.sin(fore), 0.108, 0.133, 0.12, -fore);
      }
    }
  }
}

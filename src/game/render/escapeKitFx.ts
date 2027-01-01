import * as THREE from 'three';
import { smokeRadius, THROW, type Thrown, type VestKind } from '../sim/escapeKit';
import { createSmokeCloud } from './damageSmoke';
import { reachWithArm, type AgentRig } from './entityMeshes';
import { catchesLamps } from './lampLight';

/** What the escape kit looks and sounds like (#952): the vest on a body, hands patching a wound, and canisters going off */

function buildVest(kind: VestKind): THREE.Group {
  const heavy = kind === 'heavy_vest', vest = new THREE.Group();
  const paint = (color: number, roughness: number) => catchesLamps(new THREE.MeshStandardMaterial({ color, roughness, flatShading: true }));
  const cloth = paint(heavy ? 0x4d5a3e : 0x35436a, 0.9), dark = paint(heavy ? 0x2c3424 : 0x212b48, 0.95), steel = paint(0x8d949c, 0.5);
  const add = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = m === cloth;
    vest.add(mesh);
  };
  const thick = heavy ? 0.1 : 0.06;
  add(0.5, 0.5, thick, cloth, 0, 1.3, 0.15);
  add(0.5, 0.54, thick, cloth, 0, 1.29, -0.15);
  for (const side of [-1, 1]) {
    add(0.07, 0.34, 0.3, dark, side * 0.235, 1.2, 0);
    add(0.1, 0.05, 0.36, dark, side * 0.15, 1.58, 0);
    add(0.06, 0.035, 0.02, steel, side * 0.15, 1.51, 0.155 + thick / 2);
  }
  for (const y of heavy ? [1.14, 1.25, 1.36] : [1.16, 1.3]) add(0.44, 0.025, 0.014, dark, 0, y, 0.152 + thick / 2);
  for (const y of [1.16, 1.3, 1.44]) add(0.44, 0.025, 0.014, dark, 0, y, -0.152 - thick / 2);
  add(0.16, 0.035, 0.03, steel, 0, 1.53, -0.155 - thick / 2); // the drag handle
  if (heavy) {
    for (const side of [-1, 1]) add(0.12, 0.09, 0.3, cloth, side * 0.235, 1.545, 0); // shoulder guards
    add(0.28, 0.2, 0.06, cloth, 0, 0.97, 0.17);
    for (const x of [-0.14, 0, 0.14]) add(0.11, 0.13, 0.05, dark, x, 1.12, 0.225);
  }
  return vest;
}

/** Each vest is made the first time somebody wears it */
export function wearVest(rig: AgentRig, kind: VestKind | undefined): void {
  const made = (rig.torso.userData.vests ??= {}) as Partial<Record<VestKind, THREE.Group>>;
  if (kind && !made[kind]) rig.torso.add((made[kind] = buildVest(kind)));
  for (const k of Object.keys(made) as VestKind[]) made[k]!.visible = k === kind;
}

const at = new THREE.Vector3(), pole = new THREE.Vector3();
/** One hand holds the other forearm and winds round it */
export function posePatching(rig: AgentRig, time: number): void {
  rig.head.rotation.x = 0.35;
  reachWithArm(rig.leftArm, at.set(0.05, 1.18, 0.36), pole.set(1, -0.7, 0));
  reachWithArm(rig.rightArm, at.set(-0.02 + Math.cos(time * 5) * 0.06, 1.2 + Math.sin(time * 5) * 0.07, 0.4), pole.set(-1, -0.6, 0));
}

/** Forearm over the eyes, swaying */
export function poseBlinded(rig: AgentRig, time: number): void {
  rig.head.rotation.x = 0.3;
  rig.body.rotation.z = Math.sin(time * 3) * 0.06;
  reachWithArm(rig.leftArm, at.set(0.02, 1.68, 0.26), pole.set(1, 0.1, 0.3));
  reachWithArm(rig.rightArm, at.set(-0.3, 1.25 + Math.sin(time * 4) * 0.05, 0.42), pole.set(-1, -0.5, 0));
}

const CAN = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 10);
const BAND = new THREE.CylinderGeometry(0.0365, 0.0365, 0.03, 10);
const PIN = new THREE.CylinderGeometry(0.014, 0.02, 0.035, 8);
const paints = { smoke: new THREE.MeshStandardMaterial({ color: 0x59634a, roughness: 0.6 }), flash: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.4 }),
  band: new THREE.MeshStandardMaterial({ color: 0xf2e25a, roughness: 0.6 }), pin: new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.6 }) };

interface Shown { can: THREE.Group; cloud?: ReturnType<typeof createSmokeCloud>; burst?: THREE.Mesh; landed: boolean; off: boolean }

/** Everything thrown, drawn and heard: in the air, on the ground and going off */
export class EscapeKitFx {
  private readonly shown = new Map<Thrown, Shown>();
  private patching = false;

  constructor(private readonly scene: THREE.Scene, private readonly play: (id: string, volume: number) => void) {}

  update(thrown: readonly Thrown[], patching: boolean, time: number, ear: THREE.Vector3): void {
    if (patching && !this.patching) this.play('kit_bandage', 0.7);
    this.patching = patching;
    for (const t of thrown) this.draw(t, time, ear);
    for (const [t, s] of this.shown) if (!thrown.includes(t)) this.remove(t, s);
  }

  private draw(t: Thrown, time: number, ear: THREE.Vector3): void {
    const heard = (id: string, far: number, loud: number) => {
      const volume = loud * (1 - Math.hypot(t.pos.x - ear.x, t.pos.y - ear.y, t.pos.z - ear.z) / far);
      if (volume > 0.02) this.play(id, volume);
    };
    let s = this.shown.get(t);
    if (!s) {
      const can = new THREE.Group(), band = new THREE.Mesh(BAND, paints.band), pin = new THREE.Mesh(PIN, paints.pin), body = new THREE.Mesh(CAN, paints[t.kind]);
      pin.position.y = 0.085;
      band.position.y = 0.03;
      body.castShadow = true;
      can.add(body, band, pin);
      this.scene.add(can);
      this.shown.set(t, s = { can, landed: false, off: false });
      if (t.off === null) heard('kit_throw', 20, 0.7);
    }
    s.can.position.set(t.pos.x, t.pos.y - (t.landed === null ? 0 : 0.02), t.pos.z);
    if (t.landed === null) s.can.rotation.set(t.age * 9, t.n, t.age * 4);
    else s.can.rotation.set(Math.PI / 2, 0, t.n * 1.7);
    if (t.landed !== null && !s.landed) {
      s.landed = true;
      if (t.off === null) heard('kit_land', 30, 0.8);
    }
    if (t.off === null) return;
    if (!s.off) {
      s.off = true;
      if (t.off < 0.5) heard(t.kind === 'smoke' ? 'kit_smoke' : 'kit_flash', t.kind === 'smoke' ? 45 : 130, 1);
    }
    if (t.kind === 'smoke') {
      if (!s.cloud) this.scene.add((s.cloud = createSmokeCloud()).mesh);
      const clearing = Math.max(0, (t.off - THROW.lastSec) / THROW.clearSec);
      s.cloud.mesh.position.set(t.pos.x, t.pos.y, t.pos.z);
      s.cloud.update(Math.max(smokeRadius(Math.min(t.off, THROW.lastSec)), 0.3), Math.max(0, 1 - clearing), time);
      return;
    }
    if (!s.burst) {
      s.burst = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      this.scene.add(s.burst);
    }
    const k = Math.min(1, t.off / 0.45);
    s.burst.position.set(t.pos.x, t.pos.y + 0.4, t.pos.z);
    s.burst.scale.setScalar(0.5 + 3.2 * Math.sqrt(k));
    (s.burst.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - k) ** 2;
    s.burst.visible = k < 1;
  }

  private remove(t: Thrown, s: Shown): void {
    this.scene.remove(s.can);
    if (s.cloud) {
      this.scene.remove(s.cloud.mesh);
      (s.cloud.mesh.material as THREE.Material).dispose();
      s.cloud.mesh.dispose();
    }
    if (s.burst) {
      this.scene.remove(s.burst);
      s.burst.geometry.dispose();
      (s.burst.material as THREE.Material).dispose();
    }
    this.shown.delete(t);
  }
}

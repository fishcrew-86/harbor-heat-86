import * as THREE from 'three';
import { smokeRadius, THROW, type Thrown, type VestKind } from '../sim/escapeKit';
import { radialTexture } from './atmosphere';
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
  if (heavy) add(0.5, 0.5, thick, cloth, 0, 1.3, 0.15);
  else {
    // cut out at the neck, and narrower at the chest than at the ribs
    add(0.48, 0.28, thick, cloth, 0, 1.18, 0.15);
    add(0.42, 0.12, thick, cloth, 0, 1.38, 0.15);
    for (const side of [-1, 1]) add(0.11, 0.13, thick, cloth, side * 0.155, 1.5, 0.15);
  }
  add(0.5, 0.54, thick, cloth, 0, 1.29, -0.15);
  for (const side of [-1, 1]) {
    add(0.07, 0.34, 0.3, dark, side * 0.235, 1.2, 0);
    add(0.11, 0.05, 0.3 + thick, cloth, side * 0.155, 1.575, 0); // over the shoulder, from plate to plate
    add(0.06, 0.035, 0.02, steel, side * 0.155, 1.5, 0.155 + thick / 2);
  }
  for (const y of heavy ? [1.14, 1.25, 1.36] : [1.12, 1.24]) add(0.44, 0.025, 0.014, dark, 0, y, 0.152 + thick / 2);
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
const LINEN = new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.95 });
/** The roll in one hand and what is already wound round the other forearm; both there only while they patch up */
export function holdBandage(rig: AgentRig, on: boolean): void {
  let linen = rig.torso.userData.linen as THREE.Mesh[] | undefined;
  if (!linen && on) {
    const wound = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.066, 0.17, 10), LINEN);
    wound.position.y = -0.13;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12), LINEN);
    roll.position.set(0, -0.09, 0.02);
    roll.rotation.z = Math.PI / 2;
    (rig.leftArm.userData.elbow as THREE.Group).add(wound);
    (rig.rightArm.userData.wrist as THREE.Group).add(roll);
    // where it bled through, and the loose end running to the roll
    const stain = new THREE.Mesh(new THREE.CylinderGeometry(0.0725, 0.0705, 0.055, 10), new THREE.MeshStandardMaterial({ color: 0xa3201c, roughness: 0.9 }));
    wound.add(stain);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.006), LINEN);
    tail.position.set(0, -0.07, 0.056);
    tail.rotation.x = 0.12;
    roll.add(tail);
    linen = rig.torso.userData.linen = [wound, roll];
  }
  for (const piece of linen ?? []) piece.visible = on;
}

/** One forearm held up across the chest while the other hand winds round it */
export function posePatching(rig: AgentRig, time: number): void {
  rig.head.rotation.x = 0.35;
  reachWithArm(rig.leftArm, at.set(0.13, 1.22, 0.52), pole.set(1, -0.9, 0));
  reachWithArm(rig.rightArm, at.set(0.06 + Math.cos(time * 5) * 0.09, 1.24 + Math.sin(time * 5) * 0.11, 0.4), pole.set(-1, -0.6, 0));
}

/** Forearm over the eyes, swaying */
export function poseBlinded(rig: AgentRig, time: number): void {
  rig.head.rotation.x = 0.3;
  rig.body.rotation.z = Math.sin(time * 3) * 0.06;
  reachWithArm(rig.leftArm, at.set(-0.06, 1.8, 0.27), pole.set(1, 0.25, 0.3));
  reachWithArm(rig.rightArm, at.set(-0.3, 1.25 + Math.sin(time * 4) * 0.05, 0.42), pole.set(-1, -0.5, 0));
}

const CAN = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 10);
const BAND = new THREE.CylinderGeometry(0.0365, 0.0365, 0.03, 10);
const PIN = new THREE.CylinderGeometry(0.014, 0.02, 0.035, 8);
const paints = { smoke: new THREE.MeshStandardMaterial({ color: 0x59634a, roughness: 0.6 }), flash: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.4 }),
  band: new THREE.MeshStandardMaterial({ color: 0xf2e25a, roughness: 0.6 }), pin: new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.6 }) };

let glareMap: THREE.DataTexture | undefined;
/** The light of a flash going off */
function glare(): THREE.DataTexture {
  if (glareMap) return glareMap;
  const N = 256, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, r = Math.hypot(dx, dy), turn = Math.atan2(dy, dx);
    // a white core, and thin spikes of yellow light: a soft round edge reads as a puff of smoke
    const spike = Math.abs(Math.cos(turn * 4 + 0.4)) ** 14 * 0.9 + Math.abs(Math.cos(turn * 7 + 1.3)) ** 24 * 0.6;
    const v = Math.min(1, Math.max(0, 1 - r / 0.42) * 3 + Math.max(0, 1 - r) ** 1.5 * spike * 1.6 + Math.max(0, 1 - r) ** 3 * 0.6);
    const white = Math.max(0, Math.min(1, (0.5 - r) / 0.3));
    px.set([255, Math.round(214 + 41 * white), Math.round(110 + 140 * white), Math.round(v * 255)], (y * N + x) * 4);
  }
  glareMap = new THREE.DataTexture(px, N, N);
  glareMap.magFilter = glareMap.minFilter = THREE.LinearFilter;
  glareMap.needsUpdate = true;
  return glareMap;
}

/** Light has depth: it is hidden only by what stands well in front of it, so the road doesn't cut it off in a line */
const standsClear: THREE.Material['onBeforeCompile'] = (shader) => {
  shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
	vec4 front = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 4.5, -0.2), 1.0);
	gl_Position.z = front.z / front.w * gl_Position.w;`);
};

const POOL = new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2);

interface Shown { can: THREE.Group; cloud?: ReturnType<typeof createSmokeCloud>; burst?: THREE.Sprite; pool?: THREE.Mesh; landed: boolean; off: boolean }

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
      s.burst = new THREE.Sprite(new THREE.SpriteMaterial({ map: glare(), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
      s.burst.material.onBeforeCompile = standsClear;
      s.burst.renderOrder = 60; // over the far skyline too
      // what it lights up on the ground round it
      s.pool = new THREE.Mesh(POOL, new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0xfff4d8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      s.pool.renderOrder = 2;
      this.scene.add(s.burst, s.pool);
    }
    const k = Math.min(1, t.off / 0.45);
    s.burst.position.set(t.pos.x, t.pos.y + 1.4, t.pos.z);
    s.burst.scale.setScalar(4.5 + 4.5 * Math.sqrt(k));
    s.burst.material.opacity = 1 - k * k;
    s.pool!.position.set(t.pos.x, t.pos.y + 0.04, t.pos.z);
    (s.pool!.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    s.burst.visible = s.pool!.visible = k < 1;
  }

  private remove(t: Thrown, s: Shown): void {
    this.scene.remove(s.can);
    if (s.cloud) {
      this.scene.remove(s.cloud.mesh);
      (s.cloud.mesh.material as THREE.Material).dispose();
      s.cloud.mesh.dispose();
    }
    if (s.burst) {
      this.scene.remove(s.burst, s.pool!);
      s.burst.material.dispose();
      (s.pool!.material as THREE.Material).dispose();
    }
    this.shown.delete(t);
  }
}

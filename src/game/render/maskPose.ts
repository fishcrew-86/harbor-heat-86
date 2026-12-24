import * as THREE from 'three';
import type { MaskUpState } from '../data/types';
import { maskPull } from '../sim/maskUp';
import { nightU } from './atmosphere';
import { reachWithArm, type AgentRig } from './entityMeshes';

/** A key: the moment (0..1 of the pull) and the values there */
export type Key = [at: number, ...values: number[]];

/** The values at `t`, eased between keys */
export function track(keys: readonly Key[], t: number): number[] {
  const next = keys.findIndex((k) => k[0] > t);
  if (next === 0) return keys[0].slice(1);
  if (next < 0) return keys[keys.length - 1].slice(1);
  const [a, b] = [keys[next - 1], keys[next]];
  const s = THREE.MathUtils.smoothstep(t, a[0], b[0]);
  return b.slice(1).map((v, i) => a[i + 1] + (v - a[i + 1]) * s);
}

/** Taking it off is the same motion backwards */
export function pullAt(m: MaskUpState | undefined): number | null {
  const p = maskPull(m);
  return p === null ? null : m!.to ? p : 1 - p;
}

/**
 * The mask against where it is worn: across, up, forward (m), nodding (rad), how full it is from top to hem, and how far it
 * is stretched open. It goes up in front of the face and right over the hair before it comes down, so nothing pokes through.
 */
const MASK: Key[] = [
  [0.12, 0, -0.5, 0.26, 0.5, 0.6, 1],
  [0.3, 0, -0.2, 0.38, 0.3, 0.7, 1],
  [0.38, 0, -0.17, 0.38, 0.2, 0.7, 1],
  [0.52, 0, 0.2, 0.36, -0.1, 0.8, 1.15],
  [0.59, 0, 0.42, 0.24, -0.2, 0.85, 1.22],
  [0.65, 0, 0.47, 0, -0.05, 0.9, 1.24],
  [0.74, 0, 0.24, -0.01, 0, 1, 1.28],
  [0.82, 0, 0.05, 0, 0, 1, 1.24],
  [0.9, 0, 0, 0, 0, 1, 1],
];
/** How much wider the hands pull its narrow neck, so it goes over hair and nose */
const FLARE: Key[] = [[0.44, 0], [0.6, 0.85], [0.78, 0.7], [0.88, 0]];
/** Each hand against the mask: out to the side, up, forward (m) */
const GRIP: Key[] = [
  [0, 0.1, 0.02, 0.03],
  [0.4, 0.12, 0, 0.02],
  [0.6, 0.2, -0.05, 0.01],
  [0.78, 0.19, -0.04, 0.02],
  [0.84, 0.15, -0.02, 0.03],
  [0.88, 0.2, -0.04, 0.05],
  [1, 0.34, -0.3, 0.14],
];
/** The hair pressed flat as the cloth comes over it: across, up */
const HAIR: Key[] = [[0.73, 1, 1], [0.8, 0.74, 0.86]];
/** A little light on the cloth while it moves, or at night it is lost against hair and jacket */
const GLOW: Key[] = [[0.12, 0], [0.25, 1], [0.85, 1], [1, 0]];
/** How much the arms leave their walk for the mask */
const REACH: Key[] = [[0, 0], [0.14, 1], [0.86, 1], [1, 0]];
/** The shoulders go in and up with raised arms (m), or the sleeve's open end hangs outside the jacket */
const SHRUG: Key[] = [[0.36, 0, 0], [0.52, 0.1, 0.06], [0.84, 0.1, 0.06], [0.94, 0, 0]];
const NOD: Key[] = [[0.55, 0], [0.7, 0.16], [0.82, 0.22], [1, 0]];

const target = new THREE.Vector3();
const pole = new THREE.Vector3();
const walkArm = new THREE.Quaternion();
const walkElbow = new THREE.Quaternion();

/** Widens the mask's neck on a copy of its own geometry; setMasked puts the original back */
function flare(mask: THREE.Mesh, amount: number): void {
  const worn = (mask.userData.geometry ??= mask.geometry) as THREE.BufferGeometry;
  const from = worn.getAttribute('position');
  let open = mask.userData.open as THREE.BufferGeometry | undefined;
  if (!open) {
    open = mask.userData.open = worn.clone();
    open.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(from.count * 3), 3));
  }
  const to = open.getAttribute('position');
  for (let i = 0; i < from.count; i++) {
    const y = from.getY(i);
    const z = from.getZ(i);
    const pulled = amount * (1 - THREE.MathUtils.smoothstep(y, -0.04, 0.2));
    to.setXYZ(i, from.getX(i) * (1 + pulled), y, z * (1 + pulled) + (z > 0 ? 0.08 * pulled : 0)); // further in front, for the nose
  }
  to.needsUpdate = true;
  mask.geometry = open;
}

/**
 * The third-person pull (#545), over whatever the walk has set: out from the jacket, up over the head in both hands and
 * down onto it. The mask that moves is the one that is worn. Call after the walk pose, every frame of the pull.
 */
export function poseMaskUp(rig: AgentRig, m: MaskUpState): void {
  const t = pullAt(m);
  if (t === null) return;
  const mask = rig.maskMesh;
  mask.visible = t > 0.12;
  if (rig.hair) {
    const [across, up] = track(HAIR, t);
    rig.hair.visible = t < 0.84;
    rig.hair.scale.set(across, up, across);
  }
  const worn = mask.material as THREE.MeshStandardMaterial;
  const lit = (mask.userData.lit ??= worn.clone()) as THREE.MeshStandardMaterial;
  lit.emissive.setHex(0x8088a0);
  lit.emissiveIntensity = 0.11 * nightU.value * track(GLOW, t)[0];
  mask.userData.material ??= worn;
  mask.material = lit;
  const [x, y, z, nod, full, open] = track(MASK, t);
  mask.position.add(target.set(x, y, z)); // setMasked put it back in place first
  mask.rotation.x = nod;
  mask.scale.set(open, full, open);
  flare(mask, track(FLARE, t)[0]);
  rig.head.rotation.x = track(NOD, t)[0];

  const [weight] = track(REACH, t);
  const [out, up, forward] = track(GRIP, t);
  const [inward, lift] = track(SHRUG, t);
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    const elbow = arm.userData.elbow as THREE.Group;
    arm.position.x -= side * inward; // setMasked put the shoulder back first
    arm.position.y += lift;
    walkArm.copy(arm.quaternion);
    walkElbow.copy(elbow.quaternion);
    target.set(rig.head.position.x + x + side * out, rig.head.position.y + y + up, z + forward);
    reachWithArm(arm, target, pole.set(side, -0.35, 0.15));
    arm.quaternion.slerpQuaternions(walkArm, arm.quaternion.clone(), weight);
    elbow.quaternion.slerpQuaternions(walkElbow, elbow.quaternion.clone(), weight);
  }
}

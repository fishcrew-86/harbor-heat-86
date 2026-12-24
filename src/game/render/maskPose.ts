import * as THREE from 'three';
import type { MaskUpState } from '../data/types';
import { maskPull } from '../sim/maskUp';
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

/** The mask against where it is worn: across, up, forward (m), nodding (rad), and how full it is from top to hem */
const MASK: Key[] = [
  [0.12, 0, -0.5, 0.26, 0.5, 0.6],
  [0.32, 0, -0.22, 0.36, 0.3, 0.7],
  [0.42, 0, -0.18, 0.36, 0.2, 0.7],
  [0.64, 0, 0.27, 0.07, -0.25, 0.85],
  [0.88, 0, 0, 0, 0, 1],
];
/** Each hand against the mask's own hem: out to the side, up, forward (m) */
const GRIP: Key[] = [
  [0, 0.1, 0.02, 0.03],
  [0.64, 0.13, 0.04, 0.02],
  [0.88, 0.12, 0.06, 0.04],
];
/** How much the arms leave their walk for the mask */
const REACH: Key[] = [[0, 0], [0.14, 1], [0.86, 1], [1, 0]];
const NOD: Key[] = [[0.4, 0], [0.62, 0.22], [0.8, 0.26], [1, 0]];

const target = new THREE.Vector3();
const pole = new THREE.Vector3();
const walkArm = new THREE.Quaternion();
const walkElbow = new THREE.Quaternion();

/**
 * The third-person pull (#545), over whatever the walk has set: out from the jacket, up over the head in both hands and
 * down onto it. The mask that moves is the one that is worn. Call after the walk pose, every frame of the pull.
 */
export function poseMaskUp(rig: AgentRig, m: MaskUpState): void {
  const t = pullAt(m);
  if (t === null) return;
  const mask = rig.maskMesh;
  mask.visible = t > 0.12;
  if (rig.hair) rig.hair.visible = t < 0.79;
  const [x, y, z, nod, full] = track(MASK, t);
  mask.position.add(target.set(x, y, z)); // setMasked put it back in place first
  mask.rotation.x = nod;
  mask.scale.set(1, full, 1);
  rig.head.rotation.x = track(NOD, t)[0];

  const [weight] = track(REACH, t);
  const [out, up, forward] = track(GRIP, t);
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    const elbow = arm.userData.elbow as THREE.Group;
    walkArm.copy(arm.quaternion);
    walkElbow.copy(elbow.quaternion);
    target.set(rig.head.position.x + x + side * out, rig.head.position.y + y + up, z + forward);
    reachWithArm(arm, target, pole.set(side, -0.35, 0.15));
    arm.quaternion.slerpQuaternions(walkArm, arm.quaternion.clone(), weight);
    elbow.quaternion.slerpQuaternions(walkElbow, elbow.quaternion.clone(), weight);
  }
}

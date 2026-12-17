import * as THREE from 'three';
import { reachWithArm, type AgentRig } from './entityMeshes';
import type { GunKind, GunModel } from './gunMeshes';

export type LongGunKind = Exclude<GunKind, 'pistol'>;

/** Each long gun: where its butt ends and where the support hand goes (y, z) in the gun's own space, and how far side on to stand */
const STOCKED: Record<LongGunKind, { butt: number; support: [number, number]; turn: number }> = {
  smg: { butt: -0.355, support: [-0.01, 0.145], turn: -0.3 },
  bolt_rifle: { butt: -0.43, support: [-0.02, 0.27], turn: -0.75 },
  shotgun: { butt: -0.42, support: [0.0, 0.33], turn: -0.75 },
  assault_rifle: { butt: -0.418, support: [0.015, 0.26], turn: -0.75 },
  machine_gun: { butt: -0.435, support: [-0.02, 0.3], turn: -0.75 },
};
/** Lowered: the gun slants down across the body, muzzle to the left */
const LOW = { x: -0.13, y: 1.1, z: 0.27, tip: 0.62, across: 0.75, turn: -0.15 };

const RIGHT_ELBOW = new THREE.Vector3(-1, -0.8, -0.2);
const LEFT_ELBOW = new THREE.Vector3(0.1, -1, 0);
const spot = new THREE.Vector3();
const spin = new THREE.Quaternion();
const turnBy = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Puts a long gun in both hands: in the shoulder along the view pitch when aiming (side on, the face still towards
 * the target), else low across the body. Call after the rig has its walking pose; `gun` is placed in world space.
 */
export function poseLongGun(rig: AgentRig, gun: THREE.Object3D, kind: LongGunKind, aiming: boolean, pitch: number): void {
  const { butt, support, turn } = STOCKED[kind];
  const bodyTurn = aiming ? turn : LOW.turn;
  rig.body.rotation.y = bodyTurn;
  rig.maskMesh.parent!.rotation.y = -bodyTurn;
  rig.root.userData.longGun = true;

  if (aiming) {
    spin.setFromEuler(turnBy.set(-pitch, 0, 0));
    gun.position.set(0, 0, -butt).applyQuaternion(spin).add(spot.set(-0.18, 1.41, turn < -0.5 ? -0.03 : 0.07));
  } else {
    spin.setFromEuler(turnBy.set(LOW.tip, LOW.across, 0));
    gun.position.set(LOW.x, LOW.y, LOW.z);
  }
  gun.position.y += rig.body.position.y; // rides the walk's bob
  rig.root.updateWorldMatrix(true, true);
  rig.root.localToWorld(gun.position);
  rig.root.getWorldQuaternion(gun.quaternion).multiply(spin);
  gun.updateWorldMatrix(false, true);
  const reach = (arm: THREE.Group, x: number, y: number, z: number, elbow: THREE.Vector3) =>
    reachWithArm(arm, rig.body.worldToLocal(gun.localToWorld(spot.set(x, y, z))), elbow);
  reach(rig.rightArm, 0, -0.035, -0.05, RIGHT_ELBOW);
  reach(rig.leftArm, 0, ...support, LEFT_ELBOW);
}

/** Undoes what poseLongGun set and the walking pose doesn't */
export function clearLongGunPose(rig: AgentRig): void {
  if (!rig.root.userData.longGun) return;
  rig.root.userData.longGun = false;
  rig.body.rotation.y = rig.maskMesh.parent!.rotation.y = 0;
  for (const arm of [rig.leftArm, rig.rightArm]) (arm.userData.elbow as THREE.Group).quaternion.identity();
}

/** Folds the machine gun's legs along the barrel while it is carried */
export function foldBipod(gun: GunModel): void {
  for (const leg of ['bipod_l', 'bipod_r']) gun.root.getObjectByName(leg)?.rotation.set(Math.PI / 2, 0, 0);
}

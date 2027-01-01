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
/** The same, round a front grip (#955) */
const FRONT_GRIP: Partial<Record<LongGunKind, [number, number]>> = { smg: [-0.03, 0.12], shotgun: [-0.045, 0.3], assault_rifle: [-0.012, 0.262], machine_gun: [-0.045, 0.285] };
/** Lowered: the gun slants down across the body, muzzle to the left */
const LOW = { x: -0.16, y: 1.12, z: 0.27, tip: 0.5, across: 1.12, turn: -0.1 };

const RIGHT_ELBOW = new THREE.Vector3(-1, -0.8, -0.2);
const LEFT_ELBOW = new THREE.Vector3(0.1, -1, 0);
const spot = new THREE.Vector3();
const spin = new THREE.Quaternion();
const turnBy = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Puts a long gun in both hands: in the shoulder along the view pitch when aiming (side on, the face still towards
 * the target), else low across the body. Call after the rig has its walking pose; `gun` is placed in world space.
 */
export function poseLongGun(rig: AgentRig, gun: THREE.Object3D, kind: LongGunKind, aiming: boolean, pitch: number, frontGrip = false): void {
  const { butt, turn } = STOCKED[kind];
  const support = (frontGrip && FRONT_GRIP[kind]) || STOCKED[kind].support;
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

/** Undoes what poseLongGun set and the walking pose (which sets the elbows) doesn't */
export function clearLongGunPose(rig: AgentRig): void {
  if (!rig.root.userData.longGun) return;
  rig.root.userData.longGun = false;
  rig.body.rotation.y = rig.maskMesh.parent!.rotation.y = 0;
}

/** Folds the machine gun's legs along the barrel while it is carried */
export function foldBipod(gun: GunModel): void {
  for (const leg of ['bipod_l', 'bipod_r']) gun.root.getObjectByName(leg)?.rotation.set(Math.PI / 2, 0, 0);
}

/** The pistol mesh's barrel points along its +Z with the grip below; in the arm's frame the hand points along -Y from the elbow. */
export const GUN_IN_HAND = new THREE.Matrix4().compose(
  new THREE.Vector3(0, -0.398, 0.03),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
  new THREE.Vector3(1, 1, 1)
);
const inHand = new THREE.Matrix4();
const unscaled = new THREE.Vector3();

/** Puts a pistol in the right hand. Call after the rig has its pose; `gun` is placed in world space. */
export function holdPistol(rig: AgentRig, gun: THREE.Object3D): void {
  const elbow = rig.rightArm.userData.elbow as THREE.Group;
  elbow.updateWorldMatrix(true, false);
  inHand.multiplyMatrices(elbow.matrixWorld, GUN_IN_HAND).decompose(gun.position, gun.quaternion, unscaled);
}

/** After a shot the gun stays raised this long (seconds) even without holding aim. */
export const RAISED_AFTER_SHOT_SEC = 0.7;
/** The slide snaps back, then runs forward more slowly (seconds from the shot) */
const SLIDE_BACK_SEC = 0.03;
const SLIDE_HOME_SEC = 0.15;

/** `age` is the time since the shot. An empty magazine leaves the slide locked back. */
export function cycleSlide(gun: GunModel, age: number, empty: boolean): void {
  const back = age < SLIDE_BACK_SEC ? age / SLIDE_BACK_SEC : empty ? 1 : 1 - (age - SLIDE_BACK_SEC) / (SLIDE_HOME_SEC - SLIDE_BACK_SEC);
  gun.cycle(THREE.MathUtils.clamp(back, 0, 1));
}

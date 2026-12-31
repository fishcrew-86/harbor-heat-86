import * as THREE from 'three';
import { reachWithArm, type AgentRig } from './entityMeshes';

const at = new THREE.Vector3();
const pole = new THREE.Vector3();

/**
 * Bent over a lock (#885), as friends see it and as you see yourself: knees soft, back stooped, one hand steady on the
 * wrench and the other working the pick. Call after the walk pose.
 */
export function poseLockPick(rig: AgentRig, time: number): void {
  rig.body.rotation.x = 0.36;
  rig.body.position.y -= 0.1;
  for (const [leg, bend] of [[rig.leftLeg, 0.62], [rig.rightLeg, 0.28]] as const) {
    leg.rotation.x = -bend - 0.3;
    (leg.userData.knee as THREE.Group | undefined)?.rotation.set(bend + 0.35, 0, 0);
  }
  const work = Math.sin(time * 5.3) * Math.sin(time * 1.7);
  reachWithArm(rig.leftArm, at.set(0.07, 0.98, 0.42), pole.set(1, -0.8, 0));
  reachWithArm(rig.rightArm, at.set(-0.08 + 0.015 * work, 1.04 + 0.03 * work, 0.4 + 0.02 * Math.sin(time * 3.1)), pole.set(-1, -0.6, 0));
}

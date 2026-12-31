import * as THREE from 'three';
import { reachWithArm, type AgentRig } from './entityMeshes';

const at = new THREE.Vector3();
const pole = new THREE.Vector3();

/**
 * Bent over a lock (#885), as friends see it and as you see yourself: knees soft, back stooped, one hand steady on the
 * wrench and the other working the pick. Call after the walk pose.
 */
export function poseLockPick(rig: AgentRig, time: number): void {
  const lean = 0.34;
  rig.body.rotation.x = lean;
  rig.body.position.y -= 0.03;
  // the lean tips the legs too: they come back under the hips, the front knee bent further than the back one
  for (const [leg, thigh, knee] of [[rig.leftLeg, 0.42, 0.5], [rig.rightLeg, 0.1, 0.42]] as const) {
    leg.rotation.x = -lean - thigh;
    (leg.userData.knee as THREE.Group | undefined)?.rotation.set(knee, 0, 0);
  }
  const work = Math.sin(time * 5.3) * Math.sin(time * 1.7);
  reachWithArm(rig.leftArm, at.set(0.07, 1.14, 0.5), pole.set(1, -0.8, 0));
  reachWithArm(rig.rightArm, at.set(-0.08 + 0.015 * work, 1.2 + 0.03 * work, 0.48 + 0.02 * Math.sin(time * 3.1)), pole.set(-1, -0.6, 0));
}

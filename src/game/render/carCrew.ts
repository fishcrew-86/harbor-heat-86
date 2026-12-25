import * as THREE from 'three';
import type { VehicleArchetypeId } from '../data/types';
import { seatedPose } from '../sim/carSeats';
import { lightForCabin } from './crewMeshes';
import { bendElbow, placeInVehicle, reachWithArm, type AgentRig, type VehicleRig } from './entityMeshes';

const AT = new THREE.Vector3();
const POLE = new THREE.Vector3();
const GRIP = new THREE.Vector3();
const TO_TORSO = new THREE.Matrix4();
const FROM_WORLD = new THREE.Matrix4();

/** Seats someone in a closed road vehicle (#238): the driver holds the wheel, riders rest their hands on their knees. `steer` is the steering angle. */
export function sitInCar(rig: AgentRig, car: VehicleRig, kind: VehicleArchetypeId, seat: number | 'driver', masked: boolean, steer = 0): void {
  const pose = seatedPose(kind, seat);
  if (!pose) return;
  const { root, recline, scale } = pose;
  placeInVehicle(rig, car, masked, AT.set(root.x, root.y, root.z), scale);
  lightForCabin(rig, true);
  rig.body.rotation.set(-recline, 0, 0);
  rig.head.rotation.x = recline * 0.85; // leaning back, but with eyes on the road
  for (const [leg, side] of [[rig.leftLeg, 1], [rig.rightLeg, -1]] as const) {
    leg.rotation.set(pose.thigh, 0, side * 0.08);
    (leg.userData.knee as THREE.Group | undefined)?.rotation.set(pose.knee, 0, 0);
  }

  const wheel = seat === 'driver' ? car.steering?.() : undefined;
  if (!wheel) {
    for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
      arm.rotation.set(-0.62 + recline, -side * 0.1, 0);
      bendElbow(arm, -0.45);
    }
    return;
  }
  // the wheel's rim, seen from the torso the arms hang from
  for (const o of [rig.root, rig.body, rig.torso]) o.updateMatrix();
  TO_TORSO.multiplyMatrices(rig.root.matrix, rig.body.matrix).multiply(rig.torso.matrix).invert();
  if (rig.root.parent) TO_TORSO.multiply(FROM_WORLD.copy(rig.root.parent.matrixWorld).invert());
  TO_TORSO.multiply(car.bodyGroup.matrixWorld);
  const turn = THREE.MathUtils.clamp(steer * 2.4, -0.8, 0.8); // any further and a driver would shuffle their hands
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    const a = 0.25 + side * turn; // just above a quarter to three
    const up = Math.sin(a) * wheel.radius;
    GRIP.set(side * Math.cos(a) * wheel.radius, up * Math.cos(wheel.tilt), up * Math.sin(wheel.tilt)).add(wheel.hub).applyMatrix4(TO_TORSO);
    reachWithArm(arm, GRIP, POLE.set(side * 0.7, -1, -0.2));
  }
}

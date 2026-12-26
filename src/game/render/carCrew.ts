import * as THREE from 'three';
import type { VehicleArchetypeId } from '../data/types';
import { seatedPose } from '../sim/carSeats';
import { lightForCabin } from './crewMeshes';
import { ARM_REACH, bendElbow, placeInVehicle, reachWithArm, type AgentRig, type VehicleRig } from './entityMeshes';

const AT = new THREE.Vector3();
const POLE = new THREE.Vector3();
const GRIP = new THREE.Vector3();
const TO_TORSO = new THREE.Matrix4();
const FROM_WORLD = new THREE.Matrix4();
/** Any further and a driver would shuffle their hands */
const MOST_TURN = 0.5;
type Wheel = NonNullable<ReturnType<NonNullable<VehicleRig['steering']>>>;

/** The spot on the rim a hand holds, in the car's space: just above a quarter to three, and round with the wheel */
function gripOn(wheel: Wheel, side: 1 | -1, turn: number, out: THREE.Vector3): THREE.Vector3 {
  const a = 0.25 + side * turn;
  const up = Math.sin(a) * wheel.radius;
  return out.set(side * Math.cos(a) * wheel.radius, up * Math.cos(wheel.tilt), up * Math.sin(wheel.tilt)).add(wheel.hub);
}

/** How far each car's seat slides forward for its driver to reach the wheel, however it is turned */
const slides = new Map<VehicleArchetypeId, number>();
function driverSlide(rig: AgentRig, kind: VehicleArchetypeId, wheel: Wheel): number {
  const known = slides.get(kind);
  if (known !== undefined) return known;
  const { root, recline, scale } = seatedPose(kind, 'driver')!;
  let slide = 0;
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    const shoulder = arm.position.clone().add(rig.torso.position).applyAxisAngle(new THREE.Vector3(1, 0, 0), -recline)
      .add(rig.body.position).multiplyScalar(scale).add(AT.set(root.x, root.y, root.z));
    for (const turn of [-MOST_TURN, 0, MOST_TURN]) {
      const to = gripOn(wheel, side, turn, GRIP).sub(shoulder);
      const reach = Math.sqrt(Math.max(0, (ARM_REACH * scale) ** 2 - to.x ** 2 - to.y ** 2));
      slide = Math.max(slide, to.z - reach);
    }
  }
  slides.set(kind, slide);
  return slide;
}

/** Seats someone in a closed road vehicle (#238): the driver holds the wheel, riders rest their hands on their knees. `steer` is the steering angle. */
export function sitInCar(rig: AgentRig, car: VehicleRig, kind: VehicleArchetypeId, seat: number | 'driver', masked: boolean, steer = 0): void {
  const wheel = seat === 'driver' ? car.steering?.() : undefined;
  const pose = seatedPose(kind, seat, wheel && driverSlide(rig, kind, wheel));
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
  const turn = THREE.MathUtils.clamp(steer * 2.4, -MOST_TURN, MOST_TURN);
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    gripOn(wheel, side, turn, GRIP).applyMatrix4(TO_TORSO);
    reachWithArm(arm, GRIP, POLE.set(side * 0.7, -1, -0.2));
  }
}

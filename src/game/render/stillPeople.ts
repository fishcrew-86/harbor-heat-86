import * as THREE from 'three';
import { CREW_JOINTS } from './crewLooks';
import type { RoomArt } from './landmarkArt';
import { lookFor } from './npcMeshes';

interface Pose { shoulder: number; elbow: number; hip: number; knee: number }
/** Hands over a table, on the feet or on a 0.77 m stool */
const STANDING: Pose = { shoulder: -0.5, elbow: -0.75, hip: 0, knee: 0 };
const SEATED: Pose = { shoulder: -0.62, elbow: -0.85, hip: -1.42, knee: 1.3 };

/** Someone who never moves, such as a card dealer: the shaped body of the NPCs, joined into the room's own mesh. Faces +z at yaw 0. */
export function stillPerson(room: RoomArt, x: number, y: number, z: number, yaw: number, jacket: number, shirt: number, seated = false): void {
  const { outfit, paint } = lookFor(jacket, shirt);
  const pose = seated ? SEATED : STANDING;
  const root = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const bend = (joint: string, parent: string | null, angle: number) => {
    const [a, b] = [CREW_JOINTS[joint], parent ? CREW_JOINTS[parent] : [0, 0, 0]];
    return new THREE.Matrix4().makeRotationX(angle).setPosition(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  const put = (part: string, m: THREE.Matrix4) => room.posed(`person_${outfit}_${part}`, m, paint);
  for (const part of ['pelvis', 'torso', 'head', 'hair']) put(part, root.clone().multiply(bend(part, null, 0)));
  for (const s of ['l', 'r']) {
    for (const [upper, lower, a, b] of [['thigh', 'shin', pose.hip, pose.knee], ['upper_arm', 'forearm', pose.shoulder, pose.elbow]] as const) {
      // one hand a little further out than the other
      const top = root.clone().multiply(bend(`${upper}_${s}`, null, a + (upper === 'upper_arm' && s === 'r' ? -0.16 : 0)));
      put(`${upper}_${s}`, top);
      put(`${lower}_${s}`, top.clone().multiply(bend(`${lower}_${s}`, `${upper}_${s}`, b)));
    }
  }
}

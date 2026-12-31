import * as THREE from 'three';
import type { AgentState } from '../data/types';
import { crewArmParts, crewClothMaterial } from './crewMeshes';
import { CREW_LOOKS, crewColor, crewLookIndex } from './crewLooks';
import { stridePhase, walkBob } from './crewPose';
import { reachWithArm, WRIST_DROP, type AgentRig } from './entityMeshes';
import { makeArm, squeeze } from './fpsGun';
import { createGuidebook, gripGuidebook, GUIDEBOOK_WRIST } from './guidebookMesh';

/** How the Security Panel Guidebook is carried (#888): shut, up in the right hand, its cover turned to whoever holds it */

/** The wrist, from between the feet (x to the holder's left), and the book's turn: its cover back towards the face */
const WRIST = new THREE.Vector3(-0.47, 1.12, 0.3);
const TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, Math.PI - 0.2, 0.1, 'YXZ'));
/** Running, it comes down and in to the side */
const RUN_WRIST = new THREE.Vector3(-0.43, 1.0, 0.22);
const RUN_TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, Math.PI - 0.3, 0.25, 'YXZ'));
const ELBOW = new THREE.Vector3(-0.55, -1, -0.35);
const spot = new THREE.Vector3(), turn = new THREE.Quaternion();
const skinOf = (look: number) => crewColor(CREW_LOOKS[look], 'skin');

/** Lets go: the rig's own fist shows again */
export function dropGuidebook(rig: AgentRig): void {
  (rig.rightArm.userData.wrist as THREE.Group).visible = true;
}

/** Puts it in the right hand. Call after the rig has its pose; `book` is placed in world space. */
export function holdGuidebook(rig: AgentRig, book: THREE.Object3D, { vel, walkPhase }: Pick<AgentState, 'vel' | 'walkPhase'>, time: number): void {
  const speed = Math.hypot(vel.x, vel.z), run = THREE.MathUtils.smoothstep(speed, 4.5, 7), phase = stridePhase(walkPhase);
  rig.root.updateWorldMatrix(true, true);
  spot.lerpVectors(WRIST, RUN_WRIST, run);
  spot.y += walkBob(phase) * Math.min(1, speed / 2) + Math.sin(time * 1.6) * 0.003;
  spot.z += Math.sin(phase) * 0.06 * run;
  rig.root.localToWorld(spot);
  reachWithArm(rig.rightArm, rig.rightArm.parent!.worldToLocal(spot), ELBOW, WRIST_DROP);
  const wrist = rig.rightArm.userData.wrist as THREE.Group;
  wrist.updateWorldMatrix(true, false);
  book.quaternion.copy(rig.root.getWorldQuaternion(turn)).multiply(turn.slerpQuaternions(TURN, RUN_TURN, run));
  book.position.copy(GUIDEBOOK_WRIST).applyQuaternion(book.quaternion).negate().add(wrist.getWorldPosition(spot));
  const look = rig.root.userData.look as number | undefined;
  wrist.visible = !gripGuidebook(book, look === undefined ? 0xe2ab86 : skinOf(look));
}

/** In first person, where your own body is hidden: camera space, x right, y up, -z ahead */
const FPS_WRIST = new THREE.Vector3(0.21, -0.3, -0.56);
const FPS_TURN = new THREE.Euler(0.98, 0.16, -0.06, 'YXZ');
const FPS_SHOULDER = new THREE.Vector3(0.36, -0.46, 0.02);
const FPS_ELBOW = new THREE.Vector3(0.7, -1, 0.35);
const RAISE_SEC = 0.32;

export class FpsGuidebook {
  readonly root = new THREE.Group();
  private readonly arm = makeArm();
  private readonly book = createGuidebook().root;
  private bay = NaN;
  private up = 0;
  private bob = 0;
  private stride = 0;

  constructor() {
    this.root.visible = false;
    this.root.add(this.arm, this.book);
  }

  update({ camera, show, agent, bay, simSec, dt }: { camera: THREE.Camera; show: boolean; agent: AgentState; bay: number; simSec: number; dt: number }): void {
    this.up = THREE.MathUtils.clamp(this.up + (show ? dt : -dt * 2) / RAISE_SEC, 0, 1);
    this.root.visible = this.up > 0;
    if (!this.root.visible) return;
    if (bay !== this.bay) this.dress(bay);
    camera.updateMatrixWorld();
    camera.matrixWorld.decompose(this.root.position, this.root.quaternion, spot);
    const speed = Math.hypot(agent.vel.x, agent.vel.z), down = (1 - this.up) ** 2;
    this.bob += (Math.min(speed / 4.5, 1.4) - this.bob) * (1 - Math.exp(-6 * dt));
    this.stride += dt * (3.2 + speed * 1.15);
    const wrist = spot.copy(FPS_WRIST);
    wrist.x += Math.sin(this.stride) * 0.01 * this.bob;
    wrist.y += Math.sin(simSec * 1.4) * 0.002 - Math.abs(Math.cos(this.stride)) * 0.012 * this.bob - down * 0.42;
    this.book.rotation.copy(FPS_TURN);
    this.book.rotation.x -= down * 0.9;
    this.book.rotation.z += Math.sin(this.stride) * 0.015 * this.bob;
    this.book.position.copy(GUIDEBOOK_WRIST).applyEuler(this.book.rotation).negate().add(wrist);
    this.arm.position.copy(FPS_SHOULDER);
    reachWithArm(this.arm, wrist, FPS_ELBOW, WRIST_DROP);
    (this.arm.userData.wrist as THREE.Group).visible = !gripGuidebook(this.book, skinOf(crewLookIndex(bay)));
    // drawn over the world, like the first-person guns, so it never sinks into a wall you stand against
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.squeezed === mesh.material) return;
      mesh.userData.squeezed = mesh.material = squeeze(mesh.material as THREE.Material);
      mesh.castShadow = mesh.frustumCulled = false;
      mesh.renderOrder = 10;
    });
  }

  private dress(bay: number): void {
    this.bay = bay;
    void crewArmParts(bay).then((parts) => {
      if (this.bay !== bay) return;
      const { elbow } = this.arm.userData as { elbow: THREE.Group };
      for (const [joint, geometry] of [[this.arm, parts.upper_arm_r], [elbow, parts.forearm_r]] as const) {
        for (const o of joint.children.filter((c) => (c as THREE.Mesh).isMesh)) joint.remove(o);
        joint.add(new THREE.Mesh(geometry, crewClothMaterial()));
      }
    }, () => {}); // the stand-in arm stays
  }
}

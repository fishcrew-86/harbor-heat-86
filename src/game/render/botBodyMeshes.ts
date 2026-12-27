import * as THREE from 'three';
import type { AgentState } from '../data/types';
import { AGENT_STANDING, type BotBody } from '../sim/botBodies';
import { JOINTS, type Joint } from '../sim/ragdoll';
import { lightForCabin } from './crewMeshes';
import { removeRig } from './disposeRig';
import { bendElbow, type AgentRig } from './entityMeshes';

/** Draws killed officers, gang members and guards (#676): the person's own model, uniform and all, bent to the limp body's joints. */

const J = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>;
const HIP_UP = AGENT_STANDING[J.hipL][1];
const BLEND_SEC = 0.2; // from the last living pose into the ragdoll
const ASPHALT = 0.026; // the road's top, as for civilians
const HEAD_TILT = 0.56; // radians a neck bends
/** How far below level a face or a shoe may point before it is turned aside, or it would go into the ground (sines) */
const FACE_DOWN = 0.35, TOE_DOWN = 0.1;

interface Drawn {
  rig: AgentRig;
  since: number;
  /** The last living pose, and how far the root was from the body's */
  from: { turn: THREE.Quaternion; pos: THREE.Vector3 }[] | null;
  paints?: { material: THREE.Material; opacity: number }[];
}

export class BotBodyMeshes {
  private readonly drawn = new Map<string, Drawn>();

  constructor(private readonly scene: THREE.Object3D) {}

  /** `takeRig` hands over the model that was drawn while they lived; without one `makeRig` builds it. `alpha` is how far the frame lies between two sim steps. */
  update(bodies: readonly BotBody[], time: number, alpha: number, takeRig: (agentId: string) => AgentRig | undefined, makeRig: (a: AgentState) => AgentRig): void {
    for (const [id, d] of this.drawn) if (!bodies.some((b) => b.id === id)) {
      removeRig(d.rig.root);
      d.paints?.forEach((p) => p.material.dispose());
      this.drawn.delete(id);
    }
    for (const b of bodies) {
      let d = this.drawn.get(b.id);
      if (!d) {
        const own = takeRig(b.agentId);
        const rig = own ?? makeRig(b.look);
        lightForCabin(rig, false);
        this.scene.add(rig.root);
        const eased = own?.root.visible && !b.fromCar;
        d = { rig, since: time, from: eased ? moving(rig).map((o) => ({ turn: o.quaternion.clone(), pos: o.position.clone() })) : null };
        rig.root.visible = true;
        this.drawn.set(b.id, d);
        poseLimp(rig, b, alpha);
        d.from?.[0].pos.sub(rig.root.position);
      } else poseLimp(d.rig, b, alpha);
      if (d.from) this.ease(d, time);
      if (b.fade < 1) fadeRig(d, b.fade);
    }
  }

  private ease(d: Drawn, time: number): void {
    const left = 1 - THREE.MathUtils.smoothstep(time - d.since, 0, BLEND_SEC);
    moving(d.rig).forEach((o, i) => {
      const { turn, pos } = d.from![i];
      o.quaternion.slerp(turn, left);
      if (i === 0) o.position.addScaledVector(pos, left);
      else o.position.lerp(pos, left);
    });
    if (left === 0) d.from = null;
  }
}

const knee = (leg: THREE.Group) => leg.userData.knee as THREE.Group;
const elbow = (arm: THREE.Group) => arm.userData.elbow as THREE.Group;
/** Everything a pose turns or moves, the root first */
const moving = (r: AgentRig): THREE.Object3D[] => [r.root, r.body, r.torso, r.hips, r.head, r.leftArm, r.rightArm, elbow(r.leftArm), elbow(r.rightArm),
  r.leftLeg, r.rightLeg, knee(r.leftLeg), knee(r.rightLeg)];

const points = JOINTS.map(() => new THREE.Vector3());
const up = new THREE.Vector3(), across = new THREE.Vector3(), ahead = new THREE.Vector3(), dir = new THREE.Vector3();
const basis = new THREE.Matrix4();
const back = new THREE.Quaternion(), turn = new THREE.Quaternion(), roll = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

export function poseLimp(rig: AgentRig, { ragdoll, pos }: Pick<BotBody, 'ragdoll' | 'pos'>, alpha: number): void {
  const a = ragdoll.asleep ? 1 : alpha, lift = pos.y === 0 ? ASPHALT : 0;
  points.forEach((p, i) => {
    p.copy(ragdoll.prev[i]).lerp(dir.copy(ragdoll.points[i]), a);
    p.y += lift;
  });
  const { root } = rig;
  for (const part of [rig.body, rig.torso, rig.hips]) {
    part.position.set(0, 0, 0);
    part.quaternion.identity();
  }
  root.scale.setScalar(1);
  root.position.addVectors(points[J.hipL], points[J.hipR]).multiplyScalar(0.5);
  up.subVectors(points[J.neck], root.position).normalize();
  across.subVectors(points[J.shoulderL], points[J.shoulderR]);
  across.addScaledVector(up, -across.dot(up)).normalize();
  root.quaternion.setFromRotationMatrix(basis.makeBasis(across, up, ahead.crossVectors(across, up)));
  root.position.addScaledVector(up, -HIP_UP);

  rig.head.quaternion.setFromUnitVectors(UP, along(J.neck, J.head, root.quaternion));
  const tilt = 2 * Math.acos(Math.min(1, rig.head.quaternion.w));
  if (tilt > HEAD_TILT) rig.head.quaternion.slerp(turn.identity(), 1 - HEAD_TILT / tilt);
  rig.head.quaternion.multiply(rollAside(turn.multiplyQuaternions(root.quaternion, rig.head.quaternion), FACE_DOWN, 1));

  for (const [arm, shoulder, bend, hand] of [[rig.leftArm, J.shoulderL, J.elbowL, J.handL], [rig.rightArm, J.shoulderR, J.elbowR, J.handR]] as const) {
    bendElbow(arm, 0);
    arm.quaternion.setFromUnitVectors(DOWN, along(shoulder, bend, root.quaternion));
    elbow(arm).quaternion.setFromUnitVectors(DOWN, along(bend, hand, turn.multiplyQuaternions(root.quaternion, arm.quaternion)));
  }
  for (const [leg, hip, bend, foot] of [[rig.leftLeg, J.hipL, J.kneeL, J.footL], [rig.rightLeg, J.hipR, J.kneeR, J.footR]] as const) {
    leg.quaternion.setFromUnitVectors(DOWN, along(hip, bend, root.quaternion));
    const shin = () => {
      turn.multiplyQuaternions(root.quaternion, leg.quaternion);
      knee(leg).quaternion.setFromUnitVectors(DOWN, along(bend, foot, turn));
      turn.multiply(knee(leg).quaternion);
    };
    // lying on their front, the whole leg rolls until the shoe is flat on the ground, rather than the shin alone
    shin();
    leg.quaternion.multiply(rollAside(turn, TOE_DOWN, 0.5));
    shin();
    knee(leg).quaternion.multiply(rollAside(turn, TOE_DOWN, 1));
  }
}

/** The way from one joint to the next, seen from a frame with this turn */
function along(from: number, to: number, frame: THREE.Quaternion): THREE.Vector3 {
  return dir.subVectors(points[to], points[from]).normalize().applyQuaternion(back.copy(frame).invert());
}

/** The least roll about its own length that keeps the front of a part (turned like this) from pointing further down than `most` */
function rollAside(part: THREE.Quaternion, most: number, share: number): THREE.Quaternion {
  const front = dir.set(0, 0, 1).applyQuaternion(part).y, side = dir.set(1, 0, 0).applyQuaternion(part).y;
  const steep = Math.hypot(front, side);
  if (front >= -most || steep <= most) return roll.identity();
  const highest = Math.atan2(side, front), free = Math.acos(-most / steep);
  return roll.setFromAxisAngle(UP, (highest - Math.sign(highest || 1) * free) * share);
}

/** Pixels drop out one by one, as a dead civilian's do. The paint is shared with the living, so the body gets its own first. */
function fadeRig(d: Drawn, fade: number): void {
  if (!d.paints) {
    const own = new Map<THREE.Material, THREE.Material>();
    const copy = (m: THREE.Material) => {
      let c = own.get(m);
      if (!c) {
        c = m.clone();
        // clone() leaves out what the art's shaders add
        c.onBeforeCompile = m.onBeforeCompile;
        c.customProgramCacheKey = m.customProgramCacheKey;
        c.alphaHash = true;
        own.set(m, c);
      }
      return c;
    };
    d.rig.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
    });
    d.paints = [...own.values()].map((material) => ({ material, opacity: material.opacity }));
  }
  for (const { material, opacity } of d.paints) material.opacity = opacity * fade;
  if (fade < 0.5) d.rig.root.traverse((o) => { o.castShadow = false; });
}

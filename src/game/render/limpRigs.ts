import * as THREE from 'three';
import type { Vec3 } from '../data/types';
import type { Ragdoll } from '../sim/ragdoll';
import { poseLimp } from './botBodyMeshes';
import type { AgentRig } from './entityMeshes';

/** Getting up: from the limp pose into the standing one (s) */
const RISE_SEC = 0.8;
/** Standing further than this from where they lay (m), they were put there, as by an arrest: no getting up to draw */
const PUT_ELSEWHERE = 3;

interface Pose { obj: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }
interface Limp { standing: Pose[]; last: Pose[]; rise: number | null }

const TO = new THREE.Quaternion();
const smooth = (t: number) => t * t * (3 - 2 * t);

function capture(rig: AgentRig, into?: Pose[]): Pose[] {
  const out = into ?? [];
  let i = 0;
  rig.root.traverse((obj) => {
    if (obj !== rig.root && !(obj as THREE.Group).isGroup) return;
    const p = out[i] ?? (out[i] = { obj, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() });
    p.obj = obj;
    p.pos.copy(obj.position);
    p.quat.copy(obj.quaternion);
    p.scale.copy(obj.scale);
    i++;
  });
  out.length = i;
  return out;
}

/**
 * A player or friend thrown off their feet (#719), drawn on their usual rig: limp while down, then back up over a
 * moment. Call `before` ahead of the standing pose (syncAgentRig) and `after` once it is set.
 */
export class LimpRigs {
  private readonly limp = new WeakMap<AgentRig, Limp>();

  /**
   * Getting up: give back what the standing pose doesn't set itself, such as the head's turn, every frame of it, or
   * the blend in between would build up there
   */
  before(rig: AgentRig, ragdoll: Ragdoll | null): void {
    const l = this.limp.get(rig);
    if (!l || ragdoll) return;
    for (const p of l.standing) {
      p.obj.position.copy(p.pos);
      p.obj.quaternion.copy(p.quat);
      p.obj.scale.copy(p.scale);
    }
    l.rise ??= 0;
  }

  /** `pos` is the ground under their hips, which only says whether that is the asphalt */
  after(rig: AgentRig, ragdoll: Ragdoll | null, pos: Vec3, alpha: number, dt: number): void {
    let l = this.limp.get(rig);
    if (ragdoll) {
      if (!l || l.rise !== null) this.limp.set(rig, (l = { standing: capture(rig), last: l?.last ?? [], rise: null }));
      poseLimp(rig, { ragdoll, pos }, alpha);
      capture(rig, l.last);
      return;
    }
    if (!l || l.rise === null) return;
    if (l.last[0].pos.distanceTo(rig.root.position) > PUT_ELSEWHERE) {
      this.limp.delete(rig);
      return;
    }
    l.rise = Math.min(1, l.rise + dt / RISE_SEC);
    const t = smooth(l.rise);
    for (const p of l.last) {
      p.obj.position.lerpVectors(p.pos, p.obj.position, t);
      TO.copy(p.obj.quaternion); // the standing pose: read before it is overwritten
      p.obj.quaternion.copy(p.quat).slerp(TO, t);
      p.obj.scale.lerpVectors(p.scale, p.obj.scale, t);
    }
    if (l.rise >= 1) this.limp.delete(rig);
  }

  isLimp(rig: AgentRig): boolean {
    return this.limp.has(rig);
  }
}

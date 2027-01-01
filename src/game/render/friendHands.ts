import * as THREE from 'three';
import { isGun, hasPart } from '../data/gunConfig';
import type { AgentState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { handsBusy } from '../sim/maskUp';
import { lightItemPos, stridePhase, walkBob } from './crewPose';
import { prizeShown } from './prizeModels';
import { createItemRig, itemHold, syncAgentRig, type AgentRig, type ItemRig } from './entityMeshes';
import { gunModelKind, type GunFit } from './gunMeshes';
import { dropGuidebook, holdGuidebook } from './guidebookHold';
import { clearLongGunPose, cycleSlide, foldBipod, holdPistol, poseLongGun, RAISED_AFTER_SHOT_SEC } from './gunPoses';

const UP = new THREE.Vector3(0, 1, 0);

/** What a friend carries, in their hands as your own character would hold it (#581) */
export class FriendHands {
  /** Undoes where the friend stands, so that what they hold is placed in world space like everything else */
  private readonly space = new THREE.Group();
  /** Every model they have held, so that switching between two doesn't build them again */
  private readonly rigs = new Map<string, ItemRig>();
  /** The model on show, if any */
  public held: ItemRig | null = null;

  private firedSec = -Infinity;

  constructor(private readonly root: THREE.Group) {
    this.space.matrixAutoUpdate = false;
    root.add(this.space);
  }

  public hide(): void {
    if (this.held) this.held.root.visible = false;
    this.held = null;
  }

  /** They just fired: the gun comes up, and its slide runs */
  public fired(simSec: number): void {
    this.firedSec = simSec;
  }

  /** Poses the friend with their load. `agent` is where they stand; `root` must already be there. */
  public pose(rig: AgentRig, agent: AgentState, peer: PeerStatePacket, time: number): void {
    this.hide();
    if (peer.tow?.mode === 'held' && !peer.inVehicle) agent = { ...agent, slots: ['tow_hook'], activeSlot: 0 }; // held like any small thing
    const kind = peer.heldKind, gun = !!kind && isGun(kind), bulk = Boolean(peer.carryingBulk);
    const item = kind && (bulk || !handsBusy(agent)) ? this.rigFor(kind, { suppressor: peer.heldSuppressed ? 'fitted' : undefined, gunParts: peer.heldParts }, peer.heldItemLabel ?? undefined) : null;
    const age = time - this.firedSec;
    const stance = peer.aiming || (gun && item && age >= 0 && age < RAISED_AFTER_SHOT_SEC) ? 'aim' : gun && item ? 'low' : 'none';
    clearLongGunPose(rig);
    dropGuidebook(rig);
    syncAgentRig(rig, agent, false, bulk && (item ? itemHold(item) : true), stance, time);
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    if (!item) return;

    this.root.updateMatrix();
    this.space.matrix.copy(this.root.matrix).invert();
    this.space.updateWorldMatrix(true, false);
    const at = item.root;
    if (kind && isGun(kind)) {
      const model = gunModelKind(kind);
      if (model === 'pistol') holdPistol(rig, at);
      else poseLongGun(rig, at, model, stance === 'aim', agent.pitch, hasPart({ gunParts: peer.heldParts }, 'grip'));
    } else if (bulk) {
      const hold = itemHold(item);
      const moving = Math.min(1, Math.max(0, (Math.hypot(agent.vel.x, agent.vel.z) - 0.2) / 2));
      const up = hold.up + walkBob(stridePhase(agent.walkPhase)) * moving;
      at.position.set(agent.pos.x + Math.sin(agent.yaw) * hold.forward, agent.pos.y + up, agent.pos.z + Math.cos(agent.yaw) * hold.forward);
      at.quaternion.setFromAxisAngle(UP, agent.yaw);
    } else if (kind === 'security_manual') holdGuidebook(rig, at, agent, time);
    else {
      at.position.copy(lightItemPos(agent));
      at.quaternion.setFromAxisAngle(UP, agent.yaw);
    }
    if (item.gun) cycleSlide(item.gun, age, false);
    at.visible = true;
    this.held = item;
  }

  /** Null for something only a newer game knows */
  private rigFor(kind: NonNullable<PeerStatePacket['heldKind']>, fit: GunFit, label?: string): ItemRig | null {
    const key = `${prizeShown({ kind, label }) ?? kind}${fit.suppressor ? ' suppressed' : ''}${[...(fit.gunParts ?? [])].sort().map((p) => ` ${p}`).join('')}`;
    let rig = this.rigs.get(key);
    if (!rig) {
      rig = createItemRig({ kind, label, ...fit });
      rig.syncHeld?.(true);
      if (kind === 'machine_gun' && rig.gun) foldBipod(rig.gun);
      rig.root.visible = false;
      this.rigs.set(key, rig);
      this.space.add(rig.root);
    }
    return rig.bounds.isEmpty() ? null : rig;
  }
}

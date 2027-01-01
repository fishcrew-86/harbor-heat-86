import * as THREE from 'three';
import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { CityConfig, Vec3, VehicleArchetypeId } from '../data/types';
import {
  buildSyntheticPeerAgent,
  createRemotePeerMotion,
  PLAIN_CAR,
  stepRemotePeerMotion,
  type RemotePeerMotion,
} from '../net/remotePeerState';
import type { PeerCar, PeerStatePacket } from '../net/roomSync';
import { createAgentRig, createVehicleRig, syncAgentRig, type AgentRig, type VehicleRig } from './entityMeshes';
import { FriendHands } from './friendHands';
import { DownedTag } from './downedTag';
import { LimpRigs } from './limpRigs';
import { ragdollFromPose } from '../sim/playerKnockdown';
import { friendCritical, wristsBehind } from '../sim/critical';
import type { Ragdoll } from '../sim/ragdoll';

export interface RemotePeerVisual {
  root: THREE.Group;
  agentRig: AgentRig;
  vehicleRig: VehicleRig;
  vehicleArchetype: VehicleArchetypeId;
  /** Tells one vehicle's paint from another's */
  vehicleLook: string;
  motion: RemotePeerMotion;
  bayIndex: number;
  hands: FriendHands;
  /** Thrown off their feet (#719), from their latest packet */
  limp: LimpRigs;
  fallen?: { from: readonly number[]; body: Ragdoll | null };
  /** Where their name tag stands: their feet, or over their body while they lie there (#776) */
  tag: DownedTag;
  tagSpot: Vec3;
}

function makeVehicleForPeer(archetype: VehicleArchetypeId, { color, accent, finish, ram }: Omit<PeerCar, 'steer' | 'damaged'>): VehicleRig {
  return createVehicleRig({ archetype, color, accentColor: accent, finish, hasRamBumper: ram });
}

/** On foot they keep the last vehicle, so getting back in doesn't build it again */
const lookOf = (peer: PeerStatePacket, was = '') => (peer.inVehicle ? `${peer.archetype} ${peer.car?.color} ${peer.car?.accent} ${peer.car?.finish ?? 0}` : was);

/**
 * Creates a remote peer visual containing both their crew character (#341/#342)
 * and their current vehicle rig, toggling cleanly between on-foot and driving.
 */
export function createRemotePeerVisual(
  peer: PeerStatePacket,
  onDress?: (rig: AgentRig, bayIndex: number) => void,
): RemotePeerVisual {
  const root = new THREE.Group();
  const agentRig = createAgentRig(PLAYER_CREW_COLORS.suit, PLAYER_CREW_COLORS.tie);
  onDress?.(agentRig, peer.bayIndex);

  const motion = createRemotePeerMotion(peer);
  const vehicleRig = makeVehicleForPeer(motion.vehicleArchetype, peer.car ?? PLAIN_CAR);

  root.add(agentRig.root);
  root.add(vehicleRig.root);

  const vis: RemotePeerVisual = {
    root,
    agentRig,
    vehicleRig,
    vehicleArchetype: motion.vehicleArchetype,
    vehicleLook: lookOf(peer),
    motion,
    bayIndex: peer.bayIndex,
    hands: new FriendHands(root),
    limp: new LimpRigs(),
    tag: new DownedTag(),
    tagSpot: motion.pos,
  };

  applyRemotePeerState(vis, peer, 0);
  return vis;
}

function applyRemotePeerState(vis: RemotePeerVisual, peer: PeerStatePacket, time: number, dt = 0): void {
  const nextArchetype = vis.motion.vehicleArchetype;
  const look = lookOf(peer, vis.vehicleLook);
  if (peer.inVehicle && (vis.vehicleArchetype !== nextArchetype || vis.vehicleLook !== look)) {
    vis.root.remove(vis.vehicleRig.root);
    vis.vehicleRig = makeVehicleForPeer(nextArchetype, peer.car ?? PLAIN_CAR);
    vis.vehicleArchetype = nextArchetype;
    vis.vehicleLook = look;
    vis.root.add(vis.vehicleRig.root);
  }

  vis.root.position.set(vis.motion.pos.x, vis.motion.pos.y, vis.motion.pos.z);
  vis.root.rotation.y = vis.motion.yaw;
  if (peer.riding || peer.inVehicle) vis.hands.hide();

  if (peer.riding) {
    // their friend's vehicle carries them; an open boat seats them where you can see them (index.ts)
    vis.agentRig.root.visible = vis.vehicleRig.root.visible = false;
  } else if (peer.inVehicle) {
    vis.agentRig.root.visible = false;
    vis.vehicleRig.root.visible = true;
    vis.vehicleRig.root.position.set(0, 0, 0);
    // a boat's hull tips on its own, as on the driver's screen, so its wake stays flat on the water
    const { root, bodyGroup } = vis.vehicleRig;
    const tips = vis.vehicleArchetype === 'boat' ? bodyGroup : root;
    tips.rotation.set(vis.motion.pitch, 0, vis.motion.roll);
  } else {
    vis.vehicleRig.root.visible = false;
    vis.agentRig.root.visible = true;
    if (peer.fallen !== vis.fallen?.from) {
      const body = peer.fallen ? ragdollFromPose(peer.fallen, vis.motion.yaw) : null;
      vis.fallen = peer.fallen ? { from: peer.fallen, body: body && friendCritical(peer)?.cuffs != null ? wristsBehind(body) : body } : undefined;
    }
    const body = vis.fallen?.body ?? null;
    vis.limp.before(vis.agentRig, body);
    vis.hands.pose(vis.agentRig, buildSyntheticPeerAgent(vis.motion, peer), peer, time);
    if (body) vis.hands.hide();
    vis.limp.after(vis.agentRig, body, vis.motion.pos, 1, dt);
  }
}

/** Smoothly updates a remote peer visual between network state packets (#342). */
export function updateRemotePeerVisual(
  vis: RemotePeerVisual,
  peer: PeerStatePacket,
  dt: number,
  time = 0,
  city?: CityConfig,
): void {
  stepRemotePeerMotion(vis.motion, peer, dt, city);
  applyRemotePeerState(vis, peer, time, dt);
  vis.tagSpot = vis.tag.spot(vis.motion.pos, peer.inVehicle || peer.riding ? undefined : peer.fallen, dt);
}

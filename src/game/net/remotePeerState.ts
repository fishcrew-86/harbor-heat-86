import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { AgentState, MaskUpState, Vec3, VehicleArchetypeId } from '../data/types';
import { followMaskUp } from '../sim/maskUp';
import type { PeerStatePacket } from './roomSync';

const SNAP_DISTANCE_SQ = 18 * 18;
const POS_SMOOTH_RATE = 12;
const YAW_SMOOTH_RATE = 14;

export interface RemotePeerMotion {
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  walkPhase: number;
  smoothedSpeed: number;
  vehicleArchetype: VehicleArchetypeId;
  maskUp?: MaskUpState;
}

export function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

export function createRemotePeerMotion(peer: PeerStatePacket): RemotePeerMotion {
  return {
    pos: { x: peer.pos.x, y: peer.pos.y, z: peer.pos.z },
    yaw: peer.yaw,
    pitch: peer.pitch,
    roll: peer.roll,
    walkPhase: 0,
    smoothedSpeed: Math.max(0, Math.abs(peer.speed)),
    vehicleArchetype: peer.archetype ?? 'sedan',
  };
}

/** Smoothly advances a remote peer's interpolated pose, snapping on teleports (>18m). */
export function stepRemotePeerMotion(
  motion: RemotePeerMotion,
  peer: PeerStatePacket,
  dt: number,
): void {
  const dx = peer.pos.x - motion.pos.x;
  const dy = peer.pos.y - motion.pos.y;
  const dz = peer.pos.z - motion.pos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq > SNAP_DISTANCE_SQ || dt <= 0) {
    motion.pos.x = peer.pos.x;
    motion.pos.y = peer.pos.y;
    motion.pos.z = peer.pos.z;
    motion.yaw = peer.yaw;
    motion.pitch = peer.pitch;
    motion.roll = peer.roll;
    motion.smoothedSpeed = Math.max(0, Math.abs(peer.speed));
  } else {
    const posT = 1 - Math.exp(-POS_SMOOTH_RATE * dt);
    const yawT = 1 - Math.exp(-YAW_SMOOTH_RATE * dt);
    motion.pos.x += dx * posT;
    motion.pos.y += dy * posT;
    motion.pos.z += dz * posT;
    motion.yaw = lerpAngle(motion.yaw, peer.yaw, yawT);
    motion.pitch += (peer.pitch - motion.pitch) * yawT;
    motion.roll += (peer.roll - motion.roll) * yawT;
    const stepSpeed = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    const targetSpeed = Math.max(Math.abs(peer.speed), stepSpeed * 0.5);
    motion.smoothedSpeed += (targetSpeed - motion.smoothedSpeed) * posT;
  }

  motion.vehicleArchetype = peer.archetype ?? 'sedan';
  motion.maskUp = followMaskUp(motion.maskUp, peer.maskUp, dt);
  if (dt > 0 && !peer.inVehicle && motion.smoothedSpeed > 0.25) {
    motion.walkPhase += dt * motion.smoothedSpeed * 1.6;
  }
}

/** Converts a PeerStatePacket + smoothed motion into an AgentState for syncAgentRig (#342). */
export function buildSyntheticPeerAgent(motion: RemotePeerMotion, peer: PeerStatePacket): AgentState {
  const sin = Math.sin(motion.yaw);
  const cos = Math.cos(motion.yaw);
  const carryingBulk = Boolean(peer.carryingBulk);
  return {
    id: peer.peerId,
    name: peer.name,
    isLocal: false,
    isBot: false,
    isPolice: false,
    isFleetDriver: false,
    gang: null,
    utilityBelt: {
      rod: false,
      mask: false,
      lockpick: false,
      keycard: false,
      jammer: false,
      drill: false,
    },
    shootCooldown: 0,
    botState: 'patrol',
    suitColor: PLAYER_CREW_COLORS.suit,
    tieColor: PLAYER_CREW_COLORS.tie,
    pos: { x: motion.pos.x, y: motion.pos.y, z: motion.pos.z },
    vel: { x: sin * motion.smoothedSpeed, y: 0, z: cos * motion.smoothedSpeed },
    yaw: motion.yaw,
    pitch: motion.pitch,
    walkPhase: motion.walkPhase,
    grounded: true,
    alive: true,
    health: 100,
    vehicleId: peer.inVehicle ? `peer_veh_${peer.peerId}` : null,
    activeSlot: 0,
    slots: [carryingBulk ? 'peer_bulk' : null, null, null],
    insideBuildingId: null,
    masked: Boolean(peer.masked),
    maskUp: motion.maskUp,
  };
}

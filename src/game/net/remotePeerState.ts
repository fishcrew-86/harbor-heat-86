import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { AgentState, MaskUpState, Vec3, VehicleArchetypeId } from '../data/types';
import { WALK_PHASE_PER_M } from '../sim/agentPhysics';
import { followMaskUp } from '../sim/maskUp';
import type { PeerStatePacket } from './roomSync';

const SNAP_DISTANCE_SQ = 18 * 18;
const POS_SMOOTH_RATE = 12;
const YAW_SMOOTH_RATE = 14;
/** Longest a vehicle is carried on along its course while its next packet is late (s) */
const MAX_COAST = 0.25;

/** As vehiclePhysics.ts rolls every wheel */
const WHEEL_RADIUS = 0.38;

/** What a friend's vehicle looks like until their game says */
export const PLAIN_CAR = { color: 0x3b4452, accent: PLAYER_CREW_COLORS.primary, ram: false };

export interface RemotePeerMotion {
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  walkPhase: number;
  smoothedSpeed: number;
  vehicleArchetype: VehicleArchetypeId;
  maskUp?: MaskUpState;
  /** The packet being followed and its age, with the course the last two packets show: metres and radians a second */
  packet: PeerStatePacket;
  age: number;
  course: Vec3;
  yawRate: number;
  /** Their vehicle's wheels: how far they have rolled and which way the front ones point */
  wheelSpin: number;
  steer: number;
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
    packet: peer,
    age: 0,
    course: { x: Math.sin(peer.yaw) * peer.speed, y: 0, z: Math.cos(peer.yaw) * peer.speed },
    yawRate: 0,
    wheelSpin: 0,
    steer: peer.car?.steer ?? 0,
  };
}

/**
 * Packets come about 15 times a second. Chasing each one makes a fast vehicle surge and lag between them, so a vehicle
 * is carried on along its course instead (#238). People on foot turn too sharply for that and are only smoothed.
 */
function whereNow(motion: RemotePeerMotion, peer: PeerStatePacket, dt: number): { pos: Vec3; yaw: number } {
  if (peer !== motion.packet) {
    const was = motion.packet;
    const moved = { x: peer.pos.x - was.pos.x, y: peer.pos.y - was.pos.y, z: peer.pos.z - was.pos.z };
    const far = Math.hypot(moved.x, moved.y, moved.z);
    // the direction comes from the last two positions, so a sliding car keeps its line; the speed is the driver's own
    const perMetre = far > 0.05 && far < 18 ? Math.abs(peer.speed) / far : 0;
    motion.course = { x: moved.x * perMetre, y: moved.y * perMetre, z: moved.z * perMetre };
    motion.yawRate = motion.age > 0.02 ? Math.max(-3, Math.min(3, (lerpAngle(was.yaw, peer.yaw, 1) - was.yaw) / motion.age)) : 0;
    motion.packet = peer;
    motion.age = 0;
  }
  motion.age += Math.max(0, dt);
  if (!peer.inVehicle) return { pos: peer.pos, yaw: peer.yaw };
  const t = Math.min(motion.age, MAX_COAST);
  const { course } = motion;
  return {
    pos: { x: peer.pos.x + course.x * t, y: peer.pos.y + course.y * t, z: peer.pos.z + course.z * t },
    yaw: peer.yaw + motion.yawRate * t,
  };
}

/** Smoothly advances a remote peer's interpolated pose, snapping on teleports (>18m). */
export function stepRemotePeerMotion(
  motion: RemotePeerMotion,
  peer: PeerStatePacket,
  dt: number,
): void {
  const target = whereNow(motion, peer, dt);
  const dx = target.pos.x - motion.pos.x;
  const dy = target.pos.y - motion.pos.y;
  const dz = target.pos.z - motion.pos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  // a floor's worth of height at once is an elevator ride, not a fall
  if (distSq > SNAP_DISTANCE_SQ || Math.abs(dy) > 4.5 || dt <= 0) {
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
    motion.yaw = lerpAngle(motion.yaw, target.yaw, yawT);
    motion.pitch += (peer.pitch - motion.pitch) * yawT;
    motion.roll += (peer.roll - motion.roll) * yawT;
    // what the smoothing moved them this frame: the gap still to go is about a packet's travel, and over one frame it
    // read as 15 m/s at 60 fps and 30 at 144, a sprinting walk cycle and a burst of steps (#755)
    const stepSpeed = (Math.hypot(dx, dz) * posT) / Math.max(dt, 1e-4);
    const targetSpeed = Math.max(Math.abs(peer.speed), stepSpeed * 0.5);
    motion.smoothedSpeed += (targetSpeed - motion.smoothedSpeed) * posT;
  }

  motion.vehicleArchetype = peer.archetype ?? 'sedan';
  if (peer.inVehicle && dt > 0) {
    motion.wheelSpin += (peer.speed / WHEEL_RADIUS) * dt;
    motion.steer += ((peer.car?.steer ?? 0) - motion.steer) * (1 - Math.exp(-YAW_SMOOTH_RATE * dt));
  }
  motion.maskUp = followMaskUp(motion.maskUp, peer.maskUp, dt);
  if (dt > 0 && !peer.inVehicle && motion.smoothedSpeed > 0.25) {
    motion.walkPhase += dt * motion.smoothedSpeed * WALK_PHASE_PER_M; // as their own game runs it
  }
}

/** Converts a PeerStatePacket + smoothed motion into an AgentState for syncAgentRig (#342). */
export function buildSyntheticPeerAgent(motion: RemotePeerMotion, peer: PeerStatePacket): AgentState {
  const sin = Math.sin(motion.yaw);
  const cos = Math.cos(motion.yaw);
  const holding = Boolean(peer.carryingBulk || peer.heldKind);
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
      cutters: false,
      crowbar: false,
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
    vehicleId: peer.inVehicle || peer.riding ? `peer_veh_${peer.peerId}` : null,
    activeSlot: 0,
    slots: [holding ? 'peer_item' : null, null, null],
    insideBuildingId: null,
    masked: Boolean(peer.masked),
    maskUp: motion.maskUp,
  };
}

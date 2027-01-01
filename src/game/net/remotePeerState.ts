import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { AgentState, CityConfig, MaskUpState, Vec3, VehicleArchetypeId } from '../data/types';
import { WALK_PHASE_PER_M } from '../sim/agentPhysics';
import { querySupportSurface } from '../sim/math';
import { followMaskUp } from '../sim/maskUp';
import type { PeerStatePacket } from './roomSync';

/** Further than this from where they should be by now, they are put there at once (m) */
const SNAP_DISTANCE_SQ = 6 * 6;
/** How fast the drawn pose closes in on where the latest packet puts them by now (1/s) */
const POS_SMOOTH_RATE = 10;
const YAW_SMOOTH_RATE = 14;
/** Longest anyone is carried on along their course, network delay included, while their next packet is late (s) */
const MAX_COAST = 0.5;
/** Fastest the drawn pose is pulled back to the packet's, beyond how fast they go, as a share of that (m/s) */
const MOST_PULL = 3;
const PULL_PER_SPEED = 0.25;
/** But always fast enough to keep up with a fall or a skid */
const PULL_PER_PACE = 1.25;
/** Quickest a vehicle is believed to turn (rad/s) */
const MAX_YAW_RATE = 3;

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
  /** The packet being followed and how long ago it came, with the course the last two packets show: metres and radians a second */
  packet: PeerStatePacket;
  age: number;
  course: Vec3;
  yawRate: number;
  /** How fast the last two packets show them moving any way at all: a fall or a skid is not in their own speed (m/s) */
  pace: number;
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
    pace: 0,
    wheelSpin: 0,
    steer: peer.car?.steer ?? 0,
  };
}

/**
 * Where a course takes them in `t` seconds, turning at `yawRate` (radians a second, as yaw grows). Straight when it
 * doesn't turn.
 */
function along(course: Vec3, yawRate: number, t: number): Vec3 {
  const turn = yawRate * t;
  if (Math.abs(turn) < 1e-4) return { x: course.x * t, y: course.y * t, z: course.z * t };
  const speed = Math.hypot(course.x, course.z);
  const heading = Math.atan2(course.x, course.z);
  return {
    x: (speed / yawRate) * (Math.cos(heading) - Math.cos(heading + turn)),
    y: course.y * t,
    z: (speed / yawRate) * (Math.sin(heading + turn) - Math.sin(heading)),
  };
}

/** A new packet: the course and turn rate it shows, from the packet before it */
function hear(motion: RemotePeerMotion, peer: PeerStatePacket): void {
  const was = motion.packet;
  const moved = { x: peer.pos.x - was.pos.x, y: peer.pos.y - was.pos.y, z: peer.pos.z - was.pos.z };
  const far = Math.hypot(moved.x, moved.y, moved.z);
  // the direction comes from the last two positions, so a sliding car keeps its line; the speed is the friend's own
  const perMetre = far > 0.05 && far < 18 ? Math.abs(peer.speed) / far : 0;
  motion.course = perMetre || !peer.inVehicle
    ? { x: moved.x * perMetre, y: moved.y * perMetre, z: moved.z * perMetre }
    : { x: Math.sin(peer.yaw) * peer.speed, y: 0, z: Math.cos(peer.yaw) * peer.speed };
  // their own clocks say how far apart the two were sent; the time between arrivals is a guess that jitter spoils
  const gap = peer.sent !== undefined && was.sent !== undefined && peer.sent > was.sent ? (peer.sent - was.sent) / 1000 : motion.age;
  const turned = lerpAngle(was.yaw, peer.yaw, 1) - was.yaw;
  motion.yawRate = peer.inVehicle && was.inVehicle && gap > 0.02 ? Math.max(-MAX_YAW_RATE, Math.min(MAX_YAW_RATE, turned / gap)) : 0;
  motion.pace = far < 18 && gap > 0.02 ? far / gap : 0;
  motion.packet = peer;
  motion.age = 0;
}

/**
 * Dead reckoning (#238, #762). Packets come about 15 times a second, each already a network delay old (`lag`). Each
 * step the friend moves as fast and turns as fast as their game last said, then closes in on where the latest packet
 * puts them by now: its position carried on along its course for its age, the delay included. So a fast car neither
 * trails nor surges between packets, and nor does anyone on foot. People on foot face where the packet says: they turn
 * too sharply to carry on. A teleport or a lift ride snaps. With the `city`, nobody coming down from a jump is carried
 * on into the ground.
 */
export function stepRemotePeerMotion(
  motion: RemotePeerMotion,
  peer: PeerStatePacket,
  dt: number,
  city?: CityConfig,
): void {
  const swapped = peer.inVehicle !== motion.packet.inVehicle;
  if (peer !== motion.packet) hear(motion, peer);
  // drawn after this step, so as old as it was on arrival, plus the steps since the one it came in
  const step = Math.max(0, dt);
  const late = Math.max(0, peer.lag ?? 0) + motion.age;
  const lead = Math.min(late, MAX_COAST);
  // a whole step's worth of going, even for news that arrived just now
  const before = Math.min(late - step, MAX_COAST);
  motion.age += step;
  const { course } = motion;
  const yawRate = peer.inVehicle ? motion.yawRate : 0;
  const ahead = along(course, yawRate, lead);
  const target = { x: peer.pos.x + ahead.x, y: peer.pos.y + ahead.y, z: peer.pos.z + ahead.z };
  const floor = city && course.y < 0 ? Math.min(peer.pos.y, querySupportSurface(city, target.x, target.z, peer.pos.y).y) : -Infinity;
  target.y = Math.max(target.y, floor);
  const targetYaw = peer.inVehicle ? peer.yaw + yawRate * lead : peer.yaw;
  const dx = target.x - motion.pos.x;
  const dy = target.y - motion.pos.y;
  const dz = target.z - motion.pos.z;

  // a floor's worth of height at once is an elevator ride, not a fall; and a car stands the way it stood, not the way
  // whoever just got in was facing
  if (swapped || dx * dx + dy * dy + dz * dz > SNAP_DISTANCE_SQ || Math.abs(dy) > 4.5 || dt <= 0) {
    motion.pos = target;
    motion.yaw = targetYaw;
    motion.pitch = peer.pitch;
    motion.roll = peer.roll;
    motion.smoothedSpeed = Math.max(0, Math.abs(peer.speed));
  } else {
    // carried on as the target is, then closer to it
    const was = along(course, yawRate, before);
    const posT = 1 - Math.exp(-POS_SMOOTH_RATE * dt);
    const yawT = 1 - Math.exp(-YAW_SMOOTH_RATE * dt);
    const from = { x: motion.pos.x + ahead.x - was.x, y: motion.pos.y + ahead.y - was.y, z: motion.pos.z + ahead.z - was.z };
    // never so fast that it shows: one who stopped dead slides back to where they stopped, not snaps
    const off = Math.hypot(target.x - from.x, target.y - from.y, target.z - from.z);
    const pull = Math.min(off * posT, Math.max(MOST_PULL + PULL_PER_SPEED * Math.abs(peer.speed), motion.pace * PULL_PER_PACE) * dt) / Math.max(off, 1e-9);
    motion.pos = {
      x: from.x + (target.x - from.x) * pull,
      y: Math.max(floor, from.y + (target.y - from.y) * pull),
      z: from.z + (target.z - from.z) * pull,
    };
    motion.yaw = lerpAngle(motion.yaw + yawRate * (lead - before), targetYaw, yawT);
    motion.pitch += (peer.pitch - motion.pitch) * yawT;
    motion.roll += (peer.roll - motion.roll) * yawT;
    // the speed they told, not the gap still to go over one frame: that read as a sprint and a burst of steps (#755)
    motion.smoothedSpeed += (Math.abs(peer.speed) - motion.smoothedSpeed) * posT;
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
    serviceVest: Boolean(peer.serviceVest),
    maskUp: motion.maskUp,
    holdingUse: peer.holdingUse,
    pickingLock: peer.pickingLock,
    vest: peer.vest,
    patching: peer.patching,
    atWires: peer.atWires,
  };
}

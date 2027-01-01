import * as THREE from 'three';

/** On-foot speeds (m/s), as in agentPhysics.ts */
export const WALK_SPEED = 5.4;
export const SPRINT_SPEED = 8.6;

/** Height of the belt (m, in the rig): the chest turns and tips about this point, so it never slides off the hips */
export const WAIST = 0.97;

/** What a walker's hands are doing, which decides how freely the arms and shoulders move */
export type Hands = 'free' | 'light' | 'bulk' | 'gun_low' | 'gun_aim';

export interface WalkPose {
  /** Turns of the shoulders and the hips about the spine */
  torsoYaw: number;
  hipsYaw: number;
  /** How far the chest lifts with a breath (m) */
  breath: number;
  /** Elbow bends: negative brings the hand forward */
  elbowL: number;
  elbowR: number;
  /** Knee bends: positive brings the foot up behind */
  kneeL: number;
  kneeR: number;
  /** The whole body leaning into the run, and tipping over the leg that carries the weight (positive to the right) */
  lean: number;
  sway: number;
  /** The shoulders tipping back against the sway */
  shoulders: number;
}

/** The game's `walkPhase` runs at 6 steps a second in a sprint, which looks like shaking: draw about 4, and 2.6 in a walk */
export const STRIDE_RATE = 0.68;

/** The stride to draw for the game's `walkPhase` */
export const stridePhase = (walkPhase: number): number => walkPhase * STRIDE_RATE;

/** As far as the legs turn from where the chest faces (rad) */
const MOST_SIDEWAYS = 1.15;

/**
 * Which way the legs run when you don't move the way you face (#946): `turn` is how far they turn toward it, and going
 * backwards they face you forward and stride in reverse.
 */
export function legHeading(yaw: number, vx: number, vz: number): { turn: number; back: boolean } {
  if (Math.hypot(vx, vz) < 0.2) return { turn: 0, back: false };
  const off = Math.atan2(Math.sin(Math.atan2(vx, vz) - yaw), Math.cos(Math.atan2(vx, vz) - yaw));
  // a touch past straight sideways still strides forward, so a strafe never flickers between the two
  const back = Math.abs(off) > Math.PI / 2 + 0.15;
  const turn = back ? off - Math.sign(off) * Math.PI : off;
  return { turn: Math.max(-MOST_SIDEWAYS, Math.min(MOST_SIDEWAYS, turn)), back };
}

/** How high the body rides above its lowest point (m): up as the legs pass, down as they spread */
export const walkBob = (phase: number): number => 0.026 * Math.cos(phase) ** 2;

/** The positive part of a swing, eased in and out so a joint never snaps into its bend */
const easeIn = (v: number): number => (v + Math.sqrt(v * v + 0.06)) / 2;

/** The parts of a walk that the hip and shoulder swings leave out (#341). `phase` is the stride, `speed` in m/s, `time` in seconds. */
export function walkPose({ phase, speed, time, hands }: { phase: number; speed: number; time: number; hands: Hands }): WalkPose {
  const moving = Math.min(1, Math.max(0, (speed - 0.2) / 2));
  const run = Math.min(1, Math.max(0, (speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED)));
  const stride = Math.sin(phase) * moving;
  const free = hands === 'free';
  // a relaxed arm hangs slightly bent, and bends more as it swings forward (the right one on the positive half)
  const elbow = (forward: number) => -(0.12 + moving * (0.22 + 0.78 * run) + 0.2 * easeIn(forward));
  // a leg stays firm while it carries the weight, then folds as it comes forward (the right one on the second half)
  const knee = (p: number) => moving * (0.08 + (0.5 + 0.95 * run) * easeIn(Math.sin(p - 0.9)));
  const easy = free || hands === 'light';
  const sway = easy ? 0.018 * Math.cos(phase) * moving : 0;
  return {
    kneeL: knee(phase + Math.PI),
    kneeR: knee(phase),
    lean: moving * (0.08 * Math.min(1, speed / 6) + (easy ? 0.14 * run : 0)),
    sway,
    shoulders: free ? -1.7 * sway : 0,
    torsoYaw: free ? 0.15 * stride : 0,
    hipsYaw: free ? -0.06 * stride : 0,
    breath: free ? 0.004 * Math.sin(1.6 * time) * (1 - moving) : 0,
    elbowL: hands === 'bulk' || hands === 'gun_aim' ? 0 : elbow(-stride),
    elbowR: free || hands === 'light' ? elbow(stride) : 0,
  };
}

/**
 * How a crew member stands about (#551): their weight on one leg and the other knee slack, instead of to attention.
 * `slack` is the side of the slack leg (1 left, -1 right); `fist` puts the hand on the other side to the hip.
 */
export interface Stance {
  slack: 1 | -1;
  /** How far the feet are apart: 1 is a relaxed stance */
  wide: number;
  fist?: boolean;
}

/** Turns of the joints in a stance, for the slack side and the side that carries the weight. Outward is positive. */
export const STAND = {
  slackLeg: { forward: 0.1, out: 0.09, toe: 0.3, knee: 0.12 },
  firmLeg: { forward: -0.02, out: 0.05, toe: 0.14, knee: 0 },
  slackArm: { forward: 0.03, out: 0.065, elbow: 0.26 },
  firmArm: { forward: -0.05, out: 0.05, elbow: 0.14 },
  torsoYaw: 0.09,
  shoulders: 0.025,
};
/** Where a fist rests on the hip (m, in the chest's frame, for the left side) */
export const FIST_ON_HIP = { x: 0.225, y: 1.0, z: 0.03 };

/** How far into the stance they are (0 to 1), a frame of `dt` seconds later: it eases in and out so nothing snaps */
export const easeStance = (at: number, standing: boolean, dt: number): number =>
  Math.min(1, Math.max(0, at + (standing ? 3 : -8) * dt));

/** How long the arms take from one job to the next, such as drawing a gun (s) */
export const ARM_SWING_SEC = 0.13;

/**
 * Feet that stay planted while the body turns above them: how far each has been left behind (rad, positive to the
 * left), and the one stepping round to catch up (1 left, -1 right), `t` of the way through its step.
 */
export interface Feet {
  left: number;
  right: number;
  stepping: 1 | -1 | 0;
  t: number;
}
const STEP_SEC = 0.15;
/** A foot steps once it is this far behind, or sooner once the turning stops, and is never left further than the last (rad) */
const STEP_AT = 0.3;
const SETTLE_AT = 0.08;
const MOST_TURNED = 0.75;

/** Turns the body `turn` further over planted feet, stepping one foot at a time */
export function stepRound(feet: Feet, turn: number, dt: number): void {
  const by = Math.atan2(Math.sin(turn), Math.cos(turn));
  const behind = (v: number) => Math.max(-MOST_TURNED, Math.min(MOST_TURNED, v - by));
  feet.left = behind(feet.left);
  feet.right = behind(feet.right);
  if (!feet.stepping) {
    const worst = Math.abs(feet.left) >= Math.abs(feet.right) ? 'left' : 'right';
    if (Math.abs(feet[worst]) <= (Math.abs(by) > 0.2 * dt ? STEP_AT : SETTLE_AT)) return;
    feet.stepping = worst === 'left' ? 1 : -1;
    feet.t = 0;
  }
  const foot = feet.stepping === 1 ? 'left' : 'right';
  const left = 1 - feet.t;
  feet.t = Math.min(1, feet.t + dt / STEP_SEC);
  feet[foot] *= (1 - feet.t) / left;
  if (feet.t === 1) feet.stepping = 0;
}

/** How far a hip swings (rad) to keep a foot where it was planted after the body has turned; `side` is 1 for the left */
export function plantedFoot(side: 1 | -1, turned: number): { forward: number; left: number } {
  const x = side * 0.17;
  const z = 0.04;
  const c = Math.cos(turned);
  const s = Math.sin(turned);
  return { forward: (z * c - x * s - z) / 0.86, left: (x * c + z * s - x) / 0.86 };
}

const BELT = new THREE.Vector3(0, WAIST, 0);
const turned = new THREE.Vector3();

/** Turns and tips the chest about the belt. `torso` has its origin on the ground, so it is moved back to keep the waist joined. */
export function poseTorso(torso: THREE.Object3D, { torsoYaw, shoulders, breath }: Pick<WalkPose, 'torsoYaw' | 'shoulders' | 'breath'>): void {
  torso.rotation.set(0, torsoYaw, shoulders);
  torso.position.copy(BELT).sub(turned.copy(BELT).applyEuler(torso.rotation));
  torso.position.y += breath;
}

/** Where a light item rides by the holder's right hip (m), as in stepWorldItems */
export const LIGHT_ITEM = { right: 0.42, up: 0.92, forward: 0.28 };

/**
 * A bulk load carried in front with both hands (#377): where it rides and where the hands take it, in the holder's
 * own frame (origin at the feet, +Z ahead, +X to their left). `forward`/`up` place the load's pivot; the hands hold
 * its two sides at (±halfWidth, gripY, gripZ), a hand's width back from its near face, at a height straight-ish
 * arms reach.
 */
export interface BulkHold {
  forward: number;
  up: number;
  halfWidth: number;
  gripY: number;
  gripZ: number;
  /** The load's underside, where the lifting strap passes under it */
  bottom: number;
}

/** Hands this high and this far ahead of the feet; the load's near face this far ahead, clear of the belly */
const BULK_HAND_Y = 1.0;
const BULK_NEAR_FACE = 0.1;
/** How far back from the near face the hands sit on the sides: far enough to read as on the side, not the corner */
const BULK_GRIP_IN = 0.18;
const BULK_MAX_HALF_WIDTH = 0.55; // wider than this and the hands stop at arm's length, on the load's face

/** The middle of the hand rides this far out from the load's side */
const HAND_FROM_LOAD = 0.035;
/** From the wrist to the middle of the fist */
const WRIST_TO_HAND = 0.06;

/**
 * Where the wrists go to hold the lifting strap (#458), as (±x, y, z) in the holder's frame: straight behind the fists,
 * so the forearms come in from outside the load instead of through its face.
 */
export const wristsAt = (hold: BulkHold) => ({ x: hold.halfWidth, y: hold.gripY + 0.01, z: hold.gripZ - WRIST_TO_HAND });

/** The strap (m): up both sides of the load, through the fists and out at the top */
export const STRAP = { wide: 0.05, thick: 0.012, aboveHand: 0.12, inFromHand: 0.02 };

type Bounds = { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };

export function bulkHold(b: Bounds): BulkHold {
  const gripLocalY = b.min.y + 0.6 * (b.max.y - b.min.y);
  const forward = BULK_NEAR_FACE - b.min.z;
  return {
    forward,
    up: BULK_HAND_Y - gripLocalY,
    halfWidth: Math.min(BULK_MAX_HALF_WIDTH, Math.max(Math.abs(b.min.x), b.max.x) + HAND_FROM_LOAD),
    gripY: BULK_HAND_Y,
    gripZ: BULK_NEAR_FACE + Math.min(BULK_GRIP_IN, 0.45 * (b.max.z - b.min.z)),
    bottom: BULK_HAND_Y - gripLocalY + b.min.y,
  };
}

/** A freight pallet's hold, for a character drawn carrying something with no item to measure (captures) */
export const PALLET_HOLD = bulkHold({ min: { x: -0.45, y: -0.14, z: -0.45 }, max: { x: 0.45, y: 0.57, z: 0.45 } });

/** A held light item's place in the world. Given the smoothed holder, it stays in the hand between simulation steps. */
export function lightItemPos({ pos, yaw }: { pos: { x: number; y: number; z: number }; yaw: number }): { x: number; y: number; z: number } {
  const { right, up, forward } = LIGHT_ITEM;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return { x: pos.x - cos * right + sin * forward, y: pos.y + up, z: pos.z + sin * right + cos * forward };
}

/** On-foot speeds (m/s), as in agentPhysics.ts */
export const WALK_SPEED = 5.4;
export const SPRINT_SPEED = 8.6;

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

/** The parts of a walk that the hip and shoulder swings leave out (#341). `phase` is the stride, `speed` in m/s, `time` in seconds. */
export function walkPose({ phase, speed, time, hands }: { phase: number; speed: number; time: number; hands: Hands }): WalkPose {
  const moving = Math.min(1, Math.max(0, (speed - 0.2) / 2));
  const run = Math.min(1, Math.max(0, (speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED)));
  const stride = Math.sin(phase) * moving;
  const free = hands === 'free';
  // a relaxed arm hangs slightly bent, and bends more as it swings forward (the right one on the positive half)
  const elbow = (forward: number) => -(0.12 + moving * (0.22 + 0.78 * run) + 0.2 * Math.max(0, forward));
  // a leg stays firm while it carries the weight, then folds as it comes forward (the right one on the second half)
  const knee = (p: number) => moving * (0.08 + (0.5 + 0.95 * run) * Math.max(0, Math.sin(p - 0.9)));
  const easy = free || hands === 'light';
  const sway = easy ? 0.05 * Math.cos(phase) * moving : 0;
  return {
    kneeL: knee(phase + Math.PI),
    kneeR: knee(phase),
    lean: moving * (0.08 * Math.min(1, speed / 6) + (easy ? 0.14 * run : 0)),
    sway,
    shoulders: free ? -1.7 * sway : 0,
    torsoYaw: free ? 0.2 * stride : 0,
    hipsYaw: free ? -0.1 * stride : 0,
    breath: free ? 0.004 * Math.sin(1.6 * time) * (1 - moving) : 0,
    elbowL: hands === 'bulk' || hands === 'gun_aim' ? 0 : elbow(-stride),
    elbowR: free || hands === 'light' ? elbow(stride) : 0,
  };
}

/** Where a light item rides by the holder's right hip (m), as in stepWorldItems */
export const LIGHT_ITEM = { right: 0.42, up: 0.92, forward: 0.28 };

/** A held light item's place in the world. Given the smoothed holder, it stays in the hand between simulation steps. */
export function lightItemPos({ pos, yaw }: { pos: { x: number; y: number; z: number }; yaw: number }): { x: number; y: number; z: number } {
  const { right, up, forward } = LIGHT_ITEM;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return { x: pos.x - cos * right + sin * forward, y: pos.y + up, z: pos.z + sin * right + cos * forward };
}

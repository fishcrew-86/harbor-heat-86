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
}

/** The parts of a walk that the hip and shoulder swings leave out (#341). `phase` is the stride, `speed` in m/s, `time` in seconds. */
export function walkPose({ phase, speed, time, hands }: { phase: number; speed: number; time: number; hands: Hands }): WalkPose {
  const moving = Math.min(1, Math.max(0, (speed - 0.2) / 2));
  const run = Math.min(1, Math.max(0, (speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED)));
  const stride = Math.sin(phase) * moving;
  const free = hands === 'free';
  // a relaxed arm hangs slightly bent, and bends more as it swings forward (the right one on the positive half)
  const elbow = (forward: number) => -(0.12 + moving * (0.15 + 0.85 * run) + 0.2 * Math.max(0, forward));
  return {
    torsoYaw: free ? 0.09 * stride : 0,
    hipsYaw: free ? -0.06 * stride : 0,
    breath: free ? 0.004 * Math.sin(1.6 * time) * (1 - moving) : 0,
    elbowL: hands === 'bulk' || hands === 'gun_aim' ? 0 : elbow(-stride),
    elbowR: free || hands === 'light' ? elbow(stride) : 0,
  };
}

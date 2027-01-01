import type { AgentState, PlayerInput, Vec3 } from '../data/types';
import { distXZ } from './math';

/** Work your hands do up close, with the camera on it: an alarm box (#888), the Cyber Bench (#24) */
const REACH_M = 1.2;

/** What the rest of the game may still do with the player's input meanwhile */
export const handsBusyInput = (input: PlayerInput): PlayerInput => ({
  ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, interact: false, interactHeld: false, drop: false, give: false,
  fireSidearm: false, fireHeld: false, aim: false, lookDeltaX: 0, lookDeltaY: 0, wheel: 0,
});

/** Where they stood when they began. [E], walking off, being hurt or being moved ends it. */
export class Footing {
  private readonly spot: Vec3;
  private readonly hurts: number;
  /** They have let go of the movement keys since they began */
  private still = false;
  constructor(me: AgentState) {
    this.spot = { ...me.pos };
    this.hurts = me.hurts ?? 0;
  }

  left(me: AgentState, input: PlayerInput): boolean {
    const walking = Boolean(input.throttle || input.strafe || input.jump);
    if (!walking) this.still = true;
    return input.interact || (walking && this.still) || !me.alive || (me.hurts ?? 0) > this.hurts || distXZ(me.pos, this.spot) > REACH_M;
  }

  /** Turns them to what they work on */
  face(me: AgentState, at: { x: number; z: number }, dt: number): void {
    const turn = Math.atan2(at.x - me.pos.x, at.z - me.pos.z) - me.yaw;
    me.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
    me.pitch *= Math.max(0, 1 - dt * 8);
  }
}

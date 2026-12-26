import type { AgentState, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';

/** Where the player is looking from: the render camera when there is one, else the player's own eyes. */
export interface ViewPose {
  origin: Vec3;
  /** Unit look direction. */
  dir: Vec3;
}

/**
 * Cosine of the half-angle counted as on screen: 60 degrees, wider than the corner of the 58 degree tall chase lens
 * at 16:9 (about 48 degrees off its axis, 55 at 21:9), so a car just outside the frame counts as seen too.
 */
const ON_SCREEN_COS = 0.5;

/** The player's eyes looking level along their facing: used when no render camera is known (headless). */
export function eyeView(agent: AgentState): ViewPose {
  return { origin: { x: agent.pos.x, y: agent.pos.y + 1.6, z: agent.pos.z }, dir: { x: Math.sin(agent.yaw), y: 0, z: Math.cos(agent.yaw) } };
}

/**
 * True when a car at `point` would be on screen from `view`: inside the view cone and not behind a building, so
 * spawning or removing it there would pop in or out in front of the player (#435). The free-look chase camera
 * can face away from where the player's car points, so pass the real camera's pose whenever there is one.
 */
export function spotInView(world: RayWorld, view: ViewPose, point: Vec3): boolean {
  const dx = point.x - view.origin.x, dy = point.y + 1 - view.origin.y, dz = point.z - view.origin.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-3) return true;
  if ((dx * view.dir.x + dy * view.dir.y + dz * view.dir.z) / dist < ON_SCREEN_COS) return false;
  return castRay(world, view.origin, { x: dx / dist, y: dy / dist, z: dz / dist }, dist).kind === 'none';
}

import { resolveCityPlacementVec3 } from '../data/sites';
import type {
  ActiveRaidState,
  AgentState,
  CityConfig,
  PlayerInput,
  RoadGraphNode,
  VehicleState,
  Vec3,
} from '../data/types';
import { clamp, distXZ, isInOutskirts, normalizeAngle } from './math';
import { findRoadPath } from './pathfinding';

export interface BotDriveCommand {
  throttle: number;
  steer: number;
  handbrake: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  recover: boolean;
}

type Point = Pick<Vec3, 'x' | 'z'>;
const LOOK_AHEAD = 14; // m

const IDLE_CMD: BotDriveCommand = {
  throttle: 0,
  steer: 0,
  handbrake: true,
  shiftUp: false,
  shiftDown: false,
  recover: false,
};

export function steerToward(vehicle: VehicleState, target: Pick<Vec3, 'x' | 'z'>, desiredSpeed: number, aggressive = false): BotDriveCommand {
  const dx = target.x - vehicle.pos.x;
  const dz = target.z - vehicle.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 2.6) return IDLE_CMD;

  const targetYaw = Math.atan2(dx, dz);
  const diff = normalizeAngle(targetYaw - vehicle.yaw);
  const steer = clamp(-diff * 1.45, -1, 1);

  const sharpTurn = Math.abs(diff) > 1.25;
  const throttle = sharpTurn ? 0.35 : vehicle.speed < desiredSpeed ? 1.0 : 0.2;

  return {
    throttle,
    steer,
    handbrake: sharpTurn && vehicle.speed > 10,
    shiftUp: false,
    shiftDown: false,
    recover: false,
  };
}

/** The nearest point on any street to `pos`, with the ends of that street (nearer one first) */
function nearestStreet(city: CityConfig, pos: Point) {
  const nodes = new Map(city.roadGraph.map((n) => [n.id, n]));
  let best: { point: Point; near: RoadGraphNode; far: RoadGraphNode } | undefined, bestD = Infinity;
  for (const a of city.roadGraph) for (const id of a.neighbors) {
    const b = nodes.get(id);
    if (!b) continue;
    const t = along(a, b, pos);
    if (t > 0.5) continue; // found again from the other end
    const point = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    const d = Math.hypot(point.x - pos.x, point.z - pos.z);
    if (d < bestD) [bestD, best] = [d, { point, near: a, far: b }];
  }
  return best;
}

/** How far along a-b the nearest point to `pos` is, 0..1 */
function along(a: Point, b: Point, pos: Point): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  return clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
}

/** The way there by road: from the car's place on its own street to the point on a street nearest the goal */
export function roadRoute(city: CityConfig, from: Vec3, to: Vec3, avoidBridgeIds: string[] = []): Point[] {
  const start = nearestStreet(city, from), end = nearestStreet(city, to);
  if (!start || !end) return [to];
  if (start.near === end.near && start.far === end.far || start.near === end.far && start.far === end.near) return [start.point, end.point];
  const nodes = findRoadPath(city, { ...start.near, y: 0 }, { ...end.near, y: 0 }, avoidBridgeIds);
  // No going back to the junction behind the car (#371), or past the goal to the junction after it
  if (nodes[1] === start.far) nodes.shift();
  if (nodes.length > 1 && nodes[nodes.length - 2] === end.far) nodes.pop();
  return [start.point, ...nodes, end.point];
}

/** The point `LOOK_AHEAD` metres along the route. Getting back onto the route comes out of that distance. */
function aimAlong(route: Point[], pos: Point): Point {
  let from = route[0], left = LOOK_AHEAD - Math.hypot(from.x - pos.x, from.z - pos.z);
  for (const to of route) {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (left <= 0) break;
    if (d > left) return { x: from.x + ((to.x - from.x) * left) / d, z: from.z + ((to.z - from.z) * left) / d };
    left -= d;
    from = to;
  }
  return from;
}

function followRoadGraphToward(
  city: CityConfig,
  vehicle: VehicleState,
  goalPos: Vec3,
  desiredSpeed: number,
  aggressive: boolean,
  avoidBridgeIds: string[] = []
): BotDriveCommand {
  if (distXZ(vehicle.pos, goalPos) < 24) {
    return steerToward(vehicle, goalPos, desiredSpeed, aggressive);
  }
  const route = roadRoute(city, vehicle.pos, goalPos, avoidBridgeIds);
  return steerToward(vehicle, aimAlong(route, vehicle.pos), desiredSpeed, aggressive);
}

/**
 * Street-following A* AI for Cyber-Precinct Police Cruisers, Autonomous Freight Vans,
 * and Hostile Street Crew Patrols.
 */
export function computeBotVehicleInput(
  bot: AgentState,
  vehicle: VehicleState,
  localAgent: AgentState,
  city: CityConfig,
  heat: number,
  blockedBridgeIds: string[],
  elapsedSec: number,
  activeRaid?: ActiveRaidState | null,
  lanePatrol = false
): BotDriveCommand {
  if (!bot.alive || vehicle.disabled) return IDLE_CMD;

  // 1. Autonomous Motor Town Freight Driver: shuttles Outskirts Freight Yard <-> East Freight / Docks across open bridges
  if (bot.isFleetDriver) {
    bot.botState = 'freight_route';
    const goingNorth = Math.floor(elapsedSec / 28) % 2 === 0;
    const goal = resolveCityPlacementVec3(city, goingNorth ? 'fleet_city' : 'fleet_outskirts');
    return followRoadGraphToward(city, vehicle, goal, 16.5, false, blockedBridgeIds);
  }

  // 2. Cyber-Precinct Police Cruiser: converge on active Front Business Raid OR pursue suspects at Heat >= 1
  if (bot.isPolice) {
    if (activeRaid && activeRaid.active) {
      bot.botState = 'raid';
      vehicle.sirenActive = true;
      return followRoadGraphToward(city, vehicle, { x: activeRaid.x, y: 0, z: activeRaid.z }, 24, true, []);
    }
    const playerInCity = !isInOutskirts(city, localAgent.pos.z);
    if (heat >= 1 && playerInCity) {
      bot.botState = 'police_pursuit';
      vehicle.sirenActive = true;
      const chaseSpeed = 20 + heat * 2.8;
      return followRoadGraphToward(city, vehicle, localAgent.pos, chaseSpeed, heat >= 2, []);
    }
    bot.botState = 'patrol';
    vehicle.sirenActive = false;
    if (lanePatrol) return IDLE_CMD;
    const cityNodes = city.roadGraph.filter((n) => n.zone === 'city');
    const idx = (Math.floor(elapsedSec / 11) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
    const wp = cityNodes[idx];
    return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15, false, []);
  }

  // 3. Hostile rival street crew pursuit
  if (bot.botHostileToLocal) {
    bot.botState = 'chase';
    return followRoadGraphToward(city, vehicle, localAgent.pos, 24, true, blockedBridgeIds);
  }

  // 4. Default road-graph city traffic patrol
  bot.botState = 'patrol';
  if (lanePatrol) return IDLE_CMD;
  const cityNodes = city.roadGraph.filter((n) => n.zone === 'city');
  const idx = (Math.floor(elapsedSec / 12) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
  const wp = cityNodes[idx];
  return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15.5, false, blockedBridgeIds);
}

export function createEmptyPlayerInput(): PlayerInput {
  return {
    throttle: 0,
    steer: 0,
    strafe: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    handbrake: false,
    sprint: false,
    shiftUp: false,
    shiftDown: false,
    enterExitVehicle: false,
    interact: false,
    interactHeld: false,
    drop: false,
    trade: false,
    toggleMask: false,
    fireSidearm: false,
    jump: false,
    aim: false,
    aimOrigin: null,
    aimDir: null,
    recover: false,
    lockCar: false,
    selectSlot: null,
  };
}

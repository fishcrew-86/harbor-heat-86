import { inCurfew } from '../data/curfew';
import { HEAT } from '../data/heatRules';
import type {
  ActiveRaidState,
  AgentState,
  CityConfig,
  PlayerInput,
  RoadGraphNode,
  VehicleState,
  Vec3,
} from '../data/types';
import { isBelowGround, sameLevel } from './belowGround';
import { clamp, distXZ, isInOutskirts, normalizeAngle, type SolidBox } from './math';
import { findRoadPath, roadNodesById } from './pathfinding';
import type { HuntGoal } from './tunnelHunt';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { TrafficBody } from './pedestrians';
import type { OffRoad, WayBack } from './offRoad';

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
const PASS_ROOM = 2.6; // m between the middles of two cars side by side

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

interface Street { a: RoadGraphNode; b: RoadGraphNode; tunnel: boolean }
const streets = new WeakMap<CityConfig['roadGraph'], { nodes: number; list: Street[] }>();

/** Every stretch of street a car can use, once from each end */
function streetsOf(city: CityConfig): Street[] {
  const { roadGraph } = city;
  const known = streets.get(roadGraph);
  if (known?.nodes === roadGraph.length) return known.list;
  const byId = roadNodesById(city);
  const list = roadGraph.flatMap((a) => a.neighbors.flatMap((id) => {
    const b = byId.get(id);
    return b && !a.footOnly && !b.footOnly ? [{ a, b, tunnel: a.zone === 'tunnel' || b.zone === 'tunnel' }] : [];
  }));
  streets.set(roadGraph, { nodes: roadGraph.length, list });
  return list;
}

interface StreetPoint { readonly point: Readonly<Point>; readonly near: RoadGraphNode; readonly far: RoadGraphNode }
/** The last few places asked about: a parked car, and the goal several cars share, ask again every step */
const asked = new WeakMap<Street[], { at: { x: number; z: number; below: boolean; found: StreetPoint | undefined }[]; next: number }>();

/** The nearest point on any street to `pos`, with the ends of that street (nearer one first) */
export function nearestStreet(city: CityConfig, pos: Point & { y?: number }): StreetPoint | undefined {
  const below = pos.y !== undefined && isBelowGround(city, pos as Vec3), list = streetsOf(city);
  let recent = asked.get(list);
  if (!recent) asked.set(list, recent = { at: [], next: 0 });
  for (const r of recent.at) if (r.x === pos.x && r.z === pos.z && r.below === below) return r.found;
  const { x, z } = pos, found = findNearestStreet(list, pos, below);
  recent.at[recent.next] = { x, z, below, found };
  recent.next = (recent.next + 1) % 32;
  return found;
}

function findNearestStreet(list: readonly Street[], pos: Point, below: boolean): StreetPoint | undefined {
  let best: StreetPoint | undefined, bestD = Infinity;
  for (const { a, b, tunnel } of list) {
    if (tunnel !== below) continue;
    // all of it is further off than the best so far
    if (Math.min(a.x, b.x) - pos.x > bestD || pos.x - Math.max(a.x, b.x) > bestD || Math.min(a.z, b.z) - pos.z > bestD || pos.z - Math.max(a.z, b.z) > bestD) continue;
    const t = along(a, b, pos);
    if (t > 0.5) continue; // found again from the other end
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (Math.abs(x - pos.x) > bestD || Math.abs(z - pos.z) > bestD) continue;
    const d = Math.hypot(x - pos.x, z - pos.z);
    if (d < bestD) [bestD, best] = [d, { point: { x, z }, near: a, far: b }];
  }
  return best;
}

/** Points every few metres along the streets within `reach` m of `pos` */
function streetPoints(city: CityConfig, pos: Point, reach: number): Point[] {
  const out: Point[] = [];
  for (const { a, b, tunnel } of streetsOf(city)) {
    if (tunnel || a.id > b.id || Math.min(a.x, b.x) > pos.x + reach || Math.max(a.x, b.x) < pos.x - reach || Math.min(a.z, b.z) > pos.z + reach || Math.max(a.z, b.z) < pos.z - reach) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

/** How far along a-b the nearest point to `pos` is, 0..1 */
function along(a: Point, b: Point, pos: Point): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  return clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
}

const between = new WeakMap<CityConfig['roadGraph'], { nodes: number; paths: Map<string, readonly RoadGraphNode[]> }>();
/** The road from one junction to another. A car asks for the same one many times over, so they are remembered. */
function betweenJunctions(city: CityConfig, a: RoadGraphNode, b: RoadGraphNode, avoidBridgeIds: string[], avoidTunnels: boolean): readonly RoadGraphNode[] {
  const { roadGraph } = city, key = `${a.id}|${b.id}|${avoidTunnels}|${avoidBridgeIds.join()}`;
  let known = between.get(roadGraph);
  if (known?.nodes !== roadGraph.length || known.paths.size > 5000) between.set(roadGraph, known = { nodes: roadGraph.length, paths: new Map() });
  let path = known!.paths.get(key);
  if (!path) known!.paths.set(key, path = findRoadPath(city, { ...a, y: a.baseY ?? 0 }, { ...b, y: b.baseY ?? 0 }, avoidBridgeIds, { avoidTunnels }));
  return path;
}

/** The way there by road: from the car's place on its own street to the point on a street nearest the goal */
export function roadRoute(city: CityConfig, from: Vec3, to: Vec3, avoidBridgeIds: string[] = []): Point[] {
  const start = nearestStreet(city, from), end = nearestStreet(city, to);
  if (!start || !end) return [to];
  if (start.near === end.near && start.far === end.far || start.near === end.far && start.far === end.near) return [start.point, end.point];
  const nodes = [...betweenJunctions(city, start.near, end.near, avoidBridgeIds, !isBelowGround(city, from) && !isBelowGround(city, to))]; // nobody goes underground to get around (#643)
  // No going back to the junction behind the car (#371), or past the goal to the junction after it
  if (nodes[1] === start.far) nodes.shift();
  if (nodes.length > 1 && nodes[nodes.length - 2] === end.far) nodes.pop();
  return [start.point, ...nodes, end.point];
}

/** The point `ahead` metres along the route. Getting back onto the route comes out of that distance. */
function aimAlong(route: Point[], pos: Point, ahead = LOOK_AHEAD): Point {
  let from = route[0], left = ahead - Math.hypot(from.x - pos.x, from.z - pos.z);
  for (const to of route) {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (left <= 0) break;
    if (d > left) return { x: from.x + ((to.x - from.x) * left) / d, z: from.z + ((to.z - from.z) * left) / d };
    left -= d;
    from = to;
  }
  return from;
}

/** Nose against a car that is waiting too: back up until there is room to steer round it */
function backOff(vehicle: VehicleState, cmd: BotDriveCommand, traffic: readonly TrafficBody[]): BotDriveCommand {
  const reversing = vehicle.speed < -0.5;
  if (vehicle.speed > 1) return cmd;
  const fx = Math.sin(vehicle.yaw), fz = Math.cos(vehicle.yaw);
  const half = VEHICLE_ARCHETYPES[vehicle.archetype].length / 2;
  const blocked = traffic.some(({ pos, radius }) => {
    const dx = pos.x - vehicle.pos.x, dz = pos.z - vehicle.pos.z;
    const gap = dx * fx + dz * fz - half - radius;
    return gap > -half && gap < (reversing ? 4 : 1) && Math.abs(dx * fz - dz * fx) < PASS_ROOM && Math.abs(pos.y - vehicle.pos.y) < 2;
  });
  return blocked ? { ...cmd, throttle: -0.7, steer: -cmd.steer, handbrake: false } : cmd;
}

/** Pushing against a wall without moving: after a second, back away from it for a moment and try again */
export function unwedge(vehicle: VehicleState, cmd: BotDriveCommand, dt: number): BotDriveCommand {
  let wedged = vehicle.wedged ?? 0;
  if (wedged < 0) wedged = Math.min(0, wedged + dt);
  else if (cmd.throttle > 0.3 && !cmd.handbrake && Math.abs(vehicle.speed) < 0.6) wedged = wedged + dt > 1 ? -1.5 : wedged + dt;
  else wedged = 0;
  vehicle.wedged = wedged;
  return wedged < 0 ? { ...cmd, throttle: -0.8, steer: -cmd.steer, handbrake: false } : cmd;
}

/** Shifts the aim sideways, staying on the road, to pass traffic in the way (#371) */
function aimPast(vehicle: VehicleState, aim: Point, traffic: readonly TrafficBody[]): Point {
  const { pos } = vehicle, reach = Math.hypot(aim.x - pos.x, aim.z - pos.z) || 1;
  const ux = (aim.x - pos.x) / reach, uz = (aim.z - pos.z) / reach;
  const speed = Math.max(8, vehicle.speed);
  const near = traffic.flatMap((b) => {
    const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z;
    const ahead = dx * ux + dz * uz;
    if (ahead <= 0 || ahead > 10 + speed || Math.abs(b.pos.y - pos.y) > 2) return [];
    // where it will be when this car draws level with it
    const time = Math.min(2, ahead / Math.max(4, speed - b.vel.x * ux - b.vel.z * uz));
    return [{ share: Math.min(1, ahead / reach), side: dx * uz - dz * ux + (b.vel.x * uz - b.vel.z * ux) * time }];
  });
  let best = 0, bestRoom = -1;
  for (const shift of [0, 3, -3, 5.5, -5.5]) {
    const room = Math.min(PASS_ROOM, ...near.map((b) => Math.abs(b.side - shift * b.share)));
    if (room > bestRoom) [best, bestRoom] = [shift, room];
  }
  return { x: aim.x + uz * best, z: aim.z - ux * best };
}

/** A cruiser left standing off the road goes back to the street the way a car can (#940); null when it is on one */
function backToStreet(city: CityConfig, vehicle: VehicleState, { back, walls, nowSec }: CrossCountry): BotDriveCommand | null {
  const street = nearestStreet(city, vehicle.pos);
  if (!street || Math.hypot(street.point.x - vehicle.pos.x, street.point.z - vehicle.pos.z) < ON_STREET_M) {
    back.done(vehicle.id);
    return null;
  }
  const way = back.from(vehicle.id, vehicle.pos, city, walls, () => streetPoints(city, vehicle.pos, 90), nowSec);
  return way && steerToward(vehicle, aimAlong(way, vehicle.pos, 7), 8);
}

/** Back to a traffic lane after a chase or a search: by road, so a car across the canal takes the bridge (#485) */
export function driveToLane(city: CityConfig, vehicle: VehicleState, lane: Point, country?: CrossCountry): BotDriveCommand {
  const back = country && backToStreet(city, vehicle, country);
  if (back) return back;
  if (Math.hypot(lane.x - vehicle.pos.x, lane.z - vehicle.pos.z) < 10) return steerToward(vehicle, lane, 6);
  const route = roadRoute(city, vehicle.pos, { x: lane.x, y: 0, z: lane.z });
  return steerToward(vehicle, aimAlong(route, vehicle.pos), 10);
}

/** Where to drive, and how fast, to get round a police blockade on the way there; null when there is none (policeResponse.ts) */
export type WayRound = (way: readonly Point[]) => { aim: Point; speed: number; back?: boolean; wide?: boolean } | null;

/** Finds the way over open ground for a cruiser (offRoad.ts), there and back, and the walls it goes round */
export interface CrossCountry { field: OffRoad; back: WayBack; walls: () => readonly SolidBox[]; nowSec: number }
/** Somebody nearer a street's middle than this is on it (m) */
const ON_STREET_M = 9;
const OPEN_GROUND_SPEED = 13;

/** The way for a cruiser after somebody who left the road: over open ground once it is near, by road until then. Null: they are on a street, or out of reach. */
function crossCountry(city: CityConfig, vehicle: VehicleState, goal: Vec3, { field, walls, nowSec }: CrossCountry, avoidBridgeIds: string[]): { route: Point[]; open: boolean } | null {
  const street = nearestStreet(city, goal);
  if (!street || Math.hypot(street.point.x - goal.x, street.point.z - goal.z) < ON_STREET_M) return null;
  field.aimFor(city, goal, walls, nowSec);
  // in a building: they wait on the street, so the yard you have to come out by stays clear
  if (field.indoors) return null;
  const way = field.way(vehicle.pos);
  if (way) {
    // close, with nothing to go round: straight at them, as on the road
    const gap = Math.hypot(goal.x - vehicle.pos.x, goal.z - vehicle.pos.z);
    const long = way.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - way[i - 1].x, p.z - way[i - 1].z) : 0), 0);
    return gap < 24 && long < gap * 1.15 ? null : { route: way, open: true };
  }
  const exit = field.exit(vehicle.id, vehicle.pos, () => streetPoints(city, goal, 90));
  return exit && { route: roadRoute(city, vehicle.pos, { ...exit, y: goal.y }, avoidBridgeIds), open: false };
}

function followRoadGraphToward(
  city: CityConfig,
  vehicle: VehicleState,
  goalPos: Vec3,
  desiredSpeed: number,
  aggressive: boolean,
  avoidBridgeIds: string[],
  traffic: readonly TrafficBody[],
  wayRound?: WayRound,
  country?: CrossCountry
): BotDriveCommand {
  const dx = Math.abs(goalPos.x - vehicle.pos.x), dz = Math.abs(goalPos.z - vehicle.pos.z);
  const across = country && crossCountry(city, vehicle, goalPos, country, avoidBridgeIds);
  const direct = !across && Math.hypot(dx, dz) < 24 && sameLevel(city, vehicle.pos, goalPos);
  const route = across ? across.route : direct ? [goalPos] : roadRoute(city, vehicle.pos, goalPos, avoidBridgeIds);
  const round = wayRound?.(route);
  if (round) {
    if (round.back) return { ...IDLE_CMD, throttle: vehicle.speed < -5 ? 0 : -1, handbrake: false };
    const aim = round.wide ? aimPast(vehicle, round.aim, traffic) : round.aim;
    const cmd = backOff(vehicle, steerToward(vehicle, aim, round.speed), traffic);
    return vehicle.speed > round.speed + 1 ? { ...cmd, throttle: -1 } : cmd;
  }
  if (direct) {
    return backOff(vehicle, steerToward(vehicle, aimPast(vehicle, goalPos, traffic), desiredSpeed, aggressive), traffic);
  }
  if (across?.open) {
    // a shorter look ahead than on the road, and slower the sharper it turns, so it follows the way round corners
    const bend = aimAlong(route, vehicle.pos, 17);
    const turn = Math.abs(normalizeAngle(Math.atan2(bend.x - vehicle.pos.x, bend.z - vehicle.pos.z) - vehicle.yaw));
    const speed = Math.min(desiredSpeed, OPEN_GROUND_SPEED - 7 * clamp((turn - 0.2) / 0.8, 0, 1));
    const cmd = backOff(vehicle, steerToward(vehicle, aimPast(vehicle, aimAlong(route, vehicle.pos, 7), traffic), speed, aggressive), traffic);
    return vehicle.speed > speed + 1 ? { ...cmd, throttle: -1 } : cmd;
  }
  return backOff(vehicle, steerToward(vehicle, aimPast(vehicle, aimAlong(route, vehicle.pos), traffic), desiredSpeed, aggressive), traffic);
}

/** AI keeps to the street, also when who it is after went under it */
const onStreet = (city: CityConfig, pos: Vec3): Vec3 => (isBelowGround(city, pos) ? { x: pos.x, y: 0, z: pos.z } : pos);

/** Cruisers pull up beside a suspect who has stopped, close enough for the arrest (7.2 m), instead of ramming them (#639) */
const ARREST = { suspectSpeed: 3.5, gap: 6.2, braking: 14 };

function pullUp(vehicle: VehicleState, cmd: BotDriveCommand, distance: number): BotDriveCommand {
  if (distance <= ARREST.gap) return vehicle.speed > 1 ? { ...cmd, throttle: -1, handbrake: true } : { ...IDLE_CMD, handbrake: true };
  return vehicle.speed > Math.max(3, Math.sqrt(2 * ARREST.braking * (distance - ARREST.gap))) ? { ...cmd, throttle: -1 } : cmd;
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
  lanePatrol = false,
  traffic: readonly TrafficBody[] = [],
  zones: readonly import('./perception').SearchZone[] = [],
  lastSeen?: Vec3,
  suspectSpeed = Infinity,
  /** Where this car goes while the one they chase is in the tunnels (tunnelHunt.ts) */
  hunt?: HuntGoal,
  wayRound?: WayRound,
  /** Lets a cruiser leave the road after you (#940) */
  country?: CrossCountry
): BotDriveCommand {
  if (!bot.alive || vehicle.disabled) return IDLE_CMD;

  // 1. Autonomous Motor Town Freight Driver: shuttles Outskirts Freight Yard <-> East Freight / Docks across open bridges
  if (bot.isFleetDriver) {
    bot.botState = 'freight_route';
    if (!bot.freightGoal) return IDLE_CMD;
    return followRoadGraphToward(city, vehicle, bot.freightGoal, 16.5, false, blockedBridgeIds, traffic);
  }

  // 2. Cyber-Precinct Police Cruiser: converge on active Front Business Raid OR pursue suspects at Heat >= 1
  if (bot.isPolice) {
    if (activeRaid && activeRaid.active) {
      bot.botState = 'raid';
      vehicle.sirenActive = true;
      return followRoadGraphToward(city, vehicle, { x: activeRaid.x, y: 0, z: activeRaid.z }, 24, true, [], traffic, wayRound);
    }
    const playerInCity = !isInOutskirts(city, localAgent.pos.z);
    if (heat >= HEAT.chase && playerInCity) {
      bot.botState = 'police_pursuit';
      vehicle.sirenActive = true;
      const chaseSpeed = 20 + heat * 2.8;
      if (hunt?.wait && distXZ(vehicle.pos, hunt.pos) < 7) return IDLE_CMD;
      const goal = hunt?.pos ?? onStreet(city, lastSeen ?? localAgent.pos);
      const cmd = followRoadGraphToward(city, vehicle, goal, chaseSpeed, heat >= HEAT.aggressive, [], traffic, wayRound, hunt ? undefined : country);
      return suspectSpeed < ARREST.suspectSpeed && Math.abs(localAgent.pos.y - vehicle.pos.y) < 2.5 && distXZ(goal, localAgent.pos) < 3
        ? pullUp(vehicle, cmd, distXZ(vehicle.pos, goal)) : cmd;
    }
    if (zones.length) {
      bot.botState = 'search';
      vehicle.sirenActive = false;
      const unit = bot.id.charCodeAt(bot.id.length-1);
      const sweep = Math.floor(elapsedSec/10);
      const zone = zones[(unit + Math.floor(sweep/2)) % zones.length];
      const deep = isBelowGround(city, zone.pos);
      // someone below is waited for at the ways out: nobody drives down there
      const tops = new Set(deep ? city.tunnels!.flatMap((t) => t.exits.map((e) => e.roadNodeId)) : []);
      const nodes = city.roadGraph.filter(n => !n.footOnly && n.zone !== 'tunnel' && (deep ? tops.has(n.id) : Math.hypot(n.x-zone.pos.x, n.z-zone.pos.z) <= zone.radius));
      // Keep a stable destination on approach. Sweep only inside the search area.
      const inside = distXZ(vehicle.pos, zone.pos) <= zone.radius;
      const node = nodes.length ? nodes[(unit + (inside ? sweep : 0)) % nodes.length] : undefined;
      // the place itself is one of the points to look at, also when it is off the road (#940)
      const look = deep ? undefined : country;
      const spot = look && inside && (unit + sweep) % 3 === 0;
      const goal = node && !spot ? { x: node.x, y: node.baseY ?? 0, z: node.z } : onStreet(city, zone.pos);
      // The road can end just outside the circle. Cross the last few metres
      // at low speed and hold there rather than routing back onto the street.
      if (!node && distXZ(vehicle.pos, goal) <= zone.radius + 12) {
        const edge = nearestStreet(city, goal);
        if (edge && Math.hypot(edge.point.x-goal.x, edge.point.z-goal.z) > zone.radius) {
          if (inside || vehicle.speed > 7) return IDLE_CMD;
          return steerToward(vehicle, goal, 7, false);
        }
      }
      // Slow down to inspect each search point instead of overshooting it at pursuit speed.
      const gap = distXZ(vehicle.pos, goal);
      if (gap < 7 || (gap < 24 && vehicle.speed > 7)) return IDLE_CMD;
      const cmd = followRoadGraphToward(city, vehicle, goal, 14, false, blockedBridgeIds, traffic, wayRound, spot ? look : undefined);
      return vehicle.speed > (inside ? 7 : 12) ? { ...cmd, throttle: 0 } : cmd;
    }
    bot.botState = 'patrol';
    vehicle.sirenActive = false;
    if (lanePatrol) return IDLE_CMD;
    const back = country && backToStreet(city, vehicle, country);
    if (back) return back;
    const cityNodes = city.roadGraph.filter((n) => n.zone === 'city' && !n.offPatrol);
    const idx = (Math.floor(elapsedSec / 11) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
    const wp = cityNodes[idx];
    return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15, false, [], traffic);
  }

  // 3. Hostile rival street crew pursuit
  if (bot.botHostileToLocal) {
    bot.botState = 'chase';
    return followRoadGraphToward(city, vehicle, localAgent.pos, 24, true, blockedBridgeIds, traffic);
  }

  // 4. Default road-graph city traffic patrol
  bot.botState = 'patrol';
  if (lanePatrol) return IDLE_CMD;
  const cityNodes = city.roadGraph.filter((n) => n.zone === 'city' && !n.offPatrol);
  const idx = (Math.floor(elapsedSec / 12) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
  const wp = cityNodes[idx];
  return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15.5, false, blockedBridgeIds, traffic);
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
    give: false,
    toggleMask: false,
    maskHeld: false,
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

/** A patrol still needs line of sight. The checkpoint covers the city approach, never the safe shore. */
export function inspectionChance(city: CityConfig, position: Vec3, hour: number, inSearchZone: boolean) {
  if (inCurfew(hour)) {
    const checkpoint = city.bridges.some(b => b.kind === 'city_exit' && b.gantryZ !== undefined &&
      Math.abs(position.x - b.x) <= b.lengthX / 2 && position.z >= b.gantryZ - 18 && position.z <= b.gantryZ);
    if (checkpoint || inSearchZone) return .65;
  }
  return inSearchZone ? .35 : 0;
}

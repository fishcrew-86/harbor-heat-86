import type { AgentState, CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { isBelowGround } from './belowGround';
import { findConnectedRoadPath } from './pathfinding';

/**
 * How the police hunt someone who went into the tunnels (#643). The cars nearest to them follow them down; the others
 * drive to the ways out they could reach soonest and wait there. They only know where they last saw you: the longer that
 * is ago, the further from there the ones below look.
 */
const REPLAN_SEC = 1;
/** A car that last saw you this close to a way in, and lost you there, takes it that you went down */
const AT_THE_MOUTH = 14;
const LOST_SEC = 1;
/** How fast the search spreads, and how long a car looks at each spot (seconds) */
const SPREAD = 12;
const LOOK_SEC = 7;

const nodePos = (n: RoadGraphNode): Vec3 => ({ x: n.x, y: n.baseY ?? 0, z: n.z });

/** By road, tunnels included */
function roadLength(city: CityConfig, from: Vec3, to: Vec3): number {
  const path = findConnectedRoadPath(city, from, to);
  if (!path) return Infinity;
  let sum = Math.hypot(path[0].x - from.x, path[0].z - from.z);
  for (let i = 1; i < path.length; i++) sum += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return sum;
}

export interface HuntGoal { pos: Vec3; /** A way out: stop across it */ wait: boolean }

export class TunnelHunt {
  private goals = new Map<string, HuntGoal>();
  private plannedAt = -Infinity;
  private seenPos?: Vec3;
  private seenAt = 0;

  /** Where this officer drives, or undefined when the hunt isn't about the tunnels */
  goal(city: CityConfig, bot: AgentState, officers: readonly AgentState[], lastSeen: Vec3 | undefined, now: number): HuntGoal | undefined {
    if (!city.tunnels || !bot.isPolice || !lastSeen) return undefined;
    if (lastSeen !== this.seenPos) {
      this.seenPos = lastSeen;
      this.seenAt = now;
    }
    if (now - this.plannedAt >= REPLAN_SEC || now < this.plannedAt) {
      this.plannedAt = now;
      this.goals = this.plan(city, officers.filter((a) => a.isPolice && a.alive && a.vehicleId), lastSeen, now - this.seenAt);
    }
    return this.goals.get(bot.id);
  }

  private plan(city: CityConfig, officers: readonly AgentState[], lastSeen: Vec3, lost: number): Map<string, HuntGoal> {
    const goals = new Map<string, HuntGoal>();
    const exits = city.tunnels!.flatMap((t) => t.exits);
    const mouth = lost > LOST_SEC ? exits.find((e) => Math.hypot(e.x - lastSeen.x, e.z - lastSeen.z) < AT_THE_MOUTH) : undefined;
    if (!isBelowGround(city, lastSeen) && !mouth) return goals;

    const cars = officers.map((a) => ({ id: a.id, pos: a.pos, far: roadLength(city, a.pos, lastSeen) })).sort((a, b) => a.far - b.far || (a.id < b.id ? -1 : 1));
    const followers = cars.splice(0, Math.ceil(cars.length / 2));
    // the ones below look at every junction and way out they could have reached by now, one after the other
    const reach = city.roadGraph.filter((n) => n.zone === 'tunnel' && !n.footOnly)
      .map((n) => ({ n, far: roadLength(city, lastSeen, nodePos(n)) }))
      .filter(({ far }) => far < 30 + lost * SPREAD).sort((a, b) => a.far - b.far);
    followers.forEach((car, i) => {
      const at = lost > LOOK_SEC || mouth ? reach[(i + Math.floor(lost / LOOK_SEC)) % (reach.length || 1)] : undefined;
      goals.set(car.id, { pos: at ? nodePos(at.n) : lastSeen, wait: false });
    });

    const ways = exits.flatMap((e) => {
      const top = city.roadGraph.find((n) => n.id === e.roadNodeId);
      if (!top || e === mouth) return [];
      const pos = nodePos(top), far = roadLength(city, lastSeen, pos);
      // a way out the followers would reach first needs nobody; and nobody turns round for a few metres' difference
      const covered = followers.some((car) => roadLength(city, car.pos, pos) < far);
      const taken = [...this.goals.values()].some((g) => g.wait && g.pos.x === pos.x && g.pos.z === pos.z);
      return [{ pos, rank: far + (covered ? 1000 : 0) - (taken ? 60 : 0) }];
    }).filter((w) => Number.isFinite(w.rank)).sort((a, b) => a.rank - b.rank);
    for (const way of ways) {
      if (!cars.length) break;
      let best = 0, bestFar = Infinity;
      cars.forEach((car, i) => {
        const far = roadLength(city, car.pos, way.pos);
        if (far < bestFar) [best, bestFar] = [i, far];
      });
      goals.set(cars.splice(best, 1)[0].id, { pos: way.pos, wait: true });
    }
    return goals;
  }
}

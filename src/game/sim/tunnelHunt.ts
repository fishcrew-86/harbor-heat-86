import type { AgentState, CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { isBelowGround } from './belowGround';
import { findConnectedRoadPath } from './pathfinding';

/**
 * How the police hunt someone who went into the tunnels (#643). Nobody drives down after you: every car goes to one of
 * the ways out you could reach soonest and waits across it. They only know where they last saw you.
 */
const REPLAN_SEC = 1;
/** A car that last saw you this close to a way in, and lost you there, takes it that you went down */
const AT_THE_MOUTH = 14;
const LOST_SEC = 1;

const nodePos = (n: RoadGraphNode): Vec3 => ({ x: n.x, y: n.baseY ?? 0, z: n.z });

/** By road, tunnels included: how far it is for you, not for them */
function roadLength(city: CityConfig, from: Vec3, to: Vec3): number {
  const path = findConnectedRoadPath(city, from, to);
  if (!path) return Infinity;
  let sum = Math.hypot(path[0].x - from.x, path[0].z - from.z);
  for (let i = 1; i < path.length; i++) sum += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return sum;
}

const mouthAt = (city: CityConfig, pos: Vec3): boolean =>
  city.tunnels!.some((t) => t.exits.some((e) => Math.hypot(e.x - pos.x, e.z - pos.z) < AT_THE_MOUTH));

export interface HuntGoal { pos: Vec3; /** A way out: stop across it */ wait: boolean }

export class TunnelHunt {
  private goals = new Map<string, HuntGoal>();
  private plannedAt = -Infinity;
  private seenPos?: Vec3;
  private seenAt = 0;
  /** Last seen by a way in, but on the way out: don't take it that you went back down */
  private cameOut = false;

  /** Where this officer drives, or undefined when the hunt isn't about the tunnels */
  goal(city: CityConfig, bot: AgentState, officers: readonly AgentState[], lastSeen: Vec3 | undefined, now: number): HuntGoal | undefined {
    if (!city.tunnels || !bot.isPolice || !lastSeen) return undefined;
    if (lastSeen !== this.seenPos) {
      this.seenPos = lastSeen;
      this.seenAt = now;
      if (isBelowGround(city, lastSeen) || !mouthAt(city, lastSeen)) this.cameOut = false;
      else if (this.goals.size) this.cameOut = true;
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
    const mouth = lost > LOST_SEC && !this.cameOut && mouthAt(city, lastSeen);
    if (!isBelowGround(city, lastSeen) && !mouth) return goals;

    const ways = exits.flatMap((e) => {
      const top = city.roadGraph.find((n) => n.id === e.roadNodeId);
      if (!top || top.footOnly) return [];
      const pos = nodePos(top);
      // nobody turns round for a few metres' difference
      const taken = [...this.goals.values()].some((g) => g.pos.x === pos.x && g.pos.z === pos.z);
      return [{ pos, rank: roadLength(city, lastSeen, pos) - (taken ? 60 : 0) }];
    }).filter((w) => Number.isFinite(w.rank)).sort((a, b) => a.rank - b.rank);
    const cars = officers.map((a) => ({ id: a.id, pos: a.pos }));
    for (let i = 0; ways.length && cars.length; i++) {
      const { pos } = ways[i % ways.length];
      let best = 0, bestFar = Infinity;
      cars.forEach((car, c) => {
        const far = Math.hypot(car.pos.x - pos.x, car.pos.z - pos.z);
        if (far < bestFar) [best, bestFar] = [c, far];
      });
      goals.set(cars.splice(best, 1)[0].id, { pos, wait: true });
    }
    return goals;
  }
}

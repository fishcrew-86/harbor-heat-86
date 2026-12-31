import type { CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { isBelowGround } from './belowGround';

export interface PathOptions {
  /** Stay on the streets */
  avoidTunnels?: boolean;
  /** Road nodes to stay away from */
  avoidNodeIds?: ReadonlySet<string>;
  /** What a metre of tunnel counts for, so that nobody dives underground to save a few metres (1 or more) */
  tunnelCost?: number;
  /** Stairs and narrow passages too */
  onFoot?: boolean;
}

/**
 * Lightweight A* pathfinder on the city's road intersection graph.
 * Powers street-following Police Cruisers and Autonomous Motor Town AI Freight Vans.
 */
export function findNearestRoadNode(city: CityConfig, pos: Vec3, onFoot = false): RoadGraphNode {
  let best = city.roadGraph[0];
  let bestD = Infinity;
  // down in a tunnel the street above is no road to be on, and the other way round (#643)
  const below = isBelowGround(city, pos) && city.roadGraph.some((n) => n.zone === 'tunnel');
  for (const n of city.roadGraph) {
    if ((n.zone === 'tunnel') !== below || (n.footOnly && !onFoot)) continue;
    const d = Math.hypot(n.x - pos.x, n.z - pos.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

export function findRoadPath(
  city: CityConfig,
  startPos: Vec3,
  goalPos: Vec3,
  avoidBridgeIds: string[] = [],
  options: PathOptions = {}
): RoadGraphNode[] {
  return findConnectedRoadPath(city, startPos, goalPos, avoidBridgeIds, options) ?? [findNearestRoadNode(city, goalPos, options.onFoot)];
}

const byId = new WeakMap<CityConfig['roadGraph'], Map<string, RoadGraphNode>>();

export function roadNodesById({ roadGraph }: CityConfig): ReadonlyMap<string, RoadGraphNode> {
  let nodes = byId.get(roadGraph);
  if (nodes?.size !== roadGraph.length) byId.set(roadGraph, nodes = new Map(roadGraph.map((n) => [n.id, n])));
  return nodes!;
}

export function findConnectedRoadPath(
  city: CityConfig,
  startPos: Vec3,
  goalPos: Vec3,
  avoidBridgeIds: string[] = [],
  options: PathOptions = {}
): RoadGraphNode[] | undefined {
  if (city.roadGraph.length === 0) return undefined;
  const { avoidTunnels = false, avoidNodeIds, tunnelCost = 1, onFoot = false } = options;
  const nodeMap = roadNodesById(city);
  const start = findNearestRoadNode(city, startPos, onFoot);
  const goal = findNearestRoadNode(city, goalPos, onFoot);
  if (start.id === goal.id) return [goal];

  const open = new Set<string>([start.id]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[start.id, 0]]);
  const fScore = new Map<string, number>([[start.id, Math.hypot(goal.x - start.x, goal.z - start.z)]]);

  while (open.size > 0) {
    let currentId = '';
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        currentId = id;
      }
    }

    if (currentId === goal.id) {
      const path: RoadGraphNode[] = [];
      let cur: string | undefined = currentId;
      while (cur) {
        const node = nodeMap.get(cur);
        if (node) path.unshift(node);
        cur = cameFrom.get(cur);
      }
      return path;
    }

    open.delete(currentId);
    const current = nodeMap.get(currentId);
    if (!current) continue;

    for (const nId of current.neighbors) {
      const nb = nodeMap.get(nId);
      if (!nb) continue;
      if (nb.bridgeId && avoidBridgeIds.includes(nb.bridgeId)) continue;
      if ((avoidTunnels && nb.zone === 'tunnel') || avoidNodeIds?.has(nId) || (nb.footOnly && !onFoot)) continue;

      const stepCost = Math.hypot(nb.x - current.x, nb.z - current.z) * (nb.zone === 'tunnel' ? tunnelCost : 1);
      const tentativeG = (gScore.get(currentId) ?? Infinity) + stepCost;
      if (tentativeG < (gScore.get(nId) ?? Infinity)) {
        cameFrom.set(nId, currentId);
        gScore.set(nId, tentativeG);
        fScore.set(nId, tentativeG + Math.hypot(goal.x - nb.x, goal.z - nb.z));
        open.add(nId);
      }
    }
  }

  return undefined;
}

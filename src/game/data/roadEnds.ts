import type { CityConfig, RoadGraphNode } from './types';

/** City streets built as a longer end of another street: the road, the junction it runs on from, and its far end (-1 west, 1 east) */
const ENDS: [roadId: string, from: string, side: -1 | 1][] = [
  ['port_depot_lane', 'port_gate', 1],
  ['old_town_precinct_row', 'old_town_foundry_exit', -1],
  ['salvage_shed_street', 'n_me', 1],
];
/** Room left at the end of the street (m) */
const INSET = 6;

/**
 * Puts those streets on the road graph, so police, crews and the GPS can follow them to the end instead of stopping
 * at the junction before. Nobody patrols to them: the patrol rounds stay as they were.
 */
export function addRoadEnds(city: CityConfig): CityConfig {
  const ends = ENDS.map(([roadId, from, side]): RoadGraphNode => {
    const road = city.roads.find((r) => r.id === roadId)!;
    return { id: `${roadId}_end`, x: road.x + side * (road.width / 2 - INSET), z: road.z, zone: 'city', neighbors: [from], offPatrol: true };
  });
  return {
    ...city,
    roadGraph: [
      ...city.roadGraph.map((n) => ({ ...n, neighbors: [...n.neighbors, ...ends.filter((e) => e.neighbors[0] === n.id).map((e) => e.id)] })),
      ...ends,
    ],
  };
}

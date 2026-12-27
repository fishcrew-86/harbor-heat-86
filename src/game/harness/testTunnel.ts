import { HARBOR_CITY } from '../data/harborCity';
import type { TunnelDef } from '../data/tunnels';
import type { CityConfig, RoadGraphNode } from '../data/types';

/**
 * One short tunnel under East Ave and the Auto Tower, for scenarios and captures only (#643): it is not in Harbor City.
 * It is also the worked example of how to describe one: ramp down from the west, 68 m straight, ramp up to the east.
 */
const AT = { x: 142, z: -104 }; // synthetic fixture: the middle of the tunnel
const FLOOR = -7;
const WIDE = 10;
const STRAIGHT = 68;
const RAMP = 28; // 7 m down over 28 m: 14 degrees
const WALL = 1;

const rampX = (STRAIGHT + RAMP) / 2;
const wallZ = (WIDE + WALL) / 2;

export const TEST_TUNNEL: TunnelDef = {
  id: 'test_tunnel',
  name: 'Test Tunnel',
  floors: [{ id: 'tt_floor', x: AT.x, z: AT.z, width: STRAIGHT, depth: WIDE, y: FLOOR }],
  ramps: [
    // dirX/dirZ point up the slope: the west ramp climbs to the west
    { id: 'tt_ramp_w', x: AT.x - rampX, z: AT.z, length: RAMP, width: WIDE, dirX: -1, dirZ: 0, baseY: FLOOR, topY: 0 },
    { id: 'tt_ramp_e', x: AT.x + rampX, z: AT.z, length: RAMP, width: WIDE, dirX: 1, dirZ: 0, baseY: FLOOR, topY: 0 },
  ],
  // one hole in the street over each ramp, exactly as big as the ramp
  openings: [
    { id: 'tt_open_w', x: AT.x - rampX, z: AT.z, width: RAMP, depth: WIDE },
    { id: 'tt_open_e', x: AT.x + rampX, z: AT.z, width: RAMP, depth: WIDE },
  ],
  // the rest is roofed: 5.4 m clear, then solid up to the street
  ceilings: [{ id: 'tt_ceiling', x: AT.x, z: AT.z, width: STRAIGHT, depth: WIDE, y: -1.6 }],
  // both sides, from under the floor up to the street, just outside the floor and the openings
  walls: [-1, 1].map((side) => ({
    id: side < 0 ? 'tt_wall_n' : 'tt_wall_s', x: AT.x, z: AT.z + side * wallZ, width: STRAIGHT + 2 * RAMP, depth: WALL, baseY: FLOOR - 0.5, topY: 0,
  })),
  exits: [
    { id: 'tt_exit_w', name: 'West ramp', x: AT.x - rampX - RAMP / 2, z: AT.z, y: 0, fits: 'cars', roadNodeId: 'tt_top_w' },
    { id: 'tt_exit_e', name: 'East ramp', x: AT.x + rampX + RAMP / 2, z: AT.z, y: 0, fits: 'cars', roadNodeId: 'tt_top_e' },
  ],
};

/** The street node each ramp comes up at, and the nodes at the feet of the ramps, down in the tunnel */
function withRoads(city: CityConfig): RoadGraphNode[] {
  const half = STRAIGHT / 2;
  const line: RoadGraphNode[] = [
    { id: 'tt_top_w', x: AT.x - half - RAMP, z: AT.z, zone: 'city', neighbors: ['tt_foot_w'] },
    { id: 'tt_foot_w', x: AT.x - half, z: AT.z, zone: 'tunnel', baseY: FLOOR, neighbors: ['tt_top_w', 'tt_foot_e'] },
    { id: 'tt_foot_e', x: AT.x + half, z: AT.z, zone: 'tunnel', baseY: FLOOR, neighbors: ['tt_foot_w', 'tt_top_e'] },
    { id: 'tt_top_e', x: AT.x + half + RAMP, z: AT.z, zone: 'city', neighbors: ['tt_foot_e'] },
  ];
  const graph = city.roadGraph.map((n) => ({ ...n, neighbors: [...n.neighbors] }));
  for (const top of [line[0], line[3]]) {
    const street = graph.filter((n) => n.zone !== 'tunnel').reduce((a, b) => (Math.hypot(b.x - top.x, b.z - top.z) < Math.hypot(a.x - top.x, a.z - top.z) ? b : a));
    street.neighbors.push(top.id);
    top.neighbors.push(street.id);
  }
  return [...graph, ...line];
}

let made: CityConfig | undefined;
/** Harbor City with the test tunnel under it */
export const testTunnelCity = (): CityConfig => (made ??= { ...HARBOR_CITY, tunnels: [TEST_TUNNEL, ...(HARBOR_CITY.tunnels ?? [])], roadGraph: withRoads(HARBOR_CITY) });
/** The numbers scenarios measure from */
export const TEST_TUNNEL_AT = { ...AT, floor: FLOOR, half: STRAIGHT / 2, ramp: RAMP, wide: WIDE };

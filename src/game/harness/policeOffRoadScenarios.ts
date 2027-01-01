import { HEAT } from '../data/heatRules';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { Vec3, VehicleState } from '../data/types';
import { nearestStreet } from '../sim/botAI';
import { closedToCars } from '../sim/policeFleet';
import { isInOutskirts, querySupportSurface, type SolidBox } from '../sim/math';
import { OffRoad } from '../sim/offRoad';
import { AgentHarness } from './agentHarness';

/** Cruisers leaving the road after you, and getting past their own blockades when they aren't chasing (#940). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** One cruiser on duty, and nothing laid across the road */
function oneCruiser(): { h: AgentHarness; cruiser: VehicleState } {
  const h = new AgentHarness({ seed: 3 });
  const cruiser = h.sim.vehicles.find((v) => v.archetype === 'police')!;
  for (const a of h.sim.agents) if (a.isBot && !a.isFleetDriver && a.id !== cruiser.driverId) a.alive = false;
  return { h, cruiser };
}

const put = (v: VehicleState, pos: Vec3, yaw = 0) => Object.assign(v, { pos: { ...pos }, yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0, wedged: 0 });
const offStreet = (h: AgentHarness, pos: Vec3) => {
  const { point } = nearestStreet(h.sim.city, pos)!;
  return Math.hypot(point.x - pos.x, point.z - pos.z);
};
const near = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Everything a cruiser has to go round */
const wallsFor = (h: AgentHarness): SolidBox[] => [...(h.sim as unknown as { besideRoad(): readonly SolidBox[] }).besideRoad(), ...closedToCars(h.sim.city)];

/** Open spots well off the road that a car can get to, each beside a junction a cruiser can start from */
function openSpots(h: AgentHarness, count: number): { spot: Vec3; start: Vec3 }[] {
  const { city } = h.sim, out: { spot: Vec3; start: Vec3 }[] = [];
  const walls = wallsFor(h);
  for (const node of city.roadGraph) {
    if (out.length === count) break;
    if (node.footOnly || node.zone !== 'city' || isInOutskirts(city, node.z + 50)) continue;
    for (const [dx, dz] of [[40, 40], [-40, 40], [40, -40], [-40, -40]]) {
      const ground = querySupportSurface(city, node.x + dx, node.z + dz, 1);
      const spot = { x: node.x + dx, y: ground.y, z: node.z + dz };
      if (ground.isWater || ground.y > 3 || offStreet(h, spot) < 30 || out.some((o) => near(o.spot, spot) < 60)) continue;
      const field = new OffRoad();
      field.aimFor(city, spot, () => walls, 0);
      const way = field.way(node);
      if (!way || way.length > 45 || near(way[way.length - 1] as Vec3, spot) > 2) continue;
      out.push({ spot, start: { x: node.x, y: node.baseY ?? 0, z: node.z } });
      break;
    }
  }
  return out;
}

export const policeOffRoadScenarios: { name: string; run: () => void }[] = [
  {
    name: 'police (#940): a cruiser leaves the road to reach you, keeps out of the water, and drives back to the street after',
    run: () => {
      const spots = openSpots(oneCruiser().h, 6);
      expect(spots.length === 6, `the city should have open ground off its streets (${spots.length})`);
      const missed: string[] = [], lost: string[] = [];
      for (const { spot, start } of spots) {
        const { h, cruiser } = oneCruiser();
        const car = h.sim.getLocalVehicle()!, at = `${spot.x.toFixed(0)}, ${spot.z.toFixed(0)}`;
        put(cruiser, start);
        let t = 0;
        for (; t < 30 && near(cruiser.pos, spot) > 13; t += 0.1) {
          h.sim.career.heat = HEAT.aggressive;
          h.sim.policeResponse.roadblocks = [];
          if (h.sim.perception.tracked) h.sim.perception.tracked.pos = { ...spot };
          put(car, spot);
          h.sim.getLocalAgent().health = 100;
          h.wait(0.1, { handbrake: true });
          expect(!querySupportSurface(h.sim.city, cruiser.pos.x, cruiser.pos.z, cruiser.pos.y).isWater, `it should stay out of the water on the way to ${at}`);
        }
        if (t >= 30) { missed.push(`${at} (${near(cruiser.pos, spot).toFixed(0)} m short)`); continue; }
        // you are gone, and nobody is after you any more
        h.cheatTeleport(start.x, start.z);
        for (t = 0; t < 45 && offStreet(h, cruiser.pos) > 7; t += 0.2) {
          h.sim.career.heat = 0;
          h.sim.perception.zones.length = 0;
          h.sim.perception.tracked = undefined;
          h.wait(0.2);
        }
        if (t >= 45) lost.push(at);
      }
      expect(!missed.length, `it should reach you at ${missed.join('; ')}`);
      expect(!lost.length, `it should be back on a street within 45 s from ${lost.join('; ')}`);
    },
  },
  {
    name: 'police (#940): the way over open ground goes round a wall, and there is none into a closed yard',
    run: () => {
      const { h } = oneCruiser();
      let gates = 0;
      for (const { spot, start } of openSpots(h, 6)) {
        // four walls round the spot, `gate` the one with an opening a car fits through
        const yard = (gate: number): SolidBox[] => [0, 1, 2, 3].map((side) => {
          const at = side % 2 ? 11 : -12, to = gate === side ? 2 : 12;
          const [x0, x1, z0, z1] = side < 2 ? [-12, to, at, at + 1] : [at, at + 1, -12, to];
          return { id: `yard_${side}`, minX: spot.x + x0, maxX: spot.x + x1, minY: spot.y, maxY: spot.y + 3, minZ: spot.z + z0, maxZ: spot.z + z1 };
        });
        const wayInto = (walls: SolidBox[]) => {
          const field = new OffRoad();
          field.aimFor(h.sim.city, spot, () => [...wallsFor(h), ...walls], 0);
          return field.way(start);
        };
        expect(wayInto(yard(-1)) === null, `no way into a yard without a gate (${spot.x}, ${spot.z})`);
        for (const gate of [0, 1, 2, 3]) {
          const way = wayInto(yard(gate));
          if (!way) continue; // a real building stands in front of this one
          gates++;
          expect(way.every((p) => !yard(gate).some((b) => p.x > b.minX - 1 && p.x < b.maxX + 1 && p.z > b.minZ - 1 && p.z < b.maxZ + 1)), 'with room for a car all the way');
        }
      }
      expect(gates >= 4, `there should be a way in by the gate (${gates})`);
    },
  },
  {
    name: 'police (#940): a cruiser on its way to a search or a raid gets round a blockade too',
    run: () => {
      for (const job of ['search', 'raid'] as const) {
        const { h, cruiser } = oneCruiser();
        const road = h.sim.city.roads.find((r) => r.id === 'road_central_blvd_n')!;
        const line = road.z + 10;
        // a friend's: it stays up though nobody is after you
        const blockade = { id: 'blockade_test', kind: 'blockade' as const, x: road.x, z: line, axis: 'x' as const, half: road.width / 2 - 0.4, untilSec: Infinity };
        Object.defineProperty(h.sim.policeResponse, 'friends', { get: () => [blockade], set: () => {} });
        h.cheatTeleport(resolveCityPlacementVec3(h.sim.city, 'police_helipad').x, road.z - road.depth / 2);
        put(cruiser, { x: road.x + 4, y: 0, z: line - 40 });
        const goal = { x: road.x, y: 0, z: line + 50 };
        let t = 0, seen = '';
        for (; t < 25 && cruiser.pos.z < line + 4; t += 0.1) {
          h.sim.career.heat = 0;
          if (job === 'search') h.sim.perception.zones.splice(0, Infinity, { pos: goal, radius: 30, level: 1, quiet: 0 });
          else h.sim.career.activeRaid = { active: true, x: goal.x, z: goal.z } as NonNullable<typeof h.sim.career.activeRaid>;
          h.wait(0.1);
          seen = h.sim.agents.find((a) => a.id === cruiser.driverId)!.botState ?? '';
        }
        expect(seen === job, `it should be on a ${job} (${seen})`);
        expect(t < 25, `on a ${job} it should get past within 25 s (${(cruiser.pos.z - line).toFixed(0)} m past)`);
      }
    },
  },
];

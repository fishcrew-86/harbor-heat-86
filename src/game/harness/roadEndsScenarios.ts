import { nearestStreet } from '../sim/botAI';
import { AgentHarness } from './agentHarness';

/** Police can follow every street to its end. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STREETS = ['port_depot_lane', 'old_town_precinct_row', 'salvage_shed_street'];

export const roadEndsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: "police roads: cruisers drive to the end of the depot's lane, Precinct Row and the salvage sheds' street",
    run: (h) => {
      const wrong: string[] = [];
      for (const id of STREETS) {
        const g = new AgentHarness({ seed: 7 }), { sim } = g, me = sim.getLocalAgent();
        if (sim.getLocalVehicle()) g.press('enter_exit');
        const road = sim.city.roads.find((r) => r.id === id)!;
        // the far end is the one farther from town, by the pavement
        const spot = { x: road.x + Math.sign(road.x) * (road.width / 2 - 8), z: road.z - road.depth / 2 };
        g.cheatTeleport(spot.x, spot.z);
        const police = sim.agents.filter((a) => a.isPolice);
        const nearest = new Map(police.map((a) => [a.id, Infinity]));
        for (let i = 0; i < 240 && [...nearest.values()].some((d) => d > 15); i++) {
          me.health = 100;
          sim.career.heat = 3;
          sim.career.bustedTimer = 0;
          g.hold({}, 0.5);
          for (const a of police) nearest.set(a.id, Math.min(nearest.get(a.id)!, Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z)));
        }
        if (police.length < 2 || [...nearest.values()].some((d) => d > 15)) wrong.push(`${id} (${[...nearest.values()].map((d) => Math.round(d))} m away)`);
      }
      expect(!wrong.length, `never reached the end of ${wrong.join(', ')}`);
      // the new ends are for chases only: the patrol rounds keep to the junctions they had
      const { city } = h.sim;
      const ends = STREETS.map((id) => city.roadGraph.find((n) => n.id === `${id}_end`)!);
      expect(ends.every((n) => n.offPatrol) && city.roadGraph.filter((n) => n.offPatrol).length === ends.length, 'patrol rounds changed');
      expect(ends.every((n) => nearestStreet(city, n)!.near === n), 'an end is off its street');
    },
  },
];

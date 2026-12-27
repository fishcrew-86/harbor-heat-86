import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import type { VehicleState } from '../data/types';
import { createPopulation } from '../sim/pedestrians';
import type { Bake } from '../sim/pedestrianNav';
import { TrafficFleet } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';

/** Street traffic round a parked car. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Spot = { x: number; z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

function onFoot(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  return h.sim.getLocalAgent();
}

function park(car: VehicleState, at: Spot, yaw: number): void {
  Object.assign(car, { pos: { ...at, y: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, yaw, trunkOpen: false });
}

/** Traffic in town, and your car left standing in a lane where nobody can pull out round it (a crossing is too close) */
function jam(h: AgentHarness) {
  const data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(h.sim.city);
  h.sim.population = createPopulation(data, crossings);
  const fleet = h.sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
  const me = onFoot(h);
  const lane = data.lanes[0];
  const along = (t: number) => ({ x: lane.start.x + (lane.end.x - lane.start.x) * t, z: lane.start.z + (lane.end.z - lane.start.z) * t });
  const car = h.sim.vehicles[0];
  park(car, along(0.3), Math.atan2(lane.end.x - lane.start.x, lane.end.z - lane.start.z));
  return { me, fleet, car, beside: { x: car.pos.x - 8, z: car.pos.z } };
}

export const trafficJamScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'traffic: a car parked in the street does not hold the queue behind it for good',
    run: (h) => {
      const { fleet, car, me } = jam(h);
      h.cheatTeleport(car.pos.x + 150, car.pos.z);
      const waited = fleet.cars.map(() => 0);
      let moved = 0;
      for (let i = 0; i < 4 * 60; i++) {
        const before = fleet.cars.map((c) => ({ ...c.pos }));
        h.wait(1);
        fleet.cars.forEach((c, n) => {
          waited[n] = c.speed < 0.1 ? waited[n] + 1 : 0;
          expect(waited[n] < 90, `car ${n} has stood still for ${waited[n]} s`);
          if (gap(c.pos, before[n]) < 20) return;
          moved++;
          expect(gap(before[n], me.pos) > 30 && gap(c.pos, me.pos) > 30, 'no car comes or goes beside you');
          expect(gap(c.pos, before[n]) > 100, 'it starts again far from the jam');
          for (const o of [...h.sim.vehicles, ...fleet.cars, ...h.sim.population!.people]) {
            expect(o === c || gap(o.pos, c.pos) > 6, 'it starts again on a clear piece of road');
          }
        });
      }
      expect(moved > 0, 'nobody got stuck, so this tested nothing');
    },
  },
  {
    name: 'traffic: the queue behind your parked car never vanishes in front of you',
    run: (h) => {
      const { fleet, car, beside } = jam(h);
      let longest = 0;
      const waited = fleet.cars.map(() => 0);
      for (let i = 0; i < 160; i++) {
        h.cheatTeleport(beside.x, beside.z, 0, Math.atan2(car.pos.x - beside.x, car.pos.z - beside.z));
        const before = fleet.cars.map((c) => ({ ...c.pos }));
        h.wait(0.9);
        fleet.cars.forEach((c, n) => {
          waited[n] = c.speed < 0.1 ? waited[n] + 1 : 0;
          longest = Math.max(longest, waited[n]);
          if (gap(before[n], beside) < 30) expect(gap(c.pos, before[n]) < 20, `car ${n} vanished beside you`);
        });
      }
      expect(longest > 60, `the longest wait was ${longest} s, so this tested nothing`);
    },
  },
];

import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import type { Vec3 } from '../data/types';
import { createPopulation, PedestrianPopulation, type TrafficBody } from '../sim/pedestrians';
import { gridProvider, type Bake } from '../sim/pedestrianNav';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';

/** People on foot and the cars left standing in their way. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;
const WIDTH = 1.9, LENGTH = 4.4;
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

export const parked = (pos: Vec3, yaw: number): TrafficBody =>
  ({ pos, vel: { x: 0, y: 0, z: 0 }, radius: LENGTH / 2 + 0.35, vehicle: { yaw, width: WIDTH }, parked: true });

/** Is a person's middle within 0.1 m of the bodywork? */
export function touches(car: TrafficBody, p: Vec3): boolean {
  const { yaw } = car.vehicle!, s = Math.sin(yaw), k = Math.cos(yaw), dx = p.x - car.pos.x, dz = p.z - car.pos.z;
  return Math.abs(dx * k - dz * s) < WIDTH / 2 + 0.1 && Math.abs(dx * s + dz * k) < LENGTH / 2 + 0.1;
}

export function streets(h: AgentHarness) {
  const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
  return { data, nav: gridProvider(data), crossings: pedestrianCrossings(h.sim.city) };
}

type Nav = ReturnType<typeof gridProvider>;

/** A straight 3 m pavement running north-south for 12 m either way of its middle, with nothing standing on it */
export function pavement(h: AgentHarness, nav: Nav): { x: number; z: number; side: number; y: number }[] {
  const found: ReturnType<typeof pavement> = [];
  for (const r of h.sim.city.roads) {
    if (r.shape === 'circle' || r.depth < r.width) continue;
    for (const side of [-1, 1]) for (let z = r.z - r.depth / 2 + 16; z < r.z + r.depth / 2 - 16; z += 4) {
      const kerb = r.x + (side * r.width) / 2;
      const clear = (dz: number) => [0.25, 0.75, 1.25, 1.75, 2.25, 2.75].every((d) =>
        nav.isWalkable(kerb + side * d, z + dz) && nav.crossingAt(kerb + side * d, z + dz) === null);
      if (Array.from({ length: 49 }, (_, i) => (i - 24) / 2).every(clear))
        found.push({ x: kerb, z, side, y: nav.nearestWalkable({ x: kerb + side, y: 0, z }, 1)!.y });
    }
  }
  return found;
}

export const pedestrianScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'pedestrians: people walk round a car parked half on the pavement, and turn back from one right across it',
    run: (h) => {
      const { nav, crossings } = streets(h);
      const spot = pavement(h, nav)[0];
      expect(spot, 'there should be a clear straight pavement');
      const { x, z, side, y } = spot;
      const start = { x: x + side * 1.25, y, z: z - 10 }, goal = { x: x + side * 1.25, y, z: z + 10 };
      // half on: a metre and more is left by the wall. In both cases it is parked after they set out, too
      for (const late of [false, true]) {
        const there = new PedestrianPopulation({ ...nav, randomReachablePoint: () => goal }, crossings, [start]);
        const [p] = there.people, car = parked({ x: x + side * 0.6, y, z }, 0);
        let still = 0;
        for (let t = 0; t < 30 * 60 && gap(p.pos, goal) > 0.5; t++) {
          const was = p.pos;
          there.step(DT, [start], [], late && t < 120 ? [] : [car]);
          expect(gap(was, p.pos) < 0.04, 'nobody jumps');
          expect(!touches(car, p.pos), 'nobody walks through the car');
          still = p.pos === was ? still + 1 : 0;
          expect(still < 120, 'they should not stand at the car');
        }
        expect(gap(p.pos, goal) <= 0.5, `they should get past the car, not end ${(p.pos.z - z).toFixed(1)} m from it`);
      }
      // right across: nobody gets through, so they go somewhere else
      const pop = new PedestrianPopulation(nav, crossings, [{ ...start, z: z - 4 }]);
      const [p] = pop.people, car = parked({ x: x + side * 1.5, y, z }, Math.PI / 2);
      let far = 0;
      for (let t = 0; t < 90 * 60 && far < 15; t++) {
        pop.step(DT, [start], [], [car]);
        expect(!touches(car, p.pos), 'nobody walks through the car');
        far = Math.max(far, gap(p.pos, car.pos));
      }
      expect(far >= 15, `they should have gone another way, not stay within ${far.toFixed(1)} m of the car`);
    },
  },
  {
    name: 'pedestrians: with cars parked on pavements all over town nobody is stuck, or walks through one',
    run: (h) => {
      const { data, nav, crossings } = streets(h);
      const pop = createPopulation(data, crossings);
      const cars: TrafficBody[] = [];
      for (const { x, z, side, y } of pavement(h, nav)) {
        const pos = { x: x + side * 0.6, y, z };
        if (cars.every((c) => gap(c.pos, pos) > 25) && pop.people.every((p) => gap(p.pos, pos) > 4)) cars.push(parked(pos, 0));
      }
      expect(cars.length > 10, `the test needs cars all over town, not ${cars.length}`);
      const stood = pop.people.map((p) => ({ at: p.pos, since: 0 }));
      for (let t = 0; t < 4 * 60 * 60; t++) {
        // half of the time someone is there to see it
        pop.step(DT, t % 2400 < 1200 ? [cars[Math.floor(t / 2400) % cars.length].pos] : [], [], cars);
        if (t % 6) continue;
        pop.people.forEach((p, i) => {
          expect(!cars.some((c) => touches(c, p.pos)), `person ${p.id} is inside a car`);
          if (gap(p.pos, stood[i].at) > 3) stood[i] = { at: p.pos, since: t };
          expect(t - stood[i].since < 30 * 60, `person ${p.id} has hung about ${JSON.stringify(p.pos)} for 30 s`);
        });
      }
    },
  },
];

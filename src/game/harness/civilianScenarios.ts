import type { Vec3 } from '../data/types';
import { querySupportSurface } from '../sim/math';
import type { CarBody } from '../sim/propCollision';
import { hipCentre, JOINTS, LINKS, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, torsoForward, type Joint, type Ragdoll, type RagdollWorld } from '../sim/ragdoll';
import type { AgentHarness } from './agentHarness';

/** Civilian physics scenarios (#335): ragdolls, injuries, recovery and replacements. Run with the rest in scenarios.ts. */

const DT = 1 / 60;

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const flat = (over: Partial<RagdollWorld> = {}): RagdollWorld => ({ groundAt: () => ({ y: 0, isWater: false }), boxes: [], cars: [], ...over });

/** The real city's ground and walls */
function cityWorld(h: AgentHarness): RagdollWorld {
  return {
    groundAt: (x, z, y) => querySupportSurface(h.sim.city, x, z, y - 0.9),
    boxes: h.sim.staticColliders,
    cars: [],
  };
}

const at = (r: Ragdoll, j: Joint) => r.points[JOINTS.indexOf(j)];

/** Every limb keeps its length and nothing is under the ground */
function checkBody(r: Ragdoll, world: RagdollWorld, when: string): void {
  LINKS.forEach(([a, b], i) => {
    const p = at(r, a), q = at(r, b);
    const length = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    expect(Math.abs(length / r.rest[i] - 1) < 0.05, `${when}: ${a}-${b} is ${length.toFixed(3)} m, should be ${r.rest[i].toFixed(3)}`);
  });
  r.points.forEach((p, i) => {
    expect(Number.isFinite(p.x + p.y + p.z), `${when}: ${JOINTS[i]} is not a number`);
    const g = world.groundAt(p.x, p.z, p.y);
    expect(g.isWater || p.y > g.y - 0.05, `${when}: ${JOINTS[i]} is ${(g.y - p.y).toFixed(2)} m under the ground`);
  });
}

/** Steps until it sleeps (or the time is up), checking the body on every tick. Returns the seconds it took. */
function settle(r: Ragdoll, world: RagdollWorld, maxSec: number, label: string, each?: () => void): number {
  let t = 0;
  for (; t < maxSec * 60 && !r.asleep; t++) {
    stepRagdoll(r, world, DT);
    checkBody(r, world, `${label}, tick ${t}`);
    each?.();
  }
  return t / 60;
}

function thrown(pos: Vec3, yaw: number, vel: Vec3): Ragdoll {
  return makeRagdoll(standingPoints(pos, yaw, 1), vel);
}

export const civilianScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'civilians: a ragdoll falls, settles lying down and repeats exactly',
    run: () => {
      const once = () => {
        const r = thrown({ x: 0, y: 0, z: 0 }, 0.4, { x: 0, y: 1, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.5, z: 0 }, { x: 8, y: 0, z: 1 }, 0.5);
        const sec = settle(r, flat(), 6, 'thrown at 8 m/s');
        return { r, sec };
      };
      const a = once();
      expect(a.r.asleep, 'the body should come to rest within 6 s');
      expect(at(a.r, 'head').y < 0.5 && hipCentre(a.r).y < 0.5, `it should end up lying down (head ${at(a.r, 'head').y.toFixed(2)} m, hips ${hipCentre(a.r).y.toFixed(2)} m)`);
      const slid = Math.hypot(hipCentre(a.r).x, hipCentre(a.r).z);
      expect(slid > 1 && slid < 12, `an 8 m/s hit should throw someone a few metres, not ${slid.toFixed(1)}`);
      expect(JSON.stringify(a.r.points) === JSON.stringify(once().r.points), 'the same hit should play out the same way twice');
      pushRagdoll(a.r, hipCentre(a.r), { x: 0, y: 0, z: 4 }, 0.5);
      expect(!a.r.asleep, 'a new push should wake it');
    },
  },
  {
    name: 'civilians: a ragdoll stays on its side of walls and drapes over kerbs',
    run: () => {
      const wall = { id: 'wall', minX: 3, maxX: 3.3, minY: 0, maxY: 6, minZ: -20, maxZ: 20 };
      for (const yaw of [0, 1.1, 2.6, 4.4]) {
        const world = flat({ boxes: [wall] });
        const r = thrown({ x: 0, y: 0, z: 0 }, yaw, { x: 15, y: 2, z: 1 });
        let reached = -Infinity;
        settle(r, world, 10, `wall, facing ${yaw}`, () => {
          for (const [i, p] of r.points.entries()) {
            reached = Math.max(reached, p.x);
            expect(p.x < wall.minX, `${JOINTS[i]} went into the wall (x ${p.x.toFixed(2)})`);
          }
        });
        expect(reached > wall.minX - 0.3, 'it should have reached the wall');
        expect(r.asleep, 'it should settle by the wall');
      }
      const kerb = flat({ groundAt: (x) => ({ y: x > 2 ? 0.08 : 0, isWater: false }) });
      const r = thrown({ x: 0, y: 0, z: 0 }, 0, { x: 5, y: 0, z: 0 });
      let top = 0;
      settle(r, kerb, 8, 'kerb', () => { top = Math.max(top, at(r, 'head').y); });
      expect(r.asleep && top < 1.9, `a kerb should not launch the body (head reached ${top.toFixed(2)} m)`);
    },
  },
  {
    name: 'civilians: a ragdoll lands on ramps and floats then sinks in the water',
    run: (h) => {
      const world = cityWorld(h), city = h.sim.city;
      const ramp = city.ramps.find((r) => r.id === 'ramp_garage_1')!;
      const onRamp = thrown({ x: ramp.x, y: querySupportSurface(city, ramp.x, ramp.z, 2.5).y, z: ramp.z }, 0, { x: 0, y: 1, z: -3 });
      settle(onRamp, world, 10, 'ramp');
      expect(onRamp.asleep, 'it should settle on the ramp or at its foot');
      let spot: Vec3 | null = null;
      for (let x = -city.worldHalfX + 20; x < city.worldHalfX - 20 && !spot; x += 10) for (let z = -300; z < 300 && !spot; z += 10) {
        const open = [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dz]) => querySupportSurface(city, x + dx, z + dz, city.waterY).isWater);
        if (open) spot = { x, y: city.waterY + 1, z };
      }
      expect(spot, 'the map should have open water');
      const wet = thrown(spot, 0, { x: 2, y: 0, z: 0 });
      let floated = false;
      for (let t = 0; t < 10 * 60 && !wet.asleep; t++) {
        stepRagdoll(wet, world, DT);
        if (t === 90) floated = hipCentre(wet).y > city.waterY - 0.6;
      }
      expect(wet.inWater, 'it should know it is in the water');
      expect(floated, 'it should float at first');
      expect(wet.asleep && hipCentre(wet).y < city.waterY - 0.8, `then sink out of sight (hips ${(city.waterY - hipCentre(wet).y).toFixed(2)} m down)`);
    },
  },
  {
    name: 'civilians: a car pinning a ragdoll to a wall cannot push it through',
    run: () => {
      const wall = { id: 'wall', minX: 4, maxX: 4.3, minY: 0, maxY: 6, minZ: -20, maxZ: 20 };
      const car: CarBody = { pos: { x: -1, y: 0, z: 0 }, vel: { x: 3, y: 0, z: 0 }, yaw: Math.PI / 2, width: 1.9, length: 4.4, height: 1.4, mass: 1300 };
      const world = flat({ boxes: [wall], cars: [car] });
      const r = thrown({ x: 3.2, y: 0, z: 0 }, 0, { x: 0, y: 0, z: 0 });
      for (let t = 0; t < 4 * 60; t++) {
        const nose = car.pos.x + car.length / 2;
        if (nose + 3 * DT > wall.minX - 0.3) car.vel.x = 0;
        car.pos.x += car.vel.x * DT;
        stepRagdoll(r, world, DT);
        checkBody(r, world, `pinned, tick ${t}`);
        for (const [i, p] of r.points.entries()) expect(p.x < wall.minX, `${JOINTS[i]} was squeezed into the wall (x ${p.x.toFixed(2)})`);
      }
      expect(car.vel.x === 0, 'the car should have reached the wall');
    },
  },
  {
    name: 'civilians: knees and elbows never bend backwards',
    run: () => {
      for (const yaw of [0, 1.6, 3.1, 4.7]) {
        const r = thrown({ x: 0, y: 0, z: 0 }, yaw, { x: 0, y: 1, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.5, z: 0 }, { x: 12, y: 1, z: 0 }, 0.5);
        settle(r, flat(), 10, `tumble ${yaw}`, () => {
          const f = torsoForward(r);
          const bend = (a: Joint, mid: Joint, b: Joint) => {
            const p = at(r, a), m = at(r, mid), q = at(r, b);
            return (m.x - (p.x + q.x) / 2) * f.x + (m.y - (p.y + q.y) / 2) * f.y + (m.z - (p.z + q.z) / 2) * f.z;
          };
          for (const s of ['L', 'R'] as const) {
            const knee = bend(`hip${s}`, `knee${s}`, `foot${s}`), elbow = bend(`shoulder${s}`, `elbow${s}`, `hand${s}`);
            expect(knee >= -0.03, `knee ${s} bent ${(-knee).toFixed(3)} m backwards`);
            expect(elbow <= 0.03, `elbow ${s} bent ${elbow.toFixed(3)} m backwards`);
          }
        });
      }
    },
  },
];

import { readFileSync } from 'node:fs';
import { CIVILIAN_TUNING, vehicleDamage } from '../data/civilianConfig';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import type { Vec3, VehicleState } from '../data/types';
import { createPopulation, type CivilianHit, type Pedestrian, type PedestrianPopulation } from '../sim/pedestrians';
import { gridProvider, type Bake, type NavProvider } from '../sim/pedestrianNav';
import { navFile } from './bakeNav';
import { querySupportSurface, structuresNear } from '../sim/math';
import type { CarBody } from '../sim/propCollision';
import { hipCentre, JOINTS, LINKS, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, torsoForward, type Joint, type Ragdoll, type RagdollWorld } from '../sim/ragdoll';
import * as THREE from 'three';
import { CivilianSounds } from '../audio/civilianSounds';
import { PedestrianMeshes } from '../render/pedestrianMeshes';
import { TrafficFleet } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';

/** Civilian physics scenarios (#335): ragdolls, injuries, recovery and replacements. Run with the rest in scenarios.ts. */

const DT = 1 / 60;
const UPPER_JOINTS = ['head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR'] as const;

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

/** A point a metre above water with no shore within 8 m */
function openWater(h: AgentHarness): Vec3 {
  const city = h.sim.city;
  for (let x = -city.worldHalfX + 20; x < city.worldHalfX - 20; x += 10) for (let z = -300; z < 300; z += 10) {
    if ([[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dz]) => querySupportSurface(city, x + dx, z + dz, city.waterY).isWater)) return { x, y: city.waterY + 1, z };
  }
  throw new Error('the map should have open water');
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

interface Town { pop: PedestrianPopulation; nav: NavProvider; world: RagdollWorld }

/** The usual 50 people in the real city, with everyone near the first one */
function town(h: AgentHarness): Town {
  const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
  return { pop: createPopulation(data, pedestrianCrossings(h.sim.city)), nav: gridProvider(data), world: cityWorld(h) };
}

const hitOn = (p: Pedestrian, over: Partial<CivilianHit> = {}): CivilianHit => ({
  sourceId: 'car', byPlayer: true, point: { x: p.pos.x, y: p.pos.y + 0.5, z: p.pos.z }, dv: { x: 4, y: 0.5, z: 0 }, damage: 75, knockdown: true, ...over, // synthetic fixture
});

/** Steps the town with a player beside `watch` until `done`, returning the seconds taken (or fails) */
function until(t: Town, watch: () => Vec3, done: () => boolean, maxSec: number, what: string, each?: () => void): number {
  for (let tick = 0; tick < maxSec * 60; tick++) {
    if (done()) return tick / 60;
    t.pop.step(DT, [watch()], [], [], t.world);
    each?.();
  }
  expect(done(), `${what} within ${maxSec} s`);
  return maxSec;
}

/** Twelve people standing on the pavement around `p`, a metre or more apart */
function crowd(t: Town, p: Pedestrian): Pedestrian[] {
  const spots: Vec3[] = [];
  for (let d = 1; spots.length < 12 && d < 40; d++) for (let i = 0; i < 16 && spots.length < 12; i++) {
    const spot = t.nav.nearestWalkable({ x: p.pos.x + d * Math.sin(i), y: p.pos.y, z: p.pos.z + d * Math.cos(i) }, 0.5);
    if (spot && t.nav.crossingAt(spot.x, spot.z) === null && spots.every((q) => Math.hypot(q.x - spot.x, q.z - spot.z) > 1)) spots.push(spot);
  }
  expect(spots.length === 12, 'there should be pavement for twelve');
  const people = t.pop.people.slice(0, 12);
  people.forEach((q, i) => t.pop.place(q.id, spots[i], 5));
  return people;
}

/** Someone out walking on a long trip */
function walker(t: Town, skip = -1): Pedestrian {
  const first = t.pop.people[0];
  const ready = () => t.pop.people.find((p) => p.id !== skip && p.near && p.state === 'walking' && p.speed > 0.5 && t.nav.crossingAt(p.pos.x, p.pos.z) === null);
  until(t, () => first.pos, () => Boolean(ready()), 30, 'someone should be out walking');
  return ready()!;
}

/** The player's car pointed at a civilian standing `gap` metres ahead on a straight road, with the 50 in town */
function ahead(h: AgentHarness, gap: number, across = 0): { car: VehicleState; person: Pedestrian } {
  const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
  h.sim.population = createPopulation(data, pedestrianCrossings(h.sim.city));
  const road = h.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
  const car = h.sim.getLocalVehicle()!;
  h.cheatTeleport(road.x + 4, road.z, 0, 0);
  car.yaw = 0;
  const id = h.cheatPlaceCivilian(car.pos.x + across, car.pos.z + gap);
  const person = h.sim.population.people.find((q) => q.id === id)!;
  expect(person, 'a civilian should be standing ahead');
  return { car, person };
}

/** The direction of open road beside someone on the pavement */
function roadside(t: Town, p: Pedestrian): { x: number; z: number } {
  const road = [...Array(16).keys()].map((i) => (i * Math.PI) / 8).map((a) => ({ x: Math.sin(a), z: Math.cos(a) }))
    .find((d) => [3, 4, 5].every((m) => !t.nav.isWalkable(p.pos.x + d.x * m, p.pos.z + d.z * m)));
  expect(road, 'there should be open road beside the sidewalk');
  return road;
}

export const civilianScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'civilians: a ragdoll falls, settles lying down and repeats exactly',
    run: () => {
      const once = () => {
        const r = thrown({ x: 0, y: 0, z: 0 }, 0.4, { x: 0, y: 1, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.5, z: 0 }, { x: 8, y: 0, z: 1 }, 0.5); // synthetic fixture
        const sec = settle(r, flat(), 6, 'thrown at 8 m/s');
        return { r, sec };
      };
      const a = once();
      expect(a.r.asleep, 'the body should come to rest within 6 s');
      expect(at(a.r, 'head').y < 0.5 && hipCentre(a.r).y < 0.5, `it should end up lying down (head ${at(a.r, 'head').y.toFixed(2)} m, hips ${hipCentre(a.r).y.toFixed(2)} m)`);
      const slid = Math.hypot(hipCentre(a.r).x, hipCentre(a.r).z);
      expect(slid > 1 && slid < 12, `an 8 m/s hit should throw someone a few metres, not ${slid.toFixed(1)}`);
      expect(JSON.stringify(a.r.points) === JSON.stringify(once().r.points), 'the same hit should play out the same way twice');
      pushRagdoll(a.r, hipCentre(a.r), { x: 0, y: 0, z: 4 }, 0.5); // synthetic fixture
      expect(!a.r.asleep, 'a new push should wake it');
    },
  },
  {
    name: 'civilians: a ragdoll stays on its side of walls and drapes over kerbs',
    run: () => {
      const wall = { id: 'wall', minX: 3, maxX: 3.3, minY: 0, maxY: 6, minZ: -20, maxZ: 20 };
      for (const yaw of [0, 1.1, 2.6, 4.4]) {
        const world = flat({ boxes: [wall] });
        const r = thrown({ x: 0, y: 0, z: 0 }, yaw, { x: 15, y: 2, z: 1 }); // synthetic fixture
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
      const r = thrown({ x: 0, y: 0, z: 0 }, 0, { x: 5, y: 0, z: 0 }); // synthetic fixture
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
      const onRamp = thrown({ x: ramp.x, y: querySupportSurface(city, ramp.x, ramp.z, 2.5).y, z: ramp.z }, 0, { x: 0, y: 1, z: -3 }); // synthetic fixture
      settle(onRamp, world, 10, 'ramp');
      expect(onRamp.asleep, 'it should settle on the ramp or at its foot');
      const spot = openWater(h);
      const wet = thrown(spot, 0, { x: 2, y: 0, z: 0 }); // synthetic fixture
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
      const car: CarBody = { pos: { x: -1, y: 0, z: 0 }, vel: { x: 3, y: 0, z: 0 }, yaw: Math.PI / 2, width: 1.9, length: 4.4, height: 1.4, mass: 1300 }; // synthetic fixture
      const world = flat({ boxes: [wall], cars: [car] });
      const r = thrown({ x: 3.2, y: 0, z: 0 }, 0, { x: 0, y: 0, z: 0 }); // synthetic fixture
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
    name: 'civilians: elbows never bend backwards',
    run: () => {
      for (const yaw of [0, 1.6, 3.1, 4.7]) {
        const r = thrown({ x: 0, y: 0, z: 0 }, yaw, { x: 0, y: 1, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.5, z: 0 }, { x: 12, y: 1, z: 0 }, 0.5); // synthetic fixture
        settle(r, flat(), 10, `tumble ${yaw}`, () => {
          const f = torsoForward(r);
          const bend = (a: Joint, mid: Joint, b: Joint) => {
            const p = at(r, a), m = at(r, mid), q = at(r, b);
            return (m.x - (p.x + q.x) / 2) * f.x + (m.y - (p.y + q.y) / 2) * f.y + (m.z - (p.z + q.z) / 2) * f.z;
          };
          for (const s of ['L', 'R'] as const) {
            const elbow = bend(`shoulder${s}`, `elbow${s}`, `hand${s}`);
            expect(elbow <= 0.03, `elbow ${s} bent ${elbow.toFixed(3)} m backwards`);
          }
        });
      }
    },
  },
  {
    name: 'civilians: hips never fold a leg up to the head or far behind the back',
    run: () => {
      for (const speed of [8, 16, 22]) for (let k = 0; k < 8; k++) {
        const r = thrown({ x: 0, y: 0, z: 0 }, (k * Math.PI) / 4, { x: 0, y: 0, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.55, z: 0 }, { x: 0, y: 2, z: speed }, 0.5); // synthetic fixture
        settle(r, flat(), 10, `${speed} m/s, way ${k}`, () => {
          const f = torsoForward(r), hips = hipCentre(r), neck = at(r, 'neck');
          const up = new THREE.Vector3(neck.x - hips.x, neck.y - hips.y, neck.z - hips.z).normalize();
          for (const s of ['L', 'R'] as const) {
            const hip = at(r, `hip${s}`), knee = at(r, `knee${s}`), foot = at(r, `foot${s}`);
            const thigh = new THREE.Vector3(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z).normalize();
            const fold = 180 - THREE.MathUtils.radToDeg(thigh.angleTo(up));
            expect(fold < 125, `${speed} m/s, way ${k}: thigh ${s} folded ${fold.toFixed(0)} degrees`);
            expect(thigh.dot(new THREE.Vector3(f.x, f.y, f.z)) > -0.6, `${speed} m/s, way ${k}: thigh ${s} bent behind the back`);
            const gap = Math.hypot(foot.x - neck.x, foot.y - neck.y, foot.z - neck.z);
            expect(gap > 0.4, `${speed} m/s, way ${k}: foot ${s} is ${gap.toFixed(2)} m from the neck`);
          }
        });
      }
    },
  },
  {
    // knees were once judged by the chest's facing, which says nothing once the hip is bent
    name: 'civilians: in any fall shins fold back, thighs stay together and the head stays up',
    run: () => {
      for (const speed of [8, 16, 22]) for (let k = 0; k < 8; k++) {
        const r = thrown({ x: 0, y: 0, z: 0 }, (k * Math.PI) / 4, { x: 0, y: 0, z: 0 });
        pushRagdoll(r, { x: 0, y: 0.55, z: 0 }, { x: 0, y: speed * 0.4, z: speed }, 0.5); // synthetic fixture
        let t = 0;
        const v = (a: Joint, b: Joint) => new THREE.Vector3(at(r, b).x - at(r, a).x, at(r, b).y - at(r, a).y, at(r, b).z - at(r, a).z);
        settle(r, flat(), 10, `${speed} m/s, way ${k}`, () => {
          // once it is tumbling freely no limb may kick out on its own
          const kick = Math.max(...(['kneeL', 'kneeR', 'footL', 'footR'] as const).map((j) => JOINTS.indexOf(j)).map((j) =>
            Math.hypot(r.points[j].x - r.prev[j].x - r.points[9].x + r.prev[9].x, r.points[j].y - r.prev[j].y - r.points[9].y + r.prev[9].y, r.points[j].z - r.prev[j].z - r.points[9].z + r.prev[9].z))) / DT;
          expect(t++ < 60 || kick < 16, `${speed} m/s, way ${k}: a leg kicked out at ${kick.toFixed(0)} m/s`);
          const across = v('shoulderL', 'shoulderR').normalize();
          for (const s of ['L', 'R'] as const) {
            const front = across.clone().cross(v(`hip${s}`, `knee${s}`).normalize());
            const ahead = v(`knee${s}`, `foot${s}`).dot(front);
            expect(ahead < 0.12, `${speed} m/s, way ${k}: shin ${s} bent ${ahead.toFixed(2)} m forwards`);
          }
          for (const s of ['L', 'R'] as const) expect(v(`hip${s}`, `foot${s}`).length() > 0.4, `${speed} m/s, way ${k}: foot ${s} is ${v(`hip${s}`, `foot${s}`).length().toFixed(2)} m from its hip`);
          expect(v('kneeL', 'kneeR').length() < 0.8, `${speed} m/s, way ${k}: knees ${v('kneeL', 'kneeR').length().toFixed(2)} m apart`);
          const nod = THREE.MathUtils.radToDeg(v('chest', 'neck').angleTo(v('neck', 'head')));
          expect(nod < 68, `${speed} m/s, way ${k}: neck bent ${nod.toFixed(0)} degrees`);
        });
      }
    },
  },
  {
    name: 'civilians: someone struck is drawn ahead of the bumper, not inside the car',
    run: (h) => {
      const { car, person } = ahead(h, 8);
      car.vel = { x: 0, y: 0, z: 21 }; // synthetic fixture
      const mesh = new PedestrianMeshes(), eye = new THREE.Vector3(car.pos.x, 2, car.pos.z);
      for (let i = 0, after = 0; i < 120 && after < 8; i++) {
        h.wait(DT);
        mesh.update([person], eye, i * DT);
        if (!person.ragdoll) continue;
        after++;
        const drawn = (mesh as unknown as { poses: Map<number, { drawn: THREE.Vector3[] }> }).poses.get(person.id)!.drawn;
        const lag = Math.max(...['hipL', 'hipR', 'kneeL', 'kneeR', 'footL', 'footR'].map((j) => JOINTS.indexOf(j as Joint)).map((j) => person.ragdoll!.points[j].z - drawn[j].z));
        expect(lag < 0.1, `legs are drawn ${lag.toFixed(2)} m behind where they are, ${after} steps after the hit`);
      }
      mesh.dispose();
    },
  },
  {
    name: 'civilians: a fast hit throws them clear of the ground, and they do not slide forever',
    run: (h) => {
      const { car, person } = ahead(h, 8);
      car.vel = { x: 0, y: 0, z: 21 }; // synthetic fixture
      const from = { ...person.pos };
      let high = 0;
      for (let i = 0; i < 480 && !(person.ragdoll?.asleep); i++) {
        if (person.ragdoll) car.vel.z = Math.max(0, car.vel.z - 9 * DT); // the driver brakes
        h.wait(DT);
        if (person.ragdoll) high = Math.max(high, Math.min(...person.ragdoll.points.map((q) => q.y)) - person.pos.y);
      }
      const far = Math.hypot(person.pos.x - from.x, person.pos.z - from.z);
      expect(high > 0.35, `every part of them should leave the ground, not just ${high.toFixed(2)} m`);
      expect(far > 8 && far < 30, `they ended up ${far.toFixed(1)} m away`);
    },
  },
  {
    name: 'civilians: the drawn body never snaps round, out of a stumble or up off the ground',
    run: (h) => {
      const t = town(h), p = walker(t), mesh = new PedestrianMeshes();
      const drawn = () => (mesh as unknown as { poses: Map<number, { drawn: THREE.Vector3[] }> }).poses.get(p.id)!.drawn.map((q) => q.clone());
      let time = 0, last: THREE.Vector3[] | null = null;
      const J = (j: Joint) => JOINTS.indexOf(j);
      const facing = (q: THREE.Vector3[]) => Math.atan2(q[J('shoulderL')].x - q[J('shoulderR')].x, q[J('shoulderL')].z - q[J('shoulderR')].z);
      /** Steps once; returns how fast the shoulders turn (degrees/s) and how fast a joint moves relative to the hips (m/s) */
      const frame = () => {
        t.pop.step(DT, [p.pos], [], [], t.world);
        mesh.update([p], new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z + 5), time += DT); // synthetic fixture
        const now = drawn(), was = last ?? now;
        last = now;
        const turned = facing(now) - facing(was), hip = J('hipL');
        return { turn: Math.abs(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(turned), Math.cos(turned)))) / DT,
          head: Math.abs(now[0].y - was[0].y) / DT,
          limb: Math.max(...UPPER_JOINTS.map((j) => now[J(j)].clone().sub(now[hip]).distanceTo(was[J(j)].clone().sub(was[hip])))) / DT };
      };
      for (let i = 0; i < 30; i++) frame();
      // put down facing one way: drawn that way at once, so a hit doesn't spin them
      const spot = { x: p.pos.x + 6, y: p.pos.y, z: p.pos.z }; // synthetic fixture
      t.pop.place(p.id, t.nav.nearestWalkable(spot, 8)!, 5);
      for (let i = 0; i < 20; i++) frame();
      const off = facing(last!) - Math.atan2(Math.cos(p.yaw), -Math.sin(p.yaw));
      expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.1, `someone put down is drawn ${THREE.MathUtils.radToDeg(off).toFixed(0)} degrees off the way they face`);
      // a stumble ends by regaining balance, then walking on
      const q = p;
      // walking straight on for a second, not halfway round a corner
      let straight = 0, heading = q.yaw;
      until(t, () => q.pos, () => straight >= 60, 60, 'they should walk on', () => {
        frame();
        straight = q.state === 'walking' && q.speed > 0.5 && Math.abs(q.yaw - heading) < 0.002 ? straight + 1 : 0;
        heading = q.yaw;
      });
      const back = { x: -Math.sin(q.yaw) * 2.6, y: 0, z: -Math.cos(q.yaw) * 2.6 };
      t.pop.hit(q.id, hitOn(q, { damage: 0, knockdown: false, dv: back }));
      let turn = 0, limb = 0;
      for (let i = 0; i < 90; i++) {
        const f = frame();
        if (i < 12) continue; // the jolt itself is sudden
        turn = Math.max(turn, f.turn);
        limb = Math.max(limb, f.limb);
      }
      expect(turn < 260 && limb < 2.6, `after a stumble they turn ${turn.toFixed(0)} degrees/s and move a limb at ${limb.toFixed(2)} m/s`);
      // getting up takes effort
      t.pop.hit(q.id, hitOn(q));
      until(t, () => q.pos, () => q.state === 'gettingUp', 20, 'they should get up', frame);
      let head = 0;
      for (let i = 0; i < 200 && q.state === 'gettingUp'; i++) head = Math.max(head, frame().head);
      expect(head < 1.7, `the head comes up at ${head.toFixed(1)} m/s`);
      mesh.dispose();
    },
  },
  {
    name: 'civilians: damage follows closing speed',
    run: () => {
      expect(vehicleDamage(2.9) === 0, 'a nudge does no damage');
      expect(vehicleDamage(3) === 10 && vehicleDamage(10.5) === 75 && vehicleDamage(18) === 140, `10, 75 and 140 expected, got ${[3, 10.5, 18].map(vehicleDamage)}`);
      expect(vehicleDamage(18.1) === Infinity, 'over 18 m/s kills');
      expect(CIVILIAN_TUNING.health === 150, 'civilians have 150 health');
    },
  },
  {
    name: 'civilians: someone hurt gets up, walks back to a sidewalk and starts a new trip',
    run: (h) => {
      const t = town(h), p = walker(t);
      const road = roadside(t, p);
      expect(t.pop.hit(p.id, hitOn(p, { dv: { x: road.x * 11, y: 1.5, z: road.z * 11 } })) === 'down', 'a 75 damage hit should knock them down');
      const seen: string[] = [p.state];
      let downFor = 0, last = p.pos;
      until(t, () => p.pos, () => p.state === 'walking' || (seen.includes('gettingUp') && t.nav.isWalkable(p.pos.x, p.pos.z) && p.state === 'planning'), 60, 'they should be walking again', () => {
        if (p.state !== seen[seen.length - 1]) seen.push(p.state);
        if (p.state === 'down') downFor += DT;
        if (p.state === 'returning') expect(Math.hypot(p.pos.x - last.x, p.pos.z - last.z) < 0.04, 'they should walk back, not jump');
        last = p.pos;
      });
      expect(seen.slice(0, 4).join() === 'ragdoll,down,gettingUp,returning', `states went ${seen.join()}`);
      expect(downFor > 0.95 && downFor < 3.1, `they lay still for ${downFor.toFixed(1)} s`);
      expect(p.health === 75 && !p.ragdoll, `health ${p.health}`);
      expect(t.nav.isWalkable(p.pos.x, p.pos.z), 'they should be back on a sidewalk');
    },
  },
  {
    name: 'civilians: below half health people limp',
    run: (h) => {
      const paces = [0, 76].map((damage) => {
        const t = town(h), p = walker(t);
        if (damage) expect(t.pop.hit(p.id, hitOn(p, { damage, knockdown: false })) === 'stumbled', 'it should only stumble them');
        until(t, () => p.pos, () => p.state === 'walking', 20, 'they should walk on');
        let top = 0;
        for (let i = 0; i < 240; i++) {
          t.pop.step(DT, [p.pos], [], [], t.world);
          if (t.nav.crossingAt(p.pos.x, p.pos.z) === null) top = Math.max(top, p.speed);
        }
        return top;
      });
      expect(Math.abs(paces[1] / paces[0] - 0.6) < 0.01, `paces ${paces.map((v) => v.toFixed(2))}`);
    },
  },
  {
    name: 'civilians: a stumble does no damage and keeps the trip',
    run: (h) => {
      const t = town(h), p = walker(t);
      // shoved along the pavement: someone knocked off the kerb plans a new way back instead
      const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, z]) => [0.5, 1].every((m) => t.nav.isWalkable(p.pos.x + x * m, p.pos.z + z * m)))!;
      const goal = (p as unknown as { path: Vec3[] }).path.at(-1);
      expect(t.pop.hit(p.id, hitOn(p, { damage: 0, knockdown: false, dv: { x: dx * 1.5, y: 0, z: dz * 1.5 } })) === 'stumbled' && p.state === 'stumbling', 'it should stumble them'); // synthetic fixture
      const sec = until(t, () => p.pos, () => p.state !== 'stumbling', 2, 'the stumble should end');
      expect(sec > 0.5 && sec < 0.7, `it lasted ${sec.toFixed(2)} s`);
      expect(p.health === 150 && !p.ragdoll && (p as unknown as { path: Vec3[] }).path.at(-1) === goal, 'same health and the same trip');
    },
  },
  {
    name: 'civilians: one source hurts a person at most once a second',
    run: (h) => {
      const t = town(h), p = walker(t);
      const health = () => p.health;
      const wait = (sec: number) => { for (let i = 0; i < sec * 60; i++) t.pop.step(DT, [p.pos], [], [], t.world); };
      t.pop.hit(p.id, hitOn(p, { damage: 20 }));
      wait(0.5);
      t.pop.hit(p.id, hitOn(p, { damage: 20 }));
      expect(health() === 130, `the same car again after half a second: health ${p.health}`);
      t.pop.hit(p.id, hitOn(p, { damage: 20, sourceId: 'other' }));
      expect(health() === 110, `another car counts straight away: health ${p.health}`);
      wait(0.6);
      t.pop.hit(p.id, hitOn(p, { damage: 20 }));
      expect(health() === 90, `the first car counts again after a second: health ${p.health}`);
      wait(1.1);
      expect(t.pop.hit(p.id, hitOn(p, { damage: 200 })) === 'killed' && p.state === 'dead' && p.health === 0, 'someone lying down can be killed');
      expect(t.pop.hit(p.id, hitOn(p, { damage: 200, sourceId: 'third' })) === 'down', 'a body is still pushed around');
      expect(t.pop.events.filter((e) => e.type === 'killed').length === 1, 'one death, one event');
    },
  },
  {
    name: 'civilians: people finish getting up after the player leaves',
    run: (h) => {
      const t = town(h), p = walker(t);
      t.pop.hit(p.id, hitOn(p));
      const away = { x: p.pos.x + 400, y: 0, z: p.pos.z };
      until(t, () => away, () => p.state === 'walking', 60, 'they should recover with nobody near');
      expect(!p.near && p.health === 75, 'hurt, and far from everyone');
      const quiet = t.pop.people.find((q) => !q.near && q.id !== p.id)!;
      expect(t.pop.hit(quiet.id, hitOn(quiet)) === 'ignored' && quiet.health === 150, 'nobody far away can be hit');
    },
  },
  {
    name: 'civilians: nobody stands up into a parked car',
    run: (h) => {
      const t = town(h), p = walker(t);
      t.pop.hit(p.id, hitOn(p));
      until(t, () => p.pos, () => p.state === 'down', 12, 'they should land');
      const car: CarBody = { pos: { ...p.pos }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, width: 1.9, length: 4.4, height: 1.4, mass: 1300 };
      t.world.cars = [car];
      for (let i = 0; i < 600; i++) {
        t.pop.step(DT, [p.pos], [], [], t.world);
        expect(p.state === 'down' || p.state === 'ragdoll', `they should wait under the car, not be ${p.state}`);
      }
      t.world.cars = [];
      until(t, () => p.pos, () => p.state === 'gettingUp', 1.2, 'they should get up once it has gone');
    },
  },
  {
    name: 'civilians: someone knocked into the water drowns, and it counts against whoever hit them',
    run: (h) => {
      const t = town(h), p = walker(t);
      t.pop.place(p.id, openWater(h), 10);
      expect(t.pop.hit(p.id, hitOn(p, { damage: 20 })) === 'down' && p.health === 130, 'the hit alone should not kill');
      until(t, () => p.pos, () => p.state === 'dead', 15, 'they should drown');
      const deaths = t.pop.events.filter((e) => e.type === 'killed');
      expect(deaths.length === 1 && deaths[0].id === p.id && deaths[0].byPlayer, 'one death, credited to the player');
    },
  },
  {
    name: 'civilians: a body stays a minute, goes unseen, and a new person walks in from out of sight',
    run: (h) => {
      const t = town(h), p = walker(t), id = p.id, spot = { ...p.pos };
      expect(t.pop.hit(id, hitOn(p, { damage: 999 })) === 'killed', 'the hit should kill');
      let now = 0;
      // after 10 s the player is round a corner: the body is hidden, the rest of the neighbourhood is not
      const seen = (q: Vec3) => { const d = Math.hypot(q.x - spot.x, q.z - spot.z); return d < 200 && (now < 10 || d > 15); };
      const there = () => t.pop.people.some((q) => q.id === id);
      const before = new Set(t.pop.people.map((q) => q.id));
      for (let tick = 0; tick < 62 * 60 && there(); tick++) {
        now = tick / 60;
        t.pop.step(DT, [spot], [], [], t.world, seen);
        expect(t.pop.people.length === 50, 'there are always 50 people');
      }
      expect(!there() && now > 59.9, `the body should go between 60 and 62 s, not at ${now.toFixed(1)}`);
      const fresh = t.pop.people.filter((q) => !before.has(q.id));
      expect(fresh.length === 1 && fresh[0].health === 150 && fresh[0].state === 'idle', 'one new, healthy person should take their place');
      expect(!seen(fresh[0].pos) && t.nav.isWalkable(fresh[0].pos.x, fresh[0].pos.z), 'on a sidewalk nobody can see');
      const start = { ...fresh[0].pos };
      until(t, () => start, () => Math.hypot(fresh[0].pos.x - start.x, fresh[0].pos.z - start.z) > 3, 30, 'the new person should set off');
    },
  },
  {
    name: 'civilians: a body in plain sight fades after three minutes',
    run: (h) => {
      const t = town(h), p = walker(t), id = p.id, spot = { ...p.pos };
      t.pop.hit(id, hitOn(p, { damage: 999 }));
      const seen = (q: Vec3) => Math.hypot(q.x - spot.x, q.z - spot.z) < 150;
      const run = (sec: number) => { for (let i = 0; i < sec * 60; i++) t.pop.step(DT, [spot], [], [], t.world, seen); };
      run(179);
      expect(p.fade === 1 && t.pop.people.includes(p), 'still there, and solid, just before three minutes');
      run(2);
      expect(p.fade > 0.2 && p.fade < 0.8, `half gone at 181 s (fade ${p.fade.toFixed(2)})`);
      run(2);
      expect(!t.pop.people.some((q) => q.id === id) && t.pop.people.length === 50, 'replaced at 183 s');
    },
  },
  {
    name: 'civilians: a crowd of twelve respects the body and ragdoll caps',
    run: (h) => {
      const awake = (t: Town) => t.pop.people.filter((q) => q.ragdoll && !q.ragdoll.asleep).length;
      const dead = town(h), p = walker(dead), spot = { ...p.pos };
      for (const q of crowd(dead, p)) dead.pop.hit(q.id, hitOn(q, { damage: 999 }));
      const run = (t: Town, sec: number, seen: (q: Vec3) => boolean) => {
        for (let i = 0; i < sec * 60; i++) {
          t.pop.step(DT, [spot], [], [], t.world, seen);
          expect(i < 120 || awake(t) <= 8, `${awake(t)} ragdolls awake after ${(i / 60).toFixed(1)} s`);
        }
      };
      const bodies = () => dead.pop.people.filter((q) => q.state === 'dead').length;
      run(dead, 1, () => true);
      expect(bodies() === 12, 'nobody vanishes in plain sight');
      run(dead, 3, (q) => Math.hypot(q.x - spot.x, q.z - spot.z) < 150 && Math.hypot(q.x - spot.x, q.z - spot.z) > 60);
      expect(bodies() === 8, `eight bodies at most once the rest can go unseen, not ${bodies()}`);
      const hurt = town(h), who = walker(hurt);
      Object.assign(spot, who.pos);
      const people = crowd(hurt, who);
      for (const q of people) expect(hurt.pop.hit(q.id, hitOn(q)) === 'down', 'all twelve should go down');
      const recovered = new Set<number>();
      for (let i = 0; i < 90 * 60 && recovered.size < 12; i++) {
        hurt.pop.step(DT, [spot], [], [], hurt.world, () => true);
        for (const q of people) if (q.state === 'walking') recovered.add(q.id);
      }
      expect(recovered.size === 12, `${recovered.size} of 12 were walking again within 90 s; the rest: ${people.filter((q) => !recovered.has(q.id)).map((q) => q.state).join()}`);
    },
  },
  {
    name: 'civilians: a car nosing into a wall crushes nobody through it',
    run: () => {
      // the game's cars collide as circles, so a nose really does end up inside the wall
      for (const past of [-0.1, 0, 0.7]) for (const speed of [4, 8, 14]) for (const yaw of [0, 1.6, 3.1, 4.7]) {
        const wall = { id: 'wall', minX: 4, maxX: 4.3, minY: 0, maxY: 6, minZ: -20, maxZ: 20 };
        const car: CarBody = { pos: { x: 0.2, y: 0, z: 0 }, vel: { x: speed, y: 0, z: 0 }, yaw: Math.PI / 2, width: 1.9, length: 4.4, height: 1.4, mass: 1300 }; // synthetic fixture
        const world = flat({ boxes: [wall], cars: [car] });
        const r = thrown({ x: 2.8, y: 0, z: 0.2 }, yaw, { x: 0, y: 0, z: 0 }); // synthetic fixture
        pushRagdoll(r, { x: 2.6, y: 0.5, z: 0.2 }, { x: speed * 1.1, y: speed * 0.12, z: 0 }, 0.5); // synthetic fixture
        const label = `${speed} m/s, nose ${past} m past the wall, facing ${yaw}`;
        for (let t = 0; t < 8 * 60; t++) {
          const room = wall.minX + past - car.length / 2 - car.pos.x;
          car.vel.x = Math.min(speed, Math.max(0, room / DT));
          car.pos.x += car.vel.x * DT;
          stepRagdoll(r, world, DT);
          LINKS.forEach(([a, b], i) => {
            const m = at(r, a), n = at(r, b), k = Math.hypot(m.x - n.x, m.y - n.y, m.z - n.z) / r.rest[i];
            expect(k > 0.85 && k < 1.15, `${label}: ${a}-${b} is ${Math.round(k * 100)}% of its length at tick ${t}`);
          });
          for (const [i, q] of r.points.entries()) expect(q.x < wall.minX + 0.05, `${label}: ${JOINTS[i]} went into the wall`);
        }
        const rest = hipCentre(r);
        expect(Math.hypot(rest.x - wall.minX, rest.z) < 5, `${label}: flung ${Math.hypot(rest.x - wall.minX, rest.z).toFixed(1)} m`);
        expect(r.asleep, `${label}: it should come to rest`);
      }
    },
  },
  {
    name: 'civilians: a car pinning someone to a wall never launches them',
    run: () => {
      const wall = { id: 'wall', minX: -20, maxX: 20, minY: 0, maxY: 6, minZ: 0, maxZ: 0.6 };
      for (const speed of [6, 12, 20]) for (let k = 0; k < 30; k++) {
        const z = -0.4 - k * 0.04, label = `${speed} m/s, ${(-z).toFixed(2)} m from the wall`;
        const r = thrown({ x: ((k % 7) - 3) * 0.2, y: 0, z }, k * 0.9, { x: 0, y: 0, z: 0 });
        pushRagdoll(r, { x: hipCentre(r).x, y: 0.55, z }, { x: 0, y: Math.min(2.5, speed * 0.12), z: speed * 1.1 }, 0.5);
        const car: CarBody = { pos: { x: 0, y: 0, z: z - 2.3 }, vel: { x: 0, y: 0, z: speed }, yaw: 0, width: 1.88, length: 4.35, height: 1.44, mass: 1700 };
        const world = flat({ boxes: [wall], cars: [car] });
        for (let t = 0; t < 240; t++) {
          car.pos.z += car.vel.z * DT;
          // the game stops a car only once its nose is this far into the wall
          if (car.pos.z > -1.6) { car.pos.z = -1.6; car.vel.z = 0; } // synthetic fixture
          stepRagdoll(r, world, DT);
          const hips = hipCentre(r).y;
          expect(hips < 2.4, `${label}: hips ${hips.toFixed(1)} m up`);
          LINKS.forEach(([a, b], i) => {
            const m = at(r, a), n = at(r, b), part = Math.hypot(m.x - n.x, m.y - n.y, m.z - n.z) / r.rest[i];
            expect(part < 1.25, `${label}: ${a}-${b} is ${Math.round(part * 100)}% of its length`);
          });
        }
      }
    },
  },
  {
    name: 'civilians: people find a way back to the pavement round a parked car',
    run: (h) => {
      // the second person out walking: the first is on a strip of pavement as narrow as the car, where nobody finds a way yet
      const t = town(h), p = walker(t, walker(t).id);
      const road = roadside(t, p);
      t.pop.place(p.id, { x: p.pos.x + road.x * 6, y: 0, z: p.pos.z + road.z * 6 }, 10);
      t.pop.hit(p.id, hitOn(p, { dv: { x: road.x, y: 1, z: road.z } }));
      until(t, () => p.pos, () => p.state === 'returning' && Boolean((p as unknown as { way?: Vec3 }).way), 20, 'they should set off back');
      const way = (p as unknown as { way: Vec3 }).way, left = Math.hypot(way.x - p.pos.x, way.z - p.pos.z);
      expect(left > 1, `the test needs them out in the road (${left.toFixed(1)} m)`);
      const car = { pos: { ...way }, vel: { x: 0, y: 0, z: 0 }, radius: Math.max(1.2, left - 0.3) };
      const player = { ...p.pos };
      let on = false;
      for (let i = 0; i < 40 * 60 && !on; i++) {
        t.pop.step(DT, [player], [], [car], t.world);
        on = p.state === 'planning' || p.state === 'walking';
      }
      expect(on, `they should have gone round the car, not stay ${p.state} in the road`);
    },
  },
  {
    name: 'civilians: someone who cannot get up fades like a body, and beside a crate they find room to stand',
    run: (h) => {
      const t = town(h), p = walker(t), id = p.id, spot = { ...p.pos };
      t.pop.hit(id, hitOn(p));
      until(t, () => spot, () => p.state === 'down', 12, 'they should land');
      const box = (half: number) => ({ id: 'crate', minX: p.pos.x - half, maxX: p.pos.x + half, minY: -1, maxY: p.pos.y + 2, minZ: p.pos.z - half, maxZ: p.pos.z + half });
      t.world.boxes = [...t.world.boxes, box(6)];
      const run = (sec: number) => { for (let i = 0; i < sec * 60; i++) t.pop.step(DT, [spot], [], [], t.world, () => true); };
      run(100);
      expect(t.pop.people.includes(p) && p.fade === 1, 'still there while there is hope');
      t.pop.step(DT, [spot], [], [], t.world, (q) => Math.hypot(q.x - spot.x, q.z - spot.z) < 100);
      for (let i = 0; i < 90 * 60 && t.pop.people.includes(p); i++) t.pop.step(DT, [spot], [], [], t.world, (q) => Math.hypot(q.x - spot.x, q.z - spot.z) < 100);
      expect(!t.pop.people.includes(p), 'after three minutes in plain sight they should be replaced');
      const t2 = town(h), q = walker(t2);
      t2.pop.hit(q.id, hitOn(q));
      until(t2, () => q.pos, () => q.state === 'down', 12, 'they should land');
      t2.world.boxes = [...t2.world.boxes, { id: 'crate', minX: q.pos.x - 0.3, maxX: q.pos.x + 0.3, minY: -1, maxY: q.pos.y + 1, minZ: q.pos.z - 0.3, maxZ: q.pos.z + 0.3 }];
      until(t2, () => q.pos, () => q.state === 'walking', 60, 'they should step clear of a small crate');
    },
  },
  {
    name: 'civilians: a body on a car falls when the car drives away',
    run: () => {
      const car: CarBody = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, width: 1.9, length: 4.4, height: 1.4, mass: 1300 };
      const world = flat({ cars: [car] });
      const r = makeRagdoll(standingPoints({ x: 0, y: 1.5, z: 0 }, 0, 1), { x: 0, y: 0, z: 1 });
      for (let t = 0; t < 12 * 60 && !r.asleep; t++) stepRagdoll(r, world, DT);
      expect(r.asleep && hipCentre(r).y > 1, `it should lie on the roof (hips ${hipCentre(r).y.toFixed(2)} m)`);
      for (let t = 0; t < 5 * 60; t++) {
        car.vel.z = Math.min(20, car.vel.z + 5 * DT);
        car.pos.z += car.vel.z * DT;
        stepRagdoll(r, world, DT);
      }
      expect(hipCentre(r).y < 0.5, `it should have come down, not hang at ${hipCentre(r).y.toFixed(2)} m`);
    },
  },
  {
    name: 'civilians: a nudge while getting up never snaps them flat',
    run: (h) => {
      const t = town(h), p = walker(t);
      t.pop.hit(p.id, hitOn(p));
      until(t, () => p.pos, () => p.rise > 0.9, 20, 'they should be nearly up');
      const nudge = { damage: 0, knockdown: false, dv: { x: 1, y: 0, z: 0 } };
      expect(t.pop.hit(p.id, hitOn(p, nudge)) === 'stumbled' && !p.ragdoll, 'nearly up, a nudge is a stumble');
      until(t, () => p.pos, () => p.state === 'walking', 60, 'and they carry on');
      t.pop.hit(p.id, hitOn(p, { sourceId: 'second', damage: 10 }));
      until(t, () => p.pos, () => p.rise > 0.9, 20, 'up again');
      expect(t.pop.hit(p.id, hitOn(p, { sourceId: 'third', damage: 10 })) === 'down', 'a real hit still floors them');
      expect(p.ragdoll!.points[0].y > p.pos.y + 1.2, `falling from standing, not from the ground (head ${(p.ragdoll!.points[0].y - p.pos.y).toFixed(2)} m)`);
    },
  },
  {
    name: 'civilians: a death counts against the last one to push them',
    run: (h) => {
      const t = town(h), p = walker(t);
      t.pop.place(p.id, openWater(h), 10);
      t.pop.hit(p.id, hitOn(p, { damage: 0 }));
      until(t, () => p.pos, () => p.state === 'dead', 15, 'they should drown');
      expect(t.pop.events.find((e) => e.type === 'killed')!.byPlayer, 'a harmless push into the water is still on the player');
    },
  },
  {
    name: 'civilians: a 10 m/s hit hurts, a 20 m/s hit kills and adds one Heat',
    run: (h) => {
      const hit = (speed: number, masked = false) => {
        const { car, person } = ahead(h, 8);
        h.cheatHeat(0);
        h.sim.career.exposure = 0;
        h.sim.getLocalAgent().masked = masked;
        car.vel = { x: 0, y: 0, z: speed };
        let before = speed, after = speed;
        for (let i = 0; i < 120 && person.health === 150; i++) {
          before = car.vel.z;
          h.wait(DT);
          after = car.vel.z;
        }
        h.wait(0.2);
        return { person, before, after };
      };
      const heat = () => h.sim.career.heat, exposure = () => h.sim.career.exposure;
      const hurt = hit(10);
      expect(hurt.person.state === 'ragdoll' && Math.abs(150 - hurt.person.health - vehicleDamage(hurt.before)) < 8, `at ${hurt.before.toFixed(1)} m/s: ${hurt.person.state}, health ${hurt.person.health}`);
      expect(heat() === 0, 'hurting someone adds no Heat');
      const dead = hit(21);
      expect(dead.before > 18, `the car should still be fast (${dead.before.toFixed(1)})`);
      expect(dead.person.state === 'dead', `over 18 m/s kills, not ${dead.person.state}`);
      expect(heat() === 1 && exposure() === 0, `Heat ${h.sim.career.heat}, Exposure ${h.sim.career.exposure}`);
      const lost = 1 - dead.after / dead.before;
      expect(lost > 0.02 && lost < 0.1, `the car should lose 2-10% of its speed, not ${(lost * 100).toFixed(1)}%`);
      hit(21, true);
      expect(heat() === 1 && exposure() === 0, 'masked driving still incurs full Heat');
    },
  },
  {
    name: 'civilians: brushing past or nudging someone does no damage',
    run: (h) => {
      const brush = ahead(h, 8, 1.15);
      brush.car.vel = { x: 0, y: 0, z: 15 }; // synthetic fixture
      const states = new Set<string>();
      for (let i = 0; i < 60; i++) { h.wait(DT); states.add(brush.person.state); }
      expect(states.has('stumbling') && !states.has('ragdoll') && brush.person.health === 150, `a side brush: ${[...states].join()}, health ${brush.person.health}`);
      const nudge = ahead(h, 3.5);
      const from = nudge.person.pos.z;
      states.clear();
      for (let i = 0; i < 120; i++) { nudge.car.vel = { x: 0, y: 0, z: 2 }; h.wait(DT); states.add(nudge.person.state); } // synthetic fixture
      expect(states.has('stumbling') && !states.has('ragdoll') && nudge.person.health === 150, `a nudge: ${[...states].join()}`);
      const nose = nudge.car.pos.z + VEHICLE_ARCHETYPES[nudge.car.archetype].length / 2;
      expect(nudge.person.pos.z > from + 0.5 && (nudge.person.pos.z > nose - 0.2 || Math.abs(nudge.person.pos.x - nudge.car.pos.x) > 0.8), 'the car should push them along, not pass through');
    },
  },
  {
    name: 'civilians: grinding on someone counts once a second and one Heat',
    run: (h) => {
      const { car, person } = ahead(h, 5);
      h.cheatHeat(0);
      let blows = 0, health = person.health;
      for (let i = 0; i < 240; i++) {
        // back and forth over the same person, always moving
        car.vel = { x: 0, y: 0, z: person.pos.z > car.pos.z ? 8 : -8 }; // synthetic fixture
        h.wait(DT);
        if (person.health < health) blows++;
        health = person.health;
      }
      expect(blows >= 1 && blows <= 5, `${blows} damaging hits in 4 s`);
      expect(h.sim.career.heat <= 1, `Heat ${h.sim.career.heat}`);
      expect(person.ragdoll!.points.every((q) => Number.isFinite(q.x) && q.y > -0.1 && q.y < 6), 'the body should stay near the ground');
    },
  },
  {
    name: 'civilians: one pass of a car is one hit, however long it pushes',
    run: (h) => {
      for (const speed of [13, 15, 17]) for (const across of [-0.6, 0, 0.5]) {
        const { car, person } = ahead(h, 8, across);
        let blows = 0, health = person.health;
        for (let i = 0; i < 4 * 60; i++) {
          car.vel = { x: 0, y: 0, z: speed }; // synthetic fixture
          car.yaw = 0;
          h.wait(DT);
          if (person.health < health) blows++;
          health = person.health;
        }
        expect(blows === 1 && person.health > 0, `${speed} m/s, ${across} m across: ${blows} hits, ${person.health.toFixed(0)} health left`);
      }
    },
  },
  {
    name: 'civilians: only cars a player set moving hurt anyone',
    run: (h) => {
      const { car, person } = ahead(h, 8);
      const cruiser = h.sim.vehicles.find((v) => v.archetype === 'police')!;
      car.pos.x += 30;
      for (let i = 0; i < 90; i++) {
        if (i === 0) Object.assign(cruiser.pos, { x: person.pos.x, y: person.pos.y, z: person.pos.z - 8 });
        cruiser.vel = { x: 0, y: 0, z: 12 }; // synthetic fixture
        cruiser.yaw = 0;
        h.wait(DT);
      }
      expect(person.health === 150 && !person.ragdoll, `a patrol car should not run people over (${person.state})`);
      expect(cruiser.pos.z > person.pos.z - 4, 'the test needs the cruiser to reach them');
    },
  },
  {
    name: 'civilians: bailing out of a moving car does not make the kill free',
    run: (h) => {
      const { car, person } = ahead(h, 5); // close: an empty car slows down quickly
      h.cheatHeat(0);
      car.vel = { x: 0, y: 0, z: 30 }; // synthetic fixture
      h.press('enter_exit');
      expect(car.driverId === null, 'the player should be out');
      for (let i = 0; i < 120 && person.state !== 'dead'; i++) h.wait(DT);
      expect(person.state === 'dead', `the empty car should still hit them (${person.state})`);
      expect(h.sim.career.heat === 1, `Heat ${h.sim.career.heat}`);
      // once it has stopped it is nobody's doing
      car.vel = { x: 0, y: 0, z: 0 };
      h.wait(0.5);
      const id = h.cheatPlaceCivilian(car.pos.x, car.pos.z + 8), other = h.sim.population!.people.find((q) => q.id === id)!;
      for (let i = 0; i < 60; i++) { car.vel = { x: 0, y: 0, z: 10 }; h.wait(DT); } // synthetic fixture
      expect(other.health === 150, 'a car nobody is responsible for hurts nobody');
    },
  },
  {
    name: 'civilians: ambient traffic stops for someone lying in the lane',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(h.sim.city);
      const pop = h.sim.population = createPopulation(data, crossings);
      const fleet = h.sim.traffic = new TrafficFleet(data.lanes, crossings, 5);
      const driver = fleet.cars.map((car) => ({ car, left: car.path.length - car.s })).sort((a, b) => b.left - a.left)[0].car;
      const lane = data.lanes[driver.lane], fx = Math.sin(driver.yaw), fz = Math.cos(driver.yaw);
      const spot = { x: driver.pos.x + fx * 25, y: 0, z: driver.pos.z + fz * 25 };
      h.cheatTeleport(spot.x + fz * 14, spot.z - fx * 14);
      const id = h.cheatPlaceCivilian(spot.x, spot.z);
      const person = pop.people.find((q) => q.id === id)!;
      pop.hit(id, { sourceId: 'test', byPlayer: false, point: { ...person.pos, y: 0.5 }, dv: { x: 0, y: 1, z: 0.5 }, damage: 999, knockdown: true });
      let nearest = Infinity;
      for (let i = 0; i < 20 * 60; i++) {
        h.wait(DT);
        nearest = Math.min(nearest, Math.hypot(driver.pos.x - person.pos.x, driver.pos.z - person.pos.z));
      }
      expect(driver.speed < 0.1 && nearest > 2.5 && nearest < 12, `the driver should stop short (${driver.speed.toFixed(1)} m/s, ${nearest.toFixed(1)} m away in lane ${lane.roadId})`);
      pop.place(id, { ...pop.people.find((q) => q.id !== id)!.pos }, 1);
      const at0 = driver.travel;
      h.wait(5);
      expect(driver.travel > at0 + 5, 'and drive on once the road is clear');
    },
  },
  ...[false, true].map(respond => ({
    name: respond ? 'civilians: traffic resumes after police search a crossing (#363)'
      : 'civilians: a body on the pavement beside a crossing does not hold up traffic',
    run: (h: AgentHarness) => {
      // Isolate the original pavement check from responding vehicles in the junction.
      if (!respond) for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(h.sim.city), nav = gridProvider(data);
      const pop = h.sim.population = createPopulation(data, crossings);
      const fleet = new TrafficFleet(data.lanes, crossings, 25); // sets off once a body lies there
      const onPavement = (p: { x: number; z: number }) => nav.isWalkable(p.x, p.z) && nav.crossingAt(p.x, p.z) === null;
      // at a junction, where a car waits for its turn until nobody is crossing
      const ahead = fleet.cars.flatMap((car) => data.lanes[car.lane].stops.filter((s) => s.distance > car.s + 8 && s.distance > car.path.length - 12).map((stop) => ({ car, stop })));
      // the crossing a patrol is closest to, so that an officer comes by and finds the body
      const police = h.sim.agents.filter((a) => a.isPolice && a.alive);
      const beat = ({ stop }: (typeof ahead)[number]) => {
        const { x0, x1, z0, z1 } = crossings[stop.crossing - 1].strip;
        return Math.min(...police.map((a) => Math.hypot(a.pos.x - (x0 + x1) / 2, a.pos.z - (z0 + z1) / 2)));
      };
      if (respond) ahead.sort((a, b) => beat(a) - beat(b));
      const found = ahead.find(({ car, stop }) => {
        const { x0, x1, z0, z1 } = crossings[stop.crossing - 1].strip;
        // traffic takes anyone within 0.4 m of the strip for someone about to cross
        const beside = (p: { x: number; z: number }) => onPavement(p) && p.x > x0 - 0.4 && p.x < x1 + 0.4 && p.z > z0 - 0.4 && p.z < z1 + 0.4;
        const spot = [x0 - 0.2, (x0 + x1) / 2, x1 + 0.2].flatMap((x) => [z0 - 0.2, (z0 + z1) / 2, z1 + 0.2].map((z) => ({ x, z }))).find(beside);
        if (!spot) return false;
        const side = Math.sign((spot.x - car.pos.x) * Math.cos(car.yaw) - (spot.z - car.pos.z) * Math.sin(car.yaw));
        h.cheatTeleport(spot.x + Math.cos(car.yaw) * side * 8, spot.z - Math.sin(car.yaw) * side * 8); // in sight, away from the road
        const id = h.cheatPlaceCivilian(spot.x, spot.z), person = pop.people.find((q) => q.id === id)!;
        pop.hit(id, { sourceId: 'test', byPlayer: false, point: { ...person.pos, y: 0.5 }, dv: { x: 0, y: 0.2, z: 0 }, damage: 999, knockdown: true });
        h.wait(3);
        return beside(person.pos);
      });
      expect(!!found, 'a body should come to rest on the pavement beside a crossing with a car on its way');
      const { car, stop } = found!, start = car.travel, way = stop.distance - car.s;
      h.sim.traffic = fleet;
      let searched = false;
      const limit = respond ? 70 : 40; // one additional 30 s search
      for (let i = 0; i < limit && car.travel < start + way + 6; i++) {
        h.wait(1);
        searched ||= h.sim.agents.some(a => a.isPolice && a.botState === 'search');
      }
      if (respond) expect(searched, 'police should investigate the discovered body');
      expect(car.travel >= start + way + 6, `the car should drive past the body, not stop ${(start + way - car.travel).toFixed(1)} m short of the crossing`);
    },
  })),
  {
    name: 'civilians: the drawn body follows its joints without a pop',
    run: (h) => {
      for (const way of [0, 2, 4]) {
        const t = town(h), p = walker(t), mesh = new PedestrianMeshes();
        const parts = mesh.root.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
        const centres = () => Array.from({ length: parts.count }, (_, i) => { parts.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); });
        let time = 0, last: THREE.Vector3[] | null = null, joints: Vec3[] | null = null;
        const seen = new Set<string>();
        const frame = () => {
          t.pop.step(DT, [p.pos], [], [], t.world);
          seen.add(p.state);
          time += DT;
          mesh.update([p], new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z + 5), time); // synthetic fixture
          const now = centres();
          const moved = p.ragdoll && joints ? Math.max(...p.ragdoll.points.map((q, i) => Math.hypot(q.x - joints![i].x, q.y - joints![i].y, q.z - joints![i].z))) : 0;
          expect(now.every((c) => Number.isFinite(c.x + c.y + c.z)), 'every part should have a place');
          if (last && last.length === now.length) now.forEach((c, i) => {
            const jump = c.distanceTo(last![i]);
            expect(jump < 0.13 + moved, `part ${i} jumped ${jump.toFixed(2)} m while ${p.state} (rise ${p.rise.toFixed(2)})`);
          });
          last = now;
          joints = p.ragdoll ? p.ragdoll.points.map((q) => ({ ...q })) : null;
        };
        const play = (done: () => boolean) => { for (let i = 0; i < 40 * 60 && !done(); i++) frame(); };
        for (let i = 0; i < 60; i++) frame();
        t.pop.hit(p.id, hitOn(p, { dv: { x: Math.sin(way) * 9, y: 1, z: Math.cos(way) * 9 } }));
        // hit again half-way up: that starts a new fall from a pose only the drawing knows
        play(() => p.state === 'gettingUp' && p.rise > 0.5);
        t.pop.hit(p.id, hitOn(p, { damage: 5, dv: { x: 4, y: 1, z: 0 } })); // synthetic fixture
        play(() => seen.has('returning') && p.state === 'walking');
        expect(['ragdoll', 'down', 'gettingUp', 'returning', 'walking'].every((q) => seen.has(q)), `the test should see a whole recovery, not ${[...seen].join()}`);
        mesh.dispose();
      }
    },
  },
  {
    name: 'civilians: a head never stands up off a lying body, nor dips into the road',
    run: (h) => {
      for (const speed of [5, 10, 16]) for (let k = 0; k < 8; k++) {
        const t = town(h), p = walker(t), mesh = new PedestrianMeshes();
        const parts = mesh.root.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
        const way = (k * Math.PI) / 4, lift = p.pos.y === 0 ? 0.026 : 0;
        let raised = 0;
        t.pop.hit(p.id, hitOn(p, { dv: { x: Math.sin(way) * speed, y: speed * 0.2, z: Math.cos(way) * speed } }));
        for (let i = 0; i < 240 && p.state !== 'gettingUp'; i++) {
          t.pop.step(DT, [p.pos], [], [], t.world);
          mesh.update([p], new THREE.Vector3(p.pos.x, p.pos.y + 100, p.pos.z), i * DT); // synthetic fixture
          if (!p.ragdoll) continue;
          // from this far off the first parts are the jacket, the hips and the face
          const spine = new THREE.Vector3(), head = new THREE.Vector3(), other = new THREE.Vector3();
          parts.getMatrixAt(0, m);
          m.extractBasis(other, spine, other);
          parts.getMatrixAt(2, m);
          m.extractBasis(other, head, other);
          const angle = (v: THREE.Vector3) => THREE.MathUtils.radToDeg(Math.asin(v.normalize().y));
          const flat = Math.abs(angle(spine)) < 17 && hipCentre(p.ragdoll).y < p.pos.y + 0.3;
          // chin on chest is 44 degrees: anything more is no neck's doing
          if (flat && angle(head) - angle(spine) > 46) raised++;
          const low = new THREE.Vector3().setFromMatrixPosition(m).y, real = at(p.ragdoll, 'head').y + lift;
          expect(low > Math.min(real, p.pos.y + lift + 0.13 * p.scale) - 0.06, `${speed} m/s, way ${k}, frame ${i}: the head is drawn ${(real - low).toFixed(2)} m under where it is`);
        }
        expect(raised <= 3, `${speed} m/s, way ${k}: the head stood up off a lying body for ${raised} frames`);
        mesh.dispose();
      }
    },
  },
  {
    name: 'civilians: a lying body is drawn lying down, and leaves nothing behind when replaced',
    run: (h) => {
      const t = town(h), p = walker(t), mesh = new PedestrianMeshes();
      const parts = mesh.root.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
      const eye = new THREE.Vector3(p.pos.x, p.pos.y + 2, p.pos.z + 5); // synthetic fixture
      const top = () => Math.max(...Array.from({ length: parts.count }, (_, i) => { parts.getMatrixAt(i, m); return m.elements[13]; })) - p.pos.y;
      mesh.update([p], eye, 0);
      expect(top() > 1.5, 'standing');
      t.pop.hit(p.id, hitOn(p));
      until(t, () => p.pos, () => p.state === 'down', 12, 'they should land');
      for (let i = 1; i < 30; i++) mesh.update([p], eye, i * DT);
      expect(top() < 0.6, `lying, but a part is drawn ${top().toFixed(2)} m up`);
      const late = new PedestrianMeshes(), first = late.root.children[0] as THREE.InstancedMesh;
      late.update([p], eye, 0);
      for (let i = 0; i < first.count; i++) {
        first.getMatrixAt(i, m);
        const off = new THREE.Vector3().setFromMatrixPosition(m).distanceTo(new THREE.Vector3().copy(p.pos));
        expect(off < 2, `someone first seen lying should be drawn there, not ${off} m away`);
      }
      late.dispose();
      const people = t.pop.people;
      for (const q of crowd(t, p).slice(0, 8)) t.pop.hit(q.id, hitOn(q));
      for (let i = 30; i < 90; i++) { t.pop.step(DT, [p.pos], [], [], t.world); mesh.update(people, eye, i * DT); }
      expect(parts.count <= parts.instanceMatrix.count, 'everyone should fit in the batch');
      mesh.update([people[20]], eye, 2);
      expect((mesh as unknown as { poses: Map<number, unknown> }).poses.size === 1, 'people who are gone should be forgotten');
      mesh.dispose();
    },
  },
  {
    name: 'civilians: the quick ground lookup agrees with the full one everywhere',
    run: (h) => {
      const { city } = h.sim, cache = new Map<string, typeof city>();
      const spots = [...city.decks, ...city.bridges, ...city.ramps, ...city.buildings.filter((b) => b.roofDriveable)];
      expect(spots.length > 20, 'the city should have structures to stand on');
      for (const spot of spots) for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) for (const y of [0, 6, 30]) {
        const x = spot.x + i * 3.7, z = spot.z + j * 3.7;
        const full = querySupportSurface(city, x, z, y), quick = querySupportSurface(structuresNear(city, x, z, cache), x, z, y);
        expect(full.y === quick.y && full.surfaceId === quick.surfaceId, `${quick.surfaceId} instead of ${full.surfaceId} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    },
  },
  {
    name: 'civilians: a car hit is heard once, then the body landing, fading with distance',
    run: (h) => {
      const { car, person } = ahead(h, 12);
      const sounds = new CivilianSounds(), heard: { id: string; volume: number }[] = [];
      const far = { x: person.pos.x + 80, y: 0, z: person.pos.z }, distant = new CivilianSounds(); // synthetic fixture
      for (let i = 0; i < 5 * 60; i++) {
        car.vel.x = 0; car.vel.z = heard.length ? 0 : 12; // synthetic fixture: it stops once it has hit, or it would run them over as well
        h.wait(DT);
        const { civilianEvents } = h.sim.getSnapshot();
        heard.push(...sounds.next(civilianEvents, person.pos));
        expect(distant.next(civilianEvents, far).length === 0, 'nothing carries 80 m');
      }
      expect(heard.filter((q) => q.id === 'body_hit_car').length === 1, `the strike should sound once, not ${heard.map((q) => q.id).join()}`);
      expect(heard[0].id === 'body_hit_car' && heard.some((q) => q.id === 'body_thud'), 'the knock first, then the fall');
      expect(heard.every((q) => q.volume > 0 && q.volume <= 1), 'volumes');
      const events = Array.from({ length: 6 }, (_, i) => ({ seq: i + 1, type: 'impact' as const, id: i, pos: { x: 0, y: 0, z: 0 }, speed: i === 5 ? 24 : 1, byPlayer: false }));
      const crash = new CivilianSounds();
      crash.next([], { x: 0, y: 0, z: 0 });
      const loud = crash.next(events, { x: 0, y: 0, z: 0 });
      expect(loud.length === 3 && loud.some((q) => q.volume === 1), 'a pile-up plays its three loudest');
      expect(loud.some((q) => q.volume === 0.15), 'and even a soft one is audible close by');
      expect(new CivilianSounds().next(events, { x: 0, y: 0, z: 0 }).length === 0, 'someone joining does not hear what happened before');
    },
  },
];

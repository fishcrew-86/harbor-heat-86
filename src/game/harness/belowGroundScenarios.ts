import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { pedestrianCrossings } from '../data/streetLayout';
import type { Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { PeerStatePacket } from '../net/roomSync';
import { saveCareerToStorage, saveTownClock } from '../modes/economy';
import { audibleTraffic } from '../audio/trafficAudio';
import { createCameraCollisionWorld } from '../render/cameraCollision';
import { CameraRig } from '../render/cameraRig';
import { buildTunnels, openingEdges, roundOpenings } from '../render/tunnelMeshes';
import { buildShotFloorBoxes, castRay } from '../sim/ballistics';
import { isBelowGround, sameLevel, tunnelCeiling, tunnelCover } from '../sim/belowGround';
import { resumeBelowGround } from '../sim/belowGroundResume';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { querySupportSurface } from '../sim/math';
import { findConnectedRoadPath, findNearestRoadNode } from '../sim/pathfinding';
import { createPopulation } from '../sim/pedestrians';
import { hipCentre, makeRagdoll, standingPoints, stepRagdoll } from '../sim/ragdoll';
import { GameSimulation } from '../sim/simulation';
import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import { validateTunnels } from '../sim/tunnelValidator';
import { TrafficFleet } from '../sim/traffic';
import { AgentHarness } from './agentHarness';
import { bakeNav, navFile } from './bakeNav';
import { deliverFixture } from './storeFixture';
import { withSavedCareer } from './saveFixture';
import { TEST_TUNNEL, TEST_TUNNEL_AT as AT, testTunnelCity } from './testTunnel';

/** Below the street (#643): one test tunnel under East Ave and the Auto Tower. Discovered and run by scenarios.ts. */

const DT = 1 / 60;
const EAST = Math.PI / 2;
const WEST_TOP = AT.x - AT.half - AT.ramp, EAST_TOP = AT.x + AT.half + AT.ramp;

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const near = (a: number, b: number, by = 0.15) => Math.abs(a - b) < by;
const show = (p: Vec3) => `(${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)})`;

/** The city with the tunnel under it, and nobody in it but the player unless `busy` */
function below(busy = false): AgentHarness {
  const h = new AgentHarness({ sim: new GameSimulation(`below-${Math.random()}`, undefined, testTunnelCity()) });
  if (!busy) {
    h.sim.agents = [h.sim.getLocalAgent()];
    h.sim.vehicles = h.sim.vehicles.filter((v) => v.driverId === h.sim.getLocalAgent().id);
  }
  return h;
}

function give(h: AgentHarness, archetype: VehicleArchetypeId): VehicleState {
  const id = h.cheatGiveVehicle(archetype);
  return h.sim.vehicles.find((v) => v.id === id)!;
}

function drive(h: AgentHarness, archetype: VehicleArchetypeId, x: number, z: number, y: number, yaw: number): VehicleState {
  const me = h.sim.getLocalAgent();
  for (const v of h.sim.vehicles) if (v.driverId === me.id) v.driverId = null;
  const car = give(h, archetype);
  h.sim.vehicles = h.sim.vehicles.filter((v) => v === car || v.driverId);
  car.driverId = me.id;
  me.vehicleId = car.id;
  h.cheatTeleport(x, z, y, yaw);
  return car;
}

function walk(h: AgentHarness, x: number, z: number, y: number, yaw: number) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.sim.vehicles = h.sim.vehicles.filter((v) => v.driverId);
  h.cheatTeleport(x, z, y, yaw);
  return h.sim.getLocalAgent();
}

const inTunnel = (p: Vec3) => near(p.y, AT.floor, 0.3) && Math.abs(p.z - AT.z) < AT.wide / 2;

export const belowGroundScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'below ground: cars and the box truck drive down the ramp, through the tunnel and up again, at any speed',
    run: () => {
      for (const archetype of ['sedan', 'truck', 'van', 'exotic', 'police'] as const) for (const start of [-14, -40]) {
        const h = below();
        const car = drive(h, archetype, WEST_TOP + start, AT.z, 0, EAST);
        if (start < -20) car.vel.x = VEHICLE_ARCHETYPES[archetype].maxSpeed * 0.9;
        let low = 0, slowest = Infinity;
        for (let i = 0; i < 1200 && car.pos.x < EAST_TOP + 6; i++) {
          const was = car.speed;
          h.hold({ throttle: 1 }, DT);
          low = Math.min(low, car.pos.y);
          if (car.pos.x > WEST_TOP) slowest = Math.min(slowest, car.speed - was);
          expect(car.pos.y < 3 && car.vel.y < 14, `${archetype}: thrown up at ${show(car.pos)}`);
        }
        const after = show(car.pos);
        expect(car.pos.x >= EAST_TOP + 6, `${archetype}: stuck at ${after}`);
        expect(low < AT.floor + 0.1 && low > AT.floor - 0.5, `${archetype}: lowest ${low.toFixed(2)}`);
        expect(car.health === car.maxHealth && slowest > -4, `${archetype}: hit something on the way (health ${car.health}, ${slowest.toFixed(1)} m/s in one step)`);
        expect(Math.abs(car.pos.z - AT.z) < 1, `${archetype}: pushed sideways to ${after}`);
        h.dispose();
      }
    },
  },
  {
    name: 'below ground: a walker goes down, through and up, stands on the floor and jumps under the ceiling',
    run: () => {
      const h = below();
      const me = walk(h, WEST_TOP - 3, AT.z, 0, EAST);
      let jumped = 0;
      for (let i = 0; i < 60 * 40 && me.pos.x < EAST_TOP + 3; i++) {
        const middle = Math.abs(me.pos.x - AT.x) < AT.half - 4;
        h.wait(DT, { throttle: 1, sprint: true, jump: middle && i % 50 === 0 });
        if (middle) {
          jumped = Math.max(jumped, me.pos.y - AT.floor);
          expect(me.pos.y > AT.floor - 0.01 && me.pos.y < AT.floor + 1.5, `off the floor at ${show(me.pos)}`);
        }
      }
      expect(jumped > 0.8, `should be able to jump down there (${jumped.toFixed(2)} m)`);
      expect(me.pos.x >= EAST_TOP + 3 && near(me.pos.y, 0, 0.05), `should walk out on the street, is at ${show(me.pos)}`);
    },
  },
  {
    name: 'below ground: on the street above nothing changes, on foot, by car or in the building',
    run: () => {
      const h = below();
      const { city } = h.sim, plain = { ...city, tunnels: undefined };
      const east = city.roads.find((r) => r.id === 'road_east_ave_n')!;
      // every height a caller asks with on the street: feet, wheels (0.6 lower) and a falling body (0.9 lower)
      for (let x = AT.x - AT.half + 1; x < AT.x + AT.half; x += 1) for (let z = AT.z - 9; z <= AT.z + 9; z += 1) for (const y of [-1.2, -0.9, -0.6, 0, 1, 8, 60]) {
        const a = querySupportSurface(city, x, z, y), b = querySupportSurface(plain, x, z, y);
        expect(a.y === b.y && a.surfaceId === b.surfaceId, `the street changed at (${x}, ${z}) from ${y}: ${a.surfaceId} ${a.y}`);
      }
      const car = drive(h, 'truck', east.x, AT.z - 30, 0, 0);
      for (let i = 0; i < 60 * 8 && car.pos.z < AT.z + 25; i++) {
        h.hold({ throttle: 1 }, DT);
        expect(Math.abs(car.pos.y) < 0.35, `the truck sank to ${show(car.pos)}`);
      }
      expect(car.pos.z >= AT.z + 25, `the truck should cross over the tunnel, is at ${show(car.pos)}`);
      const me = walk(h, east.x, AT.z - 12, 0, 0);
      for (let i = 0; i < 60 * 8 && me.pos.z < AT.z + 12; i++) {
        h.hold({ throttle: 1 }, DT);
        expect(near(me.pos.y, 0, 0.05), `sank to ${show(me.pos)}`);
      }
      expect(me.pos.z >= AT.z + 12, `should walk over the tunnel, is at ${show(me.pos)}`);
    },
  },
  {
    name: 'below ground: falling in over the side lands on the ramp, and you can drive or walk on from there',
    run: () => {
      for (const archetype of ['sedan', 'truck', 'exotic'] as const) for (const along of [6, 14, 22, 27]) for (const speed of [4, 12, 25]) for (const side of [-1, 1]) {
        const h = below();
        const x = WEST_TOP + along;
        const car = drive(h, archetype, x, AT.z + side * 14, 0, side > 0 ? Math.PI : 0);
        car.vel.z = -side * speed;
        const where = `${archetype} at ${along} m, ${speed} m/s from ${side > 0 ? 'the south' : 'the north'}`;
        for (let i = 0; i < 240; i++) {
          // rolling in, then letting go
          h.hold({ throttle: i < 40 ? 0.4 : 0 }, DT);
          expect(car.pos.y < 2.5 && car.vel.y < 9, `${where}: launched to ${show(car.pos)} at ${car.vel.y.toFixed(1)} m/s`);
          expect(car.pos.y > AT.floor - 1, `${where}: went through the floor at ${show(car.pos)}`);
        }
        // turned round to face up the ramp, it drives out
        const up = Math.abs(car.pos.z - AT.z) < AT.wide / 2;
        if (up) {
          const floor = querySupportSurface(h.sim.city, car.pos.x, car.pos.z, car.pos.y).y;
          expect(Math.abs(car.pos.y - floor) < 1.3, `${where}: hangs at ${show(car.pos)} over ${floor.toFixed(1)}`);
          h.press('recover');
          h.wait(1);
          expect(Math.abs(car.pos.y - querySupportSurface(h.sim.city, car.pos.x, car.pos.z, car.pos.y).y) < 0.4, `${where}: [R] should set it down, is at ${show(car.pos)}`);
        }
        h.dispose();
      }
      const h = below();
      const me = walk(h, WEST_TOP + 20, AT.z - 8, 0, 0);
      h.hold({ throttle: 1, sprint: true }, 2);
      expect(me.pos.y < -3 && near(me.pos.y, querySupportSurface(h.sim.city, me.pos.x, me.pos.z, me.pos.y).y, 0.05), `a walker should land on the ramp, is at ${show(me.pos)}`);
      me.yaw = -EAST;
      h.hold({ throttle: 1, sprint: true }, 5);
      expect(near(me.pos.y, 0, 0.05) && me.pos.x < WEST_TOP, `and walk out, is at ${show(me.pos)}`);
    },
  },
  {
    name: 'below ground: walls and the ceiling hold a car and a walker in, and [R] puts a car back on the tunnel floor',
    run: () => {
      const h = below();
      for (const yaw of [0, Math.PI, 0.6, 2.4]) {
        const car = drive(h, 'truck', AT.x, AT.z, AT.floor, yaw);
        h.hold({ throttle: 1 }, 3);
        expect(Math.abs(car.pos.z - AT.z) < AT.wide / 2 && car.pos.y < AT.floor + 1.2 && car.pos.y > AT.floor - 0.4, `the truck left the tunnel: ${show(car.pos)}`);
        const me = walk(h, AT.x, AT.z, AT.floor, yaw);
        for (let i = 0; i < 120; i++) {
          h.wait(DT, { throttle: 1, sprint: true, jump: i % 30 === 0 });
          expect(isBelowGround(h.sim.city, me.pos) && Math.abs(me.pos.z - AT.z) < AT.wide / 2, `the walker left the tunnel: ${show(me.pos)}`);
        }
      }
      const car = drive(h, 'sedan', AT.x - 20, AT.z, AT.floor, EAST);
      h.hold({ throttle: 1 }, 1.5);
      const safe = { ...car.lastSafePos };
      expect(inTunnel(safe), `the tunnel floor should count as safe ground, has ${show(safe)}`);
      h.hold({}, 1);
      h.press('recover');
      h.wait(0.5);
      expect(inTunnel(car.pos), `[R] should keep the car in the tunnel, is at ${show(car.pos)}`);
      h.sim.getLocalAgent().yaw = car.yaw;
      h.press('enter_exit');
      h.wait(0.3);
      expect(!h.sim.getLocalAgent().vehicleId && inTunnel(h.sim.getLocalAgent().pos), `getting out should leave you on the floor, is at ${show(h.sim.getLocalAgent().pos)}`);
    },
  },
  {
    name: 'below ground: shots carry down there and through the openings, and stop at the slab, the walls, the floor and the street',
    run: () => {
      const h = below();
      const world = { colliders: [...h.sim.staticColliders, ...buildShotFloorBoxes(h.sim.city)], ramps: h.sim.city.ramps, tunnels: h.sim.city.tunnels, vehicles: [], agents: [], ignoreAgentId: null };
      const shoot = (from: Vec3, to: Vec3) => {
        const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, far = Math.hypot(d.x, d.y, d.z);
        return castRay(world, from, { x: d.x / far, y: d.y / far, z: d.z / far }, far - 0.05);
      };
      const eye = AT.floor + 1.5;
      const at = (dx: number, y: number, dz = 0) => ({ x: AT.x + dx, y, z: AT.z + dz });
      expect(shoot(at(-30, eye), at(30, eye)).kind === 'none', 'along the tunnel');
      expect(near(shoot(at(0, eye), at(0, 3)).point.y, -1.6, 0.05), 'the ceiling stops a shot at the street');
      expect(near(shoot(at(0, 1.5), at(0, eye)).point.y, 0, 0.05), 'the street stops a shot at the tunnel');
      expect(near(shoot(at(0, eye), at(3, AT.floor - 2)).point.y, AT.floor, 0.05), 'the floor stops a shot');
      expect(near(shoot(at(0, eye), at(0, eye, 20)).point.z, AT.z + AT.wide / 2, 0.05), 'the wall stops a shot');
      const ramp = -AT.half - AT.ramp / 2, onRamp = AT.floor / 2 + 1.2;
      expect(shoot(at(ramp, 1.5, 7), at(ramp, onRamp, -2)).kind === 'none', 'from the street down into the opening');
      expect(shoot(at(ramp, onRamp, -2), at(ramp, 1.5, 7)).kind === 'none', 'and back up');
      expect(shoot(at(ramp, 1.5), at(ramp + 1, AT.floor - 1)).kind === 'world', 'the ramp stops a shot');
      // the real gun, at someone further down the tunnel, then at someone on the street right above
      const me = walk(h, AT.x - 10, AT.z, AT.floor, EAST);
      h.sim.career.dirtyCash = 100_000;
      deliverFixture(h.sim, 'sidearm');
      me.activeSlot = me.slots.findIndex((id) => h.sim.items.find((i) => i.id === id)?.kind === 'sidearm');
      me.pitch = 0;
      me.masked = true; // nobody draws a gun without one
      const mate = { ...structuredClone(me), id: 'tt_target', name: 'Target', isBot: true, slots: [null, null, null] as (string | null)[], health: 100, pos: at(0, AT.floor) };
      h.sim.agents.push(mate);
      h.press('fire');
      expect(mate.health < 100, 'the shot should hit down in the tunnel');
      mate.health = 100;
      mate.pos = at(-10, 0);
      me.pitch = 0.65;
      h.wait(0.6);
      h.press('fire');
      expect(mate.health === 100, 'nobody on the street gets hit from below');
    },
  },
  {
    name: 'below ground: an item dropped in the tunnel stays there, and can be picked up only from there',
    run: () => {
      const h = below();
      const me = walk(h, AT.x, AT.z, AT.floor, EAST);
      const crate = createItem('cyber_stash', me.pos);
      h.sim.items.push(crate);
      for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
      me.slots = [null, null, null];
      expect(giveItemToAgent(me, crate), 'hands should be free');
      me.activeSlot = me.slots.indexOf(crate.id);
      h.press('drop');
      h.wait(1.5);
      expect(!crate.holderId && crate.grounded && near(crate.pos.y, AT.floor, 0.5), `it should lie on the tunnel floor, is at ${show(crate.pos)}`);
      h.cheatTeleport(crate.pos.x, crate.pos.z, 0);
      expect(!h.observe().prompt?.includes('Pick up'), `no prompt from the street above: ${h.observe().prompt}`);
      h.press('interact');
      expect(!crate.holderId, 'nor a way to take it');
      h.cheatTeleport(crate.pos.x, crate.pos.z, AT.floor);
      h.press('interact');
      expect(crate.holderId === me.id, 'down there it can be picked up');
    },
  },
  {
    name: 'below ground: a body falls into the opening, comes to rest on the ramp, and lies on the street over the tunnel',
    run: () => {
      const h = below(), { city } = h.sim;
      const world = { groundAt: (x: number, z: number, y: number) => querySupportSurface(city, x, z, y - 0.9), boxes: h.sim.staticColliders.filter((b) => !b.ceiling), cars: [] };
      const fall = (from: Vec3, vel: Vec3) => {
        const body = makeRagdoll(standingPoints(from, 0, 1), vel);
        for (let i = 0; i < 60 * 8 && !body.asleep; i++) stepRagdoll(body, world, DT);
        body.points.forEach((p) => expect(p.y > querySupportSurface(city, p.x, p.z, p.y - 0.9).y - 0.05, `a joint is under the ground at ${show(p)}`));
        return hipCentre(body);
      };
      const ramp = fall({ x: WEST_TOP + 18, y: 0, z: AT.z - 6 }, { x: 0, y: 2, z: 5 }); // synthetic fixture
      expect(ramp.y < -2.5 && Math.abs(ramp.z - AT.z) < AT.wide / 2, `it should lie on the ramp, is at ${show(ramp)}`);
      const floor = fall({ x: AT.x, y: AT.floor, z: AT.z }, { x: 4, y: 3, z: 3 }); // synthetic fixture
      expect(near(floor.y, AT.floor, 0.5), `it should lie on the tunnel floor, is at ${show(floor)}`);
      const street = fall({ x: AT.x - 22, y: 0, z: AT.z }, { x: 2, y: 3, z: 1 }); // synthetic fixture
      expect(near(street.y, 0, 0.5), `it should lie on the street, is at ${show(street)}`);
    },
  },
  {
    name: 'below ground: a reload down there brings you back onto the floor, in your own car, for two hours',
    run: () => withSavedCareer(() => {
      const city = testTunnelCity();
      const load = () => {
        const h = new AgentHarness({ sim: new GameSimulation('below-reload', undefined, city, 'below') });
        h.sim.wakeAtBed();
        const { sim } = h;
        return { h, back: resumeBelowGround(sim.career, city, sim.getLocalAgent(), sim.vehicles) };
      };
      let { h, back } = load();
      expect(!back, 'a first visit starts at home');
      let me = h.sim.getLocalAgent();
      const own = h.sim.vehicles.find((v) => v.isPersonalOwned && !v.driverId && !VEHICLE_ARCHETYPES[v.archetype].air && !VEHICLE_ARCHETYPES[v.archetype].water)!;
      own.driverId = me.id;
      me.vehicleId = own.id;
      h.cheatTeleport(AT.x + 12, AT.z + 1, AT.floor, EAST);
      h.wait(0.3);
      saveTownClock(h.sim.career); // leaving the page
      h.dispose();
      ({ h, back } = load());
      h.wait(1);
      me = h.sim.getLocalAgent();
      expect(back && inTunnel(me.pos) && near(me.pos.x, AT.x + 12, 1), `should be back in the tunnel, is at ${show(me.pos)}`);
      expect(me.vehicleId === own.id && inTunnel(h.sim.getLocalVehicle()!.pos), 'and in the same car');
      walk(h, AT.x - 5, AT.z, AT.floor, 0);
      h.wait(0.2);
      saveCareerToStorage(h.sim.career);
      h.dispose();
      ({ h, back } = load());
      h.wait(1);
      me = h.sim.getLocalAgent();
      expect(back && !me.vehicleId && inTunnel(me.pos) && near(me.pos.x, AT.x - 5, 1), `on foot too, is at ${show(me.pos)}`);
      // out on the street, away too long, or a broken save: home as always
      h.cheatTeleport(WEST_TOP - 5, AT.z, 0);
      h.wait(0.2);
      expect(!h.sim.career.belowGround, 'the street is not remembered');
      const good = { x: AT.x, y: AT.floor, z: AT.z, yaw: 0, at: Date.now() };
      const tries = [{ ...good, at: Date.now() - 3 * 3600_000 }, { ...good, x: NaN }, { ...good, y: 0 }, { ...good, z: AT.z + 60 }, 'nonsense', null];
      for (const bad of tries) {
        h.sim.career.belowGround = bad as typeof good;
        const was = { ...me.pos };
        expect(!resumeBelowGround(h.sim.career, city, me, h.sim.vehicles) && me.pos.x === was.x, `should ignore ${JSON.stringify(bad)}`);
      }
      h.dispose();
    }),
  },
  {
    name: 'below ground: police, traffic and civilians on the street above never fall in',
    run: () => {
      const h = below(true), { city } = h.sim;
      const data = bakeNav(city), crossings = pedestrianCrossings(city);
      const pop = h.sim.population = createPopulation(data, crossings);
      h.sim.traffic = new TrafficFleet(data.lanes, crossings, 20);
      walk(h, AT.x - 22, AT.z + 3, 0, 0);
      // half the town's walkers near the tunnel, so plenty of them cross it
      const spots = pop.people.map((p) => p.pos).sort((a, b) => Math.hypot(a.x - AT.x, a.z - AT.z) - Math.hypot(b.x - AT.x, b.z - AT.z));
      expect(spots.length > 20, 'the town should have people');
      h.cheatHeat(3);
      let over = 0;
      for (let i = 0; i < 60 * 45; i++) {
        h.wait(DT);
        if (i % 6) continue;
        h.sim.getLocalAgent().health = 100;
        h.sim.career.bustedTimer = 0;
        for (const p of pop.people) expect(p.pos.y > -1 || !isBelowGround(city, p.pos), `a civilian is in the tunnel at ${show(p.pos)}`);
        for (const v of h.sim.vehicles) expect(!isBelowGround(city, v.pos), `${v.label} is in the tunnel at ${show(v.pos)}`);
        for (const a of h.sim.agents) expect(!isBelowGround(city, a.pos), `${a.name} is in the tunnel at ${show(a.pos)}`);
        over += [...h.sim.vehicles, ...h.sim.traffic.cars].filter((c) => Math.abs(c.pos.x - AT.x) < AT.half && Math.abs(c.pos.z - AT.z) < AT.wide / 2).length;
      }
      expect(over > 0, 'someone should have driven over the tunnel');
      // no walkable ground in a hole
      const walkable = createPopulation(data, crossings, 1);
      for (const o of TEST_TUNNEL.openings) for (let x = o.x - o.width / 2; x <= o.x + o.width / 2; x += 0.5) for (let z = o.z - o.depth / 2; z <= o.z + o.depth / 2; z += 0.5) {
        expect(!walkable.onPavement(x, z), `civilians could walk into the opening at (${x}, ${z})`);
      }
    },
  },
  {
    name: 'below ground: someone knocked into the tunnel gets up on its floor and is never lifted to the pavement above',
    run: () => {
      const h = below();
      const data = JSON.parse(readFileSync(navFile, 'utf8'));
      const pop = h.sim.population = createPopulation(data, pedestrianCrossings(h.sim.city), 1);
      walk(h, AT.x + 4, AT.z, AT.floor, -EAST);
      const [person] = pop.people;
      pop.place(person.id, { x: AT.x, y: AT.floor, z: AT.z }, 10);
      pop.hit(person.id, { sourceId: 'test', byPlayer: false, point: { x: AT.x, y: AT.floor + 1, z: AT.z }, dv: { x: 0, y: 1, z: 2 }, damage: 20, knockdown: true }); // synthetic fixture
      for (let i = 0; i < 60 * 12; i++) {
        h.wait(DT);
        expect(isBelowGround(h.sim.city, person.pos), `lifted to ${show(person.pos)}`);
      }
      expect(!person.ragdoll, 'they should be up again');
    },
  },
  {
    name: 'below ground: two players above each other don\'t meet: no prompt, no ride, no hold-up, no hand-over',
    run: () => {
      const h = below(), { sim } = h;
      const me = walk(h, AT.x - 22, AT.z, AT.floor, EAST);
      const peer = (y: number, inVehicle: boolean): PeerStatePacket => ({
        peerId: 'mate', name: 'Mate', archetype: 'sedan', bayIndex: 2, inVehicle, pos: { x: me.pos.x + 1.5, y, z: me.pos.z }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: Date.now(),
      });
      sim.roomSync.peers.set('mate', peer(0, true));
      expect(!sim.rideAlong.offer(me, sim.vehicles), 'a friend\'s car on the street is out of reach');
      sim.roomSync.peers.set('mate', peer(AT.floor, true));
      expect(sim.rideAlong.offer(me, sim.vehicles), 'one beside you in the tunnel is not');
      sim.roomSync.peers.clear();
      // an empty car and a crew mate right above
      const car = give(h, 'sedan');
      car.pos = { x: me.pos.x + 1, y: 0, z: me.pos.z };
      const mate = { ...structuredClone(me), id: 'tt_mate', name: 'Mate', isBot: true, slots: [null, null, null] as (string | null)[], pos: { x: me.pos.x, y: 0, z: me.pos.z } };
      sim.agents.push(mate);
      const loot = createItem('cyber_stash', me.pos);
      sim.items.push(loot);
      me.slots = [null, null, null];
      giveItemToAgent(me, loot);
      me.activeSlot = me.slots.indexOf(loot.id);
      expect(!h.observe().prompt, `nothing in reach through the street: ${h.observe().prompt}`);
      h.press('hand_off');
      expect(loot.holderId === me.id, 'nothing is handed through the street');
      h.press('enter_exit');
      expect(!me.vehicleId, 'nor does anyone get in');
      car.pos.y = mate.pos.y = AT.floor;
      expect(/Crew Sedan|Hand off/.test(h.observe().prompt ?? ''), `down here they are: ${h.observe().prompt}`);
      expect(!sameLevel(sim.city, me.pos, { ...me.pos, y: 0 }) && sameLevel(sim.city, me.pos, { ...me.pos, y: me.pos.y + 1 }), 'levels');
    },
  },
  {
    name: 'below ground: cars above and below pass each other without touching',
    run: () => {
      const h = below();
      const car = drive(h, 'sedan', AT.x - 30, AT.z, AT.floor, EAST);
      const above = give(h, 'van');
      above.pos = { x: AT.x - 22, y: 0, z: AT.z };
      const was = { ...above.pos };
      h.hold({ throttle: 1 }, 1.5);
      expect(car.pos.x > AT.x - 20 && car.health === car.maxHealth, `should pass underneath, is at ${show(car.pos)}`);
      expect(Math.hypot(above.pos.x - was.x, above.pos.z - was.z) < 0.05 && above.pos.y > -0.3, `the van above moved to ${show(above.pos)}`);
    },
  },
  {
    name: 'below ground: the road graph has two levels, and police on the street don\'t route through the tunnel',
    run: () => {
      const { sim: { city } } = below();
      const at = (y: number) => ({ x: AT.x + AT.half - 3, y, z: AT.z });
      expect(findNearestRoadNode(city, at(AT.floor)).id === 'tt_foot_e', 'below, the nearest node is the tunnel\'s');
      expect(findNearestRoadNode(city, at(0)).zone !== 'tunnel', 'above, it is the street\'s');
      const west = city.roadGraph.find((n) => n.id === 'tt_top_w')!, east = city.roadGraph.find((n) => n.id === 'tt_top_e')!;
      const through = findConnectedRoadPath(city, { ...west, y: 0 }, { ...east, y: 0 })!;
      expect(through.some((n) => n.zone === 'tunnel'), 'the tunnel joins its two ramps');
      const around = findConnectedRoadPath(city, { ...west, y: 0 }, { ...east, y: 0 }, [], { avoidTunnels: true })!;
      expect(!around.some((n) => n.zone === 'tunnel'), 'and there is a way round by the streets');
    },
  },
  {
    name: 'below ground: verify:spatial accepts the test tunnel and rejects a broken one',
    run: () => {
      const city = testTunnelCity();
      const codes = (change: (t: typeof TEST_TUNNEL) => void) => {
        const t = structuredClone(TEST_TUNNEL);
        change(t);
        return validateTunnels({ ...city, tunnels: [t] }).map((i) => i.code);
      };
      const whole = validateCitySpatialInvariants(city);
      expect(whole.checkedTunnels === city.tunnels!.length && whole.issues.length === 0, `the test tunnel should be valid: ${whole.issues.map((i) => i.code)}`);
      const breaks: [string, (t: typeof TEST_TUNNEL) => void][] = [
        ['TUNNEL_LOW_CEILING', (t) => { t.ceilings[0].y = AT.floor + 4; }],
        ['TUNNEL_CEILING_TOO_THIN', (t) => { t.ceilings[0].y = -0.5; }],
        ['TUNNEL_RAMP_TOO_STEEP', (t) => { t.ramps[0].baseY = AT.floor - 3; }],
        ['TUNNEL_RAMP_DISCONNECTED', (t) => { t.ramps[0].topY = -1; }],
        ['TUNNEL_UNCOVERED', (t) => { t.ceilings[0].width -= 8; }],
        ['TUNNEL_NO_WALL', (t) => { t.walls.pop(); }],
        ['TUNNEL_EXIT_DISCONNECTED', (t) => { t.exits[0].x -= 12; }],
        ['TUNNEL_EXIT_NO_ROAD', (t) => { t.exits[0].roadNodeId = 'nowhere'; }],
        ['TUNNEL_IN_CANAL', (t) => { for (const list of [t.floors, t.ramps, t.walls, t.ceilings, t.openings, t.exits]) for (const o of list) o.z += city.canalMinZ - AT.z; }],
        ['TUNNEL_OPENING_BLOCKED', (t) => { t.openings.push({ ...t.openings[0], id: 'under_tower', x: AT.x + 4 }); }],
      ];
      for (const [code, change] of breaks) expect(codes(change).includes(code), `${code} should be reported, got ${codes(change)}`);
    },
  },
  {
    name: 'below ground: the camera stays between the floor and the ceiling, in a car and on foot, and daylight ends at the portal',
    run: () => {
      for (const kind of ['sedan', 'truck', 'foot'] as const) {
        const h = below();
        const { sim } = h;
        if (kind === 'foot') walk(h, WEST_TOP - 4, AT.z, 0, EAST);
        else drive(h, kind, WEST_TOP - 14, AT.z, 0, EAST);
        const rig = new CameraRig(16 / 9);
        rig.setCollisionWorld(createCameraCollisionWorld(sim.city, sim.staticColliders, () => sim.vehicles, () => []));
        let under = 0;
        for (let i = 0; i < 60 * 45 && sim.getLocalAgent().pos.x < EAST_TOP + 8; i++) {
          h.wait(DT, kind === 'foot' ? { throttle: 1, sprint: true } : { throttle: 0.6 });
          rig.update(sim.getLocalAgent(), sim.getLocalVehicle(), sim.vehicles[0], DT);
          const lens = rig.camera.position, body = (sim.getLocalVehicle() ?? sim.getLocalAgent()).pos;
          if (body.y > -4) continue;
          const ceiling = tunnelCeiling(sim.city.tunnels!, body.x, body.z, body.y);
          if (ceiling === null) continue;
          under++;
          const floor = querySupportSurface(sim.city, lens.x, lens.z, lens.y).y;
          expect(lens.y > floor + 0.1, `${kind}: the lens is in the floor at ${show(lens)}`);
          const over = tunnelCeiling(sim.city.tunnels!, lens.x, lens.z, body.y);
          expect(over === null || lens.y < over, `${kind}: the lens is in the ceiling at ${show(lens)}`);
          expect(Math.abs(lens.z - AT.z) < AT.wide / 2, `${kind}: the lens is in a wall at ${show(lens)}`);
        }
        expect(under > 60, `${kind}: was hardly under the ceiling (${under} frames)`);
      }
      const tunnels = testTunnelCity().tunnels!;
      expect(tunnelCover(tunnels, { x: AT.x, y: AT.floor + 2, z: AT.z }) === 1, 'daylight reaches the middle of the tunnel');
      expect(tunnelCover(tunnels, { x: AT.x, y: 2, z: AT.z }) === 0, 'the street above lost its daylight');
      expect(tunnelCover(tunnels, { x: WEST_TOP + 10, y: -1, z: AT.z }) === 0, 'the open ramp lost its daylight');
      const car = { id: 1, pos: { x: AT.x, y: 0, z: AT.z }, vel: { x: 0, y: 0, z: 0 }, speed: 5, obstructed: 0 };
      const ear = { position: { x: AT.x, y: AT.floor + 2, z: AT.z }, rightX: 1, rightZ: 0 };
      expect(audibleTraffic([car], { ...ear, through: () => 0.2 })[0].level < audibleTraffic([car], ear)[0].level / 4, 'the street is as loud below as beside it');
    },
  },
  {
    name: 'below ground: the street is cut exactly at the opening, and what you see below is what you stand on',
    run: () => {
      // the terrain's 4 m squares, all round every opening
      for (const hole of openingEdges([TEST_TUNNEL])) {
        let left = 0, all = 0;
        const grid = (v: number) => Math.floor(v / 4) * 4;
        for (let x = grid(hole.x0) - 4; x < hole.x1 + 4; x += 4) for (let z = grid(hole.z0) - 4; z < hole.z1 + 4; z += 4) {
          all += 16;
          for (const [x0, x1, z0, z1] of roundOpenings([x, x + 4, z, z + 4], [hole])) {
            left += (x1 - x0) * (z1 - z0);
            expect(x1 <= hole.x0 || x0 >= hole.x1 || z1 <= hole.z0 || z0 >= hole.z1, 'street is drawn over the opening');
          }
        }
        expect(near(all - left, (hole.x1 - hole.x0) * (hole.z1 - hole.z0), 0.01), `the hole in the street is ${all - left} m2`);
      }
      const city = testTunnelCity(), drawn = buildTunnels([TEST_TUNNEL]);
      drawn.updateMatrixWorld(true);
      const hit = (x: number, y: number, z: number, dy: number) =>
        new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(0, dy, 0), 0, 30).intersectObject(drawn, true)[0]?.point.y ?? NaN;
      for (let x = WEST_TOP + 1; x < EAST_TOP; x += 3.7) for (const side of [-4.3, 0.9, 4.3]) {
        const floor = querySupportSurface(city, x, AT.z + side, -5).y;
        const got = hit(x, floor + 1, AT.z + side, -1);
        expect(near(got, floor, 0.05), `the drawn floor is at ${got.toFixed(2)} where you stand at ${floor.toFixed(2)} (x ${x.toFixed(1)})`);
        if (Math.abs(x - AT.x) < AT.half - 1) expect(hit(x, floor + 1, AT.z + side, 1) < -1, `no ceiling drawn at x ${x.toFixed(1)}`);
      }
    },
  },
];

import { TUNNELS_ID } from '../data/tunnelNetwork';
import { readFileSync } from 'node:fs';
import type { Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { FENCE, fence, FLOOR, GATES, HAUL_RAMP, KICKER, pieces, PODIUM, PORTAL, stairs, WORKS_ID } from '../data/constructionSite';
import { pedestrianCrossings, streetLayout } from '../data/streetLayout';
import type { Bake } from '../sim/pedestrianNav';
import { createPopulation } from '../sim/pedestrians';
import { navFile } from './bakeNav';
import { createCameraCollisionWorld } from '../render/cameraCollision';
import { CameraRig } from '../render/cameraRig';
import type { AgentHarness } from './agentHarness';

/** The Ring Street building site (#643): its gates, floors, jump and the lane kept for the tunnel. Run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const show = (p: Vec3) => `${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}`;
const node = (h: AgentHarness, id: string) => {
  const found = h.sim.city.sites.find((s) => s.id === WORKS_ID)?.nodes[id];
  expect(found, `${WORKS_ID} should have a ${id} node`);
  return found;
};

/** The player alone in a fresh car */
function drive(h: AgentHarness, archetype: VehicleArchetypeId, x: number, z: number, yaw: number, y = 0): VehicleState {
  const s = h.sim, me = s.getLocalAgent();
  s.population = undefined;
  s.traffic = undefined;
  s.agents = [me];
  s.vehicles = []; // the last car's id would come round again
  const id = h.cheatGiveVehicle(archetype);
  const car = s.vehicles.find((v) => v.id === id)!;
  s.vehicles = [car];
  car.driverId = me.id;
  me.vehicleId = id;
  h.cheatTeleport(x, z, y, yaw);
  return car;
}
/** Drives straight on with the chase camera behind it: a low slab must not make the lens jump onto the car */
function cameraStaysBack(h: AgentHarness, car: VehicleState, where: string, there: () => boolean) {
  const rig = new CameraRig(16 / 9);
  rig.setCollisionWorld(createCameraCollisionWorld(h.sim.city, h.sim.staticColliders, () => h.sim.vehicles, () => []));
  const see = () => {
    rig.update(h.sim.getLocalAgent(), car, car, 1 / 60);
    return Math.hypot(rig.camera.position.x - car.pos.x, rig.camera.position.y - car.pos.y, rig.camera.position.z - car.pos.z);
  };
  for (let i = 0; i < 60; i++) { h.hold({}, 1 / 60); see(); }
  const far = see();
  for (let i = 0; i < 1200 && !there(); i++) {
    h.hold({ throttle: car.speed < 9 ? 1 : 0 }, 1 / 60);
    const near = see();
    expect(near > far * 0.8, `${car.archetype} ${where}: the camera closed in from ${far.toFixed(1)} to ${near.toFixed(1)} m at ${show(car.pos)}`);
  }
  expect(there(), `the ${car.archetype} should get ${where} (${show(car.pos)})`);
}

/** Straight on (or straight back) until `there` */
function roll(h: AgentHarness, car: VehicleState, throttle: number, cap: number, there: () => boolean): boolean {
  for (let i = 0; i < 1500; i++) {
    if (there()) return true;
    h.hold({ throttle: Math.abs(car.speed) < cap ? throttle : 0 }, 1 / 60);
  }
  return false;
}
/** Flat out (or up to `cap`) over the kicker, then on the brakes */
function jump(h: AgentHarness, archetype: VehicleArchetypeId, cap = 99, across = 0) {
  const car = drive(h, archetype, KICKER.x - 45.5, KICKER.z + across, Math.PI / 2);
  let lip = 0, flying = false, landed = false, onDeck = false;
  for (let i = 0; i < 720; i++) {
    if (!flying && !car.grounded && car.pos.x > KICKER.x) { flying = true; lip = car.speed * 3.6; }
    else if (flying && !landed && car.grounded) { landed = true; onDeck = car.pos.y > FLOOR - 0.3 && car.pos.x > PODIUM.x0 - 1.6 && car.pos.x < PODIUM.x1; }
    h.hold({ throttle: landed ? (car.speed > 0.5 ? -1 : 0) : car.speed < cap ? 1 : 0 }, 1 / 60);
  }
  expect(flying && landed, `the ${archetype} should leave the kicker and come down`);
  return { car, lip, onDeck };
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'construction site (#643): a car, a van and a truck drive in and out through every opening',
    run: (h) => {
      const gates = ['gate_portal', 'gate_jump', 'gate_haul', 'gate_south'];
      for (const { axis, at, from, to } of h.sim.city.kerbGates!) for (const p of streetLayout(h.sim.city).props) {
        const across = axis === 'x' ? 'z' : 'x';
        expect(p.asset === 'litter' || Math.abs(p[across] - at) > 4 || p[axis] < from || p[axis] > to, `${p.id} stands in a gate at ${p.x}, ${p.z}`);
      }
      for (const id of gates) for (const archetype of ['sedan', 'van', 'truck'] as const) {
        const gate = node(h, id), street = gate.approach!.via![0];
        const dir = { x: Math.sin(gate.yaw), z: Math.cos(gate.yaw) };
        const car = drive(h, archetype, street.x, street.z, gate.yaw);
        const depth = () => (car.pos.x - gate.x) * dir.x + (car.pos.z - gate.z) * dir.z;
        const start = depth();
        expect(roll(h, car, 1, 7, () => depth() > 7), `${archetype} should get in by ${id} (${show(car.pos)})`);
        expect(roll(h, car, -1, 5, () => depth() < start + 2), `${archetype} should back out by ${id} (${show(car.pos)})`);
        expect(car.health === car.maxHealth, `${archetype} shouldn't touch anything at ${id}`);
      }
    },
  },
  {
    name: 'construction site (#643): walk up the scaffold to the top floor and back down',
    run: (h) => {
      const s = h.sim;
      if (s.getLocalVehicle()) h.press('enter_exit');
      s.population = undefined;
      s.agents = [s.getLocalAgent()];
      const me = s.getLocalAgent(), foot = node(h, 'stair_foot'), top = node(h, 'top_floor');
      h.cheatTeleport(foot.x, foot.z, 0, foot.yaw);
      const ends = stairs.flatMap((r) => [-1, 1].map((side) => {
        const along = side * (r.length / 2 + 0.7);
        return { x: r.x + r.dirX * along, z: r.z + r.dirZ * along, y: side < 0 ? r.baseY : r.topY };
      }));
      const inside = { x: stairs[1].x - 4, z: ends[3].z, y: FLOOR * 2 }; // synthetic fixture: off the scaffold, onto the second floor
      const route = [...ends.slice(0, 4), inside, ...ends.slice(4), { x: top.x, z: top.z, y: top.baseY }];
      const walk = (p: { x: number; y: number; z: number }) => {
        const r = h.goto(`${p.x},${p.z}`, { radius: 0.6, timeoutSec: 25 });
        expect(r.status === 'arrived' && Math.abs(me.pos.y - p.y) < 0.3, `should reach ${p.x.toFixed(1)}, ${p.y}, ${p.z.toFixed(1)}: ${r.status} at ${show(me.pos)}`);
      };
      route.forEach(walk);
      expect(me.pos.y > FLOOR * 3 - 0.1, 'should be on the top floor');
      [...route].reverse().slice(1).forEach(walk);
      expect(me.pos.y < 0.1 && me.health === s.getLocalAgent().health, 'should be back on the sand');
      expect(h.goto(`${node(h, 'gate_south').x},${node(h, 'gate_south').z}`, { radius: 1.5 }).status === 'arrived', 'should walk out of the south gate');
    },
  },
  {
    name: 'construction site (#643): the kicker lands a car on the podium from 70 km/h, and a slower one can drive away',
    run: (h) => {
      for (const archetype of ['coupe', 'sedan', 'van', 'police', 'pickup', 'offroad'] as const) {
        const { car, lip, onDeck } = jump(h, archetype);
        expect(onDeck && Math.abs(car.pos.y - FLOOR) < 0.1, `${archetype} at ${lip.toFixed(0)} km/h should stay on the podium (${show(car.pos)})`);
        expect(car.health === car.maxHealth, `${archetype} should be unhurt`);
      }
      for (const across of [-1.6, 0, 1.6]) {
        const { car, lip, onDeck } = jump(h, 'sedan', 19.6, across);
        expect(onDeck && lip > 66 && lip < 73, `a sedan ${across} m off the middle should clear it at ${lip.toFixed(0)} km/h (${show(car.pos)})`);
        // off the podium: down the haul ramp and out to the avenue
        expect(roll(h, car, 1, 9, () => car.pos.x > FENCE.x1 + 1) && car.pos.y < 0.1, `it should drive down the haul ramp and out (${show(car.pos)})`);
      }
      const out = node(h, 'gate_jump');
      for (const [archetype, cap] of [['sedan', 8], ['sedan', 12], ['sedan', 15], ['sedan', 17], ['coupe', 14], ['van', 14], ['truck', 14]] as const) {
        const { car, lip } = jump(h, archetype, cap);
        expect(car.pos.y < 0.1 && car.health > car.maxHealth * 0.8, `${archetype} at ${lip.toFixed(0)} km/h should drop into the yard in one piece (${show(car.pos)}, ${car.health})`);
        const r = h.goto(`${out.x},${out.z}`, { timeoutSec: 60 });
        expect(r.status === 'arrived', `${archetype} at ${lip.toFixed(0)} km/h should drive back out: ${r.status} at ${show(car.pos)}`);
      }
      // flat out the truck is right on the edge: either way it must come to rest whole, on the podium or in the yard
      const { car: truck } = jump(h, 'truck');
      expect(truck.health > truck.maxHealth * 0.8 && Math.min(Math.abs(truck.pos.y), Math.abs(truck.pos.y - FLOOR)) < 0.1, `the truck should come to rest level (${show(truck.pos)}, ${truck.health})`);
      // the two fastest cars clear the podium flat out, and must still come down whole
      for (const archetype of ['muscle', 'exotic'] as const) {
        const { car } = jump(h, archetype);
        expect(!car.disabled && car.pos.y < 0.1 && car.health > car.maxHealth * 0.8, `${archetype} should come down driveable (${show(car.pos)}, ${car.health})`);
      }
    },
  },
  {
    name: 'construction site (#643): nothing but the tunnel ramp is in the lane kept for it, and a truck drives down it',
    run: (h) => {
      const { city } = h.sim;
      for (const b of h.sim.staticColliders) {
        const hit = b.maxX > PORTAL.x0 && b.minX < PORTAL.x1 && b.maxZ > PORTAL.z0 && b.minZ < PORTAL.z1;
        expect(!hit || b.minY > 2.9 || b.id.startsWith(TUNNELS_ID), `${b.id} stands in the lane`);
      }
      for (const b of [...city.pillars.filter((p) => p.baseY < 1), ...city.buildings]) {
        expect(b.x + b.width / 2 <= PORTAL.x0 || b.x - b.width / 2 >= PORTAL.x1 || b.z + b.depth / 2 <= PORTAL.z0 || b.z - b.depth / 2 >= PORTAL.z1, `${b.id} stands in the lane`);
      }
      const portal = node(h, 'portal');
      const car = drive(h, 'truck', portal.x - 2, portal.z, portal.yaw);
      expect(roll(h, car, 1, 10, () => car.pos.x > PORTAL.x1 - 4) && car.health === car.maxHealth && car.pos.y < -5, `a truck should drive down the ramp to its foot (${show(car.pos)})`);
    },
  },
  {
    name: 'construction site (#643): cars and people cross the yard without getting stuck on anything',
    run: (h) => {
      const round = PODIUM.z0 - 2; // between the podium and the crane
      const stops = [node(h, 'gate_portal'), node(h, 'recovery'), { x: PODIUM.x0 + 18, z: KICKER.z }, node(h, 'recovery'), { x: PODIUM.x0 - 2, z: round }, { x: HAUL_RAMP.x - 12, z: round }, { x: HAUL_RAMP.x + 6, z: round },
        { x: FENCE.x1 - 6, z: HAUL_RAMP.z }, node(h, 'south_yard'), { x: FENCE.x1 - 6, z: HAUL_RAMP.z }, { x: HAUL_RAMP.x + 6, z: round }, { x: HAUL_RAMP.x - 12, z: round }, { x: PODIUM.x0 - 2, z: round }, node(h, 'portal'), node(h, 'gate_jump')];
      const start = node(h, 'portal');
      const car = drive(h, 'sedan', start.x, start.z, -Math.PI / 2);
      for (const to of stops) {
        const r = h.goto(`${to.x},${to.z}`, { timeoutSec: 60, radius: 4 });
        expect(r.status === 'arrived', `the car should reach ${to.x}, ${to.z}: ${r.status} at ${show(car.pos)}`);
      }
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      for (const to of [...stops].reverse()) {
        const r = h.goto(`${to.x},${to.z}`, { fast: true });
        expect(r.status === 'arrived', `the player should walk to ${to.x}, ${to.z}: ${r.status} at ${show(me.pos)}`);
      }
      // no pocket between the props that a person can drop into and not walk out of
      const step = 0.5, cols = Math.floor((FENCE.x1 - FENCE.x0) / step), rows = Math.floor((FENCE.z1 - FENCE.z0) / step);
      const walls = h.sim.staticColliders.filter((b) => b.id.startsWith(WORKS_ID) && b.minY < 1.2 && b.maxY > 1.1); // what is lower can be jumped onto
      const free = (i: number, j: number) => {
        const x = FENCE.x0 + i * step, z = FENCE.z0 + j * step;
        return walls.every((b) => x < b.minX - 0.48 || x > b.maxX + 0.48 || z < b.minZ - 0.48 || z > b.maxZ + 0.48);
      };
      const open = new Set<number>();
      for (let i = 1; i < cols; i++) for (let j = 1; j < rows; j++) if (free(i, j)) open.add(i * 1000 + j);
      const from = Math.round((node(h, 'south_yard').x - FENCE.x0) / step) * 1000 + Math.round((node(h, 'south_yard').z - FENCE.z0) / step);
      expect(open.delete(from), 'the south yard should be free');
      for (const queue = [from]; queue.length;) {
        const at = queue.pop()!;
        for (const next of [at + 1, at - 1, at + 1000, at - 1000]) if (open.delete(next)) queue.push(next);
      }
      const [lost] = open;
      expect(!open.size, `${open.size} spots are walled in, one at ${FENCE.x0 + Math.floor(lost / 1000) * step}, ${FENCE.z0 + (lost % 1000) * step}`);
    },
  },
  {
    name: 'construction site (#643): nobody walks into the fence or the props, and the police can follow a car in',
    run: (h) => {
      const yard = node(h, 'recovery');
      const s = h.sim;
      const car = s.getLocalVehicle()!;
      h.cheatTeleport(yard.x, yard.z, 0, yard.yaw);
      s.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')) as Bake, pedestrianCrossings(s.city));
      const solid = s.staticColliders.filter((b) => b.id.startsWith(WORKS_ID) && b.minY < 1);
      expect(solid.length > pieces.filter((p) => p.y === 0).length + fence.length, 'the site should be solid');
      for (let i = 0; i < 60; i++) {
        s.career.heat = 0;
        h.wait(1);
        for (const p of s.population.people) {
          const inside = solid.find((b) => p.pos.x > b.minX && p.pos.x < b.maxX && p.pos.z > b.minZ && p.pos.z < b.maxZ);
          expect(!inside, `someone is standing in ${inside?.id}`);
        }
      }
      let nearest = Infinity;
      for (let i = 0; i < 90 && nearest > 30; i++) {
        s.career.heat = 3;
        car.health = car.maxHealth;
        h.wait(1);
        for (const a of s.agents) if (a.isPolice) nearest = Math.min(nearest, Math.hypot(a.pos.x - car.pos.x, a.pos.z - car.pos.z));
      }
      expect(nearest <= 30, `a cruiser should get to the yard (nearest ${nearest.toFixed(0)} m)`);
      expect(GATES.jump.z1 - GATES.jump.z0 > 8 && HAUL_RAMP.width >= 8, 'the ways in should take two cars abreast');
    },
  },
  {
    name: 'site: the camera keeps its distance when you drive under the podium and out again',
    run: (h) => {
      const z = (PODIUM.z0 + PODIUM.z1) / 2;
      for (const kind of ['sedan', 'van', 'pickup', 'truck'] as const) for (const way of [1, -1]) {
        const car = drive(h, kind, PODIUM.x0 - way * 16, z, (way * Math.PI) / 2);
        cameraStaysBack(h, car, way > 0 ? 'under the podium' : 'out from under it', () => (car.pos.x - PODIUM.x0) * way > 14);
      }
    },
  },
  {
    name: 'site: the camera keeps its distance on the way down to the tunnels and back out, in every kind of car',
    run: (h) => {
      const z = (PORTAL.z0 + PORTAL.z1) / 2, below = node(h, 'portal');
      for (const kind of ['sedan', 'exotic', 'van', 'pickup', 'truck'] as const) {
        const down = drive(h, kind, below.x - 16, z, Math.PI / 2);
        cameraStaysBack(h, down, 'down', () => down.pos.x > PORTAL.x1);
        const up = drive(h, kind, PORTAL.x1 + 6, z, -Math.PI / 2, -7);
        cameraStaysBack(h, up, 'back out', () => up.pos.x < below.x - 6);
      }
    },
  },
];

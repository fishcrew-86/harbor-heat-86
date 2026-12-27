import { CIVILIAN_TUNING as TUNING } from '../data/civilianConfig';
import type { AgentState, Vec3 } from '../data/types';
import { BotBodies, type BotBody } from '../sim/botBodies';
import { distXZ, querySupportSurface } from '../sim/math';
import { RADIUS } from '../sim/ragdoll';
import type { AgentHarness } from './agentHarness';
import { deliverFixture } from './storeFixture';

/** Killed officers, gang members and guards fall and lie there (#676). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const cop = (a: AgentState) => a.isPolice && !a.storeCrew;
const gang = (a: AgentState) => Boolean(a.gang);
const bodyOf = (h: AgentHarness, a: AgentState): BotBody => {
  const body = h.sim.botBodies.bodies.find((b) => b.agentId === a.id);
  expect(body, `${a.name} should leave a body`);
  return body;
};
const street = (h: AgentHarness) => {
  const { x, z, baseY, yaw = 0 } = h.sim.city.spawns.find((s) => s.id === 'spawn_police_1')!;
  return { at: { x, y: baseY, z }, yaw };
};

/** You with a pistol out, and one officer or gang member at `at`, on foot, one shot from death. Everyone else is far off. */
function faceOff(h: AgentHarness, pick: (a: AgentState) => boolean, at: Vec3, yaw = 0, gap = 5): AgentState {
  const { sim } = h, me = sim.getLocalAgent();
  if (sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  for (const it of sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  sim.career.dirtyCash = 100_000;
  deliverFixture(sim, 'sidearm');
  me.activeSlot = me.slots.findIndex(Boolean);
  me.masked = true;
  const bot = sim.agents.find((a) => a.isBot && !a.isFleetDriver && pick(a))!;
  const car = sim.vehicles.find((v) => v.id === bot.vehicleId);
  if (car) car.driverId = null;
  sim.vehicles = sim.vehicles.filter((v) => distXZ(v.pos, at) > 25 && v !== car);
  Object.assign(bot, { vehicleId: null, pos: { ...at }, vel: { x: 0, y: 0, z: 0 }, yaw: yaw + Math.PI, health: 10 });
  h.cheatTeleport(at.x - Math.sin(yaw) * gap, at.z - Math.cos(yaw) * gap, at.y, yaw);
  me.pitch = -0.05;
  Object.assign(bot, { pos: { ...at } });
  h.wait(1 / 60);
  return bot;
}

function shoot(h: AgentHarness, bot: AgentState): BotBody {
  for (let i = 0; i < 5 && bot.alive; i++) {
    h.press('fire');
    h.wait(0.3);
  }
  expect(!bot.alive, `${bot.name} should be dead`);
  return bodyOf(h, bot);
}

/** At rest, with every joint on or just above what is under it, and the body flat */
function expectLying(h: AgentHarness, { ragdoll: { asleep, points } }: BotBody, where: string, ground?: number): void {
  expect(asleep, `${where}: the body should have come to rest`);
  const gaps = points.map((p, i) => p.y - RADIUS[i] - (ground ?? querySupportSurface(h.sim.city, p.x, p.z, p.y - 0.9).y));
  expect(Math.min(...gaps) > -0.06, `${where}: a joint is ${(-Math.min(...gaps)).toFixed(2)} m under the ground`);
  expect(Math.min(...gaps) < 0.2, `${where}: the body hangs ${Math.min(...gaps).toFixed(2)} m up`);
  expect(Math.max(...gaps) < 0.75, `${where}: a joint is still ${Math.max(...gaps).toFixed(2)} m up`);
}

export const botBodyScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'bot ragdolls (#676): a shot officer or gang member falls away from the shot and lies on the ground',
    run: (h) => {
      const { at, yaw } = street(h);
      for (const pick of [cop, gang]) {
        h.reset(7);
        const bot = faceOff(h, pick, at, yaw);
        const { heat } = h.sim.career;
        const body = shoot(h, bot);
        expect(h.sim.career.heat === heat, 'the body brings no Heat of its own');
        expect(body.look.isPolice === bot.isPolice && body.look.gang === bot.gang, 'the body keeps who they were');
        h.wait(6);
        expectLying(h, body, bot.name);
        const [head] = body.ragdoll.points;
        const along = (head.x - at.x) * Math.sin(yaw) + (head.z - at.z) * Math.cos(yaw);
        expect(along > 0.2 && along < 3, `${bot.name} should fall away from the shot (${along.toFixed(2)} m)`);
      }
    },
  },
  {
    name: 'bot ragdolls (#676): an officer comes back on time, and the body stays where it fell',
    run: (h) => {
      const { at, yaw } = street(h);
      const bot = faceOff(h, cop, at, yaw);
      const body = shoot(h, bot);
      h.sim.career.heat = 0;
      const due = h.sim['policeRespawnTimers'].get(bot.id)!;
      expect(due > 24 && due <= 25, `back in 25 s, not ${due}`);
      h.wait(8);
      const lay = JSON.stringify(body.ragdoll.points);
      h.wait(due - 8 - 0.2);
      expect(!bot.alive, 'not back early');
      h.wait(0.4);
      expect(bot.alive && bot.vehicleId, 'back at the wheel on time');
      h.wait(2);
      expect(h.sim.botBodies.bodies.includes(body) && JSON.stringify(body.ragdoll.points) === lay, 'the body should not move with them');
      expect(h.sim.botBodies.bodies.length === 1, 'and there is one body');
    },
  },
  {
    name: 'bot ragdolls (#676): a body in sight fades away after three minutes, out of sight it just goes',
    run: (h) => {
      const { at, yaw } = street(h);
      const { bodies } = h.sim.botBodies;
      const body = shoot(h, faceOff(h, gang, at, yaw));
      h.wait(3);
      body.age = TUNING.bodyMinSec;
      h.wait(2);
      expect(bodies.includes(body) && body.fade === 1, 'a body you can see should stay');
      body.age = TUNING.bodyMaxSec;
      h.wait(TUNING.bodyFadeSec / 2);
      expect(body.fade > 0.3 && body.fade < 0.7, `it should be half gone (${body.fade})`);
      h.wait(TUNING.bodyFadeSec / 2 + 0.1);
      expect(!bodies.length, 'and then be gone');

      h.reset(7);
      const next = shoot(h, faceOff(h, gang, at, yaw));
      next.age = TUNING.bodyMinSec;
      const far = h.sim.city.spawns.find((s) => distXZ({ ...s, y: 0 }, at) > TUNING.sightRange + 20)!;
      h.cheatTeleport(far.x, far.z, far.baseY);
      h.wait(1);
      expect(!h.sim.botBodies.bodies.length, 'out of sight it should be cleared away');
    },
  },
  {
    name: 'bot ragdolls (#676): shot at the wheel they drop out beside the car, not inside it',
    run: (h) => {
      const { at, yaw } = street(h);
      const bot = faceOff(h, gang, at, yaw);
      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan')!;
      const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
      Object.assign(car, { pos: { ...at }, yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0, driverId: bot.id, impounded: false });
      bot.vehicleId = car.id;
      h.wait(0.1);
      h.sim['shootAgent'](bot, 100);
      h.wait(6);
      expect(!car.driverId && !bot.vehicleId, 'the car should be free');
      const body = bodyOf(h, bot);
      expectLying(h, body, 'beside the car');
      const { x, z } = body.pos, out = Math.abs((x - car.pos.x) * across.x + (z - car.pos.z) * across.z);
      expect(out > 0.9 && out < 3.5, `they should lie beside the car (${out.toFixed(2)} m from its middle)`);
    },
  },
  {
    name: 'bot ragdolls (#676): a car shoves a body along, and it comes to rest again',
    run: (h) => {
      const { at, yaw } = street(h);
      const body = shoot(h, faceOff(h, cop, at, yaw));
      h.wait(5);
      const lay = { ...body.pos }, { heat } = h.sim.career;
      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan')!, me = h.sim.getLocalAgent();
      const run = 9;
      Object.assign(car, { pos: { x: lay.x - Math.sin(yaw) * run, y: at.y, z: lay.z - Math.cos(yaw) * run }, yaw, driverId: me.id, impounded: false });
      car.vel = { x: Math.sin(yaw) * 12, y: 0, z: Math.cos(yaw) * 12 }; // synthetic fixture: a speed, not a place
      car.speed = 12;
      me.vehicleId = car.id;
      h.wait(1.2, { throttle: 0.4 });
      h.wait(8, { handbrake: true });
      expect(distXZ(lay, body.pos) > 0.3, `the car should shift the body (${distXZ(lay, body.pos).toFixed(2)} m)`);
      expectLying(h, body, 'after the car');
      expect(h.sim.career.heat <= heat, 'driving over a body is no new crime');
    },
  },
  {
    name: 'bot ragdolls (#676): a body lies on a roof, falls off its edge, and lies along a ramp',
    run: (h) => {
      const { city } = h.sim;
      const roof = city.buildings.find((b) => b.roofDriveable && b.height > 3)!;
      const top = roof.baseY + roof.height;
      const middle = { x: roof.x, y: top, z: roof.z };
      const up = shoot(h, faceOff(h, cop, middle, 0, 3));
      h.wait(6);
      expect(Math.abs(up.pos.y - top) < 0.05, `it should stay up on the roof (${up.pos.y.toFixed(1)} of ${top})`);
      expectLying(h, up, 'on the roof', top);

      h.reset(7);
      const edge = { ...middle, z: roof.z + roof.depth / 2 - 0.15 };
      const off = shoot(h, faceOff(h, cop, edge, 0, 3));
      h.wait(8);
      expect(off.ragdoll.asleep, 'it should have come to rest');
      const low = Math.min(...off.ragdoll.points.map((p) => p.y));
      expect(low < top - 1, `shot at the edge it should go over (lowest joint ${low.toFixed(1)}, roof ${top})`);

      h.reset(7);
      const ramp = city.ramps.find((r) => {
        const y = querySupportSurface(city, r.x, r.z, 3);
        return y.isRamp && y.normal.y < 0.99 && y.normal.y > 0.9;
      })!;
      const slope = { x: ramp.x, y: querySupportSurface(city, ramp.x, ramp.z, 3).y, z: ramp.z };
      const bot = faceOff(h, cop, slope);
      h.sim.botBodies.struck(bot.id, { ...slope, y: slope.y + 1.2 }, { x: 0, y: 0, z: 1 });
      h.sim['shootAgent'](bot, 100);
      h.wait(10);
      expectLying(h, bodyOf(h, bot), 'on the ramp');
    },
  },
  {
    name: 'bot ragdolls (#676): a Gem Exchange guard falls to the floor they stood on, upstairs too',
    run: (h) => {
      h.wait(0.2);
      const guard = h.sim.robbery.state.crew[0], { nodes } = h.sim.robbery.store.places!.walk;
      for (const spot of [nodes.floor_m, nodes.gallery]) {
        h.reset(7);
        if (h.sim.getLocalVehicle()) h.press('enter_exit');
        const n = h.sim.robbery.state.crew.find((c) => c.id === guard.id)!;
        h.cheatTeleport(spot.x, spot.z, spot.y);
        const own = h.sim.robbery.store.crew.body(n.id);
        Object.assign(n, { pos: { ...spot } });
        if (own) own.pos = { ...spot };
        h.wait(1 / 60);
        h.sim['shootAgent'](h.sim.agents.find((a) => a.id === n.id)!, 1000);
        h.wait(6);
        expect(n.pose === 'down', 'the guard should be down');
        const body = h.sim.botBodies.bodies.find((b) => b.agentId === n.id)!;
        expect(body, 'the guard should leave a body');
        expect(body.look.storeCrew === 'guard', 'still a guard to look at');
        expectLying(h, body, `at ${spot.y} m`, spot.y);

        // a friend who comes by later finds the guard lying there, and an officer who died before that is not dug up
        const late = new BotBodies(), dead = h.sim.agents.find((x) => x.id === n.id)!;
        late.step(1 / 60, [dead, { ...dead, id: 'long_gone', storeCrew: undefined }], () => h.sim['ragdollWorld']([]), () => true);
        expect(late.bodies.length === 1 && late.bodies[0].ragdoll.points.every((p) => p.y < spot.y + 1), 'already down for a newcomer');
      }
    },
  },
  {
    name: 'bot ragdolls (#676): a body in the water comes to rest, too many bodies thin out, and bodies are nobody to arrest you',
    run: (h) => {
      const { city } = h.sim, { at, yaw } = street(h);
      const boat = city.spawns.find((s) => querySupportSurface(city, s.x, s.z, s.baseY).isWater)!;
      const bot = faceOff(h, gang, { x: boat.x, y: city.waterY, z: boat.z });
      h.sim['shootAgent'](bot, 100);
      h.wait(12);
      const wet = bodyOf(h, bot).ragdoll;
      expect(wet.asleep && wet.inWater, 'the water should take the body');

      h.reset(7);
      const near = faceOff(h, cop, at, yaw, 1);
      const body = shoot(h, near);
      h.sim.career.heat = 2;
      const { agents } = h.sim;
      h.sim.agents = agents.filter((a) => a.isLocal || a === near);
      h.wait(8);
      expect(h.sim.career.heat > 0 && !h.sim.policeStop, 'a dead officer at your feet arrests nobody');
      h.sim.agents = agents;

      const { botBodies } = h.sim, world = () => h.sim['ragdollWorld']([]);
      const crowd = Array.from({ length: TUNING.maxBodies + 4 }, (_, i): AgentState => ({ ...near, id: `extra_${i}`, alive: true, pos: { ...at, x: at.x + i / 2 } }));
      const step = (times: number) => { for (let i = 0; i < times; i++) botBodies.step(1 / 60, crowd, world, () => true); };
      step(1);
      for (const a of crowd) a.alive = false;
      step(1);
      expect(botBodies.bodies[0] === body && botBodies.bodies.length === crowd.length + 1, 'all of them fall');
      step(60 * 5 * (TUNING.bodyFadeSec + 1));
      expect(botBodies.bodies.length === TUNING.maxBodies && !botBodies.bodies.includes(body), `the oldest should go first, down to ${TUNING.maxBodies}: ${botBodies.bodies.length}`);
    },
  },
];

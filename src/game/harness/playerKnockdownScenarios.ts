import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import { validateClientMessage } from '../../../server/validators';
import { KNOCKDOWN } from '../sim/playerKnockdown';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { startTraffic } from './sharedTrafficScenarios';
import { trafficKind } from '../sim/traffic';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;

/** You on foot on a straight road, and your empty car `gap` m behind you rolling at you at `speed` m/s */
function rollAt(h: AgentHarness, speed: number, gap = 10): VehicleState {
  const road = h.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
  h.cheatTeleport(road.x + 4, road.z, 0, 0);
  const car = h.sim.getLocalVehicle()!, me = h.sim.getLocalAgent();
  car.driverId = null;
  me.vehicleId = null;
  me.pos = { x: car.pos.x, y: car.pos.y, z: car.pos.z + gap };
  me.health = 100;
  car.yaw = 0;
  car.vel = { x: 0, y: 0, z: speed }; // synthetic fixture
  car.speed = speed;
  return car;
}

/** Steps until `done`, holding the car to its speed until it reaches you */
function until(h: AgentHarness, done: () => boolean, sec: number, what: string, car?: VehicleState, speed = 0): void {
  for (let t = 0; t < sec; t += DT) {
    if (car && !h.sim.knockdown.down) Object.assign(car, { vel: { x: 0, y: 0, z: speed }, speed });
    h.wait(DT);
    if (done()) return;
  }
  throw new Error(`${what} within ${sec}s`);
}

export const playerKnockdownScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'knockdown (#719): a fast car throws you limp and hurts you, and you get back up',
    run: (h) => {
      const car = rollAt(h, 12), me = h.sim.getLocalAgent(), from = { ...me.pos };
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 12);
      expect(me.health < 100 && me.health > 0, `a 12 m/s hit hurts but doesn't finish you (${me.health} HP)`);
      expect(h.sim.getSnapshot().knockdown?.ragdoll, 'the snapshot has your body');
      let high = 0;
      until(h, () => {
        const r = h.sim.knockdown.state?.ragdoll;
        if (r) high = Math.max(high, Math.min(...r.points.map((q) => q.y)) - me.pos.y);
        return !h.sim.knockdown.down;
      }, KNOCKDOWN.maxSec + 1, 'you should get back up');
      const thrown = Math.hypot(me.pos.x - from.x, me.pos.z - from.z);
      expect(thrown > 2, `you were thrown only ${thrown.toFixed(1)} m`);
      expect(high > 0.2, `every part of you should leave the ground, not just ${high.toFixed(2)} m`);
      const up = { ...me.pos };
      h.wait(1, { throttle: 1 });
      expect(Math.hypot(me.pos.x - up.x, me.pos.z - up.z) > 1, 'back up, you can walk again');
    },
  },
  {
    name: 'knockdown (#719): on the ground you can do nothing, not even look round',
    run: (h) => {
      const car = rollAt(h, 10), me = h.sim.getLocalAgent();
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 10);
      const yaw = me.yaw, slots = [...me.slots];
      h.wait(0.3, { lookDeltaX: 40, fireSidearm: true, enterExitVehicle: true, interact: true, selectSlot: 2 });
      expect(h.sim.knockdown.down && !me.vehicleId && me.yaw === yaw && me.slots.join() === slots.join(), 'nothing gets through');
    },
  },
  {
    name: 'knockdown (#719): a slow car only nudges you',
    run: (h) => {
      const car = rollAt(h, 2, 4), me = h.sim.getLocalAgent();
      for (let t = 0; t < 3; t += DT) {
        Object.assign(car, { vel: { x: 0, y: 0, z: 2 }, speed: 2 }); // synthetic fixture
        h.wait(DT);
        expect(!h.sim.knockdown.down, 'walking pace never knocks you down');
      }
      expect(me.health === 100, `a nudge doesn't hurt (${me.health} HP)`);
      expect(me.pos.z > car.pos.z || Math.abs(me.pos.x - car.pos.x) > 1, 'you are pushed out of its way');
    },
  },
  {
    name: 'knockdown (#719): a hit that takes all your health keeps you down longer, and you get up on low health',
    run: (h) => {
      const car = rollAt(h, 22, 14), me = h.sim.getLocalAgent();
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 22);
      const at = h.sim.elapsedSec;
      expect(me.health === 0 && h.sim.knockdown.state!.out, `22 m/s takes all your health (${me.health} HP)`);
      until(h, () => !h.sim.knockdown.down, KNOCKDOWN.maxSec + 1, 'you should get back up');
      expect(h.sim.elapsedSec - at > KNOCKDOWN.downSec + KNOCKDOWN.outSec, 'knocked out, you lie there longer');
      const hp: number = me.health;
      expect(me.alive && hp === KNOCKDOWN.wakeHealth, `you get up on ${KNOCKDOWN.wakeHealth} HP, not ${me.health}`);
      expect(h.sim.career.cleanCash >= 0 && me.slots.length === 3, 'it costs nothing else');
    },
  },
  {
    name: 'knockdown (#719): arrested on the ground, you are taken to the Hideout and stay there on your feet',
    run: (h) => {
      const car = rollAt(h, 12), me = h.sim.getLocalAgent();
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 12);
      h.wait(0.5);
      (h.sim as unknown as { triggerBusted(a: typeof me): void }).triggerBusted(me);
      const home = { ...me.pos };
      expect(!h.sim.knockdown.down, 'an arrest ends the knockdown');
      h.wait(1);
      const off = Math.hypot(me.pos.x - home.x, me.pos.z - home.z);
      expect(off < 1, `you should stay where the arrest left you, not ${off.toFixed(0)} m off with the body`);
    },
  },
  {
    name: 'knockdown (#719): arrested while knocked out, you are not left on 0 HP',
    run: (h) => {
      const car = rollAt(h, 22, 14), me = h.sim.getLocalAgent();
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 22);
      expect(me.health === 0, `22 m/s takes all your health (${me.health} HP)`);
      (h.sim as unknown as { triggerBusted(a: typeof me): void }).triggerBusted(me);
      h.wait(0.5);
      const hp: number = me.health;
      expect(hp === KNOCKDOWN.wakeHealth, `you are at the Hideout on ${KNOCKDOWN.wakeHealth} HP, not ${hp}`);
    },
  },
  {
    name: 'knockdown (#719): on the ground you no longer aim, and no [E] prompt is offered',
    run: (h) => {
      const car = rollAt(h, 10), me = h.sim.getLocalAgent();
      me.masked = true;
      for (let t = 0; t < 3 && !h.sim.knockdown.down; t += DT) {
        Object.assign(car, { vel: { x: 0, y: 0, z: 10 }, speed: 10 }); // synthetic fixture
        h.wait(DT, { aim: true });
      }
      expect(h.sim.knockdown.down, 'the car should knock you down');
      h.wait(0.1, { aim: true });
      expect(!me.aiming, 'the aim is dropped');
      for (let t = 0; t < 1; t += DT) {
        h.wait(DT);
        const prompt = h.sim.getSnapshot().contextPrompt;
        expect(prompt === null, `nothing can be pressed, so nothing is offered: "${prompt}"`);
      }
    },
  },
  {
    name: 'knockdown (#719): thrown by a car during a police stop on foot is not running from it',
    run: (h) => {
      const car = rollAt(h, 12), me = h.sim.getLocalAgent(), sim = h.sim as unknown as { policeStop: object | null };
      h.sim.career.heat = 0;
      sim.policeStop = { carId: null, anchor: { ...me.pos }, pullOverSec: 4, progress: 0, rate: 0 }; // synthetic fixture
      until(h, () => h.sim.knockdown.down, 3, 'the car should knock you down', car, 12);
      const from = { ...me.pos };
      h.wait(1.5);
      expect(Math.hypot(me.pos.x - from.x, me.pos.z - from.z) > 2, 'you were thrown clear of the spot');
      expect(h.sim.career.heat === 0 && sim.policeStop, `the stop goes on and brings no Heat (${h.sim.career.heat})`);
    },
  },
  {
    name: 'knockdown (#719): friends see you lying there, the crew server passes it on, and see you get up',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent(), car = a.sim.getLocalVehicle()!;
      Object.assign(car, { driverId: null });
      me.vehicleId = null;
      room.tick(0.3);
      a.sim.knockdown.knock(me, { ...me.pos, y: me.pos.y + 0.5 }, { x: 4, y: 2, z: 0 }, false); // synthetic fixture
      room.tick(0.5);
      const seen = b.sim.getSnapshot().peers.find((p) => p.name === me.name);
      expect(seen?.fallen?.length === 45 && seen.fallen.every(Number.isInteger), `b should get your body: ${JSON.stringify(seen?.fallen)}`);
      const ok = (fallen: unknown) => {
        const m = validateClientMessage({ type: 'state', payload: { ...seen, fallen } });
        return m.ok && m.msg.type === 'state' && Boolean(m.msg.payload.fallen);
      };
      expect(ok(seen.fallen) && !ok(seen.fallen.slice(1)) && !ok(seen.fallen.map(() => 9999)) && !ok(seen.fallen.map(() => 0.5)), 'the server checks the body');
      for (let t = 0; t < KNOCKDOWN.maxSec + 2 && a.sim.knockdown.down; t += 0.25) room.tick(0.25);
      room.tick(0.5);
      expect(!a.sim.knockdown.down, 'a got up');
      expect(!b.sim.getSnapshot().peers.find((p) => p.name === me.name)?.fallen, 'b sees them standing again');
    }),
  },
  {
    name: "knockdown (#719): a friend's car knocks you down",
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent(), mine = a.sim.getLocalVehicle()!;
      Object.assign(mine, { driverId: null, pos: { ...mine.pos, x: mine.pos.x + 30 } });
      me.vehicleId = null;
      const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
      me.pos = { x: road.x + 4, y: 0, z: road.z + 10 };
      b.cheatTeleport(road.x + 4, road.z, 0, 0);
      const theirs = b.sim.getLocalVehicle()!;
      for (let t = 0; t < 3 && !a.sim.knockdown.down; t += DT) {
        Object.assign(theirs, { vel: { x: 0, y: 0, z: 9 }, speed: 9, yaw: 0 }); // synthetic fixture
        room.tick(DT);
      }
      expect(a.sim.knockdown.down && me.health < 100, `b's car should knock a down (${me.health} HP)`);
      expect(a.sim.sandbox.eventLog.some((e) => e.text.includes(`${b.sim.getLocalAgent().name}'s car`)), 'a is told whose car it was');
    }),
  },
  {
    name: "knockdown (#719): on a slow connection a friend's car hits you when you see it reach you, not once it has gone by",
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 75 }), b = room.join('b', { delayMs: 75 });
      const me = a.sim.getLocalAgent(), mine = a.sim.getLocalVehicle()!;
      Object.assign(mine, { driverId: null, pos: { ...mine.pos, x: mine.pos.x + 30 } });
      me.vehicleId = null;
      const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
      me.pos = { x: road.x + 4, y: 0, z: road.z + 40 };
      b.cheatTeleport(road.x + 4, road.z - 10, 0, 0);
      room.tick(1.5); // the delay is known by now
      const theirs = b.sim.getLocalVehicle()!, reach = VEHICLE_ARCHETYPES[theirs.archetype].length / 2;
      let seen: RemotePeerMotion | null = null;
      for (let t = 0; t < 5 && !a.sim.knockdown.down; t += DT) {
        Object.assign(theirs, { vel: { x: 0, y: 0, z: 18 }, speed: 18, yaw: 0 }); // synthetic fixture
        room.tick(DT);
        const packet = a.sim.roomSync.peers.get('b')!;
        seen ??= createRemotePeerMotion(packet);
        stepRemotePeerMotion(seen, packet, DT, a.sim.city);
      }
      expect(a.sim.knockdown.down, "b's car should knock a down");
      const past = seen!.pos.z + reach - me.pos.z;
      expect(Math.abs(past) < 1, `its bumper should be at you when it hits, not ${past.toFixed(1)} m past`);
    }),
  },
  {
    name: "knockdown (#719): a friend's traffic (#764) knocks you down, a long pickup too",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a);
      room.tick(4);
      startTraffic(b);
      room.tick(1);
      expect(b.sim.sharedTraffic.following, "b shows a's traffic");
      const me = b.sim.getLocalAgent();
      b.sim.getLocalVehicle()!.driverId = null;
      me.vehicleId = null;
      const pickup = () => b.sim.traffic!.cars.find((c) => trafficKind(c.id) === 'pickup' && c.speed > 6);
      for (let t = 0; t < 30 && !pickup(); t += 0.5) room.tick(0.5);
      const car = pickup();
      expect(car, 'a pickup should drive by');
      // stepped out right in front of it: a's car has no time to stop for b
      const ahead = VEHICLE_ARCHETYPES.pickup.length / 2 + 0.6;
      me.pos = { x: car.pos.x + Math.sin(car.yaw) * ahead, y: car.pos.y, z: car.pos.z + Math.cos(car.yaw) * ahead };
      me.health = 100;
      for (let t = 0; t < 1 && !b.sim.knockdown.down; t += DT) room.tick(DT);
      expect(b.sim.knockdown.down && me.health < 100, `it should knock b down, not push them along (${me.health} HP)`);
    }),
  },
];

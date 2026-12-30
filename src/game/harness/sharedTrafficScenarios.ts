import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import type { Vec3 } from '../data/types';
import { createPopulation } from '../sim/pedestrians';
import { TrafficFleet } from '../sim/traffic';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { coop, type CoopRoom } from './coopRoom';

/**
 * One traffic for the whole town (#764): the game whose traffic has been going longest tells the others, who show the
 * same cars in the same places and run into them there. A friend who runs into one tells that game, whose car stops.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Each game's town gets its people and its traffic, as every browser starts them once the street data has loaded */
export function startTraffic(...hs: AgentHarness[]): void {
  const nav = JSON.parse(readFileSync(navFile, 'utf8'));
  for (const h of hs) {
    const crossings = pedestrianCrossings(h.sim.city);
    h.sim.population ??= createPopulation(nav, crossings, 20);
    h.sim.traffic = new TrafficFleet(nav.lanes, crossings, 15);
  }
}

const carsOf = (h: AgentHarness) => h.sim.traffic!.cars;
const leaderOf = (h: AgentHarness) => h.sim.sharedTraffic.leader;

/** How far apart two games have the same cars, at most, and how many they share */
function apart(a: AgentHarness, b: AgentHarness): { most: number; shared: number } {
  let most = 0, shared = 0;
  for (const car of carsOf(a)) {
    const other = carsOf(b).find((c) => c.id === car.id);
    if (!other) continue;
    shared++;
    most = Math.max(most, gap(car.pos, other.pos));
  }
  return { most, shared };
}

/** Plays `sec`, and gives the farthest the two games had any shared car apart at each tenth of a second */
function watch(room: CoopRoom, a: AgentHarness, b: AgentHarness, sec: number): { most: number; least: number } {
  let most = 0, least = Infinity;
  for (let t = 0; t < sec; t += 0.1) {
    room.tick(0.1);
    const seen = apart(a, b);
    most = Math.max(most, seen.most);
    least = Math.min(least, seen.shared);
  }
  return { most, least };
}

const moving = (h: AgentHarness) => carsOf(h).filter((c) => c.speed > 3).length;
/** How many snapshots this player's game has sent (a relay may carry each one more than once) */
const trafficFrom = (room: CoopRoom, name: string) =>
  new Set(room.sent.filter((s) => s.from === name && s.msg.type === 'traffic').map((s) => (s.msg.traffic as { age: number }).age)).size;

export const sharedTrafficScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...(['server', 'relay'] as const).map((link) => ({
    name: `shared traffic (#764): two players see the same cars, within half a metre (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a);
      room.tick(4);
      // b's street data loads later: its own traffic starts where a's did, 4 s ago
      startTraffic(b);
      room.tick(0.5);
      expect(leaderOf(b) === 'a' && leaderOf(a) === null, `b should show a's traffic, but follows ${leaderOf(b)}, and a follows ${leaderOf(a)}`);
      const fromB = trafficFrom(room, 'b');
      const { most, least } = watch(room, a, b, 6);
      expect(least === 15 && most < 0.5, `the same 15 cars within half a metre, but ${least} were shared and the farthest was ${most.toFixed(2)} m off`);
      expect(moving(a) >= 3 && moving(b) >= 3, `the cars should be going: ${moving(a)} in a's town, ${moving(b)} in b's`);
      const sent = trafficFrom(room, 'a');
      room.tick(1);
      const rate = trafficFrom(room, 'a') - sent;
      expect(rate >= 8 && rate <= 12, `about ten snapshots a second, but ${rate}`);
      expect(trafficFrom(room, 'b') === fromB, 'b shows a\'s traffic, so tells nobody of any');
    }),
  })),
  {
    name: 'shared traffic (#764): a late joiner gets the town\'s traffic, and the town keeps it',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(10);
      const c = room.join('c');
      startTraffic(c);
      room.tick(0.5);
      expect(leaderOf(c) === 'a' && leaderOf(b) === 'a' && leaderOf(a) === null, `c follows ${leaderOf(c)}, b ${leaderOf(b)}, a ${leaderOf(a)}`);
      const ac = watch(room, a, c, 3), ab = apart(a, b);
      expect(ac.least === 15 && ac.most < 0.5 && ab.most < 0.5, `c should have a's cars: ${ac.least} shared, ${ac.most.toFixed(2)} m off; b ${ab.most.toFixed(2)} m off`);
      expect(c.sim.sharedTraffic.age > 9, `c's traffic takes the town's age, not ${c.sim.sharedTraffic.age.toFixed(1)} s`);
    }),
  },
  {
    name: 'shared traffic (#764): when the owner leaves, the next player runs the cars on from where they were',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      startTraffic(a, b, c);
      room.tick(5);
      expect(leaderOf(b) === 'a' && leaderOf(c) === 'a', 'a runs the traffic');
      const before = new Map(carsOf(b).map((car) => [car.id, { ...car.pos }]));
      room.leave(a);
      let jump = 0;
      for (let t = 0; t < 3; t += 0.05) {
        room.tick(0.05);
        for (const car of carsOf(b)) {
          const was = before.get(car.id);
          if (was) jump = Math.max(jump, gap(was, car.pos));
          before.set(car.id, { ...car.pos });
        }
      }
      expect(jump < 1.5, `no car jumps when b takes over: one moved ${jump.toFixed(2)} m in a twentieth of a second`);
      expect(leaderOf(b) === null && leaderOf(c) === 'b', `b should run it and c follow b, but b follows ${leaderOf(b)} and c ${leaderOf(c)}`);
      const travelled = carsOf(b).reduce((sum, car) => sum + car.travel, 0);
      room.tick(3);
      expect(carsOf(b).reduce((sum, car) => sum + car.travel, 0) > travelled + 30, 'b\'s traffic keeps driving');
      const { most, least } = watch(room, b, c, 2);
      expect(least === 15 && most < 0.5, `c shows b's cars: ${least} shared, ${most.toFixed(2)} m off`);
    }),
  },
  {
    name: 'shared traffic (#764): a car halfway round a corner when the owner leaves drives on',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(3);
      const turning = () => carsOf(b).find((c) => c.s > c.path.length + 2 && c.s < c.path.total - 4 && c.speed > 2);
      for (let i = 0; i < 400 && !turning(); i++) room.tick(0.1);
      const car = turning();
      expect(car, 'a car in the middle of a junction');
      const trips = car.lane;
      room.leave(a);
      room.tick(5);
      expect(leaderOf(b) === null, 'b runs the traffic');
      expect(car.lane !== trips, `the car should be round the corner, but stands still in the junction at ${car.speed.toFixed(1)} m/s`);
    }),
  },
  {
    name: 'shared traffic (#764): two games with traffic about a second apart in age settle on one owner, on a slow line too',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      startTraffic(a, b);
      a.sim.sharedTraffic.age = 100;
      b.sim.sharedTraffic.age = 101;
      room.tick(4);
      expect([leaderOf(a), leaderOf(b)].filter((l) => l === null).length === 1, `one of them runs the traffic, but a follows ${leaderOf(a)} and b ${leaderOf(b)}`);
      const { most } = watch(room, a, b, 2);
      expect(most < 2.5, `they should see the same cars, but one was ${most.toFixed(1)} m off`);
    }),
  },
  {
    name: 'shared traffic (#764): a stolen car\'s place in traffic never starts again next to a friend',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(2);
      const lanes: { start: Vec3; end: Vec3 }[] = JSON.parse(readFileSync(navFile, 'utf8')).lanes;
      const spots = lanes.map((l) => ({ x: l.start.x + (l.end.x - l.start.x) * 0.4, y: 0, z: l.start.z + (l.end.z - l.start.z) * 0.4 }));
      const me = a.sim.getLocalAgent(), friend = b.sim.getLocalAgent();
      const car = carsOf(a)[0];
      /** Where its place in traffic would start again with no friends about */
      const farthest = () => {
        const taken = [...a.sim.vehicles, ...a.sim.population!.people, ...carsOf(a).filter((c) => c !== car)];
        const free = spots.filter((p, i) => taken.every((o) => gap(o.pos, p) >= 12) && !carsOf(a).some((c) => c !== car && c.lane === i));
        return free.sort((p, q) => gap(q, car.pos) - gap(p, car.pos))[0];
      };
      const beside = () => {
        car.speed = 0;
        Object.assign(me, { vehicleId: null, pos: { x: car.pos.x + Math.cos(car.yaw) * 1.8, y: 0, z: car.pos.z - Math.sin(car.yaw) * 1.8 }, yaw: car.yaw - Math.PI / 2 });
      };
      for (let i = 0; i < 50 && !(friend.vehicleId === null && gap(friend.pos, farthest()) < 1); i++) {
        Object.assign(friend, { vehicleId: null, pos: { ...farthest() } });
        beside();
        room.tick(0.1);
      }
      const spot = farthest();
      expect(gap(friend.pos, spot) < 1, 'b stands where the car would go');
      beside();
      room.tick(1 / 60, [[a, { interact: true }]]);
      expect(a.sim.getLocalVehicle()?.isStolen, `a should have taken the car, prompt: ${a.observe().prompt}`);
      expect(gap(car.pos, friend.pos) > 30, `the car turned up ${gap(car.pos, friend.pos).toFixed(1)} m from b`);
    }),
  },
  {
    name: 'shared traffic (#764): a jammed car never vanishes while a friend down the street looks at it',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(1);
      const lanes: { start: Vec3; end: Vec3 }[] = JSON.parse(readFileSync(navFile, 'utf8')).lanes;
      const me = a.sim.getLocalAgent();
      const car = carsOf(a).filter((c) => c.path.length > 90).sort((c, d) => gap(d.pos, me.pos) - gap(c.pos, me.pos))[0];
      const { start, end } = lanes[car.lane], long = gap(start, end);
      expect(gap(car.pos, me.pos) > 150, 'a is far away');
      // on foot, looking the other way
      Object.assign(me, { vehicleId: null, yaw: Math.atan2(me.pos.x - car.pos.x, me.pos.z - car.pos.z) });
      // b stands in the same street, 45 m on, on foot
      Object.assign(b.sim.getLocalAgent(), { vehicleId: null, pos: { x: car.pos.x + (end.x - start.x) / long * 45, y: 0, z: car.pos.z + (end.z - start.z) / long * 45 } });
      room.tick(0.2);
      const { x, z } = car.pos;
      Object.assign(car, { halt: 100, speed: 0, stopped: 44.9 });
      room.tick(3);
      expect(Math.hypot(car.pos.x - x, car.pos.z - z) < 15, 'the car vanished in front of b');
      Object.assign(b.sim.getLocalAgent(), { pos: { ...me.pos } });
      room.tick(3);
      expect(Math.hypot(car.pos.x - x, car.pos.z - z) > 90, 'with nobody there it finds another way');
    }),
  },
  {
    name: 'shared traffic (#764): alone, a game runs its own traffic and tells nobody',
    run: coop('server', (room) => {
      const a = room.join('a');
      startTraffic(a);
      const solo = new TrafficFleet(JSON.parse(readFileSync(navFile, 'utf8')).lanes, pedestrianCrossings(a.sim.city), 15);
      expect(JSON.stringify(solo.rows()) === JSON.stringify(a.sim.traffic!.rows()), 'the town starts as before');
      room.tick(5);
      expect(leaderOf(a) === null && !trafficFrom(room, 'a'), 'no traffic sent with nobody to tell');
      expect(moving(a) >= 3, `a's own cars drive: ${moving(a)} moving`);
      const car = carsOf(a)[0];
      expect(!a.sim.traffic!.bump(car.id, { x: car.pos.x + 50, z: car.pos.z }), 'a bump far from the car stops nothing'); // synthetic fixture
    }),
  },
  {
    name: 'shared traffic (#764): a guest running into a traffic car tells the owner, whose car stops for them',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(3);
      expect(leaderOf(b) === 'a', 'b follows a');
      let target = carsOf(b).find((c) => c.speed > 6);
      for (let i = 0; i < 40 && !target; i++) {
        room.tick(0.25);
        target = carsOf(b).find((c) => c.speed > 6);
      }
      expect(target, 'a car on the move');
      const mine = b.sim.getLocalVehicle();
      expect(mine, 'b should be at the wheel');
      // b's car drives along behind it, so that a knows where b is, then closes in fast
      const behind = (speed: number) => {
        const fx = Math.sin(target!.yaw), fz = Math.cos(target!.yaw);
        Object.assign(mine, { pos: { x: target!.pos.x - fx * 4.2, y: 0, z: target!.pos.z - fz * 4.2 }, yaw: target!.yaw, speed });
        mine.vel = { x: fx * speed, y: 0, z: fz * speed };
        Object.assign(b.sim.getLocalAgent(), { pos: { ...mine.pos } });
      };
      behind(target.speed - 2);
      room.tick(0.4);
      expect(!room.sent.some((s) => s.msg.type === 'traffic_bump'), 'no bump before b gets there');
      behind(target.speed + 6);
      const id = target.id;
      room.tick(0.2, [[b, { throttle: 1 }]]);
      const bumps = room.sent.filter((s) => s.from === 'b' && s.msg.type === 'traffic_bump');
      expect(bumps.length >= 1 && bumps.length <= 2, `b should tell a once or twice, but told ${bumps.length} times`);
      const owners = carsOf(a).find((c) => c.id === id)!;
      expect(owners.speed === 0, `a's car should stop for b, but goes at ${owners.speed.toFixed(1)} m/s`);
      room.tick(0.3);
      expect(carsOf(b).find((c) => c.id === id)!.speed === 0, 'and b sees it stopped');
    }),
  },
  {
    name: 'shared traffic (#764): the server refuses bad traffic, and a game ignores traffic that does not fit its town',
    run: coop('server', (room) => {
      const ok = (traffic: unknown) => validateClientMessage({ type: 'traffic', traffic }).ok;
      const row = [0, 1, 0, 500, 1200, 1, 0, 0, 0, 0, 0, 0];
      expect(ok({ age: 3, cars: [row] }), 'a good snapshot passes');
      const bad: [unknown, string][] = [
        [{ age: -1, cars: [row] }, 'negative age'],
        [{ age: NaN, cars: [row] }, 'no age'],
        [{ age: 3 }, 'no cars'],
        [{ age: 3, cars: [row.slice(1)] }, 'short row'],
        [{ age: 3, cars: [[...row, 0]] }, 'long row'],
        [{ age: 3, cars: [[0, 1, 0, 500.5, 1200, 1, 0, 0, 0, 0, 0, 0]] }, 'fractions'],
        [{ age: 3, cars: [[0, -1, 0, 500, 1200, 1, 0, 0, 0, 0, 0, 0]] }, 'negative lane'],
        [{ age: 3, cars: [[0, 1, 0, 500, 99_000, 1, 0, 0, 0, 0, 0, 0]] }, 'too fast'],
        [{ age: 3, cars: [[0, 1, 0, 500, 1200, 8, 0, 0, 0, 0, 0, 0]] }, 'unknown flags'],
        [{ age: 3, cars: [[0, 1, 0, '500', 1200, 1, 0, 0, 0, 0, 0, 0]] }, 'a string'],
        [{ age: 3, cars: [row, row] }, 'the same car twice'],
        [{ age: 3, cars: Array.from({ length: 41 }, (_, i) => [i, ...row.slice(1)]) }, 'too many cars'],
      ];
      for (const [traffic, why] of bad) expect(!ok(traffic), `the server let through ${why}`);
      const bump = (b: unknown) => validateClientMessage({ type: 'traffic_bump', bump: b }).ok;
      expect(bump({ id: 3, at: { x: 1, y: 0, z: 2 }, speed: 5 }), 'a good bump passes'); // synthetic fixture
      for (const b of [{ id: -1, at: { x: 1, y: 0, z: 2 }, speed: 5 }, { id: 3, at: { x: 1, y: 0 }, speed: 5 }, { id: 3, at: { x: 1, y: 0, z: 2 }, speed: 500 }, { id: 1.5, at: { x: 1, y: 0, z: 2 }, speed: 5 }]) // synthetic fixture
        expect(!bump(b), `the server let through the bump ${JSON.stringify(b)}`);

      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      room.tick(0.5);
      expect(leaderOf(b) === 'a', 'b follows a');
      // c's game is older, but says nonsense: the server drops it, and nobody follows it
      const c = room.join('c');
      const before = JSON.stringify(b.sim.traffic!.rows());
      c.sim.roomSync.sendTraffic({ age: 2000, cars: [[0, 1, 0, 500, 99_000, 1, 0, 0, 0, 0, 0, 0]] });
      c.sim.roomSync.sendTraffic({ age: 2000, cars: [[0, 1, 0, 'x', 0, 0, 0, 0, 0, 0, 0, 0]] } as never);
      // past the server, but a lane this town hasn't got: the games leave it alone
      c.sim.roomSync.sendTraffic({ age: 2000, cars: [[0, 99_000, 0, 500, 1200, 1, 0, 0, 0, 0, 0, 0]] });
      b.sim.roomSync.sendTrafficBump({ id: 0, at: { x: 9000, y: 0, z: 9000 }, speed: 30 }); // synthetic fixture
      room.tick(0.05);
      expect(leaderOf(b) === 'a' && leaderOf(a) === null, `bad traffic took over: b follows ${leaderOf(b)}, a follows ${leaderOf(a)}`);
      expect(carsOf(b).length === 15 && before.length > 2, 'b still has its cars');
      expect(!carsOf(a).some((car) => car.halt), 'a bump from across the map stops nothing');
      room.leave(c);
    }),
  },
];

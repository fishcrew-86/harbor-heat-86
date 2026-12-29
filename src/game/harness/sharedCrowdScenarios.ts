import { readFileSync } from 'node:fs';
import { GUNS } from '../data/gunConfig';
import { HOLD_UP, walletCash } from '../data/civilianConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import type { PlayerInput, Vec3 } from '../data/types';
import { castRay } from '../sim/ballistics';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { createPopulation, type Pedestrian } from '../sim/pedestrians';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { coop, type CoopRoom } from './coopRoom';

/**
 * One crowd for the whole town (#663): the game that has run its crowd longest tells the others, who show it as told.
 * Whoever hits, holds up or robs someone sees it at once, and the crowd's owner makes it so for everyone.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const HURT = new Set<Pedestrian['state']>(['stumbling', 'ragdoll', 'down', 'gettingUp', 'returning', 'dead']);
const AIM: Partial<PlayerInput> = { aim: true };
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** The same 20 people in each game's town, as every browser starts them */
function crowds(...hs: AgentHarness[]): void {
  const nav = JSON.parse(readFileSync(navFile, 'utf8'));
  for (const h of hs) h.sim.population = createPopulation(nav, pedestrianCrossings(h.sim.city), 20);
}

/** Whoever is nearest this player, unhurt: near enough to be hit */
function nearest(h: AgentHarness): Pedestrian {
  const at = h.sim.getLocalAgent().pos;
  return h.sim.population!.people.filter((p) => p.state !== 'dead').sort((p, q) => gap(p.pos, at) - gap(q.pos, at))[0];
}

const personIn = (h: AgentHarness, id: number): Pedestrian | undefined => h.sim.population!.people.find((p) => p.id === id);
const leaderOf = (h: AgentHarness) => h.sim.sharedCrowd.leader;

/** How far apart two games have the same people, at most, and how many they share */
function apart(a: AgentHarness, b: AgentHarness): { most: number; shared: number } {
  let most = 0, shared = 0;
  for (const p of a.sim.population!.people) {
    const q = personIn(b, p.id);
    if (!q) continue;
    shared++;
    most = Math.max(most, gap(p.pos, q.pos));
  }
  return { most, shared };
}

/**
 * Someone standing still on the pavement in the owner's town, and a clear spot `metres` behind them for `h`, facing
 * them. Directions in `not` are taken.
 */
function behind(room: CoopRoom, owner: AgentHarness, h: AgentHarness, metres: number, not: number[] = [], index = 0) {
  const pop = owner.sim.population!, person = pop.people[index];
  for (let i = 0; i < 60 && !pop.onPavement(person.pos.x, person.pos.z); i++) room.tick(0.5);
  const spot = { ...person.pos };
  for (const p of room.players) {
    const vs = p.h.sim.vehicles;
    for (const v of vs.filter((v) => !v.driverId && v.id !== p.h.sim.getLocalVehicle()?.id && gap(v.pos, spot) < metres + 6)) vs.splice(vs.indexOf(v), 1);
  }
  const rays = { colliders: h.sim.staticColliders, vehicles: [], agents: [], ignoreAgentId: null };
  for (let i = 0; i < 16; i++) {
    const yaw = (i * Math.PI) / 8, dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (not.some((y) => Math.abs(Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw))) < 1)) continue;
    const from = { x: spot.x - dx * metres, y: spot.y, z: spot.z - dz * metres };
    if (castRay(rays, { ...from, y: spot.y + 1.2 }, { x: dx, y: 0, z: dz }, metres).kind !== 'none') continue;
    if (castRay(rays, { ...from, y: spot.y + 0.6 }, { x: dx, y: 0, z: dz }, metres).kind !== 'none') continue;
    pop.place(person.id, spot, 20);
    return { id: person.id, spot, from, yaw };
  }
  throw new Error(`nowhere clear ${metres} m behind person ${person.id}`);
}

/** On foot with a loaded pistol, masked, standing at `at` and facing `yaw` */
function armed(room: CoopRoom, h: AgentHarness, at: Vec3, yaw: number): void {
  const me = h.sim.getLocalAgent(), car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  Object.assign(me, { vehicleId: null, insideBuildingId: null, pos: { ...at }, vel: { x: 0, y: 0, z: 0 }, yaw, pitch: 0, masked: true });
  me.slots = [null, null, null];
  me.activeSlot = 0;
  const gun = createItem('sidearm', me.pos);
  gun.ammo = GUNS.sidearm.magazine;
  h.sim.items.push(gun);
  giveItemToAgent(me, gun);
  room.recount(h);
}

/** This player's car `metres` short of the spot, nose toward it, with them at the wheel */
function lineUp(h: AgentHarness, spot: Vec3, from: Vec3, yaw: number): void {
  const car = h.sim.getLocalVehicle();
  expect(car, 'should be at the wheel');
  Object.assign(car, { pos: { ...from }, yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
  Object.assign(h.sim.getLocalAgent(), { pos: { ...from }, yaw });
  expect(gap(spot, from) > 5, 'room for the car to get going');
}

function drive(room: CoopRoom, h: AgentHarness, speed: number, sec: number): void {
  const car = h.sim.getLocalVehicle()!;
  car.vel = { x: Math.sin(car.yaw) * speed, y: 0, z: Math.cos(car.yaw) * speed }; // synthetic fixture
  car.speed = speed;
  room.tick(sec, [[h, { throttle: 1 }]]);
}

export const sharedCrowdScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...(['server', 'relay'] as const).map((link) => ({
    name: `shared crowd (#663): every game in town shows the same people in the same places (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      // b's town goes its own way for a while, as a guest's did before
      room.tick(3);
      expect(leaderOf(b) === 'a' && leaderOf(a) === null, `b should show a's crowd, but follows ${leaderOf(b)}, and a follows ${leaderOf(a)}`);
      const { most, shared } = apart(a, b);
      expect(shared === 20 && most < 0.5, `the same 20 people within half a metre, but ${shared} are shared and the farthest is ${most.toFixed(2)} m off`);
      const moving = a.sim.population!.people.filter((p) => p.speed > 0.3).length;
      expect(moving > 3, `people should still walk, but only ${moving} do`);
      const bytes = JSON.stringify(room.sent.filter((m) => m.msg.type === 'crowd').at(-1)?.msg).length;
      expect(bytes < 4000, `a crowd of 20 should be small, but is ${bytes} bytes`);
    }),
  })),
  {
    name: "shared crowd (#663): a passenger sees the driver run over the same person, and hears it",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const { id, spot, from, yaw } = behind(room, a, a, 14);
      lineUp(a, spot, from, yaw);
      const car = a.sim.getLocalVehicle()!;
      Object.assign(b.sim.getLocalAgent(), { vehicleId: null, pos: { x: from.x + Math.cos(yaw) * 2, y: from.y, z: from.z - Math.sin(yaw) * 2 } });
      const own = b.sim.getLocalVehicle();
      if (own) own.driverId = null;
      room.tick(0.3);
      b.press('interact');
      expect(b.sim.rideAlong.ride?.driverId === 'a', `b should ride with a, the prompt says "${b.observe().prompt}"`);
      expect(gap(personIn(b, id)!.pos, spot) < 0.5, 'b sees them standing there');
      const heard = b.sim.population!.events.length, heat = b.sim.career.heat;
      drive(room, a, 14, 1.5);
      // all the way, even while the body is thrown along with the car
      for (let i = 0; i < 8; i++) {
        room.tick(0.25);
        const m = personIn(a, id)!.ragdoll!.points[0], t = personIn(b, id)!.ragdoll!.points[0];
        // a body that stops dead is guessed on for one message at most
        expect(Math.hypot(m.x - t.x, m.y - t.y, m.z - t.z) < 1.2, `the passenger's head is ${Math.hypot(m.x - t.x, m.y - t.y, m.z - t.z).toFixed(2)} m from the driver's`);
      }
      const mine = personIn(a, id)!, theirs = personIn(b, id)!;
      expect(HURT.has(mine.state) && mine.ragdoll, `a's car should knock them down, they are ${mine.state}`);
      expect(HURT.has(theirs.state) && theirs.ragdoll, `the passenger should see the same person down, but they are ${theirs.state}`);
      const still = (h: AgentHarness) => personIn(h, id)!.ragdoll!.points[0];
      expect(Math.hypot(still(a).x - still(b).x, still(a).y - still(b).y, still(a).z - still(b).z) < 0.2, 'at rest, the very same pose');
      expect(gap(mine.pos, theirs.pos) < 0.5, `in the same place: ${gap(mine.pos, theirs.pos).toFixed(2)} m apart`);
      expect(b.sim.population!.events.slice(heard).some((e) => e.id === id && e.type === 'struck' && !e.byPlayer), 'the passenger hears the blow');
      expect(b.sim.career.heat === heat, "the driver's hit is no crime of the passenger's");
      expect(gap(car.pos, spot) > 3, 'the car went on');
    }),
  },
  {
    name: "shared crowd (#663): a guest's car knocks someone down at once in their own game, then in everyone's",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b', { delayMs: 60 });
      crowds(a, b);
      room.tick(1.5);
      const { id, spot, from, yaw } = behind(room, a, b, 14);
      lineUp(b, spot, from, yaw);
      room.tick(0.5);
      expect(gap(personIn(b, id)!.pos, spot) < 0.5, 'b sees them standing where a has them');
      const heat = a.sim.career.heat;
      let first = -1;
      for (let i = 0; i < 90 && first < 0; i++) {
        drive(room, b, 14, 1 / 60);
        if (personIn(b, id)!.ragdoll) first = i;
      }
      expect(first >= 0, 'b should hit them');
      expect(!personIn(a, id)!.ragdoll, 'with 60 ms between them, a has not heard yet');
      room.tick(3);
      const told = personIn(a, id)!, seen = personIn(b, id)!;
      expect(HURT.has(told.state) && told.ragdoll && told.health < 150, `a's game should knock them down too, they are ${told.state} on ${told.health}`);
      expect(a.sim.population!.events.some((e) => e.id === id && e.type === 'struck' && !e.byPlayer), "a hears the blow, nobody's doing in a's game");
      expect(a.sim.career.heat === heat, "b's hit is no crime of a's");
      expect(gap(told.pos, seen.pos) < 2, `the same body in the same place: ${gap(told.pos, seen.pos).toFixed(2)} m apart`);
    }),
  },
  {
    name: 'shared crowd (#663): two players shoot the same person at once, and both bullets count once',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const one = behind(room, a, a, 5);
      const two = behind(room, a, b, 5, [one.yaw]);
      armed(room, a, one.from, one.yaw);
      armed(room, b, two.from, two.yaw);
      room.tick(0.5);
      // straight at the chest
      for (const h of [a, b]) h.sim.getLocalAgent().pitch = Math.atan2(1.2 - 1.55, 5);
      room.tick(1 / 60, [[a, { ...AIM, fireSidearm: true }], [b, { ...AIM, fireSidearm: true }]]);
      // b shows their own shot until a's word catches up
      room.tick(1.5);
      const hp = 150 - 2 * GUNS.sidearm.damage;
      for (const h of [a, b]) {
        const p = personIn(h, one.id)!;
        expect(p.health === hp, `${room.player(h).name} should have them on ${hp}, not ${p.health}`);
      }
      expect(a.sim.career.heat === 0 && b.sim.career.heat === 0, 'shooting someone who lives is no Heat on its own');
    }),
  },
  {
    name: "shared crowd (#663): a guest's bat knocks someone down in everyone's game",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const { id, spot, from, yaw } = behind(room, a, b, 1.2);
      armed(room, b, from, yaw);
      const me = b.sim.getLocalAgent();
      const bat = createItem('bat', { ...me.pos });
      b.sim.items.push(bat);
      bat.holderId = me.id;
      me.slots[me.activeSlot] = bat.id;
      room.recount(b);
      room.tick(0.3);
      expect(!me.vehicleId && gap(me.pos, spot) < 2, 'b stands right behind them');
      me.yaw = yaw;
      room.tick(1 / 60, [[b, { fireSidearm: true }]]);
      expect(personIn(b, id)!.ragdoll, 'b sees them go down at once');
      room.tick(2);
      const told = personIn(a, id)!, seen = personIn(b, id)!;
      expect(HURT.has(told.state) && told.health < 150, `a's game should have them hurt too, they are ${told.state} on ${told.health}`);
      expect(told.health === seen.health, `both games agree on their health: ${told.health} and ${seen.health}`);
      expect(a.sim.career.heat === 0, "b's swing is no crime of a's");
    }),
  },
  {
    name: 'shared crowd (#663): a guest holds someone up and robs them, and everyone sees it',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const { id, from, yaw } = behind(room, a, b, 2.5);
      armed(room, b, from, yaw);
      room.tick(0.3);
      b.sim.getLocalAgent().pitch = 0;
      room.tick(0.2, [[b, AIM]]);
      expect(personIn(b, id)!.state === 'heldUp', `b's gun should hold them up at once, they are ${personIn(b, id)!.state}`);
      room.tick(0.5, [[b, AIM]]);
      expect(personIn(a, id)!.state === 'heldUp', `and in a's game, where they are ${personIn(a, id)!.state}`);
      const aCash = a.sim.career.cleanCash, bCash = b.sim.career.cleanCash;
      room.tick(1 / 60, [[b, { ...AIM, interact: true, interactHeld: true }]]);
      room.tick(HOLD_UP.takeSec + 0.1, [[b, { ...AIM, interactHeld: true }]]);
      const got = b.sim.career.cleanCash - bCash;
      expect(got === walletCash(id), `b should get their $${walletCash(id)} wallet, got $${got}`);
      earned(b, got);
      expect(a.sim.career.cleanCash === aCash, 'the wallet is only b\'s');
      room.tick(0.6);
      expect(personIn(a, id)!.robbed && personIn(b, id)!.robbed, 'everyone knows they were robbed');
      expect(b.sim.career.heat > 0 && a.sim.career.heat === 0, "the robbery is b's Heat, not a's");
      const call = personIn(a, id)!.call;
      expect(call && !call.identifies, "they phone it in, but what they saw was b, so a's police get no description of a");
      expect(personIn(a, id)!.state !== 'heldUp', 'once robbed they run');
    }),
  },
  {
    name: 'shared crowd (#663): a friend who joins late takes the town\'s crowd, dead and all, even when they would host',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(2);
      const pop = a.sim.population!, dead = nearest(a);
      pop.hit(dead.id, { sourceId: 'test', byPlayer: false, point: dead.pos, dv: { x: 0, y: 0, z: 0 }, damage: 999, knockdown: true });
      room.tick(1);
      expect(personIn(b, dead.id)?.state === 'dead', 'b sees the body');
      const before = pop.people.map((p) => ({ id: p.id, pos: { ...p.pos } }));
      // "A" sorts before "a": they become host, but their crowd is a minute old
      const late = room.join('A');
      crowds(late);
      room.tick(1.5);
      expect(late.sim.roomSync.isHost, 'the newcomer hosts');
      expect(leaderOf(late) === 'a' && leaderOf(a) === null && leaderOf(b) === 'a', `everyone shows a's crowd: A follows ${leaderOf(late)}, a ${leaderOf(a)}, b ${leaderOf(b)}`);
      const jumped = before.filter((w) => { const p = personIn(a, w.id); return !p || gap(p.pos, w.pos) > 4; });
      expect(!jumped.length, `nobody in a's town is reset: ${jumped.map((w) => w.id).join()} moved or went`);
      expect(personIn(late, dead.id)?.state === 'dead', 'the newcomer sees the body too');
      const { most, shared } = apart(a, late);
      expect(shared === 20 && most < 0.5, `the same people: ${shared} shared, ${most.toFixed(2)} m off at most`);
    }),
  },
  {
    name: 'shared crowd (#663): when the crowd\'s owner leaves, the others run it on from where it was',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      crowds(a, b, c);
      room.tick(2);
      const pop = a.sim.population!, dead = nearest(a);
      pop.hit(dead.id, { sourceId: 'test', byPlayer: false, point: dead.pos, dv: { x: 0, y: 0, z: 0 }, damage: 999, knockdown: true });
      room.tick(1);
      const before = b.sim.population!.people.map((p) => ({ id: p.id, pos: { ...p.pos } }));
      room.leave(a);
      room.tick(3);
      expect(leaderOf(b) === null && leaderOf(c) === 'b', `b should run the crowd and c show it: b follows ${leaderOf(b)}, c ${leaderOf(c)}`);
      expect(personIn(b, dead.id)?.state === 'dead' && personIn(c, dead.id)?.state === 'dead', 'the dead stay dead');
      const lost = before.filter((w) => !personIn(b, w.id));
      expect(!lost.length, `nobody is reset: ${lost.map((w) => w.id).join()} went`);
      const walked = before.filter((w) => gap(personIn(b, w.id)!.pos, w.pos) > 0.5).length;
      expect(walked > 3, `they walk on, but only ${walked} moved`);
      const { most, shared } = apart(b, c);
      expect(shared === 20 && most < 0.5, `b and c show the same people: ${shared} shared, ${most.toFixed(2)} m off at most`);
    }),
  },
  {
    name: 'shared crowd (#663): alone, nothing is sent and the crowd is your own',
    run: coop('server', (room) => {
      const a = room.join('a');
      crowds(a);
      room.tick(2);
      expect(!room.sent.some((m) => m.msg.type.startsWith('crowd')), 'nothing to tell');
      expect(leaderOf(a) === null && !a.sim.population!.following, 'a runs their own crowd');
    }),
  },
  {
    name: 'shared crowd (#663): the crew server passes on a real crowd and refuses made-up ones',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const sent = room.sent.filter((m) => m.msg.type === 'crowd' && m.from === 'a').at(-1);
      expect(sent, 'a sends their crowd');
      const crowd = sent.msg.crowd as { age: number; people: number[][]; events: number[][] };
      const ok = (type: string, body: Record<string, unknown>) => validateClientMessage({ type, ...body }).ok;
      expect(ok('crowd', { crowd }), 'a real crowd is fine');
      const row = crowd.people[0];
      for (const [why, bad] of [
        ['a short row', { ...crowd, people: [row.slice(0, 10)] }],
        ['a joint 5 m off', { ...crowd, people: [[...row, ...new Array(44).fill(0), 500]] }],
        ['a fraction', { ...crowd, people: [[0.5, ...row.slice(1)]] }],
        ['a negative age', { ...crowd, age: -1 }],
        ['too many people', { ...crowd, people: new Array(121).fill(row) }],
      ] as const) expect(!ok('crowd', { crowd: bad }), `${why} should be refused`);
      const hit = { id: 1, source: 'shot_1', at: { x: 0, y: 1, z: 0 }, dv: { x: 1, y: 0, z: 0 }, damage: 38, knockdown: false };
      expect(ok('crowd_hit', { hit }), 'a real hit is fine');
      expect(!ok('crowd_hit', { hit: { ...hit, dv: { x: 900, y: 0, z: 0 } } }) && !ok('crowd_hit', { hit: { ...hit, damage: -5 } }), 'made-up hits are refused'); // synthetic fixture
      expect(ok('crowd_hit', { hit: { ...hit, radius: 1.15 } }) && !ok('crowd_hit', { hit: { ...hit, radius: 50 } }), 'a shot\'s push spreads a body\'s width, no more');
      const act = { act: 'rob', id: 1, from: { x: 0, y: 0, z: 0 } };
      expect(ok('crowd_act', { act }) && !ok('crowd_act', { act: { ...act, act: 'kill' } }), 'only hold, release and rob');
    }),
  },
];

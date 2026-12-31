import { readFileSync } from 'node:fs';
import { GUNS } from '../data/gunConfig';
import { HOLD_UP, walletCash } from '../data/civilianConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import type { PlayerInput, Vec3 } from '../data/types';
import { AGENT_RADIUS, bodyFits } from '../sim/agentPhysics';
import { castRay } from '../sim/ballistics';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { createPopulation, PedestrianPopulation, type Pedestrian } from '../sim/pedestrians';
import { crowdWire } from '../sim/sharedCrowd';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { coop, type CoopRoom } from './coopRoom';
import { parked, pavement, streets, touches } from './pedestrianScenarios';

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
    // room to stand: a planter or lamp here would push them aside, and their shot wide
    if (!bodyFits(from, AGENT_RADIUS, [...h.sim.staticColliders, ...h.sim.props.solid()])) continue;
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
      // someone the last owner was fading away, having nowhere to go, still goes and is replaced
      const pop2 = b.sim.population!, fading = pop2.people.find((p) => p.state !== 'dead')!;
      Object.assign(fading, { fading: true, fade: 0.5 });
      pop2.takeOver();
      room.tick(3);
      expect(!personIn(b, fading.id) && pop2.people.length === 20, 'whoever was fading is replaced, not left there unseen');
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
        ['a joint 200 m off', { ...crowd, people: [[...row, ...new Array(44).fill(0), 20_000]] }],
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
  {
    name: "shared crowd (#663): someone a guest runs over at full speed is dead in everyone's game, and stays dead",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const { id, spot, from, yaw } = behind(room, a, b, 14);
      lineUp(b, spot, from, yaw);
      room.tick(0.3);
      drive(room, b, 25, 1); // past the speed that always kills
      expect(personIn(b, id)!.state === 'dead' && b.sim.career.heat > 0, `b's car should kill them, they are ${personIn(b, id)!.state}`);
      room.tick(2);
      expect(personIn(a, id)!.state === 'dead', `they should be dead in a's game too, not ${personIn(a, id)!.state}`);
      expect(personIn(b, id)!.state === 'dead', `and still in b's, not ${personIn(b, id)!.state}`);
      expect(a.sim.career.heat === 0, "b's kill is no crime of a's");
    }),
  },
  {
    name: 'shared crowd (#663): a hit on someone still getting up counts, and one that does nothing is not told',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      const p = nearest(b);
      Object.assign(p, { near: true, state: 'gettingUp', rise: 0.1, health: 100 });
      const blow = { byPlayer: true, point: { ...p.pos }, dv: { x: 1, y: 0, z: 0 }, knockdown: false };
      expect(b.sim.population!.hit(p.id, { ...blow, sourceId: 'one', damage: 38 }) !== 'ignored' && p.health === 62, 'it hurt them, so the owner must hear of it');
      expect(b.sim.population!.hit(p.id, { ...blow, sourceId: 'two', damage: 0 }) === 'ignored', 'a nudge changes nothing');
    }),
  },
  {
    name: 'shared crowd (#663): two players hold up the same person, and only one gets the wallet',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const one = behind(room, a, a, 2.5), two = behind(room, a, b, 2.5, [one.yaw]), { id } = one;
      armed(room, a, one.from, one.yaw);
      armed(room, b, two.from, two.yaw);
      room.tick(0.3);
      for (const h of [a, b]) h.sim.getLocalAgent().pitch = 0;
      room.tick(0.5, [[a, AIM], [b, AIM]]);
      expect(personIn(a, id)!.state === 'heldUp' && personIn(b, id)!.state === 'heldUp', 'both hold them up');
      const aCash = a.sim.career.cleanCash, bCash = b.sim.career.cleanCash;
      room.tick(1 / 60, [[a, { ...AIM, interact: true, interactHeld: true }], [b, AIM]]);
      room.tick(HOLD_UP.takeSec + 0.3, [[a, { ...AIM, interactHeld: true }], [b, AIM]]);
      earned(a, a.sim.career.cleanCash - aCash);
      expect(a.sim.career.cleanCash - aCash === walletCash(id), 'a gets the wallet');
      room.tick(1 / 60, [[a, AIM], [b, { ...AIM, interact: true, interactHeld: true }]]);
      room.tick(HOLD_UP.takeSec + 0.3, [[a, AIM], [b, { ...AIM, interactHeld: true }]]);
      const second = b.sim.career.cleanCash - bCash;
      earned(b, second);
      expect(second === 0, `there is no second wallet, but b got $${second}`);
      // and nobody holds up the dead: a kills someone else b has their gun on
      const three = behind(room, a, b, 2.5, [], 1);
      armed(room, b, three.from, three.yaw);
      room.tick(0.3);
      b.sim.getLocalAgent().pitch = 0;
      room.tick(0.5, [[b, AIM]]);
      expect(personIn(b, three.id)!.state === 'heldUp', 'b holds up the next one');
      const p = personIn(a, three.id)!;
      a.sim.population!.hit(p.id, { sourceId: 'test', byPlayer: false, point: p.pos, dv: { x: 0, y: 0, z: 0 }, damage: 999, knockdown: true });
      room.tick(0.5, [[b, AIM]]);
      expect(personIn(b, three.id)!.state === 'dead', `b still holds up someone who is dead: ${personIn(b, three.id)!.state}`);
    }),
  },
  {
    name: "shared crowd (#663): a guest's robbery leaves no phone call waiting in their game, and bystanders get no prompt",
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const { id, from, yaw } = behind(room, a, b, 2.5);
      armed(room, b, from, yaw);
      const own = a.sim.getLocalVehicle();
      if (own) own.driverId = null;
      Object.assign(a.sim.getLocalAgent(), { vehicleId: null, pos: { x: from.x + Math.cos(yaw) * 2, y: from.y, z: from.z - Math.sin(yaw) * 2 } });
      room.tick(0.3);
      b.sim.getLocalAgent().pitch = 0;
      room.tick(0.6, [[b, AIM]]);
      expect(personIn(a, id)!.state === 'heldUp', 'a sees them held up');
      expect(!a.observe().prompt?.includes('Keep them covered'), `a has no gun on them, but is told "${a.observe().prompt}"`);
      const cash = b.sim.career.cleanCash;
      room.tick(1 / 60, [[b, { ...AIM, interact: true, interactHeld: true }]]);
      room.tick(HOLD_UP.takeSec + 0.1, [[b, { ...AIM, interactHeld: true }]]);
      earned(b, b.sim.career.cleanCash - cash);
      expect(personIn(b, id)!.robbed, 'b robs them');
      room.tick(1);
      expect(!personIn(b, id)!.call, 'nobody would ever take that call in b\'s game: it would go off if b came to host');
    }),
  },
  {
    name: 'shared crowd (#663): old crashes are not heard again when someone joins or the owner leaves',
    run: coop('server', (room) => {
      const a = room.join('a');
      crowds(a);
      room.tick(1);
      const knock = (h: AgentHarness) => {
        const p = nearest(h);
        h.sim.population!.place(p.id, p.pos, 5);
        h.sim.population!.hit(p.id, { sourceId: 'test', byPlayer: false, point: p.pos, dv: { x: 3, y: 0, z: 0 }, damage: 10, knockdown: true, struck: 8 }); // synthetic fixture
        return p.id;
      };
      const heard = (h: AgentHarness, id: number) => h.sim.population!.events.filter((e) => e.id === id && e.type === 'struck').length;
      const old = knock(a);
      room.tick(3);
      const b = room.join('b'), c = room.join('c');
      crowds(b, c);
      room.tick(1);
      expect(leaderOf(b) === 'a' && heard(b, old) === 0, `b joined after that crash, but hears it ${heard(b, old)} times`);
      const now = knock(a);
      room.tick(1);
      expect(heard(b, now) === 1 && heard(c, now) === 1, 'both hear the one that happens now');
      room.leave(a);
      room.tick(3);
      expect(leaderOf(c) === 'b', 'b runs the crowd on');
      expect(heard(c, now) === 1, `c hears it again when b takes over: ${heard(c, now)} times`);
    }),
  },
  {
    name: 'shared crowd (#663): a body thrown high, or left on a roof, does not cut the town off from the crowd',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const p = nearest(a);
      a.sim.population!.hit(p.id, { sourceId: 'test', byPlayer: false, point: p.pos, dv: { x: 0, y: 0, z: 0 }, damage: 10, knockdown: true });
      for (const q of p.ragdoll!.points) q.y += 9;
      const crowd = crowdWire(a.sim.population!, 1, []);
      expect(validateClientMessage({ type: 'crowd', crowd }).ok, 'the server should pass on a crowd with someone 9 m up');
      const speed = 62, push = { x: speed * 1.1, y: 10 };
      expect(validateClientMessage({ type: 'crowd_hit', hit: { id: 1, source: 'plane', at: { x: 0, y: 1, z: 0 }, dv: { ...push, z: 0 }, damage: 1000, knockdown: true, struck: speed } }).ok,
        `and a hit from the fastest vehicle, a plane at ${speed} m/s`);
    }),
  },
  {
    name: 'shared crowd (#663): numbers that are no numbers never reach the crowd, on a link with no server to check them',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(1);
      const pop = a.sim.population!, p = nearest(a), crowd = a.sim.sharedCrowd, me = a.sim.getLocalAgent().pos;
      const hit = { id: p.id, source: 'x', at: { x: 0, y: 1, z: 0 }, dv: { x: 1, y: 0, z: 0 }, damage: 10, knockdown: true };
      crowd.applyHit(pop, 'b', me, { ...hit, dv: { x: NaN, y: 0, z: 0 } });
      crowd.applyHit(pop, 'b', me, { ...hit, damage: null as unknown as number });
      crowd.applyHit(pop, 'b', me, { ...hit, at: undefined as unknown as Vec3 });
      expect(!p.ragdoll && p.health === 150, `a broken hit should do nothing, they are ${p.state} on ${p.health}`);
      const wire = crowdWire(pop, 9999, []), before = { ...personIn(b, p.id)!.pos };
      wire.people[0][1] = NaN;
      b.sim.sharedCrowd.hear(b.sim.population!, 'b', 'c', wire);
      expect(leaderOf(b) === 'a' && gap(personIn(b, p.id)!.pos, before) < 0.1, 'a broken crowd is left alone');
    }),
  },
  {
    name: 'shared crowd (#663): two games with crowds about a second apart in age settle on one owner, on a slow line too',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      crowds(a, b);
      a.sim.sharedCrowd.age = 100;
      b.sim.sharedCrowd.age = 101;
      room.tick(4);
      expect([leaderOf(a), leaderOf(b)].filter((l) => l === null).length === 1, `one of them runs the crowd, but a follows ${leaderOf(a)} and b ${leaderOf(b)}`);
      const { most, shared } = apart(a, b);
      expect(shared === 20 && most < 1, `they should see the same people: ${shared} shared, ${most.toFixed(2)} m off at most`);
    }),
  },
  {
    name: 'shared crowd (#663): nobody is stuck when the owner leaves, thrown, staggering, on a crossing or a step off the pavement',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      crowds(a, b);
      room.tick(20);
      const popA = a.sim.population!, popB = b.sim.population!;
      const [thrown, staggering, off] = [nearest(a), ...a.sim.population!.people].filter((p, i, all) => all.indexOf(p) === i).map((p) => p.id);
      popA.hit(personIn(a, thrown)!.id, { sourceId: 'test', byPlayer: false, point: personIn(a, thrown)!.pos, dv: { x: 2, y: 8, z: 0 }, damage: 10, knockdown: true }); // synthetic fixture
      const second = personIn(a, staggering)!;
      second.near = true;
      popA.hit(second.id, { sourceId: 'test', byPlayer: false, point: second.pos, dv: { x: 1, y: 0, z: 0 }, damage: 0, knockdown: false });
      room.tick(0.2);
      expect(personIn(b, thrown)!.state === 'ragdoll' && personIn(b, staggering)!.state === 'stumbling', 'one is in the air and one staggers');
      room.leave(a);
      room.tick(0.5);
      expect(leaderOf(b) === null, 'b runs the crowd');
      // as drawn between two words: just past the edge of the pavement
      const p = personIn(b, off)!, edge = Array.from({ length: 160 }, (_, i) => ({ x: p.pos.x + Math.sin(i) * i * 0.05, y: p.pos.y, z: p.pos.z + Math.cos(i) * i * 0.05 }))
        .find((q) => popB.pavementAt(q.x, q.z, q.y) === undefined);
      expect(edge, 'an edge of the pavement near them');
      Object.assign(p, { pos: edge, state: 'walking' });
      popB.takeOver();
      const start = new Map(popB.people.map((q) => [q.id, { ...q.pos }]));
      const moved = new Set<number>();
      for (let t = 0; t < 25; t += 0.5) {
        room.tick(0.5);
        for (const q of popB.people) if (start.has(q.id) && gap(q.pos, start.get(q.id)!) > 0.5) moved.add(q.id);
      }
      const stuck = popB.people.filter((q) => start.has(q.id) && !moved.has(q.id));
      expect(!stuck.length, `stuck for 25 s: ${stuck.map((q) => `${q.id} (${q.state}${q.id === off ? ', off the pavement' : ''})`).join()}`);
    }),
  },
  {
    name: 'shared crowd (#663): someone a guest lets go runs round a car parked there since, not through it',
    run: (h) => {
      const { nav, crossings } = streets(h);
      const { x, z, side, y } = pavement(h, nav)[0];
      const start = { x: x + side * 1.25, y, z: z - 3.4 }, goal = { x: x + side * 1.25, y, z: z + 10 }, gun = { ...start, z: start.z - 2 };
      const pop = new PedestrianPopulation({ ...nav, randomReachablePoint: () => goal }, crossings, [start]);
      const [p] = pop.people, car = parked({ x: x + side * 0.6, y, z }, 0);
      const told = () => pop.follow([{ id: p.id, pos: start, yaw: 0, speed: 0, state: 'idle', health: 100, fade: 1, robbed: false, indoors: false, faceUp: false, rise: 0 }], 1);
      told();
      for (let t = 0; t < 30; t++) pop.stepFollowing(1 / 60, [start], [], []);
      pop.stepFollowing(1 / 60, [start], [], [car]);
      expect(pop.holdUp(p.id, gun) === 'heldUp', 'they put their hands up');
      pop.release(p.id);
      for (let t = 0; t < 28; t++) {
        pop.stepFollowing(1 / 60, [start], [], [car]);
        expect(!touches(car, p.pos), `they ran into the car after ${t} ticks`);
      }
      expect(gap(p.pos, start) > 1, `they should be off at a run, but went ${gap(p.pos, start).toFixed(2)} m`);
    },
  },
  {
    name: "shared crowd (#663): people walk round a guest's stopped car with the guest in it, in both games",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      const { nav, crossings } = streets(a);
      const { x, z, side, y } = pavement(a, nav)[0];
      const start = { x: x + side * 1.25, y, z: z - 8 }, goal = { x: x + side * 1.25, y, z: z + 8 };
      for (const h of [a, b]) {
        h.sim.population = new PedestrianPopulation({ ...nav, randomReachablePoint: () => goal }, crossings, [start]);
        const own = h.sim.getLocalVehicle();
        h.sim.vehicles = h.sim.vehicles.filter((v) => v === own || gap(v.pos, { x, y, z }) > 25);
      }
      a.sim.population!.place(0, start, 2);
      const car = b.sim.getLocalVehicle()!;
      Object.assign(car, { pos: { x: x + side * 0.6, y, z }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } });
      Object.assign(b.sim.getLocalAgent(), { pos: { ...car.pos }, yaw: 0 });
      room.tick(1);
      expect(leaderOf(b) === 'a', 'a runs the crowd');
      for (let t = 0; t < 25 && gap(personIn(a, 0)!.pos, goal) > 1; t += 0.25) {
        room.tick(0.25);
        for (const h of [a, b]) expect(!touches(parked(car.pos, car.yaw), personIn(h, 0)!.pos), 'nobody walks through the car');
      }
      expect(gap(car.pos, { x: x + side * 0.6, y, z }) < 0.5, 'the car stood still');
      for (const h of [a, b]) expect(gap(personIn(h, 0)!.pos, goal) < 1.5, `they should be past the car, not ${(personIn(h, 0)!.pos.z - z).toFixed(1)} m from it`);
    }),
  },
];

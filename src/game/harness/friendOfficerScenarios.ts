import type { OfficerHitWire } from '../../../server/types';
import { validateClientMessage } from '../../../server/validators';
import { GUNS } from '../data/gunConfig';
import type { AgentState, Vec3 } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { FriendOfficers } from '../sim/friendOfficers';
import { normalizeAngle, type SolidBox } from '../sim/math';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { startTraffic } from './sharedTrafficScenarios';

/** The officers on foot chasing a friend are in your game too: seen, solid, and shot with the hit counted in theirs (#768). */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
/** The stand-in `h` has for `owner`'s officer `id` */
const standIn = (h: AgentHarness, owner: string, id: string) => h.sim.friendOfficers.people.find((p) => p.id === FriendOfficers.key(owner, id));
const hits = (room: CoopRoom) => room.sent.filter((s) => s.msg.type === 'officer_hit').map((s) => s.msg.hit as OfficerHitWire);

function outOfCar(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0 });
  me(h).vehicleId = null;
}

/** `a` on foot downtown with Heat, and a cruiser stopped 10 m off: its officer gets out after them (#461) */
function officerOut(room: CoopRoom, a: AgentHarness): AgentState {
  outOfCar(a);
  const at = a.sim.city.spawns.find((s) => s.archetype === 'police')!;
  a.cheatTeleport(at.x + 60, at.z, at.baseY);
  const cop = a.sim.agents.find((c) => c.isPolice && c.vehicleId)!;
  const car = a.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
  Object.assign(car, { pos: { ...me(a).pos, x: me(a).pos.x + 10 }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  a.cheatHeat(4);
  for (let i = 0; i < 40 && cop.vehicleId; i++) room.tick(0.05);
  expect(!cop.vehicleId && cop.alive, 'the officer should get out');
  return cop;
}

/** Ticks with `cop` held where it stands in its owner's game, so the aim holds: the chase itself is not what is tested */
function holding(room: CoopRoom, cop: AgentState, sec: number, input?: Parameters<CoopRoom['tick']>[1]): void {
  const hold = { ...cop.pos }, yaw = cop.yaw;
  for (let t = 0; t < sec - 1e-6; t += 0.05) {
    room.tick(0.05, input);
    if (cop.alive) Object.assign(cop, { pos: { ...hold }, vel: { x: 0, y: 0, z: 0 }, yaw });
  }
}

/** On foot, masked, with a loaded pistol, `side` metres off `target`, looking at their chest */
function aimGun(room: CoopRoom, h: AgentHarness, cop: AgentState, target: () => AgentState | undefined, side: number): void {
  outOfCar(h);
  const t = target()!;
  h.cheatTeleport(t.pos.x + side, t.pos.z, t.pos.y);
  const agent = me(h);
  agent.masked = true;
  agent.activeSlot = 0;
  let gun = h.sim.items.find((i) => i.id === agent.slots[0] && i.kind === 'sidearm');
  if (!gun) {
    agent.slots = [null, null, null];
    gun = createItem('sidearm', agent.pos);
    h.sim.items.push(gun);
    giveItemToAgent(agent, gun);
  }
  gun.ammo = GUNS.sidearm.magazine;
  holding(room, cop, 0.3);
  const now = target()!;
  const dx = now.pos.x - agent.pos.x, dz = now.pos.z - agent.pos.z;
  agent.yaw = Math.atan2(dx, dz);
  agent.pitch = Math.atan2(now.pos.y + 1.1 - (agent.pos.y + 1.55), Math.hypot(dx, dz));
}

export const friendOfficerScenarios: { name: string; run: () => void }[] = [
  {
    name: 'critical (#47): a friend shoots the officer who is cuffing you, and the arrest is off',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const cop = officerOut(room, a);
      room.click(a, (sim) => sim.injure(me(a), 'police'));
      for (const x of a.sim.agents) if (x.isPolice && x !== cop) x.alive = false;
      for (let i = 0; i < 200 && a.sim.getSnapshot().critical?.cuffs == null; i++) room.tick(0.05);
      expect(a.sim.getSnapshot().critical?.officer === cop.id && a.sim.getSnapshot().critical?.cuffs !== null, 'the officer cuffs a');
      for (let i = 0; i < 6 && cop.alive; i++) {
        aimGun(room, b, cop, () => standIn(b, 'a', cop.id), 6);
        b.press('fire');
        holding(room, cop, 0.3);
      }
      expect(!cop.alive && a.sim.career.critical, 'b stops him in time');
      room.tick(0.3);
      expect(a.sim.getSnapshot().critical?.cuffs === null, 'nobody is cuffing a now');
      expect(!a.sim.sandbox.eventLog.some((e) => e.text.startsWith('BUSTED')), 'and a is not arrested');
      room.recount(a);
      room.recount(b);
    }),
  },
  {
    name: "friend's police (#768): an officer on foot chasing a friend is seen where and as they stand, and you walk into them, not through",
    run: coop('server', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const cop = officerOut(room, a);
      // let them run after a a while: friends follow them on the move
      for (let i = 0; i < 10; i++) {
        room.tick(0.1);
        for (const h of [b, c]) {
          const seen = standIn(h, 'a', cop.id);
          expect(seen && seen.isPolice && seen.alive, `${room.player(h).name} should have a's officer on foot`);
          expect(flat(seen.pos, cop.pos) < 1.2, `${room.player(h).name} has them ${flat(seen.pos, cop.pos).toFixed(2)} m from where a has them`);
          expect(!h.sim.agents.includes(seen), 'a stand-in is not one of the town\'s own agents');
        }
      }
      holding(room, cop, 0.6);
      for (const h of [b, c]) {
        const seen = standIn(h, 'a', cop.id)!;
        expect(flat(seen.pos, cop.pos) < 0.05 && Math.abs(seen.pos.y - cop.pos.y) < 0.05, `standing still, ${room.player(h).name} has them where a has them`);
        expect(Math.abs(normalizeAngle(seen.yaw - cop.yaw)) < 0.05, `and facing the same way: ${seen.yaw.toFixed(2)} vs ${cop.yaw.toFixed(2)}`);
      }
      expect(a.sim.friendOfficers.people.length === 0, 'a has the real one, no stand-in');

      // b walks straight at them from 3 m off, from the side away from their cruiser, and is held off at a person's width
      outOfCar(b);
      const seen = standIn(b, 'a', cop.id)!;
      const car = a.sim.vehicles.filter((v) => v.archetype === 'police').sort((x, y) => flat(x.pos, cop.pos) - flat(y.pos, cop.pos))[0];
      const away = flat(seen.pos, car.pos), ux = (seen.pos.x - car.pos.x) / away, uz = (seen.pos.z - car.pos.z) / away;
      b.cheatTeleport(seen.pos.x + ux * 3, seen.pos.z + uz * 3, seen.pos.y, Math.atan2(-ux, -uz));
      holding(room, cop, 0.2);
      let closest = Infinity;
      const along = () => (me(b).pos.x - seen.pos.x) * ux + (me(b).pos.z - seen.pos.z) * uz;
      for (let i = 0; i < 30; i++) {
        holding(room, cop, 0.05, [[b, { throttle: 1 }]]);
        closest = Math.min(closest, flat(me(b).pos, seen.pos));
      }
      expect(along() < 1.2, `b should have walked up to them, is ${along().toFixed(2)} m off`);
      expect(closest > 0.7, `and stop at the officer, came within ${closest.toFixed(2)} m`);
      expect(along() > 0, `and stay on this side of them, is ${(-along()).toFixed(2)} m past`);
      // and bumping is no hit
      expect(hits(room).length === 0, 'walking into them is no hit');
      room.recount(a); // the officer may bust a, and carries a pistol
      room.recount(b);
      room.recount(c);
    }),
  },
  {
    name: "friend's police (#768): the town's traffic stops for an officer on foot after a friend, instead of driving over them",
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      startTraffic(a, b);
      b.sim.sharedTraffic.age = 100;
      room.tick(0.5);
      expect(a.sim.sharedTraffic.leader === 'b', "b's game runs the traffic");
      const cop = officerOut(room, a);
      const coming = () => b.sim.traffic!.cars.find((c) => c.speed > 5 && !c.change && c.path.length - c.s > 45);
      for (let i = 0; i < 100 && !coming(); i++) room.tick(0.1);
      const car = coming();
      expect(car, 'a car on its way down a street');
      // the officer stands in its lane 25 m on, and a beside the road, near them
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const at = { x: car.pos.x + fx * 25, y: car.pos.y, z: car.pos.z + fz * 25 };
      a.cheatTeleport(at.x + fz * 9, at.z - fx * 9, at.y);
      let front = Infinity;
      for (let i = 0; i < 100; i++) {
        if (cop.alive) Object.assign(cop, { pos: { ...at }, vel: { x: 0, y: 0, z: 0 } });
        room.tick(0.05);
        const dx = at.x - car.pos.x, dz = at.z - car.pos.z;
        if (Math.abs(dx * fz - dz * fx) < 1.3) front = Math.min(front, Math.abs(dx * fx + dz * fz));
      }
      expect(standIn(b, 'a', cop.id)?.alive, 'b still sees the officer');
      expect(front < 15, `the car should have come up to them, is ${front.toFixed(1)} m off`);
      expect(front > 2.2, `the car should stop short of them, but came to ${front.toFixed(1)} m from its middle`);
      room.recount(a); // the officer may bust a, and carries a pistol
    }),
  },
  {
    name: "friend's police (#768): an officer who runs into you against a wall never pushes you through it",
    run: coop('server', (room) => {
      const b = room.join('b');
      room.tick(0.5);
      outOfCar(b);
      const walls = (b.sim as unknown as { solidColliders: SolidBox[] }).solidColliders;
      const near = (x: number, z: number, box: SolidBox) => x > box.minX - 2 && x < box.maxX + 2 && z > box.minZ - 2 && z < box.maxZ + 2;
      const wall = walls.find((w) => w.maxX - w.minX < 0.45 && w.maxZ - w.minZ > 4 && w.minY < 0.1 && w.maxY > 2
        && !walls.some((o) => o !== w && o.maxY > 0.2 && o.minY < 2 && near(w.maxX + 1, (w.minZ + w.maxZ) / 2, o)))!;
      expect(wall, 'there should be a thin wall with room beside it');
      const z = (wall.minZ + wall.maxZ) / 2, y = Math.max(0, wall.minY);
      b.cheatTeleport(wall.maxX + 0.5, z, y);
      room.tick(0.2);
      const side = me(b).pos.x - wall.maxX;
      expect(side > 0, 'b should stand beside the wall');
      // a friend's officer runs at the wall, right where b stands
      const from = wall.maxX + 3;
      for (let i = 0; i <= 60; i++) {
        const x = Math.max(wall.maxX + 0.45, from - i * 0.1);
        b.sim.roomSync.peers.set('friend', {
          peerId: 'friend', name: 'Friend', bayIndex: 8, archetype: 'sedan', inVehicle: false, pos: { ...me(b).pos, z: z + 30 }, yaw: 0, pitch: 0, roll: 0, speed: 0,
          heldItemLabel: null, heat: 4, ts: Number.MAX_SAFE_INTEGER, officers: [{ id: 'cop', pos: { x, y: me(b).pos.y, z }, yaw: -Math.PI / 2, vx: -5, vz: 0 }],
        });
        room.tick(0.05);
        expect(me(b).pos.x > wall.maxX, `pushed into the wall: ${(me(b).pos.x - wall.maxX).toFixed(2)} m from its face`);
      }
      room.recount(b);
    }),
  },
  {
    name: "friend's police (#768): your bullets strike a friend's officer on foot, the hit counts in their game, and everyone sees them fall",
    run: coop('server', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const cop = officerOut(room, a);
      holding(room, cop, 0.6);
      const health = cop.health;
      aimGun(room, b, cop, () => standIn(b, 'a', cop.id), 8);
      b.press('fire');
      holding(room, cop, 0.05);
      holding(room, cop, 0.3);
      const shot = b.sim.shotEvents.at(-1)!;
      const id = FriendOfficers.key('a', cop.id);
      expect(shot.kind === 'shot' && shot.hit === 'agent' && shot.targetId === id, `b's bullet should strike the officer, hit ${shot.hit} ${shot.targetId}`);
      const [told, ...more] = hits(room);
      expect(told && !more.length && told.owner === 'a' && told.officer === cop.id && told.damage === GUNS.sidearm.damage, JSON.stringify(hits(room)));
      expect(cop.health === health - GUNS.sidearm.damage, `the officer in a's game should lose ${GUNS.sidearm.damage}, has ${cop.health} of ${health}`);
      expect(standIn(b, 'a', cop.id)!.health === 100, 'b never hurts the stand-in itself: a\'s game says');
      // until they are down, in a's game and so for all
      for (let i = 0; i < 6 && cop.alive; i++) {
        aimGun(room, b, cop, () => standIn(b, 'a', cop.id), 8);
        b.press('fire');
        holding(room, cop, 0.4);
      }
      expect(!cop.alive, 'the officer should be down in a\'s game');
      room.tick(0.5);
      for (const h of [b, c]) {
        const down = standIn(h, 'a', cop.id);
        expect(down && !down.alive, `${room.player(h).name} should see them down`);
        expect(h.sim.botBodies.bodies.some((body) => body.agentId === id), `and their body fall in ${room.player(h).name}'s game`);
      }
      // a body is no target: bullets fly past it, and nothing more is sent
      const sent = hits(room).length;
      aimGun(room, b, cop, () => standIn(b, 'a', cop.id), 8);
      b.press('fire');
      room.tick(0.3);
      expect(hits(room).length === sent, 'shooting where they lie sends nothing');
      room.tick(4);
      expect(!standIn(b, 'a', cop.id), 'and after a while they are no longer in the news');
      room.recount(a);
      room.recount(b);
      room.recount(c);
    }),
  },
  {
    name: "friend's police (#768): the server and the owner's game refuse officers and hits that make no sense",
    run: coop('relay', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n));
      room.tick(0.5);
      const cop = officerOut(room, a);
      holding(room, cop, 0.3);
      const at = { ...cop.pos };

      // the server: bad officers in a state packet are dropped, one by one, and the packet still counts
      const packet = (officers: unknown) => validateClientMessage({ type: 'state', payload: { ...b.sim.roomSync.peers.get('a'), officers } });
      const officer = { id: cop.id, pos: at, yaw: 1, vx: 2, vz: 0 };
      const passed = (officers: unknown) => {
        const r = packet(officers);
        expect(r.ok && r.msg.type === 'state', `the packet itself should pass with ${JSON.stringify(officers)}`);
        return (r.msg as { payload: { officers?: unknown[] } }).payload.officers ?? [];
      };
      expect(passed([officer]).length === 1 && passed([{ ...officer, down: true }]).length === 1, 'a plain officer is fine');
      const badOfficers: unknown[] = [null, 7, 'x', { ...officer, id: '<b>' }, { ...officer, id: 5 }, { ...officer, pos: null }, { ...officer, pos: { ...at, x: Number.NaN } },
        { ...officer, pos: { ...at, x: 1e9 } }, { ...officer, yaw: 'east' }, { ...officer, vx: Number.POSITIVE_INFINITY }, { ...officer, vx: 99 }, { ...officer, vz: undefined }]; // synthetic fixture
      for (const o of badOfficers) expect(passed([o]).length === 0, `the server let through officer ${JSON.stringify(o)}`);
      expect(passed([officer, officer]).length === 1, 'and the same one twice once');
      expect(passed(Array.from({ length: 9 }, (_, i) => ({ ...officer, id: `cop_${i}` }))).length === 4, 'and no more than four');
      expect(passed('lots').length === 0, 'and not a list at all, nothing');

      // the server: bad officer hits
      const good: OfficerHitWire = { owner: 'a', officer: cop.id, damage: 25, at: { ...at, y: at.y + 1 } };
      const ok = (hit: unknown) => validateClientMessage({ type: 'officer_hit', hit }).ok;
      expect(ok(good), 'a plain hit is fine');
      const bad: unknown[] = [null, 7, 'x', { ...good, owner: '<b>' }, { ...good, owner: 5 }, { ...good, officer: '' }, { ...good, officer: 'a/b' },
        { ...good, damage: 0 }, { ...good, damage: -1 }, { ...good, damage: 1e6 }, { ...good, damage: Number.NaN }, { ...good, at: null },
        { ...good, at: { ...at, x: Number.POSITIVE_INFINITY } }, { ...good, at: { ...at, x: 1e9 } }]; // synthetic fixture
      for (const hit of bad) expect(!ok(hit), `the server let through ${JSON.stringify(hit)}`);

      // b's game draws only what makes sense, whatever a relay passes on
      const peer = b.sim.roomSync.peers.get('a')!;
      const real = peer.officers;
      Object.assign(peer, { officers: [null, { ...officer, id: 'junk', pos: { x: Number.NaN, y: 0, z: 0 } }, { ...officer, id: 'fine' }, { ...officer, id: 'fine' }] });
      b.sim.friendOfficers.step(b.sim.roomSync.peers.values(), 0.05);
      expect(b.sim.friendOfficers.people.map((p) => p.id).join() === FriendOfficers.key('a', 'fine'), `b draws only the good one, has ${b.sim.friendOfficers.people.map((p) => p.id)}`);
      peer.officers = real;

      // a's game leaves out what isn't one of its officers on foot, near them and near b
      b.cheatTeleport(at.x - 6, at.z, at.y);
      holding(room, cop, 0.3);
      const health = cop.health;
      const inCar = a.sim.agents.find((p) => p.isPolice && p.vehicleId)!;
      const nope: unknown[] = [...bad.slice(0, 3), { ...good, owner: 'b' }, { ...good, officer: 'bot_police_99' }, { ...good, officer: inCar.id },
        { ...good, officer: me(a).id }, { ...good, at: { ...at, x: at.x + 40 } }, { ...good, damage: Number.NaN }, { ...good, damage: -5 }, { ...good, at: null }];
      for (const hit of nope) {
        b.sim.roomSync.sendOfficerHit(hit as OfficerHitWire);
        holding(room, cop, 0.1);
        expect(cop.health === health && cop.alive, `a applied ${JSON.stringify(hit)}`);
      }
      expect(inCar.health === 100, 'nobody else was hurt either');
      b.cheatTeleport(at.x - 300, at.z, at.y);
      holding(room, cop, 0.3);
      b.sim.roomSync.sendOfficerHit(good);
      holding(room, cop, 0.1);
      expect(cop.health === health, 'a shot from 300 m away is no shot');
      b.cheatTeleport(at.x - 6, at.z, at.y);
      holding(room, cop, 0.3);
      b.sim.roomSync.sendOfficerHit(good);
      holding(room, cop, 0.1);
      expect(cop.health === health - good.damage, `and the plain one still counts: ${cop.health} of ${health}`);
      cop.health = 500;
      b.sim.roomSync.sendOfficerHit({ ...good, damage: 1000 });
      holding(room, cop, 0.1);
      expect(cop.health === 370, `a huge one is held to a shotgun blast, has ${cop.health}`);
      room.recount(a);
    }),
  },
];

import type { GunItemKind, ShotEvent } from '../data/types';
import { GUNS } from '../data/gunConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const heard = (h: AgentHarness): ShotEvent[] => h.sim.shotEvents.filter((e) => e.friendAtMs);

/** On foot, masked, with a loaded gun in hand */
function arm(room: CoopRoom, h: AgentHarness, kind: GunItemKind, suppressed = false): void {
  const me = h.sim.getLocalAgent(), car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0 });
  me.vehicleId = null;
  me.masked = true;
  me.slots = [null, null, null];
  me.activeSlot = 0;
  const gun = createItem(kind, me.pos);
  gun.ammo = GUNS[kind].magazine;
  if (suppressed) gun.suppressor = 'fitted';
  h.sim.items.push(gun);
  giveItemToAgent(me, gun);
  room.tick(0.3);
}

const LINKS = ['server', 'relay'] as const;

export const friendShotScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `friend shots (#25): a friend hears each shot once, where it went and from which gun (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      arm(room, a, 'sidearm');
      const health = b.sim.getLocalAgent().health, heat = b.sim.career.heat, exposure = b.sim.career.exposure;
      a.press('fire');
      room.tick(0.5);
      const mine = a.sim.shotEvents.at(-1)!, [theirs, ...more] = heard(b);
      expect(mine.kind === 'shot' && theirs && !more.length, `b heard ${heard(b).length} shots`);
      expect(!heard(a).length, 'a must not hear their own shot back');
      const same = (p: object, q: object) => JSON.stringify(p) === JSON.stringify(q);
      expect(theirs.gun === 'sidearm' && !theirs.suppressed && same(theirs.from, mine.from) && same(theirs.to, mine.to), JSON.stringify(theirs));
      expect(theirs.shooterId === b.sim.getSnapshot().peers[0].peerId, 'it should come from that friend');
      const me = b.sim.getLocalAgent();
      expect(me.health === health && b.sim.career.heat === heat && b.sim.career.exposure === exposure, 'it is only seen and heard');

      a.sim.items.find((i) => i.id === a.sim.getLocalAgent().slots[0])!.ammo = 0;
      a.press('fire');
      room.tick(0.5);
      expect(a.sim.shotEvents.at(-1)!.kind === 'dry' && heard(b).length === 1, 'an empty click is not a shot');
      room.recount(a);
    }),
  })),
  {
    name: 'friend shots (#25): shotgun pellets and suppressors come across',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      arm(room, a, 'shotgun');
      a.press('fire');
      room.tick(0.5);
      expect(heard(b)[0]?.gun === 'shotgun' && heard(b)[0].pellets?.length === GUNS.shotgun.pellets - 1, JSON.stringify(heard(b)));
      arm(room, a, 'sidearm', true);
      a.press('fire');
      room.tick(0.5);
      expect(heard(b).length === 2 && heard(b)[1].suppressed, 'the second one is suppressed');
      room.recount(a);
    }),
  },
  {
    name: 'friend shots (#25): the server and the game drop shots that make no sense',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const from = { ...a.sim.getLocalAgent().pos }, good = { gun: 'sidearm', suppressed: false, from, hits: [{ to: from, solid: true }] };
      const ok = (shot: unknown) => validateClientMessage({ type: 'shot', shot }).ok;
      expect(ok(good), 'a plain shot is fine');
      const bad: unknown[] = [null, 7, { ...good, gun: '<b>' }, { ...good, from: { ...from, y: Number.NaN } }, { ...good, hits: [] }, { ...good, hits: 'x' },
        { ...good, hits: [null] }, { ...good, hits: [{ to: { ...from, x: 1e9 } }] }, { ...good, hits: Array(17).fill(good.hits[0]) }];
      for (const shot of bad) expect(!ok(shot), `the server let through ${JSON.stringify(shot)}`);
      for (const shot of [...bad.slice(0, 7), { ...good, gun: 'constructor' }, { ...good, gun: 'laser' }]) {
        a.sim.roomSync.sendShot(shot as never);
        room.tick(0.2);
        expect(!heard(b).length, `b played ${JSON.stringify(shot)}`);
      }
      a.sim.roomSync.sendShot(good);
      room.tick(0.2);
      expect(heard(b).length === 1, 'and the plain one still arrives');
    }),
  },
];

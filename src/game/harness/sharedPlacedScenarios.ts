import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** What `viewer` sees of `owner`'s Hideout things: original id -> where */
function seenOf(viewer: AgentHarness, owner: AgentHarness): Map<string, string> {
  const tag = `friend_${owner.sim.roomSync.peerId}_`;
  return new Map(viewer.sim.getSnapshot().friendPlaced.filter((i) => i.id.startsWith(tag))
    .map((i) => [i.id.slice(tag.length), `${i.kind} ${i.pos.x.toFixed(2)},${i.pos.y.toFixed(2)},${i.pos.z.toFixed(2)} ${(i.yaw ?? 0).toFixed(2)}`]));
}
const mineOf = (owner: AgentHarness) => new Map(owner.sim.career.placedHideoutItems.map((p) => [p.id, `${p.kind} ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${p.yaw.toFixed(2)}`]));
const same = (a: Map<string, string>, b: Map<string, string>) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const LINKS = ['server', 'relay', 'tabs'] as const;

export const sharedPlacedScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `friends' Hideouts (#721): you see what a friend placed, where they placed it, and as they change it (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(1.5);
      const placed = a.sim.career.placedHideoutItems;
      expect(placed.length > 0, 'a starts with things in their Hideout');
      expect(same(seenOf(b, a), mineOf(a)), `b should see a's things: ${JSON.stringify([...seenOf(b, a)])} vs ${JSON.stringify([...mineOf(a)])}`);
      expect(b.sim.items.every((i) => !i.id.startsWith('friend_')) && b.sim.career.placedHideoutItems.every((p) => !p.id.startsWith('friend_')), "b's own items and save stay b's");

      placed[0].x += 0.5;
      placed[0].yaw += 0.4;
      const gone = placed.pop()!;
      room.tick(1.5);
      expect(same(seenOf(b, a), mineOf(a)) && !seenOf(b, a).has(gone.id), 'b sees the move and the one put away');

      const c = room.join('c');
      room.tick(1.5);
      expect(same(seenOf(c, a), mineOf(a)), `c sees a: ${seenOf(c, a).size} of ${mineOf(a).size}`);
      expect(same(seenOf(a, c), mineOf(c)), `a sees c: ${JSON.stringify([...seenOf(a, c)])} vs ${JSON.stringify([...mineOf(c)])}`);

      room.leave(a);
      room.tick(1.5);
      expect(!seenOf(b, a).size && !seenOf(c, a).size, "a's things leave with a");
    }),
  })),
  ...LINKS.map((link) => ({
    name: `friends' Hideouts (#721): a friend back from another browser tab still has their things (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(1.5);
      room.player(b).asleep = true; // the browser stops a hidden tab's game
      room.tick(6);
      expect(!a.sim.roomSync.peers.has('b') && !seenOf(a, b).size, 'a silent friend and their things are gone');
      room.player(b).asleep = false;
      room.tick(2);
      expect(a.sim.roomSync.peers.has('b'), 'b is back');
      expect(same(seenOf(a, b), mineOf(b)), `a should see b's things again: ${seenOf(a, b).size} of ${mineOf(b).size}`);
      expect(same(seenOf(b, a), mineOf(a)), `and b a's: ${seenOf(b, a).size} of ${mineOf(a).size}`);
    }),
  })),
  ...(['server', 'relay'] as const).map((link) => ({
    name: `friends' Hideouts (#721): a change lost with the connection is told again (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(1.5);
      room.player(a).delayMs = 100;
      a.sim.career.placedHideoutItems[0].x += 0.5;
      const told = () => room.sent.filter((m) => m.from === 'a' && m.msg.type === 'placed').length;
      const before = told();
      for (let i = 0; i < 60 && told() === before; i++) room.tick(1 / 60);
      room.drop(a); // it was on its way
      room.tick(0.2);
      room.back(a);
      room.tick(6);
      expect(b.sim.roomSync.peers.has('a'), 'a is back');
      expect(same(seenOf(b, a), mineOf(a)), 'b should see where it stands now');
    }),
  })),
  {
    name: "friends' Hideouts (#721): the crew server checks the list",
    run: () => {
      const item = { id: 'desk', hideoutId: 'bldg_hideout_bay1', kind: 'laptop', x: 1, y: 0, z: 2, yaw: 0 }; // synthetic fixture
      const ok = (items: unknown) => validateClientMessage({ type: 'placed', items }).ok;
      expect(ok([item]) && ok([]), 'a real list passes');
      expect(!ok([{ ...item, x: 'far' }]) && !ok([{ ...item, kind: '../x' }]) && !ok(Array.from({ length: 81 }, () => item)) && !ok('nope'), 'bad ones are refused');
    },
  },
];

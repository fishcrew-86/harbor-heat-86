import { HEAT } from '../data/heatRules';
import { readFileSync } from 'node:fs';
import { MemorySaveStore } from '../../../server/diskStore';
import { CrewRoom, type RoomClient } from '../../../server/crewRoom';
import type { PeerStateWire, ServerMessage } from '../../../server/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { createPopulation } from '../sim/pedestrians';
import { pedestrianCrossings } from '../data/streetLayout';
import type { VehicleState } from '../data/types';
import { LAB_VAULT_DOOR } from '../data/synchemLab';
import { SavedSession } from '../sim/savedSession';
import { HEIST_LOCKDOWN_SEC } from '../sim/sharedHeists';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { coop, type CoopRoom, type Link } from './coopRoom';

/**
 * Friends in one town, played end to end (#566): whole games talking through the real RoomSyncAdapter. `coop` counts
 * everyone's money and goods before and after each one. Ids sort by name, so `a` hosts whenever they are there.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const seen = (by: AgentHarness, name: string) => by.sim.roomSync.peers.get(name);
const seenBy = (h: AgentHarness) => [...h.sim.roomSync.peers.keys()].sort().join();
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const hosts = (room: CoopRoom) => room.players.filter((p) => p.h.sim.roomSync.isHost).map((p) => p.name).join();
const locked = (h: AgentHarness) => [...h.sim.career.blockedBridgeIds].sort().join();

/** On foot at a spot, facing `yaw`, with the car left where it was */
function stand(h: AgentHarness, pos: { x: number; y: number; z: number }, yaw = 0): void {
  const a = me(h);
  const car = h.sim.getLocalVehicle();
  if (car) {
    car.driverId = null;
    car.speed = 0;
    car.vel = { x: 0, y: 0, z: 0 };
  }
  a.vehicleId = null;
  a.insideBuildingId = null;
  a.pos = { ...pos };
  a.vel = { x: 0, y: 0, z: 0 };
  a.yaw = yaw;
}

/** Everyone starts at the wheel at their own bay */
function carOf(h: AgentHarness): VehicleState {
  const car = h.sim.getLocalVehicle();
  expect(car, 'should be driving');
  return car;
}

function boardFriend(room: CoopRoom, rider: AgentHarness, driver: AgentHarness): void {
  const { pos } = carOf(driver);
  stand(rider, { ...pos, x: pos.x + 2 });
  room.tick(0.2);
  rider.press('interact');
  expect(rider.sim.rideAlong.ride, `should be aboard, the prompt said "${rider.observe().prompt}"`);
}

function heistAt(h: AgentHarness, id: string) {
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  stand(h, { x: node.x, y: node.baseY, z: node.z });
  me(h).masked = true;
  return node;
}

const bothLinks = (name: string, run: (link: Link) => () => void) =>
  (['tabs', 'relay', 'server'] as const).map((link) => ({ name: `co-op (#566): ${name} (${link})`, run: run(link) }));

const played: { name: string; run: ReturnType<typeof coop> | (() => void) }[] = [
  ...bothLinks('three friends see each other, one hosts, and a late friend catches up', (link) => coop(link, (room) => {
    const b = room.join('b', { delayMs: 40 });
    const c = room.join('c', { delayMs: 40 });
    room.tick(0.6);
    expect(seenBy(b) === 'c' && seenBy(c) === 'b', `b sees "${seenBy(b)}", c sees "${seenBy(c)}"`);
    expect(hosts(room) === 'b', `one host, got "${hosts(room)}"`);
    b.sim.addHeat(4);
    const pane = b.sim.glass.windows.find((p) => p.id.endsWith('/front/1'))!;
    const side = (d: number) => ({ x: pane.x + d * Math.sin(pane.yaw), y: pane.y, z: pane.z + d * Math.cos(pane.yaw) });
    b.sim.glass.shoot(side(1), side(-1));
    room.tick(0.4);
    expect(c.sim.glass.broken.has(pane.id), 'c should see the window break');

    // the newcomer has the lowest id, so they take over as host and must not reset the town
    const a = room.join('a', { delayMs: 40, bay: 1 });
    room.tick(0.6);
    expect(hosts(room) === 'a' && seenBy(a) === 'b,c' && seenBy(c) === 'a,b', `host "${hosts(room)}", a sees "${seenBy(a)}"`);
    expect(a.sim.glass.broken.has(pane.id), 'a late friend should find the window broken');
    expect(locked(a) && locked(a) === locked(b) && locked(b) === locked(c), `bridges differ: ${locked(a)} / ${locked(b)} / ${locked(c)}`);
    expect(!a.sim.career.heat && !c.sim.career.heat, "one friend's Heat is not the others'");
  })),
  ...bothLinks('they see each other walk and drive, over a slow connection', (link) => coop(link, (room) => {
    const a = room.join('a', { delayMs: 75 }), b = room.join('b', { delayMs: 75 });
    room.tick(0.4);
    const car = carOf(a);
    const from = { ...car.pos };
    room.tick(2, [[a, { throttle: 1 }]]);
    const there = seen(b, 'a')!;
    expect(gap(car.pos, from) > 5, 'the car should have moved');
    expect(there.inVehicle && there.archetype === car.archetype, 'b should see a driving that car');
    // 150 ms on the way, and a packet every 65 ms
    expect(gap(there.pos, car.pos) <= Math.abs(car.speed) * 0.25 + 0.1, `b sees the car ${gap(there.pos, car.pos).toFixed(1)} m behind at ${car.speed.toFixed(0)} m/s`);

    stand(b, { ...from, x: from.x + 6 });
    room.tick(0.4);
    const start = { ...me(b).pos };
    room.tick(1, [[b, { throttle: 1 }]]);
    room.tick(0.5);
    expect(gap(me(b).pos, start) > 1, 'b should have walked');
    expect(!seen(a, 'b')!.inVehicle && gap(seen(a, 'b')!.pos, me(b).pos) < 0.2, 'a should see b on foot where they stopped');
  })),
  {
    name: 'co-op (#566): a friend rides along with their loot, and is set down safely when the driver drops out',
    run: coop('relay', (room, earned) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      room.tick(0.4);
      const crate = createItem('cyber_stash', me(b).pos);
      expect(giveItemToAgent(me(b), crate), 'b should have a free hand');
      b.sim.items.push(crate);
      earned(b, 0, ['cyber_stash']);
      boardFriend(room, b, a);
      room.tick(0.3);
      expect(seen(a, 'b')?.riding?.driverId === 'a', 'the driver should know who is aboard');
      const car = carOf(a);
      room.tick(1.5, [[a, { throttle: 1 }]]);
      // 120 ms on the way, a packet every 65 ms, and the smoothing on top
      expect(gap(me(b).pos, car.pos) < 2 + Math.abs(car.speed) * 0.3, `the passenger is ${gap(me(b).pos, car.pos).toFixed(1)} m from the car`);
      room.drop(a);
      room.tick(4.5);
      expect(!b.sim.rideAlong.ride && !me(b).vehicleId, 'the ride should end with the driver gone');
      expect(crate.holderId === me(b).id, 'the passenger should still hold the crate');
    }),
  },
  ...bothLinks("a passenger hears the driver's radio and can change the station for both (#404)", (link) => coop(link, (room) => {
    const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
    room.tick(0.4);
    boardFriend(room, b, a);
    room.tick(0.4);
    const heard = () => [a, b].map((h) => h.sim.carRadio.now()?.setting).join();
    const first = a.sim.carRadio.now()!.setting;
    expect(heard() === `${first},${first}`, `driver and passenger hear ${heard()}`);
    b.press('radio_next');
    room.tick(2.5); // longer than the passenger's own turn counts without the driver
    expect(!heard().includes(first) && new Set(heard().split(',')).size === 1, `after the passenger tuned from ${first} they hear ${heard()}`);
  })),
  {
    name: "co-op (#238): a rider who reloads is back in the friend's car, unless it has driven off",
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 40 });
      a.sim.setPlayerName('Vinnie');
      let b = room.join('b', { delayMs: 40 });
      let session = room.click(b, (sim) => new SavedSession(sim));
      room.click(b, () => session.start());
      room.recount(b);
      boardFriend(room, b, a);
      room.tick(0.5);
      const reload = (away: () => void) => {
        room.click(b, () => session.leave());
        room.recount(b);
        const storage = room.leave(b);
        away();
        b = room.join('b', { delayMs: 40, storage });
        session = room.click(b, (sim) => new SavedSession(sim));
        expect(room.click(b, () => session.start()), 'the session should resume');
        room.recount(b);
        room.tick(0.5);
      };
      reload(() => room.tick(1));
      expect(b.sim.rideAlong.ride?.driverId === 'a' && seen(a, 'b')?.riding, `b should sit in Vinnie's car, the prompt says "${b.observe().prompt}"`);
      expect(!said(b, 'moved on'), 'the ride is still here');

      const from = { ...carOf(a).pos };
      reload(() => room.tick(4, [[a, { throttle: 1 }]]));
      expect(gap(carOf(a).pos, from) > 10, 'Vinnie should have driven off');
      expect(!b.sim.rideAlong.ride && !me(b).vehicleId && said(b, 'moved on without you') && gap(me(b).pos, from) < 5, 'b stands where the car was');
    }),
  },
  {
    name: 'co-op (#566): two friends take the last seat in the same moment, and one gets it',
    run: coop('relay', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 60 }));
      carOf(a).archetype = 'coupe';
      room.tick(0.4);
      const { pos } = carOf(a);
      for (const h of [b, c]) stand(h, { ...pos, x: pos.x + 2 });
      room.tick(0.3);
      room.together([[b, { interact: true }], [c, { interact: true }]]);
      room.tick(0.5);
      expect(b.sim.rideAlong.ride && !c.sim.rideAlong.ride && !me(c).vehicleId, 'b keeps the seat and c is put out');
    }),
  },
  ...bothLinks('a friend who leaves is gone at once, and a host who vanishes is replaced', (link) => coop(link, (room) => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 30 }));
    room.tick(0.3);
    a.sim.addHeat(4);
    room.tick(0.3);
    expect(locked(c), 'the bridges should be locked');
    room.leave(c);
    room.tick(0.1);
    expect(seenBy(a) === 'b' && seenBy(b) === 'a', 'c should be gone for both');
    b.sim.addHeat(5); // their bay is in the Outskirts, where it cools quickly
    room.tick(0.3);
    room.crash(a);
    room.tick(1);
    expect(seenBy(b) === 'a', 'a pause of a second is not a goodbye');
    room.tick(3.3);
    expect(seenBy(b) === '' && hosts(room) === 'b', 'b should take over once a is gone');
    expect(b.sim.career.blockedBridgeIds.length === 2, 'b is still wanted, so the bridges stay locked');
  })),
  {
    name: 'co-op (#566): closing the page says goodbye at once, whatever its last frames do',
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 30 }), b = room.join('b', { delayMs: 30 });
      room.tick(0.3);
      b.sim.roomSync.sendLeave();
      room.tick(0.3); // the browser runs a few more frames before the page is really gone
      expect(seenBy(a) === '', 'b should be gone');
      room.tick(1);
      expect(seenBy(a) === 'b', 'a page the browser kept after all should come back');
    }),
  },
  {
    name: 'co-op (#566): a dropped connection comes back by itself, and nobody loses anything',
    run: coop('relay', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      room.drop(a);
      room.tick(4.2);
      expect(seenBy(a) === '' && seenBy(b) === '', 'both should play on alone');
      expect(a.sim.roomSync.isHost && b.sim.roomSync.isHost, 'and each run their own town');
      const node = heistAt(a, 'heist_shop_extort');
      a.press('interact');
      room.tick(node.durationSec + 0.3);
      earned(a, node.rewardValue);
      room.player(a).offline = false;
      room.tick(3.5);
      expect(seenBy(a) === 'b' && seenBy(b) === 'a', `after the drop a sees "${seenBy(a)}" and b sees "${seenBy(b)}"`);
      expect(hosts(room) === 'a', `one host again, got "${hosts(room)}"`);
    }),
  },
  {
    name: 'co-op (#566): the game keeps trying when it starts before the relay does',
    run: coop('relay', (room) => {
      const a = room.join('a');
      room.drop(a);
      const b = room.join('b');
      room.tick(1);
      room.player(a).offline = false;
      room.tick(3.5);
      expect(seenBy(a) === 'b' && seenBy(b) === 'a', 'they should meet');
    }),
  },
  {
    name: 'co-op (#566): a friend whose tab is in the background steps out of the game and comes back in',
    run: coop('tabs', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      room.player(a).asleep = true;
      room.tick(4.3);
      expect(seenBy(b) === '' && hosts(room).includes('b'), 'b should carry on as host');
      room.player(a).asleep = false;
      room.tick(0.3);
      expect(seenBy(b) === 'a' && seenBy(a) === 'b' && hosts(room) === 'a', 'both should be back, with one host');
    }),
  },
  {
    name: 'co-op (#566): loot goes to the hands that pick it up, and never leaves them for a friend nearby',
    run: coop('relay', (room, earned) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      const crateIn = (h: AgentHarness) => h.sim.items.find((i) => i.kind === 'cyber_stash' && !i.holderId)!;
      const [mine, theirs] = [crateIn(a), crateIn(b)];
      const secret = a.sim.city.secretTriggers.find((t) => gap(t, mine.pos) < t.radius);
      for (const h of [a, b]) {
        stand(h, { ...mine.pos });
        if (secret) earned(h, secret.rewardCash); // the crate lies at a secret spot, which pays each finder once
      }
      room.tick(0.2);
      // the same crate, in the same moment
      room.together([[a, { interact: true }], [b, { interact: true }]]);
      room.tick(0.3);
      expect(mine.holderId === me(a).id && theirs.holderId === me(b).id, 'each player holds the crate of their own town');
      me(a).activeSlot = me(a).slots.indexOf(mine.id);
      room.tick(0.3);
      expect(seen(b, 'a')?.heldItemLabel === mine.label, 'b should see what a carries');
      // [T] beside b: only the crew server can bring it to them, so without one a keeps it
      a.press('hand_off');
      expect(room.server ? !mine.holderId && !mine.consumed : mine.holderId === me(a).id, room.server ? 'it should lie there for b' : 'a should still hold it');
      a.press('drop');
      room.tick(1);
      expect(!mine.holderId && !mine.consumed, 'a dropped crate should lie there');
      expect(theirs.holderId === me(b).id, "b's hands should not notice");
      stand(a, { ...mine.pos });
      a.press('interact');
      expect((mine.holderId as string | null) === me(a).id, 'and a can pick it up again');
    }),
  },
  {
    name: 'co-op (#566): a heist pays the player who did it, once, and leaves their friend alone',
    run: coop('relay', (room, earned) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      const node = heistAt(b, 'heist_apt_breach');
      stand(a, { x: node.x + 2, y: node.baseY, z: node.z });
      room.tick(0.2);
      b.press('interact');
      expect(b.sim.activeHeist, 'the heist should start');
      room.tick(node.durationSec + 0.3);
      earned(b, node.rewardValue);
      expect(b.sim.career.heat === node.heatGain && !a.sim.career.heat, 'only the robber should be wanted');
      expect(seen(a, 'b')?.heat === node.heatGain && seen(a, 'b')?.masked, 'a should see who is wanted and masked');
      b.press('interact');
      expect(!b.sim.activeHeist && said(b, 'recently hit'), 'the place should be locked down for the robber');
    }),
  },
  ...bothLinks('a place one friend robs is taken, then shut, for the others', (link) => coop(link, (room, earned) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.3);
    b.sim.setPlayerName('Vinnie');
    const node = heistAt(b, 'heist_shop_extort');
    heistAt(a, node.id);
    b.press('interact');
    room.tick(0.3);
    expect(a.observe().prompt === `Vinnie is robbing ${node.name}`, `a's prompt says "${a.observe().prompt}"`);
    a.press('interact');
    expect(!a.sim.activeHeist && b.sim.activeHeist, 'only b, who was first, should be on it');
    room.tick(node.durationSec);
    earned(b, node.rewardValue);
    a.press('interact');
    expect(!a.sim.activeHeist && said(a, 'recently hit'), 'it should be shut for a too');

    const c = room.join('c', { delayMs: 40 });
    room.tick(0.3);
    heistAt(c, node.id);
    room.tick(0.1);
    expect(c.observe().prompt?.includes('security lockdown'), `a late friend's prompt says "${c.observe().prompt}"`);
    me(a).pos.x += 30; // out of the officers' way
    b.cheatHeat(0); // this is about the place, not about b's getaway
    me(b).masked = false;
    room.tick(HEIST_LOCKDOWN_SEC);
    for (const h of [a, b, c]) expect(!h.sim.sharedHeists.lockdown(node.id), 'it should open again for everyone, and not be kept shut by an echo');
  })),
  {
    name: 'co-op (#25): two friends who start the same heist at once get one payout',
    run: coop('server', (room, earned) => {
      const a = room.join('a', { delayMs: 150 }), b = room.join('b', { delayMs: 150 });
      room.tick(0.5);
      a.sim.setPlayerName('Vinnie');
      const node = heistAt(a, 'heist_apt_breach');
      heistAt(b, node.id);
      a.press('interact');
      b.press('interact');
      expect(a.sim.activeHeist && b.sim.activeHeist, 'neither can know about the other yet');
      room.tick(0.6);
      expect(a.sim.activeHeist && !b.sim.activeHeist && said(b, 'Vinnie got here first'), 'one of them should give way, and be told why');
      room.tick(node.durationSec);
      earned(a, node.rewardValue);
    }),
  },
  {
    name: 'co-op (#25): a robber who drops out leaves the place free for the others',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      const node = heistAt(a, 'heist_apt_breach');
      heistAt(b, node.id);
      a.press('interact');
      room.tick(1);
      room.leave(a);
      room.tick(0.3);
      b.press('interact');
      expect(b.sim.activeHeist, `b should be able to start, the prompt said "${b.observe().prompt}"`);
      room.tick(node.durationSec + 0.3);
      earned(b, node.rewardValue);
    }),
  },
  {
    name: 'co-op (#25): the lab vault one friend cracks stands open for the others',
    run: coop('server', (room, earned) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      const node = heistAt(a, 'heist_synchem_lab');
      if (node.requiredTool) me(a).utilityBelt[node.requiredTool] = true;
      a.press('interact');
      expect(a.sim.activeHeist, `the heist should start: ${a.observe().prompt}`);
      room.tick(node.durationSec + 0.4);
      earned(a, 0, ['cyber_stash', ...(node.requiredTool ? [`tool ${node.requiredTool}`] : [])]);
      const hold = (h: AgentHarness) => h.sim.doors.find((d) => d.def.id === LAB_VAULT_DOOR)!.hold;
      expect(hold(b) > 40 && hold(a) > 40, `the vault door is held ${hold(a).toFixed(0)}s for a and ${hold(b).toFixed(0)}s for b`);
    }),
  },
  {
    name: "co-op (#566): one friend's Heat locks the bridges for all, and cools down for a guest as for the host",
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      const crime = a.sim.city.heistNodes.find((n) => n.id === 'heist_shop_extort')!;
      const hideaway = [...a.sim.city.heistNodes].sort((m, n) => gap(n, crime) - gap(m, crime))[0];
      const at = (n: typeof crime) => ({ x: n.x, y: n.baseY, z: n.z });
      expect(gap(crime, hideaway) > 100, 'the hideaway should be far from the crime');
      for (const h of [a, b]) {
        h.sim.agents.forEach((x) => { if (x.isPolice) x.alive = false; });
        stand(h, at(crime));
      }
      b.sim.addHeat(HEAT.lockdown); // the heat ladder locks bridges from here (#47)
      room.tick(0.3);
      expect(locked(a) && locked(a) === locked(b), `both should see the same bridges locked: "${locked(a)}" / "${locked(b)}"`);
      expect(!a.sim.career.heat, 'a did nothing');
      a.sim.addHeat(HEAT.lockdown);
      room.tick(0.3);
      for (const h of [a, b]) stand(h, at(hideaway));
      room.tick(15.3);
      expect(a.sim.career.heat === HEAT.lockdown - 1, `hiding should cool the host down, at ${a.sim.career.heat}`);
      expect(b.sim.career.heat === HEAT.lockdown - 1, `hiding should cool the guest down too, but they are still at ${b.sim.career.heat}`);
      room.tick(0.3);
      expect(!locked(a) && !locked(b), 'and the bridges reopen');
    }),
  },
  {
    name: 'co-op (#566): a police stop still ends when a friend takes over as host',
    run: coop('relay', (room) => {
      const b = room.join('b');
      room.tick(0.3);
      const node = b.sim.city.heistNodes.find((n) => n.id === 'heist_shop_extort')!;
      stand(b, { x: node.x, y: node.baseY, z: node.z });
      // nothing on them for the officer to find
      b.sim.career.dirtyCash = 0;
      for (const id of me(b).slots) if (id) b.sim.items.find((i) => i.id === id)!.consumed = true;
      me(b).slots.fill(null);
      room.recount(b);
      b.sim.policeStop = { carId: null, anchor: null, pullOverSec: 4, progress: 0, rate: 1 };
      room.tick(1);
      room.join('a');
      room.tick(5);
      expect(!b.sim.roomSync.isHost && !b.sim.policeStop && said(b, 'Search clear'), 'the officer should finish the search');
    }),
  },
  {
    name: 'co-op (#566): a roadblock a guest rams stays down for everyone',
    run: coop('relay', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.3);
      b.sim.addHeat(4);
      room.tick(0.3);
      const id = b.sim.career.blockedBridgeIds[0];
      const bridge = b.sim.city.bridges.find((x) => x.id === id)!;
      const car = carOf(b);
      Object.assign(car, { archetype: 'truck', hasRamBumper: true, health: 200, maxHealth: 200, yaw: 0, speed: 24 });
      car.vel.z = car.speed;
      car.pos = { x: bridge.x, y: bridge.topY, z: bridge.z - bridge.widthZ / 2 };
      for (let i = 0; i < 30 && !said(b, 'SMASHED'); i++) room.tick(0.1, [[b, { throttle: 1 }]]);
      expect(said(b, 'SMASHED'), 'the ram should go through');
      room.tick(0.5, [[b, { throttle: 1 }]]);
      for (const [name, h] of [['a', a], ['b', b], ['c', c]] as const) {
        expect(!h.sim.career.blockedBridgeIds.includes(id), `${name} still has the roadblock`);
        expect(h.sim.career.blockedBridgeIds.length === 1, `${name} should have the other bridge locked`);
      }
      expect(b.sim.sandbox.eventLog.filter((e) => e.text.includes('SMASHED')).length === 1, 'the ram should cost armor once');
    }),
  },
  {
    name: "co-op (#566): bridges a friend's Heat had locked are open when you come back without them",
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      const session = room.click(a, (sim) => new SavedSession(sim));
      room.click(a, () => session.start());
      room.recount(a);
      room.tick(0.3);
      b.cheatHeat(4);
      room.tick(1);
      expect(locked(a) && a.sim.career.heat === 0, "b's Heat should lock a's bridges");
      room.click(a, () => session.leave());
      const storage = room.leave(a);
      room.leave(b);
      const again = room.join('a', { bay: 1, storage });
      room.click(again, (sim) => new SavedSession(sim).start());
      room.recount(again);
      room.tick(1);
      expect(!locked(again), `nobody is wanted, but these are locked: ${locked(again)}`);
    }),
  },
  {
    name: 'co-op (#566): a door one friend opens opens for the other',
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      const homes = [a, b].map((h) => h.sim.city.placements.hideout.siteId);
      const { def } = a.sim.doors.find((d) => d.def.kind === 'rollup' && !homes.includes(d.def.buildingId))!;
      stand(a, { x: def.x + def.nx * 2, y: def.baseY, z: def.z + def.nz * 2 }, Math.atan2(-def.nx, -def.nz));
      room.tick(0.2);
      expect(b.sim.doors.find((d) => d.def.id === def.id)!.open === 0, 'nobody has opened it yet');
      a.press('interact');
      room.tick(1.5);
      for (const h of [a, b]) expect(h.sim.doors.find((d) => d.def.id === def.id)!.open > 0.5, 'the door should be open for both');
    }),
  },
  {
    name: 'co-op (#566): each friend has their own bay, job and money, and finds them again after a reload',
    run: coop('relay', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      expect(room.click(a, (sim) => sim.hideoutAcceptFreightJob()), 'a takes a job');
      earned(a, 0, ['freight_pallet']);
      room.tick(0.3);
      expect(!b.sim.career.activeFreightJob, "b has no part in a's job");
      const homeOf = (h: AgentHarness) => h.sim.city.placements.hideout.siteId;
      expect(homeOf(a) !== homeOf(b), 'they live in different bays');
      expect(!b.sim.isOwnedHideout(homeOf(a)) && b.sim.whyNotForSale(homeOf(a))?.includes('owned by'), "a's bay is not b's to use or buy");
      const node = heistAt(b, 'heist_shop_extort');
      b.press('interact');
      room.tick(node.durationSec + 0.3);
      earned(b, node.rewardValue);
      const had = b.sim.career.dirtyCash;
      const saved = room.leave(b);
      room.tick(0.2);
      const again = room.join('b', { bay: 2, storage: saved });
      room.tick(0.3);
      expect(again.sim.career.dirtyCash === had, `b came back with $${again.sim.career.dirtyCash} instead of $${had}`);
      expect(a.sim.career.activeFreightJob && seenBy(a) === 'b', 'a should not notice more than that');
    }),
  },
  {
    name: 'co-op (#566): two tabs in one browser keep separate money when each has its own bay',
    run: coop('tabs', (room, earned) => {
      const a = room.join('a', { bay: 1 }), b = room.join('b', { bay: 2 });
      room.tick(0.3);
      const node = heistAt(a, 'heist_shop_extort');
      a.press('interact');
      room.tick(node.durationSec + 0.3);
      earned(a, node.rewardValue);
      const had = [a, b].map((h) => h.sim.career.dirtyCash);
      expect(room.click(b, (sim) => sim.hideoutAcceptFreightJob()), 'b does something that saves');
      earned(b, 0, ['freight_pallet']);
      room.leave(a);
      room.leave(b);
      const back = [room.join('a', { bay: 1 }), room.join('b', { bay: 2 })];
      expect(!back[0].sim.career.activeFreightJob && back[1].sim.career.activeFreightJob, "b's job belongs to bay 2");
      back.forEach((h, i) => expect(h.sim.career.dirtyCash === had[i], `bay ${i + 1} came back with $${h.sim.career.dirtyCash} instead of $${had[i]}`));
    }),
  },
  {
    name: "co-op (#566): people keep walking in a guest's town",
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      const nav = JSON.parse(readFileSync(navFile, 'utf8'));
      for (const h of [a, b]) h.sim.population = createPopulation(nav, pedestrianCrossings(h.sim.city), 10);
      room.tick(0.2);
      for (const h of [a, b]) {
        const people = h.sim.population!.people;
        const from = people.map((p) => ({ ...p.pos }));
        room.tick(1);
        expect(people.filter((p, i) => gap(p.pos, from[i]) > 0.3).length > 3, `${room.player(h).name}'s town is standing still`);
      }
    }),
  },
  {
    name: "co-op (#566): a packet from a newer or broken game doesn't stop anyone's",
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      const good = structuredClone(seen(a, 'b')!);
      room.player(b).asleep = true;
      const send = (payload: unknown) => (b.sim.roomSync as unknown as { transmit(m: unknown): void }).transmit({ type: 'state', payload });
      for (const bad of [{ ...good, archetype: 'hovercraft', inVehicle: true }, { ...good, pos: { ...good.pos, x: null } }, { ...good, pos: undefined }, undefined]) {
        send(bad);
        room.tick(0.1);
      }
      room.player(b).asleep = false;
      room.tick(0.3);
      expect(seenBy(a) === 'b' && a.sim.elapsedSec > 0.9, 'a should play on and still see b');
    }),
  },
  {
    name: 'co-op (#566): the crew server passes on everything a real game says about its player',
    run: coop('relay', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.3);
      boardFriend(room, b, a);
      b.sim.career.utilityBelt.keycard = true;
      a.sim.addHeat(2);
      const mark = { x: Math.round(me(b).pos.x), z: Math.round(me(b).pos.z) };
      room.click(a, (sim) => sim.pinOnMap({ label: 'Meet here', ...mark }));
      room.tick(0.3);
      expect(gap(seen(b, 'a')?.pin ?? { x: Infinity, z: 0 }, mark) === 0, 'b should see where a marked the map');
      const node = heistAt(b, 'heist_apt_breach');
      room.tick(0.3); // off the car first
      b.press('interact');
      room.tick(node.durationSec + 0.3);
      earned(b, node.rewardValue);
      b.sim.career.utilityBelt.keycard = false;

      const server = new CrewRoom('HARBOR', new MemorySaveStore(), () => 1);
      server.onCreate();
      const heard: ServerMessage[] = [];
      const clients = Object.fromEntries(['a', 'b', 'watcher'].map((id): [string, RoomClient] => [id, { sessionId: `s-${id}`, send: (m) => id === 'watcher' && heard.push(m) }]));
      for (const [id, client] of Object.entries(clients)) expect(server.onJoin(client, id, id).ok, `${id} should get in`);
      const states = room.sent.filter((m) => m.msg.type === 'state');
      expect(states.some((m) => (m.msg.payload as PeerStateWire).riding), 'one of them should be riding');
      expect(states.some((m) => (m.msg.payload as PeerStateWire).heist) && states.some((m) => (m.msg.payload as PeerStateWire).heistHits), 'one of them should have robbed a place');
      for (const { from, msg } of states) {
        heard.length = 0;
        server.onMessage(clients[from], structuredClone(msg));
        const got = heard.find((m) => m.type === 'peer_state');
        const { ts: _sentAt, bayIndex: _bay, ...want } = JSON.parse(JSON.stringify(msg.payload)) as PeerStateWire;
        expect(got, `the server refused ${JSON.stringify(want)}`);
        const { ts: _at, bayIndex: _own, ...have } = got.payload;
        for (const [key, value] of Object.entries(want)) {
          expect(JSON.stringify(have[key as keyof typeof have]) === JSON.stringify(value), `the server lost "${key}": ${JSON.stringify(value)}`);
        }
      }
    }),
  },
];

/** What was written for the relay has to hold on the crew server as well */
const onServer = played.flatMap(({ name, run }) =>
  'over' in run && run.link === 'relay' && !name.endsWith('(relay)') ? [{ name: `${name} (server)`, run: run.over('server') }] : []);

export const coopScenarios: { name: string; run: () => void }[] = [...played, ...onServer];

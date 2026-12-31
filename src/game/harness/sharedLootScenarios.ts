import { validateClientMessage } from '../../../server/validators';
import { MAX_LOOT } from '../../../server/townLoot';
import { HARBOR_CITY } from '../data/harborCity';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { ItemEntity, ItemKind } from '../data/types';
import { stow } from '../sim/inventory';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Dropped loot that everyone in town sees (#25), played through the crew server. `coop` counts everyone's goods. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Earned = (h: AgentHarness, money: number, goods?: string[]) => void;
const scenario = (name: string, run: (room: CoopRoom, earned: Earned) => void) => ({ name: `shared loot (#25): ${name}`, run: coop('server', run) as () => void });
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const inTown = (h: AgentHarness) => h.sim.items.filter((i) => i.townLootId && !i.consumed);
const held = (h: AgentHarness, kind: ItemKind) => h.sim.items.filter((i) => i.kind === kind && !i.consumed && me(h).slots.includes(i.id));
const onServer = (room: CoopRoom) => room.server!.room.getSnapshot().loot!;

/** On foot in the street with empty hands */
/** In the street in front of the first bay */
const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
function stand(h: AgentHarness, dx = 0): void {
  const a = me(h);
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  a.vehicleId = null;
  h.cheatTeleport(STREET.x + dx, STREET.z - 6, 0, 0);
  for (const id of a.slots) {
    const it = h.sim.items.find((i) => i.id === id);
    if (it) it.consumed = true;
  }
  a.slots = [null, null, null];
  a.activeSlot = 0;
}

function give(h: AgentHarness, kind: ItemKind, extra: Partial<ItemEntity> = {}): ItemEntity {
  const item = Object.assign(createItem(kind, me(h).pos), extra);
  expect(giveItemToAgent(me(h), item), 'needs a free hand');
  me(h).activeSlot = me(h).slots.indexOf(item.id);
  h.sim.items.push(item);
  h.wait(0.05);
  return item;
}

const goTo = (h: AgentHarness, item: ItemEntity) => h.cheatTeleport(item.pos.x + 0.6, item.pos.z, 0, 0);
const loose = (h: AgentHarness, kind: ItemKind) => h.sim.items.find((i) => i.kind === kind && !i.consumed && !i.holderId && !i.secretStashId && Math.hypot(i.pos.x - me(h).pos.x, i.pos.z - me(h).pos.z) < 8)!;

/** Side by side, out of reach of every parked car's door */
const h2h = (a: AgentHarness, b: AgentHarness) => b.cheatTeleport(me(a).pos.x + 1.5, me(a).pos.z, 0, 0);

/** Two or more friends in the street. What they stand there with is thrown away first, so the books start clean. */
function street(room: CoopRoom, names: string[], delayMs = 40): AgentHarness[] {
  const all = names.map((n) => room.join(n, { delayMs }));
  room.tick(0.3);
  all.forEach((h, i) => stand(h, i * 1.2));
  room.tick(0.1);
  all.forEach((h) => room.recount(h));
  return all;
}

export const sharedLootScenarios: { name: string; run: () => void }[] = [
  scenario('a friend picks up what you drop, just as it was', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    a.sim.setPlayerName('Vinnie');
    give(a, 'cyber_stash', { value: 7777 });
    a.press('drop');
    room.tick(2);
    const [there] = inTown(b);
    expect(inTown(a).length === 1 && there?.kind === 'cyber_stash' && there.value === 7777, `b should see one crate: ${JSON.stringify(there)}`);
    expect(Math.hypot(there.pos.x - inTown(a)[0].pos.x, there.pos.z - inTown(a)[0].pos.z) < 0.1, 'in the same spot');
    goTo(b, there);
    room.tick(0.1);
    expect(b.observe().prompt?.includes('Pick up'), `the prompt says "${b.observe().prompt}"`);
    b.press('interact');
    room.tick(0.3);
    expect(held(b, 'cyber_stash')[0]?.value === 7777 && !inTown(a).length && !inTown(b).length, 'b has it, and it is gone for a');
    earned(b, 0, ['cyber_stash']);
    expect(!onServer(room).ground.length && !onServer(room).hands.length, 'the server is done with it');
  }),
  scenario('inventory (#896): packed goods stay private until dropped, only the server winner can stow them', (room, earned) => {
    const [a, b, c] = street(room, ['a', 'b', 'c'], 120);
    const goods = give(c, 'cyber_stash', { value: 7777 });
    expect(stow(me(c), c.sim.items, goods.id), 'stow before drop');
    room.tick(1);
    expect(inTown(a).length === 0, 'packed items are not shared loot');
    c.sim.dropInventoryItem(goods.id);
    room.tick(2);
    const { x, z } = inTown(a)[0].pos;
    a.cheatTeleport(x + 0.8, z, 0, 0);
    b.cheatTeleport(x - 0.8, z, 0, 0);
    room.tick(0.1);
    room.together([[a, { interact: true }], [b, { interact: true }]]);
    room.tick(1);
    const winners = [a, b].filter(h => held(h, 'cyber_stash').length);
    expect(winners.length === 1, 'server must award exactly one crate');
    const winner = winners[0], item = held(winner, 'cyber_stash')[0];
    expect(item.value === 7777 && stow(me(winner), winner.sim.items, item.id), 'identity and value survive transfer');
    room.tick(1);
    expect(!onServer(room).ground.length && !onServer(room).hands.length && !me(c).packed?.length, 'no duplicate remains');
    earned(winner, 0, ['cyber_stash']);
  }),
  scenario('two friends grab the same bag at once and one of them has it', (room, earned) => {
    const [a, b, c] = street(room, ['a', 'b', 'c'], 120);
    give(c, 'vault_duffel');
    c.press('drop');
    room.tick(2);
    const { x, z } = inTown(a)[0].pos;
    a.cheatTeleport(x + 0.8, z, 0, 0);
    b.cheatTeleport(x - 0.8, z, 0, 0);
    room.tick(0.1);
    room.together([[a, { interact: true }], [b, { interact: true }]]);
    room.tick(1);
    const [winner, loser] = held(a, 'vault_duffel').length ? [a, b] : [b, a];
    expect(held(winner, 'vault_duffel').length === 1 && !held(loser, 'vault_duffel').length, 'exactly one should hold it');
    expect(said(loser, 'got there first'), 'the other should be told');
    winner.press('drop');
    room.tick(1.5);
    expect(inTown(loser).length === 1, 'and it can be dropped and shared again');
    goTo(loser, inTown(loser)[0]);
    loser.press('interact');
    room.tick(1);
    earned(loser, 0, ['vault_duffel']);
  }),
  scenario('loot stays in town when its owner leaves and when the server restarts', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    give(a, 'lab_sample');
    a.press('drop');
    room.tick(1);
    room.leave(a);
    room.tick(0.3);
    room.stopServer();
    room.tick(1);
    expect(inTown(b).length === 1, 'b still sees it while the server is away');
    goTo(b, inTown(b)[0]);
    b.press('interact');
    room.tick(0.2);
    expect(!held(b, 'lab_sample').length && said(b, 'No connection'), 'nobody can take it then');
    room.startServer();
    room.tick(5);
    const c = room.join('c');
    room.tick(0.5);
    expect(inTown(c).length === 1 && inTown(b).length === 1, `c sees ${inTown(c).length}, b sees ${inTown(b).length}`);
    b.press('interact');
    room.tick(0.5);
    expect(held(b, 'lab_sample').length === 1 && !inTown(c).length, 'now b can have it');
    earned(b, 0, ['lab_sample']);
  }),
  scenario('a line that dies halfway through a pickup or a drop neither loses nor doubles it', (room, earned) => {
    // the moment it dies, in ms after the key: before the server hears, on the way back, and after
    for (const [step, ms] of [20, 130, 260].entries()) {
      const names = [`a${step}`, `b${step}`];
      const [a, b] = street(room, names, 100);
      give(a, 'cyber_stash');
      a.press('drop');
      room.tick(ms / 1000);
      room.drop(a);
      room.tick(2);
      room.back(a);
      room.tick(5);
      expect(onServer(room).ground.length === 1 && inTown(a).length === 1 && inTown(b).length === 1, `dropped, dead after ${ms} ms: ${onServer(room).ground.length} on the ground, a sees ${inTown(a).length}, b sees ${inTown(b).length}`);

      goTo(b, inTown(b)[0]);
      room.tick(0.1);
      b.press('interact');
      room.tick(ms / 1000);
      room.drop(b);
      room.tick(2);
      room.back(b);
      room.tick(5);
      if (!held(b, 'cyber_stash').length) { // the question never arrived: it still lies there
        expect(inTown(b).length === 1, `taken, dead after ${ms} ms: it is gone`);
        b.press('interact');
        room.tick(1);
      }
      expect(held(b, 'cyber_stash').length === 1 && !inTown(a).length && !onServer(room).ground.length, `taken, dead after ${ms} ms: b has ${held(b, 'cyber_stash').length}, a sees ${inTown(a).length}`);
      earned(b, 0, ['cyber_stash']);
      room.leave(a);
      room.leave(b);
      room.tick(0.5);
    }
  }),
  scenario('a gun you leave in the street is not yours any more, and keeps its rounds', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    give(a, 'sidearm', { ammo: 3, spareAmmo: 7, suppressor: 'fitted' });
    room.tick(1.5);
    const guns = () => a.sim.career.guns?.filter((g) => g.ammo === 3).length;
    expect(guns() === 1, 'a owns it first');
    a.press('drop');
    room.tick(3);
    expect(guns() === 0, 'and would not find it at home after a reload');
    goTo(b, inTown(b)[0]);
    room.tick(0.1);
    b.press('interact');
    room.tick(0.5);
    const [gun] = held(b, 'sidearm');
    expect(gun?.ammo === 3 && gun.spareAmmo === 7 && gun.suppressor === 'fitted', `b got ${JSON.stringify(gun)}`);
    earned(b, 0, ['sidearm']);
  }),
  scenario('picked up cash joins the bundle in your hands, and with full hands a bag goes back down', (room, earned) => {
    const [a, b] = street(room, ['a', 'b'], 150);
    give(a, 'cash_dirty', { value: 1200, label: '$1,200 Dirty Cash' });
    a.press('drop');
    room.tick(1.5);
    give(b, 'cash_dirty', { value: 300, label: '$300 Dirty Cash' });
    goTo(b, inTown(b)[0]);
    room.tick(0.1);
    b.press('interact');
    room.tick(0.6);
    expect(held(b, 'cash_dirty').length === 1 && held(b, 'cash_dirty')[0].value === 1500, 'one bundle of $1,500');
    earned(b, 1500, ['cash_dirty']);

    give(a, 'cyber_stash');
    a.press('drop');
    room.tick(1.5);
    goTo(b, inTown(b)[0]);
    room.tick(0.1);
    b.press('interact');
    for (const kind of ['lab_sample', 'lab_sample'] as const) give(b, kind); // quicker than the answer
    room.tick(1.5);
    expect(!held(b, 'cyber_stash').length && inTown(a).length === 1 && inTown(b).length === 1, 'it should lie there for everyone again');
    earned(b, 0, ['lab_sample', 'lab_sample']);
  }),
  scenario('[T] beside a friend gives it to them, not to a gang driver who passes', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    const crate = give(a, 'cyber_stash', { value: 7777 });
    // a Pier Rats car stops closer to a than b is
    const driver = a.sim.agents.find((x) => x.isBot && !x.isPolice && !x.isFleetDriver && !x.botHostileToLocal && x.vehicleId)!;
    const car = a.sim.vehicles.find((v) => v.id === driver.vehicleId)!;
    const pullUp = () => {
      Object.assign(car.pos, { x: me(a).pos.x - 1, z: me(a).pos.z });
      Object.assign(driver.pos, car.pos);
    };
    h2h(a, b);
    pullUp();
    a.press('hand_off');
    room.tick(1);
    expect(!driver.slots.includes(crate.id), `the gang drove off with it: "${a.sim.sandbox.eventLog[0]?.text}"`);
    expect(said(a, 'They can take it with [E]'), `a should be told, got "${a.sim.sandbox.eventLog[0]?.text}"`);
    goTo(b, loose(b, 'cyber_stash'));
    b.press('interact');
    room.tick(0.5);
    expect(held(b, 'cyber_stash')[0]?.value === 7777 && !inTown(a).length && !inTown(b).length, 'b should have it, and nobody else');
    earned(b, 0, ['cyber_stash']);
    // furniture is yours alone, and nothing changes hands with the line down
    const printer = give(a, 'printer_small');
    h2h(a, b);
    pullUp();
    a.press('hand_off');
    expect(printer.holderId === me(a).id, 'a printer should stay in your hands');
    earned(a, 0, ['printer_small']);
  }),
  scenario('the friend [T] is for hears about it, also where the crate is too far away to have a prompt', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    a.sim.setPlayerName('Vinnie');
    b.sim.setPlayerName('Marisol');
    b.cheatTeleport(me(a).pos.x + 6, me(a).pos.z, 0, 0);
    give(a, 'cyber_stash');
    room.tick(0.3);
    a.press('hand_off');
    room.tick(0.5);
    expect(!b.observe().prompt?.includes('Pick up'), 'it lies out of reach');
    expect(said(b, `Vinnie put the ${ITEM_TEMPLATES.cyber_stash.label} down for Marisol`), `b heard "${b.sim.sandbox.eventLog[0]?.text}"`);
    earned(a, 0);
    goTo(b, inTown(b)[0]);
    b.press('interact');
    room.tick(0.5);
    earned(b, 0, ['cyber_stash']);
  }),
  scenario('job cargo stays in your own game, and so does a drop when the ground is full', (room, earned) => {
    const [a, b] = street(room, ['a', 'b']);
    give(a, 'freight_pallet', { freightJobId: 'job' });
    a.press('drop');
    room.tick(1);
    earned(a, 0, ['freight_pallet']);
    expect(!inTown(a).length && !inTown(b).length, 'a pallet is part of a job');
    const { ground } = onServer(room);
    const bag = { kind: 'garbage_bag', label: 'Bag', value: 0, pos: me(b).pos, vel: me(b).vel, yaw: 0 };
    for (let i = 0; i < MAX_LOOT; i++) ground.push({ ...bag, id: `old-${i}` });
    stand(a, 20);
    give(a, 'cyber_stash');
    a.press('drop');
    room.tick(1.5);
    earned(a, 0, ['cyber_stash']);
    expect(!inTown(b).length, 'the server has no room for it');
    goTo(a, loose(a, 'cyber_stash'));
    a.press('interact');
    expect(held(a, 'cyber_stash').length === 1, 'a can still pick it up');
  }),
  scenario('a raid that takes loot off your floor takes it out of the town', (room) => {
    const [a, b] = street(room, ['a', 'b']);
    give(a, 'cyber_stash');
    a.press('drop');
    room.tick(1);
    inTown(a)[0].consumed = true;
    room.tick(0.5);
    expect(!inTown(b).length && !onServer(room).ground.length && !onServer(room).hands.length, 'it should be gone for everyone');
  }),
  {
    name: 'shared loot (#25): without the crew server a drop is only your own',
    run: coop('relay', (room, earned) => {
      const [a, b] = street(room, ['a', 'b']);
      give(a, 'cyber_stash');
      a.press('drop');
      room.tick(1);
      earned(a, 0, ['cyber_stash']);
      expect(!inTown(a).length && !inTown(b).length && !room.sent.some((m) => m.msg.type.startsWith('loot')), 'nothing should be sent');
      goTo(a, loose(a, 'cyber_stash'));
      a.press('interact');
      expect(held(a, 'cyber_stash').length === 1, 'and picking it up is at once');
    }) as () => void,
  },
  {
    name: 'shared loot (#25): the server refuses nonsense',
    run: () => {
      const item = { id: 'a-1', kind: 'cyber_stash', label: 'Crate', value: 5, pos: { x: 1, y: 0, z: 1 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0 };
      const ok = (extra: object) => validateClientMessage({ type: 'loot_drop', item: { ...item, ...extra } }).ok;
      expect(ok({}) && ok({ ammo: 3, suppressor: 'off' }), 'a normal crate is fine');
      const bad = [{ id: '' }, { kind: 7 }, { label: 'x'.repeat(65) }, { value: -1 }, { value: Infinity }, { value: 1e12 }, { pos: null }, { pos: { x: NaN, y: 0, z: 0 } }, { vel: { x: 0, y: 1e9, z: 0 } }, { yaw: '0' }];
      for (const extra of bad) expect(!ok(extra), `should be refused: ${JSON.stringify(extra)}`);
      expect(!validateClientMessage({ type: 'loot_take', id: 'a-1' }).ok && !validateClientMessage({ type: 'loot_got', id: '../x' }).ok, 'half a request is no request');
    },
  },
];

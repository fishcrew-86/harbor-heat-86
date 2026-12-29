import { validateClientMessage } from '../../../server/validators';
import { resolveCityPlacementVec3 } from '../data/sites';
import { HARBOR_CITY } from '../data/harborCity';
import type { AgentState, ItemEntity, ItemKind, Vec3 } from '../data/types';
import { ownMarkers } from '../render/ownMarkers';
import { bustRows } from '../render/bustHud';
import { dirtySeizeShare, DUFFEL_PIN, DUFFEL_SEC, isRoof, SEIZE_HIGH, SEIZE_LOW } from '../sim/bustPenalty';
import { CAB_FARE } from '../sim/quickCab';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { getContainingInteriorBuilding, querySupportSurface } from '../sim/math';
import { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { withSavedCareer } from './saveFixture';
import { SavedSession } from '../sim/savedSession';

/** Graduated busts (#804): the share of cash, one tool, the duffel, and the cab back. Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const bust = (h: AgentHarness) => (h.sim as unknown as { triggerBusted(a: AgentState): void }).triggerBusted(me(h));
const duffels = (h: AgentHarness) => h.sim.items.filter((i) => i.bag && !i.consumed);
const have = (h: AgentHarness, kind: ItemKind) => h.sim.items.filter((i) => i.kind === kind && !i.consumed && !i.townLootId);
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const STREET = HARBOR_CITY.freightNodes.find((n) => n.id === 'taxi_commercial')!;

/** On foot at a taxi stop in town, with empty hands */
function stand(h: AgentHarness, at: { x: number; z: number } = STREET, y = 0): void {
  const a = me(h);
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  a.vehicleId = null;
  h.sim.career.dirtyCash = 0;
  h.cheatTeleport(at.x, at.z, y, 0);
  for (const id of a.slots) {
    const it = h.sim.items.find((i) => i.id === id);
    if (it) it.consumed = true;
  }
  a.slots = [null, null, null];
  a.activeSlot = 0;
}

function give(h: AgentHarness, kind: ItemKind, extra: Partial<ItemEntity> = {}): ItemEntity {
  const item = Object.assign(createItem(kind, me(h).pos), extra);
  h.sim.items.push(item);
  expect(giveItemToAgent(me(h), item), 'needs a free hand');
  return item;
}

function goTo(h: AgentHarness, p: Vec3): void {
  h.cheatTeleport(p.x + 0.5, p.z, p.y, 0);
}

function reachable(h: AgentHarness, p: Vec3): void {
  const { city } = h.sim;
  const s = querySupportSurface(city, p.x, p.z, p.y);
  expect(!s.isWater && Math.abs(s.y - p.y) < 0.5, `it should lie on dry ground: ${JSON.stringify(p)} over ${s.surfaceId}`);
  expect(!getContainingInteriorBuilding(city, p) && !isRoof(s.surfaceId), `not indoors or on a roof: ${s.surfaceId}`);
}

export const bustPenaltyScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'bust penalty (#804): police take 40% of your Dirty Cash with no Heat, rising smoothly to 75% at Heat 5',
    run: (h) => {
      const left = (heat: number, bundle = 0) => {
        stand(h);
        h.sim.career.dirtyCash = 10_000 - bundle;
        if (bundle) give(h, 'cash_dirty', { value: bundle });
        h.sim.career.heat = heat;
        bust(h);
        expect(!have(h, 'cash_dirty').some((i) => i.holderId === me(h).id), 'bundles are counted, not kept as well');
        return h.sim.career.dirtyCash;
      };
      expect(left(0) === 10_000 * (1 - SEIZE_LOW) && left(5) === 10_000 * (1 - SEIZE_HIGH), 'the two ends');
      expect(left(1) === 5300 && left(4) === 3200, `Heat 1 leaves ${left(1)}, Heat 4 leaves ${left(4)}`);
      expect(left(4, 6000) === 3200, 'cash in your hands counts like cash on you');
      let before = 0;
      for (let heat = 0; heat <= 5; heat += 0.25) {
        const share = dirtySeizeShare(heat);
        expect(share >= SEIZE_LOW && share <= SEIZE_HIGH && share > before && share - before < (heat ? 0.02 : 1), `no jumps: ${share} at ${heat}`);
        before = share;
      }
      stand(h);
      h.sim.career.dirtyCash = 0;
      bust(h);
      expect(h.sim.career.dirtyCash === 0 && !duffels(h).length, 'nothing on you: nothing to take, and no duffel');
    },
  },
  {
    name: 'bust penalty (#804): one illegal tool goes, the most expensive, and the rest stay',
    run: (h) => {
      stand(h);
      const belt = me(h).utilityBelt;
      belt.keycard = belt.jammer = belt.drill = belt.mask = belt.lockpick = true;
      bust(h);
      expect(!belt.drill && belt.keycard && belt.jammer && belt.mask && belt.lockpick, `only the drill: ${JSON.stringify(belt)}`);
      expect(said(h, 'Lost: Thermal Vault Drill'), h.sim.sandbox.eventLog[0].text);
      bust(h);
      expect(!belt.jammer && belt.keycard, 'then the next one');
    },
  },
  {
    name: 'bust penalty (#804): seized goods lie in a duffel by the spot, and [E] gives each of them back once',
    run: (h) => {
      stand(h);
      give(h, 'cyber_stash', { value: 7777 });
      give(h, 'sidearm', { ammo: 3, spareAmmo: 7, suppressor: 'fitted' });
      give(h, 'cash_dirty', { value: 1000 });
      h.sim.career.dirtyCash = 1000;
      h.sim.career.heat = 5;
      h.sim.career.pinnedWaypoint = null;
      bust(h);
      const [bag] = duffels(h);
      expect(duffels(h).length === 1 && Math.hypot(bag.pos.x - STREET.x, bag.pos.z - STREET.z) < 10, 'one duffel close by');
      reachable(h, bag.pos);
      expect(bag.bag!.goods.map((g) => g.kind).join() === 'cyber_stash,sidearm', `goods and no cash: ${JSON.stringify(bag.bag!.goods)}`);
      expect(!have(h, 'cyber_stash').some((i) => i.value === 7777) && h.sim.career.dirtyCash === 500, 'the goods exist only in the duffel');
      const line = h.sim.sandbox.eventLog[0].text;
      expect(line.includes('Lost: $1,500 of $2,000 Dirty Cash') && line.includes('Get back within 5:00: Tech Crate, '), line);
      const rows = bustRows(h.sim.bust!, bag.bag!.leftSec);
      expect(rows[0].text === '$1,500 Dirty Cash' && rows[1].text.includes('Tech Crate') && rows[2].text.includes('$500 Dirty Cash'), JSON.stringify(rows));

      const pinned = () => h.sim.career.pinnedWaypoint?.label;
      const mark = () => ownMarkers(h.sim.city, h.sim.getSnapshot()).find((m) => m.kind === 'seized');
      expect(mark()?.note === '5:00' && pinned() === DUFFEL_PIN, 'on the map, with its time and a route');
      h.wait(3);
      expect(mark()?.note === '4:57' || mark()?.note === '4:58', `the clock runs: ${mark()?.note}`);
      goTo(h, bag.pos);
      h.wait(0.2);
      expect(h.observe().prompt?.startsWith('[E] Take back your Tech Crate'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      h.wait(0.1);
      const gun = have(h, 'sidearm').find((i) => i.holderId === me(h).id);
      expect(have(h, 'cyber_stash').some((i) => i.value === 7777 && i.holderId === me(h).id), 'the crate is back in your hands');
      expect(gun?.ammo === 3 && gun.spareAmmo === 7 && gun.suppressor === 'fitted', `the gun as it was: ${JSON.stringify(gun)}`);
      h.press('interact');
      h.wait(0.2);
      expect(!duffels(h).length && !mark() && have(h, 'cyber_stash').filter((i) => i.value === 7777).length === 1 && !pinned(), 'once, and the map is clear');
    },
  },
  {
    name: 'bust penalty (#804): what does not fit your hands lies at your feet, and nothing goes missing',
    run: (h) => {
      stand(h);
      const vanId = h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.id === vanId)!;
      for (const kind of ['cyber_stash', 'cyber_stash', 'lab_sample', 'vault_duffel', 'jewelry_bag'] as const) {
        const item = Object.assign(createItem(kind, van.pos), { inVehicleTrunkId: van.id, value: 4321 });
        h.sim.items.push(item);
        van.trunkSlots.push(item.id);
      }
      bust(h);
      expect(!van.trunkSlots.length && duffels(h)[0].bag!.goods.length === 5, 'the van beside you is searched as well');
      goTo(h, duffels(h)[0].pos);
      h.wait(0.2);
      h.press('interact');
      h.wait(1.5);
      const back = h.sim.items.filter((i) => i.value === 4321 && !i.consumed);
      expect(back.length === 5 && back.filter((i) => i.holderId).length === 3, `${back.length} back, ${back.filter((i) => i.holderId).length} in hand`);
      expect(back.every((i) => Math.hypot(i.pos.x - me(h).pos.x, i.pos.z - me(h).pos.z) < 3), 'within reach');
    },
  },
  {
    name: 'bust penalty (#804): job cargo is lost for good, and legal goods stay',
    run: (h) => {
      stand(h);
      give(h, 'organ_cooler', { freightJobId: 'job' });
      give(h, 'smuggle_crate');
      const bat = give(h, 'bat');
      bust(h);
      expect(!duffels(h).length && me(h).slots.includes(bat.id), 'no duffel for those');
      expect(said(h, 'Lost: Organ Cooler, Air Crate') && said(h, 'Kept: Bat'), h.sim.sandbox.eventLog[0].text);
    },
  },
  {
    name: 'bust penalty (#804): the duffel is gone after five minutes, and its goods with it',
    run: (h) => {
      stand(h);
      give(h, 'cyber_stash', { value: 7777 });
      bust(h);
      const [bag] = duffels(h);
      bag.bag!.leftSec = 1;
      h.wait(0.5);
      expect(duffels(h).length === 1, 'still there');
      h.wait(1);
      expect(!duffels(h).length && said(h, 'Too late'), 'gone, and you are told');
      goTo(h, bag.pos);
      h.press('interact');
      expect(!have(h, 'cyber_stash').some((i) => i.value === 7777), 'nothing left to take');
    },
  },
  {
    name: 'bust penalty (#804): caught indoors, on a roof, at sea or in the air, the duffel lies by a street',
    run: (h) => {
      const { city } = h.sim;
      const bank = city.buildings.find((b) => b.interior?.role === 'bank_vault')!;
      const tall = city.buildings.filter((b) => !b.interior).sort((a, b) => b.height - a.height)[0];
      const boat = city.spawns.find((s) => s.archetype === 'boat')!;
      const spots: [string, Vec3][] = [
        ['bank', { x: bank.x, y: bank.baseY, z: bank.z }],
        ['roof', { x: tall.x, y: tall.baseY + tall.height, z: tall.z }],
        ['sea', { x: boat.x, y: city.waterY, z: boat.z }],
        ['air', { ...resolveCityPlacementVec3(city, 'impound_lot'), y: 60 }],
      ];
      for (const [where, at] of spots) {
        stand(h);
        me(h).pos = { ...at };
        give(h, 'cyber_stash');
        bust(h);
        const bag = duffels(h).at(-1)!;
        try {
          reachable(h, bag.pos);
        } catch (e) {
          throw new Error(`${where}: ${(e as Error).message}`);
        }
        bag.consumed = true;
      }
    },
  },
  {
    name: 'bust penalty (#804): a cab at the kerb takes you back close to the spot, for $40 or for free when you are broke',
    run: (h) => {
      for (const funds of [500, 0]) {
        stand(h);
        give(h, 'cyber_stash');
        bust(h);
        const c = h.sim.career;
        c.bankCash = 0;
        c.cleanCash = funds;
        const { cab } = h.sim.quickCab;
        expect(cab && h.sim.bust!.cab, 'a cab should be waiting');
        const walk = Math.hypot(cab.pos.x - me(h).pos.x, cab.pos.z - me(h).pos.z);
        expect(walk < 90, `within a short walk: ${walk.toFixed(0)} m`);
        reachable(h, cab.pos);
        const side = { x: cab.pos.x + Math.cos(cab.yaw) * 1.9, z: cab.pos.z - Math.sin(cab.yaw) * 1.9 };
        h.cheatTeleport(side.x, side.z, cab.pos.y, 0);
        h.wait(0.1);
        c.heat = 1;
        h.press('interact');
        expect(h.sim.quickCab.cab, 'not with the police after you');
        c.heat = 0;
        expect(h.observe().prompt?.startsWith('[E] Cab back into town'), `prompt: ${h.observe().prompt}`);
        h.press('interact');
        const bag = duffels(h).at(-1)!;
        const far = Math.hypot(bag.pos.x - me(h).pos.x, bag.pos.z - me(h).pos.z);
        expect(far > 30 && far < 160, `dropped ${far.toFixed(0)} m from the duffel`);
        expect(c.cleanCash === (funds ? funds - CAB_FARE : 0) && !h.sim.quickCab.cab, `paid once: ${c.cleanCash}`);
        h.wait(0.5);
        reachable(h, me(h).pos);
        bag.consumed = true;
      }
    },
  },
  {
    name: 'bust penalty (#804): every hideout bay and the precinct get a cab within a short walk',
    run: (h) => {
      const missing: string[] = [];
      const ends = h.sim.city.sites.filter((s) => s.nodes.return_walkway && !s.nodes.return_walkway.approach?.dock);
      const spots = [...ends.map((s) => ({ id: s.id, n: s.nodes.return_walkway, dock: Boolean(s.nodes.front_entry?.approach?.dock) })).filter((s) => !s.dock),
        { id: 'precinct', n: h.sim.city.sites.find((s) => s.nodes.impound_counter)!.nodes.impound_counter, dock: false }];
      const ground = { city: h.sim.city, colliders: h.sim.staticColliders, vehicles: [] };
      const caught = [STREET, h.sim.city.freightNodes.find((n) => n.id === 'taxi_docks')!];
      for (const { id, n } of spots) {
        const at = [...caught].sort((p, q) => Math.hypot(q.x - n.x, q.z - n.z) - Math.hypot(p.x - n.x, p.z - n.z))[0];
        const from = { x: n.x, y: n.baseY, z: n.z };
        if (!h.sim.quickCab.call(ground, from, { x: at.x, y: 0, z: at.z })) missing.push(id);
        else if (Math.hypot(h.sim.quickCab.cab!.pos.x - n.x, h.sim.quickCab.cab!.pos.z - n.z) > 90) missing.push(`${id} is far`);
      }
      expect(spots.length > 5 && !missing.length, `${spots.length} places, no cab at: ${missing}`);
    },
  },
  {
    name: 'bust penalty (#804): a reload brings back the same duffel with the time it had, and no second set of goods',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      let h!: AgentHarness, session!: SavedSession;
      const open = () => {
        h = new AgentHarness();
        session = new SavedSession(h.sim, () => clock);
        session.start();
        h.wait(0.1);
      };
      const reload = () => {
        session.leave();
        h.dispose();
        clock += 30_000;
        open();
      };
      open();
      try {
        stand(h);
        give(h, 'cyber_stash', { value: 7777 });
        h.sim.career.dirtyCash = 1000;
        bust(h);
        h.wait(20);
        const at = duffels(h)[0].pos;
        reload();
        const [bag] = duffels(h);
        expect(duffels(h).length === 1 && bag.bag!.goods.length === 1 && bag.bag!.goods[0].value === 7777, `one duffel: ${duffels(h).length}`);
        expect(Math.abs(bag.bag!.leftSec - (DUFFEL_SEC - 20)) < 1 && Math.hypot(bag.pos.x - at.x, bag.pos.z - at.z) < 0.5, `where it was, ${bag.bag!.leftSec.toFixed(1)} s left`);
        expect(h.sim.career.dirtyCash === 600 && !have(h, 'cyber_stash').some((i) => i.value === 7777), 'and nothing else came back');
        goTo(h, bag.pos);
        h.wait(0.2);
        h.press('interact');
        expect(!duffels(h).length, `taken: ${h.sim.sandbox.eventLog[0]?.text}`);
        reload();
        expect(!duffels(h).length && have(h, 'cyber_stash').filter((i) => i.value === 7777).length === 1, 'taken before the reload: yours, and the duffel is gone');
      } finally {
        h.dispose();
      }
    }),
  },
  {
    name: 'bust penalty (#804): a friend saves your goods, once, and both games agree',
    run: coop('server', (room: CoopRoom, earned) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 60 }));
      a.sim.setPlayerName('Vinnie');
      room.tick(0.3);
      [a, b].forEach((h) => stand(h));
      room.tick(0.1);
      [a, b].forEach((h) => room.recount(h));
      give(a, 'cyber_stash', { value: 7777 });
      give(a, 'sidearm', { ammo: 3 });
      room.click(a, () => bust(a));
      room.tick(1);
      room.recount(a); // the fine is paid, and the duffel is the town's
      const [seen] = duffels(b);
      expect(duffels(b).length === 1 && seen.bag!.goods.length === 2 && seen.bag!.byName === 'Vinnie', `b sees ${duffels(b).length}`);
      expect(Math.abs(seen.bag!.leftSec - duffels(a)[0].bag!.leftSec) < 1, 'one clock');
      expect(b.sim.sandbox.eventLog.some((e) => e.text.includes('Vinnie got busted')) , 'b is told');
      expect(ownMarkers(b.sim.city, b.sim.getSnapshot()).some((m) => m.kind === 'seized' && m.label.includes('Vinnie')), 'on their map');
      goTo(b, seen.pos);
      goTo(a, seen.pos);
      room.tick(0.2);
      room.together([[a, { interact: true }], [b, { interact: true }]]);
      room.tick(1);
      const got = [a, b].filter((h) => have(h, 'cyber_stash').some((i) => i.value === 7777));
      expect(got.length === 1 && !duffels(a).length && !duffels(b).length, `${got.length} of them have it`);
      earned(got[0], 0, ['cyber_stash', 'sidearm']);
      expect(!room.server!.room.getSnapshot().loot!.ground.length, 'the server is done with it');
    }) as () => void,
  },
  {
    name: 'bust penalty (#804): the town keeps the time, so reloading or dropping out gives nobody a longer or a second duffel',
    run: coop('server', (room: CoopRoom) => {
      let a = room.join('a', { delayMs: 40 });
      const b = room.join('b', { delayMs: 40 });
      room.tick(0.3);
      stand(a);
      stand(b);
      give(a, 'cyber_stash', { value: 7777 });
      room.click(a, () => bust(a));
      room.tick(1);
      room.recount(a);
      const storage = room.leave(a);
      room.tick(15);
      a = room.join('a', { delayMs: 40, storage });
      room.tick(1);
      const left = () => duffels(a)[0]?.bag!.leftSec ?? 0;
      expect(duffels(a).length === 1 && left() < 285 && left() > 275, `back after 15 s: ${duffels(a).length} with ${left().toFixed(0)} s`);
      room.drop(b);
      // hurry the clocks along
      const loot = room.server!.room.getSnapshot().loot!;
      for (const id of Object.keys(loot.until!)) loot.until![id] -= 270_000;
      duffels(a)[0].bag!.leftSec -= 270;
      room.tick(left() + 2);
      expect(!duffels(a).length, 'gone for a');
      room.back(b);
      room.tick(5);
      expect(!duffels(b).length && !room.server!.room.getSnapshot().loot!.ground.length, 'and for b and the town');
      expect(![a, b].some((h) => have(h, 'cyber_stash').some((i) => i.value === 7777)), 'nobody has the crate');
      [a, b].forEach((h) => room.recount(h));
    }) as () => void,
  },
  {
    name: 'bust penalty (#804): the server refuses a broken duffel',
    run: () => {
      const bag = { leftSec: 200, by: 'a', byName: 'Vinnie', goods: [{ kind: 'cyber_stash', label: 'Crate', value: 5 }] };
      const ok = (extra: object) => validateClientMessage({ type: 'loot_drop', item: { id: 'a-1', kind: 'seized_duffel', label: 'Seized Goods', value: 0,
        pos: { x: 1, y: 0, z: 1 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, bag: { ...bag, ...extra } } }).ok;
      expect(ok({}), 'a normal one is fine');
      for (const bad of [{ leftSec: 9999 }, { leftSec: NaN }, { by: '' }, { goods: [] }, { goods: [{ kind: 'x', label: 'y', value: -1 }] }, { goods: Array(99).fill(bag.goods[0]) }]) {
        expect(!ok(bad), `should be refused: ${JSON.stringify(bad).slice(0, 80)}`);
      }
    },
  },
];

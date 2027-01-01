import { partCode, partOf, PART_IDS, PARTS } from '../data/benchParts';
import { bench, buildPart, fitPart, losePart, newBench, stockLeft, takePart, townWeek } from '../modes/bench';
import { createInitialCareerState } from '../modes/economy';
import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { mendCareer } from '../modes/saveGuard';
import { SPOTS, WORK_SEC, type BenchSpot } from '../sim/cyberBench';
import { offers } from '../sim/storefront';
import type { AgentHarness } from './agentHarness';
import { deliverFixture } from './storeFixture';

/** The Cyber Bench (#24): parts for the vault drill and the alarm jammer */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const cyberBenchScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'cyber bench (#24): parts are built, fitted, swapped and taken out',
    run: (h) => {
      const c = h.sim.career, b = (c.bench = newBench());
      b.scrap = 3;
      expect(!buildPart(c, 'drill_quiet_2') && b.scrap === 3, '3 scrap builds nothing');
      b.scrap = 4;
      expect(buildPart(c, 'drill_quiet_2') && b.scrap === 0 && b.parts.join() === 'drill_quiet_2', `4 scrap builds it: ${JSON.stringify(b)}`);
      b.scrap = 9;
      Object.assign(b, { scrap: 6, precision: 2 });
      expect(!buildPart(c, 'drill_quiet_3') && b.scrap === 6 && b.precision === 2, 'Tier 3 needs Precision Parts too');
      b.precision = 3;
      expect(buildPart(c, 'drill_quiet_3') && Number(b.scrap) === 0 && Number(b.precision) === 0 && b.parts.pop() === 'drill_quiet_3', `6 scrap and 3 of those build it: ${JSON.stringify(b)}`);
      b.scrap = 9;
      expect(!buildPart(c, 'drill_fast_1') && b.scrap === 9, 'a Tier 1 part is bought or found, never built');
      expect(fitPart(c, 'drill_quiet_2') && b.fitted.drill === 'drill_quiet_2' && !b.parts.length, 'fitted');
      expect(!fitPart(c, 'drill_fast_1'), 'a part you do not have');
      b.parts.push('drill_fast_1', 'jam_long_1');
      expect(fitPart(c, 'drill_fast_1') && fitPart(c, 'jam_long_1'), 'one part in each tool');
      expect(JSON.stringify(b.fitted) === '{"drill":"drill_fast_1","jammer":"jam_long_1"}' && b.parts.join() === 'drill_quiet_2', `the old one comes out whole: ${JSON.stringify(b)}`);
      expect(takePart(c, 'drill') && !b.fitted.drill && b.parts.length === 2 && !takePart(c, 'drill'), 'taken out once');
      expect(losePart(c, 'jammer') === 'jam_long_1' && !b.fitted.jammer && b.parts.length === 2, 'lost with its tool');
      expect(townWeek(1) === 0 && townWeek(7) === 0 && townWeek(8) === 1, 'a week is 7 town days');
      b.stock = { week: 1, sold: ['drill_fast_1'] };
      expect(stockLeft(c, 'drill_fast_1', 1) === 0 && stockLeft(c, 'drill_quiet_1', 1) === 1 && stockLeft(c, 'drill_fast_1', 2) === 1 && stockLeft(c, 'drill_fast_2', 1) === 0, 'one of each Tier 1 part a week');
      for (const id of PART_IDS) expect(partOf(partCode(id), PARTS[id].tool) === id && !partOf(partCode(id), PARTS[id].tool === 'drill' ? 'jammer' : 'drill'), `${id} over the wire`);
      expect(!partOf(0, 'drill') && !partOf(99, 'drill') && !partOf(undefined, 'jammer') && partCode() === 0, 'a stock tool, or a part from a newer game');
    },
  },
  {
    name: 'cyber bench (#24): a damaged or newer save keeps what it can',
    run: () => {
      const fresh = createInitialCareerState(1), mend = (b: unknown) => mendCareer({ ...structuredClone(fresh), cleanCash: 777, bench: b } as never, fresh) as unknown as typeof fresh;
      const odd = mend({ fitted: { drill: 'jam_long_1', jammer: 'nope' }, parts: ['drill_fast_1', 'nope'], scrap: -3, precision: -2, stock: 4 });
      const b = bench(odd);
      expect(odd.cleanCash === 777 && !b.fitted.drill && !b.fitted.jammer && b.parts.join() === 'drill_fast_1' && b.scrap === 0 && b.precision === 0 && !b.stock.sold.length, `mended: ${JSON.stringify(b)}`);
      const good = { fitted: { drill: 'drill_fast_2' }, parts: ['jam_long_1'], scrap: 6, precision: 2, stock: { week: 2, sold: ['jam_long_1'] }, searched: { week: 2, ids: ['a'] } };
      expect(JSON.stringify(mend(good).bench) === JSON.stringify(good), `a sound one is left alone: ${JSON.stringify(mend(good).bench)}`);
      const { precision: _, ...older } = good;
      expect(bench(mend(older)).precision === 0 && bench(mend(older)).scrap === 6, 'a save from before Precision Parts');
      expect(bench(mend(undefined)).scrap === 0, 'a save from before the bench');
    },
  },
  {
    name: 'cyber bench (#24): a part goes with its tool in a bust, a hospital stay or a Raid, and loose ones stay',
    run: (h) => {
      const { sim } = h, c = sim.career, me = sim.getLocalAgent();
      const set = () => { c.bench = { ...newBench(), fitted: { drill: 'drill_fast_2', jammer: 'jam_long_1' }, parts: ['drill_quiet_1'], scrap: 3 }; Object.assign(me.utilityBelt, { keycard: false, drill: true, jammer: false }); c.storedGear = []; };
      const check = (how: string) => expect(!me.utilityBelt.drill && !bench(c).fitted.drill && bench(c).parts.join() === 'drill_quiet_1' && bench(c).scrap === 3, `${how}: ${JSON.stringify(c.bench)} ${me.utilityBelt.drill}`);
      const raw = sim as unknown as { runHideoutRaid(): void; triggerBusted(a: typeof me): void };
      if (me.vehicleId) h.press('enter_exit');
      set();
      sim.wakeAtHospital(me, null);
      check('hospital');
      set();
      me.utilityBelt.drill = false;
      c.storedGear = [{ tool: 'drill' }, { tool: 'jammer', hidden: true }];
      raw.runHideoutRaid();
      check('raid');
      expect(bench(c).fitted.jammer === 'jam_long_1' && c.storedGear.length === 1, 'a hidden tool keeps its part');
      set();
      raw.triggerBusted(me);
      check('bust');
      expect(bench(c).fitted.jammer === 'jam_long_1', 'the other tool was not with you');
    },
  },
  {
    name: 'cyber bench (#24): the laptop sells the bench, and one of each Tier 1 part a week',
    run: (h) => {
      const { sim } = h, c = sim.career;
      c.cleanCash = 50_000;
      const row = (id: string, day = sim.townClock.day) => offers(c, [], false, townWeek(day)).find((o) => o.product === id);
      expect(!row('drill_fast_2') && row('jam_long_1') && !row('jam_long_1')!.blocked, 'Tier 2 is never for sale');
      c.cleanCash = 0;
      const desk = sim.laptopStatus().placed!, me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      Object.assign(me, { insideBuildingId: desk.hideoutId, pos: { x: desk.x, y: desk.y, z: desk.z } });
      sim.placeOrder('jam_long_1');
      expect(!c.order && !row('jam_long_1')!.blocked, 'an order you cannot pay leaves it in stock');
      c.cleanCash = 50_000;
      deliverFixture(sim, 'jam_long_1');
      expect(bench(c).parts.join() === 'jam_long_1' && c.cleanCash === 50_000 - PARTS.jam_long_1.price!, `in the drawer: ${JSON.stringify(c.bench)}`);
      expect(row('jam_long_1')!.blocked === 'Sold out this week' && !row('jam_repeat_1')!.blocked, 'sold out');
      expect(!row('jam_long_1', sim.townClock.day + 7)!.blocked, 'back next week');
      deliverFixture(sim, 'cyber_bench');
      const stored = c.placeableInventory.find((i) => i.kind === 'cyber_bench');
      expect(stored && c.cleanCash === 50_000 - 900 - 2500, `a bench to place: ${c.cleanCash}`);
      const b = sim.city.buildings.find((x) => x.id === c.activeHideoutId)!;
      const spot = getHideoutPlacementSlots(b).filter((s) => !s.id.startsWith('bench')).some((slot) => {
        h.cheatTeleport(slot.x, slot.z - 2.2, b.baseY, 0);
        if (!sim.placementPreview) sim.hideoutStartPlacementFromInventory(stored.id);
        h.wait(0.05);
        return sim.hideoutConfirmPlacement();
      });
      expect(spot && c.placedHideoutItems.some((p) => p.kind === 'cyber_bench'), 'and it fits in the first Hideout');
      expect(row('cyber_bench')!.blocked === 'Already owned', 'one is enough');
    },
  },
  {
    name: 'cyber bench (#24): parts are fitted, swapped, taken out and built by hand, and walking off or [E] loses nothing',
    run: (h) => {
      const { sim } = h, c = sim.career, me = sim.getLocalAgent(), hands = sim.benchHands;
      if (me.vehicleId) h.press('enter_exit');
      const b = sim.city.buildings.find((x) => x.id === c.activeHideoutId)!;
      // placed for real, so the thing itself stands there too and isn't taken for loot
      c.placeableInventory.push({ id: 'my_bench', kind: 'cyber_bench', value: 2500 });
      const put = getHideoutPlacementSlots(b).filter((s) => s.id.startsWith('floor')).some((slot) => {
        h.cheatTeleport(slot.x, slot.z - 2.2, b.baseY, 0);
        if (!sim.placementPreview) sim.hideoutStartPlacementFromInventory('my_bench');
        h.wait(0.05);
        return sim.hideoutConfirmPlacement();
      });
      const it = c.placedHideoutItems.find((p) => p.kind === 'cyber_bench')!;
      expect(put && sim.items.some((i) => i.kind === 'cyber_bench'), 'placed');
      c.bench = { ...newBench(), parts: ['drill_quiet_1', 'drill_fast_1'], scrap: 5 };
      Object.assign(me.utilityBelt, { drill: true, jammer: false });
      const stand = () => { h.cheatTeleport(it.x + Math.sin(it.yaw), it.z + Math.cos(it.yaw), b.baseY, it.yaw + Math.PI); h.wait(0.2); };
      const open = () => { stand(); h.press('interact'); expect(hands.bench, `at the bench: ${h.observe().prompt}`); h.wait(0.1); };
      const move = (spot: BenchSpot) => {
        for (let i = 0; i < 120 && hands.pick !== spot; i++) {
          h.wait(1 / 60, { lookDeltaX: Math.sign(SPOTS[spot].x - hands.hand.x) * 8, lookDeltaY: Math.sign(SPOTS[spot].z - hands.hand.z) * 8 });
        }
        expect(hands.pick === spot, `the hand gets to ${spot}, not ${hands.pick}`);
      };
      const work = (spot: BenchSpot, sec = WORK_SEC + 0.1) => { move(spot); h.wait(sec, { fireHeld: true }); h.wait(0.1); };
      const now = () => JSON.stringify(c.bench);
      open();
      work('drill_quiet_1', 1);
      expect(!bench(c).fitted.drill && bench(c).parts.length === 2, 'letting go early changes nothing');
      work('drill_quiet_1');
      expect(bench(c).fitted.drill === 'drill_quiet_1' && bench(c).parts.join() === 'drill_fast_1', `fitted: ${now()}`);
      work('drill_fast_1', WORK_SEC * 2 + 1);
      expect(bench(c).fitted.drill === 'drill_fast_1' && bench(c).parts.join() === 'drill_quiet_1', `swapped once, however long it is held: ${now()}`);
      work('drill');
      expect(!bench(c).fitted.drill && bench(c).parts.length === 2, `taken out: ${now()}`);
      work('jam_long_2');
      expect(bench(c).parts.includes('jam_long_2') && bench(c).scrap === 1, `built: ${now()}`);
      work('jam_long_2');
      expect(!bench(c).fitted.jammer && hands.prompt()?.includes('bring your Alarm Jammer'), `no jammer, no fitting: ${hands.prompt()}`);
      work('jam_repeat_2');
      expect(bench(c).scrap === 1 && hands.prompt()?.includes('needs 4 Scrap, you have 1'), `not enough scrap: ${hands.prompt()}`);
      expect(!h.observe().events.some((e) => e.includes('draw a weapon')), 'clicks at the bench are not for a gun');
      const before = now();
      move('drill_fast_1');
      h.wait(1, { fireHeld: true });
      h.press('interact');
      expect(!hands.bench && now() === before, '[E] steps back');
      open();
      move('drill_fast_1');
      h.wait(1, { fireHeld: true });
      h.wait(0.2, { throttle: -1, fireHeld: true });
      expect(!hands.bench && now() === before, 'so does walking off');
      open();
      me.hurts = (me.hurts ?? 0) + 1;
      h.wait(0.1);
      expect(!hands.bench, 'and being hurt');
      c.storedGear = [{ tool: 'jammer' }];
      open();
      work('jam_long_2');
      expect(bench(c).fitted.jammer === 'jam_long_2', `a jammer in the locker will do: ${now()}`);
      work('jam_long_3');
      expect(hands.prompt()?.includes('needs 6 Scrap and 3 Precision Parts, you have 1 and 0'), `Tier 3 says what it takes: ${hands.prompt()}`);
      Object.assign(bench(c), { scrap: 7, precision: 4 });
      work('jam_long_3');
      expect(bench(c).parts.includes('jam_long_3') && bench(c).scrap === 1 && bench(c).precision === 1, `built: ${now()}`);
      for (const spot of Object.keys(SPOTS) as BenchSpot[]) move(spot);
      const at = now();
      h.press('drop');
      expect(!hands.bench && !c.placedHideoutItems.includes(it) && !sim.items.some((i) => i.kind === 'cyber_bench') && c.placeableInventory.some((i) => i.kind === 'cyber_bench') && now() === at, 'packed up, with everything kept');
    },
  },
];

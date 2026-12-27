import type { ItemEntity, ItemKind } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { offers } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { giveParcel } from './storeFixture';
import { withSavedCareer } from './saveFixture';

/** Hideout items are never lost, stuck or doubled (#484). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** On foot in the middle of the active Hideout, with empty hands */
function atHome(h: AgentHarness) {
  const { sim } = h;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  const home = sim.city.buildings.find((b) => b.id === sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  h.wait(0.2);
  const me = sim.getLocalAgent();
  for (const item of sim.items) if (item.holderId === me.id) item.consumed = true;
  me.slots.fill(null);
  return { me, home };
}

function hold(h: AgentHarness, kind: ItemKind): ItemEntity {
  const me = h.sim.getLocalAgent();
  const item = createItem(kind, me.pos);
  h.sim.items.push(item);
  expect(giveItemToAgent(me, item), `a hand should be free for the ${kind}`);
  me.activeSlot = me.slots.indexOf(item.id);
  return item;
}

/** Coolers anywhere: standing in the world or in the placement inventory */
const coolers = (h: AgentHarness) =>
  h.sim.items.filter((i) => i.kind === 'power_cooler' && !i.consumed).length +
  h.sim.career.placeableInventory.filter((i) => i.kind === 'power_cooler').length;

export const hideoutItemScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'hideout items (#484): a Power Cooler survives a reload, set down by switching slots or still in hand',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      atHome(h);
      const cooler = hold(h, 'power_cooler');
      h.press(h.sim.getLocalAgent().activeSlot === 0 ? 'slot_2' : 'slot_1');
      h.wait(1.5);
      expect(!cooler.holderId && cooler.placedHideoutItemId, 'switching slots at home should place the cooler');
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      expect(coolers(h) === 1, `${coolers(h)} coolers after setting one down and reloading`);

      for (const item of h.sim.items) if (item.kind === 'power_cooler') item.consumed = true;
      h.sim.career.placedHideoutItems = h.sim.career.placedHideoutItems.filter((p) => p.kind !== 'power_cooler');
      atHome(h);
      hold(h, 'power_cooler');
      h.wait(0.2);
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      expect(coolers(h) === 1, `${coolers(h)} coolers after reloading with one in hand`);
      h.dispose();
    }),
  },
  {
    name: 'hideout items (#484): a printer thrown at the edge of the Hideout stays inside and in reach',
    run: (h) => {
      const { me, home } = atHome(h);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const yaw = Math.atan2(dx, dz);
        me.slots.fill(null);
        h.cheatTeleport(home.x + dx * (home.width / 2 - 1), home.z + dz * (home.depth / 2 - 1), home.baseY);
        h.wait(0.05);
        if (me.insideBuildingId !== home.id) continue;
        const printer = hold(h, 'printer_small');
        me.yaw = yaw;
        me.vel = { x: dx * 7, y: 0, z: dz * 7 };
        h.press('drop');
        h.wait(2);
        const saved = h.sim.career.placedHideoutItems.find((p) => p.id === printer.placedHideoutItemId);
        expect(saved, 'the printer should be placed');
        for (const p of [printer.pos, saved]) {
          expect(Math.abs(p.x - home.x) < home.width / 2 && Math.abs(p.z - home.z) < home.depth / 2, `the printer landed outside at ${p.x}, ${p.z}`);
        }
        printer.consumed = true;
      }
    },
  },
  {
    name: 'hideout items (#484): no second Tool Locker while the first is packed for a move',
    run: (h) => {
      const c = h.sim.career;
      const locker = () => offers(c, [], false).find((o) => o.product === 'tool_locker')!.blocked;
      expect(!locker(), 'a first Tool Locker is for sale');
      c.moving = [{ origin: c.activeHideoutId!, kind: 'moving_crate', furniture: [{ id: 'locker', kind: 'tool_locker', value: 0 }], hidden: [], gear: [], cash: 0 }];
      expect(locker() === 'Already owned', 'a packed Tool Locker still counts');
    },
  },
  {
    name: 'hideout items (#484): a gun unpacked with full hands takes the place of its parcel',
    run: (h) => {
      const { me, home } = atHome(h);
      me.slots = [null, null, null];
      giveParcel(h.sim, { product: 'sidearm', label: '9mm', refill: false, bulky: false, illicit: true, drop: 'drop_chrome' });
      for (let i = 0; i < 2; i++) hold(h, 'cyber_stash');
      const had = h.sim.items.filter((i) => i.kind === 'sidearm').length;
      h.press('interact');
      const gun = h.sim.items.filter((i) => i.kind === 'sidearm')[had];
      expect(gun?.holderId === me.id && !me.slots.includes(null), 'the gun should take the place of its parcel');
    },
  },
  {
    name: 'hideout items (#484): dropped cash keeps its amount on the label after a reload',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      atHome(h);
      hold(h, 'cash_dirty').value = 140;
      h.press('drop');
      h.wait(1.5);
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      const cash = h.sim.items.find((i) => i.kind === 'cash_dirty' && !i.consumed);
      expect(cash?.value === 140 && cash.label === '$140 Dirty Cash', `the $140 came back as "${cash?.label}"`);
      h.dispose();
    }),
  },
];

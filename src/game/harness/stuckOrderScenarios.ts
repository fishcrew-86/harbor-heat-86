import { resolveCityPlacementVec3 } from '../data/sites';
import type { StoreProduct } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';
import { giveParcel } from './storeFixture';

/** A laptop order you can't unpack never blocks the shop or the Hideout (#478, #479). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function atHome(h: AgentHarness): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  h.wait(0.2);
}

function atLaptop(h: AgentHarness): void {
  atHome(h);
  const desk = h.sim.laptopStatus().placed!;
  h.cheatTeleport(desk.x, desk.z, desk.y);
  h.wait(0.1);
}

/** Order something at the laptop and collect it at the Dead-Drop */
function orderAndCollect(h: AgentHarness, product: StoreProduct): void {
  atLaptop(h);
  h.sim.placeOrder(product);
  const order = h.sim.career.order;
  expect(order?.product === product, `${product} should be on order: ${h.observe().events}`);
  h.wait(16);
  const drop = resolveCityPlacementVec3(h.sim.city, order.drop);
  h.cheatTeleport(drop.x, drop.z, drop.y);
  h.press('interact');
  expect(order.carrier, `${product} should be collected: ${h.observe().events}`);
}

/** What a bust does: the pistol is gone for good */
function loseGun(h: AgentHarness): void {
  const me = h.sim.getLocalAgent();
  for (const gun of h.sim.items.filter((i) => i.kind === 'sidearm')) {
    gun.consumed = true;
    gun.holderId = null;
    me.slots = me.slots.map((id) => (id === gun.id ? null : id));
  }
  h.wait(0.2);
}

const pistol = (h: AgentHarness) => h.sim.items.find((i) => i.kind === 'sidearm' && !i.consumed);

export const stuckOrderScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'stuck order: ammo and suppressor orders are refunded once the gun is gone (#478)',
    run: (h) => {
      const c = h.sim.career;
      for (const [product, pay] of [['sidearm', 'dirty'], ['suppressor:sidearm', 'dirty'], ['sidearm', 'clean']] as const) {
        if (!pistol(h)) {
          const gun = createItem('sidearm', h.sim.getLocalAgent().pos);
          h.sim.items.push(gun);
          giveItemToAgent(h.sim.getLocalAgent(), gun);
        }
        pistol(h)!.ammo = 1;
        pistol(h)!.suppressor = undefined;
        c.dirtyCash = pay === 'dirty' ? 50_000 : 0;
        c.cleanCash = 50_000;
        const before = c.dirtyCash + c.cleanCash;
        orderAndCollect(h, product);
        expect(c.dirtyCash + c.cleanCash < before, `${product}: should have cost something`);
        loseGun(h);
        atHome(h);
        h.press('interact');
        expect(!c.order, `${product}: still stuck: ${h.observe().events}`);
        expect(c.dirtyCash === (pay === 'dirty' ? 50_000 : 0) && c.cleanCash === 50_000,
          `${product}: refund left $${c.dirtyCash} dirty and $${c.cleanCash} clean`);
      }
      c.dirtyCash = 50_000;
      atLaptop(h);
      h.sim.placeOrder('sidearm');
      expect(c.order?.product === 'sidearm' && !c.order.refill, 'a new pistol can be ordered again');
    },
  },
  {
    name: 'stuck order: a gun you still own is asked for, not refunded (#478)',
    run: (h) => {
      const c = h.sim.career;
      c.dirtyCash = 50_000;
      const gun = pistol(h)!;
      gun.ammo = 1;
      orderAndCollect(h, 'sidearm');
      const paid = c.dirtyCash;
      const me = h.sim.getLocalAgent();
      const slot = me.slots.indexOf(gun.id);
      atHome(h);
      me.activeSlot = slot;
      h.press('drop');
      h.wait(1);
      const home = h.sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      h.cheatTeleport(home.x, home.z + 5, home.baseY);
      h.press('interact');
      expect(c.order && c.dirtyCash === paid, 'the order should wait for the gun lying at home');
      h.cheatTeleport(gun.pos.x, gun.pos.z, home.baseY);
      h.press('interact');
      expect(gun.holderId === me.id, 'the waiting parcel should not stop you picking the gun up');
      h.press('interact');
      expect(!c.order && (gun.ammo ?? 0) > 1, 'the ammo should be unpacked into the gun');
    },
  },
  {
    name: 'stuck order: a tool with no free slot does not block Moving Day (#479)',
    run: (h) => {
      const c = h.sim.career;
      c.dirtyCash = 50_000;
      const me = h.sim.getLocalAgent();
      Object.assign(me.utilityBelt, { keycard: true, lockpick: true, jammer: true });
      // ordered while a locker stood at home, which is now packed in the moving crate
      const order = { product: 'drill', label: 'Thermal Vault Drill', refill: false, bulky: false, illicit: true, drop: 'drop_chrome' } as const;
      c.moving = [{ kind: 'moving_crate', origin: 'old_home', furniture: [{ id: 'locker', kind: 'tool_locker', value: 600 }], hidden: [], gear: [], cash: 0 }];
      atHome(h);
      const crate = createItem('moving_crate', me.pos);
      crate.movingOwner = me.id;
      crate.movingOrigin = 'old_home';
      h.sim.items.push(crate);
      me.slots = [null, null, null];
      giveItemToAgent(me, crate);
      giveParcel(h.sim, order);
      me.activeSlot = me.slots.indexOf(crate.id);
      h.press('interact');
      expect(!c.moving?.length && c.placeableInventory.some((i) => i.kind === 'tool_locker'), `the crate should be unpacked: ${h.observe().events}`);
      expect(c.order, 'the drill should still be waiting');
      const home = h.sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      c.placedHideoutItems.push({ id: 'locker', kind: 'tool_locker', value: 600, hideoutId: home.id, x: home.x + 3, y: home.baseY, z: home.z, yaw: 0 });
      h.press('interact');
      expect(!c.order && c.storedGear.some((g) => 'tool' in g && g.tool === 'drill'), `the drill should go in the locker: ${h.observe().events}`);
    },
  },
];

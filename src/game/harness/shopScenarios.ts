import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { StoreProduct, VehicleState } from '../data/types';
import { SETTLE_SEC } from '../sim/itemScreens';
import { isDockHome } from '../sim/storefront';
import type { AgentHarness } from './agentHarness';

/** Buying, selling and repairing, the way a hasty player does it. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const main = (h: AgentHarness) => h.sim.getSnapshot().screen?.main?.action;
const lastEvent = (h: AgentHarness) => h.sim.sandbox.eventLog[0]?.text ?? '';

function car(h: AgentHarness, archetype: VehicleState['archetype']): VehicleState {
  const mine = h.sim.vehicles.find((v) => v.archetype === archetype && v.ownerId === h.sim.getLocalAgent().id);
  expect(mine, `you should own a ${archetype}`);
  return mine;
}

/** Sit in one of your cars, wherever it is */
function drive(h: AgentHarness, v: VehicleState): void {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  me.vehicleId = v.id;
  v.driverId = me.id;
}

/** Order on the laptop and collect it at the Dead-Drop, in the truck when it's bulky */
function orderAndCollect(h: AgentHarness, product: StoreProduct): void {
  h.cheatStation('laptop');
  h.screen('order', product);
  const order = h.sim.career.order;
  expect(order?.product === product, `${product} should be on order: ${lastEvent(h)}`);
  h.wait(16);
  if (order.bulky) drive(h, car(h, 'truck'));
  const drop = resolveCityPlacementVec3(h.sim.city, order.drop);
  h.cheatTeleport(drop.x, drop.z, drop.y);
  h.press('interact');
  expect(order.carrier, `${product} should be collected: ${lastEvent(h)}`);
}

/** Step inside and unpack what you carry */
function unpackAtHome(h: AgentHarness): void {
  h.cheatStation('laptop');
  h.screen('close');
  h.press('interact');
  expect(!h.sim.career.order, `it should be unpacked: ${lastEvent(h)}`);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'shops: a double press on Buy buys the Front and leaves your Dirty Cash alone',
    run: (h) => {
      const c = h.sim.career;
      for (const press of [() => h.press('interact'), () => h.screen(main(h)!)]) {
        c.ownedFrontIds = [];
        h.cheatCash(20000, 8000);
        h.cheatStation('front_laundromat');
        press();
        press();
        expect(c.ownedFrontIds.length === 1, 'the first press should buy it');
        expect(c.dirtyCash === 8000, `the second press laundered $${8000 - c.dirtyCash}`);
        h.wait(SETTLE_SEC + 0.1);
        press();
        expect(Number(c.dirtyCash) === 0, 'a press after that should launder');
        c.launderedTodayByFront = {};
      }
    },
  },
  {
    name: 'shops: a double press on Repair pays once, shows the car is fine and keeps you in it',
    run: (h) => {
      const c = h.sim.career, me = h.sim.getLocalAgent();
      for (const kind of ['sedan', 'truck'] as const) {
        const v = car(h, kind);
        drive(h, v);
        v.health = v.maxHealth / 2;
        h.cheatCash(5000, 0);
        h.cheatStation('auto_bay');
        h.press('interact');
        h.press('interact');
        h.screen('repair'); // a click on the old button, before the screen redraws
        expect(lastEvent(h).includes('repaired'), `${kind}: the receipt should stay: ${lastEvent(h)}`);
        expect(v.health === v.maxHealth && c.cleanCash === 4600, `${kind}: one repair at $400, but $${c.cleanCash} is left`);
        expect(me.vehicleId === v.id, `${kind}: the second press threw you out`);
        expect(h.sim.getSnapshot().screen?.vehicle?.health === 1, `${kind}: the work order should show the car is fine`);
        h.wait(SETTLE_SEC + 0.1);
        h.press('interact');
        expect(!me.vehicleId, `${kind}: a press after that gets you out`);
      }
    },
  },
  {
    name: 'shops: a van parked in either space of any hideout can unload its delivery there',
    run: (h) => {
      const { sim } = h, c = sim.career;
      h.cheatCash(20000, 0);
      orderAndCollect(h, 'bed_mid');
      const homes = sim.city.buildings.filter((b) => b.interior?.role === 'hideout');
      for (const home of homes) {
        c.activeHideoutId = home.id;
        if (isDockHome(c)) continue; // those get flat packs, by boat
        for (const node of ['return_parking', 'pickup_backup']) {
          const spot = findPlacement(sim.city.sites, { siteId: home.id, nodeId: node })?.node;
          expect(spot, `${home.name} has no ${node}`);
          h.cheatTeleport(spot.x, spot.z);
          const prompt = h.observe().prompt;
          expect(prompt?.startsWith('[E] Unpack'), `${home.name}, ${node}: "${prompt}"`);
        }
      }
    },
  },
  {
    name: 'shops: unpacking says where the delivery went, and selling says what you got',
    run: (h) => {
      const c = h.sim.career;
      h.cheatCash(60000, 60000);
      orderAndCollect(h, 'shoebox');
      unpackAtHome(h);
      expect(lastEvent(h).includes('[B] place from inventory'), `a Shoebox waits in your inventory: ${lastEvent(h)}`);
      h.cheatStation('laptop');
      h.screen('sell', c.placeableInventory.find((i) => i.kind === 'shoebox')!.id);
      expect(/Sold .* for \$125 Clean/.test(lastEvent(h)), `selling it should say so: ${lastEvent(h)}`);

      h.screen('close');
      h.cheatGiveItem('cyber_stash');
      h.cheatGiveItem('cyber_stash');
      orderAndCollect(h, 'smg');
      unpackAtHome(h);
      expect(lastEvent(h).includes('at your feet'), `with full hands the gun is on the floor: ${lastEvent(h)}`);

      h.cheatStation('laptop');
      h.cheatCash(0, 0);
      h.screen('order', 'printer_huge');
      expect(lastEvent(h) === 'Need $36,000 Dirty Cash.', `wrong message: ${lastEvent(h)}`);
    },
  },
  {
    name: 'shops: with two cars outside, the auto shop shows and repairs the damaged one',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent(), sedan = car(h, 'sedan'), truck = car(h, 'truck');
      h.cheatCash(5000, 0);
      h.cheatStation('front_respray');
      for (const [v, away] of [[sedan, 7], [truck, 14]] as const) v.pos.x = me.pos.x + away, v.pos.z = me.pos.z;
      truck.health = truck.maxHealth / 2;
      const shown = sim.getSnapshot().screen?.vehicle;
      expect(shown?.archetype === 'truck' && shown.health === 0.5, `it shows the ${shown?.label} at ${shown?.health}`);
      h.screen('repair');
      expect(truck.health === truck.maxHealth && sim.career.cleanCash === 4600, `the truck should be fixed: ${lastEvent(h)}`);
    },
  },
  {
    name: 'shops: a double click on Repair or Fit it pays for one car, also with more cars outside that need it',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent(), truck = car(h, 'truck');
      const van = sim.spawnPlayerVehicle('van', me.pos);
      if (me.vehicleId) h.press('enter_exit');
      const open = () => {
        h.cheatStation('front_respray');
        for (const [v, away] of [[van, 7], [truck, 14]] as const) v.pos.x = me.pos.x + away, v.pos.z = me.pos.z;
      };
      for (const [action, cost, done] of [
        ['repair', 400, () => [van, truck].filter((v) => v.health === v.maxHealth).length],
        ['bumper', 2500, () => [van, truck].filter((v) => v.hasRamBumper).length],
      ] as const) {
        h.cheatCash(20000, 0);
        if (action === 'repair') for (const v of [van, truck]) v.health = v.maxHealth / 2;
        for (const cars of [1, 2]) {
          open();
          h.screen(action);
          const shown = sim.getSnapshot().screen?.vehicle?.label;
          h.screen(action);
          expect(done() === cars && sim.career.cleanCash === 20000 - cost * cars, `${action}, time ${cars}: ${done()} done, $${sim.career.cleanCash} left`);
          expect(lastEvent(h).includes(String(shown)), `the panel shows the ${shown}, but says "${lastEvent(h)}"`);
        }
      }
    },
  },
  {
    name: 'shops: City Hall puts the litter bag in the hand you use, and a second press gives no second bag',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const desk = sim.city.freightNodes.find((n) => n.kind === 'recycling')!;
      h.cheatTeleport(desk.x, desk.z, desk.baseY);
      h.press('interact');
      h.press('interact');
      const bags = sim.items.filter((i) => i.kind === 'garbage_bag' && i.holderId === me.id);
      expect(bags.length === 1, `you hold ${bags.length} bags`);
      expect(me.slots[me.activeSlot] === bags[0].id, 'the bag should be the item in use, or [E] picks up no litter');
      me.activeSlot = (me.activeSlot + 1) % me.slots.length;
      expect(h.observe().prompt === '[E] Use your Community Service Bag', `prompt "${h.observe().prompt}"`);
      h.press('interact');
      expect(sim.items.filter((i) => i.kind === 'garbage_bag' && i.holderId === me.id).length === 1, 'an empty hand got a second bag');
      expect(me.slots[me.activeSlot] === bags[0].id, 'it should put the bag you have in use');
    },
  },
];

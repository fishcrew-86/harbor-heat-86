import { resolveCityPlacementVec3 } from '../data/sites';
import type { StoreProduct, VehicleState } from '../data/types';
import { SETTLE_SEC } from '../sim/itemScreens';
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
        expect(v.health === v.maxHealth && c.cleanCash === 4600, `${kind}: one repair at $400, but $${c.cleanCash} is left`);
        expect(me.vehicleId === v.id, `${kind}: the second press threw you out`);
        expect(h.sim.getSnapshot().screen?.vehicle?.health === 1, `${kind}: the work order should show the car is fine`);
        h.wait(SETTLE_SEC + 0.1);
        h.press('interact');
        expect(!me.vehicleId, `${kind}: a press after that gets you out`);
      }
    },
  },
];

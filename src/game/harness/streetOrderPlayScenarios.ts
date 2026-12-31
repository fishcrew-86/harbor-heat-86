import { journal } from '../render/burnerPhone';
import { CURFEW_BONUS } from '../data/curfew';
import { DEAD_DROPS } from '../data/placements';
import { resolveCityPlacementVec3 } from '../data/sites';
import { createItem } from '../sim/itemSystem';
import { packageCost, type StreetOrder } from '../sim/streetOrders';
import { leadingTexts, readTexts, startWelcomeTexts, stopTexts } from '../sim/welcomeTexts';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Street orders played through (#3): a text, a package at a dead-drop, a customer, and what goes wrong in between. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const orders = (h: AgentHarness): StreetOrder[] => h.sim.streetOrders.inbox.offers;
const log = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text).join('\n');
const pinned = (h: AgentHarness): string => h.sim.career.pinnedWaypoint?.label ?? '';
const parcel = (h: AgentHarness, o: StreetOrder) => h.sim.items.find((i) => i.freightJobId === o.id && !i.consumed);

/** The next text comes in and is accepted */
function takeOrder(h: AgentHarness): StreetOrder {
  h.sim.streetOrders.inbox.nextTextSec = 0;
  h.wait(0.1);
  const order = orders(h).find((o) => o.status === 'pending');
  expect(order, 'a text should have come in');
  h.menu('text:accept');
  expect(orders(h).some((o) => o.id === order.id && o.status === 'accepted'), 'accepted');
  return order;
}

function standAt(h: AgentHarness, dropId: string): void {
  h.sim.getLocalAgent().vehicleId = null;
  const { x, y, z } = resolveCityPlacementVec3(h.sim.city, dropId);
  h.cheatTeleport(x, z, y);
}

function collect(h: AgentHarness, o: StreetOrder): void {
  standAt(h, o.supplierId);
  h.press('interact');
  expect(o.pickedUp && parcel(h, o)?.holderId === h.sim.getLocalAgent().id, `the package should be in your hands: ${h.observe().prompt}`);
}

const setHour = (h: AgentHarness, hour: number) => {
  h.sim.townClock.timeSec = (((hour - 6 + 24) % 24) / 24) * h.sim.townClock.dayLengthSec;
};

export const streetOrderPlayScenarios = [
  {
    name: 'street orders (#3): first day, no car: the text, the dead-drop and the customer, all on foot',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      h.press('enter_exit');
      h.wait(50);
      const [order] = orders(h);
      expect(order?.status === 'pending' && log(h).includes(`TEXT from ${order.buyerName}`), 'a new player gets a text within a minute');
      expect(/ clean\. Answer/.test(log(h)), 'the text names the money you will get');
      expect(!c.pinnedWaypoint && !h.sim.items.some((i) => i.kind === 'street_package'), 'a text changes nothing until it is answered');
      const clean = c.cleanCash;
      const start = h.sim.elapsedSec;
      h.menu('text:accept');
      expect(pinned(h) === `STREET PICKUP: ${order.supplierLabel}`, 'the dead-drop is pinned');
      const entry = journal(h.sim.getSnapshot(), h.sim.city).find((e) => e.title.startsWith('Order:'))?.detail;
      expect(entry?.endsWith(' clean'), `the Journal says so too: ${entry}`);
      // walking all the way, no sprint
      expect(h.goto('waypoint').status === 'arrived', 'walk to the dead-drop');
      expect(h.observe().prompt?.includes(`Collect ${order.itemLabel}`), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(pinned(h) === `STREET DROP: ${order.buyerName} · ${order.dropLabel}`, 'then the customer is pinned');
      expect(h.goto('waypoint', { timeoutSec: 150 }).status === 'arrived', 'walk to the customer');
      expect(h.observe().prompt?.includes(order.buyerName), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      const sec = h.sim.elapsedSec - start;
      expect(c.cleanCash === clean + order.basePayDirty, `paid the quoted Clean Cash, got ${c.cleanCash - clean} after ${sec}s`);
      expect(sec < order.deadlineSec, 'a walker makes the deadline');
      expect(!orders(h).includes(order) && !parcel(h, order) && !c.pinnedWaypoint, 'nothing left over');
      h.press('interact');
      expect(c.cleanCash === clean + order.basePayDirty, 'paid once');
    },
  },
  {
    name: 'street orders (#3): by car, handed over from the driver’s seat',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const order = takeOrder(h);
      const clean = c.cleanCash;
      const drive = h.goto('waypoint', { radius: 4 });
      expect(drive.status === 'arrived', `drive to the dead-drop: ${drive.status}`);
      const car = h.sim.getLocalVehicle()!;
      h.press('enter_exit');
      h.goto('waypoint', { radius: 2 });
      h.press('interact');
      expect(order.pickedUp, `collected: ${h.observe().prompt}`);
      h.goto(car.id, { radius: 3 });
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle() === car, 'back in the car with the package');
      const back = h.goto('waypoint', { radius: 4, timeoutSec: 150 });
      expect(back.status === 'arrived', `drive to the customer: ${back.status}`);
      h.press('interact');
      expect(c.cleanCash === clean + order.basePayDirty && h.sim.getLocalVehicle() === car, 'paid at the curb without getting out');
    },
  },
  {
    name: 'street orders (#3): the package can ride in a trunk, or be put down at the spot',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const car = h.sim.getLocalVehicle()!;
      const first = takeOrder(h);
      collect(h, first);
      const item = parcel(h, first)!;
      const me = h.sim.getLocalAgent();
      me.slots[me.slots.indexOf(item.id)] = null;
      item.holderId = null;
      item.inVehicleTrunkId = car.id;
      car.trunkSlots.push(item.id);
      const clean = c.cleanCash;
      standAt(h, first.dropId);
      h.wait(0.2);
      expect(!h.observe().prompt?.includes(first.buyerName), 'the package is still across town in the car');
      const spot = resolveCityPlacementVec3(h.sim.city, first.dropId);
      car.driverId = null;
      car.pos = { x: spot.x + 5.5, y: spot.y, z: spot.z };
      const played = () => h.sim.drainSfx().filter((id) => id === 'order_handoff').length;
      expect(!played(), 'no handover sound before the handover (#792)');
      h.press('interact');
      expect(c.cleanCash === clean + first.basePayDirty && !car.trunkSlots.length, `paid out of the trunk: ${h.observe().prompt}`);
      expect(played() === 1, 'the handover should sound once (#792)');

      const second = takeOrder(h);
      collect(h, second);
      const before = c.cleanCash;
      standAt(h, second.dropId);
      h.press('drop');
      h.wait(3);
      expect(c.cleanCash === before + second.basePayDirty, 'leaving it at the spot with [G] counts');
      expect(played() === 1, 'and sounds the same (#792)');
    },
  },
  {
    name: 'street orders (#3): declining costs nothing, and texts never pile up',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const cash = c.dirtyCash;
      h.wait(50);
      expect(orders(h).length === 1, 'one text');
      h.menu('text:decline');
      expect(!orders(h).length && c.dirtyCash === cash && !c.pinnedWaypoint, 'declined for free');
      for (let i = 0; i < 120; i++) h.sim.streetOrders.tick({} as never, 1);
      expect(!orders(h).length, 'and they leave you alone for a while');
      let texts = 0, open = 0, last = 0;
      for (let i = 0; i < 600; i++) {
        h.sim.streetOrders.tick({} as never, 1); // only the phone's clock: ten minutes of the whole city is slow
        const { seq } = h.sim.streetOrders.inbox;
        if (last && seq > last) texts++;
        last = seq;
        open = Math.max(open, orders(h).length);
      }
      expect(open === 1 && texts >= 2 && texts <= 4, `ten minutes of ignoring the phone: ${texts} texts, ${open} open at most`);
      expect(c.dirtyCash === cash, 'ignoring them is free too');
    },
  },
  {
    name: 'street orders (#3): out of time pays nothing, and a package you took has to be paid for',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const missed = takeOrder(h);
      const cash = c.dirtyCash;
      missed.remainingSec = 0.05;
      h.wait(0.2);
      expect(!orders(h).includes(missed) && !parcel(h, missed) && !c.pinnedWaypoint, 'the order is over and the package went back');
      expect(c.dirtyCash === cash, 'never collected, nothing owed');

      const late = takeOrder(h);
      collect(h, late);
      late.remainingSec = -59.95;
      h.wait(0.2);
      expect(c.dirtyCash === cash - packageCost(late) && packageCost(late) < late.basePayDirty / 4, `owes the supplier ${packageCost(late)}`);
      expect(!h.sim.getLocalAgent().slots.includes(parcel(h, late)?.id ?? 'none') && log(h).includes('Too late'), 'told why');
      standAt(h, late.dropId);
      h.press('interact');
      expect(c.dirtyCash === cash - packageCost(late), 'no late pay');

      const broke = takeOrder(h);
      collect(h, broke);
      c.dirtyCash = 10;
      const debt = c.loanSharkDebt;
      h.sim.dispatchCommand('local', { type: 'street_order', payload: { action: 'cancel', id: broke.id } });
      expect(c.dirtyCash === 0 && c.loanSharkDebt === debt && !parcel(h, broke), 'cancelling costs the same, but never puts you in debt');
    },
  },
  {
    name: 'street orders (#3): a bust takes the package like any contraband, and the order with it',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const order = takeOrder(h);
      collect(h, order);
      const cop = h.sim.agents.find((a) => a.isPolice)!;
      standAt(h, DEAD_DROPS[0]);
      cop.vehicleId = null;
      h.cheatHeat(1);
      for (let i = 0; i < 100 && !log(h).includes('BUSTED'); i++) {
        cop.pos = { ...h.sim.getLocalAgent().pos, x: h.sim.getLocalAgent().pos.x + 1 };
        h.wait(0.1);
      }
      expect(log(h).includes('BUSTED') && log(h).includes('Street Package'), 'the police seize it');
      expect(!orders(h).includes(order) && !c.activeFreightJob && !pinned(h), 'the order is off');
      expect(log(h).includes(`${order.buyerName}'s package is gone`) && c.exposure > 0, 'told so, and known to the police');
    },
  },
  {
    name: 'street orders (#3): curfew pays more at the handover',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      setHour(h, 12);
      const order = takeOrder(h);
      collect(h, order);
      standAt(h, order.dropId);
      setHour(h, 23);
      const clean = c.cleanCash;
      h.press('interact');
      expect(c.cleanCash - clean === Math.round(order.basePayDirty * (1 + CURFEW_BONUS / 100)), `night pay ${c.cleanCash - clean}`);
    },
  },
  {
    name: 'street orders (#3): two at once keep to their own packages, spots and pins',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const a = takeOrder(h);
      const b = takeOrder(h);
      expect(new Set([a.supplierId, a.dropId, b.supplierId, b.dropId]).size === 4 && a.buyerName !== b.buyerName, 'nothing shared');
      h.sim.streetOrders.inbox.nextTextSec = 0;
      h.wait(5);
      expect(orders(h).length === 2, 'no third');
      collect(h, a);
      collect(h, b);
      const clean = c.cleanCash;
      standAt(h, a.dropId);
      h.press('interact');
      expect(c.cleanCash === clean + a.basePayDirty && parcel(h, b), 'only the first customer is served');
      expect(pinned(h).includes(b.buyerName), 'the pin moves to the other one');
      standAt(h, b.dropId);
      h.press('interact');
      expect(c.cleanCash === clean + a.basePayDirty + b.basePayDirty && !orders(h).some((o) => o.status === 'accepted'), 'both paid');
    },
  },
  {
    name: 'street orders (#3): save and load puts the package back at the supplier with a full clock',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      const order = takeOrder(h);
      collect(h, order);
      h.wait(3); // not long enough for a passing cop to search you for it
      const again = new AgentHarness();
      const [loaded] = orders(again);
      expect(loaded?.id === order.id && !loaded.pickedUp && loaded.remainingSec > loaded.deadlineSec - 1, 'the order is still on');
      expect(again.sim.items.filter((i) => i.freightJobId === order.id).length === 1, 'one package');
      expect(pinned(again).startsWith('STREET PICKUP'), 'pinned at the supplier again');
      collect(again, loaded);
      const clean = again.sim.career.cleanCash;
      standAt(again, loaded.dropId);
      again.press('interact');
      expect(again.sim.career.cleanCash > clean, 'and it can be finished');
      again.dispose();
      const done = new AgentHarness();
      expect(!orders(done).length && !done.sim.items.some((i) => i.kind === 'street_package'), 'a finished order stays finished');
      done.sim.career.streetOrders = { offers: [{ id: 'x' }], nextTextSec: 'soon' } as never;
      done.sim.streetOrders.reset();
      done.wait(1);
      expect(!orders(done).length, 'a damaged inbox starts fresh');
      done.dispose();
      h.dispose();
    }),
  },
  {
    name: 'street orders (#3): customers wait until the first-job texts end or are skipped (#563)',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      const phone = (sec: number) => { for (let i = 0; i < sec; i++) h.sim.streetOrders.tick({} as never, 1); };
      startWelcomeTexts(c);
      phone(400);
      expect(!orders(h).length, 'the freight office is first');
      readTexts(c);
      h.menu('accept_freight');
      h.wait(0.2);
      const pin = pinned(h);
      phone(400);
      expect(leadingTexts(c) && !orders(h).length && pinned(h) === pin && !h.sim.getSnapshot().streetOrder, 'no customer gets in between, on the card or the arrows');
      c.activeFreightJob!.pickedUp = true;
      phone(400);
      expect(!orders(h).length, 'nor on the way to the dock');

      // paid: the last text is up, and customers may begin
      c.activeFreightJob = null;
      c.freightCompleted = 1;
      phone(40);
      expect(c.welcome && !orders(h).length, 'not at once');
      phone(10);
      expect(orders(h).length === 1, 'the first customer, 45 seconds after the first job is paid');

      // the same when the texts are skipped
      c.freightCompleted = 0;
      h.menu('text:decline');
      startWelcomeTexts(c);
      phone(400);
      expect(!orders(h).length, 'quiet again');
      stopTexts(c);
      phone(40);
      expect(!orders(h).length, 'not at once after a skip either');
      phone(10);
      expect(orders(h).length === 1, 'then the first customer');
    },
  },
  {
    name: 'street orders (#3): no texts with the police after you, and the package is no furniture',
    run: (h: AgentHarness) => {
      const c = h.sim.career;
      h.sim.streetOrders.inbox.nextTextSec = 0.5;
      standAt(h, DEAD_DROPS[0]);
      h.sim.agents.forEach((a) => { if (a.isPolice) a.alive = false; });
      h.cheatHeat(2);
      h.wait(3);
      expect(!orders(h).length, 'quiet while there is Heat');
      h.cheatHeat(0);
      h.wait(1);
      expect(orders(h).length === 1, 'then the text comes');
      h.menu('text:accept');
      const [order] = orders(h);
      collect(h, order);
      expect(!h.sim.hideableInHands(h.sim.getLocalAgent()), 'Hidden Storage would lose the order');
      const pin = { label: 'My own spot', x: 0, z: 0 };
      h.sim.setPinnedWaypoint(pin);
      h.sim.dispatchCommand('local', { type: 'street_order', payload: { action: 'cancel', id: order.id } });
      expect(pinned(h) === pin.label, 'your own pin stays');
    },
  },
  {
    name: 'street orders (#3): with full hands at the dead-drop, the prompt also says what [E] does there',
    run: (h: AgentHarness) => {
      const order = takeOrder(h);
      const me = h.sim.getLocalAgent();
      standAt(h, order.supplierId);
      for (const slot of me.slots.keys()) {
        if (me.slots[slot]) continue;
        const item = createItem('cash_dirty', me.pos);
        h.sim.items.push(item);
        item.holderId = me.id;
        me.slots[slot] = item.id;
      }
      h.wait(0.1);
      expect(h.observe().prompt?.startsWith('Dead-Drop · free a hand'), `nothing else here: ${h.observe().prompt}`);
      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan')!;
      car.driverId = null;
      car.pos = { ...me.pos, x: me.pos.x + 2.4 };
      h.wait(0.1);
      const prompt = h.observe().prompt ?? '';
      expect(prompt.startsWith('[E]') && prompt.includes('free a hand'), `[E] is about the car now: ${prompt}`);
    },
  },
];

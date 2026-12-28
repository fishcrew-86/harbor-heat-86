import { RAT_PEN, RATS, SHOW_RAT_PRICE } from '../data/ratPen';
import { createInitialCareerState } from '../modes/economy';
import { fillHopper, newRatPen, tickRatPens } from '../modes/ratPens';
import { boxPen, sellRats } from '../sim/ratRanch';
import {
  acceptStreetOrder,
  createStreetOrderInbox,
  generateStreetOrder,
  LATE_GRACE_SEC,
  stepStreetOrderInbox,
  streetOrderLateFactor,
  streetOrderQuote,
} from '../sim/streetOrders';
import { stepTaxi, TAXI_EXIT_GRACE_SEC, taxiAction } from '../sim/taxi';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const skillAtomsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'skill atoms (#734): taxi 5s exit grace recovers when boarding back, cancels after >5s',
    run: (h) => {
      const { sim } = h;
      const car = sim.vehicles.find((v) => v.archetype === 'sedan' && v.ownerId === sim.getLocalAgent().id)!;
      const me = sim.getLocalAgent();
      sim.career.taxiMedallion = true;
      me.vehicleId = car.id;
      car.driverId = me.id;
      taxiAction(sim, 'start');
      expect(sim.taxi !== null, 'taxi shift should start');

      // Step out for 2 s: still active with grace counting down
      me.vehicleId = null;
      car.driverId = null;
      stepTaxi(sim, 2);
      expect(sim.taxi !== null && (sim.taxi.exitGraceSec ?? 0) > 0, 'fare should stay alive inside 5s exit grace');

      // Get back in: grace clears
      me.vehicleId = car.id;
      car.driverId = me.id;
      stepTaxi(sim, 0.1);
      expect(sim.taxi !== null && sim.taxi.exitGraceSec === undefined, 'boarding back should clear exit grace');

      // Step out past grace: cancels
      me.vehicleId = null;
      car.driverId = null;
      stepTaxi(sim, TAXI_EXIT_GRACE_SEC + 0.5);
      expect(sim.taxi === null, 'staying out past 5s grace should cancel the fare');
    },
  },
  {
    name: 'skill atoms (#734): street order graded late-delivery curve (-10% to -40%) within 60s grace',
    run: () => {
      const inbox = createStreetOrderInbox();
      const order = generateStreetOrder(inbox, [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], { roll: () => 0.1 })!;
      acceptStreetOrder(inbox, order.id);
      order.pickedUp = true;
      order.remainingSec = 10;

      // Drop past deadline by 30 s (halfway through 60 s grace -> 0.75× pay)
      const expiredEarly = stepStreetOrderInbox(inbox, 40);
      expect(expiredEarly.length === 0 && inbox.offers.length === 1, 'picked-up order should stay open during late grace');
      expect(Math.abs(streetOrderLateFactor(order) - 0.75) < 0.001, `expected 0.75 late factor at 30s late, got ${streetOrderLateFactor(order)}`);
      const fullPay = streetOrderQuote({ basePayDirty: order.basePayDirty }, 12);
      const latePay = streetOrderQuote(order, 12);
      expect(latePay < fullPay && latePay >= Math.round((fullPay * 0.6) / 10) * 10, `late pay ${latePay} should be graded below full pay ${fullPay}`);

      // Past full 60 s grace -> expires
      const offersLeft = () => inbox.offers.length;
      const expired = stepStreetOrderInbox(inbox, LATE_GRACE_SEC);
      expect(expired.length === 1 && offersLeft() === 0, 'picked-up order should expire past 60s late grace');
    },
  },
  {
    name: 'skill atoms (#734): 4th Premium Mix litter breeds a rare Show Rat worth $280 Clean',
    run: () => {
      const c = createInitialCareerState(1);
      c.activeHideoutId = 'home_1';
      c.bankCash = 0;
      const pen = newRatPen();
      const placed = { id: 'pen_1', hideoutId: 'home_1', kind: 'rat_pen' as const, value: 1500, x: 0, y: 0, z: 0, yaw: 0, ratPen: pen };
      c.placedHideoutItems.push(placed);
      fillHopper(pen, 'premium');
      const alerts: string[] = [];
      tickRatPens(c, RAT_PEN.litterSec * 4, (msg) => alerts.push(msg));

      expect(pen.grownShow === 1 && pen.grown.fancy === 11, `expected 1 Show Rat + 11 Fancy Rats, got show=${pen.grownShow} fancy=${pen.grown.fancy}`);
      expect(alerts.some((a) => a.includes('Show Rat')), 'should notify player when rare Show Rat is born');
      boxPen(placed);
      const sold = sellRats(c, 'fancy');
      expect(sold?.ok && c.bankCash === 11 * RATS.fancy.price + SHOW_RAT_PRICE, `expected $${11 * RATS.fancy.price + SHOW_RAT_PRICE}, got $${c.bankCash}`);
    },
  },
];

import { RAT_PEN, RATS, SHOW_RAT_PRICE } from '../data/ratPen';
import { createInitialCareerState, hideoutRaidChance } from '../modes/economy';
import { launderTimeLeft } from '../modes/frontSafe';
import { fillHopper, newRatPen, tickRatPens } from '../modes/ratPens';
import { BurnerPhone } from '../render/burnerPhone';
import { ratPenDisplay, ratSellOffers } from '../render/itemScreenDetails';
import { boxPen, boxedRats, penView, sellRats } from '../sim/ratRanch';
import {
  acceptStreetOrder,
  createStreetOrderInbox,
  generateStreetOrder,
  LATE_GRACE_SEC,
  stepStreetOrderInbox,
  streetOrderJobKicker,
  streetOrderLateFactor,
  streetOrderQuote,
  streetOrderTimeText,
} from '../sim/streetOrders';
import { stepTaxi, TAXI_EXIT_GRACE_SEC, taxiAction } from '../sim/taxi';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function withPhonePage(run: (page: { root: HTMLElement; html: () => string; leftText: () => string; openTexts: () => void }) => void): void {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, document: g.document, setTimeout: g.setTimeout };
  let html = '';
  const left = { textContent: '', dataset: { left: '' } };
  const part = { textContent: '', scrollTop: 0, dataset: {}, classList: { contains: () => false }, focus() {} };
  const root = {
    onclick: null as ((e: unknown) => void) | null,
    get innerHTML() { return html; },
    set innerHTML(v: string) {
      html = v;
      const m = /data-left="([^"]+)">([^<]*)</.exec(v);
      left.dataset.left = m?.[1] ?? '';
      left.textContent = m?.[2] ?? '';
    },
    style: { setProperty() {} }, classList: { toggle() {} },
    setAttribute() {}, addEventListener() {},
    querySelector: () => part,
    querySelectorAll: (sel: string) => (sel === '[data-left]' && left.dataset.left ? [left] : [part]),
  };
  Object.assign(g, { window: { addEventListener() {} }, document: { activeElement: null }, setTimeout: (fn: () => void) => fn() });
  try {
    run({
      root: root as unknown as HTMLElement,
      html: () => html,
      leftText: () => left.textContent,
      openTexts: () => root.onclick?.({ target: { closest: () => ({ dataset: { action: 'Texts' } }) } }),
    });
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete g[key]; else g[key] = value;
  }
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
      expect(streetOrderTimeText(order) === '0:10' && streetOrderJobKicker(order) === 'ORDER · 0:10', `expected normal clock, got ${streetOrderJobKicker(order)}`);
      expect(launderTimeLeft(-12) === '0:00', `launderTimeLeft should clamp negative values, got ${launderTimeLeft(-12)}`);

      // Drop past deadline by 12 s (48 s of late grace remaining -> LATE · 0:48)
      const expiredAt12 = stepStreetOrderInbox(inbox, 22);
      expect(expiredAt12.length === 0 && order.remainingSec === -12, 'expected -12s remaining at 12s late');
      expect(streetOrderTimeText(order) === 'LATE · 0:48', `expected LATE · 0:48, got ${streetOrderTimeText(order)}`);
      expect(streetOrderJobKicker(order) === 'LATE · 0:48', `expected LATE · 0:48 kicker, got ${streetOrderJobKicker(order)}`);

      // Drop past deadline by 30 s (halfway through 60 s grace -> 0.75× pay)
      const expiredEarly = stepStreetOrderInbox(inbox, 18);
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
    name: 'skill atoms (#734): burner phone shows LATE · 0:48 LEFT when a picked-up street order goes late',
    run: (h) => withPhonePage(({ root, html, leftText, openTexts }) => {
      const nothing = () => {};
      const phone = new BurnerPhone(root, h.sim.city, {
        onAcceptFreight: nothing, onPayDebt: nothing, onPhoneMap: nothing, onTaxi: nothing, onCancelJob: nothing, onStreetOrder: nothing, onTexts: nothing,
      } as unknown as ConstructorParameters<typeof BurnerPhone>[2], nothing);
      const order = generateStreetOrder(h.sim.streetOrders.inbox, [{ id: 'dead_drop_alley', label: 'Chrome Alley' }, { id: 'dead_drop_pier', label: 'South Pier' }], { roll: () => 0.1 })!;
      acceptStreetOrder(h.sim.streetOrders.inbox, order.id);
      order.pickedUp = true;
      order.remainingSec = 10;

      phone.open(h.sim.getSnapshot());
      openTexts();
      expect(html().includes('0:10') && html().includes('LEFT'), `expected initial phone order timer, got ${html()}`);

      order.remainingSec = -12;
      phone.update(h.sim.getSnapshot());
      expect(leftText() === 'LATE · 0:48', `expected live timer update to LATE · 0:48, got ${leftText()}`);

      phone.update(h.sim.getSnapshot(), true);
      expect(html().includes('LATE · 0:48') && html().includes('LEFT') && !html().includes('-1:-12'), `expected LATE · 0:48 LEFT in phone HTML, got ${html()}`);
      expect(html().includes('60s grace') && html().includes('owe the supplier') && !html().includes('Late or lost:'), `expected updated late/grace copy in phone HTML, got ${html()}`);

      // Also sanity check shared hideoutRaidChance percentage rounding (exposure 7 -> 42%)
      h.sim.career.exposure = 7;
      h.sim.career.heat = 0;
      expect(Math.round(hideoutRaidChance(h.sim.career) * 100) === 42, 'hideoutRaidChance percentage should round cleanly to 42');
    }),
  },
  {
    name: 'skill atoms (#734): 4th Premium Mix litter breeds a rare Show Rat worth $280 Clean and counts in pen & Darkweb UI',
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

      const grownDisplay = ratPenDisplay(penView(placed));
      expect(grownDisplay.grownCount === 12 && grownDisplay.grownText.includes('12 / 12'), `full pen should count Show Rat (12 / 12), got ${JSON.stringify(grownDisplay)}`);
      expect(grownDisplay.boxedCount === 0 && grownDisplay.boxedText === 'None', 'nothing boxed before boxing');

      boxPen(placed);
      const boxedDisplay = ratPenDisplay(penView(placed));
      expect(boxedDisplay.grownCount === 0 && boxedDisplay.boxedCount === 12, `boxed count should include Show Rat (12), got ${boxedDisplay.boxedCount}`);
      expect(boxedDisplay.boxedText === '11 Fancy Rats · 1 Show Rat', `boxed text should list Show Rat, got ${boxedDisplay.boxedText}`);

      const boxed = boxedRats(c);
      expect(boxed.fancy === 11 && boxed.show === 1, `boxedRats should count Show Rat, got ${JSON.stringify(boxed)}`);
      const offers = ratSellOffers(boxed);
      const expectedPay = 11 * RATS.fancy.price + SHOW_RAT_PRICE;
      expect(offers.length === 1 && offers[0].kind === 'fancy' && offers[0].payout === expectedPay && offers[0].title === '11 Fancy Rats + 1 Show Rat',
        `Darkweb sell card should offer $${expectedPay} for 11 Fancy Rats + 1 Show Rat, got ${JSON.stringify(offers)}`);

      const sold = sellRats(c, 'fancy');
      expect(sold?.ok && c.bankCash === expectedPay, `expected $${expectedPay}, got $${c.bankCash}`);

      // Edge case: only a Show Rat is boxed (0 regular Fancy Rats)
      pen.boxedShow = 1;
      const showOnlyOffers = ratSellOffers(boxedRats(c));
      const showOnlyDisplay = ratPenDisplay(penView(placed));
      expect(showOnlyDisplay.boxedCount === 1 && showOnlyDisplay.boxedText === '1 Show Rat', `show-only boxed display failed: ${JSON.stringify(showOnlyDisplay)}`);
      expect(showOnlyOffers.length === 1 && showOnlyOffers[0].payout === SHOW_RAT_PRICE && showOnlyOffers[0].title === '1 Show Rat',
        `Darkweb sell card should still appear when only a Show Rat is boxed: ${JSON.stringify(showOnlyOffers)}`);
    },
  },
];

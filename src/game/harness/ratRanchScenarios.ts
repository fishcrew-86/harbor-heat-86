import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { RAT_FEEDS, RAT_PEN, RATS } from '../data/ratPen';
import type { PlacedHideoutItem } from '../data/types';
import { purchaseHideout } from '../modes/economy';
import { ratTotal } from '../modes/ratPens';
import { offers } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { deliverFixture } from './storeFixture';

/** Rat ranching (#395): buy a pen, feed it, box the rats and sell them. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const home = (h: AgentHarness) => h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
const screen = (h: AgentHarness) => h.sim.getSnapshot().screen;
const money = (h: AgentHarness) => h.sim.career.cleanCash + h.sim.career.bankCash;
/** The saved record; its state object is replaced by a reload, so ask again each time */
const pen = (h: AgentHarness, i = 0) => h.sim.career.placedHideoutItems.filter((p) => p.kind === 'rat_pen')[i];

/** Puts a stored pen on a floor slot with Placement Mode, standing in front of it */
function place(h: AgentHarness, slotId: string): PlacedHideoutItem {
  const b = home(h), slot = getHideoutPlacementSlots(b).find((s) => s.id === slotId)!;
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  h.cheatTeleport(slot.x, slot.z - 2.2, b.baseY, 0);
  const stored = h.sim.career.placeableInventory.find((i) => i.kind === 'rat_pen');
  expect(stored, 'a pen should be in storage');
  expect(h.sim.hideoutStartPlacementFromInventory(stored.id) && h.sim.hideoutConfirmPlacement(), `the pen should fit on ${slotId}: ${h.observe().events}`);
  h.wait(0.1);
  return h.sim.career.placedHideoutItems.at(-1)!;
}

/** Buys a pen on the laptop, collects it and places it */
function buyPen(h: AgentHarness, slotId = 'floor_3'): PlacedHideoutItem {
  h.sim.career.cleanCash += RAT_PEN.costClean;
  deliverFixture(h.sim, 'rat_pen');
  return place(h, slotId);
}

function sellAll(h: AgentHarness): void {
  h.cheatStation('laptop');
  for (const kind of Object.keys(RATS)) h.screen('sell_rats', kind);
  h.screen('close');
}

export const ratRanchScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'rat ranch (#395): bought with Clean Cash on Darkweb, brought home, placed, and [E] opens its own screen',
    run: (h) => {
      h.cheatCash(RAT_PEN.costClean, 0);
      h.sim.career.bankCash = 0;
      const offer = offers(h.sim.career, [], false).find((o) => o.product === 'rat_pen')!;
      expect(offer.tab === 'Hideout' && !offer.dirty && !offer.illicit && offer.bulky, 'a legal, van-sized Hideout item for Clean Cash');
      deliverFixture(h.sim, 'rat_pen');
      expect(money(h) === 0, `the pen costs $${RAT_PEN.costClean}`);
      const placed = place(h, 'floor_3');
      expect(h.sim.career.powerUsed === RAT_PEN.power, 'it draws power');
      expect(h.observe().prompt === '[E] Rat Pen · needs feed', `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(screen(h)?.id === 'rat_pen' && screen(h)?.ref === placed.id, '[E] opens the pen');
      expect(screen(h)?.main?.blocked === 'Not enough Clean Cash', 'feed costs Clean Cash');
      h.wait(0.4);
      h.press('interact');
      expect(pen(h).ratPen!.feedSec === 0 && money(h) === 0, 'no cash, no feed');
    },
  },
  {
    name: 'rat ranch (#395): chow raises 12 Feeder Rats a day, [E] feeds then boxes them, and the laptop sells them',
    run: (h) => {
      buyPen(h);
      h.cheatCash(500, 0);
      h.sim.career.bankCash = 0;
      h.use();
      expect(money(h) === 500 - RAT_FEEDS.chow.costClean, `[E] fills it with chow: ${h.observe().events}`);
      h.screen('close');
      const state = () => pen(h).ratPen!;
      h.wait(RAT_PEN.litterSec - 1);
      expect(state().status === 'breeding' && ratTotal(state().grown) === 0, 'the litter is still growing');
      h.wait(2);
      expect(state().grown.feeder === 3, `the first litter should be grown: ${state().grown.feeder}`);
      // you can be anywhere while they breed
      h.cheatTeleport(home(h).x + 60, home(h).z);
      h.wait(271);
      expect(state().grown.feeder === 12 && state().status === 'full' && state().feedSec === 0, `a full hopper raises 12: ${JSON.stringify(state())}`);
      expect(h.observe().events.some((e) => e.includes('Your Rat Pen is full')), 'a text says it is full');
      h.wait(60);
      expect(state().grown.feeder === 12, 'a full pen stops breeding');

      h.cheatStation('rat_pen');
      expect(screen(h)?.main?.label === 'Box up 12 rats', `main: ${screen(h)?.main?.label}`);
      h.press('interact');
      expect(ratTotal(state().grown) === 0 && state().boxed.feeder === 12, 'boxing empties the cages');
      expect(screen(h)?.main?.action === 'feed', '[E] moves on to feeding');
      const before = money(h);
      sellAll(h);
      expect(money(h) === before + 12 * RATS.feeder.price && ratTotal(state().boxed) === 0, `12 rats should pay $${12 * RATS.feeder.price}: ${money(h) - before}`);
      sellAll(h);
      expect(money(h) === before + 12 * RATS.feeder.price, 'the same rats never sell twice');
    },
  },
  {
    name: 'rat ranch (#395): Premium Mix raises Fancy Rats worth more, but not a litter that ate chow',
    run: (h) => {
      buyPen(h);
      h.cheatCash(5000, 0);
      const state = () => pen(h).ratPen!;
      h.cheatStation('rat_pen');
      h.screen('feed', 'premium');
      h.wait(91);
      expect(state().grown.fancy === 3 && state().grown.feeder === 0, `premium raises Fancy Rats: ${JSON.stringify(state().grown)}`);
      h.cheatStation('rat_pen');
      h.screen('feed', 'chow');
      h.wait(10);
      const cash = money(h);
      h.cheatStation('rat_pen');
      h.screen('feed', 'premium');
      expect(cash - money(h) === RAT_FEEDS.premium.costClean, 'changing feed throws the old feed out, so a full price');
      h.wait(80);
      expect(state().grown.feeder === 3 && state().grown.fancy === 3, `that litter ate chow: ${JSON.stringify(state().grown)}`);
      h.wait(91);
      expect(state().grown.fancy === 6, `the next one is fancy again: ${JSON.stringify(state().grown)}`);
      const profit = (kind: 'feeder' | 'fancy', feed: 'chow' | 'premium') => RAT_PEN.room * RATS[kind].price - RAT_FEEDS[feed].costClean;
      expect(profit('fancy', 'premium') > profit('feeder', 'chow') && profit('feeder', 'chow') > 0, 'both feeds pay, premium more');
    },
  },
  {
    name: 'rat ranch (#395): with no feed the pen stops, loses nothing, and picks up where it left off; topping up costs only what is missing',
    run: (h) => {
      buyPen(h);
      h.cheatCash(5000, 0);
      const state = () => pen(h).ratPen!;
      h.wait(30);
      expect(state().status === 'no_feed' && state().litterSec === 0 && ratTotal(state().grown) === 0, 'an empty hopper breeds nothing');
      h.cheatStation('rat_pen');
      h.screen('feed', 'chow');
      state().feedSec = 120; // two thirds of the way to a second litter
      h.wait(121);
      expect(h.observe().events.some((e) => e.includes('out of feed')), 'a text says it is out of feed');
      h.wait(60);
      expect(state().grown.feeder === 3 && Math.abs(state().litterSec - 30) < 0.1, `it stops part way: ${JSON.stringify(state())}`);
      state().feedSec = RAT_PEN.hopperSec / 2;
      const cash = money(h);
      h.cheatStation('rat_pen');
      h.screen('feed', 'chow');
      const paid = cash - money(h);
      expect(paid === RAT_FEEDS.chow.costClean / 2, `half a hopper costs half: $${paid}`);
      h.screen('feed', 'chow');
      expect(cash - money(h) <= paid + 1, 'a full hopper takes no more money');
      h.wait(61);
      expect(state().grown.feeder === 6, `the waiting litter finishes: ${JSON.stringify(state())}`);
    },
  },
  {
    name: 'rat ranch (#395): pens share the Power Limit, and one without power waits',
    run: (h) => {
      buyPen(h);
      buyPen(h, 'floor_1');
      h.cheatCash(5000, 0);
      h.sim.career.powerCapacity = 1;
      for (const i of [0, 1]) Object.assign(pen(h, i).ratPen!, { feedSec: RAT_PEN.hopperSec });
      h.wait(91);
      expect(pen(h, 0).ratPen!.grown.feeder === 3, 'the first one placed has power');
      expect(pen(h, 1).ratPen!.status === 'no_power' && pen(h, 1).ratPen!.feedSec === RAT_PEN.hopperSec, 'the second waits and eats nothing');
      expect(h.sim.career.powerUsed === 1, `power used: ${h.sim.career.powerUsed}`);
      h.sim.career.powerCapacity = 4;
      h.wait(91);
      expect(pen(h, 1).ratPen!.grown.feeder === 3, 'with power it breeds');
    },
  },
  {
    name: 'rat ranch (#395): rats, feed and boxes survive a reload, packing up and a move to a new Hideout',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      const reload = () => { h.dispose(); h = new AgentHarness({ seed: 7 }); };
      buyPen(h);
      h.cheatCash(5000, 0);
      h.cheatStation('rat_pen');
      h.screen('feed', 'premium');
      h.wait(91);
      h.cheatStation('rat_pen');
      h.screen('box');
      h.wait(96); // a second litter, then 7 s into a third; saved every few seconds while breeding
      const before = structuredClone(pen(h).ratPen!);
      expect(before.boxed.fancy === 3 && before.grown.fancy === 3, `set up: ${JSON.stringify(before)}`);
      reload();
      const same = (what: string, slack = 6) => {
        const now = pen(h).ratPen!;
        expect(now.boxed.fancy === 3 && now.grown.fancy === 3 && now.feed === 'premium' && Math.abs(now.feedSec - before.feedSec) <= slack,
          `${what}: ${JSON.stringify(now)} was ${JSON.stringify(before)}`);
      };
      same('after a reload');
      expect(h.sim.items.filter((i) => i.kind === 'rat_pen').length === 1, 'one pen stands there');

      h.cheatStation('rat_pen');
      h.screen('pack');
      expect(!pen(h) && !h.sim.items.some((i) => i.kind === 'rat_pen') && !screen(h), 'packing clears the floor');
      reload();
      place(h, 'floor_1');
      same('after packing up and a reload');

      const c = h.sim.career;
      h.cheatCash(50000, 0);
      const next = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      expect(purchaseHideout(c, next).ok, 'buys a new Hideout');
      const load = c.moving?.find((p) => p.furniture.some((f) => f.kind === 'rat_pen'));
      expect(load?.kind === 'moving_crate', 'it travels in a Moving Crate');
      expect(load.furniture.find((f) => f.kind === 'rat_pen')!.ratPen?.boxed.fancy === 3, 'with its rats');
      h.dispose();
    }),
  },
  {
    name: 'rat ranch (#395): rats are legal, so a Hideout Raid leaves the pen alone',
    run: (h) => {
      buyPen(h);
      pen(h).ratPen!.boxed.fancy = 5;
      h.sim.career.hideoutRaidAtSec = 0;
      h.wait(0.1);
      expect(h.sim.career.hideoutRaidAtSec === null, 'the raid happened');
      expect(pen(h)?.ratPen?.boxed.fancy === 5, 'the pen and its rats are still there');
    },
  },
];

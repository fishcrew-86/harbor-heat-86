import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { BAIT_SHOPS } from '../sim/baitShop';
import { OPEN_GUARD_SEC, SETTLE_SEC } from '../sim/itemScreens';
import type { AgentHarness } from './agentHarness';

/** The bait shop's screen (#648): the rod and what your catch pays, at the counter */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const PRICE = UTILITY_TOOL_SHOP.rod.costClean;
const screen = (h: AgentHarness) => h.sim.getSnapshot().screen;
const shop = (h: AgentHarness) => screen(h)!.baitShop!;
const prompt = (h: AgentHarness) => h.sim.getSnapshot().contextPrompt ?? '';
const news = (h: AgentHarness) => h.sim.sandbox.eventLog[0]?.text ?? '';
/** At this shop's counter with nothing open yet, this much Clean Cash and an empty bank */
function visit(h: AgentHarness, id: string, clean: number) {
  h.cheatStation(id);
  h.screen('close');
  h.cheatCash(clean, 0);
  h.sim.career.bankCash = 0;
  return h.sim.career;
}
const press = (h: AgentHarness) => { h.wait(SETTLE_SEC); h.press('interact'); };

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'bait shop screen (#648): [E] opens it at both shops, a double tap buys nothing, and closing or walking off shuts it',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      for (const id of BAIT_SHOPS) {
        const c = visit(h, id, 1000);
        const name = h.sim.city.buildings.find((b) => b.id === id)!.name;
        expect(prompt(h).startsWith(`[E] Shop at ${name}`), `${id}: ${prompt(h)}`);
        h.press('interact');
        expect(screen(h)?.id === 'bait_shop' && screen(h)?.ref === id && screen(h)?.name === name, `${id}: ${screen(h)?.id} ${screen(h)?.name}`);
        expect(!prompt(h), 'no prompt behind the screen');
        h.press('interact');
        expect(!me.utilityBelt.rod && c.cleanCash === 1000, 'a double tap only opens it');
        h.screen('close');
        expect(!screen(h), 'Esc closes it');
        h.press('interact');
        h.cheatTeleport(me.pos.x + 30, me.pos.z);
        h.wait(0.1);
        expect(!screen(h), 'walking off closes it');
      }
    },
  },
  {
    name: 'bait shop screen (#648): the rod says what you are short, is bought once, and then says it is yours',
    run: (h) => {
      const me = h.sim.getLocalAgent(), c = visit(h, 'docks_bait', 120);
      h.press('interact');
      expect(shop(h).rod.missing === PRICE - 120 && screen(h)!.main?.blocked === `You need $${PRICE - 120} more`, `short: ${screen(h)!.main?.blocked}`);
      press(h);
      expect(!me.utilityBelt.rod && c.cleanCash === 120 && news(h).startsWith('Not enough Clean Cash'), `no credit: ${news(h)}`);

      c.cleanCash = 1000;
      Object.assign(me.utilityBelt, { lockpick: true, drill: true, jammer: true });
      expect(screen(h)!.main?.blocked === 'Your belt is full', 'three tools fill the belt');
      h.screen('buy', 'rod');
      expect(!me.utilityBelt.rod && c.cleanCash === 1000 && news(h).startsWith('Your belt is full'), 'nothing is paid for a rod you cannot carry');

      Object.assign(me.utilityBelt, { lockpick: false, drill: false, jammer: false });
      press(h);
      expect(me.utilityBelt.rod && c.cleanCash === 1000 - PRICE && news(h).startsWith('Bought a Harbor Rod'), `bought: ${news(h)}`);
      expect(shop(h).rod.state === 'belt' && screen(h)!.main?.action === 'close', 'it is yours, and [E] has nothing left but to close');
      h.wait(SETTLE_SEC);
      h.screen('buy', 'rod');
      expect(c.cleanCash === 1000 - PRICE, 'one rod is enough');
      press(h);
      expect(!screen(h), '[E] leaves the counter');

      me.utilityBelt.rod = false;
      c.storedGear.push({ tool: 'rod' });
      h.press('interact');
      expect(shop(h).rod.state === 'locker', 'one in the Tool Locker counts');
    },
  },
  {
    name: 'bait shop screen (#648): each kind sells on its own, Sell all takes the rest, and records stay',
    run: (h) => {
      const c = visit(h, 'marsh_bait', 0);
      c.catches.push({ fish: 'mullet', lb: 2 }, { fish: 'bass', lb: 9 }, { fish: 'mullet', lb: 2 }, { fish: 'butterfly', lb: 0.8 });
      c.fishRecords.bass = 9;
      expect(prompt(h).endsWith('your 4 fish: $1,110'), prompt(h));
      h.press('interact');
      const { rows, total } = shop(h);
      expect(rows.map((r) => `${r.fish} ${r.count} ${r.lb} ${r.pay}`).join(', ') === 'mullet 2 4 180, bass 1 9 180, butterfly 1 0.8 750' && total === 1110, JSON.stringify(rows));
      h.wait(OPEN_GUARD_SEC);
      h.screen('sell', 'mullet');
      expect(c.cleanCash === 180 && c.catches.length === 2 && !c.catches.some((f) => f.fish === 'mullet'), 'only the mullet go');
      expect(news(h) === 'Sold 2 Harbor mullet · +$180 Clean Cash', news(h));
      h.screen('sell', 'mullet');
      expect(c.cleanCash === 180 && c.catches.length === 2, 'and only once');
      press(h);
      expect((c.cleanCash as number) === 1110 && !c.catches.length && news(h) === 'Sold 2 fish · +$930 Clean Cash', `sell all: ${news(h)}`);
      h.press('interact');
      expect((c.cleanCash as number) === 1110 && !h.sim.getLocalAgent().utilityBelt.rod, 'a quick second press does not buy a rod with the money');
      expect(c.fishRecords.bass === 9 && !shop(h).rows.length, 'the record stays, the ice is empty');
    },
  },
  {
    name: 'bait shop screen (#648): no service in a mask or without a clerk, even with the screen already open',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent();
      const c = visit(h, 'docks_bait', 1000);
      h.press('interact');
      me.masked = true;
      h.wait(0.1);
      expect(!screen(h) && !prompt(h).includes('Bait'), `masked: ${prompt(h)}`);
      me.masked = false;
      h.press('interact');
      expect(screen(h)?.id === 'bait_shop', 'mask off, back in business');
      const till = sim.city.sites.find((s) => s.id === 'docks_bait')!.nodes.till;
      const near = (q: { pos: { x: number; z: number } }) => Math.hypot(q.pos.x - till.x, q.pos.z - till.z);
      const clerk = sim.stickUps.people().filter((q) => near(q) < 5).sort((p, q) => p.id - q.id)[0];
      sim.stickUps.hitPerson(clerk.id, 100);
      h.wait(0.1);
      expect(!screen(h), 'nobody left to serve you');
      h.press('interact');
      expect(!me.utilityBelt.rod && c.cleanCash === 1000, 'and nothing sold');
    },
  },
];

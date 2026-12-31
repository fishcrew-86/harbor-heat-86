import { createInitialCareerState, buyFrontBusiness } from '../modes/economy';
import { gambleDirtyCash } from '../modes/casinoGamble';
import { resolveCityPlacementVec3 } from '../data/sites';
import { HARBOR_CITY } from '../data/harborCity';
import { checkout, offers } from '../sim/storefront';
import type { AgentHarness } from './agentHarness';
import { StickUps } from '../sim/stickUp';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const economyAndShopsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'economy (#729): dirty cash cannot buy fronts, casino cleans dirty cash into clean, fence pays clean',
    run: (h) => {
      const c = createInitialCareerState();
      c.cleanCash = 0;
      c.bankCash = 0;
      c.dirtyCash = 50000;
      const frontId = HARBOR_CITY.frontBusinesses[0].id;
      expect(!buyFrontBusiness(c, HARBOR_CITY, frontId, 'dirty').ok, 'dirty cash must not buy a front');
      expect(!buyFrontBusiness(c, HARBOR_CITY, frontId).ok, 'auto payment must not fall back to dirty cash');
      const medPrinter = offers(c, [], false).find((o) => o.product === 'printer_medium')!;
      expect(!medPrinter.dirty && Boolean(checkout(c, medPrinter)?.includes('Clean Cash')) && !c.order && c.dirtyCash === 50000,
        'dirty cash alone must not buy restricted storefront items (printer_medium)');

      const dirty = () => c.dirtyCash;
      const clean = () => c.cleanCash;
      const win = gambleDirtyCash(c, 1000, () => 0.1);
      expect(win.ok && win.won && win.payoutClean === 2000 && dirty() === 49000 && clean() === 2000,
        `expected casino win to pay 2x clean cash: ${JSON.stringify(win)}`);
      const lose = gambleDirtyCash(c, 1000, () => 0.9);
      expect(lose.ok && !lose.won && lose.payoutClean === 0 && dirty() === 48000 && clean() === 2000,
        `expected casino loss to burn dirty cash: ${JSON.stringify(lose)}`);
      const push = gambleDirtyCash(c, 1000, () => 0.5);
      expect(push.ok && push.payoutClean === 800 && dirty() === 47000 && clean() === 2800,
        `expected casino push to clean 80%: ${JSON.stringify(push)}`);

      // Fence sale pays Clean Cash
      h.sim.career.cleanCash = 0;
      h.sim.career.dirtyCash = 0;
      h.cheatGiveItem('cyber_stash');
      h.cheatStation('fence');
      h.wait(0.5);
      h.press('interact');
      expect(h.sim.career.cleanCash > 0 && h.sim.career.dirtyCash === 0,
        `expected fence sale to pay Clean Cash (clean=${h.sim.career.cleanCash}, dirty=${h.sim.career.dirtyCash})`);
    },
  },
  {
    name: 'fence (#886): individual and bulk lots, leverage and saved final offers',
    run(h) {
      const { screens, career } = h.sim;
      h.cheatGiveItem('cyber_stash');
      h.cheatGiveItem('lab_sample');
      h.cheatStation('fence');
      const goods = screens.view()!.goods!;
      expect(goods.length === 2, 'both goods start on the mat');
      const [first, second] = goods;
      const total = screens.fenceNews()!.cash;
      screens.act('mat', first.id);
      const base = screens.fenceNews()!.cash;
      expect(base > 0 && base < total, 'price only the selected item');
      h.sim.items.find(i => i.id === first.id)!.fenceBid!.patience = 1;
      h.wait(1);
      screens.act('push');
      expect(screens.fenceNews()!.cash > base, 'read a willing buyer');
      h.wait(1);
      screens.act('push');
      const final = screens.fenceNews()!.cash;
      expect(final < base, 'pushing too far costs money');
      screens.close();
      h.cheatStation('fence');
      screens.act('mat', first.id);
      h.wait(1);
      screens.act('push');
      expect(screens.fenceNews()!.cash === final, 'cannot reroll a final bid');
      const before = career.cleanCash;
      screens.act('sell');
      screens.act('sell');
      expect(career.cleanCash === before + final && screens.view()!.goods![0].id === second.id, 'only the first is paid, once');
      screens.act('mat');
      h.wait(0.6);
      screens.act('sell');
      expect(career.cleanCash === before + final + total - base, 'the other good kept its fair price');
    },
  },
  {
    name: 'shops & tunnel fence (#712): shootable clerk, lockpick silent vs crowbar loud till breach, tunnel fence buyer',
    run: (h) => {
      const { sim } = h;
      const events: string[] = [];
      let heatAdded = 0;
      const sticks = new StickUps(sim.city, {
        peerId: () => 'p1',
        isHost: () => true,
        claim: () => {},
        share: () => {},
        pay: () => {},
        heat: (n) => { heatAdded += n; },
        say: (t) => { events.push(t); },
      });
      const shopId = sticks.shopIds[0];
      const shop = sim.city.buildings.find((b) => b.id === shopId)!;
      const tillNode = sim.city.sites.find((s) => s.id === shopId)!.nodes.till!;
      const tillPos = { x: tillNode.x, y: tillNode.baseY, z: tillNode.z };
      const clerkNode = sim.city.sites.find((s) => s.id === shopId)!.nodes.clerk!;
      const gunman = { pos: { x: clerkNode.x, y: clerkNode.baseY, z: clerkNode.z }, yaw: 0, aiming: true, isLocal: true };
      sticks.step(0.05, { pos: tillPos, gunmen: [gunman], interactHeld: false, walls: [], tills: {} });
      const clerk = sticks.people()[0];
      expect(Boolean(clerk && sticks.isShopPerson(clerk.id)), 'expected shop clerk with shop ID');

      // Shoot and kill clerk
      expect(sticks.hitPerson(clerk.id, 999), 'shooting clerk for lethal damage should kill them');
      expect(clerk.state === 'dead', 'clerk state should be dead');
      expect(heatAdded >= 2, 'killing clerk should raise heat');

      // No tool -> refused
      const noToolMsg = sticks.prompt([gunman], {}, false, { hasLockpick: false, hasCrowbar: false });
      expect(Boolean(noToolMsg && noToolMsg.includes('Lockpick')), `expected missing tool prompt, got: ${noToolMsg}`);

      // Lockpick -> silent prompt
      const pickMsg = sticks.prompt([gunman], {}, false, { hasLockpick: true, hasCrowbar: false });
      expect(Boolean(pickMsg && pickMsg.includes('silent')), `expected silent lockpick prompt, got: ${pickMsg}`);

      // Crowbar -> fast loud prompt and raises heat
      const prevHeat = heatAdded;
      const crowMsg = sticks.prompt([gunman], {}, false, { hasLockpick: false, hasCrowbar: true });
      expect(Boolean(crowMsg && crowMsg.includes('LOUD')), `expected loud crowbar prompt, got: ${crowMsg}`);
      sticks.press([gunman], {}, { hasLockpick: false, hasCrowbar: true });
      expect(heatAdded > prevHeat, 'crowbar prying should trigger loud alarm heat');

      // Tunnel Fence Truck buyer offers the fence station
      expect(Boolean(sim.city.placements.tunnel_truck && shop), 'expected tunnel_truck placement');
      const truckAt = resolveCityPlacementVec3(sim.city, 'tunnel_truck');
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      h.cheatTeleport(truckAt.x, truckAt.z, truckAt.y);
      h.wait(0.05);
      expect(sim.screens.stations(me).some((s) => s.id === 'fence' && s.ref === 'tunnel_truck'),
        'standing at tunnel_truck should offer Tunnel Fence Truck buyer station');
    },
  },
];

import { createInitialCareerState, buyFrontBusiness } from '../modes/economy';
import { CASINO_GAMES, casinoReturn, gambleDirtyCash } from '../modes/casinoGamble';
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
      const push = gambleDirtyCash(c, 1000, () => 0.4);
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
    name: 'casino (#868): the house wins over time, every game returns less than the lowest Front',
    run: () => {
      const lowestFront = Math.min(...HARBOR_CITY.frontBusinesses.map((f) => f.launderRate));
      for (const [id, game] of Object.entries(CASINO_GAMES)) {
        const back = casinoReturn(game);
        expect(back >= 0.75 && back <= 0.8 && back < lowestFront,
          `${id} should return 75-80 cents per $1, below the lowest Front (${lowestFront}): ${back}`);
      }
      // Play the real payout code across evenly spread rolls, so the table and the payout can't drift apart
      const c = createInitialCareerState();
      const plays = 1000;
      c.cleanCash = 0;
      c.dirtyCash = 1000 * plays;
      for (let i = 0; i < plays; i++) gambleDirtyCash(c, 1000, () => (i + 0.5) / plays);
      const paid = c.cleanCash / (1000 * plays);
      expect(c.dirtyCash === 0 && Math.abs(paid - casinoReturn(CASINO_GAMES.table)) < 0.005,
        `the table paid ${paid} per $1, expected ${casinoReturn(CASINO_GAMES.table)}`);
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
      const gunman = { pos: tillPos, yaw: 0, aiming: true, isLocal: true };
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

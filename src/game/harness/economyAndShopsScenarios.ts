import { createInitialCareerState, buyFrontBusiness, migrateCareerSave } from '../modes/economy';
import { CASINO_BETS, CASINO_DAILY_CAP, CASINO_GAMES, casinoReturn, casinoRoomLeft, gambleDirtyCash } from '../modes/casinoGamble';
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
      const edge = gambleDirtyCash(c, 1000, () => 0.48);
      expect(edge.ok && !edge.won && dirty() === 47000 && clean() === 2000,
        `expected a roll just past 18 in 38 to lose: ${JSON.stringify(edge)}`);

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
    name: 'casino (#868): the house wins over time, by the edge a real casino has',
    run: () => {
      for (const [id, game] of Object.entries(CASINO_GAMES)) {
        const back = casinoReturn(game);
        expect(back >= 0.85 && back < 1, `${id} should keep a real house edge, up to 15%: it returns ${back} per $1`);
      }
      // Play the real payout code once for each pocket of the wheel, so the table and the payout can't drift apart
      const c = createInitialCareerState();
      const { outOf } = CASINO_GAMES.table;
      c.cleanCash = 0;
      c.dirtyCash = 1000 * outOf;
      for (let i = 0; i < outOf; i++) {
        c.casinoBets = undefined; // past the daily limit
        gambleDirtyCash(c, 1000, () => (i + 0.5) / outOf);
      }
      expect(c.dirtyCash === 0 && c.cleanCash === 36_000, `38 spins at $1,000 should pay back $36,000, not $${c.cleanCash}`);
    },
  },
  {
    name: 'casino (#868): it only takes so much Dirty Cash a day, win or lose, and starts over the next day',
    run: () => {
      const c = createInitialCareerState();
      c.dirtyCash = 100_000;
      const big = Math.max(...CASINO_BETS);
      for (let i = 0; casinoRoomLeft(c) >= big; i++) gambleDirtyCash(c, big, () => i % 2);
      expect(c.dirtyCash === 100_000 - CASINO_DAILY_CAP, `it should have taken the day's limit, and holds ${100_000 - c.dirtyCash}`);
      const before = JSON.stringify(c);
      const over = gambleDirtyCash(c, Math.min(...CASINO_BETS), () => 0);
      expect(!over.ok && over.msg.includes('Daily limit') && JSON.stringify(c) === before, `past the limit no bet counts: ${over.msg}`);
      expect(casinoRoomLeft(migrateCareerSave(JSON.parse(before))) === 0, 'a reload does not reset it');
      c.day = c.day === 5 ? 1 : c.day + 1;
      expect(casinoRoomLeft(c) === CASINO_DAILY_CAP && gambleDirtyCash(c, big, () => 0).ok, 'the next day it takes bets again');
      c.week++;
      expect(casinoRoomLeft(c) === CASINO_DAILY_CAP, 'the same weekday a week later is a new day');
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

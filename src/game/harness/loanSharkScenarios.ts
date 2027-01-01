import { resolveCityPlacementVec3 } from '../data/sites';
import { advanceWorkDay, debtTomorrow, saveCareerToStorage } from '../modes/economy';
import { loanSharkPoint, PhoneMenu } from '../render/burnerPhone';
import { gpsPlaces } from '../render/gpsMinimap';
import { OPEN_GUARD_SEC } from '../sim/itemScreens';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const owe = (h: AgentHarness, debt: number, wallet: number, bank = 0) =>
  Object.assign(h.sim.career, { loanSharkDebt: debt, cleanCash: wallet, bankCash: bank, dirtyCash: 9000 });
const totals = ({ sim: { career: c } }: AgentHarness) => [c.loanSharkDebt, c.cleanCash, c.bankCash, c.dirtyCash].join(' ');
const screen = (h: AgentHarness) => h.sim.getSnapshot().screen;

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'loan shark (#317): pin it from the phone, walk there across town, go in off the street and pay part at the desk',
    run: (h) => {
      const { city } = h.sim;
      owe(h, 4200, 1000, 700);
      expect(gpsPlaces(city).some((p) => p.kind === 'loan_shark'), 'the full map should mark the loan shark');
      const phone = new PhoneMenu({ onAcceptFreight: () => true, onPhoneMap: (point) => { if (point) h.sim.setPinnedWaypoint(point); } }, () => {});
      phone.map(loanSharkPoint(city));
      const pin = h.sim.career.pinnedWaypoint, desk = resolveCityPlacementVec3(city, 'loan_shark');
      expect(pin?.label === 'Loan Shark' && pin.x === desk.x && pin.z === desk.z, 'the phone should pin the desk');

      if (h.sim.getLocalVehicle()) h.press('enter_exit'); // on foot: driving through town risks a bust on the way
      const trip = h.goto('loan_shark', { timeoutSec: 240 });
      const me = h.sim.getLocalAgent();
      expect(trip.status === 'arrived', `should walk there and in: ${JSON.stringify(trip)}`);
      expect(me.insideBuildingId === city.placements.loan_shark.siteId, `should be inside the lounge, not ${me.insideBuildingId}`);
      expect(h.observe().prompt?.includes('you owe $4,200'), `prompt: ${h.observe().prompt}`);

      owe(h, 4200, 1000, 700);
      h.press('interact');
      expect(screen(h)?.id === 'loan_shark', '[E] should open the I.O.U.');
      h.screen('pay', '1000');
      expect(totals(h) === '3200 700 0 9000', `$1,000 should come out of the Bank first, then the Wallet: ${totals(h)}`);
      h.wait(OPEN_GUARD_SEC);
      h.press('interact');
      expect(totals(h) === '2500 0 0 9000', `[E] with too little for all of it pays what you have: ${totals(h)}`);
      expect(screen(h)?.main?.blocked, 'with nothing left, the main button should say why it is off');
      h.press('interact');
      expect(totals(h) === '2500 0 0 9000', `broke: nothing moves, and Dirty Cash is never taken: ${totals(h)}`);
    },
  },
  {
    name: 'loan shark (#317): paying it all never takes more than you owe, and nothing goes below zero',
    run: (h) => {
      owe(h, 1200, 5000);
      h.cheatStation('loan_shark');
      for (const amount of ['-500', '0', 'abc', 'NaN']) h.screen('pay', amount);
      expect(totals(h) === '1200 5000 0 9000', `a silly amount pays nothing: ${totals(h)}`);
      h.screen('pay', '5000');
      expect(totals(h) === '0 3800 0 9000', `$5,000 on a $1,200 debt takes $1,200: ${totals(h)}`);
      h.screen('pay');
      h.screen('pay', '500');
      h.press('interact');
      expect(totals(h) === '0 3800 0 9000' && !screen(h)?.main, `nothing left to pay: ${totals(h)}`);

      owe(h, 900, 900);
      h.screen('close');
      h.press('interact');
      h.press('interact');
      expect(h.sim.career.loanSharkDebt === 900, 'a double tap only opens it');
      h.wait(OPEN_GUARD_SEC);
      h.press('interact');
      expect(totals(h) === '0 0 0 9000', `[E] pays it all: ${totals(h)}`);
    },
  },
  {
    name: 'loan shark (#317): open at night and while the police want you',
    run: (h) => {
      owe(h, 2000, 5000);
      const { townClock } = h.sim;
      townClock.timeSec = (17 / 24) * townClock.dayLengthSec; // 23:00
      h.cheatHeat(4);
      h.cheatStation('loan_shark');
      h.use();
      expect(h.sim.career.loanSharkDebt === 0 && h.sim.career.cleanCash === 3000, `debt ${h.sim.career.loanSharkDebt}`);
    },
  },
  {
    name: 'loan shark (#317): not payable from anywhere else',
    run: (h) => {
      const { city } = h.sim, desk = resolveCityPlacementVec3(city, 'loan_shark');
      const shop = city.buildings.find((b) => b.id === city.placements.loan_shark.siteId)!;
      owe(h, 2000, 5000);
      const before = totals(h);
      for (const id of ['bank', 'precinct', 'front_pawn', 'fence']) {
        h.cheatStation(id);
        h.screen('pay', '500');
        h.screen('pay');
        expect(totals(h) === before, `${id} should not take loan payments: ${totals(h)}`);
      }
      h.sim.screens.close();
      const inReach = () => h.sim.screens.stations(h.sim.getLocalAgent()).some((s) => s.id === 'loan_shark');
      // the lounge's door is south, and the office at its north end
      h.cheatTeleport(shop.x, shop.z + shop.depth / 2 + 2);
      expect(!inReach(), 'not from the street');
      h.cheatTeleport(desk.x, shop.z - shop.depth / 2 - 1);
      expect(!inReach(), 'not through the back wall');
      h.cheatTeleport(shop.x, shop.z + shop.depth / 2 - 2);
      expect(h.sim.getLocalAgent().insideBuildingId === shop.id && !inReach(), 'not from the shop door');

      h.cheatStation('loan_shark');
      const me = h.sim.getLocalAgent();
      me.pos.x += 8;
      h.sim.screens.act('pay', '500');
      expect(totals(h) === before && !screen(h), 'walking off closes it before it can take your money');
    },
  },
  {
    name: 'loan shark (#317): the debt grows as the desk says, and debt and payments survive a reload',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      const reload = () => {
        h.dispose();
        h = new AgentHarness({ seed: 7 });
      };
      owe(h, 4000, 50000);
      saveCareerToStorage(h.sim.career);
      reload();
      expect(h.sim.career.loanSharkDebt === 4000, `debt after a reload: ${h.sim.career.loanSharkDebt}`);
      h.cheatStation('loan_shark');
      h.screen('pay', '1000');
      reload(); // the payment saves itself
      expect(totals(h).startsWith('3000 49000 '), `after paying and a reload: ${totals(h)}`);
      advanceWorkDay(h.sim.career, h.sim.city, () => {}, () => 1);
      expect(h.sim.career.loanSharkDebt === debtTomorrow(3000) && debtTomorrow(3000) === 3450, `a day later: ${h.sim.career.loanSharkDebt}`);
      h.dispose();
    }),
  },
];

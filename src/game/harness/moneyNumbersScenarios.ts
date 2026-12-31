import { CURFEW_BONUS, inCurfew } from '../data/curfew';
import { WEEK_DAYS } from '../data/economyConfig';
import { advanceWorkDay, buyFrontBusiness } from '../modes/economy';
import { townHours } from '../sim/simClock';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Closes the week on its last day, without takings, and reads Net Worth off the audit message */
function auditedWorth(h: AgentHarness): number {
  const c = h.sim.career, said: string[] = [];
  Object.assign(c, { day: WEEK_DAYS });
  const city = { ...h.sim.city, frontBusinesses: h.sim.city.frontBusinesses.map((f) => ({ ...f, dailyCleanRevenue: 0 })) };
  advanceWorkDay(c, city, (text) => said.push(text), () => 0.99);
  const audit = said.find((text) => text.includes('AUDIT COMPLETE'));
  const worth = /Net Worth: (-?)\$([\d,]+) /.exec(audit ?? '');
  expect(worth, `no Net Worth in: ${audit}`);
  return Number(worth[2].replace(/,/g, '')) * (worth[1] ? -1 : 1);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'a new day (#891): no rent, no debt out of nowhere, and the audit after seven days',
    run: (h) => {
      const c = h.sim.career, said: string[] = [];
      Object.assign(c, { week: 1, day: 1, cleanCash: 100, bankCash: 50, loanSharkDebt: 0, ownedFrontIds: [] });
      for (let i = 1; i <= 7; i++) {
        expect(c.week === 1 && c.day === i && !said.some((text) => text.includes('AUDIT')), `day ${i} of the first week: week ${c.week}, day ${c.day}`);
        advanceWorkDay(c, h.sim.city, (text) => said.push(text), () => 0.99);
      }
      expect(c.week === 2 && c.day === 1 && said.filter((text) => text.includes('AUDIT COMPLETE')).length === 1, 'the audit closes the seventh day');
      expect(c.cleanCash === 100 && c.bankCash === 50 && c.loanSharkDebt === 0, `a day costs nothing: $${c.cleanCash}, $${c.bankCash}, owed $${c.loanSharkDebt}`);
      expect(!said.some((text) => /rent/i.test(text)), `nothing mentions rent: ${said.join(' | ')}`);
    },
  },
  {
    name: 'weekly audit: buying a Front or packing for a move leaves your Net Worth as it was',
    run: (h) => {
      const c = h.sim.career;
      Object.assign(c, { cleanCash: 40000, bankCash: 0, dirtyCash: 0, loanSharkDebt: 0 });
      const start = auditedWorth(h);
      for (const front of h.sim.city.frontBusinesses) {
        expect(buyFrontBusiness(c, h.sim.city, front.id).ok, `could not buy ${front.name}`);
        const now = auditedWorth(h);
        expect(now === start, `buying ${front.name} at its price changed Net Worth from $${start} to $${now}`);
      }
      c.safeDirtyCash = 9000;
      const withSafe = auditedWorth(h);
      c.safeDirtyCash = 0;
      c.moving = [{ origin: c.activeHideoutId!, kind: 'moving_box', furniture: [], hidden: [], gear: [], cash: 9000 }];
      const packed = auditedWorth(h);
      expect(packed === withSafe, `$9,000 went into a Moving Box and Net Worth from $${withSafe} to $${packed}`);
    },
  },
  {
    name: 'weekly audit: owing more than you own shows as minus dollars',
    run: (h) => {
      const c = h.sim.career;
      Object.assign(c, { cleanCash: 0, bankCash: 0, dirtyCash: 0, loanSharkDebt: 10000 });
      const worth = auditedWorth(h); // a day of interest makes it 11,500
      expect(worth === -11500, `wrong audit: ${c.lastWeekSummary}`);
    },
  },
  {
    name: 'Fleet Screen: the next job shows the pay you are then offered, by day and in curfew',
    run: (h) => {
      const { sim } = h;
      for (const night of [false, true]) {
        while (inCurfew(townHours(sim.townClock)) !== night) sim.townClock.timeSec = (sim.townClock.timeSec + 5) % sim.townClock.dayLengthSec;
        const { nextContract, nextContractPay } = sim.getSnapshot();
        const want = Math.round(nextContract.payoutClean * (night ? 1 + CURFEW_BONUS / 100 : 1));
        expect(nextContractPay === want, `the ${night ? 'curfew' : 'day'} screen shows $${nextContractPay}, not $${want}`);
        sim.career.activeFreightJob = null;
        sim.hideoutAcceptFreightJob();
        const offer = sim.sandbox.eventLog.find((e) => e.text.startsWith('ACCEPTED CONTRACT'))?.text;
        expect(offer?.includes(`+$${nextContractPay.toLocaleString()} Clean`), `the screen shows $${nextContractPay}, but: ${offer}`);
      }
    },
  },
  {
    name: 'City Hall: the counter pays what its prompt says, for one bag',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const desk = h.sim.city.freightNodes.find((n) => n.kind === 'community_service')!;
      h.cheatTeleport(desk.x, desk.z, desk.baseY);
      h.press('interact'); // the desk hands you a bag
      const bag = h.sim.items.find((i) => i.kind === 'garbage_bag' && !i.consumed && i.holderId === me.id);
      expect(bag, 'City Hall gave no bag');
      bag.trashCount = 10;
      expect(h.observe().prompt?.includes('$600 Clean'), `prompt: ${h.observe().prompt}`);
      const before = h.sim.career.cleanCash;
      h.press('interact');
      const paid = h.sim.sandbox.eventLog.find((e) => e.text.startsWith('CITY HALL'))?.text;
      expect(paid?.includes('+$600 Clean Cash') && h.sim.career.cleanCash === before + 600, `wrong message or pay: ${paid}`);
    },
  },
];

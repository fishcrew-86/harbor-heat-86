import { launderAtFront, tickCareerEconomy } from '../modes/economy';
import { cleanGainToShow, launderSecLeft, paidSoFar } from '../modes/frontSafe';
import { loseFrontRaid } from '../modes/frontRaid';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const never = () => 0.99;
const ID = 'front_laundromat';

/** Owns the laundromat, no heat, nothing in the Bank */
function owner(h: AgentHarness, dirty: number) {
  const c = h.sim.career, city = h.sim.city;
  Object.assign(c, { ownedFrontIds: [ID, 'front_pawn'], launderedTodayByFront: {}, frontSafes: {}, activeRaid: null, dirtyCash: dirty, bankCash: 0, heat: 0, dayTimeSec: 0 });
  const said = new Array<string>();
  const pass = (sec: number, outskirts = false) => { for (let t = 0; t < sec; t += 0.5) tickCareerEconomy(c, city, outskirts, 0.5, (text) => said.push(text), never); };
  return { c, city, said, pass };
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'front safe (#887): each back safe supports interrupted deposits, a full stack and taking it back',
    run(h) {
      const { c, city } = owner(h, 0);
      if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      for (const f of city.frontBusinesses) {
        c.dirtyCash = 10000;
        c.ownedFrontIds = [f.id];
        const node = city.sites.find(s => s.id === f.buildingId)!.nodes.raid_safe;
        h.cheatTeleport(node.x,node.z,node.baseY);
        h.press('interact');
        expect(h.sim.screens.open?.id === 'front_safe', f.id + ': open safe');
        h.screen('launder');
        h.wait(.4);
        h.screen('close');
        h.wait(1);
        expect(c.dirtyCash === 10000 && !c.frontSafes[f.id], 'no cash moved after cancellation');
        h.press('interact');
        h.screen('launder');
        h.wait(1.25);
        expect(Number(c.dirtyCash) === 0 && c.launderedTodayByFront[f.id] === 10000, f.id + ': deposited once');
        h.screen('empty');
        h.wait(1.25);
        expect(c.dirtyCash > 9500 && !c.frontSafes[f.id] && c.launderedTodayByFront[f.id] === 10000, 'taking cash preserves daily cap');
        h.screen('close');
      }
    },
  },
  {
    name: 'front safe (#535): a drop launders bit by bit, pays the full rate and says when it is done',
    run: (h) => {
      const { c, city, said, pass } = owner(h, 7300); // the last load is a part load
      expect(launderAtFront(c, city, ID, never).ok && c.dirtyCash === 0 && c.bankCash === 0, 'nothing should be clean yet');
      const need = launderSecLeft(c, ID);
      expect(need > c.dayLengthSec * 0.7 && need < c.dayLengthSec * 0.8, `$7,300 of a $10,000 day should take about three quarters of a day (${need} s)`);
      pass(need / 2);
      expect(c.bankCash > 2500 && c.bankCash < 4000, `about half should be clean halfway through (${c.bankCash})`);
      expect(said.length === 0, 'no message for every load');
      pass(need / 2 + 1);
      expect(c.bankCash === Math.round(7300 * 0.9) && !c.frontSafes[ID], `the whole drop should pay 90% (${c.bankCash})`);
      expect(said.join().split('done!').length === 2 && said[0].includes('+$6,570 Clean'), `one message at the end: ${said.join(' / ')}`);
    },
  },
  {
    name: 'front safe (#535): it stops with your day clock in the Outskirts, and each front launders its own cash',
    run: (h) => {
      const { c, city, pass } = owner(h, 2000);
      launderAtFront(c, city, ID, never);
      pass(120, true);
      expect(c.bankCash === 0 && c.frontSafes[ID].dirty === 2000, 'nothing should launder while the clock is paused');
      c.dirtyCash = 2000;
      launderAtFront(c, city, 'front_pawn', never);
      pass(launderSecLeft(c, ID) + 1);
      expect(c.bankCash === 1800 + 1700 && Object.keys(c.frontSafes).length === 0, `both fronts work at the same time (${c.bankCash})`);
    },
  },
  {
    name: 'front safe (#535): a raid takes only what is not laundered yet, and only from that front',
    run: (h) => {
      const { c, city, said, pass } = owner(h, 5000);
      launderAtFront(c, city, ID, never);
      c.dirtyCash = 3000;
      launderAtFront(c, city, 'front_pawn', never);
      pass(launderSecLeft(c, ID) / 2);
      const left = c.frontSafes[ID].dirty, bank = c.bankCash;
      expect(left > 0 && left < 5000 && bank > 0, 'part of it should be clean by now');
      const f = city.frontBusinesses.find((b) => b.id === ID)!;
      c.activeRaid = { frontId: ID, frontName: f.name, x: f.x, z: f.z, timeRemainingSec: 10, active: true };
      const pawnBefore = c.frontSafes.front_pawn.dirty;
      pass(5);
      expect(c.frontSafes[ID].dirty === left, 'a front stands still while it is raided');
      loseFrontRaid(c, (text) => said.push(text)); // the officer got the safe open (#517)
      pass(1);
      expect(!c.frontSafes[ID] && c.bankCash >= bank && c.frontSafes.front_pawn.dirty >= pawnBefore - 1000, 'the Bank and the other front should be left alone');
      expect(said.some((t) => t.includes(`$${left.toLocaleString()} from the safe`)), `it should say what was taken: ${said.join(' / ')}`);
    },
  },
  {
    name: 'front safe (#535): the counter shows the time left, but not while the front is raided',
    run: (h) => {
      const { c, city } = owner(h, 6000);
      const f = city.frontBusinesses.find((b) => b.id === ID)!;
      h.press('enter_exit');
      const safe = city.sites.find(s => s.id === f.buildingId)!.nodes.raid_safe;
      h.cheatTeleport(safe.x, safe.z, safe.baseY);
      h.use();
      h.wait(1.22);
      h.screen('close');
      h.cheatTeleport(f.x, f.z + 1);
      h.press('interact');
      const shown = () => h.sim.getSnapshot().screen?.front;
      expect(shown()?.inSafe === 6000 && shown()!.secLeft > 205 && shown()!.secLeft < 220, `it should show the time left: ${JSON.stringify(shown())}`);
      c.activeRaid = { frontId: ID, frontName: f.name, x: f.x, z: f.z, timeRemainingSec: 50, active: true };
      expect(shown()?.raided && shown()?.inSafe === 6000, `laundering is on hold: ${JSON.stringify(shown())}`);
    },
  },
  {
    name: 'front safe (#535): the money banner shows once per drop with the full amount, and never for a raid',
    run: (h) => {
      const { c, city } = owner(h, 2000);
      const shown = (sec: number) => {
        const out = new Array<number>();
        for (let t = 0; t < sec; t += 0.5) {
          const bank = c.bankCash, before = paidSoFar(c);
          tickCareerEconomy(c, city, false, 0.5, () => {}, never);
          const gain = cleanGainToShow(c.bankCash - bank, before, paidSoFar(c));
          if (gain > 0) out.push(gain);
        }
        return out.join();
      };
      launderAtFront(c, city, ID, never);
      expect(shown(launderSecLeft(c, ID) + 1) === '1800', 'a finished drop should show its $1,800 once');
      c.dirtyCash = 2000;
      launderAtFront(c, city, ID, never);
      shown(launderSecLeft(c, ID) / 2);
      const f = city.frontBusinesses.find((b) => b.id === ID)!;
      c.activeRaid = { frontId: ID, frontName: f.name, x: f.x, z: f.z, timeRemainingSec: 1, active: true };
      loseFrontRaid(c, () => {}); // the officer got the safe open (#517)
      expect(shown(3) === '' && !c.frontSafes[ID], 'losing the safe is not a payday');
    },
  },
  {
    name: 'front safe (#535): cash in a safe survives a reload without doubling, and a front that is gone gives it back',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      const { c, city, pass } = owner(h, 6000);
      launderAtFront(c, city, ID, never);
      pass(launderSecLeft(c, ID) / 2);
      const total = (s: typeof c) => s.bankCash + Math.round((s.frontSafes[ID]?.dirty ?? 0) * 0.9);
      expect(c.frontSafes[ID].dirty < 6000 && total(c) === 5400, 'half laundered');
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      expect(h.sim.career.frontSafes[ID]?.dirty === c.frontSafes[ID].dirty && total(h.sim.career) === 5400, `the reload should keep every dollar (${total(h.sim.career)})`);
      h.sim.career.frontSafes.front_gone = { dirty: 900, loadSec: 0, paid: 0 };
      const dirty = h.sim.career.dirtyCash;
      launderAtFront(Object.assign(h.sim.career, { dirtyCash: dirty + 100 }), city, ID, never); // saves
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      expect(!h.sim.career.frontSafes.front_gone && h.sim.career.dirtyCash === 900, `cash in a front that is gone comes back to you (${h.sim.career.dirtyCash})`);
      h.dispose();
    }),
  },
];

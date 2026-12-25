import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { careerDay, SECRET_STASH, stashTips } from '../sim/secretStash';

/** The rooftop and mezzanine stashes pay once per career (#476), then get small top-ups (#23). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const IDS = ['secret_rooftop_stash', 'secret_mezzanine_stash'];

function crateAt(h: AgentHarness, id: string) {
  const st = h.sim.city.secretTriggers.find((s) => s.id === id)!;
  return h.sim.items.find((i) => i.kind === 'cyber_stash' && !i.consumed && !i.holderId && Math.hypot(i.pos.x - st.x, i.pos.z - st.z) < 2);
}

/** Walk onto a stash. Returns the Dirty Cash it paid. */
function visit(h: AgentHarness, id: string): number {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const st = h.sim.city.secretTriggers.find((s) => s.id === id)!;
  const before = h.sim.career.dirtyCash;
  h.cheatTeleport(st.x, st.z, st.baseY);
  h.wait(0.2);
  return h.sim.career.dirtyCash - before;
}

/** Let work days pass one at a time, as the game does at midnight */
function passDays(h: AgentHarness, n: number): void {
  const c = h.sim.career;
  h.cheatTeleport(0, 0); // days stand still in the Outskirts
  for (let i = 0; i < n; i++) {
    c.cleanCash = 50_000;
    c.hideoutRaidAtSec = null;
    const day = careerDay(c);
    c.dayTimeSec = c.dayLengthSec - 0.01;
    h.wait(0.2);
    expect(careerDay(c) === day + 1, `the work day should move on from ${day}, not to ${careerDay(c)}`);
  }
}

const inStash = (h: AgentHarness, id: string) => h.sim.items.filter((i) => i.secretStashId === id && !i.consumed);

/** Find a stash, take its first crate and put it down for good */
function clearOut(h: AgentHarness, id: string): void {
  visit(h, id);
  h.press('slot_2');
  h.press('interact');
  const me = h.sim.getLocalAgent();
  const crate = h.sim.items.find((i) => i.kind === 'cyber_stash' && i.holderId === me.id);
  expect(crate, `${id}: the first crate should be in hand`);
  crate.consumed = true;
  crate.holderId = null;
  me.slots = me.slots.map((s) => (s === crate.id ? null : s));
}

export const secretStashScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'secret stash: pays its cash and crate once, also after reloading (#476)',
    run: () => withSavedCareer(() => {
      for (const id of IDS) {
        const first = new AgentHarness({ seed: 7 });
        const reward = first.sim.city.secretTriggers.find((s) => s.id === id)!.rewardCash;
        expect(visit(first, id) === reward, `${id}: the first visit should pay $${reward}`);
        const cash = first.sim.career.dirtyCash;
        first.press('slot_2');
        first.press('interact');
        const me = first.sim.getLocalAgent();
        expect(first.sim.items.some((i) => i.kind === 'cyber_stash' && i.holderId === me.id), `${id}: the crate should be in hand`);
        first.dispose();

        const second = new AgentHarness({ seed: 7 });
        expect(second.sim.career.dirtyCash === cash, `${id}: the reward should be saved: $${second.sim.career.dirtyCash}, not $${cash}`);
        expect(!crateAt(second, id), `${id}: the crate came back after a reload`);
        expect(visit(second, id) === 0, `${id}: paid again after a reload`);
        second.dispose();
      }
    }),
  },
  {
    name: 'secret stash: a crate left behind is still there after reloading (#476)',
    run: () => withSavedCareer(() => {
      const first = new AgentHarness({ seed: 7 });
      visit(first, IDS[0]);
      first.dispose();
      const second = new AgentHarness({ seed: 7 });
      expect(crateAt(second, IDS[0]), 'a crate nobody took should still be on the roof');
      expect(crateAt(second, IDS[1]), 'the other stash should be untouched');
      second.dispose();
    }),
  },
  {
    name: 'secret stash: an emptied stash gets a small drop three days later, the same one after reloading (#23)',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ seed: 7 });
      const [roof] = IDS;
      expect(h.sim.stashWaiting(roof), 'an unfound stash should glow');
      clearOut(h, roof);
      expect(!h.sim.stashWaiting(roof), 'an emptied stash should stop glowing');
      passDays(h, SECRET_STASH.restockDays - 1);
      expect(inStash(h, roof).length === 0, 'the drop came too early');
      passDays(h, 1);
      const [drop, ...more] = inStash(h, roof);
      expect(drop && !more.length && h.sim.stashWaiting(roof), 'one drop should be waiting, with the ring lit');
      const cashOk = drop.kind === 'cash_dirty' && drop.value >= SECRET_STASH.cashMin && drop.value <= SECRET_STASH.cashMax;
      expect(cashOk || drop.kind === 'lab_sample', `the drop should be small: ${drop.kind} $${drop.value}`);
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('Fresh drop')), 'a text should say so');
      expect(stashTips(h.sim.career, h.sim.city).some((t) => t.point), 'the Journal should point to a stash you know');
      passDays(h, 2);
      expect(inStash(h, roof).length === 1, 'drops should not pile up');
      h.dispose();

      const again = new AgentHarness({ seed: 8 });
      const [same] = inStash(again, roof);
      expect(same && same.kind === drop.kind && same.value === drop.value, `reloading changed the drop: ${same?.kind} $${same?.value}`);
      const wallet = again.sim.career.dirtyCash;
      expect(visit(again, roof) === 0 && again.sim.career.dirtyCash === wallet, 'the first-find reward should not come back');
      again.press('slot_2');
      again.press('interact');
      expect(same.holderId === again.sim.getLocalAgent().id, 'the drop should be in hand');
      expect(!again.sim.stashWaiting(roof), 'taking the drop should empty the stash');
      again.dispose();
      const last = new AgentHarness({ seed: 8 });
      expect(inStash(last, roof).length === 0, 'the drop came back after a reload');
      last.dispose();
    }),
  },
  {
    name: 'secret stash: a drop the Journal points to is there even when a resumed session left it out (#23)',
    run: (h) => {
      const c = h.sim.career, [roof] = IDS;
      c.paidSecretIds = [roof];
      c.takenSecretCrateIds = [roof];
      c.secretEmptied = { [roof]: careerDay(c) - SECRET_STASH.restockDays };
      h.sim.items = h.sim.items.filter((i) => i.secretStashId !== roof); // the first crate, long gone
      h.wait(0.1);
      const [drop] = inStash(h, roof);
      expect(drop && stashTips(c, h.sim.city).some((t) => t.point), 'a due drop should be waiting');
      // what resuming a session does: only what it saved comes back, without a stash you have been to
      h.sim.items = h.sim.items.filter((i) => i !== drop);
      h.wait(0.1);
      const back = inStash(h, roof);
      expect(back.length === 1 && back[0].kind === drop.kind && back[0].value === drop.value && h.sim.stashWaiting(roof), 'the same drop should be back, with the ring lit');
      visit(h, roof);
      h.press('slot_2');
      h.press('interact');
      h.wait(1);
      expect(inStash(h, roof).length === 0 && !h.sim.stashWaiting(roof), 'once taken it is gone');
    },
  },
  {
    name: 'secret stash: cash from a stash that joins the bundle in your hands empties it too (#23)',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ seed: 7 });
      const c = h.sim.career;
      c.paidSecretIds = [...IDS];
      c.takenSecretCrateIds = [...IDS];
      // whichever day gives this stash cash rather than a sample case
      let drop: ReturnType<typeof inStash>[number] | undefined;
      for (let day = -40; day < -3 && drop?.kind !== 'cash_dirty'; day++) {
        h.sim.items = h.sim.items.filter((i) => i.secretStashId !== IDS[0]);
        c.secretEmptied = { [IDS[0]]: day };
        passDays(h, 1);
        [drop] = inStash(h, IDS[0]);
      }
      expect(drop?.kind === 'cash_dirty', 'no day gave cash');
      h.press('slot_2');
      const held = h.cheatGiveItem('cash_dirty');
      const bundle = h.sim.items.find((i) => i.id === held)!;
      const before = bundle.value;
      visit(h, IDS[0]);
      h.press('interact');
      expect(bundle.value === before + drop.value, `the bundle should grow by $${drop.value}: $${before} to $${bundle.value}`);
      expect(!h.sim.stashWaiting(IDS[0]) && c.secretEmptied?.[IDS[0]] === careerDay(c), 'the stash should be empty from today');
      h.dispose();
    }),
  },
  {
    name: 'secret stash: tips arrive by text, and only for a roof you can reach (#23)',
    run: (h) => {
      const { sim } = h;
      const ids = () => stashTips(sim.career, sim.city).map((t) => t.id);
      expect(ids().length === 0, 'no tips on the first day');
      passDays(h, 1);
      expect(ids().join() === IDS[0], `day 2 should bring the rooftop tip: ${ids()}`);
      expect(sim.sandbox.eventLog.some((e) => e.text.includes('Scrapyard garage')), 'the tip should be texted');
      expect(!stashTips(sim.career, sim.city)[0].point, 'a tip should not hand you the spot');
      passDays(h, 2);
      const ramp = sim.city.ramps.find((r) => r.id === 'ramp_plaza')!;
      const roof = sim.city.secretTriggers.find((s) => s.id === IDS[1])!.baseY;
      const { topY } = ramp;
      ramp.topY = roof - 0.5;
      expect(!ids().includes(IDS[1]), 'no tip for a roof the ramp cannot reach');
      ramp.topY = roof + 0.1;
      expect(ids().includes(IDS[1]), 'day 4 should bring the mezzanine tip once the ramp is high enough');
      ramp.topY = topY;
      visit(h, IDS[0]);
      expect(!ids().includes(IDS[0]), 'a found stash needs no tip');
    },
  },
  {
    name: 'secret stash: the rooftop stash can be reached on foot from the street (#23)',
    run: (h) => {
      const { city } = h.sim;
      const me = h.sim.getLocalAgent();
      const st = city.secretTriggers.find((s) => s.id === IDS[0])!;
      const [up1, up2] = ['ramp_garage_1', 'ramp_garage_2'].map((id) => city.ramps.find((r) => r.id === id)!);
      /** A spot on a ramp's middle line, this far past its foot (negative) or its top (positive) */
      const along = (r: typeof up1, past: number) => {
        const d = Math.sign(past) * (r.length / 2) + past;
        return { x: r.x + r.dirX * d, z: r.z + r.dirZ * d };
      };
      const start = along(up1, -4);
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.cheatTeleport(start.x, start.z);
      const deck = (id: string) => city.decks.find((d) => d.id === id)!;
      const west = deck('garage_d2_west');
      const end = deck('garage_d2_ne');
      const bridge = city.bridges.find((b) => b.toSurfaceId === 'bldg_scrapyard_annex')!;
      const top = along(up2, 3);
      for (const p of [along(up1, 3), along(up2, -3), top, { x: west.x, z: top.z }, { x: west.x, z: bridge.z }, { x: end.x, z: bridge.z }, bridge, { x: st.x, z: bridge.z }, st]) {
        for (let i = 0; i < 300 && Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 0.8; i++) {
          me.yaw = Math.atan2(p.x - me.pos.x, p.z - me.pos.z);
          h.hold({ throttle: 1 }, 0.1);
        }
      }
      expect(h.sim.career.paidSecretIds?.includes(IDS[0]), `the tip's route should lead there: stopped at ${JSON.stringify(me.pos)}, the stash is ${st.baseY} m up`);
    },
  },
];

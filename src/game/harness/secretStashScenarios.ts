import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** The rooftop and mezzanine stashes pay once per career (#476). Discovered and run by scenarios.ts. */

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
];

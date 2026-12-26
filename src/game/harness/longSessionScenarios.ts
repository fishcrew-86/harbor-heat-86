import { createItem } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';

/** Playing for hours: what is used up has to go, and nothing else */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const longSessionScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'long session: used-up items leave the world, while what you hold, dropped or loaded stays',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      const drop = (kind: string) => {
        const item = createItem(kind, { ...me.pos });
        sim.items.push(item);
        return item;
      };
      h.press('enter_exit');
      const bay = h.resolveTarget('bay_6')!; // an empty apron, away from your car
      h.cheatTeleport(bay.x, bay.z);
      h.wait(12);
      const before = sim.items.length;
      const bundle = drop('cash_dirty');
      bundle.value = 100;
      h.press('interact');
      expect(me.slots.includes(bundle.id), 'the first wallet should be in your hands');
      for (let i = 0; i < 30; i++) {
        drop('cash_dirty').value = 100;
        h.press('interact');
      }
      expect(bundle.value === 3100, `31 wallets of $100 make one bundle, not $${bundle.value}`);
      const left = drop('cyber_stash');
      const loaded = drop('lab_sample');
      const car = sim.vehicles.find((v) => v.isPersonalOwned)!;
      loaded.inVehicleTrunkId = car.id;
      car.trunkSlots.push(loaded.id);
      h.wait(12);
      expect(sim.items.length === before + 3, `30 picked-up wallets should be gone: ${sim.items.length} items, ${before + 3} expected`);
      expect(me.slots.includes(bundle.id) && bundle.value === 3100, 'the money in your hands should stay');
      for (const item of [bundle, left, loaded]) expect(sim.items.includes(item) && !item.consumed, `the ${item.label} should still be there`);
      expect(car.trunkSlots.includes(loaded.id), 'the trunk should keep its load');
    },
  },
];

import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { equippedTools, migrateCareerSave } from '../modes/economy';
import type { AgentHarness } from './agentHarness';
import { deliverFixture } from './storeFixture';

/** Robbing the Harbor Gem Exchange (#558) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const storeHeistScenarios = [
  {
    name: 'jewelry robbery (#558): the mask takes no belt slot, so drill, jammer and wire cutters fit beside it',
    run: (h: AgentHarness) => {
      const c = h.sim.career, me = h.sim.getLocalAgent();
      c.dirtyCash = 50_000;
      me.utilityBelt.lockpick = false;
      for (const tool of ['drill', 'jammer', 'cutters']) deliverFixture(h.sim, tool);
      expect(me.utilityBelt.mask && equippedTools(me.utilityBelt).join() === 'jammer,drill,cutters', `belt: ${equippedTools(me.utilityBelt)}`);
      expect(c.dirtyCash === 50_000 - 5500 - 3800 - UTILITY_TOOL_SHOP.cutters.costDirty, `paid: ${50_000 - c.dirtyCash}`);
      deliverFixture(h.sim, 'keycard');
      expect(!me.utilityBelt.keycard, 'a fourth tool still needs a Tool Locker');
      me.utilityBelt.mask = false;
      deliverFixture(h.sim, 'mask');
      expect(me.utilityBelt.mask, 'a full belt should not stop you buying a mask');
    },
  },
  {
    name: 'jewelry robbery (#558): old saves load without cutters, and a mask in the locker goes back on you',
    run: () => {
      const old = migrateCareerSave({
        utilityBelt: { mask: false, lockpick: true, keycard: true, jammer: true, drill: false, rod: false },
        storedGear: [{ tool: 'mask' }, { tool: 'drill' }],
      });
      expect(old.utilityBelt.mask && old.utilityBelt.cutters === false, 'the mask should be on you, and no cutters');
      expect(equippedTools(old.utilityBelt).length === 3, 'all three tools should stay on the belt');
      expect(old.storedGear.length === 1 && 'tool' in old.storedGear[0] && old.storedGear[0].tool === 'drill', 'the drill should stay in the locker');
    },
  },
];

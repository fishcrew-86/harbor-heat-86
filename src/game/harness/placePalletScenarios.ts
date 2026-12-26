import { saveCareerToStorage } from '../modes/economy';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Job cargo isn't furniture. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const placePalletScenarios: { name: string; run: () => void }[] = [
  {
    name: 'freight: a job\'s pallet can\'t be set out as furniture with [B], so a reload never leaves a second one at home',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 4 });
      h.press('enter_exit');
      expect(h.sim.hideoutAcceptFreightJob(0), 'should take the job');
      const me = h.sim.getLocalAgent();
      const pallet = h.sim.items.find((i) => i.freightJobId)!;
      h.cheatTeleport(pallet.pos.x, pallet.pos.z);
      h.press('interact');
      expect(pallet.holderId === me.id, `should pick the pallet up: ${h.observe().prompt}`);
      me.activeSlot = me.slots.indexOf(pallet.id);
      const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
      h.cheatTeleport(home.x, home.z, home.baseY);
      if (h.sim.hideoutTogglePlacementMode()) h.sim.hideoutConfirmPlacement();
      expect(h.observe().events.some((e) => e.includes('job')), 'nothing says why the pallet can\'t be placed');
      expect(pallet.holderId === me.id, 'the pallet should still be in your hands');

      h = new AgentHarness({ seed: 5 });
      const pallets = h.sim.items.filter((i) => i.kind === 'freight_pallet' && !i.consumed);
      expect(pallets.length === 1 && pallets[0].freightJobId, `one pallet belongs to the job, found ${pallets.length} (${pallets.filter((p) => !p.freightJobId).length} of them without a job)`);
      h.sim.cancelJob('freight');
      expect(!new AgentHarness({ seed: 6 }).sim.items.some((i) => i.kind === 'freight_pallet' && !i.consumed), 'a pallet stayed behind after the job was cancelled');
    }),
  },
  {
    name: 'freight: a pallet an older save kept as furniture is cleared away, and the job\'s own pallet stays',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 4 });
      expect(h.sim.hideoutAcceptFreightJob(0), 'should take the job');
      const c = h.sim.career;
      const [desk] = c.placedHideoutItems;
      c.placedHideoutItems.push({ ...desk, id: 'old_pallet', kind: 'freight_pallet', value: 4500 });
      c.placeableInventory.push({ id: 'moved_pallet', kind: 'freight_pallet', value: 4500 });
      saveCareerToStorage(c);
      h = new AgentHarness({ seed: 5 });
      const pallets = h.sim.items.filter((i) => i.kind === 'freight_pallet' && !i.consumed);
      expect(pallets.length === 1 && pallets[0].freightJobId, `only the job's pallet should be left, found ${pallets.length}`);
      expect(!h.sim.career.placeableInventory.some((i) => i.kind === 'freight_pallet'), 'a pallet is still in the inventory');
      expect(h.sim.career.placedHideoutItems.some((p) => p.kind === desk.kind), 'the rest of the furniture should stay');
    }),
  },
];

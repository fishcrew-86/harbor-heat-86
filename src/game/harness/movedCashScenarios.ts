import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';

/** Dirty Cash left on the old Hideout's floor moves with you and says what it is worth. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function goHome(h: AgentHarness): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  h.wait(0.2);
}

export const movedCashScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'moved cash: $700 packed off the old floor is still called $700 in the new home',
    run: (h) => {
      const { sim } = h, c = sim.career, me = sim.getLocalAgent();
      goHome(h);
      const wallet = createItem('cash_dirty', me.pos);
      wallet.value = 700;
      wallet.label = '$700 Dirty Cash';
      sim.items.push(wallet);
      expect(giveItemToAgent(me, wallet), 'a hand should be free');
      me.activeSlot = me.slots.indexOf(wallet.id);
      h.press('drop');
      h.wait(1.5);

      const home = sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      const pad = getHideoutKeypadWorldPos(home);
      c.cleanCash = 500000;
      h.cheatTeleport(pad.x, pad.z, home.baseY);
      h.wait(0.2);
      h.use();
      const box = sim.items.find((i) => i.kind === 'moving_box' && !i.consumed)!;
      h.cheatTeleport(box.pos.x, box.pos.z, box.pos.y);
      h.press('interact');
      goHome(h);
      h.press('interact');

      const packed = c.placeableInventory.find((i) => i.kind === 'cash_dirty');
      expect(packed && sim.hideoutStartPlacementFromInventory(packed.id), 'the cash should be unpacked');
      let placed = false;
      for (let turn = 0; turn < 16 && !placed; turn++) {
        me.yaw = (turn * Math.PI) / 8;
        placed = sim.hideoutConfirmPlacement();
      }
      const bundle = sim.items.find((i) => i.kind === 'cash_dirty' && i.placedHideoutItemId && !i.consumed);
      expect(placed && bundle, 'the cash should be on the floor');
      h.cheatTeleport(bundle.pos.x, bundle.pos.z, home.baseY);
      h.press('interact');
      expect(bundle.holderId === me.id && bundle.value === 700, 'the $700 should be back in hand');
      const said = h.observe().events.find((e) => e.includes('Picked up'));
      expect(said?.includes('$700 Dirty Cash'), `$700 was announced as: ${said}`);
    },
  },
];

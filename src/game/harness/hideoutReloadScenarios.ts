import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Things put down in the Hideout come back once after a reload (#477). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** On foot in the middle of the active Hideout */
function atHome(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  h.wait(0.2);
  return h.sim.getLocalAgent();
}

function holdCash(h: AgentHarness, value: number): void {
  const me = h.sim.getLocalAgent();
  const wallet = createItem('cash_dirty', me.pos);
  wallet.value = value;
  h.sim.items.push(wallet);
  expect(giveItemToAgent(me, wallet), 'a hand should be free for the cash');
  me.activeSlot = me.slots.indexOf(wallet.id);
}

const looseCash = (h: AgentHarness) => h.sim.items.filter((i) => i.kind === 'cash_dirty' && !i.consumed && !i.holderId);
const total = (h: AgentHarness) => looseCash(h).reduce((sum, i) => sum + i.value, 0);

function standBy(h: AgentHarness, pos: { x: number; y: number; z: number }): void {
  h.cheatTeleport(pos.x, pos.z, pos.y);
  h.wait(0.1);
}

export const hideoutReloadScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'hideout reload: merging dirty cash at home never duplicates it (#477)',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      atHome(h);
      holdCash(h, 30);
      h.press('drop');
      h.wait(1.5);
      holdCash(h, 120);
      for (let round = 1; round <= 3; round++) {
        const loose = looseCash(h);
        expect(loose.length === 1, `round ${round}: ${loose.length} bundles on the floor`);
        standBy(h, loose[0].pos);
        h.press('interact');
        expect(looseCash(h).length === 0, `round ${round}: the bundle should be picked up`);
        h.press('drop');
        h.wait(1.5);
        expect(total(h) === 150, `round ${round}: $${total(h)} on the floor before reloading`);
        h.dispose();
        h = new AgentHarness({ seed: 7 });
        atHome(h);
        expect(total(h) === 150, `round ${round}: $150 became $${total(h)} after a reload`);
        // split it again, so the next round merges
        holdCash(h, 0);
      }
      h.dispose();
    }),
  },
  {
    name: 'hideout reload: a Moving Box set down at home leaves no copy behind (#477)',
    run: () => withSavedCareer(() => {
      const first = new AgentHarness({ seed: 7 });
      const career = first.sim.career;
      const home = career.activeHideoutId!;
      career.moving = [{ kind: 'moving_box', origin: home, furniture: [], hidden: [], gear: [], cash: 0 }];
      const me = atHome(first);
      const box = createItem('moving_box', me.pos);
      box.movingOwner = me.id;
      box.movingOrigin = home;
      first.sim.items.push(box);
      expect(giveItemToAgent(me, box), 'a hand should be free for the box');
      me.activeSlot = me.slots.indexOf(box.id);
      first.press('drop');
      first.wait(1.5);
      standBy(first, box.pos);
      first.press('slot_2');
      first.press('interact');
      expect(box.holderId === me.id, 'the box should be back in hand');
      first.press('interact');
      expect(!first.sim.career.moving?.length, 'the box should be unpacked');
      first.dispose();

      const second = new AgentHarness({ seed: 7 });
      const ghosts = second.sim.items.filter((i) => i.kind === 'moving_box' && !i.consumed);
      expect(ghosts.length === 0, `${ghosts.length} empty Moving Box left after a reload`);
      second.dispose();
    }),
  },
];

import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import { LITTER_BAG } from '../data/litterConfig';
import type { ItemEntity } from '../data/types';
import { streetLayout } from '../data/streetLayout';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Litter you scooped is still in the bag after you left it at home. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const bags = (h: AgentHarness): ItemEntity[] => h.sim.items.filter((i) => i.kind === 'garbage_bag' && !i.consumed);

/** Take a bag at City Hall and fill it off the street */
function fillBag(h: AgentHarness): void {
  const desk = h.sim.city.freightNodes.find((n) => n.kind === 'community_service')!;
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.cheatTeleport(desk.x, desk.z, desk.baseY);
  h.press('interact');
  const me = h.sim.getLocalAgent();
  const bag = bags(h)[0];
  expect(bag && me.slots.includes(bag.id), `City Hall should hand out a bag: ${h.observe().events}`);
  me.activeSlot = me.slots.indexOf(bag.id);
  for (const litter of streetLayout(h.sim.city).props.filter((p) => p.asset === 'litter')) {
    if (bag.trashCount === LITTER_BAG) break;
    h.cheatTeleport(litter.x, litter.z);
    if (h.observe().prompt?.includes('Scoop litter')) h.press('interact');
  }
  expect(bag.trashCount === LITTER_BAG, `should have filled the bag, got ${bag.trashCount}`);
}

function goHome(h: AgentHarness): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
}

function cashIn(h: AgentHarness, bag: ItemEntity): number {
  const me = h.sim.getLocalAgent();
  h.cheatTeleport(bag.pos.x, bag.pos.z, me.pos.y);
  h.press('interact');
  expect(me.slots.includes(bag.id), `could not pick the bag up: ${h.observe().prompt}`);
  me.activeSlot = me.slots.indexOf(bag.id);
  const desk = h.sim.city.freightNodes.find((n) => n.kind === 'community_service')!;
  const before = h.sim.career.cleanCash;
  h.cheatTeleport(desk.x, desk.z, desk.baseY);
  h.press('interact');
  return h.sim.career.cleanCash - before;
}

export const savedBagScenarios: { name: string; run: () => void }[] = [
  {
    name: 'litter bag: a full bag put down at home is still full after a reload, and pays once',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 4 });
      fillBag(h);
      goHome(h);
      h.press('drop');
      h.wait(1.5);
      expect(h.sim.career.placedHideoutItems.some((p) => p.kind === 'garbage_bag'), 'the bag should be saved at home');

      h = new AgentHarness({ seed: 5 });
      goHome(h);
      const [bag, ...rest] = bags(h);
      expect(bag && !rest.length, `one bag should be waiting, got ${bags(h).length}`);
      expect(bag.trashCount === LITTER_BAG && bag.label.includes('10/10'), `the bag came back as "${bag.label}" with ${bag.trashCount}`);
      expect(cashIn(h, bag) === 600, 'a full bag should pay $600');
      expect(!bags(new AgentHarness({ seed: 6 })).length, 'the bag came back after it was paid for');
    }),
  },
  {
    name: 'litter bag: a full bag set out with [B] or packed for Moving Day stays full',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 4 });
      fillBag(h);
      goHome(h);
      expect(h.sim.hideoutTogglePlacementMode() && h.sim.hideoutConfirmPlacement(), `could not place the bag: ${h.observe().events}`);
      h = new AgentHarness({ seed: 5 });
      expect(bags(h)[0]?.trashCount === LITTER_BAG, `placed with [B], the bag came back with ${bags(h)[0]?.trashCount}/5`);

      const unit = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      const keypad = getHideoutKeypadWorldPos(unit);
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.sim.career.cleanCash = 60_000;
      h.cheatTeleport(keypad.x, keypad.z, unit.baseY);
      h.use();
      expect(h.sim.career.activeHideoutId === unit.id, 'should have moved');
      h = new AgentHarness({ seed: 6 });
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const box = h.sim.items.find((i) => i.movingOwner === me.id)!;
      h.cheatTeleport(box.pos.x, box.pos.z, box.pos.y);
      h.press('interact');
      me.activeSlot = me.slots.indexOf(box.id);
      goHome(h);
      h.press('interact');
      const packed = h.sim.career.placeableInventory.find((i) => i.kind === 'garbage_bag');
      expect(packed, 'the bag should be in the inventory after unpacking');
      me.slots = [null, null, null];
      expect(h.sim.hideoutStartPlacementFromInventory(packed.id) && h.sim.hideoutConfirmPlacement(), 'could not set the bag out in the new home');
      expect(bags(h)[0]?.trashCount === LITTER_BAG, `after the move the bag holds ${bags(h)[0]?.trashCount}/5`);
    }),
  },
];

import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { createItem } from '../sim/itemSystem';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Cargo that comes back out of the garage never gets mixed up with new items. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Stand at the starter hideout's Key Rack, placing the free one first */
function atKeyRack(h: AgentHarness): void {
  const { sim } = h;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  const home = sim.city.buildings.find((b) => b.id === sim.career.activeHideoutId)!;
  const slot = getHideoutPlacementSlots(home).find((s) => s.id === 'floor_3')!;
  h.cheatTeleport(home.x, home.z, home.baseY, 0);
  h.cheatTeleport(slot.x, slot.z - 2.2, home.baseY, 0);
  if (!sim.rackStatus().placed) {
    expect(sim.hideoutStartPlacementFromInventory('keys') && sim.hideoutConfirmPlacement(), 'should place the Key Rack');
  }
  expect(sim.rackStatus().near, 'should be at the Key Rack');
}

export const storedCargoScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'stored cargo: a bag kept in a garaged car over a reload is not mistaken for new freight',
    run: () => withSavedCareer(() => {
      const first = new AgentHarness({ roomId: 'stored-cargo' });
      const car = first.sim.getLocalVehicle()!;
      atKeyRack(first);
      const bag = createItem('garbage_bag', { ...car.pos });
      bag.trashCount = 4;
      bag.inVehicleTrunkId = car.id;
      car.trunkSlots.push(bag.id);
      first.sim.items.push(bag);
      first.sim.rackAction(car.id);
      expect(first.sim.career.storedRoadCars[car.id]?.length === 1, 'the bag should be stored with the car');
      first.dispose();

      const h = new AgentHarness({ roomId: 'stored-cargo' });
      const { sim } = h;
      atKeyRack(h);
      // Item ids start again at 1 on every page load, so a stored id can be one this session has yet to reach.
      const reached = Number(createItem('garbage_bag', { ...car.pos }).id.replace('item_', ''));
      sim.career.storedRoadCars[car.id][0].id = `item_${reached + 1}`;
      sim.rackAction(car.id);
      const back = sim.items.find((i) => i.inVehicleTrunkId === car.id)!;
      expect(back?.kind === 'garbage_bag' && back.trashCount === 4, 'the bag should come back with its litter');

      h.menu('freight:0');
      const pallet = sim.items.find((i) => i.freightJobId)!;
      h.cheatTeleport(pallet.pos.x + 0.8, pallet.pos.z);
      h.press('interact');
      const hands = h.observe().player.hands.join(', ');
      expect(/pallet/i.test(hands), `should be holding the pallet that was picked up, not: ${hands}`);
      expect(new Set(sim.items.map((i) => i.id)).size === sim.items.length, 'every item should have its own id');
      h.dispose();
    }),
  },
];

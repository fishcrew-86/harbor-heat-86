import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import type { ItemKind } from '../data/types';
import type { AgentHarness } from './agentHarness';
import { leaveCell } from './leaveCell';

/** The Key Rack after an arrest: the car you were in is at the precinct, the other one hangs at home. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'key rack: with your car in the impound lot and no money, you can still take the truck you stored',
    run: (h) => {
      const { sim } = h, c = sim.career, me = sim.getLocalAgent();
      const sedan = sim.getLocalVehicle()!;
      const truck = sim.vehicles.find((v) => v.id === 'spawn_freight_truck')!;
      h.press('enter_exit');
      const home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      const { x, y, z } = getHideoutPlacementSlots(home)[0];
      c.placedHideoutItems.push({ id: 't_rack', kind: 'key_rack' as ItemKind, value: 0, hideoutId: home.id, x, y, z, yaw: 0 });
      h.cheatCash(5000, 0);
      h.cheatStation('key_rack');
      h.screen('key', truck.id);
      expect(!sim.vehicles.includes(truck), `the truck should be stored: ${h.observe().events.at(-1)}`);
      h.screen('close');

      // with the sedan's key in hand the rack still says to hang it first
      h.cheatStation('key_rack');
      h.screen('key', truck.id);
      expect(!sim.vehicles.includes(truck) && h.observe().events.at(-1)?.includes('Hang your current key'), 'one key at a time');
      h.screen('close');

      // caught at the wheel of the sedan
      me.vehicleId = sedan.id;
      sedan.driverId = me.id;
      (sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(me);
      expect(sedan.impounded && c.roadKey === sedan.id, 'the sedan should be at the precinct');
      leaveCell(h);
      h.cheatCash(0, 0);
      c.bankCash = 0;

      h.cheatStation('key_rack');
      h.use();
      expect(sim.vehicles.includes(truck) && c.roadKey === truck.id, `[E] should bring the truck out: ${h.observe().events.at(-1)}`);
      expect(sedan.impounded && c.impoundedVehicleIds.includes(sedan.id), 'the sedan stays impounded');
    },
  },
];

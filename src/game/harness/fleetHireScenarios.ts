import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import type { ItemKind } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** Hiring AI vans one by one, with cars coming and going in between. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'fleet: a van hired after you put a car away is a van of its own, and earns',
    run: (h) => {
      const { sim } = h, c = sim.career;
      if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      const spots = getHideoutPlacementSlots(home);
      (['fleet_screen', 'key_rack'] as ItemKind[]).forEach((kind, i) => {
        const { x, y, z } = spots[i];
        c.placedHideoutItems.push({ id: `t_${kind}`, kind, value: 0, hideoutId: home.id, x, y, z, yaw: 0 });
      });
      c.realEstateTier = 2; // room for three vans
      h.cheatCash(50000, 0);

      h.cheatStation('fleet_screen');
      h.screen('hire');
      h.cheatStation('key_rack');
      h.screen('key', c.roadKey!);
      expect(c.roadKey === null, `the sedan should be put away: ${h.observe().events.at(-1)}`);
      h.cheatStation('fleet_screen');
      h.screen('hire');
      expect(c.aiFleetCount === 2, `two vans should be hired: ${h.observe().events.at(-1)}`);

      const [first, second] = sim.fleetRuns;
      expect(first.van.id !== second.van.id, `both vans are ${first.van.id}`);
      expect(sim.agents.filter((a) => a.id === second.driver.id).length === 1, 'each van needs its own driver');

      const stand = sim.city.freightNodes.find((n) => n.id === 'taxi_credit')!;
      h.cheatTeleport(stand.x, stand.z, stand.baseY);
      h.wait(60);
      expect(first.contract.earnings > 0 && second.contract.earnings > 0, `both should earn: ${first.contract.earnings} and ${second.contract.earnings}`);
    },
  },
];

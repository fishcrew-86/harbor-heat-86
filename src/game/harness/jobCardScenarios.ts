import { cardShowsSmuggleRun } from '../sim/jobCard';
import type { AgentHarness } from './agentHarness';

/** Two jobs at once: the objective card and the waypoint are about the same one. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'job card: freight taken during a smuggling run shows the freight job, until you pin the run again',
    run: (h) => {
      const { sim } = h, c = sim.career;
      const onRun = (airborne = false) => cardShowsSmuggleRun(sim.city, c, airborne);
      if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const site = (id: string) => sim.city.sites.find((s) => s.id === id)!;
      const { office } = site('private_hangar_2').nodes;
      h.cheatTeleport(office.x, office.z, office.baseY);
      expect(!onRun(), 'no run yet');
      h.press('interact');
      expect(c.activeSmuggleRun && onRun(), `the run should start: ${h.observe().events.at(-1)}`);

      h.menu('freight:0');
      expect(c.activeFreightJob && c.pinnedWaypoint?.label.startsWith('PICKUP'), 'the waypoint should lead to the depot');
      expect(!onRun(), 'the card should be about the freight job the arrow points to');
      expect(onRun(true), 'in the air it keeps telling the pilot how to drop a crate');

      const pallet = sim.items.find((i) => i.freightJobId === c.activeFreightJob!.id)!;
      h.cheatTeleport(pallet.pos.x + 1, pallet.pos.z, pallet.pos.y);
      h.press('interact');
      expect(c.activeFreightJob?.pickedUp && !onRun(), 'with the clock running the card should show the load');

      const { drop } = site(c.activeSmuggleRun!.dropSiteId).nodes;
      sim.setPinnedWaypoint({ label: c.activeSmuggleRun!.dropName, x: drop.x, z: drop.z });
      expect(onRun(), 'pinning the run brings its card back');
      sim.cancelJob('freight');
      sim.setPinnedWaypoint(null);
      expect(onRun(), 'with only the run left the card shows it');
    },
  },
];

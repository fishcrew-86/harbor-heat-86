import { cardShowsSmuggleRun, freightPin } from '../sim/jobCard';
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
      const strip = sim.city.roads.find((r) => r.id === 'public_airstrip')!;
      sim.setPinnedWaypoint({ label: 'AIRSTRIP ESCROW: $4,800', x: strip.x, z: strip.z });
      expect(onRun(), 'AIRSTRIP ESCROW pin also brings the smuggling card back');

      // flying: the arrow turns to the island with the card, and back to the load once the run is over
      const plane = sim.vehicles.find((v) => v.archetype === 'plane')!;
      const fly = () => {
        const me = sim.getLocalAgent();
        plane.pos.y += 60;
        plane.grounded = false;
        plane.speed = 40;
        plane.driverId = me.id;
        me.vehicleId = plane.id;
        h.wait(0.1);
      };
      const own = { label: 'MY PIN', x: office.x, z: office.z };
      sim.setPinnedWaypoint(own);
      fly();
      expect(c.pinnedWaypoint?.label === 'MY PIN', 'a pin of your own stays');
      sim.setPinnedWaypoint(freightPin(sim.city, c));
      expect(c.pinnedWaypoint?.label.startsWith('DELIVER'), 'back on the load');
      fly();
      expect(c.pinnedWaypoint?.label.startsWith('AIR DROP') && onRun(true) && onRun(), `in the air the arrow should lead to the island, not to ${c.pinnedWaypoint?.label}`);
      sim.cancelJob('smuggle');
      expect(c.pinnedWaypoint?.label.startsWith('DELIVER'), `with the run over it should lead to the load again, not to ${c.pinnedWaypoint?.label}`);
      sim.cancelJob('freight');
      c.activeSmuggleRun = { dropSiteId: 'smuggle_drop_cay', dropName: 'island', crates: 2, delivered: 0, payPerCrate: 1 };
      sim.setPinnedWaypoint(null);
      expect(onRun(), 'with only the run left the card shows it');
    },
  },
];

import { getHideoutListing, getHideoutPlacementSlots, hideoutBackYaw, hideoutLocalToWorld } from '../data/hideoutCatalog';
import type { AgentHarness } from './agentHarness';

/** The Item Bench and the safe in a hideout are solid. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const hideoutFixturesScenarios: { name: string; run: (h: AgentHarness) => void }[] = [{
  name: 'hideouts: you walk up to the Item Bench and the safe in every hideout, not into them',
  run: (h) => {
    if (h.sim.getLocalVehicle()) h.press('enter_exit');
    const me = h.sim.getLocalAgent();
    const wrong: string[] = [];
    const homes = h.sim.city.buildings.filter((b) => getHideoutListing(b));
    expect(homes.length > 20, `only ${homes.length} hideouts`);
    for (const b of homes) {
      const side = b.interior!.doorSide;
      const alongZ = side === 'north' || side === 'south';
      const hw = (alongZ ? b.width : b.depth) / 2;
      const hd = (alongZ ? b.depth : b.width) / 2;
      const kind = getHideoutListing(b)!.storageKind;
      const bench = getHideoutPlacementSlots(b).find((s) => s.id === 'bench_2')!;
      const goals = [{ what: 'bench', x: bench.x, z: bench.z, from: hideoutLocalToWorld(b, hw - 5, 0, 0.8), gap: 1.1 }];
      if (kind !== 'hidden_room') {
        const lx = kind === 'wall_safe' ? -hw + 2.5 : -hw + 3.4;
        const safe = hideoutLocalToWorld(b, lx, 0, hd - (kind === 'wall_safe' ? 1.05 : 1.25));
        goals.push({ what: 'safe', x: safe.x, z: safe.z, from: hideoutLocalToWorld(b, lx, 0, hd - 4), gap: 0.8 });
      }
      for (const g of goals) {
        h.cheatTeleport(g.from.x, g.from.z, b.baseY);
        me.yaw = Math.atan2(g.x - g.from.x, g.z - g.from.z);
        h.hold({ throttle: 1 }, 1.5);
        const left = Math.hypot(g.x - me.pos.x, g.z - me.pos.z);
        if (left < g.gap) wrong.push(`${b.id}: walked into the ${g.what}`);
        else if (left > g.gap + 0.4) wrong.push(`${b.id}: stopped ${left.toFixed(1)} m from the ${g.what}`);
      }
      // left standing in the middle of the bench (an old save): put back in the room, able to leave
      h.cheatTeleport(bench.x, bench.z, b.baseY, hideoutBackYaw(side) - Math.PI / 2);
      h.hold({ throttle: 1 }, 1);
      if (me.insideBuildingId !== b.id || Math.hypot(bench.x - me.pos.x, bench.z - me.pos.z) < 2) wrong.push(`${b.id}: stuck in the bench`);
    }
    expect(!wrong.length, wrong.slice(0, 10).join('; '));
  },
}];

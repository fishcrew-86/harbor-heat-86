import { DEAD_DROPS } from '../data/placements';
import { resolveCityPlacementVec3 } from '../data/sites';
import {
  allCollectableLitter,
  GARBAGE_BINS,
  GARBAGE_FULL_LOAD_BONUS,
  GARBAGE_PAY_PER_LOAD,
  GARBAGE_TRUCK_CAPACITY,
  GARBAGE_TRUCK_COST_CLEAN,
  garbageDumpPayout,
} from '../sim/garbageHustle';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const hangarsDeadDropsGarbageScenarios = [
  {
    name: '#728 Lighthouse hangars exist & are walkable, and all 6 dead drops sit off roads',
    run: (h: AgentHarness) => {
      const { city } = h.sim;
      for (const id of ['lighthouse_hangar_1', 'lighthouse_hangar_2']) {
        const b = city.buildings.find((x) => x.id === id);
        expect(b, `missing building ${id}`);
        expect(b.interior?.role === 'hangar', `${id} should be a walkable hangar interior`);
      }
      const apron = city.decks.find((d) => d.id === 'lighthouse_hangars_apron');
      expect(apron, 'missing lighthouse_hangars_apron deck');

      for (const dropId of DEAD_DROPS) {
        const pos = resolveCityPlacementVec3(city, dropId);
        const onRoad = city.roads.some(
          (r) =>
            r.shape !== 'circle' &&
            Math.abs(pos.x - r.x) < r.width / 2 &&
            Math.abs(pos.z - r.z) < r.depth / 2
        );
        expect(!onRoad, `dead drop ${dropId} should be hidden off road lanes (got ${pos.x},${pos.z})`);
      }
    },
  },
  {
    name: '#725 Ground litter (street + construction site) auto-bags & collects, Garbage Truck buys/lifts/dumps',
    run: (h: AgentHarness) => {
      const allLitter = allCollectableLitter(h.sim.city);
      const csLitter = allLitter.find((l) => l.id === 'cs_litter_0');
      expect(csLitter, 'construction site litter cs_litter_0 must be collectable');

      // Empty hands on foot away from starter car: pressing [E] at construction site litter auto-issues a bag and scoops it
      if (h.sim.getLocalAgent().vehicleId) {
        h.press('enter_exit');
        h.wait(0.1);
      }
      const localFoot = h.sim.getLocalAgent();
      localFoot.pos = { x: csLitter.x, y: 0, z: csLitter.z };
      localFoot.vel = { x: 0, y: 0, z: 0 };
      h.wait(0.1);
      h.press('interact');
      h.wait(0.1);
      expect(
        h.sim.getSnapshot().collectedLitterIds.includes(csLitter.id),
        'cs_litter_0 should be collected after pressing [E]'
      );

      // Buy Garbage Truck for $15,000 Clean Cash
      h.sim.career.cleanCash = GARBAGE_TRUCK_COST_CLEAN + 1000;
      const beforeBuy = h.sim.career.cleanCash;
      const buyRes = h.sim.buyGarbageTruck();
      expect(buyRes.ok && buyRes.vehicle, `buyGarbageTruck failed: ${buyRes.msg}`);
      expect(
        h.sim.career.cleanCash === beforeBuy - GARBAGE_TRUCK_COST_CLEAN,
        'buyGarbageTruck should deduct GARBAGE_TRUCK_COST_CLEAN'
      );

      const truck = buyRes.vehicle;
      const local = h.sim.getLocalAgent();
      const bin = GARBAGE_BINS[0];
      local.vehicleId = truck.id;
      truck.driverId = local.id;
      truck.pos = { x: bin.x + 2.5, y: 0, z: bin.z };
      truck.vel = { x: 0, y: 0, z: 0 };
      truck.speed = 0;

      h.press('interact');
      h.wait(0.2);
      expect((truck.garbageArmSec ?? 0) > 0, 'hydraulic arm timer should start when emptying a bin');
      expect((truck.garbageLoad ?? 0) >= bin.fillValue, 'truck garbageLoad should increase');
      expect(h.sim.getSnapshot().collectedBinIds.includes(bin.id), 'bin should be marked collected');

      // Check full-load dump payout at Harbor Recycling Plant
      const bay = h.sim.city.freightNodes.find((n) => n.id === 'recycling_plant');
      expect(bay, 'recycling_plant freight node missing');
      truck.garbageLoad = GARBAGE_TRUCK_CAPACITY;
      truck.pos = { x: bay.x, y: bay.baseY, z: bay.z };
      const beforeDump = h.sim.career.cleanCash;
      h.press('interact');
      h.wait(0.1);
      const expected = garbageDumpPayout(GARBAGE_TRUCK_CAPACITY);
      expect(expected.bonus, 'full load payout should include bonus');
      expect(
        expected.total === GARBAGE_TRUCK_CAPACITY * GARBAGE_PAY_PER_LOAD + GARBAGE_FULL_LOAD_BONUS,
        'payout formula mismatch'
      );
      expect(h.sim.career.cleanCash === beforeDump + expected.total, 'dumping should pay Clean Cash + full-load bonus');
      expect((truck.garbageLoad ?? 0) === 0, 'truck load should reset to 0 after dumping');
    },
  },
];

import { HARBOR_CITY } from '../data/harborCity';
import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import { careerProfileForBay } from '../modes/economy';
import { GameSimulation } from '../sim/simulation';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** A home you bought is still yours when you reopen a `?bay=` link. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Opens the game the way index.ts does for `?bay=` */
function openTab(bay?: number): AgentHarness {
  return new AgentHarness({
    sim: new GameSimulation('bay-home', undefined, HARBOR_CITY, careerProfileForBay('bay-home', bay, HARBOR_CITY.garageBays), bay),
  });
}

export const bayHomeScenarios: { name: string; run: () => void }[] = [
  {
    name: 'bay home: a hideout you bought is still yours after a reload with ?bay= in the address',
    run: () => {
      for (const bay of [undefined, 1, 2]) withSavedCareer(() => {
        const where = bay ? `?bay=${bay}` : 'no bay';
        let h = openTab(bay);
        const starter = h.sim.career.activeHideoutId;
        const unit = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
        h.sim.career.cleanCash = 60_000;
        h.press('enter_exit');
        const keypad = getHideoutKeypadWorldPos(unit);
        h.cheatTeleport(keypad.x, keypad.z, unit.baseY);
        h.use();
        const paid = h.sim.career.cleanCash;
        expect(h.sim.career.activeHideoutId === unit.id && paid < 60_000, `${where}: should have bought ${unit.id}, home is ${h.sim.career.activeHideoutId}`);

        for (const reload of [1, 2]) {
          h = openTab(bay);
          const { career, city } = h.sim;
          expect(career.activeHideoutId === unit.id, `${where}, reload ${reload}: paid for ${unit.id} but woke up owning ${career.activeHideoutId}`);
          expect(city.placements.hideout.siteId === unit.id, `${where}, reload ${reload}: the map still sends you to ${city.placements.hideout.siteId}`);
          expect(career.cleanCash === paid && career.moving?.some((p) => p.origin === starter), `${where}, reload ${reload}: cash or moving boxes changed`);
        }
      });
    },
  },
];

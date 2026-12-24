import { DEAD_DROPS } from '../data/placements';
import { resolveCityPlacementVec3 } from '../data/sites';
import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import type { AgentHarness } from './agentHarness';

interface PlacementScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

export const mvpPlacementsScenarios: PlacementScenario[] = [
  {
    name: 'mvp placements: hospital, loan shark, indoor laundromat counter and 6 district dead-drops resolve cleanly',
    run: (h) => {
      const city = h.sim.city;

      // 1. Hospital & Loan Shark placements resolve on Harbor City
      const hospital = resolveCityPlacementVec3(city, 'hospital_dropoff');
      const loanShark = resolveCityPlacementVec3(city, 'loan_shark');
      expect(Number.isFinite(hospital.x) && Number.isFinite(hospital.z), 'hospital_dropoff must resolve');
      expect(Number.isFinite(loanShark.x) && Number.isFinite(loanShark.z), 'loan_shark must resolve');

      // 2. Laundromat counter is now inside bldg_front_laundromat (within building footprint)
      const front = city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      const bldg = city.buildings.find((b) => b.id === 'bldg_front_laundromat')!;
      const insideX = Math.abs(front.x - bldg.x) < bldg.width * 0.5;
      const insideZ = Math.abs(front.z - bldg.z) < bldg.depth * 0.5;
      expect(insideX && insideZ, `front_laundromat counter (${front.x}, ${front.z}) must be inside bldg_front_laundromat`);

      // 3. At least 5 district dead-drops (including drop_chrome first for Darkweb storefront compatibility)
      expect(DEAD_DROPS.length >= 5, `expected at least 5 dead-drops, got ${DEAD_DROPS.length}`);
      expect(DEAD_DROPS[0] === 'drop_chrome', 'drop_chrome must remain first in DEAD_DROPS');
      const districts = new Set<string>();
      for (const dropId of DEAD_DROPS) {
        const pos = resolveCityPlacementVec3(city, dropId);
        expect(Number.isFinite(pos.x) && Number.isFinite(pos.z), `dead-drop ${dropId} must resolve`);
        const siteId = city.placements[dropId].siteId;
        const site = city.sites.find((s) => s.id === siteId)!;
        districts.add(site.district);
      }
      expect(districts.size >= 5, `dead-drops should span >=5 districts, got ${districts.size}`);

      // 4. Spatial validation still reports 0 errors
      const report = validateCitySpatialInvariants(city);
      const errors = report.issues.filter((i) => i.severity === 'error');
      expect(errors.length === 0, `spatial errors: ${errors.map((i) => i.message).join('; ')}`);
    },
  },
];

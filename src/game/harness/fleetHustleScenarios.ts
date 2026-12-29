import { FLEET_ROUTES, newContract } from '../data/fleetConfig';
import { HARBOR_CITY } from '../data/harborCity';
import { RATS } from '../data/ratPen';
import { resolveCityPlacementVec3 } from '../data/sites';
import { newRatPen } from '../modes/ratPens';
import { FleetRun } from '../sim/fleet';
import { GameSimulation } from '../sim/simulation';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function runTrip(route: 'rats' | 'fronts', setup: (sim: GameSimulation) => void, roll = () => 0.99) {
  const sim = new GameSimulation('fleet-hustle', undefined, HARBOR_CITY, 'fleet-hustle', 1);
  sim.career.clockPausedInOutskirts = false;
  setup(sim);
  const yard = resolveCityPlacementVec3(HARBOR_CITY, 'fleet_outskirts');
  const stop = resolveCityPlacementVec3(HARBOR_CITY, FLEET_ROUTES[route].stop);
  const van = sim.vehicles[0];
  const driver = sim.getLocalAgent();
  van.driverId = driver.id;
  van.pos = { ...yard };
  const contract = newContract();
  contract.assignment = route;
  const run = new FleetRun(1, van, driver, contract, HARBOR_CITY);
  const reports: string[] = [];
  const report = (text: string) => { reports.push(text); };

  // Leave loading at the yard and pick up the assigned route.
  run.step(sim.career, 3, roll, report);
  // Move halfway out (>35m from yard, >9m from stop) so the mid-route risk check fires.
  van.pos = { x: (yard.x + stop.x) / 2, y: yard.y, z: (yard.z + stop.z) / 2 };
  run.step(sim.career, 0.1, roll, report);
  // Arrive and finish unloading unless delayed (e.g. inspection/repair).
  if (!run.stop) {
    van.pos = { ...stop };
    run.step(sim.career, 0.1, roll, report);
    run.step(sim.career, 3.1, roll, report);
  }
  return { sim, contract, run, reports };
}

export const fleetHustleScenarios: { name: string; run: () => void }[] = [
  {
    name: 'fleet-hustle: rat courier harvests up to 2 rats (fancy first) and still pays standalone',
    run: () => withSavedCareer(() => {
      const base = runTrip('rats', () => {});
      const baseNet = FLEET_ROUTES.rats.gross - FLEET_ROUTES.rats.upkeep;
      expect(base.contract.earnings === baseNet, `Expected standalone base net ${baseNet}, got ${base.contract.earnings}`);

      const pen = newRatPen();
      pen.boxed.fancy = 1;
      pen.grown.feeder = 2;
      const withRats = runTrip('rats', (sim) => {
        sim.career.placedHideoutItems.push({ id: 'pen-1', hideoutId: 'bay-1', kind: 'rat_pen', value: 1500, x: 0, y: 0, z: 0, yaw: 0, ratPen: pen });
      });
      const expectedBonus = RATS.fancy.price + RATS.feeder.price;
      expect(withRats.contract.earnings === baseNet + expectedBonus, `Expected ${baseNet + expectedBonus}, got ${withRats.contract.earnings}`);
      expect(pen.boxed.fancy === 0 && pen.grown.feeder === 1, `Expected 1 fancy + 1 feeder harvested, left boxed.fancy=${pen.boxed.fancy} grown.feeder=${pen.grown.feeder}`);
      expect(withRats.reports.some((r) => r.includes('+2 rats sold')), `Expected rat sale report, got: ${withRats.reports.join(' | ')}`);
    }),
  },
  {
    name: 'fleet-hustle: front restock scales with owned fronts, trims exposure, and keeps heat inspection risk',
    run: () => withSavedCareer(() => {
      const base = runTrip('fronts', () => {});
      const baseNet = FLEET_ROUTES.fronts.gross - FLEET_ROUTES.fronts.upkeep;
      expect(base.contract.earnings === baseNet, `Expected standalone base net ${baseNet}, got ${base.contract.earnings}`);

      const withFronts = runTrip('fronts', (sim) => {
        sim.career.ownedFrontIds = ['front-a', 'front-b', 'front-c'];
        sim.career.exposure = 4;
      });
      expect(withFronts.contract.earnings === baseNet + 600, `Expected ${baseNet + 600}, got ${withFronts.contract.earnings}`);
      expect(withFronts.sim.career.exposure === 3, `Expected exposure trimmed to 3, got ${withFronts.sim.career.exposure}`);

      const inspected = runTrip('fronts', (sim) => {
        sim.career.heat = 5;
      }, () => FLEET_ROUTES.fronts.theft + 0.08);
      expect(inspected.run.stop === 'Inspection', `Expected police inspection delay at heat 5, got stop=${inspected.run.stop}`);
    }),
  },
];

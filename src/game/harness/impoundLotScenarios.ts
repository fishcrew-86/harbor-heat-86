import { resolveCityPlacementVec3 } from '../data/sites';
import { IMPOUND_FEE } from '../modes/economy';
import type { AgentHarness } from './agentHarness';
import { leaveCell } from './leaveCell';

/** Impound lot bays, payment window, indoor booking desk and pin (#674). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function bustInCar(h: AgentHarness, carId: string): void {
  const me = h.sim.getLocalAgent();
  const car = h.sim.vehicles.find((v) => v.id === carId)!;
  car.ownerId = me.id;
  car.isPersonalOwned = true;
  car.driverId = me.id;
  me.vehicleId = car.id;
  const start = resolveCityPlacementVec3(h.sim.city, 'impound_lot');
  car.pos = { x: start.x + 17, y: start.y, z: start.z - 8 };
  me.pos = { ...car.pos };
  h.sim.career.heat = 2;
  h.sim['triggerBusted'](me);
  leaveCell(h);
}

export const impoundLotScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'impound (#674): bust in personal car parks in bay 0, pins IMPOUND waypoint, and indoor booking desk releases and unpins',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const car = h.sim.vehicles.find((v) => v.isPersonalOwned && v.ownerId === me.id)!;
      const lot = resolveCityPlacementVec3(h.sim.city, 'impound_lot');
      h.cheatCash(2000, 0);
      bustInCar(h, car.id);

      expect(car.impounded, 'car should be marked impounded after bust');
      expect(Math.hypot(car.pos.x - lot.x, car.pos.z - lot.z) < 0.5, `car should spawn in bay 0 (${car.pos.x}, ${car.pos.z})`);
      expect(h.sim.career.pinnedWaypoint?.label.startsWith('IMPOUND ·'), `expected IMPOUND waypoint pin, got "${h.sim.career.pinnedWaypoint?.label}"`);

      // Walk to the indoor Booking & Impound Desk inside Metro Police Precinct
      const desk = h.sim.city.sites.find((s) => s.id === 'bldg_police_hq')!.nodes.booking_desk;
      h.cheatTeleport(desk.x, desk.z, desk.baseY, desk.yaw);
      h.wait(0.2);
      h.press('interact');
      expect(h.observe().screen?.id === 'precinct', `expected indoor booking desk to open precinct screen, got ${h.observe().screen?.id}`);

      const cleanBefore = h.sim.career.cleanCash;
      h.screen('pay', car.id);
      expect(!car.impounded, 'paying at indoor booking desk should release the car');
      expect(h.sim.career.cleanCash === cleanBefore - IMPOUND_FEE, `should charge $${IMPOUND_FEE} clean`);
      expect(!h.sim.career.pinnedWaypoint, 'releasing the last impounded car should clear the IMPOUND pin');
    },
  },
  {
    name: 'impound (#674): outdoor impound window releases car and a second impounded car spawns in bay 1',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const owned = h.sim.vehicles.filter((v) => v.ownerId === me.id && v.archetype !== 'boat' && v.archetype !== 'plane');
      const car1 = owned[0];
      const car2 = owned[1] ?? h.sim.vehicles.find((v) => v !== car1 && !v.driverId && v.archetype !== 'police' && v.archetype !== 'boat' && v.archetype !== 'plane')!;
      const lot = resolveCityPlacementVec3(h.sim.city, 'impound_lot');
      h.cheatCash(5000, 0);

      bustInCar(h, car1.id);
      bustInCar(h, car2.id);

      expect(car1.impounded && car2.impounded, 'both personal cars should be impounded');
      expect(Math.hypot(car1.pos.x - lot.x, car1.pos.z - lot.z) < 0.5, 'first car in bay 0');
      expect(Math.hypot(car2.pos.x - lot.x, car2.pos.z - (lot.z + 6)) < 0.5, `second car should spawn in bay 1 (+6 m Z), got (${car2.pos.x}, ${car2.pos.z})`);

      const windowPos = resolveCityPlacementVec3(h.sim.city, 'impound_counter');
      h.cheatTeleport(windowPos.x, windowPos.z, windowPos.y, 0);
      h.wait(0.2);
      h.press('interact');
      expect(h.observe().screen?.id === 'precinct', `expected outdoor impound window to open precinct screen, got ${h.observe().screen?.id}`);
      h.screen('pay', car1.id);
      expect(!car1.impounded && car2.impounded, 'should release only the selected car');
      expect(Boolean(h.sim.career.pinnedWaypoint?.label.startsWith('IMPOUND ·')), 'IMPOUND pin should remain while another car is held');
    },
  },
];

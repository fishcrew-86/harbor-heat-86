import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import type { VehicleState } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** An arrest never strands you at a home that can only be reached by boat (#109). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function buyHome(h: AgentHarness, id: string): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.sim.career.cleanCash = 60_000;
  const unit = h.sim.city.buildings.find((b) => b.id === id)!;
  const keypad = getHideoutKeypadWorldPos(unit);
  h.cheatTeleport(keypad.x, keypad.z, unit.baseY);
  h.use();
  expect(h.sim.career.activeHideoutId === id, `should have bought ${id}`);
}

/** Sail this boat to a dock in town, step off, and get arrested on foot */
function sailToTownAndGetBusted(h: AgentHarness, boat: VehicleState): void {
  const { city } = h.sim;
  const slip = city.sites.find((s) => s.id === 'marsh_boathouse')!.nodes.boat_berth_1;
  for (const v of h.sim.vehicles) if (v !== boat && Math.hypot(v.pos.x - slip.x, v.pos.z - slip.z) < 6) v.pos = { ...v.pos, x: slip.x + 40 };
  boat.pos = { x: slip.x, y: boat.pos.y, z: slip.z };
  h.wait(0.2);
  const me = h.sim.getLocalAgent();
  const bank = city.sites.find((s) => s.id === 'bldg_clearing_bank')!.nodes.front_entry;
  h.cheatTeleport(bank.x, bank.z, bank.baseY);
  h.sim.career.heat = 1;
  (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(me);
  h.wait(0.2);
}

const HOMES = [
  { home: 'cay_sheds_unit_1', dock: 'smugglers_cay_dock' },
  { home: 'rocky_bunkers_unit_1', dock: 'rocky_island_dock' },
];

export const islandHomeScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'island home: an arrest in town brings the dock\'s boat home with you, so you can leave again',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      for (const { home, dock } of HOMES) {
        buyHome(h, home);
        const boat = h.sim.vehicles.find((v) => v.id === `spawn_${dock}_boat`)!;
        const mooring = h.sim.city.sites.find((s) => s.id === dock)!.nodes.mooring;
        // wrecked on the way over in one case: it has to sail again
        if (dock === 'rocky_island_dock') Object.assign(boat, { health: 0, disabled: true });
        sailToTownAndGetBusted(h, boat);
        expect(me.insideBuildingId === home, `${home}: an arrest on foot should send you home, you are in ${me.insideBuildingId}`);
        const waiting = h.sim.vehicles.filter((v) => VEHICLE_ARCHETYPES[v.archetype].water && !v.disabled && Math.hypot(v.pos.x - mooring.x, v.pos.z - mooring.z) < 3);
        expect(waiting.length === 1, `${home}: no working boat at the dock, so there is no way off the island`);
        expect(h.observe().events.some((e) => e.includes('boat')), `${home}: nothing says where the boat is`);

        h.cheatTeleport(mooring.x, mooring.z, me.pos.y);
        h.press('enter_exit');
        expect(me.vehicleId === boat.id, `${home}: could not board the boat at the dock`);
        const from = { ...boat.pos };
        let best = 0;
        for (const throttle of [1, -1]) {
          h.hold({ throttle }, 3);
          best = Math.max(best, Math.hypot(boat.pos.x - from.x, boat.pos.z - from.z));
        }
        expect(best > 5, `${home}: the boat is stuck at its mooring`);
        boat.pos = from;
        boat.vel = { x: 0, y: 0, z: 0 };
        boat.speed = 0;
        h.press('enter_exit');
      }
    },
  },
  {
    name: 'island home: a boat somebody is sailing, or one still at the dock, stays where it is',
    run: (h) => {
      buyHome(h, HOMES[0].home);
      const boat = h.sim.vehicles.find((v) => v.id === `spawn_${HOMES[0].dock}_boat`)!;
      boat.driverId = 'someone';
      const away = { ...boat.pos, x: boat.pos.x + 60 };
      boat.pos = { ...away };
      h.cheatHeat(1);
      (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(h.sim.getLocalAgent());
      expect(boat.pos.x === away.x && boat.driverId === 'someone', 'the boat was taken from under its driver');
    },
  },
];

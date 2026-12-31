import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import type { VehicleState } from '../data/types';
import type { AgentHarness } from './agentHarness';
import { leaveCell } from './leaveCell';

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

/** Sail this boat to a dock in town (or come some other way), step off, and get arrested on foot */
function sailToTownAndGetBusted(h: AgentHarness, boat: VehicleState, sail: boolean): { x: number; z: number } {
  const { city } = h.sim;
  const slip = city.sites.find((s) => s.id === 'marsh_boathouse')!.nodes.boat_berth_1;
  for (const v of h.sim.vehicles) if (v !== boat && Math.hypot(v.pos.x - slip.x, v.pos.z - slip.z) < 6) v.pos = { ...v.pos, x: slip.x + 40 };
  if (sail) boat.pos = { x: slip.x, y: boat.pos.y, z: slip.z };
  h.wait(0.2);
  const me = h.sim.getLocalAgent();
  const bank = city.sites.find((s) => s.id === 'bldg_clearing_bank')!.nodes.front_entry;
  h.cheatTeleport(bank.x, bank.z, bank.baseY);
  h.sim.career.heat = 1;
  (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(me);
  h.wait(0.2);
  return slip;
}

const HOMES = [
  { home: 'cay_sheds_unit_1', dock: 'smugglers_cay_dock' },
  { home: 'rocky_bunkers_unit_1', dock: 'rocky_island_dock' },
];

export const islandHomeScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'island home: after an arrest your boat is in town and sails, wherever you left it, so you can get home again',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      for (const { home, dock } of HOMES) for (const how of ['sailed over', 'wrecked', 'still at home']) {
        if (h.sim.career.activeHideoutId !== home) buyHome(h, home);
        const boat = h.sim.vehicles.find((v) => v.id === `spawn_${dock}_boat`)!;
        const mooring = h.sim.city.sites.find((s) => s.id === dock)!.nodes.mooring;
        if (how === 'still at home') boat.pos = { x: mooring.x, y: boat.pos.y, z: mooring.z };
        if (how === 'wrecked') Object.assign(boat, { health: 0, disabled: true });
        const left = sailToTownAndGetBusted(h, boat, how !== 'still at home');
        expect(me.insideBuildingId === 'bldg_police_hq', `${home}: you wake up in the precinct, not in ${me.insideBuildingId}`);
        expect(!boat.disabled && !boat.impounded, `${home}, ${how}: it has to sail`);
        if (how === 'sailed over') expect(Math.hypot(boat.pos.x - left.x, boat.pos.z - left.z) < 3, 'it stays where you left it');
        else expect(h.sim.bust!.car?.includes('Marsh Point'), `${home}, ${how}: nothing says where the boat is: ${h.sim.bust!.car}`);
        leaveCell(h);

        const berth = { ...boat.pos };
        h.cheatTeleport(boat.pos.x, boat.pos.z, boat.pos.y + 1);
        h.press('enter_exit');
        expect(me.vehicleId === boat.id, `${home}, ${how}: could not board the boat`);
        let best = 0;
        for (const throttle of [1, -1]) {
          h.hold({ throttle }, 3);
          best = Math.max(best, Math.hypot(boat.pos.x - berth.x, boat.pos.z - berth.z));
        }
        expect(best > 5, `${home}, ${how}: the boat is stuck at its berth`);
        Object.assign(boat, { pos: berth, vel: { x: 0, y: 0, z: 0 }, speed: 0, driverId: null });
        me.vehicleId = null;
      }
    },
  },
  {
    name: 'island home: a boat somebody is sailing stays with them',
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

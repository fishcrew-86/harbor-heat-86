import { MAINLAND } from '../data/exchangeTerrain';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleState } from '../data/types';
import { querySupportSurface } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** A wrecked boat never traps its driver (#480). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Sit the player in a wrecked speedboat at a spot on the water */
function wreckAt(h: AgentHarness, x: number, z: number): VehicleState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const boat = h.sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].water)!;
  expect(querySupportSurface(h.sim.city, x, z, h.sim.city.waterY).isWater, `(${x}, ${z}) should be water`);
  boat.pos = { x, y: h.sim.city.waterY, z };
  boat.vel = { x: 0, y: 0, z: 0 };
  boat.driverId = me.id;
  me.vehicleId = boat.id;
  boat.health = 0;
  boat.disabled = true;
  h.wait(0.2);
  return boat;
}

function expectAshore(h: AgentHarness, where: string): void {
  const me = h.sim.getLocalAgent();
  expect(!me.vehicleId, `${where}: still aboard: ${h.observe().events}`);
  const { x, y, z } = me.pos;
  expect(x >= MAINLAND.minX && x <= MAINLAND.maxX && z >= MAINLAND.minZ && z <= MAINLAND.maxZ, `${where}: not on the mainland at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  expect(!querySupportSurface(h.sim.city, x, z, y).isWater, `${where}: put down on water`);
  let best = 0;
  for (let k = 0; k < 8 && best < 3; k++) {
    me.pos = { x, y, z };
    me.vel = { x: 0, y: 0, z: 0 };
    me.yaw = (k * Math.PI) / 4;
    h.hold({ throttle: 1 }, 1);
    best = Math.max(best, Math.hypot(me.pos.x - x, me.pos.z - z));
  }
  expect(best >= 3, `${where}: cannot walk away from ${x.toFixed(1)}, ${z.toFixed(1)}`);
}

export const wreckedBoatScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'wrecked boat: getting out in open water brings you to the mainland (#480)',
    run: (h) => {
      const { city } = h.sim;
      const canalZ = (city.canalMinZ + city.canalMaxZ) / 2;
      const seas: [string, number, number][] = [
        ['east sea', MAINLAND.maxX + 40, 60],
        ['west sea', MAINLAND.minX - 60, 100],
        ['south sea', 0, MAINLAND.maxZ + 60],
        ['north sea', 100, MAINLAND.minZ - 60],
        ['canal', 60, canalZ],
      ];
      for (const [where, x, z] of seas) {
        wreckAt(h, x, z);
        expect(h.observe().prompt?.includes('lift to the mainland'), `${where}: the prompt should say how to get off: ${h.observe().prompt}`);
        h.press('enter_exit');
        h.wait(0.2);
        expectAshore(h, where);
      }
    },
  },
  {
    name: 'wrecked boat: at an island dock you can step off or take the lift (#480)',
    run: (h) => {
      const dock = h.sim.city.sites.find((s) => s.id === 'smugglers_cay_dock')!.nodes.berth;
      wreckAt(h, dock.x, dock.z);
      h.press('enter_exit');
      h.wait(0.2);
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId && Math.hypot(me.pos.x - dock.x, me.pos.z - dock.z) < 8, 'should step off onto the island dock');
      h.press('enter_exit');
      expect(me.vehicleId, 'should be able to climb back aboard');
      h.press('recover');
      h.wait(0.2);
      expectAshore(h, 'island dock');
    },
  },
  {
    name: 'wrecked boat: a working boat still has to come alongside (#480)',
    run: (h) => {
      const boat = wreckAt(h, MAINLAND.maxX + 40, 60);
      boat.health = boat.maxHealth;
      boat.disabled = false;
      h.press('enter_exit');
      expect(h.sim.getLocalAgent().vehicleId === boat.id, 'a working boat should not give you a lift');
    },
  },
];

import { createEmptyPlayerInput } from '../sim/botAI';
import { REPAIR_FULL_COST } from '../sim/simulation';
import type { VehicleState } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** A wrecked plane never strands its pilot on an island. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const PLANE = 'spawn_private_hangar_2_plane';

/** Really crash the plane on the Lighthouse Island strip until its airframe gives out */
function wreckOnIsland(h: AgentHarness): VehicleState {
  const { sim } = h;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  const plane = sim.vehicles.find((v) => v.id === PLANE)!;
  const strip = sim.city.landingStrips!.find((s) => s.id === 'lighthouse_strip')!;
  h.cheatTeleport(plane.pos.x - 3, plane.pos.z + 2, plane.pos.y);
  h.press('enter_exit');
  expect(sim.getLocalAgent().vehicleId === PLANE, 'should be sitting in the plane');
  plane.pos = { x: strip.x, y: 0, z: strip.z };
  h.wait(0.3);
  for (let crash = 0; crash < 6 && !plane.disabled; crash++) {
    plane.grounded = false;
    plane.pos.y += 10;
    plane.speed = 40;
    plane.pitch = 0.6;
    for (let i = 0; i < 200 && !plane.grounded; i++) sim.step({ ...createEmptyPlayerInput(), flightPitch: -1 }, 1 / 60);
  }
  expect(plane.disabled, 'the plane should be wrecked');
  expect(Math.hypot(plane.pos.x - strip.x, plane.pos.z - strip.z) < strip.depth, 'the wreck should be on the island');
  return plane;
}

function expectHome(h: AgentHarness, plane: VehicleState): void {
  const home = h.sim.city.spawns.find((s) => s.id === PLANE)!;
  const me = h.sim.getLocalAgent();
  expect(Math.hypot(plane.pos.x - home.x, plane.pos.z - home.z) < 3, `plane should be back at its hangar, not ${plane.pos.x.toFixed(0)}, ${plane.pos.z.toFixed(0)}`);
  h.press('enter_exit');
  expect(!me.vehicleId && Math.hypot(me.pos.x - home.x, me.pos.z - home.z) < 8, 'the pilot should come home with it and be able to climb out');
}

export const wreckedPlaneScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'wrecked plane: on an island, [R] tows you both home and repairs it',
    run: (h) => {
      const c = h.sim.career;
      const plane = wreckOnIsland(h);
      expect(h.observe().events.some((e) => e.includes('is wrecked')), `the last crash should say so: ${h.observe().events}`);
      expect(h.observe().prompt?.includes('[R] Tow'), `the prompt should offer a tow: ${h.observe().prompt}`);
      c.bankCash = 0;
      c.cleanCash = REPAIR_FULL_COST + 100;
      h.press('recover');
      h.wait(0.2);
      expect(!plane.disabled && plane.health === plane.maxHealth, `should be repaired: ${h.observe().events}`);
      expect(c.cleanCash === 100, `should cost $${REPAIR_FULL_COST}, left $${c.cleanCash}`);
      expectHome(h, plane);
    },
  },
  {
    name: 'wrecked plane: with no cash you still get home, and can repair it later',
    run: (h) => {
      const c = h.sim.career;
      const plane = wreckOnIsland(h);
      c.bankCash = 0;
      c.cleanCash = 10;
      h.press('recover');
      h.wait(0.2);
      expect(plane.disabled && c.cleanCash === 10, 'no cash: no repair and no charge');
      expectHome(h, plane);
      h.press('enter_exit');
      expect(h.observe().prompt?.includes(`needs $${REPAIR_FULL_COST} Clean`), `it should say you can't pay yet: ${h.observe().prompt}`);
      c.cleanCash = REPAIR_FULL_COST;
      expect(h.observe().prompt?.includes('[R] Repair'), `at the hangar it should offer the repair: ${h.observe().prompt}`);
      h.press('recover');
      expect(!plane.disabled && c.cleanCash === 0, `should be repaired once paid: ${h.observe().events}`);
    },
  },
];

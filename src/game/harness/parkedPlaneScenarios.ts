import type { AgentHarness } from './agentHarness';

/** A plane you climb out of stays where you left it. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const parkedPlaneScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'parked plane: climbing out with the engine at full power does not send it off by itself',
    run: (h) => {
      const { sim } = h;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const plane = sim.vehicles.find((v) => v.id === 'spawn_private_hangar_2_plane')!;
      const strip = sim.city.landingStrips!.find((s) => s.id === 'public_airstrip')!;
      h.cheatTeleport(plane.pos.x - 3, plane.pos.z + 2, plane.pos.y);
      h.press('enter_exit');
      plane.pos = { x: strip.x, y: 0, z: strip.z - strip.depth / 2 + 10 };
      plane.yaw = 0;
      // full power with the wheel brakes on, the way you run an engine up before take-off
      h.hold({ throttle: 1, handbrake: true }, 2.5);
      expect((plane.power ?? 0) > 0.95, 'the engine should be at full power');
      h.press('enter_exit');
      expect(!sim.getLocalAgent().vehicleId, 'should have climbed out');
      const from = { ...plane.pos };
      h.wait(20);
      const moved = Math.hypot(plane.pos.x - from.x, plane.pos.z - from.z);
      expect(moved < 6 && plane.speed < 0.1, `the empty plane rolled ${moved.toFixed(0)} m away`);
      expect(plane.health === plane.maxHealth, `the empty plane damaged itself: ${plane.health}/${plane.maxHealth}`);
      expect((plane.power ?? 0) === 0, 'its engine should be off');
    },
  },
];

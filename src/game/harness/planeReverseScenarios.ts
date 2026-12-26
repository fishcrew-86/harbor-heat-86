import type { AgentHarness } from './agentHarness';

/** A plane that rolled nose first up to a wall can back away from it. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** At the controls of a plane in its own hangar, turned to face the back wall */
function facingTheWall(h: AgentHarness) {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  const plane = h.sim.vehicles.find((v) => v.archetype === 'plane')!;
  h.cheatTeleport(plane.pos.x + 1.5, plane.pos.z, plane.pos.y);
  h.press('enter_exit');
  expect(me.vehicleId === plane.id, `should be in the plane: ${h.observe().events}`);
  h.cheatTeleport(plane.pos.x, plane.pos.z, plane.pos.y, plane.yaw + Math.PI);
  return plane;
}

export const planeReverseScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'plane reverse: with its nose against a wall, holding S backs the plane away, and it stays on the ground unhurt',
    run: (h) => {
      const plane = facingTheWall(h);
      h.hold({ throttle: 1 }, 5);
      const wall = { ...plane.pos };
      h.hold({ throttle: 1 }, 1);
      const away = () => Math.hypot(plane.pos.x - wall.x, plane.pos.z - wall.z);
      expect(away() < 0.5, `the wall should have stopped the plane (${away().toFixed(1)} m on)`);
      const { health } = plane;
      h.hold({ throttle: -1 }, 6);
      expect(away() > 5, `holding S should back the plane away from the wall, moved ${away().toFixed(2)} m`);
      expect(plane.speed < 0 && plane.speed >= -3, `it should back up slowly (${plane.speed.toFixed(1)} m/s)`);
      expect(plane.grounded && plane.health === health, 'backing up should not hurt the plane');
      h.hold({ throttle: 1 }, 4);
      expect(plane.speed > 0, 'W should send it forward again');
    },
  },
  {
    name: 'plane reverse: Space holds it still, and one you climbed out of or wrecked does not roll back',
    run: (h) => {
      const plane = facingTheWall(h);
      const start = { ...plane.pos };
      const moved = () => Math.hypot(plane.pos.x - start.x, plane.pos.z - start.z);
      h.hold({ throttle: -1, handbrake: true }, 3);
      expect(moved() < 0.1, `Space should hold it, moved ${moved().toFixed(2)} m`);
      plane.disabled = true;
      h.hold({ throttle: -1 }, 3);
      expect(moved() < 0.1, `a wreck should not back up, moved ${moved().toFixed(2)} m`);
      plane.disabled = false;
      h.hold({ throttle: -1 }, 1);
      h.press('enter_exit');
      expect(!h.sim.getLocalAgent().vehicleId, 'should have climbed out');
      h.wait(1);
      const left = moved();
      h.wait(5);
      expect(Math.abs(moved() - left) < 0.1, `an empty plane should stay where you left it, moved ${(moved() - left).toFixed(2)} m`);
    },
  },
];

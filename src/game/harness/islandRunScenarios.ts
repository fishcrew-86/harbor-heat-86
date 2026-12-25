import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

/** What goes wrong on a run out to the islands. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const HANGAR = 'private_hangar_2';

export const islandRunScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'island run: running off the end of the strip costs one crash, not the whole plane',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const plane = sim.vehicles.find((v) => v.id === `spawn_${HANGAR}_plane`)!;
      const strips = sim.city.landingStrips!.filter(({ id }) => id !== 'public_airstrip');
      expect(strips.length === 3, 'should find the three island strips');
      for (const strip of strips) for (const yaw of [0, Math.PI]) {
        me.vehicleId = plane.id;
        plane.driverId = me.id;
        plane.disabled = false;
        plane.health = plane.maxHealth;
        plane.pos = { x: strip.x, y: 0, z: strip.z };
        plane.yaw = yaw;
        plane.pitch = plane.roll = 0;
        // landed too far along, and still rolling
        plane.speed = 24;
        plane.power = 0.2;
        plane.grounded = true;
                for (let i = 0; i < 60 * 20 && plane.health === plane.maxHealth; i++) sim.step({ ...createEmptyPlayerInput(), throttle: 0 }, 1 / 60);
        const where = `${strip.name} heading ${yaw ? 'north' : 'south'}`;
        const after = plane.health;
        expect(after < plane.maxHealth && !plane.disabled, `${where}: should have run off the end once`);
        // a player takes a moment to let go of [W], then brakes
        h.hold({ throttle: 1 }, 1.2);
        h.hold({ throttle: -1, handbrake: true }, 3);
        expect(plane.health === after, `${where}: crashed again straight after being put back: ${plane.health}`);
      }
    },
  },
];

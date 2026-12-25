import { resolveVehicleToVehicleCollisions } from '../sim/vehiclePhysics';
import type { AgentHarness } from './agentHarness';

const eastward = (speed: number) => ({ x: speed, y: 0, z: 0 });
const beside = ({ pos }: { pos: { x: number; y: number; z: number } }) => ({ ...pos, x: pos.x + 1 });

export const scenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'ramming: the moving car is the rammer, and it is never mended by the hit',
    run: (h) => {
      const [rammer, other] = h.sim.vehicles;
      const ram = (health: number): number => {
        Object.assign(rammer, { health, disabled: health <= 0, yaw: 0 });
        Object.assign(other, { archetype: rammer.archetype, health: 100, disabled: false, yaw: 0 });
        other.pos = beside(rammer);
        rammer.vel = eastward(15);
        other.vel = eastward(0);
        const hits = resolveVehicleToVehicleCollisions([rammer, other]);
        if (hits.length !== 1 || hits[0].attackerId !== rammer.id) throw new Error('the cars should have hit, with the moving one as the rammer');
        return rammer.health;
      };
      if (ram(3) !== 3) throw new Error(`a rammer at 3 health went to ${rammer.health}`);
      if (ram(0) !== 0) throw new Error(`a wreck was mended to ${rammer.health}`);
      if (ram(12) !== 10) throw new Error(`ramming should leave the rammer at 10, not ${rammer.health}`);
      const light = rammer.archetype;
      rammer.archetype = 'truck';
      Object.assign(rammer, { health: 100, vel: eastward(6) });
      Object.assign(other, { archetype: light, health: 100, pos: beside(rammer), vel: eastward(-14) });
      if (resolveVehicleToVehicleCollisions([rammer, other])[0]?.attackerId !== other.id) throw new Error('head-on, the faster car is the rammer, not the heavier one');
      rammer.archetype = light;
      const lost = 100 - ram(100);
      if (!(lost > 0 && 100 - other.health > lost * 2)) throw new Error(`the car that was struck should take most of it: rammer lost ${lost}, the other ${100 - other.health}`);
    },
  },
];

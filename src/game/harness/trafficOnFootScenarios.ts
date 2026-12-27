import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { pushAgentOutOfVehicles } from '../sim/agentPhysics';
import { trafficKind } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';
import { besideTraffic } from './carTheftScenarios';

/** Cars in the traffic are as solid to somebody on foot as parked ones (#657) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const trafficOnFootScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'traffic (#657): you walk up to a car in traffic and round it, not through it',
    run: (h) => {
      const { me, car } = besideTraffic(h);
      const spec = VEHICLE_ARCHETYPES[trafficKind(car.id)];
      /** where you stand from the car's middle, out to its left and along it */
      const at = () => {
        const dx = me.pos.x - car.pos.x, dz = me.pos.z - car.pos.z, sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
        return { side: dx * cos - dz * sin, along: dx * sin + dz * cos };
      };
      for (const [side, along] of [[2.2, 0], [-2.2, 0], [0, 3.6], [1.9, 1.2]]) {
        const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
        me.pos = { x: car.pos.x + side * cos + along * sin, y: car.pos.y, z: car.pos.z - side * sin + along * cos };
        for (let i = 0; i < 90; i++) {
          me.yaw = Math.atan2(car.pos.x - me.pos.x, car.pos.z - me.pos.z);
          h.wait(1 / 60, { throttle: 1 });
          const p = at();
          expect(Math.abs(p.side) > spec.width / 2 || Math.abs(p.along) > spec.length / 2,
            `walked in from ${side}, ${along} and stood inside the car at ${p.side.toFixed(2)}, ${p.along.toFixed(2)}`);
        }
      }
    },
  },
  {
    name: 'traffic (#657): a car in traffic never pushes you through a wall',
    run: (h) => {
      const { me, fleet, car } = besideTraffic(h);
      // a long wall along the car's left side, with you between the two and half under the car
      car.yaw = 0;
      const [body] = fleet.bodies().filter((b) => b.pos === car.pos);
      const face = car.pos.x + VEHICLE_ARCHETYPES[body.archetype].width / 2 + 0.3;
      const wall = { minX: face, maxX: face + 0.3, minZ: car.pos.z - 20, maxZ: car.pos.z + 20, minY: car.pos.y - 1, maxY: car.pos.y + 4 };
      me.pos = { x: face - 0.4, y: car.pos.y, z: car.pos.z };
      pushAgentOutOfVehicles(me, [body], [{ id: 'wall', ...wall }]);
      expect(me.pos.x < face, `pushed to ${(me.pos.x - face).toFixed(2)} m past the wall's face`);
    },
  },
];

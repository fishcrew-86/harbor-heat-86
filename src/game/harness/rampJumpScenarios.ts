import type { VehicleArchetypeId } from '../data/types';
import { resolvePlacementVec3 } from '../data/sites';
import { distXZ, rampProfile } from '../sim/math';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const ramp = (h: AgentHarness, id: string) => {
  const found = h.sim.city.ramps.find((r) => r.id === id);
  expect(found, `${id} missing`);
  return found;
};

/** Puts the player alone in a fresh car, `along` metres up the ramp's line from its middle and `across` to the side */
function lineUp(h: AgentHarness, archetype: VehicleArchetypeId, rampId: string, along: number, across = 0, turn = 0) {
  const r = ramp(h, rampId);
  const s = h.sim;
  const me = s.getLocalAgent();
  s.population = undefined;
  s.traffic = undefined;
  s.agents = [me];
  const id = h.cheatGiveVehicle(archetype);
  const car = s.vehicles.find((v) => v.id === id)!;
  s.vehicles = [car];
  car.driverId = me.id;
  me.vehicleId = id;
  h.cheatTeleport(r.x + r.dirX * along - r.dirZ * across, r.z + r.dirZ * along + r.dirX * across, r.baseY, Math.atan2(r.dirX, r.dirZ) + turn);
  return { r, car };
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'ramps: every stunt ramp curls up from an almost flat foot, and drive-up ramps stay straight',
    run: (h) => {
      for (const r of h.sim.city.ramps) {
        const [foot, middle, lip] = [0, 0.5, 1].map((t) => rampProfile(r, t));
        const average = (r.topY - r.baseY) / r.length;
        expect(Math.abs(foot.rise) < 1e-6 && Math.abs(lip.rise - (r.topY - r.baseY)) < 1e-6, `${r.id} should run from its base to its top`);
        if (r.category === 'stunt' || r.category === 'canal_stunt') {
          expect(foot.slope < average * 0.4 && lip.slope > average * 2, `${r.id} should be nearly flat at the foot and steep at the lip`);
          expect(middle.rise < (r.topY - r.baseY) * 0.35, `${r.id} should do most of its climbing near the lip`);
        } else expect(foot.slope === lip.slope, `${r.id} should be straight`);
      }
    },
  },
  {
    name: 'ramps: every car reaches the mezzanine roof and its stash from the plaza ramp',
    run: (h) => {
      const stash = resolvePlacementVec3('secret_mezzanine_stash');
      for (const archetype of ['coupe', 'sedan', 'van', 'truck'] as const) {
        const { car } = lineUp(h, archetype, 'ramp_plaza', -9.5);
        let nearest = Infinity;
        for (let i = 0; i < 300; i++) {
          h.hold({ throttle: car.speed < 20 ? 1 : 0 }, 1 / 60); // flat out, a coupe flies past the stash
          if (car.grounded && Math.abs(car.pos.y - stash.y) < 0.1) nearest = Math.min(nearest, distXZ(car.pos, stash));
        }
        expect(nearest < 3, `the ${archetype} should drive over the stash on the roof (nearest ${nearest.toFixed(1)} m)`);
      }
    },
  },
  {
    name: 'ramps: the canal jump gives a full-speed car the same result wherever it starts',
    run: (h) => {
      for (const archetype of ['sedan', 'coupe'] as const) {
        for (let k = 0; k < 12; k++) {
          const { r, car } = lineUp(h, archetype, 'ramp_canal_stunt', -42 - k * 0.1);
          const farShore = h.sim.city.canalMaxZ + 2;
          for (let i = 0; i < 480 && car.pos.z < farShore; i++) {
            const before = car.pos.z;
            h.hold({ throttle: 1 }, 1 / 60);
            expect(car.pos.z > before - 1, `run ${k}: the ${archetype} fell in the canal`);
            expect(car.pos.z < r.z || car.vel.y > -12, `run ${k}: the ${archetype} was thrown down at ${car.vel.y.toFixed(1)} m/s`);
          }
          expect(car.pos.z >= farShore && car.health === car.maxHealth, `run ${k}: the ${archetype} should land undamaged on the far shore (z ${car.pos.z.toFixed(0)}, health ${car.health})`);
        }
      }
    },
  },
  {
    name: 'ramps: a big ramp stops a car and a walker at its side, and its slope stays open',
    run: (h) => {
      const { r, car } = lineUp(h, 'sedan', 'ramp_plaza', 2, 14, Math.PI / 2);
      const across = (p: { x: number; z: number }) => Math.abs((p.z - r.z) * r.dirX - (p.x - r.x) * r.dirZ);
      const start = across(car.pos);
      let nearest = start;
      for (let i = 0; i < 180; i++) {
        h.hold({ throttle: 1 }, 1 / 60);
        nearest = Math.min(nearest, across(car.pos));
      }
      expect(nearest < start - 5, `the car should have driven at the ramp (nearest ${nearest.toFixed(1)} m)`);
      expect(nearest > r.width / 2, `the car drove into the ramp (${nearest.toFixed(1)} m from its middle)`);

      const me = h.sim.getLocalAgent();
      me.vehicleId = null;
      h.sim.vehicles = [];
      const yaw = Math.atan2(r.dirX, r.dirZ);
      h.cheatTeleport(r.x + r.dirX * 2 - r.dirZ * 8, r.z + r.dirZ * 2 + r.dirX * 8, r.baseY, yaw + Math.PI / 2);
      h.hold({ throttle: 1 }, 3);
      expect(across(me.pos) > r.width / 2 && across(me.pos) < 5, `the walker should stop at the side (${across(me.pos).toFixed(1)} m from its middle)`);

      h.cheatTeleport(r.x - r.dirX * 7, r.z - r.dirZ * 7, r.baseY, yaw);
      h.hold({ throttle: 1 }, 2);
      expect(me.pos.y > r.baseY + 2, `walking up the slope should still work (height ${me.pos.y.toFixed(1)})`);
    },
  },
];

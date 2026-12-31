import type { VehicleArchetypeId } from '../data/types';
import { resolvePlacementVec3 } from '../data/sites';
import { buildSolidColliders, distXZ, querySupportSurface, rampProfile } from '../sim/math';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import { settleBody } from '../sim/sprungBody';
import { createEmptyPlayerInput } from '../sim/botAI';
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
    name: 'ramps: a car that takes the plaza ramp at speed can stop on the mezzanine roof and reach its stash',
    run: (h) => {
      const stash = resolvePlacementVec3('secret_mezzanine_stash');
      for (const archetype of ['coupe', 'sedan'] as const) {
        const { car } = lineUp(h, archetype, 'ramp_plaza', -38);
        let landed = false;
        for (let i = 0; i < 480; i++) {
          landed ||= car.grounded && Math.abs(car.pos.y - stash.y) < 0.3;
          h.hold({ throttle: landed ? (car.speed > 0.5 ? -1 : 0) : car.speed < 22.5 ? 1 : 0 }, 1 / 60);
        }
        expect(landed && Math.abs(car.pos.y - stash.y) < 0.1, `the ${archetype} should stop on the roof (${JSON.stringify(car.pos)})`);
        expect(distXZ(car.pos, stash) < 12 && car.health === car.maxHealth, `the ${archetype} should be unhurt and near the stash`);
      }
    },
  },
  {
    name: 'ramps: the four roof jumps need speed: 60 km/h lands a sedan, a coupe and a van on the roof, 35 km/h does not (#642)',
    run: (h) => {
      const { city } = h.sim;
      for (const id of ['tideline_roof_jump', 'old_town_foundry_jump', 'exchange_terrace_jump', 'ramp_terrace_jump']) {
        const roof = city.buildings.find((b) => b.id === ramp(h, id).landingTargetId)!, top = roof.baseY + roof.height;
        expect(!city.ramps.some((r) => r.category === 'return' && !r.stairs && r.landingTargetId === roof.id), `${roof.name} should have no ramp straight up onto it`);
        for (const archetype of ['sedan', 'coupe', 'van'] as const) for (const kmh of [35, 60]) {
          const { r, car } = lineUp(h, archetype, id, -34);
          let flew = false, down = false;
          for (let i = 0; i < 600; i++) {
            const past = (car.pos.x - r.x) * r.dirX + (car.pos.z - r.z) * r.dirZ > r.length / 2;
            flew ||= past && !car.grounded;
            down ||= flew && car.grounded && car.vel.y > -0.6;
            h.hold({ throttle: down ? (car.speed > 0.5 ? -1 : 0) : car.speed < kmh / 3.6 ? 1 : 0 }, 1 / 60);
          }
          const where = `${id}, ${archetype} at ${kmh} km/h: ended at ${JSON.stringify(car.pos)}`;
          if (kmh === 35) {
            expect(car.pos.y < 0.5, `too slow should fall short (${where})`);
            // and it isn't stuck in the gap: it can turn out sideways
            const from = car.pos.x;
            for (let i = 0; i < 1500 && Math.abs(car.pos.x - from) < 9; i++) {
              const turned = Math.abs(Math.sin(car.yaw)) > 0.93, back = i % 150 >= 75;
              h.hold(turned ? { throttle: 0.6 } : { throttle: back ? -0.6 : 0.6, steer: back ? -1 : 1 }, 1 / 60);
            }
            expect(Math.abs(car.pos.x - from) >= 9, `and should be able to drive out of the gap (${where}, then ${JSON.stringify(car.pos)})`);
          } else expect(Math.abs(car.pos.y - top) < 0.4 && car.health > car.maxHealth * 0.9, `should land on the roof (${where}, health ${car.health})`);
        }
      }
    },
  },
  {
    name: 'ramps: a jumping car leaves nose up, comes down nose first, squats on its springs and settles (#515)',
    run: (h) => {
      const { car, r } = lineUp(h, 'sedan', 'ramp_canal_stunt', -46);
      const past = () => (car.pos.x - r.x) * r.dirX + (car.pos.z - r.z) * r.dirZ;
      for (let i = 0; i < 600 && (car.grounded || past() < r.length / 2); i++) h.hold({ throttle: 1 }, 1 / 60);
      expect(!car.grounded && car.pitch < -0.15, `it should leave the lip nose up (${car.pitch.toFixed(2)})`);
      let before = car.pitch;
      // the gas stays down, as a player's would: that must not tip the nose any further
      for (let i = 0; i < 300 && !car.grounded; i++) {
        before = car.pitch;
        h.hold({ throttle: 1 }, 1 / 60);
      }
      expect(before > 0.12 && before < 0.6, `it should come down nose first (${before.toFixed(2)})`);
      let lowest = Infinity, noseUp = 0, turn = 0, last = car.pitch;
      for (let i = 0; i < 60; i++) {
        h.hold({}, 1 / 60);
        lowest = Math.min(lowest, car.pos.y);
        noseUp = Math.min(noseUp, car.pitch);
        turn = Math.max(turn, Math.abs(car.pitch - last));
        last = car.pitch;
      }
      expect(lowest < -0.08 && lowest > -0.3, `it should squat on its springs without going into the road (${lowest.toFixed(2)} m)`);
      expect(noseUp > -0.09, `the nose shouldn't kick up as the tail lands (${noseUp.toFixed(2)})`);
      expect(turn < 0.12, `the body shouldn't snap level in one step (${turn.toFixed(2)})`);
      expect(Math.abs(car.pos.y) < 0.06 && Math.abs(car.pitch) < 0.05, `it should settle within a second (${car.pos.y.toFixed(2)} m, ${car.pitch.toFixed(2)})`);
    },
  },
  {
    name: 'driving (#515): a car rolled over the quay or a roof edge never stays hanging from it',
    run: (h) => {
      const { city } = h.sim;
      const car = h.sim.getLocalVehicle()!;
      const parked = { ...createEmptyPlayerInput(), handbrake: true }, solids = buildSolidColliders(city);
      const roof = city.buildings.find((b) => b.id === 'bldg_lab_terrace')!;
      const top = querySupportSurface(city, roof.x, roof.z, 9).y;
      const spots = [
        { x: 30, y: 0, z: city.canalMinZ, dir: 1 }, // synthetic fixture: the canal quay
        { x: roof.x, y: top, z: roof.z - roof.depth / 2, dir: -1 }, // synthetic fixture: the terrace's north edge
      ];
      for (const [i, edge] of spots.entries()) {
        for (const turn of [0, Math.PI, Math.PI / 2, Math.PI / 4]) {
          for (let past = -2; past <= 1.5; past += 0.25) {
            settleBody(car);
            car.pos = { x: edge.x, y: edge.y, z: edge.z + edge.dir * past };
            car.lastSafePos = { x: edge.x, y: edge.y, z: edge.z - edge.dir * 8 };
            car.vel = { x: 0, y: 0, z: 0 };
            car.yaw = turn;
            car.grounded = true;
            for (let i = 0; i < 240; i++) stepVehiclePhysics(car, parked, city, solids, 1 / 60);
            const tip = Math.max(Math.abs(car.pitch), Math.abs(car.roll));
            expect(tip < 0.5, `edge ${i}, turned ${turn.toFixed(1)}, ${past} m past: left hanging at ${(tip * 57.3).toFixed(0)} degrees (${JSON.stringify(car.pos)})`);
          }
        }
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
      expect(me.pos.y > r.baseY + 0.8, `walking up the slope should still work (height ${me.pos.y.toFixed(1)})`);
    },
  },
];

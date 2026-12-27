import type { Vec3 } from '../data/types';
import { getContainingInteriorBuilding, querySupportSurface } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Getting out of a car next to water, walls and drops (#475). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const at = (p: Vec3) => `(${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)})`;

/** Steer the driven car toward a point for one tick */
function steerTo(h: AgentHarness, x: number, z: number, throttle: number): void {
  const car = h.sim.getLocalVehicle()!;
  const off = Math.atan2(x - car.pos.x, z - car.pos.z) - car.yaw;
  const turn = Math.atan2(Math.sin(off), Math.cos(off));
  h.hold({ throttle, steer: Math.max(-1, Math.min(1, -turn * 2.5)) }, 1 / 60);
}

/** The player stands on dry ground and can walk away from here */
function expectFree(h: AgentHarness, where: string): void {
  const me = h.sim.getLocalAgent();
  expect(!me.vehicleId, `${where}: still in the car`);
  const spot = { ...me.pos };
  expect(!querySupportSurface(h.sim.city, spot.x, spot.z, spot.y).isWater, `${where}: standing on water at ${at(spot)}`);
  let best = 0;
  for (let k = 0; k < 8 && best < 2; k++) {
    me.pos = { ...spot };
    me.vel = { x: 0, y: 0, z: 0 };
    me.yaw = (k * Math.PI) / 4;
    h.hold({ throttle: 1 }, 1);
    best = Math.max(best, Math.hypot(me.pos.x - spot.x, me.pos.z - spot.z));
  }
  expect(best >= 2, `${where}: can only move ${best.toFixed(2)} m from ${at(spot)}`);
}

/** Put the player at the wheel of a parked starter sedan */
function parkAt(h: AgentHarness, pos: Vec3, yaw: number): void {
  if (!h.sim.getLocalVehicle()) h.press('enter_exit');
  h.cheatTeleport(pos.x, pos.z, pos.y, yaw);
  h.wait(0.2);
}

export const vehicleExitScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'vehicle exit: bailing out along the canal bank lands on dry ground (#475)',
    run: (h) => {
      if (!h.sim.getLocalVehicle()) h.press('enter_exit');
      h.goto('-20,106.7', { fast: true, radius: 3 });
      const car = h.sim.getLocalVehicle()!;
      for (let i = 0; i < 2400 && car.pos.x > -80; i++) {
        steerTo(h, car.pos.x - 12, Math.max(104.7, car.pos.z - 1.2), car.pos.z > 105.7 ? 0.35 : 1);
      }
      expect(car.speed > 15, `the car should still be moving fast, not ${car.speed.toFixed(1)} m/s`);
      h.press('enter_exit');
      h.wait(0.5);
      expectFree(h, 'canal bank');
    },
  },
  {
    name: 'vehicle exit: getting out beside an exit bridge barrier stays on the bridge (#475)',
    run: (h) => {
      for (const id of ['bridge_exit_central', 'bridge_exit_west']) {
        const b = h.sim.city.bridges.find((br) => br.id === id)!;
        const half = b.lengthX / 2;
        parkAt(h, { x: b.x + half - 2.1, y: b.topY, z: b.z }, Math.PI);
        h.press('enter_exit');
        h.wait(0.3);
        const me = h.sim.getLocalAgent();
        expect(Math.abs(me.pos.x - b.x) < half, `${id}: got out past the barrier at ${at(me.pos)}`);
        expectFree(h, id);
      }
    },
  },
  {
    name: 'vehicle exit: a wall beside the car is never crossed (#475)',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      let checked = 0;
      for (const id of ['bldg_clearing_bank', 'bldg_hideout_bay1', 'bldg_city_hall']) {
        const b = h.sim.city.buildings.find((x) => x.id === id);
        if (!b) continue;
        // parked along each side wall, at the corner away from its door, facing both ways
        for (const side of [-1, 1]) {
          const door = b.interior?.doorOffsets?.[side < 0 ? 'west' : 'east'] ?? 0;
          const end = door < 0 ? 1 : -1;
          for (const yaw of [0, Math.PI]) {
            const pos = { x: b.x + side * (b.width / 2 + 1.4), y: b.baseY, z: b.z + end * (b.depth / 2 - 3) };
            if (querySupportSurface(h.sim.city, pos.x, pos.z, pos.y).isWater) continue;
            if (h.sim.city.buildings.some((o) => o !== b && Math.abs(pos.x - o.x) < o.width / 2 + 1 && Math.abs(pos.z - o.z) < o.depth / 2 + 3)) continue;
            parkAt(h, pos, yaw);
            const home = getContainingInteriorBuilding(h.sim.city, h.sim.getLocalVehicle()!.pos)?.id;
            h.press('enter_exit');
            h.wait(0.1);
            expect(!me.vehicleId, `${id}: should be able to get out`);
            const now = getContainingInteriorBuilding(h.sim.city, me.pos)?.id;
            expect(now === home, `${id} side ${side} yaw ${yaw.toFixed(1)}: got out through the wall into ${now} at ${at(me.pos)}`);
            checked++;
          }
        }
      }
      expect(checked >= 4, `only ${checked} wall spots could be checked`);
    },
  },
  {
    name: 'vehicle exit: a player who ends up on water gets back to dry ground (#475)',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const c = h.sim.city;
      // open water midway between two exit bridges
      const [west, central] = ['bridge_exit_west', 'bridge_exit_central'].map((id) => c.bridges.find((b) => b.id === id)!);
      me.pos = { x: (west.x + central.x) / 2, y: 0, z: (c.canalMinZ + c.canalMaxZ) / 2 };
      expect(querySupportSurface(c, me.pos.x, me.pos.z, 0).isWater, 'the test spot should be water');
      h.wait(0.2);
      expectFree(h, 'mid-canal');
    },
  },
];

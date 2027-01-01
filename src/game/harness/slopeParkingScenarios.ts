import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import type { RampDef, VehicleState } from '../data/types';
import { querySupportSurface } from '../sim/math';
import type { GameSimulation } from '../sim/simulation';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { Page } from './savedSessionScenarios';

/** A car put down on a slope leans with it, instead of falling asleep level (#933). */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const SLOPES = ['ramp_plaza', 'ramp_canal_stunt', 'ring_street_works_kicker'];
const SEDAN = 'spawn_player_sedan';

/** Halfway up, pointing up the slope */
function spotOn(sim: GameSimulation, { x, z, dirX, dirZ }: RampDef) {
  return { x, z, baseY: querySupportSurface(sim.city, x, z, 50).y, yaw: Math.atan2(dirX, dirZ) };
}

function leansWithSlope(car: VehicleState, tilt: number, at: string): void {
  expect(Math.abs(car.pitch - tilt) < 0.02, `${at}: it should lean ${tilt.toFixed(3)}, not ${car.pitch.toFixed(3)}`);
}

/** Nose up the slope and left until it has settled: how it should always stand there */
function parkOn(sim: GameSimulation, wait: (sec: number) => void, id: string): { car: VehicleState; tilt: number } {
  const ramp = sim.city.ramps.find((r) => r.id === id)!;
  const { x, z, baseY, yaw } = spotOn(sim, ramp);
  const car = sim.vehicles.find((v) => v.id === SEDAN)!;
  Object.assign(car, { pos: { x, y: baseY, z }, yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0, pitch: 0, roll: 0, driverId: null, grounded: false });
  wait(3);
  expect(car.pitch < -0.1, `${id}: the slope should tip it nose up: ${car.pitch}`);
  return { car, tilt: car.pitch };
}

export const slopeParkingScenarios: { name: string; run: () => void }[] = [
  ...SLOPES.map((id) => ({
    name: `parked on a slope (#933): a car on ${id} still leans after a reload, and stays put`,
    run: () => withSavedCareer(() => {
      const page = new Page();
      if (page.me.vehicleId) page.h.press('enter_exit');
      const { car, tilt } = parkOn(page.sim, (sec) => page.h.wait(sec), id);
      const was = { ...car.pos };
      page.reload();
      expect(page.resumed, 'the session should resume');
      const back = page.sim.vehicles.find((v) => v.id === SEDAN)!;
      page.h.wait(2);
      leansWithSlope(back, tilt, id);
      const moved = Math.hypot(back.pos.x - was.x, back.pos.z - was.z);
      expect(moved < 0.1 && Math.abs(back.pos.y - was.y) < 0.05, `${id}: it moved ${moved.toFixed(2)} m`);
      page.h.dispose();
    }),
  })),
  {
    name: 'parked on a slope (#933): a car from the Key Rack leans with the ground it is put on',
    run: () => {
      const h = new AgentHarness({ seed: 7 }), { sim } = h;
      h.press('enter_exit');
      const { car, tilt } = parkOn(sim, (sec) => h.wait(sec), 'ramp_plaza');
      const node = spotOn(sim, sim.city.ramps.find((r) => r.id === 'ramp_plaza')!);
      const c = sim.career, home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      const { x, y, z } = getHideoutPlacementSlots(home)[0];
      c.placedHideoutItems.push({ id: 't_rack', kind: 'key_rack', value: 0, hideoutId: home.id, x, y, z, yaw: 0 });
      h.cheatStation('key_rack');
      h.screen('key', car.id);
      expect(!sim.vehicles.includes(car), `it should be stored: ${h.observe().events.at(-1)}`);
      (sim as unknown as { pickupSpot: () => typeof node }).pickupSpot = () => node; // today's spots are all flat
      h.screen('key', car.id);
      expect(sim.vehicles.includes(car), `it should be back outside: ${h.observe().events.at(-1)}`);
      h.wait(3);
      leansWithSlope(car, tilt, 'the Key Rack');
      h.dispose();
    },
  },
  {
    name: 'parked on a slope (#933): a car the police take off a slope stands level back where it started',
    run: () => {
      const h = new AgentHarness({ seed: 7 }), { sim } = h;
      h.press('enter_exit');
      const { car } = parkOn(sim, (sec) => h.wait(sec), 'ramp_plaza');
      Object.assign(car, { vel: { x: 0, y: 0, z: 0 }, speed: 0, pitchVel: 0, rollVel: 0, yawVel: 0 }); // at rest
      const start = sim.city.spawns.find((s) => s.id === car.id)!;
      (sim as unknown as { policeTake(c: VehicleState): void }).policeTake(car);
      expect(Math.hypot(car.pos.x - start.x, car.pos.z - start.z) < 0.1, 'it should be back where it started');
      h.wait(3);
      leansWithSlope(car, 0, 'the start spot');
      h.dispose();
    },
  },
];

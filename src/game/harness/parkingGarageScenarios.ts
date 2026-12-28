import type { AgentHarness } from './agentHarness';
import { bays, LANES } from '../data/parkingGarage';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { gpsRoute } from '../render/gpsMinimap';
import { createCameraCollisionWorld, sightBlockedByCity } from '../render/cameraCollision';
import { CameraRig } from '../render/cameraRig';
import { rampProfile } from '../sim/math';
import { driveLine, lineDriver, startOnLine, type LinePoint } from './driveLine';
import { garageLines } from './garageLines';

/** Driving through the three car parks at speed (#642). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Each car along the line at each speed: it gets there, touches nothing and stays on its wheels */
function drivesClean(h: AgentHarness, name: string, line: LinePoint[], speeds: number[], atLeast: number): void {
  for (const car of ['sedan', 'van', 'coupe'] as const) for (const kmh of speeds) {
    const r = driveLine(h, line, kmh, car);
    const how = `${name}, ${car} at ${kmh} km/h: ${r.seconds.toFixed(1)} s, average ${r.average.toFixed(0)}, slowest ${r.slowest.toFixed(0)} km/h`;
    expect(r.arrived && !r.fell, `should reach the far end (${how})`);
    expect(!r.hits.length, `should touch nothing (${how}, hit at ${JSON.stringify(r.hits)})`);
    expect(r.airborne < 0.1, `should stay on its wheels (${how}, ${r.airborne.toFixed(2)} s in the air)`);
    expect(r.average > kmh * atLeast, `should not have to crawl (${how})`);
  }
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'parking garages (#642): cars drive up, round and down the central car park at 40 to 60 km/h',
    run: (h) => drivesClean(h, 'central', garageLines(h.sim.city).central, [40, 50, 60], 0.88),
  },
  {
    name: 'parking garages (#642): cars drive up the central car park and over the scaffold bridge at speed',
    run: (h) => drivesClean(h, 'central to the bridge', garageLines(h.sim.city).centralBridge, [40, 60], 0.88),
  },
  {
    name: 'parking garages (#642): cars drive through the Exchange Garage and the Foundry deck at 40 to 60 km/h',
    run: (h) => {
      const lines = garageLines(h.sim.city);
      drivesClean(h, 'Exchange', lines.exchange, [40, 60], 0.94);
      drivesClean(h, 'Foundry', lines.foundry, [40, 60], 0.94);
    },
  },
  {
    name: 'parking garages (#642): the chase camera keeps the car in view all the way round',
    run: (h) => {
      const { sim } = h;
      const world = createCameraCollisionWorld(sim.city, sim.staticColliders, () => [], () => []);
      for (const [name, line] of Object.entries(garageLines(sim.city))) for (const archetype of ['sedan', 'van'] as const) {
        driveLine(h, line.slice(0, 2), 50, archetype); // a fresh car, and nobody about
        const car = sim.getLocalVehicle()!, rig = new CameraRig(16 / 9), driver = lineDriver(line, 50);
        rig.setCollisionWorld(world);
        startOnLine(car, line, 50);
        let hidden = 0, worst = 0;
        for (let input = driver.next(car); input; input = driver.next(car)) {
          sim.step(input, 1 / 60);
          rig.update(sim.getLocalAgent(), car, car, 1 / 60);
          const lens = rig.camera.position, { x, y, z } = car.pos;
          const near = Math.hypot(lens.x - x, lens.y - y, lens.z - z);
          expect(near > 3, `${name}, ${archetype}: the lens is ${near.toFixed(1)} m from the car at ${JSON.stringify(car.pos)}`);
          hidden = sightBlockedByCity(world, lens, { x, y: y + 1, z }) ? hidden + 1 / 60 : 0;
          worst = Math.max(worst, hidden);
        }
        expect(worst < 0.25, `${name}, ${archetype}: something hid the car for ${worst.toFixed(2)} s`);
      }
    },
  },
  {
    name: 'parking garages (#642): ramps climb 15 degrees at most, and parked cars leave the lanes free',
    run: (h) => {
      const { city } = h.sim;
      const drivable = city.ramps.filter((r) => r.id.startsWith('ramp_garage_') || ['exchange_garage_ramp', 'exchange_terrace_return', 'old_town_garage_ramp', 'old_town_foundry_return'].includes(r.id));
      expect(drivable.length === 8, `four ramps in the central car park and two in each of the others (${drivable.length})`);
      for (const r of drivable) {
        const steps = 200, rise = (i: number) => rampProfile(r, i / steps).rise;
        const steepest = Math.max(...Array.from({ length: steps }, (_, i) => rise(i + 1) - rise(i))) / (r.length / steps);
        expect(Math.atan(steepest) * 180 / Math.PI <= 15.01, `${r.name} climbs at ${(Math.atan(steepest) * 180 / Math.PI).toFixed(1)} degrees`);
      }
      const widest = Math.max(VEHICLE_ARCHETYPES.van.width, VEHICLE_ARCHETYPES.truck.width) / 2;
      for (const bay of bays) for (const [x, y, z] of [...LANES.up, ...LANES.down]) {
        if (Math.abs(y - bay.floor * 4) > 1) continue;
        const [along, side] = Math.abs(Math.sin(bay.yaw)) > 0.5 ? [x - bay.x, z - bay.z] : [z - bay.z, x - bay.x];
        expect(Math.hypot(Math.max(0, Math.abs(along) - 2.6), Math.max(0, Math.abs(side) - 1.23)) > widest, `the lane runs through a parking bay (${JSON.stringify({ x, y, z, bay })})`);
      }
    },
  },
  {
    name: 'parking garages (#642): the GPS leads a car off the roof of the central car park',
    run: (h) => {
      const { city } = h.sim;
      const roof = city.sites.find(({ id }) => id === 'garage_floors')!.nodes.roof;
      const start = LANES.down[4], far = city.sites.find(({ id }) => id === 'old_town_foundry')!.nodes.roof;
      const height = (n: object) => (n as { y?: number }).y ?? 0; // the points off a deck carry one, road corners don't
      const route = gpsRoute(city, { x: start[0], y: roof.baseY, z: start[2] }, far, []);
      const out = route.findIndex((n) => height(n) < 0.1);
      expect(out > 3, `the route should come down through the building first (${JSON.stringify(route.slice(0, 4))})`);
      const r = driveLine(h, route.slice(0, out + 1).map((n): LinePoint => [n.x, height(n), n.z]), 35);
      expect(r.arrived && !r.fell && !r.hits.length, `following it should bring a car down (${JSON.stringify(r)})`);
      expect(gpsRoute(city, { x: start[0], y: roof.baseY, z: start[2] }, far, [])[0].z < roof.z + 1, 'and it should not lead back past where the car is');
    },
  },
];

import type { PropAssetId } from '../data/propLibrary';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { querySupportSurface } from '../sim/math';
import { hookOn, newWinch, pulleyOf, vehicleHook } from '../sim/winch';
import { besideTraffic } from './carTheftScenarios';
import { yard } from './towingScenarios';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The tow truck on the open road with one of the street's own things set down behind it, and the hook on that */
function hookProp(asset: PropAssetId) {
  const y = yard('sedan', 38);
  const { h, sim, truck, behind } = y;
  const b = sim.props.bodies.find((x) => x.asset === asset)!;
  const to = { x: truck.pos.x - Math.sin(truck.yaw) * 11, y: truck.pos.y, z: truck.pos.z - Math.cos(truck.yaw) * 11 };
  const by = { x: to.x - b.rest.x, y: to.y - b.rest.y, z: to.z - b.rest.z };
  Object.assign(b.rest, to);
  Object.assign(b.box, { minX: b.box.minX + by.x, maxX: b.box.maxX + by.x, minY: b.box.minY + by.y, maxY: b.box.maxY + by.y, minZ: b.box.minZ + by.z, maxZ: b.box.maxZ + by.z });
  behind(truck, 0.9);
  h.press('interact');
  h.cheatTeleport(to.x + Math.sin(truck.yaw) * 1.6, to.z + Math.cos(truck.yaw) * 1.6, to.y, truck.yaw + Math.PI);
  expect(y.prompt().startsWith('[E] Hook the '), `next to the ${asset}: "${y.prompt()}"`);
  h.press('interact');
  expect(truck.winch?.on === `prop:${b.id}`, `the hook should be on it: ${JSON.stringify(truck.winch)}`);
  return { ...y, b, at: () => b.rigid?.pos ?? b.rest };
}

export const scenarios: { name: string; run: () => void }[] = [
  ...(['bench', 'bin', 'dumpster', 'pallet_stack'] as const).map((asset) => ({
    name: `tow anything (#865): a ${asset.replace('_', ' ')} comes in on the cable, drags along behind and stays where you leave it`,
    run: () => {
      const { h, truck, b, at, behind, drive, mode } = hookProp(asset);
      behind(truck, 0.9, 1.2);
      h.wait(7, { interactHeld: true });
      expect(gap(at(), pulleyOf(truck)) < 3.5 && mode() === 'hooked', `it should be at the truck's tail, not ${gap(at(), pulleyOf(truck)).toFixed(1)} m off (${mode()})`);
      drive();
      const from = { ...at() };
      h.wait(2.6, { throttle: 0.5 });
      expect(gap(at(), from) > 5 && mode() === 'hooked', `it should be dragged along: ${gap(at(), from).toFixed(1)} m, ${mode()}`);
      expect(Math.abs(at().y - truck.pos.y) < 2.5, `it should stay on the road: ${JSON.stringify(at())}`);
      h.wait(4, { handbrake: true });
      const clear = -((at().x - truck.pos.x) * Math.sin(truck.yaw) + (at().z - truck.pos.z) * Math.cos(truck.yaw)) - VEHICLE_ARCHETYPES.tow_truck.length / 2;
      expect(clear > 0.2, `braking shouldn't put it inside the truck: ${clear.toFixed(2)} m behind its tail`);
      h.press('drop');
      h.wait(3, { handbrake: true });
      const left = { ...at() };
      expect(mode() === 'home' && !b.hooked && gap(left, b.rest) > 5, 'let go, it should lie where it was dragged');
      h.wait(20, { handbrake: true });
      expect(gap(at(), left) < 0.5, 'and stay there');
      h.wait(80, { handbrake: true });
      expect(!b.rigid, 'and be back in its place later, like anything knocked over');
    },
  })),
  {
    name: 'tow anything (#865): a street lamp holds, and pulls the truck to it',
    run: () => {
      const { h, truck, b, drive } = hookProp('street_lamp');
      drive();
      const from = { ...truck.pos };
      h.wait(5, { winch: 1, throttle: -0.01 });
      expect(!b.rigid, 'it is bolted down');
      expect(gap(truck.pos, from) > 2, `the truck should come to it: ${gap(truck.pos, from).toFixed(1)} m`);
      h.wait(8, { throttle: 1 });
      expect(!b.rigid && gap(truck.pos, b.rest) < 45, 'and it never comes loose, whatever pulls');
    },
  },
  ...(['boat', 'plane'] as const).map((kind) => ({
    name: `tow anything (#865): a ${kind.replace('_', ' ')} drags on the cable`,
    run: () => {
      const { h, truck, car, behind, toNose, drive, mode } = yard(kind, 13);
      behind(truck, 0.9);
      h.press('interact');
      toNose();
      h.press('interact');
      expect(mode() === 'hooked', `the hook should be on it: ${mode()}`);
      behind(truck, 0.9, 1.5);
      h.wait(8, { interactHeld: true });
      expect(mode() === 'hooked', `it doesn't go on the lift: ${mode()}`);
      drive();
      const from = { ...car.pos };
      h.wait(3.2, { throttle: 0.6 });
      expect(gap(car.pos, from) > 4 && gap(car.pos, truck.pos) < 25, `it should come along: ${gap(car.pos, from).toFixed(1)} m, ${JSON.stringify(truck.winch)}`);
    },
  })),
  {
    name: 'tow anything (#865): a boat is hauled out of the water, and stays ashore',
    run: () => {
      const { h, sim, me, truck, car: boat, behind, drive, mode, prompt } = yard('boat', 13);
      // a beach: water 13 m behind the truck and nothing but land under it
      const { city } = sim, ground = (x: number, z: number) => querySupportSurface(city, x, z, city.waterY + 1);
      const wet = (x: number, z: number) => ground(x, z).isWater;
      const low = (x: number, z: number) => !wet(x, z) && ground(x, z).y < city.waterY + 1.6;
      let spot: { x: number; z: number; yaw: number } | null = null;
      for (let x = -city.worldHalfX + 40; x < city.worldHalfX - 40 && !spot; x += 6) for (let z = -city.worldHalfZ + 40; z < city.worldHalfZ - 40 && !spot; z += 6) {
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const at = (m: number) => [x + Math.sin(yaw) * m, z + Math.cos(yaw) * m] as const;
          const clear = sim.city.buildings.every((b) => Math.hypot(b.x - x, b.z - z) > 40);
          if (clear && [-9, -13, -17].every((m) => wet(...at(m))) && [-4, 0, 4, 8].every((m) => low(...at(m)))) { spot = { x, z, yaw }; break; }
        }
      }
      expect(spot, 'there should be a beach somewhere');
      const { x, z, yaw } = spot;
      Object.assign(truck, { pos: { x, y: ground(x, z).y, z }, yaw, vel: { x: 0, y: 0, z: 0 } });
      truck.lastSafePos = { ...truck.pos };
      truck.lastSafeYaw = yaw;
      Object.assign(boat, { pos: { x: x - Math.sin(yaw) * 13, y: city.waterY, z: z - Math.cos(yaw) * 13 }, yaw, vel: { x: 0, y: 0, z: 0 } });
      behind(truck, 0.9, 1.2);
      h.wait(1);
      expect(wet(boat.pos.x, boat.pos.z), 'it should be afloat');
      truck.winch = newWinch();
      truck.winch.mode = 'held';
      expect(hookOn(truck.winch, truck, vehicleHook(boat, 1)), 'the cable should reach');
      h.wait(10, { interactHeld: true });
      drive();
      for (let i = 0; i < 30 && wet(boat.pos.x, boat.pos.z); i++) h.wait(0.2, { throttle: 0.6 });
      h.wait(0.6, { throttle: 0.3 });
      expect(mode() === 'hooked' && !wet(boat.pos.x, boat.pos.z), `it should be ashore: ${JSON.stringify([boat.pos, truck.pos, truck.winch])}`);
      const left = { ...boat.pos };
      truck.winch.mode = 'home';
      truck.winch.on = undefined;
      h.wait(3);
      expect(gap(boat.pos, left) < 0.6 && boat.pos.y > city.waterY - 0.3, 'and stay where it was left');
      truck.driverId = null;
      me.vehicleId = boat.id;
      boat.driverId = me.id;
      h.wait(0.2);
      expect(prompt().includes('Beached'), `at its wheel you should be told: "${prompt()}"`);
    },
  },
  {
    name: 'tow anything (#865): a car is carried off with its driver in it, who brakes all the way',
    run: () => {
      const speeds = [false, true].map((driven) => {
        const { h, sim, me, truck, car, lift, drive, mode, prompt } = yard('sedan', 11, { ownerId: null, isPersonalOwned: false });
        if (driven) {
          const bot = sim.agents.find((a) => a.isBot && a.vehicleId && sim.vehicles.find((v) => v.id === a.vehicleId)?.driverId === a.id);
          expect(bot, 'someone should be driving in town');
          sim.vehicles.find((v) => v.id === bot.vehicleId)!.driverId = null;
          bot.vehicleId = car.id;
          bot.isFleetDriver = true;
          car.driverId = bot.id;
        }
        lift();
        expect(mode() === 'lifted', `it should be up on the lift: ${mode()}`);
        drive();
        h.wait(3, { throttle: 1 });
        expect(mode() === 'lifted' && gap(car.pos, truck.pos) < 8, `it should still be on: ${gap(car.pos, truck.pos).toFixed(1)} m`);
        const { speed } = truck;
        if (!driven) { // and from its own seat, you are told why it won't go
          truck.driverId = null;
          me.vehicleId = car.id;
          car.driverId = me.id;
          h.wait(0.2);
          expect(prompt().includes('Up on a tow truck'), `in the towed car: "${prompt()}"`);
        }
        return speed;
      });
      expect(speeds[1] > 3 && speeds[1] < speeds[0] - 1, `a driver on the brakes should slow you: ${speeds.map((s) => s.toFixed(1))}`);
    },
  },
  {
    name: 'tow anything (#865): the hook goes on a car waiting in traffic, its driver gets out, and it is a stolen one',
    run: () => {
      const { h, sim, me, truck, behind, prompt, mode } = yard();
      const { fleet, car } = besideTraffic(h);
      const at = (m: number) => ({ x: car.pos.x + Math.sin(car.yaw) * m, y: car.pos.y, z: car.pos.z + Math.cos(car.yaw) * m });
      Object.assign(truck, { pos: at(12), yaw: car.yaw, vel: { x: 0, y: 0, z: 0 } });
      truck.lastSafePos = { ...truck.pos };
      behind(truck, 0.9);
      h.press('interact');
      expect(mode() === 'held', 'you should have the hook');
      car.speed = 0;
      const nose = at(3);
      h.cheatTeleport(nose.x, nose.z, nose.y, car.yaw + Math.PI);
      car.speed = 0;
      expect(prompt().includes('the driver is inside'), `at the car: "${prompt()}"`);
      const was = { ...car.pos };
      h.press('interact');
      const got = sim.vehicles.find((v) => truck.winch!.on?.startsWith(`${v.id}:`));
      expect(got?.isStolen && got.ownerId === me.id && !got.driverId && gap(got.pos, was) < 2, `that car should be on the hook: ${JSON.stringify(truck.winch)}`);
      expect(fleet.cars.length === 15 && me.vehicleId === null, 'traffic goes on, and you are still on foot');
    },
  },
];

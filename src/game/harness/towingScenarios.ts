import type { PlayerInput, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import { normalizeAngle } from '../sim/math';
import { RACK_CARS } from '../sim/wreckedCar';
import { TOW_TRUCK_COST, TOW_TRUCK_ID } from '../sim/wreckerYard';
import { SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** A tow truck on the open road where your own car starts, with something parked `back` metres behind it, nose towards it */
export function yard(kind: VehicleArchetypeId = 'sedan', back = 11, change: Partial<VehicleState> = {}) {
  const h = new AgentHarness(), { sim } = h;
  const me = sim.getLocalAgent(), own = sim.getLocalVehicle()!;
  const at = { ...own.pos }, yaw = own.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
  h.press('enter_exit');
  const spawn = (k: VehicleArchetypeId, behind: number, more: Partial<VehicleState>) => {
    const pos = { x: at.x - fx * behind, y: at.y, z: at.z - fz * behind };
    const v = sim.spawnPlayerVehicle(k, pos, yaw);
    return Object.assign(v, { yaw, pos, lastSafePos: { ...pos }, lastSafeYaw: yaw, ownerId: me.id, locked: false, ...more });
  };
  sim.vehicles = sim.vehicles.filter((v) => v === own || gap(v.pos, at) > 40);
  own.pos.x += fz * 60; // out of the way
  own.lastSafePos = { ...own.pos };
  const truck = spawn('tow_truck', 0, { label: 'Harbor Wrecker', isPersonalOwned: true });
  const car = spawn(kind, back, { label: 'Dead Sedan', ...change });
  const behind = (v: VehicleState, m: number, side = 0) => {
    const d = VEHICLE_ARCHETYPES[v.archetype].length / 2 + m;
    h.cheatTeleport(v.pos.x - Math.sin(v.yaw) * d + Math.cos(v.yaw) * side, v.pos.z - Math.cos(v.yaw) * d - Math.sin(v.yaw) * side, v.pos.y, v.yaw);
  };
  /** Beside the front end of the car */
  const toNose = () => {
    const d = VEHICLE_ARCHETYPES[car.archetype].length / 2 + 0.7;
    h.cheatTeleport(car.pos.x + Math.sin(car.yaw) * d, car.pos.z + Math.cos(car.yaw) * d, car.pos.y, car.yaw + Math.PI);
  };
  const mode = () => truck.winch?.mode ?? 'home';
  const until = (done: () => boolean, input: Partial<PlayerInput>, most: number) => {
    for (let t = 0; t < most; t += 0.1) {
      if (done()) return true;
      h.wait(0.1, input);
    }
    return done();
  };
  const prompt = () => h.observe().prompt ?? '';
  /** Hook in hand, onto the car, and up on the lift */
  const lift = () => {
    behind(truck, 0.9);
    h.press('interact');
    toNose();
    h.press('interact');
    behind(truck, 0.9, 1.2);
    expect(until(() => mode() === 'lifted', { interactHeld: true }, 20), `it should come up on the lift: ${JSON.stringify(truck.winch)}`);
    h.wait(1.5);
  };
  const drive = () => {
    h.cheatTeleport(truck.pos.x + Math.cos(truck.yaw) * 1.8, truck.pos.z - Math.sin(truck.yaw) * 1.8, truck.pos.y, truck.yaw - Math.PI / 2);
    h.press('enter_exit');
    expect(truck.driverId === me.id, 'you should be able to get in the truck');
  };
  return { mode, h, sim, me, truck, car, behind, toNose, until, prompt, lift, drive };
}

export const scenarios: { name: string; run: () => void }[] = [
  {
    name: 'towing (#865): take the hook, walk it to a wreck, reel it in, and drive off with it on the lift',
    run: () => {
      const { mode, h, me, truck, car, behind, toNose, until, prompt, drive } = yard('sedan', 11, { health: 0, disabled: true });
      behind(truck, 0.9);
      expect(prompt().includes('Take the tow hook'), `at the back of the truck: "${prompt()}"`);
      h.press('interact');
      expect(mode() === 'held' && truck.winch?.by === me.id, 'the hook should be in your hands');
      toNose();
      h.wait(0.2);
      expect(prompt().includes('Hook the Dead Sedan'), `at its nose: "${prompt()}"`);
      h.press('interact');
      expect(mode() === 'hooked', 'the hook should be on it');
      behind(truck, 0.9, 1.2);
      h.wait(0.2);
      expect(prompt().includes('Reel in'), `back at the winch: "${prompt()}"`);
      const from = { ...car.pos };
      h.wait(1, { interactHeld: true });
      expect(gap(car.pos, from) > 0.5, 'holding [E] should draw it in');
      h.wait(0.6);
      const still = { ...car.pos };
      h.wait(1);
      expect(gap(car.pos, still) < 0.3, 'and it should stop when you let go');
      expect(until(() => mode() === 'lifted', { interactHeld: true }, 20), `it should come up on the lift: ${JSON.stringify(truck.winch)}`);
      h.wait(1.5);
      expect(car.pitch < -0.03, `its nose should be off the ground: ${car.pitch}`);
      drive();
      const start = { ...truck.pos };
      h.wait(6, { throttle: 1 });
      expect(gap(truck.pos, start) > 25, `the truck only got ${gap(truck.pos, start).toFixed(1)} m`);
      expect(gap(truck.pos, car.pos) < 8 && mode() === 'lifted', `the wreck should be behind it: ${gap(truck.pos, car.pos).toFixed(1)} m`);
      until(() => Math.abs(truck.speed) < 0.3, { handbrake: true }, 10);
      expect(prompt().includes('Set it down') || Math.abs(truck.speed) > 3, `in the seat: "${prompt()}"`);
      h.press('drop');
      h.wait(1.5);
      expect(!truck.winch?.on && Math.abs(car.pitch) < 0.06, `[G] should set it down flat: ${car.pitch}`);
      const left = { ...car.pos };
      h.wait(2, { throttle: 1 });
      expect(gap(car.pos, left) < 0.6, 'and leave it there');
    },
  },
  {
    name: 'towing (#865): [G] drops the hook, the cable winds home, and getting in a car lets go of it',
    run: () => {
      const { mode, h, truck, behind, toNose, until, drive } = yard();
      behind(truck, 0.9);
      h.press('interact');
      toNose();
      h.wait(0.2);
      expect(truck.winch!.out > 4, 'the cable should follow you');
      h.press('drop');
      expect(mode() === 'home', 'you should have let go');
      expect(until(() => truck.winch!.out === 0, {}, 5), 'and the hook should be wound home');
      behind(truck, 0.9);
      h.press('interact');
      expect(mode() === 'held', 'it can be taken again');
      h.press('interact');
      expect(mode() === 'home', '[E] at the truck puts it back');
      h.press('interact');
      drive();
      h.wait(0.1);
      expect(mode() === 'home', 'nobody drives with the hook in their hands');
    },
  },
  {
    name: 'towing (#865): set down where it was lifted, a car comes back onto all four wheels',
    run: () => {
      const { mode, h, car, lift } = yard();
      lift();
      expect(car.pitch < -0.03, `its nose should be up: ${car.pitch}`);
      h.press('interact');
      h.wait(1.5);
      expect(mode() === 'home' && Math.abs(car.pitch) < 0.03, `[E] should set it down flat: ${mode()}, ${car.pitch}`);
    },
  },
  {
    name: 'towing (#865): the winch works from the seat too, and a car on the cable follows without the lift',
    run: () => {
      const { mode, h, truck, car, behind, toNose, until, drive } = yard('sedan', 12);
      behind(truck, 0.9);
      h.press('interact');
      toNose();
      h.press('interact');
      drive();
      const far = gap(truck.pos, car.pos);
      h.wait(3, { winch: 1 });
      expect(gap(truck.pos, car.pos) < far - 1.5, '[Q] should reel it in');
      const out = truck.winch!.out;
      h.wait(1, { winch: -1 });
      expect(truck.winch!.out > out + 1, '[Z] should let cable out');
      const from = { ...car.pos };
      h.wait(5, { throttle: 0.5 });
      expect(mode() === 'hooked' && gap(car.pos, from) > 8, `it should be dragged along: ${gap(car.pos, from).toFixed(1)} m, ${JSON.stringify(truck.winch)}`);
      until(() => Math.abs(truck.speed) < 0.3, { handbrake: true }, 10);
    },
  },
  {
    name: 'towing (#865): someone else’s car on the hook is a stolen one, your own is not, and the Chop Shop buys it off the lift',
    run: () => {
      const mine = yard();
      mine.lift();
      expect(!mine.car.isStolen, 'your own car is still yours');
      const { mode, h, sim, truck, car, lift, drive } = yard('coupe', 11, { ownerId: null, isPersonalOwned: false });
      lift();
      expect(car.isStolen, 'a stranger’s car on your hook is stolen');
      drive();
      const chop = sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      const by = { x: chop.x - truck.pos.x, z: chop.z - truck.pos.z };
      for (const v of [truck, car]) { v.pos.x += by.x; v.pos.z += by.z; v.lastSafePos = { ...v.pos }; }
      h.wait(0.3);
      expect(h.observe().prompt?.includes(`Sell ${car.label}`), `at the Chop Shop: "${h.observe().prompt}"`);
      const cash = sim.career.cleanCash;
      h.press('interact');
      expect(sim.career.cleanCash > cash, 'they should pay for it');
      expect(truck.driverId && !truck.winch!.on, 'you stay in the truck, with an empty hook');
    },
  },
  {
    name: 'towing (#865): nothing is flung or lost on a rough drive with a van on the lift',
    run: () => {
      const { mode, h, truck, car, lift, drive } = yard('van', 12);
      lift();
      drive();
      let worst = 0, bend = 0;
      for (let i = 0; i < 40; i++) {
        h.wait(0.5, { throttle: i % 8 === 7 ? -1 : 1, steer: Math.sin(i / 2), handbrake: i % 11 === 10 });
        worst = Math.max(worst, Math.hypot(car.vel.x, car.vel.z));
        if (mode() === 'lifted') bend = Math.max(bend, Math.abs(normalizeAngle(car.yaw - truck.yaw)));
      }
      expect(mode() === 'lifted', 'the van should still be on');
      expect(gap(truck.pos, car.pos) < 9, `it is ${gap(truck.pos, car.pos).toFixed(1)} m away`);
      expect(worst < 30 && bend < 1.4, `speed ${worst.toFixed(1)}, bend ${bend.toFixed(2)}`);
    },
  },
  {
    name: 'towing (#865): the Auto Bay repairs your own wreck while it is up on the lift',
    run: () => {
      const { h, sim, truck, car, lift, drive } = yard('sedan', 11, { health: 0, disabled: true, isPersonalOwned: true });
      lift();
      drive();
      const bay = sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray')!;
      const by = { x: bay.x - truck.pos.x, z: bay.z - truck.pos.z };
      for (const v of [truck, car]) { v.pos.x += by.x; v.pos.z += by.z; v.lastSafePos = { ...v.pos }; }
      sim.career.cleanCash = 5000;
      h.wait(0.2);
      expect(h.observe().prompt?.includes('repairs'), `at the Auto Bay: "${h.observe().prompt}"`);
      h.press('interact');
      h.screen('repair');
      expect(car.health === car.maxHealth && !car.disabled && sim.career.cleanCash < 5000, `the wreck should be fixed: ${car.health}, $${sim.career.cleanCash}`);
    },
  },
  {
    name: 'towing (#865): closing the game mid-tow leaves both on their wheels where you had got to, one of each',
    run: () => withSavedCareer(() => {
      const first = yard('sedan', 11, { health: 0, disabled: true, isPersonalOwned: true });
      const session = new SavedSession(first.sim, () => 1000);
      session.start();
      first.lift();
      first.drive();
      first.h.wait(5, { throttle: 1 });
      const left = { ...first.car.pos }, { id } = first.car;
      session.leave();
      const h = new AgentHarness();
      new SavedSession(h.sim, () => 4000).start();
      const cars = h.sim.vehicles.filter((v) => v.id === id);
      expect(cars.length === 1, `there are ${cars.length} of it`);
      h.wait(1);
      expect(gap(cars[0].pos, left) < 8, `it is ${gap(cars[0].pos, left).toFixed(1)} m from where you left it`);
      expect(Math.abs(cars[0].pitch) < 0.06 && cars[0].grounded, `it should stand flat: ${cars[0].pitch}`);
      expect(h.sim.vehicles.filter((v) => v.archetype === 'tow_truck').length === 1, 'and one truck');
    }),
  },
  {
    name: 'towing (#865): the wrecker yard sells one tow truck for Clean Cash, and it hangs on the Key Rack and comes back next time',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ roomId: 'wrecker-yard' }), { sim } = h, c = sim.career;
      h.press('enter_exit');
      const at = resolveCityPlacementVec3(sim.city, 'wrecker_yard_counter');
      h.cheatTeleport(at.x, at.z, at.y, Math.PI);
      c.cleanCash = TOW_TRUCK_COST - 1;
      expect(h.observe().prompt?.includes('needs $12,000'), `short of cash: "${h.observe().prompt}"`);
      h.press('interact');
      expect(c.cleanCash === TOW_TRUCK_COST - 1, 'nothing should be charged');
      c.cleanCash = TOW_TRUCK_COST + 500;
      h.press('interact');
      const truck = sim.vehicles.find((v) => v.id === TOW_TRUCK_ID);
      expect(truck?.archetype === 'tow_truck' && truck.ownerId === sim.getLocalAgent().id && c.cleanCash === 500, 'it should be yours, and paid for');
      c.cleanCash = 50_000;
      h.press('interact');
      expect(c.cleanCash === 50_000 && sim.vehicles.filter((v) => v.archetype === 'tow_truck').length === 1, 'one is enough');
      truck.health = 77;
      h.wait(2);
      const next = new AgentHarness({ roomId: 'wrecker-yard' }).sim.vehicles.find((v) => v.id === TOW_TRUCK_ID);
      expect(next && Math.abs(next.health - 77) < 1, `it should be there next time, as you left it: ${next?.health}`);
      expect(RACK_CARS.includes(TOW_TRUCK_ID), 'and have a key on the rack');
    }),
  },
];

import { withSavedCareer } from './saveFixture';
import type { AgentState, VehicleState } from '../data/types';
import { wantsOut } from '../sim/crewOnFoot';
import { HOSPITAL_BILL } from '../sim/hospital';
import { AgentHarness } from './agentHarness';

/** Police and gang drivers step out of their cars on foot (#461). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}


/** You on foot in an open street, hands empty, and only one crew car left in town, parked `gap` m away */
function setUp(h: AgentHarness, pick: (a: AgentState) => boolean, gap: number): { me: AgentState; bot: AgentState; car: VehicleState } {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  // Stand in the street in front of the first police dispatch point: in the city, where the police work
  const sp = h.sim.city.spawns.find((s) => s.id === 'spawn_police_1')!;
  const yaw = sp.yaw ?? 0;
  h.cheatTeleport(sp.x + Math.sin(yaw) * gap, sp.z + Math.cos(yaw) * gap, sp.baseY, yaw + Math.PI);
  h.wait(0.2);
  const me = h.sim.getLocalAgent();
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  me.health = 100;
  const bot = h.sim.agents.find((a) => a.isBot && !a.isFleetDriver && a.vehicleId && pick(a))!;
  expect(bot, 'there should be a crew driver to test');
  // Park every other police and gang car far away so only this crew is in play
  for (const a of h.sim.agents) {
    if (a === bot || !a.isBot || a.isFleetDriver) continue;
    a.alive = false;
  }
  const car = h.sim.vehicles.find((v) => v.id === bot.vehicleId)!;
  car.pos = { x: sp.x, y: sp.baseY, z: sp.z };
  car.yaw = yaw;
  car.vel = { x: 0, y: 0, z: 0 };
  car.speed = 0;
  bot.pos = { ...car.pos };
  return { me, bot, car };
}

/** Step until `done` or `sec` runs out; returns the seconds it took, or Infinity */
function until(h: AgentHarness, sec: number, done: () => boolean): number {
  for (let t = 0; t < sec; t += 0.1) {
    if (done()) return t;
    h.wait(0.1);
  }
  return done() ? sec : Infinity;
}

export const crewOnFootScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'crew on foot (#461): at Heat 1 a cop steps out of the cruiser, runs up and arrests you',
    run: (h) => {
      const { me, bot } = setUp(h, (a) => a.isPolice, 9);
      h.sim.career.heat = 1;
      h.sim.career.dirtyCash = 0;
      const out = until(h, 1, () => !bot.vehicleId);
      expect(out < Infinity, 'the cop should get out of the stopped cruiser');
      expect(bot.slots.some((id) => id && h.sim.items.some((i) => i.id === id && i.kind === 'sidearm')), 'the cop should have a pistol in hand');
      let closest = Infinity;
      const start = { ...me.pos };
      const busted = until(h, 12, () => {
        closest = Math.min(closest, Math.hypot(bot.pos.x - me.pos.x, bot.pos.z - me.pos.z));
        return Math.hypot(me.pos.x - start.x, me.pos.z - start.z) > 30;
      });
      expect(closest < 2, `the cop should run right up to you (closest ${closest.toFixed(1)} m)`);
      expect(busted < Infinity && h.sim.career.heat === 0, 'standing still next to the cop should get you busted');
      expect(!h.sim.shotEvents.some((e) => e.shooterId === bot.id), 'below Heat 3 the cop arrests, never shoots');
    },
  },
  {
    name: 'crew on foot (#461): at Heat 3 a cop on foot shoots, and the hits hurt you',
    run: (h) => {
      const { me, bot } = setUp(h, (a) => a.isPolice, 12);
      h.sim.career.heat = 3;
      expect(until(h, 1, () => !bot.vehicleId) < Infinity, 'the cop should get out');
      // Keep away from the bust radius so this is about the shooting
      until(h, 6, () => me.health < 100);
      expect(h.sim.shotEvents.some((e) => e.shooterId === bot.id && e.kind === 'shot'), 'the cop should fire at you');
      expect(me.health < 100, `a hit should cost health (now ${me.health})`);
    },
  },
  {
    name: 'crew on foot (#461, #47): a hostile gang jumps out and shoots you down; at the hospital they have taken your dirty cash, Wallet and illicit goods (ADR-015), it stays taken after a reload, and they leave',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ seed: 11 });
      const { me, bot, car } = setUp(h, (a) => !!a.gang, 14);
      // Keep the player in clear sight on the driver side of the parked car.
      me.pos.x -= 4;
      h.sim.career.heat = 0;
      h.sim.career.dirtyCash = 750;
      h.sim.career.cleanCash = 300;
      h.sim.career.bankCash = 5000;
      bot.botHostileToLocal = true;
      expect(until(h, 1, () => !bot.vehicleId) < Infinity, 'the gang driver should jump out when you are on foot nearby');
      const down = until(h, 40, () => !!h.sim.career.critical);
      expect(down < Infinity, 'the gang should keep shooting until you go down');
      expect(h.sim.knockdown.down && me.health === 0, `you lie there (health ${me.health})`);
      expect(!bot.botHostileToLocal, 'the gang stands down once you are down');
      const shotsAtDown = h.sim.shotEvents.filter((e) => e.shooterId === bot.id).length;
      h.wait(1);
      expect(h.sim.shotEvents.filter((e) => e.shooterId === bot.id).length === shotsAtDown, 'no shots at you once you are down');
      h.wait(2);
      h.press('interact');
      h.wait(0.1);
      const woke = h.sim.getLocalAgent();
      expect(woke.alive && woke.health === 100 && !h.sim.career.critical, 'you wake at the hospital');
      expect(h.sim.career.dirtyCash === 0, 'the dirty cash on you is gone');
      expect(h.sim.career.cleanCash === 0, `the gang took your Wallet ($${h.sim.career.cleanCash} left)`);
      expect(h.sim.career.bankCash === 5000 - HOSPITAL_BILL, `the hospital bill comes out of the Bank ($${h.sim.career.bankCash})`);
      expect(!h.sim.items.some((i) => i.kind === 'cash_dirty' && !i.holderId && !i.consumed), 'no dirty cash is left on the ground to pick back up');
      expect(until(h, 25, () => bot.vehicleId === car.id) < Infinity, 'the gang member should walk back and drive off');
      h.dispose();

      const reloaded = new AgentHarness({ seed: 11 });
      expect(reloaded.sim.career.dirtyCash === 0 && reloaded.sim.career.cleanCash === 0, `a reload must not give the cash back: $${reloaded.sim.career.dirtyCash} dirty, $${reloaded.sim.career.cleanCash} Wallet`);
      reloaded.dispose();
    }),
  },
  {
    name: 'crew on foot (#461): get far enough away and the cop goes back to the cruiser',
    run: (h) => {
      const { me, bot, car } = setUp(h, (a) => a.isPolice, 9);
      h.sim.career.heat = 1;
      expect(until(h, 1, () => !bot.vehicleId) < Infinity, 'the cop should get out');
      h.wait(2.5);
      // Lose them: Heat gone and well out of range
      h.sim.career.heat = 0;
      me.pos = { ...me.pos, x: me.pos.x + Math.sin(me.yaw) * 60, z: me.pos.z + Math.cos(me.yaw) * 60 };
      expect(until(h, 25, () => bot.vehicleId === car.id) < Infinity, 'the cop should walk back and get in');
      expect(car.driverId === bot.id, 'the cop should be driving the cruiser again');
    },
  },
  {
    name: 'crew on foot (#461): nobody gets out while you drive past, or of a moving car',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const cop = h.sim.agents.find((a) => a.isPolice && a.vehicleId)!;
      const gang = h.sim.agents.find((a) => a.gang && a.vehicleId)!;
      const copCar = h.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
      const gangCar = h.sim.vehicles.find((v) => v.id === gang.vehicleId)!;
      const parked = (c: VehicleState): VehicleState => ({ ...c, pos: { ...me.pos, z: me.pos.z + 8 }, speed: 0 });
      const fastCar = { ...copCar, speed: 20 } as VehicleState;
      const yourCar = { ...copCar, speed: 15 } as VehicleState;
      expect(wantsOut(cop, parked(copCar), { local: me, localCar: null, heat: 1, inOutskirts: false }), 'a cop gets out near you with Heat');
      expect(!wantsOut(cop, parked(copCar), { local: me, localCar: null, heat: 3, inOutskirts: true }), 'police stay in their cars in the Outskirts');
      expect(!wantsOut(cop, parked(copCar), { local: me, localCar: null, heat: 0, inOutskirts: false }), 'no Heat, no stepping out');
      expect(!wantsOut(cop, parked(copCar), { local: me, localCar: yourCar, heat: 2, inOutskirts: false }), 'not while you are driving past');
      expect(!wantsOut(cop, { ...parked(copCar), speed: fastCar.speed }, { local: me, localCar: null, heat: 2, inOutskirts: false }), 'not from a moving car');
      const angry = { ...gang, botHostileToLocal: true };
      me.vehicleId = null;
      me.pos.z = h.sim.city.spawns.find(s => s.id === 'spawn_police_1')!.z;
      h.sim.rideAlong.car = { ...yourCar, speed: 29 };
      h.sim.career.heat = 2;
      const passenger = h.sim['crewContext'](me);
      expect(!passenger.inOutskirts && !wantsOut(cop, parked(copCar), passenger), 'police stay seated as a passenger rides past');
      expect(!wantsOut(angry, parked(gangCar), passenger), 'gangs stay seated as a passenger rides past');
      h.sim.rideAlong.car = null;
      expect(wantsOut(angry, parked(gangCar), { local: me, localCar: null, heat: 0, inOutskirts: false }), 'a hostile gang gets out when you are on foot');
      expect(!wantsOut({ ...gang, botHostileToLocal: false }, parked(gangCar), { local: me, localCar: null, heat: 0, inOutskirts: false }), 'a calm gang stays in the car');
      expect(!wantsOut(angry, parked(gangCar), { local: me, localCar: yourCar, heat: 0, inOutskirts: false }), 'gangs only get out when you are on foot');
    },
  },
  {
    name: 'crew on foot (#675): a police officer paths cleanly around the cruiser both chasing and returning',
    run: (h) => {
      const { me, bot, car } = setUp(h, (a) => a.isPolice, 9);
      // Put the player on the passenger side directly across the cruiser from the driver's door
      const rx = Math.cos(car.yaw);
      const rz = -Math.sin(car.yaw);
      h.cheatTeleport(car.pos.x - rx * 3.2, car.pos.z - rz * 3.2, car.pos.y, car.yaw);
      h.sim.career.heat = 2;
      h.sim.career.dirtyCash = 0;

      // 1. Officer dismounts on driver side and must route around the cruiser to reach arrest range
      expect(until(h, 1, () => !bot.vehicleId) < Infinity, 'the cop should step out of the cruiser');
      let closest = Infinity;
      const reached = until(h, 10, () => {
        const d = Math.hypot(bot.pos.x - me.pos.x, bot.pos.z - me.pos.z);
        closest = Math.min(closest, d);
        return d < 1.8;
      });
      expect(reached < Infinity, `the cop should walk around the cruiser to reach the player on the passenger side (closest ${closest.toFixed(2)} m)`);

      // 2. Drop heat, move player away so the cop returns from the passenger side back around to the driver's door
      h.wait(2.2);
      h.sim.career.heat = 0;
      bot.pos = { x: car.pos.x - rx * 2.5, y: car.pos.y, z: car.pos.z - rz * 2.5 };
      bot.vel = { x: 0, y: 0, z: 0 };
      h.cheatTeleport(car.pos.x + Math.sin(car.yaw) * 60, car.pos.z + Math.cos(car.yaw) * 60, car.pos.y, car.yaw);
      const returned = until(h, 15, () => bot.vehicleId === car.id);
      expect(returned < Infinity, 'the cop should walk around the cruiser from the passenger side and re-enter the driver seat');
    },
  },
];

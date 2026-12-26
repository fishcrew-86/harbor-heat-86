import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import { journal } from '../render/burnerPhone';
import { CAR_THEFT, CHOP_PIN, chopPay } from '../sim/carTheft';
import type { Bake } from '../sim/pedestrianNav';
import { createPopulation } from '../sim/pedestrians';
import { TrafficFleet, trafficKind, trafficPaint } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';

/** Stealing cars out of traffic for the chop shop (#397) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** On foot beside a car in traffic, which stops for you, on the driver's side and facing it */
export function besideTraffic(h: AgentHarness, speed = 0) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(h.sim.city);
  h.sim.population = createPopulation(data, crossings);
  const fleet = h.sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
  const me = h.sim.getLocalAgent();
  const clear = (c: (typeof fleet.cars)[number]) => Math.min(...h.sim.vehicles.map((v) => Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z)));
  const car = fleet.cars.reduce((a, b) => (clear(b) > clear(a) ? b : a));
  car.speed = speed;
  me.pos = { x: car.pos.x + Math.cos(car.yaw) * 1.8, y: car.pos.y, z: car.pos.z - Math.sin(car.yaw) * 1.8 };
  me.vel = { x: 0, y: 0, z: 0 };
  me.yaw = Math.atan2(car.pos.x - me.pos.x, car.pos.z - me.pos.z);
  return { me, fleet, car };
}

const prompt = (h: AgentHarness): string => String(h.sim.getSnapshot().contextPrompt ?? '');

export const carTheftScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'car theft (#397): [E] at a slow car in traffic takes it, throws the driver out and leaves the town as full as it was',
    run: (h) => {
      const { fleet, car } = besideTraffic(h);
      const { id } = car, was = { ...car.pos }, kind = trafficKind(id);
      expect(prompt(h).includes('Steal the'), `the prompt should offer the car, not "${prompt(h)}"`);
      h.press('interact');
      const mine = h.sim.getLocalVehicle();
      expect(mine?.isStolen && mine.archetype === kind && mine.color === trafficPaint(id), 'you should be at the wheel of that very car');
      expect(Math.hypot(mine.pos.x - was.x, mine.pos.z - was.z) < 1.5, 'the car should stay where it was');
      expect(fleet.cars.length === 15 && Math.hypot(car.pos.x - was.x, car.pos.z - was.z) > 90, 'its place in traffic should start again far away');
      const driver = h.sim.population!.people.find((p) => Math.hypot(p.pos.x - was.x, p.pos.z - was.z) < 4);
      expect(driver?.call && !driver.call.identifies, 'the driver should be out on the street and about to phone it in');
      expect(h.sim.career.heat === 0, 'nobody has reported it yet, so no Heat');
      // you drive off, which clears their way to the pavement
      h.wait(8, { throttle: 1 });
      const off = Math.hypot(driver.pos.x - was.x, driver.pos.z - was.z);
      expect(off > 2 && h.sim.population!.onPavement(driver.pos.x, driver.pos.z), `the driver should have run to the pavement, not be ${off.toFixed(1)} m off in the road`);
    },
  },
  {
    name: 'car theft (#397): the driver\'s call opens a Search Zone where it happened, and stopping them stops the call',
    run: (h) => {
      const run = (silence: boolean) => {
        const { car } = besideTraffic(h);
        const was = { ...car.pos };
        for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
        // nobody else about: only the driver can report it
        h.press('interact');
        const driver = h.sim.population!.people.find((p) => p.call && Math.hypot(p.pos.x - was.x, p.pos.z - was.z) < 4);
        expect(driver, 'no driver on the street');
        for (const p of h.sim.population!.people) if (p !== driver) p.call = undefined;
        if (silence) driver.call = undefined;
        h.wait(20);
        const zones = h.sim.perception.zones.filter((z) => Math.hypot(z.pos.x - was.x, z.pos.z - was.z) < 5).length;
        h.sim.perception.zones.length = 0;
        return zones;
      };
      expect(run(false) === 1, 'the driver\'s call should open one Search Zone at the theft');
      expect(run(true) === 0, 'without the call there should be none');
    },
  },
  {
    name: 'car theft (#397): a car going at speed, one out of reach and one behind you cannot be taken',
    run: (h) => {
      const { me, car } = besideTraffic(h, CAR_THEFT.maxSpeed + 3);
      expect(!prompt(h).includes('Steal the'), 'not from a moving car');
      car.speed = 0;
      expect(prompt(h).includes('Steal the'), 'a stopped one can be');
      const beside = { ...me.pos };
      const out = CAR_THEFT.reach + 1;
      me.pos = { x: car.pos.x + Math.cos(car.yaw) * out, y: car.pos.y, z: car.pos.z - Math.sin(car.yaw) * out };
      expect(!prompt(h).includes('Steal the'), 'not from across the road');
      me.pos = beside;
      me.alive = false;
      expect(!prompt(h).includes('Steal the'), 'not when down');
      me.alive = true;
    },
  },
  {
    name: 'chop shop (#397): pays Dirty Cash by class and condition, keeps the car, and turns you away with the cops on you',
    run: (h) => {
      besideTraffic(h);
      h.press('interact');
      const mine = h.sim.getLocalVehicle()!;
      const full = chopPay(mine);
      mine.health = mine.maxHealth / 2;
      const dented = chopPay(mine);
      expect(dented < full && dented > chopPay({ ...mine, disabled: true }) && chopPay({ ...mine, disabled: true }) > 0, 'less for a dented car, and a little for a wreck');
      expect(chopPay({ ...mine, archetype: 'truck' }) > chopPay({ ...mine, archetype: 'sedan' }), 'more for a bigger class');
      const chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      mine.pos = { x: chop.x, y: chop.baseY, z: chop.z };
      mine.vel = { x: 0, y: 0, z: 0 };
      mine.speed = 0;
      const { cleanCash, dirtyCash } = h.sim.career;
      h.sim.career.heat = CAR_THEFT.refusesAtHeat;
      expect(prompt(h).includes('too hot'), `the prompt should say why not, not "${prompt(h)}"`);
      h.press('interact');
      expect(h.sim.career.dirtyCash === dirtyCash && h.sim.vehicles.includes(mine), 'no deal with the cops on you');
      h.sim.career.heat = 0;
      const pay = chopPay(mine);
      expect(prompt(h).includes(`$${pay.toLocaleString()} Dirty Cash`), `the prompt should name the price, not "${prompt(h)}"`);
      h.press('interact');
      expect(h.sim.career.dirtyCash === dirtyCash + pay && h.sim.career.cleanCash === cleanCash, 'paid in Dirty Cash only');
      expect(!h.sim.vehicles.includes(mine) && !h.sim.getLocalAgent().vehicleId, 'the car stays with them and you are on foot');
    },
  },
  {
    name: 'car theft (#397): the chop shop is pinned until the car is sold or left, and never over another pin',
    run: (h) => {
      const c = h.sim.career, chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      const pin = () => c.pinnedWaypoint?.label;
      const steal = () => { besideTraffic(h); h.sim.sandbox.eventLog.length = 0; h.press('interact'); return h.sim.getLocalVehicle()!; };
      const said = () => h.sim.sandbox.eventLog.map((e) => e.text).join(' | ');
      c.pinnedWaypoint = null;
      const mine = steal();
      expect(pin() === CHOP_PIN && c.pinnedWaypoint!.x === chop.x && c.pinnedWaypoint!.z === chop.z, `the way to the chop shop should be pinned, not ${pin()}`);
      expect(said().includes('in the Outskirts') && said().includes('pinned on your map'), `the message should say where: ${said()}`);
      h.press('enter_exit');
      h.wait(0.5);
      expect(pin() === CHOP_PIN, 'stepping out for a moment keeps it');
      h.cheatTeleport(chop.x, chop.z, chop.baseY);
      h.wait(0.1);
      expect(Math.hypot(mine.pos.x - chop.x, mine.pos.z - chop.z) > CAR_THEFT.towedBeyond && !pin(), `a car left behind takes the pin with it: ${pin()}`);

      const sold = steal();
      h.sim.vehicles = h.sim.vehicles.filter((v) => v !== mine);
      sold.pos = { x: chop.x, y: chop.baseY, z: chop.z };
      c.heat = 0;
      h.press('interact');
      expect(!h.sim.vehicles.includes(sold) && !pin(), `sold, so the pin goes: ${pin()}`);

      h.sim.pinOnMap({ label: 'MY PIN', x: chop.x, z: chop.z });
      steal();
      expect(pin() === 'MY PIN' && said().includes('phone [P], Journal'), `a pin of your own stays, and you are told where to look: ${pin()}, ${said()}`);
      const entry = journal(h.sim.getSnapshot(), h.sim.city).find((e) => e.title === 'Stolen car');
      expect(entry?.point?.x === chop.x, 'the Journal should show the way');
      h.press('enter_exit');
      h.cheatTeleport(chop.x, chop.z, chop.baseY);
      h.wait(0.2);
      expect(pin() === 'MY PIN', 'and it stays when the car is gone');
    },
  },
  {
    name: 'car theft (#397): cars you leave around town are towed once there are too many, but never one with loot in it',
    run: (h) => {
      const taken = [];
      for (let i = 0; i < CAR_THEFT.keepAbandoned + 3; i++) {
        besideTraffic(h);
        h.press('interact');
        const car = h.sim.getLocalVehicle();
        expect(car?.isStolen, `theft ${i} did not work: "${prompt(h)}"`);
        if (i === 0) {
          const loot = h.sim.items[0];
          loot.consumed = false;
          loot.inVehicleTrunkId = car.id;
        }
        taken.push(car);
        h.press('enter_exit');
      }
      const left = taken.filter((v) => h.sim.vehicles.includes(v));
      expect(left.includes(taken[0]), 'the one with loot in it must stay');
      expect(left.length < taken.length, 'some should have been towed');
    },
  },
];

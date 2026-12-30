import { FREIGHT_JOBS } from '../data/economyConfig';
import type { VehicleArchetypeId, VehicleState } from '../data/types';
import { coolerPayLeft } from '../sim/freight';
import { giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import { coolerFreshness, KnockMeter } from '../sim/organRun';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const INDEX = FREIGHT_JOBS.findIndex((o) => o.cargo === 'organ');
const offer = FREIGHT_JOBS[INDEX];

/** Sets a car moving the way it faces, or stops it dead */
function move(car: VehicleState, speed: number) {
  car.speed = speed;
  car.vel.x = Math.sin(car.yaw) * speed;
  car.vel.z = Math.cos(car.yaw) * speed;
}

/** Accepted, picked up and in the trunk of a car of yours, outside at the depot */
function aboard(h: AgentHarness, archetype: VehicleArchetypeId = 'coupe') {
  const s = h.sim, c = s.career, me = s.getLocalAgent();
  h.press('enter_exit');
  c.freightCompleted = offer.unlock;
  h.menu(`freight:${INDEX}`);
  const job = c.activeFreightJob!;
  const cooler = s.items.find((i) => i.freightJobId === job.id)!;
  expect(cooler.kind === 'organ_cooler', `the depot should hand out a cooler, not a ${cooler?.kind}`);
  const id = h.cheatGiveVehicle(archetype);
  const car = s.vehicles.find((v) => v.id === id)!;
  car.trunkOpen = true;
  expect(giveItemToAgent(me, cooler), 'cannot lift the cooler');
  me.activeSlot = me.slots.indexOf(cooler.id);
  const load = loadOrUnloadVehicleTrunk(me, car, s.items);
  expect(load.ok, `it should fit in a ${archetype}: ${load.message}`);
  me.vehicleId = car.id;
  car.driverId = me.id;
  const at = (nodeId: string) => {
    const n = s.city.freightNodes.find((f) => f.id === nodeId)!;
    h.cheatTeleport(n.x, n.z, n.baseY);
    h.wait(0.1);
  };
  at(job.pickupNodeId);
  expect(job.pickedUp && c.heat === 0, 'picked up without a fuss');
  return { c, me, s, job, cooler, car, deliver: () => at(job.dropoffNodeId) };
}

export const organRunScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'organ run (#396): rides in a small car, pays Clean Cash in full when cold and whole, and is no honest work',
    run: (h) => {
      const { c, s, cooler, deliver } = aboard(h);
      const { dirtyCash, cleanCash } = c;
      c.exposure = 3;
      deliver();
      expect(!c.activeFreightJob && cooler.consumed, 'it should be delivered');
      expect(c.cleanCash === cleanCash + offer.payoutClean && c.dirtyCash === dirtyCash, `paid ${c.dirtyCash - dirtyCash} dirty, ${c.cleanCash - cleanCash} clean`);
      const told = s.sandbox.eventLog.find((e) => e.text.startsWith('ORGAN COOLER DELIVERED'))?.text;
      expect(told?.includes('Clean Cash'), `the message names the money you got: ${told}`);
      expect(c.exposure === 3 && c.freightCompleted === offer.unlock + 1, 'it counts as a run but never makes you look honest');
    },
  },
  {
    name: 'organ run (#396): a warm or battered cooler pays less, the longer the less, but never nothing',
    run: (h) => {
      const at = (sec: number) => coolerFreshness({ transitSec: sec }, offer);
      expect(at(0) === 1 && at(offer.deadline) === 1, 'cold until the deadline');
      expect(at(offer.deadline * 1.5) < 0.7 && at(offer.deadline * 1.5) > 0.5 && at(offer.deadline * 9) === 0.25, `${at(offer.deadline * 1.5)}`);
      const { c, job, cooler, deliver } = aboard(h);
      const before = c.cleanCash;
      job.transitSec = offer.deadline * 5;
      job.traveled = offer.routeMeters * 3; // a detour costs nothing by itself
      cooler.freightIntegrity = 80;
      deliver();
      expect(c.cleanCash - before === Math.round(offer.payoutClean * 0.25 * 0.8), `paid ${c.cleanCash - before}`);
    },
  },
  {
    name: 'organ run (#396): the pay on the job card counts knocks as well as the cold, and is what you get',
    run: (h) => {
      const { c, s, job, cooler, car, deliver } = aboard(h);
      expect(coolerPayLeft(job, s.items) === 1, 'cold and whole: all of it');
      move(car, 14);
      h.wait(0.05);
      move(car, 0);
      h.wait(0.1);
      const left = coolerPayLeft(job, s.items);
      expect(cooler.freightIntegrity! < 100 && Math.abs(left - cooler.freightIntegrity! / 100) < 0.001, `the card shows ${left} of the pay for a cooler ${cooler.freightIntegrity}% intact`);
      const before = c.cleanCash;
      deliver();
      expect(c.cleanCash - before === Math.round(offer.payoutClean * left), `paid ${c.cleanCash - before}`);
    },
  },
  {
    name: 'organ run (#396): once knocks cannot make it any worse you are told so, once',
    run: (h) => {
      const { s, job, cooler, car } = aboard(h);
      const told = () => s.sandbox.eventLog.filter((e) => e.text.includes('took a knock'));
      const bump = () => {
        s.sandbox.eventLog.length = 0;
        move(car, 14);
        h.wait(0.05);
        move(car, 0);
        h.wait(0.2);
      };
      cooler.freightIntegrity = 100;
      bump();
      expect(told().length > 0 && !told().some((e) => e.text.includes('More knocks')), `ordinary knocks: ${told().map((e) => e.text)}`);
      cooler.freightIntegrity = 30;
      bump();
      expect(cooler.freightIntegrity === 25 && told().length === 1 && told()[0].text.includes("More knocks won't cut the pay"), `the last one that counts: ${told().map((e) => e.text)}`);
      const pay = coolerPayLeft(job, s.items);
      bump();
      expect(coolerPayLeft(job, s.items) === pay, 'and the pay really stays the same');
      expect(cooler.freightIntegrity === 25 && !told().length, `after that nothing changes, so nothing is said: ${told().map((e) => e.text)}`);
    },
  },
  {
    name: 'organ run (#396): crashes and hard landings damage the cooler, ordinary driving does not',
    run: (h) => {
      const { me, s, cooler, car } = aboard(h);
      const road = s.city.spawns.find((p) => p.id === 'spawn_burner_1')!;
      h.cheatTeleport(road.x, road.z, road.baseY ?? 0);
      car.yaw = Math.PI; // the way that's clear
      h.hold({ throttle: 1 }, 1);
      const top = Math.abs(car.speed);
      h.hold({ throttle: 1, steer: 1 }, 0.15);
      h.hold({ throttle: 1, steer: -1 }, 0.15);
      h.hold({ handbrake: true, steer: 1 }, 1.5);
      expect(top > 12 && Math.abs(car.speed) < 3, `it should get going and stop: ${top.toFixed(1)} then ${car.speed.toFixed(1)} m/s`);
      expect(me.vehicleId === car.id && cooler.freightIntegrity === 100, `driving and braking cost ${100 - cooler.freightIntegrity!}%`);
      const meter = new KnockMeter();
      const feel = (...vels: [number, number, number][]) => vels.reduce((sum, [x, y, z]) => sum + meter.step({ id: 'v', vel: { x, y, z } }, 1 / 60), 0);
      expect(feel([0, 0, 15], [0, 0, 14.5], [0, 0, 14]) === 0, 'braking is no knock');
      const wall = feel([0, 0, -4], [0, 0, -4], [0, 0, -4]);
      expect(wall > 20 && wall < 60, `a wall at 14 m/s cost ${wall}%, once`);
      for (let k = 0; k < 10; k++) feel([0, 0, 0]);
      expect(feel([0, -9, 0]) > 0, 'a hard landing counts too');
      expect(meter.step(null, 1 / 60) === 0 && meter.step({ ...car, id: 'other' }, 1 / 60) === 0, 'changing cars is no crash');
      // and in the game: something stops the car dead
      move(car, 14);
      car.yaw = 0;
      h.wait(0.05);
      move(car, 0);
      h.wait(0.1);
      expect(cooler.freightIntegrity! < 85 && cooler.freightIntegrity! >= 25, `after a crash: ${cooler.freightIntegrity}%`);
    },
  },
  {
    name: 'organ run (#396): you cannot throw it out of a moving car at the dock, or hide it at home',
    run: (h) => {
      const { c, me, s, cooler, car, deliver } = aboard(h);
      car.trunkSlots = [];
      cooler.inVehicleTrunkId = null;
      expect(giveItemToAgent(me, cooler), 'take it on your lap');
      // a duffel can go into Hidden Storage; a cooler somebody is waiting for can't
      expect((s as unknown as { hideableInHands(a: typeof me): unknown }).hideableInHands(me) === null, 'it should not be hideable');
      const drop = s.city.freightNodes.find((n) => n.id === c.activeFreightJob!.dropoffNodeId)!;
      move(car, 9);
      Object.assign(car.pos, { x: drop.x, y: drop.baseY, z: drop.z });
      h.wait(1 / 60);
      expect(c.activeFreightJob, 'driving past does not deliver it');
      deliver();
      move(car, 0);
      h.wait(0.1);
      expect(!c.activeFreightJob, 'stopping does');
    },
  },
  {
    name: 'organ run (#396): a bust takes the cooler and the contract, and a reload puts a new one at the depot',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ roomId: 'organ' });
      try {
        const { c, me, s, cooler } = aboard(h);
        const next = new AgentHarness({ roomId: 'organ' });
        const again = next.sim.items.filter((i) => i.kind === 'organ_cooler');
        expect(again.length === 1 && !next.sim.career.activeFreightJob!.pickedUp, `${again.length} coolers after a reload`);
        next.dispose();
        const { exposure, freightCompleted } = c;
        (s as unknown as { triggerBusted(a: typeof me): void }).triggerBusted(me);
        h.wait(0.1);
        expect(cooler.consumed && !c.activeFreightJob, 'the police keep it, and the job is over');
        expect(c.exposure > exposure && c.freightCompleted === freightCompleted, 'it leaves a mark and earns nothing');
        expect(!s.items.some((i) => i.freightJobId && !i.consumed), 'nothing left over');
      } finally {
        h.dispose();
      }
    }),
  },
];

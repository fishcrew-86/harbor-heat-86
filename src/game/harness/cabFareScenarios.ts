import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { cabApp } from '../render/cabCard';
import { callFare } from '../sim/cabBoard';
import { townHours } from '../sim/simClock';
import { cabStanding, FARES, farePay, rideComfort, vipRefusal, VIP_STANDING, type FareMode } from '../sim/fareModes';
import type { AgentHarness } from './agentHarness';

/** Night-cab fares (#812): Comfort pays for a smooth trip, Urgent for a fast one, and VIPs for a good name. Run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** On duty in your own car, with the passenger just aboard */
function aboard(h: AgentHarness, action: 'start' | 'urgent' | 'vip' | 'wanted') {
  const { sim } = h, car = sim.getLocalVehicle()!;
  sim.career.taxiMedallion = true;
  Object.assign(car.vel, { x: 0, y: 0, z: 0 });
  sim.taxiAction(action);
  const ride = sim.taxi;
  expect(ride, `no fare: ${sim.sandbox.eventLog[0]?.text}`);
  Object.assign(car.pos, { x: ride.pickup.x, y: ride.pickup.baseY, z: ride.pickup.z });
  h.wait(0.1);
  const job = sim.career.activeFreightJob!;
  expect(job.pickedUp, 'the passenger should get in');
  return { ride, job, car };
}

/** Pulls up at the destination and returns what the fare paid */
function arrive(h: AgentHarness): number {
  const { sim } = h, { destination: d } = sim.taxi!, car = sim.getLocalVehicle()!, cash = sim.career.cleanCash;
  Object.assign(car.vel, { x: 0, y: 0, z: 0 });
  sim.taxi!.lastVel = undefined;
  Object.assign(car.pos, { x: d.x, y: d.baseY, z: d.z });
  h.wait(0.05);
  expect(!sim.taxi, 'the fare should be over');
  return sim.career.cleanCash - cash;
}

/** On and off the gas along the Outskirts Highway: `slam` stamps on both pedals, otherwise the car rolls to a stop */
function drive(h: AgentHarness, slam: boolean): void {
  const car = h.sim.getLocalVehicle()!, road = h.sim.city.roadGraph.find((n) => n.id === 'n_ow')!;
  Object.assign(car.pos, { x: road.x, y: 0, z: road.z + 4 });
  car.yaw = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    h.hold({ throttle: slam ? 1 : 0.5 }, 1.2);
    h.hold(slam ? { throttle: -1, handbrake: true } : {}, slam ? 0.8 : 1.5);
  }
}

export const cabFareScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'cab fares (#812): the Taxi app lists who is waiting, from where to where and for how much, and takes whom you pick',
    run: (h) => {
      const { sim } = h, c = sim.career, page = () => cabApp(sim.getSnapshot());
      expect(page().includes('cab-buy') && !page().includes('cab-take'), 'without a license there is only the license');
      sim.taxiAction('buy');
      const calls = [...sim.cabBoard.list()], hour = townHours(sim.townClock);
      expect(calls.length === 6 && new Set(calls.map((x) => x.pickup.id)).size === 4 && calls.every((x) => x.pickup !== x.destination), `six riders at all four stands: ${calls.map((x) => `${x.pickup.id}>${x.destination.id}`)}`);
      for (const kind of ['Commuter', 'Rush', 'VIP', 'Wanted']) expect(calls.some((x) => x.rider === kind), `no ${kind}`);
      const plain = calls.filter((x) => x.mode !== 'vip' && x.rider !== 'Wanted').sort((a, b) => a.meters - b.meters);
      expect(callFare(plain[0], hour) < callFare(plain[plain.length - 1], hour), 'a longer trip should cost more');
      const pick = plain[plain.length - 1];
      for (const part of [pick.name, pick.pickup.name, pick.destination.name, `$${callFare(pick, hour).toLocaleString('en-US')}`, `${pick.meters.toLocaleString('en-US')} m trip`]) expect(page().includes(part), `the list should say ${part}`);
      const slots = page().match(/bp-facts">.*?<\/span><\/span>/g)!.map((facts) => facts.split('<span').length - 1);
      expect(slots.length === 6 && slots.every((n) => n === 4), `every fare needs the same four slots, or the columns shift: ${slots}`);
      sim.taxiAction(`take:${pick.id}`);
      const ride = sim.taxi, job = c.activeFreightJob;
      expect(ride && job && ride.pickup === pick.pickup && ride.destination === pick.destination && job.payoutClean === callFare(pick, hour) && ride.name === pick.name, 'the fare should be the one you picked');
      expect(!sim.cabBoard.list().includes(pick) && sim.cabBoard.list().length === 6, 'and somebody else takes that place on the list');
      sim.taxiAction('skip');
      expect(sim.getSnapshot().taxi?.mode === pick.mode && sim.getSnapshot().taxi?.pickup !== pick.pickup, 'declining should find the same kind of rider elsewhere');
      sim.taxiAction('stop');
      sim.taxiAction(`take:${pick.id}`);
      expect(!sim.getSnapshot().taxi, 'somebody who left the list is gone');
      const before = sim.cabBoard.list().map((x) => x.id).join();
      h.wait(91);
      expect(sim.cabBoard.list().map((x) => x.id).join() !== before, 'riders should come and go');
    },
  },
  {
    name: 'cab fares (#812): a Comfort tip follows how smoothly you drive, and an Urgent rider never minds',
    run: (h) => {
      const comfortAfter = (action: 'start' | 'urgent', slam: boolean) => {
        const { ride, job } = aboard(h, action);
        drive(h, slam);
        const comfort = rideComfort(ride), extra = farePay(ride, job.payoutClean).extra / job.payoutClean;
        h.sim.taxiAction('stop');
        return { comfort, extra, seconds: ride.budget - ride.patience };
      };
      const smooth = comfortAfter('start', false), rough = comfortAfter('start', true);
      expect(smooth.comfort > 0.9 && smooth.extra > FARES.comfort.topExtra * 0.8, `a gentle drive should keep the tip: ${JSON.stringify(smooth)}`);
      expect(rough.comfort < smooth.comfort - 0.2 && rough.extra < smooth.extra * 0.7, `stamping on the brakes should cost it: ${JSON.stringify(rough)}`);
      const rush = comfortAfter('urgent', true);
      expect(rush.comfort === 1 && rush.extra > 0, `an Urgent rider should not mind: ${JSON.stringify(rush)}`);
    },
  },
  {
    name: 'cab fares (#792): a jolt sounds a warning once per stop, and a smooth fare ends on a chime',
    run: (h) => {
      const { sim } = h, heard = () => sim.drainSfx().filter((id) => id.startsWith('taxi_'));
      const stamp = (action: 'start' | 'urgent') => {
        const { ride, car } = aboard(h, action), road = sim.city.roadGraph.find((n) => n.id === 'n_ow')!;
        Object.assign(car.pos, { x: road.x, y: 0, z: road.z + 4 });
        car.yaw = Math.PI / 2;
        ride.roughWarnCooldown = 0;
        h.hold({ throttle: 0.5 }, 1.5);
        heard();
        for (let i = 0; i < 4; i++) { // one stop, pumping the brakes
          h.hold({ throttle: -1, handbrake: true }, 0.25);
          h.hold({ throttle: 1 }, 0.35);
        }
        return heard();
      };
      const braked = stamp('start');
      expect(braked.join() === 'taxi_jolt', `pumping the brakes should warn once: ${braked}`);
      sim.taxi!.roughness = 99;
      arrive(h);
      expect(!heard().length, 'a rough fare should end without the chime');
      const urgent = stamp('urgent');
      expect(!urgent.length, `an Urgent rider does not mind: ${urgent}`);
      arrive(h);
      expect(!heard().length, 'nor is there comfort to praise');
      aboard(h, 'start');
      arrive(h);
      const smooth = heard();
      expect(smooth.join() === 'taxi_smooth_fare', `a comfortable fare should chime once: ${smooth}`);
    },
  },
  {
    name: 'cab fares (#812): an Urgent clock is tighter, early pays a bonus, late pays less, and then the rider leaves',
    run: (h) => {
      const { sim } = h;
      const slow = aboard(h, 'start').ride.budget;
      sim.taxiAction('stop');
      const earned = (left: number, damage = 0) => {
        const { ride, job, car } = aboard(h, 'urgent');
        expect(ride.budget < slow * 0.6, `Urgent should be tighter: ${ride.budget}s against ${slow}s`);
        car.health -= damage;
        ride.patience = left < 0 ? left : ride.budget * left;
        const pay = arrive(h) / job.payoutClean;
        car.health = car.maxHealth;
        return pay;
      };
      const early = earned(0.8), close = earned(0.1), dented = earned(0.8, 30), late = earned(-15);
      expect(early > close + 0.3 && close > 1, `faster should pay more: ${early} ${close}`);
      expect(Math.abs(early - dented) < 0.01, `dents should cost nothing: ${dented}`);
      expect(late > 0.5 && late < 0.9, `late should pay part of the fare: ${late}`);
      const cash = sim.career.cleanCash;
      aboard(h, 'urgent').ride.patience = -29.95;
      h.wait(0.1);
      expect(!sim.taxi && sim.career.cleanCash === cash, 'half a minute late, the rider should be gone');
    },
  },
  {
    name: 'cab fares (#812): VIPs ride with a good name or in a Stiletto, pay the most, and hold a rough trip against you',
    run: (h) => {
      const { sim } = h, c = sim.career, car = sim.getLocalVehicle()!;
      c.taxiMedallion = true;
      const refusal = () => vipRefusal(c, car);
      expect(refusal()?.startsWith(String(VIP_STANDING)) && cabApp(sim.getSnapshot()).includes('disabled'), `a new cabbie should be locked out: ${refusal()}`);
      sim.taxiAction('vip');
      expect(!sim.taxi, 'and the game should refuse too');
      const base: Partial<Record<FareMode, number>> = {};
      for (let i = 0; i < VIP_STANDING; i++) {
        const { job } = aboard(h, i % 2 ? 'urgent' : 'start');
        base.comfort ??= job.payoutClean;
        arrive(h);
      }
      expect(!refusal() && !cabApp(sim.getSnapshot()).includes('disabled'), `good fares should open VIPs: ${refusal()}`);
      car.health = car.maxHealth * 0.5;
      expect(refusal()?.includes('Repair'), 'not in a wreck');
      car.health = car.maxHealth;
      const smooth = aboard(h, 'vip').job.payoutClean;
      expect(arrive(h) > smooth * 1.4, 'a smooth VIP trip should tip big');
      const rough = aboard(h, 'vip');
      rough.ride.roughness = 45;
      expect(arrive(h) < rough.job.payoutClean * 0.6 && cabStanding(c) === VIP_STANDING - 2 && refusal(), 'a rough one should pay half and cost your name');
      sim.taxiAction('vip');
      expect(!sim.taxi, 'until you win them back');
      // an exotic needs no name, and carries nobody else
      car.archetype = 'exotic';
      car.health = car.maxHealth = VEHICLE_ARCHETYPES.exotic.maxHealth;
      sim.taxiAction('start');
      expect(!sim.taxi, 'a Stiletto is no common cab');
      aboard(h, 'vip');
      sim.taxiAction('skip');
      expect(sim.getSnapshot().taxi?.mode === 'vip', 'declining should find another VIP');
    },
  },
];

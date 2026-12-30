import { CAR_SPOT, GETAWAY_JOBS, GETAWAY_NIGHT, type GetawayJob } from '../data/getawayJobs';
import { HEAT } from '../data/heatRules';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { VehicleState } from '../data/types';
import { migrateCareerSave } from '../modes/economy';
import { journal } from '../render/burnerPhone';
import { getawayCard, getawayRows } from '../render/getawayCard';
import { GETAWAY, getawayOffers, getawayPay, isGetawayCar } from '../sim/getaway';
import { createItem } from '../sim/itemSystem';
import { distXZ } from '../sim/math';
import { findConnectedRoadPath } from '../sim/pathfinding';
import { townHours } from '../sim/simClock';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Getaway driver (#810): marked cars moved at night, for more money the less anybody saw of it */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const log = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text).join('\n');
const run = (h: AgentHarness) => h.sim.getaway.run;
const setHour = (h: AgentHarness, hour: number) => {
  h.sim.townClock.timeSec = (((hour - 6 + 24) % 24) / 24) * h.sim.townClock.dayLengthSec;
};
const noPolice = (h: AgentHarness) => {
  for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
  h.sim['policeRespawnTimers'].clear();
};
/** The first night this job is offered on */
function nightOf(h: AgentHarness, job: GetawayJob): void {
  setHour(h, GETAWAY_NIGHT.from + 0.2);
  while (!getawayOffers(h.sim.career, h.sim.townClock.day, townHours(h.sim.townClock)).includes(job)) h.sim.townClock.day++;
}

/** Takes the job and stands beside its car, on foot */
function take(h: AgentHarness, job = GETAWAY_JOBS[0]): VehicleState {
  noPolice(h);
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  nightOf(h, job);
  h.menu(`getaway:${job.id}`);
  const car = h.sim.vehicles.find((v) => v.id === run(h)?.carId);
  expect(car, `the marked car should be there: ${log(h)}`);
  h.cheatTeleport(car.pos.x + Math.cos(car.yaw) * 2, car.pos.z - Math.sin(car.yaw) * 2, car.pos.y);
  return car;
}

function setOff(h: AgentHarness, job = GETAWAY_JOBS[0]): VehicleState {
  const car = take(h, job);
  h.press('enter_exit');
  expect(h.sim.getLocalVehicle() === car && run(h)?.stage === 'drive', `[E] should put you in the car: ${h.observe().prompt}`);
  return car;
}

/** Puts the car on the buyer's spot, standing still */
function atDrop(h: AgentHarness, car: VehicleState, job = GETAWAY_JOBS[0]): void {
  const { x, y, z } = resolveCityPlacementVec3(h.sim.city, job.drop);
  Object.assign(car, { pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
}

/** One officer on foot, close in front of the car and looking at it */
function copAhead(h: AgentHarness, car: VehicleState): () => void {
  const cop = h.sim.agents.find((a) => a.isPolice)!;
  const cruiser = h.sim.vehicles.find((v) => v.id === cop.vehicleId);
  if (cruiser) cruiser.driverId = null;
  const ahead = 9;
  Object.assign(cop, { alive: true, vehicleId: null, yaw: car.yaw + Math.PI,
    pos: { x: car.pos.x + Math.sin(car.yaw) * ahead, y: car.pos.y, z: car.pos.z + Math.cos(car.yaw) * ahead } });
  return () => { cop.alive = false; };
}

export const getawayScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...GETAWAY_JOBS.map((job) => ({
    name: `getaway (#810): ${job.id} can be driven along real roads with time to spare`,
    run: (h: AgentHarness) => {
      const { city } = h.sim;
      const [from, to] = [job.pickup, job.drop].map((p) => resolveCityPlacementVec3(city, p));
      const path = findConnectedRoadPath(city, from, to, [], { avoidTunnels: true });
      expect(path && path.length > 1, 'the road graph should join the two places');
      const mine = h.sim.getLocalVehicle()!;
      const kept = { ...mine.pos };
      const car = setOff(h, job);
      const clean = h.sim.career.cleanCash, dirty = h.sim.career.dirtyCash;
      const before = h.sim.elapsedSec;
      const drive = h.goto('waypoint', { radius: 4, timeoutSec: job.limitSec });
      const sec = h.sim.elapsedSec - before;
      expect(drive.status === 'arrived', `the autopilot should get there: ${drive.status} ${drive.distanceRemaining} m off after ${sec.toFixed(0)}s\n${log(h)}`);
      expect(sec < job.limitSec * 0.8, `a careful driver needs ${sec.toFixed(0)}s of ${job.limitSec}s`);
      expect(sec > job.limitSec * 0.4, `the limit should mean something: ${sec.toFixed(0)}s of ${job.limitSec}s`);
      const quote = h.sim.getaway.view()?.pay;
      h.wait(3, { handbrake: true });
      expect(!run(h) && h.sim.career.cleanCash - clean === quote && h.sim.career.dirtyCash === dirty, `paid ${h.sim.career.cleanCash - clean} Clean Cash, promised ${quote}`);
      expect(quote >= job.pay * 0.6, `and most of it: ${quote} of ${job.pay}, car ${car.health}/${car.maxHealth}`);
      expect(!h.sim.getLocalAgent().vehicleId && car.locked && !h.sim.career.pinnedWaypoint, 'you are on foot, the car is the buyer\'s, the pin is gone');
      expect(distXZ(mine.pos, kept) < 5 && mine.isPersonalOwned && h.sim.vehicles.includes(mine), 'your own car stands where you left it');
    },
  })),
  {
    name: 'getaway (#810): pay by sightings and damage',
    run: () => {
      expect(getawayPay(1000, 0, 0) === 1000 && getawayPay(1000, 0, 0.005) === 1000, 'full pay unseen and without a scratch');
      expect(getawayPay(1000, 0, 0.1) === 740, 'some damage');
      expect(getawayPay(1000, 1, 0) === 640 && getawayPay(1000, 2, 0) === 480, 'each sighting takes more');
      expect(getawayPay(1000, 9, 0) === 320, 'up to a point');
      expect(getawayPay(1000, 0, 1) === 240 && getawayPay(1000, 0, 5) === 240, 'and so does damage');
    },
  },
  {
    name: 'getaway (#810): jobs come at night, take turns, and each can be done once a night',
    run: (h) => {
      const c = h.sim.career;
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      setHour(h, 12);
      h.menu(`getaway:${GETAWAY_JOBS[0].id}`);
      expect(!run(h) && getawayRows(c, h.sim.townClock.day, 12).note.includes('20:00'), 'by day the phone says when they come in');
      const seen = new Set<string>();
      for (let day = 1; day <= GETAWAY_JOBS.length; day++) {
        const tonight = getawayOffers(c, day, 23);
        expect(tonight.length === GETAWAY_NIGHT.offers, 'a few a night');
        for (const j of tonight) seen.add(j.id);
      }
      expect(seen.size === GETAWAY_JOBS.length, 'all of them come round');
      take(h);
      h.menu('getaway:cancel');
      expect(!run(h) && !c.pinnedWaypoint, 'cancelled');
      h.menu(`getaway:${GETAWAY_JOBS[0].id}`);
      expect(!run(h), 'not twice in a night');
      const night = h.sim.townClock.day;
      expect(!getawayOffers(c, night, 23).includes(GETAWAY_JOBS[0]) && getawayOffers(c, night + GETAWAY_JOBS.length, 23).includes(GETAWAY_JOBS[0]), 'back another night');
    },
  },
  {
    name: 'getaway (#810): police who see the car cost pay, once per sighting, and pull it over',
    run: (h) => {
      const [job] = GETAWAY_JOBS;
      const car = setOff(h);
      // nothing on you that a search would find
      h.sim.career.dirtyCash = 0;
      h.sim.getLocalAgent().slots = [null, null, null];
      h.wait(1);
      expect(h.sim.getaway.view()?.pay === getawayPay(job.pay, 0, 0), 'nobody has seen it');
      let leave = copAhead(h, car);
      h.wait(0.3);
      expect(run(h)!.seen === 0, 'a glimpse is not enough');
      h.wait(1);
      expect(run(h)!.seen === 1 && log(h).includes('The police saw the car'), 'now they saw it');
      expect(getawayCard(h.sim.getaway.view()!).alert, 'the card warns');
      expect(h.sim.policeStop, 'and they want it to pull over');
      h.wait(2);
      expect(run(h)!.seen === 1, 'one sighting counts once');
      leave();
      h.wait(GETAWAY.forgetSec + 1);
      h.sim.policeStop = null;
      h.sim.career.heat = 0;
      leave = copAhead(h, car);
      h.wait(1.5);
      leave();
      expect(run(h)?.seen === 2, `a second one after they lost it: ${run(h)?.seen}`);
    },
  },
  {
    name: 'getaway (#810): the buyer stays away while the police are after you',
    run: (h) => {
      const car = setOff(h);
      h.sim.career.heat = HEAT.chase;
      atDrop(h, car);
      h.wait(2);
      expect(run(h) && log(h).includes('Lose them first'), 'no deal with Heat');
      h.sim.career.heat = 0;
      const clean = h.sim.career.cleanCash;
      h.wait(1.5);
      expect(!run(h) && h.sim.career.cleanCash > clean, 'a deal without');
    },
  },
  {
    name: 'getaway (#810): out of time, wrecked, or left behind: no pay, no leftovers, your own car untouched',
    run: (h) => {
      const mine = h.sim.getLocalVehicle()!;
      const clean = h.sim.career.cleanCash;
      const over = (why: string) => {
        h.wait(0.2);
        expect(!run(h) && log(h).includes(why), `${why}\n${log(h)}`);
        expect(h.sim.career.cleanCash <= clean && !h.sim.career.pinnedWaypoint, 'nothing paid, no pin left');
        if (h.sim.getLocalVehicle()) h.press('enter_exit');
        h.cheatTeleport(mine.pos.x + 3, mine.pos.z, mine.pos.y);
        const old = h.sim.vehicles.find(isGetawayCar);
        if (old) h.sim.getLocalAgent().yaw = Math.atan2(mine.pos.x - old.pos.x, mine.pos.z - old.pos.z); // looking the other way
        h.wait(0.5);
        expect(!h.sim.vehicles.some(isGetawayCar), 'the car is collected');
      };
      take(h, GETAWAY_JOBS[0]);
      run(h)!.leftSec = 0.1;
      over('somebody else moved the car');

      setOff(h, GETAWAY_JOBS[1]);
      run(h)!.leftSec = 0.1;
      over('Too late');

      const wreck = setOff(h, GETAWAY_JOBS[2]);
      Object.assign(wreck, { health: 0, disabled: true });
      over('wrecked');

      setOff(h, GETAWAY_JOBS[3]);
      h.press('enter_exit');
      h.wait(GETAWAY.outSec / 2);
      expect(run(h) && getawayCard(h.sim.getaway.view()!).main.includes('Get back in'), 'a moment on foot is fine');
      h.wait(GETAWAY.outSec / 2 + 1);
      over('left the car behind');

      const last = setOff(h, GETAWAY_JOBS[4]);
      h.sim['triggerBusted'](h.sim.getLocalAgent());
      over('left the car behind');
      expect(!last.isPersonalOwned && !h.sim.career.impoundedVehicleIds.length, 'an arrest impounds nothing of yours');
      expect(h.sim.vehicles.includes(mine) && mine.health === mine.maxHealth && mine.isPersonalOwned, 'your car is as it was');
    },
  },
  {
    name: 'getaway (#810): the chop shop won\'t take the car, and your goods in its trunk come back out',
    run: (h) => {
      const car = setOff(h);
      expect(!h.sim['canChop'](car), 'not for sale');
      const box = createItem('lab_sample', { ...car.pos });
      h.sim.items.push(box);
      box.inVehicleTrunkId = car.id;
      car.trunkSlots.push(box.id);
      atDrop(h, car);
      h.wait(1.5);
      expect(!run(h) && !box.inVehicleTrunkId && !box.consumed && distXZ(box.pos, car.pos) < 4, 'on the ground beside the car');
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle() !== car, 'the car stays locked');
    },
  },
  {
    name: 'getaway (#810): one job at a time, with freight, the cab and the Journal',
    run: (h) => {
      const c = h.sim.career;
      take(h);
      h.menu('freight:0');
      expect(!c.activeFreightJob, 'no freight on top');
      const entry = journal(h.sim.getSnapshot(), h.sim.city).find((e) => e.cancel === 'getaway');
      expect(entry?.detail.includes(GETAWAY_JOBS[0].car.label) && entry.detail.includes('$'), 'the Journal has it');
      h.menu('getaway:cancel');
      h.menu('freight:0');
      expect(c.activeFreightJob, 'freight again');
      nightOf(h, GETAWAY_JOBS[1]);
      h.menu(`getaway:${GETAWAY_JOBS[1].id}`);
      expect(!run(h) && c.activeFreightJob, 'and the other way round');
    },
  },
  {
    name: 'getaway (#810): a reload keeps the drive going; long after, the car waits at its spot again',
    run: () => withSavedCareer(() => {
      const [job] = GETAWAY_JOBS;
      const career = (h: AgentHarness) => h.sim.career.getaway;
      const h = new AgentHarness();
      setOff(h);
      Object.assign(run(h)!, { seen: 1, damage: 0.2 });
      h.sim['career'].getaway!.run!.leftSec = 50;
      // the world as login makes it: the car stands at its spot, nobody in it
      h.sim.getaway.reset();
      const again = h.sim.vehicles.find((v) => v.id === run(h)!.carId)!;
      const spot = resolveCityPlacementVec3(h.sim.city, job.pickup);
      expect(distXZ(again.pos, spot) < 1 && h.sim.vehicles.filter(isGetawayCar).length === 1, 'one car, at its spot');
      // the saved session puts you back at the wheel
      h.sim.getLocalAgent().vehicleId = again.id;
      again.driverId = h.sim.getLocalAgent().id;
      h.wait(0.1);
      expect(run(h)!.stage === 'drive' && run(h)!.seen === 1 && run(h)!.leftSec < 50 && run(h)!.leftSec > 49, 'the drive goes on with what it had');
      // no session: over again
      h.sim.getLocalAgent().vehicleId = null;
      h.sim.getaway.reset();
      h.wait(0.1);
      expect(run(h)!.stage === 'pickup' && run(h)!.seen === 0 && h.sim.career.pinnedWaypoint?.label === `GETAWAY CAR: ${job.pickupName}`, 'from the start');
      expect(career(h)!.taken.length === 1, 'and still one job of tonight');
    }),
  },
  {
    name: 'getaway (#810): old careers load, and damaged or unknown jobs are dropped on their own',
    run: (h) => {
      expect(migrateCareerSave({ cleanCash: 5 }).getaway === undefined, 'a career from before has none');
      for (const bad of ['x', 7, null, [], { run: 3 }]) {
        const c = migrateCareerSave({ cleanCash: 5, getaway: bad });
        expect(c.cleanCash === 5 && !c.getaway?.run, `kept the rest with ${JSON.stringify(bad)}`);
      }
      const half = migrateCareerSave({ getaway: { night: 3, taken: ['row_sedan', 4], run: { id: 'row_sedan', stage: 'flying' } } });
      expect(half.getaway?.night === 3 && half.getaway.taken.length === 1 && !half.getaway.run, 'a damaged run goes, the night stays');
      h.sim.career.getaway = { night: 1, taken: [], run: { id: 'from_a_newer_game', carId: 'getaway_x', stage: 'drive', leftSec: 9, seen: 0, damage: 0 } };
      h.sim.getaway.reset();
      h.wait(0.1);
      expect(!run(h) && !h.sim.vehicles.some(isGetawayCar), 'a job this version has never heard of is dropped');
    },
  },
  {
    name: 'getaway (#810): every spot has room for the car, off the road and clear of other parked cars',
    run: (h) => {
      const { city } = h.sim;
      for (const spot of GETAWAY_JOBS.flatMap((j) => [j.pickup, j.drop])) {
        const p = resolveCityPlacementVec3(city, spot);
        expect(!city.roads.some((r) => Math.abs(p.x - r.x) < r.width / 2 && Math.abs(p.z - r.z) < r.depth / 2), `${spot} is on the road`);
        expect(!city.spawns.some((s) => distXZ({ ...s, y: 0 }, p) < CAR_SPOT.clear), `${spot} is taken by a parked car`);
        const car = h.sim.spawnPlayerVehicle('sedan', p, findPlacement(city.sites, city.placements[spot])!.node.yaw);
        h.wait(1);
        expect(distXZ(car.pos, p) < 0.2, `a car won't stand still at ${spot}: ${distXZ(car.pos, p).toFixed(1)} m`);
      }
    },
  },
];

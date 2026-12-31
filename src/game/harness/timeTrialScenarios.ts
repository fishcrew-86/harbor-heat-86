import { HEAT } from '../data/heatRules';
import { MEDALS, TRIAL_CIRCUITS, trialById, type TrialCircuit } from '../data/timeTrials';
import type { VehicleState } from '../data/types';
import { migrateCareerSave } from '../modes/economy';
import { splitText, trialRows } from '../render/trialHud';
import { RACER_WAIT, racerPins } from '../sim/racerTexts';
import { readTexts, startWelcomeTexts } from '../sim/welcomeTexts';
import { gatePose, medalFor, showValue, TRIAL, totalGates, trialPay } from '../sim/timeTrials';
import { AgentHarness } from './agentHarness';
import { driveStep, toStart, trialPath } from './trialDriver';

/** Time trials (#810): stop at a start line, wait for the lights, through the gates in order, a medal once a day */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;
const log = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text).join('\n');
const view = (h: AgentHarness) => h.sim.trials.view();
const [street, , , drift] = TRIAL_CIRCUITS;

/** Your car alone in an empty town, stopped at the start of a circuit */
function atStart(h: AgentHarness, c: TrialCircuit, archetype: VehicleState['archetype'] = 'coupe'): VehicleState {
  for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
  h.sim['policeRespawnTimers'].clear();
  const car = h.sim.getLocalVehicle()!;
  expect(car, 'you start in your car');
  h.sim.vehicles = [car];
  car.archetype = archetype;
  toStart(h, c, car);
  return car;
}

const go = (h: AgentHarness) => h.wait(TRIAL.settleSec + TRIAL.countSec + 0.1);

/** Drives until the run is over, or `gates` have been passed */
function drive(h: AgentHarness, c: TrialCircuit, gates = Infinity, slide = false): void {
  const path = trialPath(h, c);
  let at = 0;
  for (let t = 0; h.sim.trials.active && view(h)!.passed < gates; t += DT) {
    expect(t < c.limitSec + 5, `the run should be over by now (${view(h)!.passed} gates)`);
    at = driveStep(h, path, at, { slide });
  }
}

/** Puts the car through the next gate at once. synthetic fixture: no driving */
function throughNext(h: AgentHarness, c: TrialCircuit, car: VehicleState): void {
  const g = gatePose(h.sim.city, c, view(h)!.next), x = Math.sin(g.yaw), z = Math.cos(g.yaw);
  for (const d of [-0.6, 0.6]) {
    Object.assign(car, { pos: { x: g.x + x * d, y: g.y, z: g.z + z * d }, yaw: g.yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
    h.sim['trials']['last'] ??= { x: car.pos.x, z: car.pos.z };
    h.wait(DT);
  }
}

export const timeTrialScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...TRIAL_CIRCUITS.map((c) => ({
    name: `time trial (#810): ${c.name} can be driven from the line to a medal, on the road all the way`,
    run: (h: AgentHarness) => {
      const car = atStart(h, c, 'muscle');
      go(h);
      drive(h, c, Infinity, c.kind === 'drift');
      const r = view(h)?.result;
      expect(r && r.value !== null, `it should finish: ${r?.why}`);
      expect(r.medal === 'gold', `a clean run in a muscle car is gold, not ${r.medal} (${showValue(c, r.value)})`);
      expect(car.health === car.maxHealth, `nothing is in the way (${car.health}/${car.maxHealth} HP)`);
      expect(h.sim.career.trials![c.id].splits.length === totalGates(c), 'a split for every gate is kept');
    },
  })),
  {
    name: 'time trial (#810): an ordinary sedan can win a medal on every circuit',
    run: () => {
      for (const c of TRIAL_CIRCUITS) {
        const h = new AgentHarness({ seed: 3 });
        atStart(h, c, 'sedan');
        go(h);
        drive(h, c, Infinity, c.kind === 'drift');
        expect(view(h)?.result?.medal, `${c.name}: no medal (${view(h)?.result?.value ?? view(h)?.result?.why})`);
      }
    },
  },
  {
    name: 'time trial (#810): only a car stopped at the line and facing down it is counted in',
    run: (h) => {
      const car = atStart(h, street);
      car.yaw += Math.PI;
      h.wait(2);
      expect(!h.sim.trials.active, 'facing the wrong way starts nothing');
      toStart(h, street, car);
      for (let t = 0; t < 1; t += DT) {
        toStart(h, street, car);
        car.speed = 5; // synthetic fixture: rolling through the box
        h.sim.trials['waitAtLine'](car, DT);
      }
      expect(!h.sim.trials.active, 'driving past starts nothing');
      toStart(h, street, car);
      h.wait(TRIAL.settleSec + 0.2);
      expect(view(h)?.stage === 'count', 'stopped at the line, the lights begin');
    },
  },
  {
    name: 'time trial (#810): off the line before the lights go out is a false start, and you roll out of the box to try again',
    run: (h) => {
      const car = atStart(h, street);
      h.wait(TRIAL.settleSec + 1);
      h.hold({ throttle: 1 }, 0.35);
      expect(view(h)?.result?.why?.startsWith('Too early'), `a false start is called: ${view(h)?.result?.why}`);
      toStart(h, street, car);
      h.wait(3);
      expect(!h.sim.trials.active, 'it does not start over while you still stand there');
      car.pos.z += 60; // synthetic fixture: out of the box
      h.wait(0.2);
      toStart(h, street, car);
      h.wait(1);
      expect(view(h)?.stage === 'count', 'back at the line, the lights begin again');
    },
  },
  {
    name: 'time trial (#810): a gate only counts in order, forwards, and between its posts',
    run: (h) => {
      const car = atStart(h, street);
      go(h);
      const cross = (i: number, from: number, to: number, aside = 0) => {
        const g = gatePose(h.sim.city, street, i), x = Math.sin(g.yaw), z = Math.cos(g.yaw);
        for (const d of [from, to]) {
          h.sim.trials['last'] = d === from ? null : h.sim.trials['last'];
          Object.assign(car, { pos: { x: g.x + x * d + z * aside, y: g.y, z: g.z + z * d - x * aside }, vel: { x: 0, y: 0, z: 0 }, speed: 0 }); // synthetic fixture
          h.wait(DT);
        }
        return view(h)!.passed;
      };
      expect(cross(2, -0.6, 0.6) === 0, 'the gate after next does not count yet');
      expect(cross(1, 0.6, -0.6) === 0, 'nor does the next one backwards');
      expect(cross(1, -0.6, 0.6, gatePose(h.sim.city, street, 1).width / 2 + 2) === 0, 'nor driving past beside it');
      expect(cross(1, -0.6, 0.6) === 1, 'through it, it counts');
    },
  },
  {
    name: 'time trial (#810): the minimap leads from gate to gate, and your own pin comes back afterwards',
    run: (h) => {
      const mine = { label: 'MINE', x: 10, z: 10 }; // synthetic fixture
      const car = atStart(h, street);
      h.sim.career.pinnedWaypoint = { ...mine };
      go(h);
      expect(h.sim.career.pinnedWaypoint?.label === `NEXT GATE 1/${totalGates(street)}`, `pinned: ${h.sim.career.pinnedWaypoint?.label}`);
      throughNext(h, street, car);
      const g = gatePose(h.sim.city, street, 2);
      expect(h.sim.career.pinnedWaypoint?.x === g.x && h.sim.career.pinnedWaypoint.z === g.z, 'the pin moves on to the second gate');
      h.menu('trial:cancel');
      expect(!h.sim.trials.active && h.sim.career.pinnedWaypoint?.label === 'MINE', `your pin is back: ${h.sim.career.pinnedWaypoint?.label}`);
      h.menu(`trial:${drift.id}`);
      expect(h.sim.career.pinnedWaypoint?.label === `TIME TRIAL: ${drift.name}`, 'the phone pins a start line');
    },
  },
  {
    name: 'time trial (#810): a medal pays Clean Cash once a day, and a better one the difference',
    run: (h) => {
      const car = atStart(h, street), { career, townClock } = h.sim;
      career.dirtyCash = 0;
      const finish = (sec: number) => {
        car.pos.z += 60; // synthetic fixture: out of the box
        h.wait(0.2);
        toStart(h, street, car);
        go(h);
        for (let i = 1; i < totalGates(street); i++) throughNext(h, street, car);
        h.sim.trials['run']!.sec = sec;
        const before = career.cleanCash;
        throughNext(h, street, car);
        return career.cleanCash - before;
      };
      const { medals, pay } = street;
      expect(finish(medals.bronze - 1) === pay.bronze, 'bronze pays');
      expect(view(h)?.result?.record && view(h)?.result?.medal === 'bronze', 'a first run is a record');
      expect(finish(medals.bronze - 0.5) === 0, 'the same medal again today pays nothing');
      expect(finish(medals.gold - 1) === pay.gold - pay.bronze, 'gold pays the rest');
      expect(finish(medals.silver - 1) === 0, 'and that was all for today');
      const kept = career.trials![street.id];
      expect(kept.medal === 'gold' && kept.best! < medals.gold, `the best run is kept: ${JSON.stringify(kept)}`);
      expect(career.dirtyCash === 0, 'none of it is Dirty Cash');
      townClock.day++;
      expect(finish(medals.silver - 1) === pay.silver, 'a new day pays again');
      expect(career.trials![street.id].best === kept.best, 'a slower run does not replace the best');
    },
  },
  {
    name: 'time trial (#810): after your first run each gate shows how far ahead or behind you are',
    run: (h) => {
      const car = atStart(h, street);
      h.sim.career.trials = { [street.id]: { best: 90, splits: [20, 30, 40, 50, 60, 70, 80, 90], day: 0, paid: 0 } };
      go(h);
      h.sim.trials['run']!.sec = 18;
      throughNext(h, street, car);
      const ahead = view(h)!.split!;
      expect(ahead < -1.5 && splitText(street, ahead).good && splitText(street, ahead).text.startsWith('−'), `ahead reads as a minus in green: ${ahead}`);
      h.sim.trials['run']!.sec = 33;
      throughNext(h, street, car);
      const behind = view(h)!.split!;
      expect(behind > 2.5 && !splitText(street, behind).good, `behind reads as a plus in red: ${behind}`);
      expect(splitText(drift, 200).good, 'in a drift more points is ahead');
      h.wait(TRIAL.splitSec + 0.1);
      expect(view(h)!.split === null, 'and it goes away again');
    },
  },
  {
    name: 'time trial (#810): sliding scores, driving straight does not, and one corner has a most',
    run: (h) => {
      atStart(h, drift, 'muscle');
      go(h);
      h.hold({ throttle: 1 }, 2);
      expect(view(h)!.points < 5, `straight on is worth nothing (${view(h)!.points})`);
      h.hold({ throttle: 1, steer: 1, handbrake: true }, 1);
      expect(view(h)!.points > 60, `a handbrake turn scores (${view(h)!.points})`);
      h.sim.trials['run']!.leg = TRIAL.legCap;
      const full = view(h)!.points;
      h.hold({ throttle: 1, steer: 1, handbrake: true }, 1);
      expect(view(h)!.points === full, 'past the most for one stretch nothing more is added');
    },
  },
  {
    name: 'time trial (#810): leaving the car, the circuit or the line unused ends the run without a result',
    run: (h) => {
      const ends = (setup: (car: VehicleState) => void, why: string) => {
        const run = new AgentHarness({ seed: 3 });
        const car = atStart(run, street);
        go(run);
        h = run;
        setup(car);
        const r = view(run)?.result;
        expect(r && r.value === null && r.why?.includes(why), `expected "${why}", got ${JSON.stringify(r)}`);
        expect(!run.sim.career.trials?.[street.id], 'nothing is recorded');
      };
      ends(() => h.press('enter_exit'), 'out of the car');
      ends(() => h.wait(TRIAL.idleSec + 0.5), 'Nobody left');
      ends((car) => { car.pos.x += TRIAL.lostM * 2; h.wait(DT * 2); }, 'left the circuit');
      ends((car) => { car.pos.z += 15; h.sim.trials['run']!.sec = street.limitSec; h.wait(DT * 2); }, 'Out of time');
    },
  },
  {
    name: 'time trial (#810): no race while the police are after you or with a fare in the car',
    run: (h) => {
      const car = atStart(h, street);
      h.sim.career.heat = HEAT.chase;
      h.sim.trials['waitAtLine'](car, TRIAL.settleSec + DT);
      expect(!h.sim.trials.active && log(h).includes('Lose the police'), 'wanted, you are told why nothing starts');
      h.sim.career.heat = 0;
      h.wait(TRIAL.settleSec + 0.1);
      expect(view(h)?.stage === 'count', 'once they lost you it starts');
    },
  },
  {
    name: 'time trial (#810): on a circuit the police let your speed be, but not a stolen car',
    run: (h) => {
      const car = atStart(h, street);
      const officer = h.sim.agents.find((a) => a.isPolice)!;
      const g = gatePose(h.sim.city, street, 0), dir = { x: Math.sin(g.yaw), z: Math.cos(g.yaw) };
      const ahead = (m: number) => ({ x: g.x + dir.x * m, y: g.y, z: g.z + dir.z * m });
      const seen = (stolen: boolean) => {
        car.isStolen = stolen;
        h.sim['nextStopCheck'] = 0;
        h.sim.policeStop = null;
        for (let t = 0; t < 0.6 && !h.sim.policeStop; t += DT) {
          // synthetic fixture: an officer on the road ahead, looking at you doing 90 km/h
          Object.assign(car, { pos: ahead(40), vel: { x: dir.x * 25, y: 0, z: dir.z * 25 }, speed: 25, yaw: g.yaw });
          Object.assign(officer, { alive: true, vehicleId: null, pos: ahead(55), vel: { x: 0, y: 0, z: 0 }, yaw: g.yaw + Math.PI });
          h.wait(DT);
        }
        return h.sim.policeStop !== null;
      };
      expect(seen(false), 'without a race, 90 km/h past an officer gets you stopped');
      h.sim.policeStop = null;
      officer.alive = false;
      toStart(h, street, car);
      go(h);
      expect(view(h)?.stage === 'run' && !seen(false), 'in a race it does not');
      expect(seen(true), 'a stolen car still does');
    },
  },
  {
    name: 'time trial (#810): records survive a save, and a save that was tampered with cannot break them',
    run: (h) => {
      const career = JSON.parse(JSON.stringify(h.sim.career));
      const good = { best: 41.2, splits: [5, 10], medal: 'silver', day: 3, paid: 400 };
      expect(JSON.stringify(migrateCareerSave({ ...career, trials: { downtown: good } }).trials?.downtown) === JSON.stringify(good), 'a record is kept as it was');
      for (const bad of ['x', 5, { downtown: 7 }, { downtown: { ...good, splits: 'no' } }, { downtown: { ...good, best: 'fast' } }]) {
        const { trials } = migrateCareerSave({ ...career, trials: bad });
        const html = trialRows({ ...h.sim.career, trials }, 1);
        expect(!/NaN|undefined/.test(html), `the phone still reads well after ${JSON.stringify(bad)}`);
      }
    },
  },
  {
    name: 'time trial (#810): medals and pay rise together, and the phone shows what is still to be won today',
    run: (h) => {
      for (const c of TRIAL_CIRCUITS) {
        expect(trialById(c.id) === c && c.pay.gold > c.pay.silver && c.pay.silver > c.pay.bronze, `${c.name}: a better medal pays more`);
        for (const m of MEDALS) expect(medalFor(c, c.medals[m]) === m, `${c.name}: exactly the ${m} mark is ${m}`);
        expect(c.kind === 'drift' ? c.medals.gold < TRIAL.legCap * totalGates(c) : c.medals.bronze < c.limitSec, `${c.name}: its medals can be reached`);
      }
      const record = { splits: [], day: 4, paid: street.pay.silver };
      expect(trialPay(street, 'gold', record, 4) === street.pay.gold - street.pay.silver && trialPay(street, 'gold', record, 5) === street.pay.gold, 'today counts, yesterday does not');
      const rows = trialRows({ ...h.sim.career, trials: { [street.id]: { best: 38.25, medal: 'gold', splits: [], day: 4, paid: street.pay.gold } } }, 4);
      expect(rows.includes('Paid today') && rows.includes('0:38.25') && rows.includes('up to $'), 'the rows show the best, and what is left');
    },
  },
];

export const racerTextScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'time trial (#810): a career that never heard of the circuits gets one text about them, and its buttons lead there',
    run: (h) => {
      const c = h.sim.career;
      h.wait(RACER_WAIT - 2);
      expect(!c.racerText, 'not the moment you arrive');
      h.wait(3);
      expect(c.racerText === 'new', 'after a quiet while it comes');
      const pins = racerPins(h.sim.city, h.sim.getLocalAgent().pos);
      expect(pins.map((p) => p.kind).join() === 'street,drift', `it covers both kinds, not ${pins.map((p) => p.id)}`);
      const trial = (action: string, id?: string) => h.sim.dispatchCommand(h.sim.localPlayerId, { type: 'trial', payload: { action, id } });
      trial('pin', pins[1].id);
      expect(c.pinnedWaypoint?.label.includes(pins[1].name), 'the button pins the start line');
      trial('read-text');
      expect(c.racerText === 'read', 'looked at');
      expect(migrateCareerSave(JSON.parse(JSON.stringify(c)))!.racerText === 'read', 'and that is remembered');
      trial('delete-text');
      h.wait(RACER_WAIT + 2);
      expect((c.racerText as string) === 'gone', 'deleted, it never comes again');
    },
  },
  {
    name: 'time trial (#810): the text about the circuits never talks over the freight office or a police chase',
    run: (h) => {
      const c = h.sim.career;
      startWelcomeTexts(c);
      h.wait(RACER_WAIT + 5);
      expect(!c.racerText, 'a new player hears from Sal first');
      c.freightCompleted = 1;
      h.wait(RACER_WAIT + 5);
      expect(!c.racerText, 'and reads the last of it');
      readTexts(c);
      c.heat = 2;
      h.wait(3);
      expect(!c.racerText, 'nobody texts about racing in a chase');
      c.heat = 0;
      h.wait(RACER_WAIT + 1);
      expect(c.racerText === 'new', 'then it comes');
    },
  },
];

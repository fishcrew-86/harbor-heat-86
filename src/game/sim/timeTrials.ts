import { payRate } from '../data/essentials';
import { HEAT } from '../data/heatRules';
import { findPlacement } from '../data/sites';
import { circuitsOn, gatePlacement, MEDALS, trialById, type Medal, type TrialCircuit } from '../data/timeTrials';
import type { CareerEconomyState, CityConfig, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { saveCareerToStorage } from '../modes/economy';
import type { SimCommand, SimContext, SimFeatureModule } from './featureModule';
import { distXZ } from './math';
import { setRacerText } from './racerTexts';
import type { GameSimulation } from './simulation';

/**
 * Time trials (#810). Stop at a start line in any car and the lights count you in. Then it is through the gates in order:
 * against the clock on a street circuit, for points on a drift one. A medal pays Clean Cash once a day on each circuit,
 * and a better medal later that day pays the difference, so there is always a reason for one more try and never one to
 * drive the same loop all night.
 */
export const TRIAL = {
  /** The start box, in metres back from the line, and how slowly you must be going in it */
  boxLength: 9,
  stopped: 0.6,
  settleSec: 0.5,
  countSec: 3,
  /** Off the line before the lights go out */
  creep: 1.2,
  /** Still on the line this long after them: nobody is racing */
  idleSec: 6,
  /** Metres from the next gate at which you have clearly driven off */
  lostM: 260,
  /** Drift points for every metre travelled sideways, and the most that one stretch between two gates can give */
  perMetre: 20,
  legCap: 500,
  slideSpeed: 7,
  slideAngle: 0.14,
  resultSec: 7,
  splitSec: 2.6,
} as const;

/** Your best on one circuit, and what today has paid */
export interface TrialRecord {
  best?: number;
  /** Seconds at each gate of the best run; for a drift, the points */
  splits: number[];
  medal?: Medal;
  day: number;
  paid: number;
}
export type TrialRecords = Record<string, TrialRecord>;
export type TrialAction = 'pin' | 'cancel' | 'read-text' | 'delete-text';

export interface TrialResult {
  value: number | null;
  medal: Medal | null;
  record: boolean;
  previous?: number;
  pay: number;
  /** Why there is no result */
  why?: string;
}

export interface TrialView {
  circuit: TrialCircuit;
  stage: 'count' | 'run' | 'done';
  /** Seconds until the lights go out */
  countSec: number;
  sec: number;
  /** Gates passed, of how many */
  passed: number;
  total: number;
  points: number;
  sliding: boolean;
  /** Against your best run at the last gate: seconds, or points for a drift. Null when there is nothing to show. */
  split: number | null;
  /** The best medal still to be had, and what it asks for */
  medal: Medal | null;
  best?: number;
  /** The gate to drive through and the one after it, as indexes into circuit.gates */
  next: number;
  after: number | null;
  result: TrialResult | null;
}

interface Run {
  circuit: TrialCircuit;
  carId: string;
  stage: 'count' | 'run';
  countSec: number;
  sec: number;
  passed: number;
  points: number;
  leg: number;
  sliding: boolean;
  splits: number[];
}

export interface GatePose { x: number; y: number; z: number; yaw: number; width: number }
export function gatePose(city: CityConfig, c: TrialCircuit, i: number): GatePose {
  const node = findPlacement(city.sites, city.placements[gatePlacement(c.id, i)])!.node;
  return { x: node.x, y: node.baseY, z: node.z, yaw: node.yaw ?? 0, width: c.gates[i].width };
}
/** Along the way you drive (0 on the line, below it before) and across the road */
const toGate = (g: GatePose, p: { x: number; z: number }) => {
  const dx = p.x - g.x, dz = p.z - g.z, sin = Math.sin(g.yaw), cos = Math.cos(g.yaw);
  return { along: dx * sin + dz * cos, across: dx * cos - dz * sin };
};

export const totalGates = (c: TrialCircuit): number => c.gates.length * c.laps;
/** Which gate of the circuit the next one is after passing this many. The last of each lap is the start line. */
const gateAfter = (c: TrialCircuit, passed: number): number => (passed + 1) % c.gates.length;

export const beats = (c: TrialCircuit, a: number, b: number): boolean => (c.kind === 'drift' ? a > b : a < b);
export const medalFor = (c: TrialCircuit, value: number): Medal | null => MEDALS.find((m) => !beats(c, c.medals[m], value)) ?? null;

/** What a medal pays now: once a day, or the rest of it when it is better than the one that paid today */
export function trialPay(c: TrialCircuit, medal: Medal | null, record: Pick<TrialRecord, 'day' | 'paid'> | undefined, day: number): number {
  return medal ? Math.max(0, c.pay[medal] - (record?.day === day ? record.paid : 0)) : 0;
}

export const pinLabel = (c: TrialCircuit): string => `TIME TRIAL: ${c.name}`;
const GATE_PIN = 'NEXT GATE';
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

export class TimeTrials implements SimFeatureModule {
  readonly id = 'trial';
  private run: Run | null = null;
  private done: { circuit: TrialCircuit; run: Run; result: TrialResult; sec: number } | null = null;
  private settled = 0;
  /** The start line you still stand on after a run or a false start: roll off it first */
  private spent: string | null = null;
  private toldBusy = false;
  private last: { x: number; z: number } | null = null;
  private splitShown = 0;
  private split: number | null = null;
  private pinBefore: CareerEconomyState['pinnedWaypoint'] = null;

  constructor(private readonly sim: GameSimulation) {}

  get active(): boolean {
    return this.run !== null;
  }

  private record(c: TrialCircuit): TrialRecord | undefined {
    return this.sim.career.trials?.[c.id];
  }

  view(): TrialView | null {
    const run = this.run ?? this.done?.run;
    if (!run) return null;
    const c = run.circuit;
    const value = c.kind === 'drift' ? run.points : run.sec;
    const next = gateAfter(c, run.passed);
    const total = totalGates(c);
    return {
      circuit: c, stage: this.run ? this.run.stage : 'done', countSec: Math.max(0, run.countSec), sec: run.sec, passed: run.passed, total,
      points: Math.floor(run.points), sliding: run.sliding, split: this.splitShown > 0 ? this.split : null,
      medal: c.kind === 'drift' ? [...MEDALS].reverse().find((m) => value < c.medals[m]) ?? 'gold' : medalFor(c, value),
      best: this.record(c)?.best, next, after: run.passed + 1 < total ? gateAfter(c, run.passed + 1) : null,
      result: this.run ? null : this.done!.result,
    };
  }

  handleCommand(_ctx: SimContext, playerId: string, cmd: SimCommand): boolean {
    if (cmd.type !== this.id || playerId !== this.sim.localPlayerId) return false;
    const { action, id } = cmd.payload as { action: TrialAction; id?: string };
    const circuit = trialById(id);
    if (action === 'cancel') this.off('Trial cancelled.');
    else if (action === 'read-text') setRacerText(this.sim.career, 'read');
    else if (action === 'delete-text') setRacerText(this.sim.career, 'gone');
    else if (circuit) {
      const { x, z } = gatePose(this.sim.city, circuit, 0);
      this.sim.career.pinnedWaypoint = { label: pinLabel(circuit), x, z };
    }
    return true;
  }

  reset(): void {
    this.run = this.done = this.spent = this.last = null;
    this.settled = this.splitShown = 0;
    // a run is not saved, so nor is the way to its next gate
    const { career } = this.sim;
    if (career.pinnedWaypoint?.label.startsWith(GATE_PIN)) career.pinnedWaypoint = null;
  }

  tick(_ctx: SimContext, dt: number): void {
    this.splitShown -= dt;
    if (this.done && (this.done.sec -= dt) <= 0) this.done = null;
    const car = this.sim.getLocalVehicle();
    if (!this.run) return this.waitAtLine(car, dt);
    if (!car || car.id !== this.run.carId || car.disabled) return this.off(car?.disabled ? 'Your car is wrecked.' : 'You got out of the car.');
    if (this.run.stage === 'count') this.countIn(this.run, car, dt);
    else this.race(this.run, car, dt);
  }

  /** The circuit whose start box this car stands in, facing the right way */
  private lineUnder(car: VehicleState): TrialCircuit | undefined {
    return circuitsOn(this.sim.city).find((c) => {
      const g = gatePose(this.sim.city, c, 0), { along, across } = toGate(g, car.pos);
      return along < 0.5 && along > -TRIAL.boxLength && Math.abs(across) < g.width / 2 && Math.abs(car.pos.y - g.y) < 3 && Math.cos(car.yaw - g.yaw) > 0.8;
    });
  }

  private waitAtLine(car: VehicleState | null | undefined, dt: number): void {
    const { sim } = this;
    const line = car && !car.disabled && !VEHICLE_ARCHETYPES[car.archetype].air && !VEHICLE_ARCHETYPES[car.archetype].water ? this.lineUnder(car) : undefined;
    if (!line) this.spent = null;
    if (!line || !car || Math.abs(car.speed) > TRIAL.stopped || this.spent === line.id) {
      this.settled = 0;
      if (!line) this.toldBusy = false;
      return;
    }
    this.settled += dt;
    if (this.settled < TRIAL.settleSec) return;
    const c = sim.career;
    if (c.heat >= HEAT.chase || sim.taxi || c.activeFreightJob || sim.getaway.run) {
      if (!this.toldBusy) sim.sandbox.pushEvent(c.heat >= HEAT.chase ? 'Lose the police before you race.' : 'Finish the job you have before you race.', 'info');
      this.toldBusy = true;
      return;
    }
    this.done = null;
    this.run = { circuit: line, carId: car.id, stage: 'count', countSec: TRIAL.countSec, sec: 0, passed: 0, points: 0, leg: 0, sliding: false, splits: [] };
    this.pinBefore = c.pinnedWaypoint?.label === pinLabel(line) ? null : c.pinnedWaypoint;
    this.pinNext(this.run);
    sim.cue('trial_light');
  }

  private countIn(run: Run, car: VehicleState, dt: number): void {
    if (Math.abs(car.speed) > TRIAL.creep) return this.off('Too early. Stop at the line again.');
    const before = Math.ceil(run.countSec);
    run.countSec -= dt;
    if (run.countSec <= 0) {
      run.stage = 'run';
      this.last = { x: car.pos.x, z: car.pos.z };
      this.sim.cue('trial_go');
    } else if (Math.ceil(run.countSec) < before) this.sim.cue('trial_light');
  }

  private race(run: Run, car: VehicleState, dt: number): void {
    const { circuit: c } = run;
    const from = this.last ?? car.pos;
    run.sec += dt;
    this.slide(run, car, dt);
    const next = gatePose(this.sim.city, c, gateAfter(c, run.passed));
    const a = toGate(next, from), b = toGate(next, car.pos);
    this.last = { x: car.pos.x, z: car.pos.z };
    if (a.along <= 0 && b.along > 0) {
      const part = a.along / (a.along - b.along);
      if (Math.abs(a.across + (b.across - a.across) * part) < next.width / 2 + 0.5) return this.pass(run, run.sec - (1 - part) * dt);
    }
    if (run.passed === 0 && run.sec > TRIAL.idleSec && Math.abs(car.speed) < TRIAL.stopped && this.lineUnder(car)) return this.off('Nobody left the line.');
    if (run.sec > c.limitSec) return this.off('Out of time.');
    if (distXZ(car.pos, next) > TRIAL.lostM) this.off('You left the circuit.');
  }

  /** Points for the metres you go sideways, on the ground and at some speed. Each stretch has a most, so nobody spins on the spot. */
  private slide(run: Run, car: VehicleState, dt: number): void {
    const { x, z } = car.vel, speed = Math.hypot(x, z);
    const side = Math.abs(x * Math.cos(car.yaw) - z * Math.sin(car.yaw));
    run.sliding = car.grounded && speed > TRIAL.slideSpeed && side / speed > Math.sin(TRIAL.slideAngle);
    if (run.circuit.kind !== 'drift' || !run.sliding) return;
    const won = Math.min(side * dt * TRIAL.perMetre, TRIAL.legCap - run.leg);
    run.leg += won;
    run.points += won;
  }

  private pass(run: Run, at: number): void {
    const { circuit: c } = run;
    run.passed++;
    run.leg = 0;
    const value = c.kind === 'drift' ? Math.floor(run.points) : at;
    run.splits.push(value);
    const old = this.record(c)?.splits[run.passed - 1];
    this.split = old === undefined ? null : value - old;
    this.splitShown = TRIAL.splitSec;
    if (run.passed >= totalGates(c)) return this.finish(run, value, at);
    this.sim.cue('trial_gate');
    this.pinNext(run);
  }

  private finish(run: Run, value: number, sec: number): void {
    const { circuit: c } = run;
    const { career, townClock } = this.sim;
    run.sec = sec;
    const medal = medalFor(c, value);
    const old = this.record(c);
    const record = old?.best === undefined || beats(c, value, old.best);
    const share = trialPay(c, medal, old, townClock.day);
    const pay = Math.round(share * payRate(career));
    const paidToday = (old?.day === townClock.day ? old.paid : 0) + share;
    const kept = record || !old ? { best: value, splits: run.splits, ...(medal ? { medal } : {}) } : old;
    career.trials = { ...career.trials, [c.id]: { ...kept, day: townClock.day, paid: paidToday } };
    career.cleanCash += pay;
    this.sim.cue(medal ? 'trial_medal' : 'trial_gate');
    this.end({ value, medal, record, previous: old?.best, pay });
    this.sim.sandbox.pushEvent(`${c.name}: ${showValue(c, value)}${medal ? ` · ${medal} medal` : ''}${pay ? ` · +${money(pay)} Clean Cash` : ''}`, medal ? 'success' : 'info');
  }

  private off(why: string): void {
    if (this.run) this.end({ value: null, medal: null, record: false, pay: 0, why });
  }

  private end(result: TrialResult): void {
    const run = this.run!;
    const { career } = this.sim;
    this.done = { circuit: run.circuit, run, result, sec: TRIAL.resultSec };
    this.run = this.last = null;
    this.settled = 0;
    this.spent = run.circuit.id;
    if (career.pinnedWaypoint?.label.startsWith(GATE_PIN)) career.pinnedWaypoint = this.pinBefore;
    this.pinBefore = null;
    saveCareerToStorage(career);
  }

  /** The route on the minimap leads to the next gate, unless you pinned something yourself on the way */
  private pinNext(run: Run): void {
    const { career, city } = this.sim;
    if (run.passed > 0 && !career.pinnedWaypoint?.label.startsWith(GATE_PIN)) return;
    const { x, z } = gatePose(city, run.circuit, gateAfter(run.circuit, run.passed));
    career.pinnedWaypoint = { label: `${GATE_PIN} ${run.passed + 1}/${totalGates(run.circuit)}`, x, z };
  }
}

/** 0:41.27, or 2,430 points */
export function showValue(c: Pick<TrialCircuit, 'kind'>, value: number): string {
  if (c.kind === 'drift') return `${Math.floor(value).toLocaleString('en-US')} points`;
  const cs = Math.floor(value * 100 + 1e-6);
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

import { CAR_SPOT, GETAWAY_JOBS, GETAWAY_NIGHT, isGetawayHour, type GetawayJob } from '../data/getawayJobs';
import { payRate } from '../data/essentials';
import { HEAT } from '../data/heatRules';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { CareerEconomyState, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { SimCommand, SimContext, SimFeatureModule } from './featureModule';
import { distXZ, isInOutskirts } from './math';
import { canSee } from './perception';
import { townHours } from './simClock';
import type { GameSimulation } from './simulation';

/**
 * Getaway driver (#810): at night the phone offers marked cars to move. Walk to the car, drive it to the buyer before
 * the time is up, and get Clean Cash: more for a car nobody saw and nobody scratched. The car is the buyer's, never one
 * of yours, and is gone again afterwards.
 */
export const GETAWAY = {
  /** Seconds to reach the marked car, and seconds you may be out of it on the way */
  pickupSec: 180,
  outSec: 20,
  /** Police have to keep the car in view this long to notice it; out of view this long, it is a new sighting next time */
  noticeSec: 0.6,
  forgetSec: 6,
  /** What each sighting costs, and the least that is left of the pay for it */
  perSighting: 0.2,
  leastUnseen: 0.4,
  /** A car knocked down by its whole health once is worth this little */
  leastWhole: 0.3,
  /** Full pay is for a car nobody saw and without a scratch; anything less starts here */
  notPerfect: 0.8,
  scratch: 0.01,
  /** How close to the buyer's spot you stop, how slowly, and for how long */
  reach: 6,
  stopped: 1.5,
  handOverSec: 1,
} as const;

export interface GetawayRun {
  /** A job from GETAWAY_JOBS */
  id: string;
  carId: string;
  stage: 'pickup' | 'drive';
  leftSec: number;
  /** Times the police noticed the car */
  seen: number;
  /** Health the car lost on the way, as a share of all it has. Repairs don't bring it back. */
  damage: number;
}

export interface GetawayLog {
  /** The Town Clock day whose night `taken` is about */
  night: number;
  /** Jobs taken tonight: each is offered once a night */
  taken: string[];
  run?: GetawayRun | null;
}

export type GetawayAction = 'accept' | 'cancel' | 'pin';

/** What the phone and the objective card show */
export interface GetawayView {
  job: GetawayJob;
  stage: GetawayRun['stage'];
  leftSec: number;
  /** Seconds left to get back in; null while you drive */
  outSec: number | null;
  seen: number;
  /** A police officer has the car in view right now */
  watched: boolean;
  /** 0 to 1 */
  condition: number;
  pay: number;
  tooHot: boolean;
}

const PREFIX = 'getaway_';
const PIN = /^GETAWAY (CAR|DROP): /;
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** A buyer's car, also when the job is over and it waits to be collected. The chop shop won't touch one. */
export const isGetawayCar = (v: Pick<VehicleState, 'id'>): boolean => v.id.startsWith(PREFIX);

/** The Clean Cash a drive is worth so far */
export function getawayPay(full: number, seen: number, damage: number): number {
  if (seen === 0 && damage < GETAWAY.scratch) return full;
  const unseen = Math.max(GETAWAY.leastUnseen, 1 - GETAWAY.perSighting * seen);
  const whole = Math.max(GETAWAY.leastWhole, 1 - (1 - GETAWAY.leastWhole) * Math.max(0, damage));
  return Math.round((full * GETAWAY.notPerfect * unseen * whole) / 10) * 10;
}

/** Tonight's jobs that are still to be had. They take turns from night to night. */
export function getawayOffers(career: CareerEconomyState, day: number, hour: number): GetawayJob[] {
  if (!isGetawayHour(hour)) return [];
  const taken = career.getaway?.night === day ? career.getaway.taken : [];
  return Array.from({ length: GETAWAY_NIGHT.offers }, (_, i) => GETAWAY_JOBS[(day + i) % GETAWAY_JOBS.length])
    .filter((job) => !taken.includes(job.id));
}

export class GetawayRuns implements SimFeatureModule {
  readonly id = 'getaway';
  /** Set by a reload until the first step shows whether the saved session put the car back on the road */
  private justLoaded = false;
  private lastHealth: number | null = null;
  private outSec = 0;
  private stoppedSec = 0;
  private watchedSec = 0;
  private unwatchedSec = 0;
  private lookSec = 0;
  private inView = false;
  private noticed = false;
  private hotWarned = false;

  constructor(private readonly sim: GameSimulation) {}

  get run(): GetawayRun | null {
    return this.sim.career.getaway?.run ?? null;
  }

  /** The police know this car right now: they pull it over */
  get spotted(): boolean {
    return this.noticed && this.inView;
  }

  private job(run: GetawayRun): GetawayJob {
    return GETAWAY_JOBS.find((j) => j.id === run.id)!;
  }

  private car(run: GetawayRun): VehicleState | undefined {
    return this.sim.vehicles.find((v) => v.id === run.carId);
  }

  private say(text: string, tone: 'info' | 'gold' | 'alert' | 'success' = 'info'): void {
    this.sim.sandbox.pushEvent(text, tone);
  }

  view(): GetawayView | null {
    const { run } = this;
    if (!run) return null;
    const job = this.job(run);
    return {
      job, stage: run.stage, leftSec: Math.max(0, run.leftSec),
      outSec: run.stage === 'drive' && this.sim.getLocalAgent().vehicleId !== run.carId ? Math.max(0, GETAWAY.outSec - this.outSec) : null,
      seen: run.seen, watched: this.inView, condition: Math.max(0, 1 - run.damage),
      pay: getawayPay(job.pay, run.seen, run.damage), tooHot: this.sim.career.heat >= HEAT.chase,
    };
  }

  handleCommand(_ctx: SimContext, playerId: string, cmd: SimCommand): boolean {
    if (cmd.type !== this.id || playerId !== this.sim.localPlayerId) return false;
    const { action, id } = cmd.payload as { action: GetawayAction; id?: string };
    if (action === 'accept') this.accept(id);
    else if (this.run && action === 'pin') this.pin(this.run);
    else if (this.run && action === 'cancel') this.end('Getaway job cancelled.', 'info');
    return true;
  }

  private accept(id?: string): void {
    const { sim } = this;
    const c = sim.career;
    if (this.run) return this.say('Finish the getaway job you have first, or cancel it in the phone.');
    if (sim.taxi || c.activeFreightJob || c.activeSmuggleRun) return this.say('Finish the job you have first, or cancel it in the phone.');
    const { day } = sim.townClock;
    const job = getawayOffers(c, day, townHours(sim.townClock)).find((j) => j.id === id);
    if (!job) return this.say('That job is gone. New ones come in every night.');
    const spot = resolveCityPlacementVec3(sim.city, job.pickup);
    if (sim.vehicles.some((v) => distXZ(v.pos, spot) < CAR_SPOT.clear)) return this.say('Something is parked where that car should stand. Try another job.');
    const taken = c.getaway?.night === day ? c.getaway.taken : [];
    const run: GetawayRun = { id: job.id, carId: `${PREFIX}${job.id}_${day}`, stage: 'pickup', leftSec: GETAWAY.pickupSec, seen: 0, damage: 0 };
    c.getaway = { night: day, taken: [...taken, job.id], run };
    this.startOver();
    this.park(run);
    this.pin(run);
    saveCareerToStorage(c);
    this.say(`Job taken. The ${job.car.label} is waiting at ${job.pickupName}. Keep it clean and out of sight.`, 'success');
  }

  private startOver(): void {
    this.lastHealth = null;
    this.outSec = this.stoppedSec = this.watchedSec = this.unwatchedSec = this.lookSec = 0;
    this.inView = this.noticed = this.hotWarned = false;
  }

  /** Puts the marked car at its spot */
  private park(run: GetawayRun): void {
    const { sim } = this;
    const { pickup, car } = this.job(run);
    sim.vehicles = sim.vehicles.filter((v) => v.id !== run.carId);
    const made = sim.spawnPlayerVehicle(car.archetype, resolveCityPlacementVec3(sim.city, pickup), findPlacement(sim.city.sites, sim.city.placements[pickup])!.node.yaw);
    Object.assign(made, { id: run.carId, label: car.label, color: car.color, accentColor: car.accentColor, ownerId: null, isPersonalOwned: false });
  }

  private pin(run: GetawayRun): void {
    const job = this.job(run);
    const drive = run.stage === 'drive';
    const { x, z } = resolveCityPlacementVec3(this.sim.city, drive ? job.drop : job.pickup);
    this.sim.career.pinnedWaypoint = { label: drive ? `GETAWAY DROP: ${job.dropName}` : `GETAWAY CAR: ${job.pickupName}`, x, z };
  }

  /** The job is over, however it went. Whoever sits in the car may stay there; it is collected once they are out. */
  private end(text: string, tone: 'info' | 'alert' | 'success'): void {
    const c = this.sim.career;
    if (c.getaway) c.getaway.run = null;
    if (c.pinnedWaypoint && PIN.test(c.pinnedWaypoint.label)) c.pinnedWaypoint = null;
    this.startOver();
    saveCareerToStorage(c);
    this.say(text, tone);
  }

  /** The run and its numbers are in the career, the car in the saved session. Without a session the drive starts over. */
  reset(): void {
    this.startOver();
    const log = this.sim.career.getaway;
    if (!log?.run) return;
    if (!GETAWAY_JOBS.some((j) => j.id === log.run!.id) || !log.run.carId.startsWith(PREFIX)) {
      log.run = null;
      return;
    }
    this.park(log.run);
    this.justLoaded = true;
  }

  tick(_ctx: SimContext, dt: number): void {
    const { run, sim } = this;
    this.collectCars();
    if (!run) return;
    const me = sim.getLocalAgent();
    const car = this.car(run);
    if (this.justLoaded) {
      this.justLoaded = false;
      const spot = resolveCityPlacementVec3(sim.city, this.job(run).pickup);
      if (run.stage === 'drive' && car && me.vehicleId !== car.id && distXZ(car.pos, spot) < 3) {
        Object.assign(run, { stage: 'pickup', leftSec: GETAWAY.pickupSec, seen: 0, damage: 0 });
        this.pin(run);
      }
    }
    if (!car || car.disabled) return this.end('The car is wrecked. No pay for this one.', 'alert');
    run.leftSec -= dt;
    if (run.stage === 'pickup') {
      if (me.vehicleId === car.id) return this.setOff(run);
      if (run.leftSec <= 0) this.end('You took too long: somebody else moved the car.', 'alert');
      return;
    }
    run.damage += Math.max(0, (this.lastHealth ?? car.health) - car.health) / car.maxHealth;
    this.lastHealth = car.health;
    if (run.leftSec <= 0) return this.end('Too late: the buyer is gone. Leave the car, somebody will collect it.', 'alert');
    if (me.vehicleId !== car.id) return this.outOfCar(car, dt);
    this.outSec = 0;
    this.watchFor(run, car, dt);
    this.arrive(run, car, dt);
  }

  private setOff(run: GetawayRun): void {
    const job = this.job(run);
    run.stage = 'drive';
    run.leftSec = job.limitSec;
    this.pin(run);
    saveCareerToStorage(this.sim.career);
    this.say(`Take it to ${job.dropName}. ${job.limitSec} seconds. Stay away from the police.`, 'gold');
  }

  private outOfCar(car: VehicleState, dt: number): void {
    this.inView = this.noticed = false;
    if (this.outSec === 0) this.say(`Get back in the ${car.label} within ${GETAWAY.outSec} seconds or the job is off.`, 'alert');
    this.outSec += dt;
    // an arrest puts you on foot at the precinct, far from the car
    if (this.outSec > GETAWAY.outSec || distXZ(this.sim.getLocalAgent().pos, car.pos) > CAR_SPOT.leftBehind) this.end('You left the car behind. The job is off.', 'alert');
  }

  /** Police who have the car in plain view for a moment notice it. That counts once until you have been out of sight. */
  private watchFor(run: GetawayRun, car: VehicleState, dt: number): void {
    this.lookSec -= dt;
    if (this.lookSec <= 0) {
      this.lookSec = 0.1;
      this.inView = this.policeSee(car);
    }
    if (!this.inView) {
      this.watchedSec = 0;
      this.unwatchedSec += dt;
      if (this.unwatchedSec >= GETAWAY.forgetSec) this.noticed = false;
      return;
    }
    this.unwatchedSec = 0;
    this.watchedSec += dt;
    if (this.noticed || this.watchedSec < GETAWAY.noticeSec) return;
    this.noticed = true;
    run.seen++;
    saveCareerToStorage(this.sim.career);
    this.say(`The police saw the car. It is worth ${money(getawayPay(this.job(run).pay, run.seen, run.damage))} now.`, 'alert');
  }

  private policeSee(car: VehicleState): boolean {
    const { sim } = this;
    if (isInOutskirts(sim.city, car.pos.z)) return false; // their beat ends at the canal
    const target = { ...car.pos, y: car.pos.y + 1.2 };
    const near = sim.agents.filter((a) => a.isPolice && a.alive && distXZ(a.pos, target) < CAR_SPOT.sight);
    if (!near.length) return false;
    const world = sim.sightWorld();
    return near.some((a) => canSee(a, target, townHours(sim.townClock), world));
  }

  private arrive(run: GetawayRun, car: VehicleState, dt: number): void {
    const job = this.job(run);
    const c = this.sim.career;
    const spot = resolveCityPlacementVec3(this.sim.city, job.drop);
    const there = distXZ(car.pos, spot) <= GETAWAY.reach && Math.abs(car.pos.y - spot.y) < 2.5 && Math.abs(car.speed) < GETAWAY.stopped;
    if (!there) {
      this.stoppedSec = 0;
      this.hotWarned = false;
      return;
    }
    if (c.heat >= HEAT.chase) {
      if (!this.hotWarned) this.say('The buyer won\'t come out while the police are after you. Lose them first.', 'alert');
      this.hotWarned = true;
      return;
    }
    this.stoppedSec += dt;
    if (this.stoppedSec < GETAWAY.handOverSec) return;
    const pay = Math.round(getawayPay(job.pay, run.seen, run.damage) * payRate(c));
    const perfect = run.seen === 0 && run.damage < GETAWAY.scratch;
    c.cleanCash += pay;
    this.sim.exitOrEnter(this.sim.getLocalAgent());
    this.end(`Car handed over: +${money(pay)} Clean Cash · ${perfect ? 'unseen, not a scratch' : `${run.seen ? `seen ${run.seen}×` : 'unseen'} · car ${Math.round((1 - run.damage) * 100)}%`}`, 'success');
  }

  /** Cars of jobs that are over: locked as soon as they are empty, and gone once nobody is looking */
  private collectCars(): void {
    const { sim } = this;
    const active = this.run?.carId;
    const old = sim.vehicles.filter((v) => isGetawayCar(v) && v.id !== active && !v.driverId);
    if (!old.length) return;
    for (const car of old) {
      if (car.locked && car.ownerId === PREFIX) continue;
      Object.assign(car, { locked: true, ownerId: PREFIX });
      if (sim.unloadOntoGround(car)) this.say('Your things from the car are on the ground beside it.');
    }
    const gone = old.filter((v) => distXZ(v.pos, sim.getLocalAgent().pos) > CAR_SPOT.collected && !sim.inPlayerView(sim.getLocalAgent(), v.pos));
    if (gone.length) sim.vehicles = sim.vehicles.filter((v) => !gone.includes(v));
  }
}

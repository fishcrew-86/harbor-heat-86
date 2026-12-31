import { payRate } from '../data/essentials';
import type { AgentState, FreightNodeDef, VehicleState } from '../data/types';
import { callFare, sortedCalls, type CabCall, type CabRider } from './cabBoard';
import { cabStanding, FARES, fareBudget, fareMode, farePay, feelRide, LATE_SEC, rideComfort, standingAfter, vipRefusal, VIP_STANDING, type FareMode, type Jolt } from './fareModes';
import { lowerExposure, payClean, saveCareerToStorage } from '../modes/economy';
import { townHours } from './simClock';
import { supplyMultiplier } from './townSupply';
import type { SimFeatureModule } from './featureModule';
import type { GameSimulation } from './simulation';

export const MEDALLION_PRICE = 900;
export const TAXI_EXIT_GRACE_SEC = 5;
export type TaxiAction = 'buy' | 'start' | 'urgent' | 'vip' | 'wanted' | 'skip' | 'stop' | `take:${string}`;

export interface TaxiShift {
  carId: string;
  pickup: FreightNodeDef;
  destination: FreightNodeDef;
  /** Metres by road from one to the other */
  meters?: number;
  hails: number;
  /** 'Rowdy' is only in saves from before fares had modes */
  rider: CabRider | 'Rowdy';
  name?: string;
  /** How the trip is judged and paid (fareModes.ts). Missing in older saves: Comfort. */
  mode?: FareMode;
  patience: number;
  budget: number;
  damage: number;
  roughness: number;
  lastHealth: number;
  police: boolean;
  exitGraceSec?: number;
  push?: number;
  lastVel?: { x: number; z: number };
  roughWarnCooldown?: number;
  smoothSec?: number;
  smoothPraised?: boolean;
}

/** A sedan or coupe takes anybody. An exotic only takes VIPs. */
export function isCab(v: VehicleState | null, mode: FareMode = 'comfort'): v is VehicleState {
  return !!v && !v.disabled && (v.archetype === 'sedan' || v.archetype === 'coupe' || (mode === 'vip' && v.archetype === 'exotic'));
}

/** A fare this comfortable (0 to 1) ends on a chime */
const SMOOTH_FARE = 0.9;
const JOLT_TEXT: Record<Jolt, string> = { brake: 'Brake softer!', turn: 'Easy on the corners!', speed: 'Easy on the gas!' };

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function endShift(sim: GameSimulation) {
  const c = sim.career;
  if (c.activeFreightJob?.kind === 'taxi') c.activeFreightJob = null;
  if (sim.taxi && [sim.taxi.pickup, sim.taxi.destination].some(n => n.x === c.pinnedWaypoint?.x && n.z === c.pinnedWaypoint.z)) {
    c.pinnedWaypoint = null;
  }
  sim.taxi = null;
  saveCareerToStorage(c);
}

/** What today does to every fare: a good night's sleep, and a well-supplied town */
export const cabRate = (sim: Pick<GameSimulation, 'career'>): number =>
  payRate(sim.career) * supplyMultiplier(sim.career.townSupply, sim.career.day, 'taxi');

const KIND: Partial<Record<TaxiAction, CabRider>> = { start: 'Commuter', urgent: 'Rush', vip: 'VIP', wanted: 'Wanted' };

/** Whom an action is about: somebody on the list, or the nearest of a kind. Declining moves on to somebody who isn't wanted. */
function findCall(sim: GameSimulation, action: TaxiAction): CabCall | null {
  const calls = sim.cabBoard.list();
  if (action.startsWith('take:')) return calls.find((call) => call.id === action.slice(5)) ?? null;
  const rider = action === 'skip' && sim.taxi ? KIND[fareMode(sim.taxi) === 'comfort' ? 'start' : fareMode(sim.taxi) === 'vip' ? 'vip' : 'urgent'] : KIND[action];
  const near = sortedCalls(calls.filter((call) => call.rider === (rider ?? 'Commuter')), sim.getLocalAgent().pos, false);
  return near.find((call) => action !== 'skip' || call.pickup.id !== sim.taxi?.pickup.id) ?? near[0] ?? null;
}

export function taxiAction(sim: GameSimulation, action: TaxiAction) {
  const c = sim.career;
  const say = (msg: string) => sim.sandbox.pushEvent(msg, 'info');
  if (action === 'buy') {
    if (c.taxiMedallion) return;
    if (!payClean(c, MEDALLION_PRICE)) return say('Not enough clean cash for a medallion.');
    c.taxiMedallion = true;
    saveCareerToStorage(c);
    return say('Taxi medallion issued for life. Pick a rider in the Taxi app, in a sedan or coupe.');
  }
  if (action === 'stop') {
    if (!sim.taxi) return;
    endShift(sim);
    return say('Off duty. Fare cancelled.');
  }
  const car = sim.getLocalVehicle();
  const call = findCall(sim, action);
  if (!call) return say('Another cab got there first. Pick somebody else in the Taxi app.');
  const { mode, rider, pickup, destination, name } = call;
  if (!c.taxiMedallion || !isCab(car, mode)) {
    return say(mode === 'vip' ? 'You need a medallion and a working sedan, coupe or Stiletto.' : 'You need a medallion and a working sedan or coupe.');
  }
  const refusal = mode === 'vip' ? vipRefusal(c, car) : null;
  if (refusal) return say(`No VIP will ride yet: ${refusal[0].toLowerCase()}${refusal.slice(1)}.`);
  if (c.activeFreightJob && !(action === 'skip' && sim.taxi && !c.activeFreightJob.pickedUp)) {
    return say('Finish your freight job first, or cancel it in the phone\'s Journal.');
  }
  if (sim.getaway.run) return say('Finish your getaway job first, or cancel it in the phone.');
  if (c.activeSmuggleRun) return say('Finish your smuggling run first, or cancel it in the phone\'s Journal.');
  const budget = fareBudget(mode, call.meters);
  const payoutClean = callFare(call, townHours(sim.townClock));
  sim.cabBoard.replace(call.id);
  sim.taxi = {
    carId: car.id, pickup, destination, meters: call.meters, rider, name, mode, hails: sim.cabBoard.list().length, patience: 150, budget,
    damage: 0, roughness: 0, lastHealth: car.health, police: false,
  };
  c.activeFreightJob = {
    kind: 'taxi', id: 'cab_' + sim.elapsedSec, title: (rider === 'Wanted' ? 'Wanted rider' : `${FARES[mode].name} fare`) + ' to ' + destination.name,
    pickupNodeId: pickup.id, dropoffNodeId: destination.id, pickedUp: false, payoutClean,
  };
  c.pinnedWaypoint = { label: 'PICKUP: ' + pickup.name, x: pickup.x, z: pickup.z };
  saveCareerToStorage(c);
  say(`${rider === 'Wanted' ? 'WANTED RIDER' : `${FARES[mode].name.toUpperCase()} FARE`}: ${name}, ${pickup.name} to ${destination.name}, $${payoutClean.toLocaleString()}. ${FARES[mode].pitch}`);
}

/** Beside or parked at a cab stand, with no other job on */
function atStand(sim: GameSimulation, me: AgentState) {
  const c = sim.career, car = sim.getLocalVehicle();
  if (c.activeFreightJob || c.activeSmuggleRun || (car && Math.hypot(car.vel.x, car.vel.z) > 1.5)) return false;
  const at = car?.pos ?? me.pos;
  return sim.city.freightNodes.some((n) => n.kind === 'taxi_stand' && distance(at, n) < n.radius && Math.abs(at.y - n.baseY) < 2);
}

/** What a cab stand says: how to get a license, what to bring, or [E] to start (#648) */
export function cabStandPrompt(sim: GameSimulation, me: AgentState): string | null {
  if (!atStand(sim, me)) return null;
  if (!sim.career.taxiMedallion) return `Cab stand · Get a cab license in the Taxi app on your phone · $${MEDALLION_PRICE} Clean`;
  return isCab(sim.getLocalVehicle()) ? '[E] Take the nearest cab fare' : 'Cab stand · Drive up in a sedan or coupe to pick up fares';
}

/** [E] in your car at a cab stand. True if it started a fare. */
export function pressCabStand(sim: GameSimulation, me: AgentState): boolean {
  if (!sim.career.taxiMedallion || !isCab(sim.getLocalVehicle()) || !atStand(sim, me)) return false;
  taxiAction(sim, 'start');
  return !!sim.taxi;
}

export function stepTaxi(sim: GameSimulation, dt: number) {
  const ride = sim.taxi;
  if (!ride) return;
  const c = sim.career;
  const job = c.activeFreightJob;
  const car = sim.getLocalVehicle();
  const ownedCab = sim.vehicles.find((v) => v.id === ride.carId) ?? null;
  const mode = fareMode(ride);
  // an Urgent rider who is late sits on for a while, for less money
  const quitsAt = mode === 'urgent' && job?.pickedUp ? -LATE_SEC : 0;
  ride.patience -= dt;
  if (!job || job.kind !== 'taxi' || !isCab(ownedCab, mode) || ride.patience <= quitsAt) {
    endShift(sim);
    sim.sandbox.pushEvent(ride.patience <= quitsAt ? 'Passenger ran out of patience.' : 'Cab unavailable. Fare cancelled.', 'alert');
    return;
  }
  if (!car || car.id !== ride.carId) {
    if (ride.exitGraceSec === undefined) {
      ride.exitGraceSec = TAXI_EXIT_GRACE_SEC;
      sim.sandbox.pushEvent(`Stepped out of your cab! Get back in within ${TAXI_EXIT_GRACE_SEC}s or the fare cancels.`, 'alert');
    }
    ride.exitGraceSec -= dt;
    if (ride.exitGraceSec <= 0) {
      endShift(sim);
      sim.sandbox.pushEvent('Left the cab too long. Fare cancelled.', 'alert');
    }
    return;
  }
  ride.exitGraceSec = undefined;
  const speed = Math.hypot(car.vel.x, car.vel.z);
  if (!job.pickedUp) {
    if (speed > 1.5 || distance(car.pos, ride.pickup) > ride.pickup.radius + 2 || Math.abs(car.pos.y - ride.pickup.baseY) > 2) return;
    job.pickedUp = true;
    ride.lastHealth = car.health;
    ride.lastVel = undefined;
    ride.push = 0;
    ride.patience = ride.budget;
    if (ride.rider === 'Wanted') sim.addHeat(1, 'Wanted passenger spotted');
    const { name, x, z } = ride.destination, who = ride.name ?? 'Aboard';
    c.pinnedWaypoint = { label: 'TAXI DROP: ' + name, x, z };
    sim.sandbox.pushEvent(mode === 'urgent' ? `${who}: “${name}, and step on it!”`
      : mode === 'vip' ? `${who}: “${name}. Don't spill my drink.”` : `${who}: “${name}, no rush.”`, 'success');
    return;
  }
  const dmgDelta = Math.max(0, ride.lastHealth - car.health);
  ride.damage += dmgDelta;
  ride.lastHealth = car.health;
  const jolt = feelRide(ride, car.vel, dt);
  ride.roughWarnCooldown = Math.max(0, (ride.roughWarnCooldown ?? 0) - dt);
  if (mode !== 'urgent') {
    if (jolt || dmgDelta >= 1) ride.smoothSec = 0;
    if ((dmgDelta >= 4 || jolt) && ride.roughWarnCooldown <= 0) {
      ride.roughWarnCooldown = 6;
      sim.cue('taxi_jolt');
      sim.sandbox.pushEvent(`${dmgDelta >= 4 || !jolt ? 'Watch the car!' : JOLT_TEXT[jolt]} Your tip is shrinking.`, 'alert');
    } else if (speed >= 10 && !jolt && dmgDelta === 0) {
      ride.smoothSec = (ride.smoothSec ?? 0) + dt;
      if (!ride.smoothPraised && ride.smoothSec >= 5) {
        ride.smoothPraised = true;
        sim.sandbox.pushEvent('Smooth driving: your passenger is happy.', 'success');
      }
    }
  }
  if (c.heat > 0) ride.police = true;
  const dest = ride.destination;
  if (speed > 1.5 || distance(car.pos, dest) > dest.radius + 2 || Math.abs(car.pos.y - dest.baseY) > 2) return;
  const rate = cabRate(sim), { fare, extra } = farePay(ride, job.payoutClean);
  const tip = Math.round(extra * rate), pay = Math.round(fare * rate) + tip;
  const supplied = supplyMultiplier(c.townSupply, c.day, 'taxi') > 1;
  c.cleanCash += pay;
  const before = cabStanding(c);
  c.taxiStanding = standingAfter(ride, before);
  c.taxiFares = (c.taxiFares ?? 0) + 1;
  const legit = ride.rider !== 'Wanted' && lowerExposure(c, 1) > 0;
  endShift(sim);
  if (mode !== 'urgent' && rideComfort(ride) >= SMOOTH_FARE) sim.cue('taxi_smooth_fare');
  const how = mode !== 'urgent' ? `${Math.round(rideComfort(ride) * 100)}% comfort · $${tip.toLocaleString()} tip`
    : ride.patience >= 0 ? `${Math.ceil(ride.patience)}s to spare · $${tip.toLocaleString()} early bonus` : `${Math.ceil(-ride.patience)}s late`;
  sim.sandbox.pushEvent(`Fare complete +$${pay.toLocaleString()} clean · ${how}${supplied ? ' · supply boost' : ''}${legit ? ' · Exposure -1' : ''}`, 'success');
  if (before < VIP_STANDING && c.taxiStanding >= VIP_STANDING) sim.sandbox.pushEvent('VIPs are asking for you now. See the Taxi app.', 'success');
  else if (c.taxiStanding < before) sim.sandbox.pushEvent('The VIP was not amused. Drive two good fares to win them back.', 'alert');
}

export function createTaxiModule(sim: GameSimulation): SimFeatureModule {
  return {
    id: 'taxi',
    tick(_ctx, dt) {
      sim.cabBoard.tick(dt);
      stepTaxi(sim, dt);
    },
    handleCommand(_ctx, playerId, cmd) {
      if (cmd.type !== 'taxi' || playerId !== sim.localPlayerId) return false;
      taxiAction(sim, cmd.payload as TaxiAction);
      return true;
    },
    reset() {
      sim.taxi = null;
      sim.cabBoard.reset();
    },
  };
}

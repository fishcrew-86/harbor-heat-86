import { payRate } from '../data/essentials';
import type { AgentState, FreightNodeDef, VehicleState } from '../data/types';
import { lowerExposure, payClean, saveCareerToStorage } from '../modes/economy';
import { townHours } from './simClock';
import { supplyMultiplier } from './townSupply';
import type { SimFeatureModule } from './featureModule';
import type { GameSimulation } from './simulation';

export const MEDALLION_PRICE = 900;
/** A wanted rider pays this much of the usual fare */
export const WANTED_PAY = 1.6;
export const TAXI_EXIT_GRACE_SEC = 5;
export type TaxiAction = 'buy' | 'start' | 'wanted' | 'skip' | 'stop';

export interface TaxiShift {
  carId: string;
  pickup: FreightNodeDef;
  destination: FreightNodeDef;
  hails: number;
  rider: 'Commuter' | 'Rowdy' | 'Wanted';
  patience: number;
  budget: number;
  damage: number;
  roughness: number;
  lastHealth: number;
  lastSpeed: number;
  police: boolean;
  exitGraceSec?: number;
  roughWarnCooldown?: number;
  smoothSec?: number;
  smoothPraised?: boolean;
}

export function isCab(v: VehicleState | null): v is VehicleState {
  return !!v && !v.disabled && (v.archetype === 'sedan' || v.archetype === 'coupe');
}

/** Nights pay 25% more and every stand has calls */
export const isCabNight = (hour: number) => hour >= 19 || hour < 6;
/** What a cab shift is called at this hour: you can drive one at any */
export const cabShift = (hour: number) => (isCabNight(hour) ? 'Night cab' : 'Day cab');
const NIGHT_PAY = 1.25;
export const CAB_NIGHT_BONUS = Math.round((NIGHT_PAY - 1) * 100);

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

export function taxiAction(sim: GameSimulation, action: TaxiAction) {
  const c = sim.career;
  const say = (msg: string) => sim.sandbox.pushEvent(msg, 'info');
  if (action === 'buy') {
    if (c.taxiMedallion) return;
    if (!payClean(c, MEDALLION_PRICE)) return say('Not enough clean cash for a medallion.');
    c.taxiMedallion = true;
    saveCareerToStorage(c);
    return say('Taxi medallion issued for life. Go on duty in a sedan or coupe.');
  }
  if (action === 'stop') {
    if (!sim.taxi) return;
    endShift(sim);
    return say('Off duty. Fare cancelled.');
  }
  const car = sim.getLocalVehicle();
  if (!c.taxiMedallion || !isCab(car)) return say('You need a medallion and a working sedan or coupe.');
  if (c.activeFreightJob && !(action === 'skip' && sim.taxi && !c.activeFreightJob.pickedUp)) {
    return say('Finish your freight job first, or cancel it in the phone\'s Journal.');
  }
  if (c.activeSmuggleRun) return say('Finish your smuggling run first, or cancel it in the phone\'s Journal.');
  const hour = townHours(sim.townClock);
  const night = isCabNight(hour);
  const stands = sim.city.freightNodes.filter(n => n.kind === 'taxi_stand');
  if (stands.length < 2) return say('No cab routes available.');
  // Daytime commuters favour Credit Row, nightlife favours Chrome Alley and the ferry.
  const demand = (n: FreightNodeDef) => night
    ? (n.id === 'taxi_commercial' || n.id === 'taxi_docks' ? 3 : 2)
    : (n.id === 'taxi_credit' ? 2 : 1);
  const score = (n: FreightNodeDef) => distance(car.pos, n) / demand(n);
  stands.sort((a, b) => score(a) - score(b));
  // Two nearby queues in daylight. All four dispatch desks take calls at night.
  const offers = night ? stands : stands.slice(0, 2);
  const previous = offers.findIndex(n => n.id === sim.taxi?.pickup.id);
  const pickup = offers[(previous + 1) % offers.length];
  const destinations = stands.filter(n => n !== pickup).sort((a, b) => a.id.localeCompare(b.id));
  const count = c.taxiFares ?? 0;
  const destination = destinations[(count + Math.floor(hour / 3)) % destinations.length];
  const rider = action === 'wanted' ? 'Wanted' : count % 4 === 2 ? 'Rowdy' : 'Commuter';
  const meters = distance(pickup, destination);
  const budget = Math.ceil((60 + meters / 3) * (rider === 'Rowdy' ? 0.75 : 1));
  const payoutClean = Math.round((650 + meters * 9) * (night ? NIGHT_PAY : 1) * (rider === 'Wanted' ? WANTED_PAY : 1));
  sim.taxi = {
    carId: car.id, pickup, destination, rider, hails: offers.length, patience: 150, budget,
    damage: 0, roughness: 0, lastHealth: car.health, lastSpeed: 0, police: false,
  };
  c.activeFreightJob = {
    kind: 'taxi', id: 'cab_' + sim.elapsedSec, title: rider + ' to ' + destination.name,
    pickupNodeId: pickup.id, dropoffNodeId: destination.id, pickedUp: false, payoutClean,
  };
  c.pinnedWaypoint = { label: 'PICKUP: ' + pickup.name, x: pickup.x, z: pickup.z };
  saveCareerToStorage(c);
  say(rider + ' at ' + pickup.name + '. Stop by the waving passenger. Decline in the phone.');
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
  if (!sim.career.taxiMedallion) return `Cab stand · Get a cab license in Jobly on your phone · $${MEDALLION_PRICE} Clean`;
  return isCab(sim.getLocalVehicle()) ? '[E] Pick up a cab fare' : 'Cab stand · Drive up in a sedan or coupe to pick up fares';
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
  ride.patience -= dt;
  if (!job || job.kind !== 'taxi' || !isCab(ownedCab) || ride.patience <= 0) {
    endShift(sim);
    sim.sandbox.pushEvent(ride.patience <= 0 ? 'Passenger ran out of patience.' : 'Cab unavailable. Fare cancelled.', 'alert');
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
    ride.lastSpeed = speed;
    ride.patience = ride.budget;
    if (ride.rider === 'Wanted') sim.addHeat(1, 'Wanted passenger spotted');
    const { name, x, z } = ride.destination;
    c.pinnedWaypoint = { label: 'TAXI DROP: ' + name, x, z };
    sim.sandbox.pushEvent(ride.rider + ' aboard. Take me to ' + name + '!', 'success');
    return;
  }
  const dmgDelta = Math.max(0, ride.lastHealth - car.health);
  ride.damage += dmgDelta;
  ride.lastHealth = car.health;
  const roughDelta = Math.max(0, ride.lastSpeed - speed - 11 * dt) + Math.max(0, Math.abs(car.steerAngle) * speed - 10) * dt;
  ride.roughness += roughDelta;
  ride.lastSpeed = speed;
  ride.roughWarnCooldown = Math.max(0, (ride.roughWarnCooldown ?? 0) - dt);
  if ((dmgDelta >= 4 || roughDelta >= 2.2) && ride.roughWarnCooldown <= 0) {
    ride.roughWarnCooldown = 6;
    ride.smoothSec = 0;
    sim.sandbox.pushEvent(dmgDelta >= 4 ? 'Watch the paint! Passenger is shaken.' : 'Easy on the corners! Ride quality dropping.', 'alert');
  } else if (speed >= 10 && dmgDelta === 0 && roughDelta < 0.05) {
    ride.smoothSec = (ride.smoothSec ?? 0) + dt;
    if (!ride.smoothPraised && ride.smoothSec >= 10) {
      ride.smoothPraised = true;
      sim.sandbox.pushEvent('Smooth driving — passenger is happy (tip pace).', 'success');
    }
  }
  if (c.heat > 0) ride.police = true;
  const dest = ride.destination;
  if (speed > 1.5 || distance(car.pos, dest) > dest.radius + 2 || Math.abs(car.pos.y - dest.baseY) > 2) return;
  const quality = Math.max(0.35, 1 - ride.damage / 100 - ride.roughness / 120 - (ride.police ? 0.18 : 0)
    - 0.3 * (1 - ride.patience / ride.budget));
  const tip = quality >= 0.85 ? Math.round(job.payoutClean * 0.15) : 0;
  const supplyMult = supplyMultiplier(c.townSupply, c.day, 'taxi');
  const pay = Math.round((Math.round(job.payoutClean * quality) + tip) * payRate(c) * supplyMult);
  c.cleanCash += pay;
  c.taxiFares = (c.taxiFares ?? 0) + 1;
  const legit = ride.rider !== 'Wanted' && lowerExposure(c, 1) > 0;
  endShift(sim);
  sim.sandbox.pushEvent(`Fare complete +$${pay.toLocaleString()} clean · ${Math.round(quality * 100)}% ride · $${tip.toLocaleString()} tip${supplyMult > 1 ? ' · supply boost' : ''}${legit ? ' · Exposure -1' : ''}`, 'success');
}

export function createTaxiModule(sim: GameSimulation): SimFeatureModule {
  return {
    id: 'taxi',
    tick(_ctx, dt) {
      stepTaxi(sim, dt);
    },
    handleCommand(_ctx, playerId, cmd) {
      if (cmd.type !== 'taxi' || playerId !== sim.localPlayerId) return false;
      taxiAction(sim, cmd.payload as TaxiAction);
      return true;
    },
    reset() {
      sim.taxi = null;
    },
  };
}

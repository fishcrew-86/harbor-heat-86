import type { AgentState, CityConfig, VehicleState } from '../data/types';
import { findPlacement } from '../data/sites';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { saveCareerToStorage } from '../modes/economy';
import { distXZ } from './math';
import type { GameSimulation } from './simulation';

/** Buying a tow truck at the Ironhook Wrecker Yard (#865). One each; it then has a key on the Key Rack like your other cars. */
export const TOW_TRUCK_ID = 'spawn_player_tow_truck';
export const TOW_TRUCK_COST = 12_000;
const PAINT = 0xb04030;
const REACH = 2.6;

/** Its condition is saved from the day you buy it, which is also how the game knows you did */
const owned = (sim: GameSimulation) => Object.hasOwn(sim.career.vehicleCondition, TOW_TRUCK_ID);
const node = (city: CityConfig, name: string) => {
  const at = city.placements[name];
  const found = at && findPlacement(city.sites, at)?.node;
  return found ? { ...found, y: found.baseY } : null;
};
const truckBay = (city: CityConfig) => node(city, 'wrecker_yard_truck');

function atCounter(sim: GameSimulation, me: AgentState): boolean {
  const counter = !me.vehicleId && me.alive && node(sim.city, 'wrecker_yard_counter');
  return !!counter && Math.abs(me.pos.y - counter.baseY) < 1.5 && distXZ(me.pos, counter) < REACH;
}

/** Your tow truck in the yard: when you buy it, and when you come back to town after leaving it out */
export function parkOwnTowTruck(sim: GameSimulation): VehicleState | undefined {
  const bay = truckBay(sim.city);
  if (!bay || !owned(sim)) return undefined;
  sim['spawnVehicle']({ id: TOW_TRUCK_ID, kind: 'vehicle', archetype: 'tow_truck', ...bay, label: VEHICLE_ARCHETYPES.tow_truck.name, color: PAINT });
  return sim.vehicles[sim.vehicles.length - 1];
}

export function wreckerYardPrompt(sim: GameSimulation, me: AgentState): string | null {
  if (!atCounter(sim, me)) return null;
  if (owned(sim)) return 'Ironhook: "How is she towing?" · You own a tow truck';
  const price = `$${TOW_TRUCK_COST.toLocaleString('en-US')} Clean`;
  return sim.career.cleanCash < TOW_TRUCK_COST ? `Tow truck · needs ${price}` : `[E] Buy a tow truck · ${price}`;
}

/** [E] at the counter. True if the press was for the yard. */
export function pressWreckerYard(sim: GameSimulation, me: AgentState): boolean {
  if (!atCounter(sim, me)) return false;
  const c = sim.career, bay = truckBay(sim.city), say = (msg: string, good = false) => sim.sandbox.pushEvent(msg, good ? 'success' : 'info');
  if (owned(sim)) say('You already own a tow truck.');
  else if (c.cleanCash < TOW_TRUCK_COST) say(`Need $${TOW_TRUCK_COST.toLocaleString('en-US')} Clean Cash to buy a tow truck.`);
  else if (bay && sim.vehicles.some((v) => distXZ(v.pos, bay) < (VEHICLE_ARCHETYPES[v.archetype].length + VEHICLE_ARCHETYPES.tow_truck.length) / 2)) {
    say('Something is parked where your truck goes. Move it first.'); // before any money changes hands
  } else {
    c.cleanCash -= TOW_TRUCK_COST;
    const { maxHealth } = VEHICLE_ARCHETYPES.tow_truck;
    c.vehicleCondition[TOW_TRUCK_ID] = { health: maxHealth, hasRamBumper: false };
    parkOwnTowTruck(sim);
    saveCareerToStorage(c);
    say('The tow truck is yours. Take the hook at the back with [E].', true);
  }
  return true;
}

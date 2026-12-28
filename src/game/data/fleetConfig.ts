import type { FleetContract } from './types';

export const hirePrice = (count: number) => count === 0 ? 3500 : 6500;
export const newContract = (): FleetContract => ({ assignment: 'east', deliveries: 0, earnings: 0, expenses: 0 });
/** The lowest van number nobody has */
export const freeSlot = (contracts: readonly FleetContract[]): number => {
  let slot = 1;
  while (contracts.some((k) => k.slot === slot)) slot++;
  return slot;
};
export const FLEET_ROUTES = {
  east: { name: 'East Freight', stop: 'fleet_city', gross: 850, upkeep: 150, theft: .03 },
  pier: { name: 'Neon Pier', stop: 'fleet_pier', gross: 1600, upkeep: 300, theft: .12 },
  rats: { name: 'Rat Courier', stop: 'fleet_city', gross: 550, upkeep: 150, theft: .05 },
  fronts: { name: 'Front Restock', stop: 'fleet_pier', gross: 650, upkeep: 150, theft: .04 },
};
export const fleetBay = (slot: number) => slot <= 1 ? 'fleet_outskirts' : `fleet_${slot}`;

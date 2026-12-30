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
/** Who drives van 1, 2, … and what they wear, so you can tell them apart */
const DRIVERS = [
  { name: 'Lou', suit: 0x1e3a5f, tie: 0x22c55e },
  { name: 'Frankie', suit: 0x8a3b2e, tie: 0xf3e3c0 },
  { name: 'Dee', suit: 0x3f6b4a, tie: 0xffd164 },
  { name: 'Jo', suit: 0x5b4a86, tie: 0xff9fd0 },
  { name: 'Rico', suit: 0x9a7432, tie: 0x6dceff },
];
export const fleetDriver = (slot: number) => DRIVERS[(slot - 1) % DRIVERS.length];
export const fleetBay = (slot: number) => slot <= 1 ? 'fleet_outskirts' : `fleet_${slot}`;

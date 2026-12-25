/** Harbor Heat unified Sandbox — static title text + economy tables (rent, real estate, freight jobs). */
export const SANDBOX_INFO = {
  title: "HARBOR HEAT '86",
  subtitle: 'Build your hideout, haul freight, drive a cab, clean up the streets, or pull a heist.',
};

export const WORK_WEEK_RENT: Record<number, number> = {
  1: 3000,
  2: 5500,
  3: 8500,
  4: 12500,
  5: 18000,
};

export const REAL_ESTATE_TIERS: Record<
  1 | 2 | 3,
  {
    name: string;
    costClean: number;
    powerCap: number;
    maxAiFleet: number;
    /** Hidden Storage (#45): stashed dirty cash up to this much is hidden from raids */
    hiddenCash: number;
    /** Hidden Storage (#45): illicit items you can hide at the hideout */
    hiddenSlots: number;
  }
> = {
  1: { name: 'Outskirts Starter Garage', costClean: 0, powerCap: 4, maxAiFleet: 1, hiddenCash: 10000, hiddenSlots: 2 },
  2: { name: 'Outskirts Waterfront Depot', costClean: 18000, powerCap: 8, maxAiFleet: 3, hiddenCash: 40000, hiddenSlots: 4 },
  3: { name: 'Outskirts Hillside Estate HQ', costClean: 42000, powerCap: 14, maxAiFleet: 5, hiddenCash: 120000, hiddenSlots: 8 },
};

export interface FreightTemplate {
  title: string;
  kind: 'pallet';
  pickupNodeId: string;
  dropoffNodeId: string;
  /** In Dirty Cash when the load is illegal */
  payoutClean: number;
  cargo: 'supply' | 'fragile' | 'heavy' | 'chilled' | 'hazard' | 'valuable' | 'organ';
  /** Illegal cargo: pays Dirty Cash, police seize it, and any vehicle will do (#396) */
  illegal?: boolean;
  requirement: string;
  unlock: number;
  deadline: number;
  routeMeters: number;
}

const east = 'freight_east_depot', pier = 'freight_dock_bay', yard = 'freight_outskirts_yard';

// Maximum clean payout before Well Rested. Distance allowances include the bridge approach.
export const FREIGHT_JOBS: FreightTemplate[] = [
  { kind: 'pallet', cargo: 'supply', title: 'East -> Pier', pickupNodeId: east, dropoffNodeId: pier,
    requirement: 'Supplies · Van or truck', payoutClean: 700, unlock: 0, deadline: 90, routeMeters: 390 },
  { kind: 'pallet', cargo: 'fragile', title: 'Yard -> East', pickupNodeId: yard, dropoffNodeId: east,
    requirement: 'Glass · Double damage', payoutClean: 600, unlock: 0, deadline: 75, routeMeters: 290 },
  { kind: 'pallet', cargo: 'heavy', title: 'Pier -> Yard', pickupNodeId: pier, dropoffNodeId: yard,
    requirement: 'Steel ×2 · Box truck only', payoutClean: 900, unlock: 0, deadline: 135, routeMeters: 490 },
  { kind: 'pallet', cargo: 'chilled', title: 'Pier -> East', pickupNodeId: pier, dropoffNodeId: east,
    requirement: 'Ice cream · Half pay late', payoutClean: 925, unlock: 1, deadline: 55, routeMeters: 390 },
  { kind: 'pallet', cargo: 'hazard', title: 'East -> Yard', pickupNodeId: east, dropoffNodeId: yard,
    requirement: 'Solvents · +1 Heat below 75%', payoutClean: 825, unlock: 2, deadline: 75, routeMeters: 290 },
  { kind: 'pallet', cargo: 'valuable', title: 'Yard -> Pier', pickupNodeId: yard, dropoffNodeId: pier,
    requirement: 'Bullion · +1 Heat at pickup', payoutClean: 1250, unlock: 3, deadline: 100, routeMeters: 490 },
  { kind: 'pallet', cargo: 'organ', illegal: true, title: 'East -> Pier', pickupNodeId: east, dropoffNodeId: pier,
    requirement: 'Organs · Any vehicle · Illegal', payoutClean: 1800, unlock: 2, deadline: 60, routeMeters: 390 },
];

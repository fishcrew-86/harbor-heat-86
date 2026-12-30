/**
 * Interactive city garbage containers (#725) serviced by the Municipal Garbage Truck's
 * animated hydraulic lifting arm. Coordinates sit cleanly along curbs and service alleys.
 */
export interface GarbageBinDef {
  id: string;
  name: string;
  district: string;
  x: number;
  z: number;
  yaw: number;
  size: 'can' | 'dumpster';
  fillValue: 1 | 2;
}

export const GARBAGE_TRUCK_COST_CLEAN = 15000;
export const GARBAGE_TRUCK_CAPACITY = 8;
export const GARBAGE_PAY_PER_LOAD = 180;
export const GARBAGE_FULL_LOAD_BONUS = 400;
export const GARBAGE_ARM_DURATION_SEC = 2.6;

export const GARBAGE_BINS: readonly GarbageBinDef[] = [
  { id: 'bin_chrome_1', name: 'Chrome Alley Can', district: 'Chrome Alley', x: -16, z: 18, yaw: Math.PI / 2, size: 'can', fillValue: 1 },
  { id: 'bin_chrome_2', name: 'Laundromat Dumpster', district: 'Chrome Alley', x: -77, z: -22, yaw: 0, size: 'dumpster', fillValue: 2 },
  { id: 'bin_chrome_3', name: 'Pawn Row Can', district: 'Chrome Alley', x: -77, z: 8, yaw: 0, size: 'can', fillValue: 1 },
  { id: 'bin_credit_1', name: 'Credit Row Can', district: 'Harbor Credit Row', x: -18, z: -72, yaw: Math.PI / 2, size: 'can', fillValue: 1 },
  { id: 'bin_credit_2', name: 'Bank Alley Dumpster', district: 'Harbor Credit Row', x: -67, z: -66, yaw: Math.PI / 2, size: 'dumpster', fillValue: 2 },
  { id: 'bin_scrap_1', name: 'Garage Curb Can', district: 'Scrapyard & Auto District', x: 18, z: -66, yaw: -Math.PI / 2, size: 'can', fillValue: 1 },
  { id: 'bin_scrap_2', name: 'Annex Rear Dumpster', district: 'Scrapyard & Auto District', x: 73, z: -72, yaw: 0, size: 'dumpster', fillValue: 2 },
  { id: 'bin_ind_1', name: 'Lab Yard Can', district: 'Industrial & Lab Yard', x: 78, z: 14, yaw: Math.PI / 2, size: 'can', fillValue: 1 },
  { id: 'bin_ind_2', name: 'Freight Dock Dumpster', district: 'Industrial & Lab Yard', x: 147, z: 22, yaw: 0, size: 'dumpster', fillValue: 2 },
  { id: 'bin_pier_1', name: 'Ferry Pier Can', district: 'Neon Pier Docks', x: 19, z: 54, yaw: Math.PI / 2, size: 'can', fillValue: 1 },
  { id: 'bin_pier_2', name: 'Cargo Apron Dumpster', district: 'Neon Pier Docks', x: -68, z: 62, yaw: 0, size: 'dumpster', fillValue: 2 },
  { id: 'bin_out_1', name: 'City Hall Curb Can', district: 'Outskirts Settlement', x: -84, z: 112, yaw: 0, size: 'can', fillValue: 1 },
  { id: 'bin_out_2', name: 'Outskirts Bay Dumpster', district: 'Outskirts Settlement', x: 30, z: 146, yaw: 0, size: 'dumpster', fillValue: 2 },
  { id: 'bin_exch_1', name: 'Diner Side Dumpster', district: 'North Exchange', x: 42, z: -217, yaw: Math.PI / 2, size: 'dumpster', fillValue: 2 },
];

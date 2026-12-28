import type { Vec3 } from '../data/types';
import { HEARD_M } from '../sim/carRadio';

/** How a radio sounds where you are: `level` 0..1, `pan` -1 left .. 1 right, `cutoff` in Hz (what the bodywork lets out) */
export interface RadioPlace {
  level: number;
  pan: number;
  cutoff: number;
}

/** In the vehicle itself */
export const ABOARD: RadioPlace = { level: 1, pan: 0, cutoff: 20000 };

interface Ear {
  position: Vec3;
  rightX: number;
  rightZ: number;
  /** The listener is in a building the car is not in */
  walled: boolean;
  /** How much of a sound at a place gets to the ear (a street heard from a tunnel, #643) */
  through?: (pos: Vec3) => number;
}

/** A car's radio heard from outside it: mostly bass and mids, louder and clearer up close, gone at HEARD_M */
export function radioFrom(pos: Vec3, ear: Ear): RadioPlace {
  const x = pos.x - ear.position.x, z = pos.z - ear.position.z;
  const d = Math.hypot(x, pos.y - ear.position.y, z);
  const near = Math.max(0, 1 - d / HEARD_M);
  const wall = ear.walled ? 0.35 : 1;
  return {
    level: (0.75 * near * wall * (ear.through?.(pos) ?? 1)) / (1 + (d / 9) ** 2),
    pan: (0.8 * (x * ear.rightX + z * ear.rightZ)) / Math.max(3, d),
    cutoff: ear.walled ? 450 : 700 + 1900 * near * near,
  };
}

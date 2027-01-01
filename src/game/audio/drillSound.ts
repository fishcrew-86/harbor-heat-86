import type { PartId } from '../data/benchParts';
import { strain } from '../sim/drillPush';

/** How fast the drill's recording is played with each part in it. On its own, without the sound files, so drawing code can use it anywhere. */
export const DRILL_PACE: Partial<Record<PartId, number>> = { drill_quiet_1: 0.88, drill_quiet_2: 0.8, drill_fast_1: 1.16, drill_fast_2: 1.36, drill_quiet_3: 1, drill_fast_3: 1 }; // the last two have a recording of their own

/** How loud and how dull each part makes it */
export const DRILL_TONE: Partial<Record<PartId, { gain: number; low?: number }>> = {
  drill_quiet_1: { gain: 0.7, low: 1500 }, drill_quiet_2: { gain: 0.5, low: 750 }, drill_fast_1: { gain: 1.35 }, drill_fast_2: { gain: 1.1 },
  drill_quiet_3: { gain: 0.6 }, drill_fast_3: { gain: 1 },
};

/** What a drill sounds like right now: its part, and how hot it is pushed (#798) */
export type DrillTake = 'stock' | 'purr' | 'air';
const TAKES: Partial<Record<PartId, DrillTake>> = { drill_quiet_3: 'purr', drill_fast_3: 'air' };
export interface DrillTone { /** Which recording */ take: DrillTake; pace: number; gain: number; low: number; /** 0..1: how much it strains */ strain: number }
export function drillTone({ part, heat = 0 }: { part?: PartId; heat?: number }): DrillTone {
  const { gain = 1, low = 14000 } = (part && DRILL_TONE[part]) ?? {};
  return { take: (part && TAKES[part]) ?? 'stock', pace: ((part && DRILL_PACE[part]) ?? 1) * (1 + 0.45 * heat), gain: gain * (1 + 0.5 * heat), low: low * (1 + heat), strain: strain(heat, part) };
}

/** Sounds a drill for as long as it is told to; null, or too far off, and it stops */
export type DrillVoice = (tone: DrillTone | null, loud: number) => void;

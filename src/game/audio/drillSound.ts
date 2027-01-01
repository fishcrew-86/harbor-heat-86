import type { PartId } from '../data/benchParts';

/** How fast the drill's recording is played with each part in it. On its own, without the sound files, so drawing code can use it anywhere. */
export const DRILL_PACE: Partial<Record<PartId, number>> = { drill_quiet_1: 0.88, drill_quiet_2: 0.8, drill_fast_1: 1.16, drill_fast_2: 1.36, drill_quiet_3: 1, drill_fast_3: 1 }; // the last two have a recording of their own

/** What a drill with this part sounds like, and how often to play it so that it runs on */
export function drillSound(part?: PartId): { id: string; every: number } {
  const pace = part && DRILL_PACE[part];
  return pace ? { id: `gem_${part}`, every: 2 / pace } : { id: 'gem_drill', every: 2 };
}

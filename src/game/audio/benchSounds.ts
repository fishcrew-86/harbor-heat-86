import type { SfxDef } from './sfxBank';
import { layered } from './towSounds';

/**
 * The alarm jammer, the Cyber Bench, and the vault drill with a part in it (#24). art/sounds/bench.py makes the recordings;
 * the drills are the stock one's, duller and slower for a quiet part, faster and brighter for a fast one.
 */
const SOUNDS: Parameters<typeof layered>[0] = {
  jam_on: ['The jammer switched on', 1.2, [{ file: 'bench/jam_on', rate: 1, gain: 0.9 }]],
  jam_hum: ['The jammer holding: overlapping takes make it continuous', 2.3, [{ file: 'bench/jam_hum', rate: 1, gain: 0.8, steady: true }]],
  jam_off: ['The jammer giving out', 0.8, [{ file: 'bench/jam_off', rate: 1, gain: 0.9 }]],
  jam_dead: ['A call to the police failing on a dead line', 0.7, [{ file: 'bench/jam_dead', rate: 1, gain: 0.8 }]],
  bench_work: ['A tool opened up and bolted shut at the Cyber Bench', 1.9, [{ file: 'bench/bench_work', rate: 1, gain: 0.8 }]],
  gem_drill_quiet_1: ['The drill in a Felt Sleeve', 2.6, [{ file: 'heist/gem_drill', rate: 0.88, gain: 0.7, low: 1500, steady: true }]],
  gem_drill_quiet_2: ['The drill in an Oil-Bath Housing', 2.9, [{ file: 'heist/gem_drill', rate: 0.8, gain: 0.5, low: 750, steady: true }]],
  gem_drill_fast_1: ['The drill with a Hot-Wound Motor', 2, [{ file: 'heist/gem_drill', rate: 1.16, gain: 1.35, steady: true }]],
  gem_drill_fast_2: ['The drill with a Twin-Coil Motor', 1.7, [{ file: 'heist/gem_drill', rate: 1.36, gain: 1.1, steady: true }]],
};
export const BENCH_SFX: Record<string, SfxDef> = layered(SOUNDS);

/** What a drill with this part sounds like, how often to play it so that it runs on, and how far it carries */
export function drillSound(part: string | undefined): { id: string; every: number } {
  const id = part ? `gem_${part}` : 'gem_drill', rate = SOUNDS[id]?.[2][0].rate ?? 1;
  return { id, every: 2 / rate };
}

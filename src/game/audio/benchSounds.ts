import type { SfxDef } from './sfxBank';
import { DRILL_PACE, DRILL_TONE } from './drillSound';
import { layered } from './towSounds';

/**
 * The alarm jammer, the Cyber Bench, and the vault drill with a part in it (#24). art/sounds/bench.py makes the recordings;
 * the drills are the stock one's, duller and slower for a quiet part, faster and brighter for a fast one.
 */
const SOUNDS: Parameters<typeof layered>[0] = {
  jam_on: ['The jammer switched on', 1.2, [{ file: 'bench/jam_on', rate: 1, gain: 0.9 }]],
  jam_hum: ['The jammer holding: scrambled radio chatter, two takes in turn', 2, [{ file: 'bench/jam_hum', rate: 1, gain: 0.8, steady: true }]],
  jam_hum_2: ['The jammer holding, the other take', 2, [{ file: 'bench/jam_hum_2', rate: 1, gain: 0.8, steady: true }]],
  jam_off: ['The jammer giving out', 0.8, [{ file: 'bench/jam_off', rate: 1, gain: 0.9 }]],
  jam_dead: ['A call to the police failing: the phone starts to ring and is cut off', 1.6, [{ file: 'bench/jam_dead', rate: 1, gain: 0.8 }]],
  // a key click, a voice too scrambled to make out, and the click as they let go (#954)
  scanner_call: ['A call on the police scanner', 2.1, [{ file: 'bench/jam_on', rate: 2.1, gain: 0.3, low: 3600 }, { file: 'bench/jam_hum', rate: 0.94, gain: 0.55, low: 2600, at: 0.08 }, { file: 'bench/jam_off', rate: 2, gain: 0.25, low: 3600, at: 1.75 }]],
  scanner_urgent: ['An urgent call on the police scanner: the key clicks twice and they talk faster', 1.9, [{ file: 'bench/jam_on', rate: 2.4, gain: 0.34, low: 4200 }, { file: 'bench/jam_on', rate: 2.4, gain: 0.34, low: 4200, at: 0.16 }, { file: 'bench/jam_hum_2', rate: 1.12, gain: 0.7, low: 3200, at: 0.3 }, { file: 'bench/jam_off', rate: 2, gain: 0.28, low: 3600, at: 1.6 }]],
  bench_work: ['A tool opened up and bolted shut at the Workbench', 1.9, [{ file: 'bench/bench_work', rate: 1, gain: 0.8 }]],
  breaker_off: ['The breaker box lever thrown, and the power dying behind it', 1.1, [{ file: 'heist/gem_drill_fit', rate: 0.8, gain: 1 }, { file: 'steps/land_metal_2', rate: 0.8, gain: 0.5, at: 0.03 }, { file: 'bench/jam_off', rate: 0.7, gain: 0.6, at: 0.1 }]],
  breaker_on: ['The lever pushed back up by a guard', 1, [{ file: 'heist/gem_drill_fit', rate: 1, gain: 0.9 }, { file: 'steps/land_metal_3', rate: 1, gain: 0.45, at: 0.04 }]],
  gem_drill_quiet_1: ['The drill in a Felt Sleeve', 2.6, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_quiet_1!, ...DRILL_TONE.drill_quiet_1!, steady: true }]],
  gem_drill_quiet_2: ['The drill in an Oil-Bath Housing', 2.9, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_quiet_2!, ...DRILL_TONE.drill_quiet_2!, steady: true }]],
  gem_drill_fast_1: ['The drill with a Hot-Wound Motor', 2, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_fast_1!, ...DRILL_TONE.drill_fast_1!, steady: true }]],
  gem_drill_fast_2: ['The drill with a Twin-Coil Motor', 1.7, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_fast_2!, ...DRILL_TONE.drill_fast_2!, steady: true }]],
};
export const BENCH_SFX: Record<string, SfxDef> = layered(SOUNDS);

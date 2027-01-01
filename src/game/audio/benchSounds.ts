import type { SfxDef } from './sfxBank';
import { DRILL_PACE } from './drillSound';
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
  bench_work: ['A tool opened up and bolted shut at the Workbench', 1.9, [{ file: 'bench/bench_work', rate: 1, gain: 0.8 }]],
  jam_wipe: ['The jammer wiping a waiting alarm warning: its beep sinks and is switched off', 1.6, [{ file: 'bench/jam_wipe', rate: 1, gain: 0.9 }]],
  jam_charge: ['The Hand Dynamo cranked up again', 2.6, [{ file: 'bench/jam_charge', rate: 1, gain: 0.8 }]],
  gem_drill_quiet_1: ['The drill in a Felt Sleeve', 2.6, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_quiet_1!, gain: 0.7, low: 1500, steady: true }]],
  gem_drill_quiet_2: ['The drill in an Oil-Bath Housing', 2.9, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_quiet_2!, gain: 0.5, low: 750, steady: true }]],
  gem_drill_fast_1: ['The drill with a Hot-Wound Motor', 2, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_fast_1!, gain: 1.35, steady: true }]],
  gem_drill_fast_2: ['The drill with a Twin-Coil Motor', 1.7, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_fast_2!, gain: 1.1, steady: true }]],
  gem_drill_quiet_3: ['The drill in a Submarine Gearbox', 3, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_quiet_3!, gain: 0.4, low: 380, steady: true }]],
  gem_drill_fast_3: ['The drill with an Air Turbine', 1.5, [{ file: 'heist/gem_drill', rate: DRILL_PACE.drill_fast_3!, gain: 0.9, steady: true }]],
};
export const BENCH_SFX: Record<string, SfxDef> = layered(SOUNDS);

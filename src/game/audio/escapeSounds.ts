import type { SfxDef } from './sfxBank';
import { layered } from './towSounds';

/** The escape kit (#952), from recordings already in the game and the canister's hiss (art/sounds/escape.sh) */
const SOUNDS: Parameters<typeof layered>[0] = {
  kit_throw: ['A canister’s pin pulled as it is thrown', 0.7, [{ file: 'guns/gun_bolt_open_2', rate: 1.35, gain: 0.6 }]],
  kit_land: ['A canister clinking on the ground', 0.8, [{ file: 'steps/land_metal_2', rate: 1.7, gain: 0.6 }, { file: 'steps/land_metal_3', rate: 2, gain: 0.3, at: 0.16 }]],
  kit_smoke: ['Smoke bursting out of its canister and hissing away', 5, [{ file: 'guns/quiet_sidearm_2', rate: 0.7, gain: 0.5, low: 2500 }, { file: 'escape/hiss', rate: 1, gain: 0.8, at: 0.05 }]],
  kit_flash: ['A flash going off', 1.8, [{ file: 'guns/shot_shotgun_1', rate: 1.35, gain: 0.85 }, { file: 'guns/shot_bolt_rifle_2', rate: 0.8, gain: 0.4, low: 1800, at: 0.02 }]],
  kit_bandage: ['Tearing and winding a bandage', 1.2, [{ file: 'canvas/rip', rate: 1.2, gain: 0.6 }]],
};
export const ESCAPE_SFX: Record<string, SfxDef> = layered(SOUNDS);

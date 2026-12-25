/** The crew's looks (#341): which Blender-built body each garage bay gets, and its colours. The bodies are in crewMeshes.ts. */

import type { Stance } from './crewPose';

export type CrewModel = 1 | 2 | 3 | 4 | 5 | 6;
/** Material names used in art/baku/crew.js */
export type CrewPaint =
  | 'skin' | 'hair' | 'top' | 'top_dark' | 'shirt' | 'trousers' | 'shoe' | 'sole' | 'belt' | 'accent' | 'lens' | 'metal' | 'eye' | 'iris' | 'white' | 'lip' | 'mask'
  | CrewShade;
/** Darker or lighter versions of another paint, worked out from it */
export type CrewShade = 'skin_dark' | 'shirt_dark' | 'trousers_dark' | 'hair_light' | 'mask_light';

export interface CrewLook {
  model: CrewModel;
  paint: Record<Exclude<CrewPaint, CrewShade>, number>;
}

/** Each part of a body and where its joint sits, in the body's own space (the character's left is +X) */
export const CREW_JOINTS: Record<string, [number, number, number]> = {
  pelvis: [0, 0, 0],
  torso: [0, 0, 0],
  head: [0, 1.62, 0],
  hair: [0, 1.62, 0],
  mask: [0, 1.62, 0],
  thigh_l: [0.11, 0.86, 0],
  thigh_r: [-0.11, 0.86, 0],
  shin_l: [0.11, 0.44, 0],
  shin_r: [-0.11, 0.44, 0],
  upper_arm_l: [0.29, 1.5, 0],
  upper_arm_r: [-0.29, 1.5, 0],
  forearm_l: [0.29, 1.165, 0],
  forearm_r: [-0.29, 1.165, 0],
  hand_l: [0.29, 0.9, 0],
  hand_r: [-0.29, 0.9, 0],
};

const COMMON = { belt: 0x3b2415, lens: 0x1b1b22, metal: 0xd4af37, eye: 0x2a1c18, white: 0xf3efe6, mask: 0x1a2130 };

const BLAZER: CrewLook = {
  model: 1,
  paint: { ...COMMON, skin: 0xe2ab86, lip: 0xb9705a, iris: 0x4f6f8f, hair: 0x5a3a22, top: 0xece5d3, top_dark: 0xc9bfa6, shirt: 0x2fa9a4, trousers: 0x3f6596, shoe: 0xf2f2ee, sole: 0xd9483b, accent: 0xd9483b },
};
const PERM: CrewLook = {
  model: 2,
  paint: { ...COMMON, skin: 0xefc3a2, lip: 0xc23b4a, iris: 0x4d8a54, hair: 0x8a3b20, top: 0xee6a5b, top_dark: 0xbf4a42, shirt: 0x24242c, trousers: 0x86a9cc, shoe: 0xf4f1ea, sole: 0xd8d2c4, accent: 0xf6c445 },
};
const BOWLER: CrewLook = {
  model: 3,
  paint: { ...COMMON, skin: 0xd79b74, lip: 0xa9624e, iris: 0x6a4526, hair: 0x2b1d14, top: 0x1f8a8c, top_dark: 0x14656a, shirt: 0xf1e6c8, trousers: 0xd0b27e, shoe: 0xe9dcc0, sole: 0x9a6440, accent: 0xf1e6c8 },
};
const TRACK: CrewLook = {
  model: 4,
  paint: { ...COMMON, skin: 0x9a6848, lip: 0xb8606a, iris: 0x7a4a24, hair: 0x17141a, top: 0x8a63d2, top_dark: 0x62429f, shirt: 0xf0eee6, trousers: 0x5a64a0, shoe: 0xf4f4f0, sole: 0x86e3c6, accent: 0x86e3c6 },
};
const VARSITY: CrewLook = {
  model: 5,
  paint: { ...COMMON, skin: 0xa86f4e, lip: 0xc07868, iris: 0x6b4022, hair: 0x15120f, top: 0xd8383a, top_dark: 0x97242a, shirt: 0xf2efe6, trousers: 0x8d939e, shoe: 0xf2efe6, sole: 0xd8383a, accent: 0xc7ccd2 },
};
const DENIM: CrewLook = {
  model: 6,
  paint: { ...COMMON, skin: 0xf1c7a5, lip: 0xc65a5a, iris: 0x4a8fbf, hair: 0xe0b964, top: 0x4d78a8, top_dark: 0x35587f, shirt: 0xf2c230, trousers: 0xd2c6ae, shoe: 0xe0ab72, sole: 0x3a2517, accent: 0xd08a3a },
};

/** By garage bay: 1 to 8 all differ. Bays 7 and 8 reuse a body in other colours. */
export const CREW_LOOKS: readonly CrewLook[] = [
  BLAZER, PERM, BOWLER, TRACK, VARSITY, DENIM,
  { ...VARSITY, paint: { ...VARSITY.paint, skin: 0xf0c4a4, lip: 0xbd6e5e, iris: 0x5c8a5a, hair: 0xc07238, top: 0xd9a032, top_dark: 0xa97720, shirt: 0xe9dcc0, trousers: 0x4a72a3, shoe: 0xa5693c, sole: 0xded3bd } },
  { ...PERM, paint: { ...PERM.paint, skin: 0x835438, lip: 0xb84a5e, iris: 0x7a4a24, hair: 0x18141a, top: 0x7fd6bb, top_dark: 0x56a891, shirt: 0xf4f1ea, trousers: 0x5478b4, accent: 0xee6a5b } },
];

/** Bays past 8 (the hideout areas) go round again; anything that isn't a bay number gets the first look. */
export function crewLookIndex(bay: number): number {
  return Number.isInteger(bay) && bay >= 1 ? (bay - 1) % CREW_LOOKS.length : 0;
}

const SHADES: Record<CrewShade, ['skin' | 'shirt' | 'trousers' | 'hair' | 'mask', number]> = { skin_dark: ['skin', 0.8], trousers_dark: ['trousers', 0.78], hair_light: ['hair', 1.18], shirt_dark: ['shirt', 0.82], mask_light: ['mask', 1.7] };

/** How much of the soft night light each paint catches (#551): most on the face and hands, a little on the clothes */
export const nightLight = (paint: CrewPaint): number =>
  paint === 'mask' || paint === 'mask_light' || paint === 'lens' ? 0 : NIGHT_LIGHT[paint] ?? 0.3;
const NIGHT_LIGHT: Partial<Record<CrewPaint, number>> = { skin: 1, skin_dark: 1, lip: 1, white: 0.8, iris: 1, eye: 0.6, hair: 0.6, hair_light: 0.6 };

/** How each body stands about. The fist on the hip suits the power jacket. */
export const CREW_STANCE: Record<CrewModel, Stance> = {
  1: { slack: 1, wide: 0.9 },
  2: { slack: 1, wide: 0.7, fist: true },
  3: { slack: -1, wide: 1.35 },
  4: { slack: -1, wide: 0.8 },
  5: { slack: 1, wide: 1.15 },
  6: { slack: -1, wide: 0.7 },
};

/** The colour of one paint in a look */
export function crewColor(look: CrewLook, paint: CrewPaint): number {
  if (!(paint in SHADES)) return look.paint[paint as Exclude<CrewPaint, CrewShade>];
  const [from, k] = SHADES[paint as CrewShade];
  return [16, 8, 0].reduce((hex, s) => hex | (Math.min(255, Math.round(((look.paint[from] >> s) & 255) * k)) << s), 0);
}

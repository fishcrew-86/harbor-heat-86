// The front of the Ironhook Wrecker Yard (#865), placed by src/game/render/wreckerYardArt.ts. From the repo root:
//   ba --session wreckeryard script --params '{"out":"<abs path>/src/assets/models/art/wreckerYard.glb"}' art/baku/wreckerYard.js
// wy_front lies on the office wall: x along it from its middle, z = 0 the wall's face, +z the yard. wy_hook hangs over the roof, wy_tyre is stacked by the corner.
import { kit } from './kit.js';
import { lettering } from './lettering.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, sheet, finish } = kit({
  frame: 0x5a2219, inside: 0x3a2c22, shelf: 0x7b5b36, tin_a: 0x3f7f88, tin_b: 0xe0a52c, tin_c: 0xb5382e, metal_top: 0xaab2b6, metal_steel: 0x8d979b, metal_dark: 0x3e4649,
  counter: 0x9a3228, counter_lo: 0x6f231b, cream: 0xefe4c8, red: 0xb53527, white: 0xf3efe2, ink: 0x2a2320, wood: 0x8a643c, rubber: 0x202224, rubber_hi: 0x33363a,
  metal_door: 0xa4977e, metal_door_lo: 0x82775f, hazard: 0xe2b02e, metal_hook: 0xe2b02e, metal_hook_lo: 0xb9871f, metal_beam: 0x9a3228, bell: 0xe2b02e,
  glow_warm: 0xffcf86, glow_lamp: 0xffe2a8, glow_sign: 0xfff1cf,
});
const G = 'wy_front', part = (mat, ...a) => box(G, mat, ...a);
const write = lettering((_, mat, v, f, dir) => sheet(G, mat, v, f, dir));
const flat = (x, y, z) => (u, v) => [x + u, y + v, z];
// ---- the name, lit, across the fascia ----
part('ink', 12.6, 0.78, 0.06, 0, 3.78, 0.42, 0.01);
write('glow_sign', 'IRONHOOK WRECKERS', 0.5, flat(0, 3.53, 0.46), [0, 0, 1]);
// ---- the hatch: a lit parts store behind a steel-topped counter ----
const X = -3.5;
part('inside', 3, 1.36, 0.04, X, 1.76, 0.03);
part('glow_warm', 2.7, 0.1, 0.05, X, 2.34, 0.07);
sheet(G, 'glow_warm', [[X - 1.42, 1.72, 0.056], [X + 1.42, 1.72, 0.056], [X + 1.42, 2.3, 0.056], [X - 1.42, 2.3, 0.056]], [[0, 1, 2, 3]], () => [0, 0, 1]);
for (const y of [1.38, 1.76]) part('shelf', 2.84, 0.04, 0.16, X, y, 0.13);
for (let i = 0; i < 13; i++) {
  const x = X - 1.26 + i * 0.21, y = i % 2 ? 1.4 : 1.78, h = 0.17 + (i * 7 % 4) * 0.035;
  if (i % 3) part(`tin_${'abc'[i % 3]}`, 0.15, h, 0.1, x, y + h / 2, 0.14, 0.008); else turned(G, 'tin_c', 'y', [x, y, 0.14], [[0, 0.065], [h, 0.065]], 8);
}
for (const s of [-1, 1]) part('frame', 0.14, 1.6, 0.22, X + s * 1.55, 1.8, 0.11, 0.012);
part('frame', 3.24, 0.14, 0.22, X, 2.53, 0.11, 0.012);
part('counter', 2.7, 1.02, 0.78, X, 0.51, 0.41, 0.015);
part('counter_lo', 2.72, 0.12, 0.8, X, 0.06, 0.41);
for (let i = 0; i < 5; i++) part('counter_lo', 0.045, 0.72, 0.02, X - 1.08 + i * 0.54, 0.54, 0.805);
part('metal_top', 2.9, 0.06, 0.96, X, 1.05, 0.47, 0.012);
turned(G, 'bell', 'y', [X + 0.95, 1.08, 0.62], [[0, 0.075], [0.02, 0.075], [0.06, 0.05], [0.075, 0.012], [0.095, 0.012]], 10);
part('white', 0.24, 0.014, 0.32, X - 0.55, 1.087, 0.62, 0, 0); part('wood', 0.28, 0.012, 0.37, X - 0.55, 1.083, 0.61);
turned(G, 'tin_a', 'y', [X - 0.95, 1.08, 0.66], [[0, 0.045], [0.1, 0.05]], 9);
// a striped awning over it
for (let i = 0; i < 8; i++) {
  const x0 = X - 1.72 + i * 0.43, mat = i % 2 ? 'cream' : 'red';
  prism(G, mat, [[0.02, 3.02], [1.24, 2.58], [1.24, 2.4], [1.21, 2.4], [1.21, 2.55], [0.02, 2.97]], x0, x0 + 0.43);
}
for (const s of [-1, 1]) rod(G, 'metal_dark', [X + s * 1.66, 2.3, 0.04], [X + s * 1.66, 2.55, 1.18], 0.035);
// ---- the roll-up door ----
part('frame', 4.1, 0.16, 0.2, 1.4, 2.96, 0.1, 0.01);
for (const s of [-1, 1]) part('frame', 0.16, 2.9, 0.2, 1.4 + s * 1.97, 1.45, 0.1, 0.01);
for (let i = 0; i < 12; i++) part(i % 2 ? 'metal_door_lo' : 'metal_door', 3.8, 0.24, 0.06, 1.4, 0.13 + i * 0.24, i % 2 ? 0.055 : 0.07);
part('metal_dark', 0.5, 0.05, 0.05, 1.4, 0.5, 0.13);
for (const s of [-1, 1]) for (let i = 0; i < 4; i++) part(i % 2 ? 'ink' : 'hazard', 0.17, 0.26, 0.205, 1.4 + s * 1.97, 0.13 + i * 0.26, 0.102);
// ---- a painted board ----
part('wood', 1.86, 1.2, 0.05, 5.35, 1.75, 0.11, 0.01);
part('white', 1.76, 1.1, 0.03, 5.35, 1.75, 0.14);
write('red', 'TOW', 0.4, flat(5.35, 1.8, 0.16), [0, 0, 1]);
write('ink', 'TRUCKS', 0.27, flat(5.35, 1.33, 0.16), [0, 0, 1]);
// ---- two gooseneck lamps ----
for (const x of [X, 1.4, 5.35]) {
  path(G, 'metal_dark', [[x, 3.2, 0.36], [x, 3.36, 0.62], [x, 3.33, 0.82], [x, 3.22, 0.9]], 0.035, 0.035, [1, 0, 0]);
  turned(G, 'metal_dark', 'y', [x, 3.06, 0.9], [[0, 0.2], [0.08, 0.15], [0.16, 0.05]], 10);
  turned(G, 'glow_lamp', 'y', [x, 3.03, 0.9], [[0, 0.09], [0.04, 0.13]], 10);
}
// ---- one tyre, lying down; the game stacks them ----
const T = 'wy_tyre', r = 0.36;
turned(T, 'rubber', 'y', [0, 0, 0], [[0, r * 0.62], [0, r * 0.92], [0.05, r], [0.17, r], [0.22, r * 0.92], [0.22, r * 0.62], [0.12, r * 0.56]], 14);
turned(T, 'rubber_hi', 'y', [0, 0.2, 0], [[0, r * 0.6], [0.026, r * 0.74], [0.026, r * 0.8], [0, r * 0.86]], 14);
// ---- the great hook on its gantry: stands on the roof, front +z ----
const H = 'wy_hook';
for (const s of [-1, 1]) { rod(H, 'metal_beam', [s * 1.15, 0, 0], [s * 0.95, 3.5, 0], 0.17); rod(H, 'metal_beam', [s * 1.1, 0.1, -1.1], [s * 0.96, 3.2, -0.05], 0.1); box(H, 'metal_dark', 0.4, 0.07, 0.4, s * 1.15, 0.035, 0); }
box(H, 'metal_beam', 2.5, 0.24, 0.24, 0, 3.55, 0, 0.02);
turned(H, 'metal_dark', 'z', [0, 3.28, -0.09], [[0, 0.24], [0.05, 0.2], [0.13, 0.2], [0.18, 0.24]], 14);
box(H, 'metal_dark', 0.1, 0.55, 0.12, 0, 2.95, 0);
turned(H, 'metal_hook_lo', 'y', [0, 2.42, 0], [[0, 0.16], [0.08, 0.2], [0.26, 0.2], [0.34, 0.12]], 12);
// shank, then round under and up to the point
const arc = [[0, 2.42], [0, 1.98]];
for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + (i / 10) * Math.PI * 1.32; arc.push([-0.0 + Math.cos(a) * 0.62 * 1, 1.32 + Math.sin(a) * 0.62]); }
for (let i = 0; i + 1 < arc.length; i++) rod(H, 'metal_hook', [arc[i][0], arc[i][1], 0], [arc[i + 1][0], arc[i + 1][1], 0], 0.28 - Math.max(0, i - 8) * 0.045, 0.24, [0, 0, 1], 0.03);
rod(H, 'metal_dark', [-0.02, 1.9, 0.02], [0.4, 0.98, 0.02], 0.05);
const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };

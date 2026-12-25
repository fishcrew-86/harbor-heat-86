// Hideout fittings and civic landmarks for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session landmarks script --params '{"out":"<abs path>/src/assets/models/art/landmarks.glb"}' art/baku/landmarks.js
// Each group is one model on its own origin: base on y = 0, front to +z. Material names set the finish (metal_, gloss_,
// glow_, glass_, else matte). `wood`, `top`, `trim`, `cloth` and `paint` are recoloured to suit the room.
import { kit } from './kit.js';
await ba.session.reset({});
const K = kit({
  wood: 0x7a4a2b, wood_d: 0x5a3520, wood_l: 0xa87a4a, top: 0xc9a26a, trim: 0x3a2a20, cloth: 0x7c2f35, cloth_d: 0x5a2026, paint: 0x4f6f78, paint_d: 0x37505a,
  dark: 0x2a2d31, mid: 0x5d666c, light: 0xb9bfbf, cream: 0xe6ddc8, paper: 0xf2ecdc, card: 0xb98c58, card_d: 0x93683d, red: 0xb23a2e, yellow: 0xdba63a, blue: 0x3d6a8f, green: 0x4e7a55,
  orange: 0xc9682f, rubber: 0x26272a, stone: 0xe4dccb, stone_d: 0xc4b9a4, tarp: 0x71744d, tarp_d: 0x585c3c, fur: 0x8a6a4a, fur_d: 0x6d5138,
  metal_steel: 0x8d979c, metal_dark: 0x4a535a, metal_brass: 0xcf9f48, metal_safe: 0x37504a, metal_safe_d: 0x25362f, metal_red: 0xb23a2e, metal_paint: 0xd9b23c,
  glow_key: 0x34d399, glow_amber: 0xffc45a, glow_red: 0xff5a45, glow_screen: 0x6fcfb4, glow_opal: 0xffe9c0, glow_blue: 0x6aa8ff, screen_off: 0x35433f,
});
const { box, prism, turned, rod, path, sheet, finish } = K;
const TAU = Math.PI * 2;
const each = (n, f) => { for (let i = 0; i < n; i++) f(i); };
/** a round knob, rim or lamp lying flat against a front */
const disc = (g, m, x, y, z, r, t = 0.03, seg = 12) => turned(g, m, 'z', [x, y, z], [[0, r], [t * 0.6, r], [t, r * 0.82]], seg);
/** a ring of flat bars standing on a front (safe wheels, valves) */
const wheel = (g, m, x, y, z, r, w, seg = 10, spokes = 3) => {
  const at = (a) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
  each(seg, (i) => rod(g, m, at((i / seg) * TAU), at(((i + 1) / seg) * TAU), w, w));
  each(spokes, (i) => { const a = (i / spokes) * TAU + 0.5; rod(g, m, [x, y, z], at(a), w, w * 0.8); });
};
const pull = (g, m, x, y, z, w) => { for (const s of [-1, 1]) box(g, m, 0.02, 0.025, 0.045, x + s * w / 2, y, z + 0.02); box(g, m, w + 0.03, 0.028, 0.022, x, y, z + 0.045, 0.006); };
/** a raised, framed panel on a front */
const panel = (g, frame, field, w, h, x, y, z) => { box(g, frame, w, h, 0.03, x, y, z, 0.01); box(g, field, w - 0.12, h - 0.12, 0.03, x, y, z + 0.014, 0.012); };

/* ---------------- safes ---------------- */
function safeFront(g, w, h, x, y, z, knob) {
  box(g, 'metal_safe_d', w + 0.08, h + 0.08, 0.05, x, y, z, 0.015);
  box(g, 'metal_safe', w, h, 0.09, x, y, z + 0.05, 0.03);
  const i = 0.09; // a gold pinstripe, as every safe had
  for (const s of [-1, 1]) { box(g, 'metal_brass', w - i * 2, 0.012, 0.01, x, y + s * (h / 2 - i), z + 0.097); box(g, 'metal_brass', 0.012, h - i * 2, 0.01, x + s * (w / 2 - i), y, z + 0.097); }
  turned(g, 'metal_steel', 'z', [x + knob, y + h * 0.16, z + 0.09], [[0, 0.1], [0.03, 0.095], [0.035, 0.06], [0.08, 0.05]], 14);
  box(g, 'paper', 0.012, 0.03, 0.01, x + knob, y + h * 0.16 + 0.078, z + 0.122);
}
const G1 = 'lm_safe_floor';
box(G1, 'metal_safe', 1.3, 1.14, 0.94, 0, 0.66, -0.03, 0.045);
box(G1, 'metal_brass', 1.34, 0.035, 0.98, 0, 1.16, -0.03, 0.01);
box(G1, 'metal_safe_d', 1.35, 0.06, 1.0, 0, 1.22, -0.03, 0.025);
for (const x of [-0.5, 0.5]) for (const z of [-0.36, 0.32]) turned(G1, 'metal_dark', 'y', [x, 0, z], [[0, 0.09], [0.03, 0.09], [0.1, 0.06]], 10);
safeFront(G1, 1.04, 0.86, 0, 0.66, 0.42, 0.12);
turned(G1, 'metal_brass', 'z', [0.12, 0.52, 0.51], [[0, 0.05], [0.06, 0.04]], 10);
each(3, (i) => { const a = i / 3 * TAU + 0.3; rod(G1, 'metal_brass', [0.12, 0.52, 0.56], [0.12 + Math.cos(a) * 0.15, 0.52 + Math.sin(a) * 0.15, 0.56], 0.03, 0.03); });
for (const y of [0.38, 0.94]) turned(G1, 'metal_dark', 'y', [0.57, y - 0.08, 0.47], [[0, 0.035], [0.16, 0.035]], 8);
box(G1, 'dark', 0.24, 0.16, 0.04, -0.3, 0.86, 0.52, 0.01); box(G1, 'glow_key', 0.17, 0.08, 0.012, -0.3, 0.875, 0.543);

const G2 = 'lm_safe_vault';
box(G2, 'metal_dark', 2.06, 0.12, 0.88, 0, 0.06, 0);
box(G2, 'metal_safe', 2.1, 1.86, 0.84, 0, 1.03, -0.04, 0.05);
box(G2, 'metal_brass', 2.12, 0.04, 0.88, 0, 1.95, -0.03, 0.012);
prism(G2, 'metal_safe_d', [[-0.46, 1.97], [0.42, 1.97], [0.46, 2.03], [0.42, 2.1], [-0.46, 2.1]], -1.06, 1.06);
for (const s of [-1, 1]) {
  safeFront(G2, 0.92, 1.62, s * 0.49, 1.03, 0.36, -s * 0.24);
  wheel(G2, 'metal_brass', s * 0.25, 0.84, 0.52, 0.15, 0.028, 10, 4);
  turned(G2, 'metal_steel', 'z', [s * 0.25, 0.84, 0.44], [[0, 0.05], [0.09, 0.04]], 10);
  for (const y of [0.45, 1.03, 1.6]) turned(G2, 'metal_dark', 'y', [s * 0.98, y - 0.09, 0.4], [[0, 0.04], [0.18, 0.04]], 8);
}
box(G2, 'dark', 0.24, 0.17, 0.04, 0, 1.62, 0.47, 0.01); box(G2, 'glow_key', 0.17, 0.08, 0.012, 0, 1.635, 0.494);

const G3 = 'lm_safe_wall';
box(G3, 'wood_d', 2.16, 0.14, 0.6, 0, 0.07, -0.02);
for (const s of [-1, 1]) box(G3, 'wood', 0.3, 2.06, 0.62, s * 0.94, 1.17, 0, 0.012);
box(G3, 'wood', 1.6, 0.26, 0.6, 0, 0.27, -0.005); box(G3, 'wood', 1.6, 0.22, 0.6, 0, 2.09, -0.005);
box(G3, 'wood_d', 1.7, 1.8, 0.4, 0, 1.2, -0.1);
prism(G3, 'wood_d', [[-0.32, 2.2], [0.33, 2.2], [0.4, 2.29], [0.4, 2.35], [-0.32, 2.35]], -1.13, 1.13);
for (const s of [-1, 1]) box(G3, 'metal_brass', 0.025, 1.8, 0.02, s * 0.8, 1.2, 0.315);
safeFront(G3, 1.4, 1.52, 0, 1.23, 0.24, 0);
wheel(G3, 'metal_brass', 0, 1.0, 0.45, 0.25, 0.036, 12, 5);
turned(G3, 'metal_steel', 'z', [0, 1.0, 0.33], [[0, 0.09], [0.12, 0.06], [0.14, 0.06]], 12);
for (const y of [0.75, 1.7]) turned(G3, 'metal_dark', 'y', [0.72, y - 0.1, 0.32], [[0, 0.04], [0.2, 0.04]], 8);
box(G3, 'dark', 0.26, 0.17, 0.04, -0.44, 1.62, 0.35, 0.01); box(G3, 'glow_key', 0.18, 0.08, 0.012, -0.44, 1.635, 0.374);
// its cover, a framed picture that swings on the hinge at x = 0
const G4 = 'lm_safe_cover';
box(G4, 'wood', 1.6, 1.7, 0.05, 0.8, 0.85, 0, 0.012);
for (const y of [0.09, 1.61]) box(G4, 'metal_brass', 1.56, 0.1, 0.05, 0.8, y, -0.03, 0.015);
for (const x of [0.07, 1.53]) box(G4, 'metal_brass', 0.1, 1.5, 0.05, x, 0.85, -0.03, 0.015);
box(G4, 'blue', 1.34, 0.86, 0.02, 0.8, 1.11, -0.03); box(G4, 'orange', 1.34, 0.12, 0.022, 0.8, 0.74, -0.03);
box(G4, 'green', 1.34, 0.42, 0.02, 0.8, 0.41, -0.03);
turned(G4, 'yellow', 'z', [1.05, 0.98, -0.052], [[0, 0.17], [0.012, 0.17]], 14);

/* ---------------- the hideout's fittings ---------------- */
const G5 = 'lm_bench'; // 4.35 x 1.32, its top at 0.98
each(5, (i) => box(G5, i % 2 ? 'top' : 'wood_l', 4.35, 0.08, 0.258, 0, 0.94, -0.528 + i * 0.264, 0.008));
box(G5, 'metal_dark', 4.2, 0.1, 0.04, 0, 0.85, 0.56); box(G5, 'metal_dark', 4.2, 0.1, 0.04, 0, 0.85, -0.56);
for (const x of [-2.05, -0.7, 0.7, 2.05]) for (const z of [-0.54, 0.54]) { box(G5, 'metal_dark', 0.1, 0.9, 0.1, x, 0.45, z, 0.012); box(G5, 'dark', 0.17, 0.03, 0.17, x, 0.015, z); }
box(G5, 'wood_d', 2.7, 0.05, 1.06, 0.7, 0.24, 0);
box(G5, 'paint', 1.26, 0.7, 1.04, -1.375, 0.47, 0.03, 0.02);
each(3, (i) => { box(G5, 'paint_d', 1.14, 0.2, 0.03, -1.375, 0.24 + i * 0.225, 0.56, 0.01); pull(G5, 'metal_steel', -1.375, 0.27 + i * 0.225, 0.57, 0.34); });
box(G5, 'red', 0.72, 0.26, 0.36, 0.15, 0.4, 0.22, 0.03); box(G5, 'dark', 0.74, 0.03, 0.38, 0.15, 0.45, 0.22); pull(G5, 'metal_steel', 0.15, 0.36, 0.4, 0.2);
path(G5, 'dark', [[-0.05, 0.53, 0.22], [-0.02, 0.6, 0.22], [0.32, 0.6, 0.22], [0.35, 0.53, 0.22]], 0.03, 0.03);
for (const [x, z, m] of [[1.0, 0.25, 'cream'], [1.32, 0.1, 'yellow'], [1.08, -0.15, 'green']]) { turned(G5, m, 'y', [x, 0.265, z], [[0, 0.13], [0.26, 0.13]], 12); turned(G5, 'metal_steel', 'y', [x, 0.525, z], [[0, 0.135], [0.02, 0.135], [0.03, 0.1]], 12); }
box(G5, 'card', 0.4, 0.3, 0.4, 1.75, 0.415, 0.1, 0.01); box(G5, 'card_d', 0.41, 0.05, 0.41, 1.75, 0.52, 0.1);

const G6 = 'lm_pegboard'; // 4.3 x 1.5, hung with tools
box(G6, 'wood_l', 4.2, 1.4, 0.05, 0, 0.75, 0);
for (const y of [0.05, 1.45]) box(G6, 'wood_d', 4.3, 0.1, 0.09, 0, y, 0.01, 0.012);
for (const x of [-2.1, 0, 2.1]) box(G6, 'wood_d', 0.09, 1.34, 0.085, x, 0.75, 0.01, 0.01);
const pz = 0.05;
box(G6, 'red', 0.05, 0.42, 0.04, -1.8, 0.9, pz, 0.01); box(G6, 'metal_steel', 0.26, 0.1, 0.07, -1.8, 1.14, pz, 0.015); // hammer
each(4, (i) => { const x = -1.5 + i * 0.15, h = 0.5 - i * 0.07; box(G6, 'metal_steel', 0.035, h, 0.02, x, 1.15 - h / 2, pz); for (const e of [0, 1]) disc(G6, 'metal_steel', x, 1.17 - e * h, pz - 0.01, 0.05 - i * 0.005, 0.03, 8); }); // spanners
sheet(G6, 'metal_steel', [[-0.85, 1.15, pz], [-0.8, 0.93, pz], [-0.2, 0.98, pz], [-0.2, 1.05, pz]], [[0, 1, 2, 3]], () => [0, 0, 1]); // hand saw
box(G6, 'orange', 0.17, 0.24, 0.045, -0.88, 1.05, pz, 0.03);
each(5, (i) => { const x = -0.85 + i * 0.14; box(G6, ['red', 'yellow', 'blue', 'green', 'orange'][i], 0.045, 0.16, 0.045, x, 0.62, pz, 0.012); box(G6, 'metal_steel', 0.016, 0.2, 0.016, x, 0.45, pz); }); // screwdrivers
wheel(G6, 'orange', 0.42, 0.98, pz + 0.02, 0.2, 0.05, 12, 0); wheel(G6, 'orange', 0.42, 0.98, pz + 0.06, 0.17, 0.045, 12, 0); // extension lead
for (const s of [-1, 1]) { rod(G6, 'red', [1.0, 0.95, pz], [1.0 + s * 0.09, 0.6, pz], 0.045, 0.03); rod(G6, 'metal_steel', [1.0 + s * 0.012, 0.95, pz], [1.0 + s * 0.04, 1.16, pz], 0.05, 0.03); } // pliers
box(G6, 'yellow', 0.7, 0.09, 0.05, 1.55, 1.18, pz, 0.01); box(G6, 'glow_key', 0.09, 0.045, 0.01, 1.55, 1.18, pz + 0.027); // spirit level
box(G6, 'metal_dark', 1.5, 0.04, 0.16, 1.2, 0.3, 0.09); each(5, (i) => turned(G6, ['cream', 'blue', 'red', 'yellow', 'green'][i], 'y', [0.65 + i * 0.27, 0.32, 0.1], [[0, 0.05], [0.12, 0.05], [0.13, 0.035], [0.16, 0.035]], 8)); // jars
rod(G6, 'metal_steel', [1.35, 0.95, pz], [1.85, 0.72, pz], 0.05, 0.03); disc(G6, 'metal_steel', 1.35, 0.95, pz - 0.01, 0.08, 0.04, 8);

const G7 = 'lm_shelf_high'; // hangs from the wall behind it (z = 0), out over 0.42
for (const x of [-0.95, 0, 0.95]) { rod(G7, 'metal_dark', [x, -0.3, 0.02], [x, 0, 0.38], 0.04, 0.03, [1, 0, 0]); box(G7, 'metal_dark', 0.045, 0.36, 0.02, x, -0.16, 0.015); box(G7, 'metal_dark', 0.045, 0.025, 0.4, x, -0.012, 0.2); }
box(G7, 'wood_l', 2.5, 0.045, 0.42, 0, 0.022, 0.21, 0.008); box(G7, 'wood_d', 2.5, 0.05, 0.02, 0, 0.022, 0.425);
box(G7, 'card', 0.52, 0.34, 0.34, -0.9, 0.215, 0.2, 0.01); box(G7, 'card_d', 0.08, 0.345, 0.345, -0.9, 0.215, 0.2);
box(G7, 'card_d', 0.38, 0.22, 0.3, -0.42, 0.155, 0.21, 0.01); box(G7, 'paper', 0.16, 0.1, 0.01, -0.42, 0.16, 0.365);
for (const [x, m] of [[0, 'cream'], [0.24, 'blue'], [0.48, 'red']]) { turned(G7, m, 'y', [x, 0.045, 0.21], [[0, 0.1], [0.2, 0.1]], 10); turned(G7, 'metal_steel', 'y', [x, 0.245, 0.21], [[0, 0.104], [0.015, 0.104], [0.022, 0.08]], 10); }
box(G7, 'paint', 0.5, 0.22, 0.28, 0.92, 0.155, 0.2, 0.025); box(G7, 'paint_d', 0.52, 0.03, 0.3, 0.92, 0.2, 0.2); pull(G7, 'metal_steel', 0.92, 0.13, 0.34, 0.14);

const G8 = 'lm_striplight'; // y = 0 is the bottom of its two tubes, which the game lights
prism(G8, 'cream', [[-0.17, 0.05], [0.17, 0.05], [0.09, 0.14], [-0.09, 0.14]], -1.6, 1.6);
for (const x of [-1.6, 1.6]) box(G8, 'metal_dark', 0.05, 0.12, 0.36, x, 0.075, 0, 0.01);
for (const x of [-1.1, 1.1]) { box(G8, 'metal_dark', 0.12, 0.03, 0.12, x, 0.15, 0); rod(G8, 'metal_dark', [x, 0.15, 0], [x, 0.42, 0], 0.02); }

const G9 = 'lm_fusebox';
box(G9, 'mid', 0.62, 0.84, 0.16, 0, 0.42, 0.08, 0.02); box(G9, 'light', 0.54, 0.76, 0.03, 0, 0.42, 0.17, 0.015);
box(G9, 'metal_dark', 0.04, 0.12, 0.04, 0.2, 0.42, 0.2, 0.01); for (const y of [0.18, 0.66]) turned(G9, 'metal_dark', 'y', [-0.29, y - 0.04, 0.17], [[0, 0.018], [0.08, 0.018]], 6);
sheet(G9, 'yellow', [[-0.1, 0.5, 0.188], [0.1, 0.5, 0.188], [0, 0.67, 0.188]], [[0, 1, 2]], () => [0, 0, 1]); box(G9, 'dark', 0.018, 0.07, 0.006, 0, 0.565, 0.19);
box(G9, 'paper', 0.22, 0.12, 0.006, 0, 0.3, 0.188);
for (const x of [-0.18, 0, 0.18]) { rod(G9, 'metal_steel', [x, 0.84, 0.08], [x, 2.6, 0.08], 0.045); box(G9, 'metal_dark', 0.09, 0.05, 0.09, x, 0.86, 0.08); }
for (const y of [1.4, 2.2]) box(G9, 'metal_dark', 0.52, 0.04, 0.03, 0, y, 0.115);

const G10 = 'lm_extinguisher';
turned(G10, 'red', 'y', [0, 0, 0.13], [[0, 0.085], [0.02, 0.1], [0.42, 0.1], [0.5, 0.05], [0.53, 0.035]], 12);
turned(G10, 'cream', 'y', [0, 0.16, 0.13], [[0, 0.102], [0.14, 0.102]], 12);
box(G10, 'dark', 0.05, 0.05, 0.08, 0, 0.555, 0.13); rod(G10, 'dark', [0, 0.57, 0.1], [0, 0.63, 0.24], 0.04, 0.02); path(G10, 'rubber', [[0.03, 0.55, 0.13], [0.12, 0.5, 0.15], [0.13, 0.25, 0.16]], 0.03);
box(G10, 'metal_dark', 0.12, 0.3, 0.02, 0, 0.35, 0.02); box(G10, 'metal_dark', 0.22, 0.03, 0.22, 0, 0.4, 0.13);

const G11 = 'lm_keypad';
box(G11, 'dark', 0.42, 0.56, 0.08, 0, 0.28, 0.04, 0.02); box(G11, 'mid', 0.36, 0.48, 0.04, 0, 0.27, 0.09, 0.012);
prism(G11, 'dark', [[0.05, 0.5], [0.18, 0.5], [0.05, 0.57]], -0.21, 0.21);
box(G11, 'glow_key', 0.26, 0.13, 0.012, 0, 0.4, 0.112);
each(9, (i) => box(G11, i === 8 ? 'red' : 'cream', 0.07, 0.05, 0.02, -0.095 + (i % 3) * 0.095, 0.27 - Math.floor(i / 3) * 0.075, 0.115, 0.005));

const G12 = 'lm_stash_rack'; // 3.2 long, 0.75 deep
for (const x of [-1.55, 1.55]) for (const z of [-0.34, 0.34]) { box(G12, 'metal_dark', 0.06, 2.1, 0.06, x, 1.05, z); box(G12, 'dark', 0.1, 0.02, 0.1, x, 0.01, z); }
for (const x of [-1.55, 1.55]) { rod(G12, 'metal_dark', [x, 0.5, -0.32], [x, 1.1, 0.32], 0.03); rod(G12, 'metal_dark', [x, 1.8, -0.32], [x, 1.2, 0.32], 0.03); }
for (const y of [0.45, 1.13, 1.81]) { box(G12, 'metal_steel', 3.16, 0.04, 0.72, 0, y, 0); box(G12, 'metal_dark', 3.2, 0.08, 0.03, 0, y - 0.01, 0.36); }
for (const [x, y, w, h, m] of [[-1.15, 0.47, 0.6, 0.36, 'card'], [-0.45, 0.47, 0.5, 0.28, 'card_d'], [1.1, 0.47, 0.62, 0.32, 'card'], [-1.1, 1.15, 0.5, 0.24, 'card_d'], [1.2, 1.15, 0.46, 0.4, 'card'], [-0.2, 1.83, 0.6, 0.26, 'card']]) {
  box(G12, m, w, h, 0.46, x, y + h / 2, 0.02, 0.012); box(G12, 'cream', 0.07, h + 0.006, 0.466, x, y + h / 2, 0.02);
}
for (const [x, y, m] of [[0.35, 0.47, 'paint'], [0.1, 1.15, 'green']]) { prism(G12, m, [[-0.17, y], [0.2, y], [0.24, y + 0.14], [0.12, y + 0.27], [-0.1, y + 0.27], [-0.21, y + 0.14]], x - 0.33, x + 0.33, 0.02); for (const s of [-0.16, 0.16]) box(G12, 'dark', 0.04, 0.02, 0.36, x + s, y + 0.275, 0.01); }

const G13 = 'lm_heater'; // a unit heater hung high in a corner; y = 0 is its underside
box(G13, 'orange', 1.0, 0.72, 0.56, 0, 0.36, 0, 0.04); box(G13, 'dark', 0.84, 0.54, 0.03, 0, 0.34, 0.28);
each(5, (i) => box(G13, 'cream', 0.84, 0.03, 0.09, 0, 0.13 + i * 0.105, 0.3, 0, 0.6));
for (const x of [-0.38, 0.38]) rod(G13, 'metal_dark', [x, 0.72, 0], [x, 1.1, 0], 0.03); turned(G13, 'metal_steel', 'y', [0.2, 0.72, -0.12], [[0, 0.1], [0.38, 0.1]], 10);

const G14 = 'lm_valve'; // a run of pipe with a red hand wheel, 1.6 long
turned(G14, 'metal_steel', 'x', [-0.8, 0, 0.12], [[0, 0.06], [1.6, 0.06]], 10);
for (const x of [-0.45, -0.16, 0.16, 0.45]) turned(G14, 'metal_dark', 'x', [x - 0.025, 0, 0.12], [[0, 0.1], [0.05, 0.1]], 10);
turned(G14, 'metal_dark', 'x', [-0.14, 0, 0.12], [[0, 0.07], [0.08, 0.12], [0.2, 0.12], [0.28, 0.07]], 10);
turned(G14, 'metal_dark', 'z', [0, 0, 0.2], [[0, 0.04], [0.14, 0.03]], 8); wheel(G14, 'red', 0, 0, 0.35, 0.16, 0.035, 10, 4);
for (const x of [-0.7, 0.7]) box(G14, 'metal_dark', 0.05, 0.18, 0.1, x, 0, 0.05);

const G15 = 'lm_lifering';
{ const at = (a) => [Math.cos(a) * 0.36, 0.45 + Math.sin(a) * 0.36, 0.08]; each(16, (i) => rod(G15, i % 4 ? 'cream' : 'red', at((i / 16) * TAU), at(((i + 1.08) / 16) * TAU), 0.15, 0.12, [0, 0, 1], 0.03)); }
each(4, (i) => { const a = (i + 0.5) / 4 * TAU; rod(G15, 'wood_l', [Math.cos(a - 0.5) * 0.47, 0.45 + Math.sin(a - 0.5) * 0.47, 0.08], [Math.cos(a + 0.5) * 0.47, 0.45 + Math.sin(a + 0.5) * 0.47, 0.08], 0.022); });
const G16 = 'lm_oars'; // a crossed pair, 2.4 across
for (const s of [-1, 1]) {
  rod(G16, 'wood_l', [-s * 1.1, 0.1, 0.05 + (s + 1) * 0.025], [s * 0.75, 0.95, 0.05 + (s + 1) * 0.025], 0.05, 0.05); rod(G16, s > 0 ? 'red' : 'blue', [s * 0.7, 0.927, 0.05 + (s + 1) * 0.025], [s * 1.2, 1.157, 0.05 + (s + 1) * 0.025], 0.03, 0.2, [0, 0, 1], 0.01);
}
for (const x of [-0.5, 0.5]) box(G16, 'metal_dark', 0.05, 0.08, 0.12, x, x < 0 ? 0.36 : 0.36, 0.05);
const G17 = 'lm_hubcaps'; // a scrapman's trophies: hubcaps and plates on a plank
box(G17, 'wood', 2.2, 0.8, 0.04, 0, 0.4, 0, 0.01);
for (const [x, y, r] of [[-0.8, 0.42, 0.26], [-0.15, 0.36, 0.23], [0.82, 0.42, 0.25]]) { turned(G17, 'metal_steel', 'z', [x, y, 0.02], [[0, r], [0.03, r], [0.05, r * 0.8], [0.04, r * 0.45], [0.09, r * 0.25], [0.1, r * 0.1]], 14); each(6, (i) => { const a = i / 6 * TAU; box(G17, 'dark', 0.035, 0.035, 0.02, x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, 0.062); }); }
for (const [y, m, n] of [[0.6, 'yellow', 'dark'], [0.38, 'blue', 'paper'], [0.16, 'cream', 'red']]) { box(G17, m, 0.36, 0.17, 0.02, 0.33, y, 0.035, 0.006); each(4, (i) => box(G17, n, 0.045, 0.08, 0.008, 0.215 + i * 0.075, y, 0.048)); }
const G18 = 'lm_keyboard_motel'; // the old front desk's key board
box(G18, 'wood', 1.5, 0.9, 0.06, 0, 0.45, 0.03, 0.012); box(G18, 'wood_d', 1.6, 0.08, 0.12, 0, 0.92, 0.05, 0.015); box(G18, 'green', 1.36, 0.76, 0.02, 0, 0.45, 0.06);
each(10, (i) => { const x = -0.54 + (i % 5) * 0.27, y = 0.66 - Math.floor(i / 5) * 0.34; box(G18, 'metal_brass', 0.03, 0.03, 0.05, x, y, 0.09); if (i !== 3 && i !== 6) { box(G18, ['red', 'cream', 'orange'][i % 3], 0.07, 0.15, 0.02, x, y - 0.12, 0.095, 0.02); } else box(G18, 'cream', 0.08, 0.05, 0.005, x, y - 0.1, 0.074); });
const G19 = 'lm_bulkhead'; // a caged ship's lamp for walls
turned(G19, 'metal_dark', 'z', [0, 0, 0], [[0, 0.17], [0.05, 0.17], [0.07, 0.13]], 12); turned(G19, 'glow_opal', 'z', [0, 0, 0.06], [[0, 0.11], [0.06, 0.1], [0.1, 0.05]], 10);
for (const a of [0, Math.PI / 2]) { const c = Math.cos(a), s = Math.sin(a); path(G19, 'metal_dark', [[-c * 0.15, -s * 0.15, 0.04], [-c * 0.1, -s * 0.1, 0.17], [c * 0.1, s * 0.1, 0.17], [c * 0.15, s * 0.15, 0.04]], 0.02); }

/* ---------------- civic furniture ---------------- */
const G20 = 'lm_pew'; // 3.2 long, seat 0.5 high
for (const x of [-1.56, 1.56]) prism(G20, 'wood_d', [[-0.34, 0], [0.33, 0], [0.33, 0.1], [0.27, 0.16], [0.29, 0.56], [0.33, 0.66], [0.27, 0.73], [0.05, 0.71], [-0.17, 0.82], [-0.23, 1.1], [-0.3, 1.14], [-0.35, 1.08]], x - 0.045, x + 0.045, 0.012);
prism(G20, 'wood', [[-0.24, 0.44], [0.27, 0.48], [0.31, 0.51], [0.28, 0.54], [-0.24, 0.5]], -1.52, 1.52);
prism(G20, 'wood', [[-0.28, 0.46], [-0.21, 0.46], [-0.27, 1.02], [-0.33, 1.02]], -1.52, 1.52);
box(G20, 'wood_d', 3.06, 0.07, 0.1, 0, 1.05, -0.3, 0.02);
each(4, (i) => box(G20, 'wood_l', 0.64, 0.34, 0.02, -1.14 + i * 0.76, 0.77, -0.235, 0.008, -0.1)); box(G20, 'wood_d', 3.04, 0.12, 0.05, 0, 0.41, 0.2); box(G20, 'wood_d', 0.08, 0.44, 0.4, 0, 0.22, 0);

const G21 = 'lm_counter'; // one metre of panelled counter, 1 high and 1 deep, repeated and stretched to suit
box(G21, 'trim', 1, 0.09, 0.86, 0, 0.045, -0.03); box(G21, 'wood', 1, 0.83, 0.93, 0, 0.505, -0.015);
box(G21, 'trim', 1, 0.05, 0.03, 0, 0.115, 0.455); box(G21, 'top', 1, 0.07, 1.0, 0, 0.965, 0); box(G21, 'trim', 1, 0.035, 0.965, 0, 0.912, 0);
panel(G21, 'trim', 'wood', 0.8, 0.62, 0, 0.52, 0.458);
for (const x of [-0.5, 0.5]) box(G21, 'wood', 0.07, 0.75, 0.03, x, 0.515, 0.46);
for (const s of [-1, 1]) { box(G21, 'trim', 0.44, 0.66, 0.012, s * 0.235, 0.5, -0.482); box(G21, 'metal_brass', 0.09, 0.025, 0.02, s * 0.235, 0.7, -0.492); }
const G22 = 'lm_counter_end'; // closes a run: a panelled side on x = 0, facing +x
box(G22, 'wood', 0.03, 0.83, 0.93, 0.015, 0.505, -0.015); box(G22, 'top', 0.05, 0.07, 1.0, 0.025, 0.965, 0); box(G22, 'trim', 0.035, 0.09, 0.86, 0.012, 0.045, -0.03);
box(G22, 'trim', 0.02, 0.62, 0.72, 0.035, 0.52, -0.015, 0.006); box(G22, 'wood', 0.02, 0.5, 0.6, 0.048, 0.52, -0.015, 0.008);

const G23 = 'lm_judge_chair';
box(G23, 'cloth', 0.66, 0.14, 0.62, 0, 0.52, 0.03, 0.05); box(G23, 'cloth', 0.66, 1.0, 0.14, 0, 1.08, -0.3, 0.05, -0.08);
each(6, (i) => disc(G23, 'metal_brass', -0.18 + (i % 3) * 0.18, 0.92 + Math.floor(i / 3) * 0.3, -0.225 - Math.floor(i / 3) * 0.024, 0.022, 0.02, 6));
for (const s of [-1, 1]) { box(G23, 'wood', 0.09, 0.07, 0.56, s * 0.37, 0.77, 0, 0.02); box(G23, 'wood', 0.07, 0.25, 0.08, s * 0.37, 0.63, 0.2); box(G23, 'wood', 0.07, 1.12, 0.09, s * 0.35, 1.06, -0.32, 0.015, -0.08); turned(G23, 'metal_brass', 'y', [s * 0.35, 1.61, -0.37], [[0, 0.03], [0.04, 0.045], [0.09, 0.02]], 8); }
box(G23, 'wood_d', 0.7, 0.1, 0.1, 0, 1.6, -0.36, 0.03); turned(G23, 'metal_dark', 'y', [0, 0.1, 0], [[0, 0.05], [0.36, 0.05]], 8);
each(5, (i) => { const a = i / 5 * TAU; rod(G23, 'wood_d', [0, 0.12, 0], [Math.sin(a) * 0.34, 0.06, Math.cos(a) * 0.34], 0.07, 0.05, [0, 1, 0]); });
const G24 = 'lm_court_chair';
box(G24, 'cloth', 0.48, 0.08, 0.46, 0, 0.49, 0.01, 0.025); box(G24, 'wood', 0.52, 0.06, 0.5, 0, 0.43, 0);
for (const s of [-1, 1]) { rod(G24, 'wood', [s * 0.22, 0.42, 0.2], [s * 0.25, 0, 0.24], 0.05); rod(G24, 'wood', [s * 0.24, 0, -0.27], [s * 0.23, 0.45, -0.22], 0.05); rod(G24, 'wood', [s * 0.23, 0.45, -0.22], [s * 0.21, 1.0, -0.3], 0.05); box(G24, 'wood_d', 0.055, 0.045, 0.44, s * 0.27, 0.7, 0, 0.015); box(G24, 'wood', 0.04, 0.24, 0.04, s * 0.26, 0.58, 0.17); }
box(G24, 'wood', 0.5, 0.13, 0.05, 0, 0.98, -0.295, 0.02, -0.12); box(G24, 'cloth', 0.34, 0.26, 0.05, 0, 0.77, -0.262, 0.02, -0.14);

const G25 = 'lm_court_table'; // 3.2 x 1.1, 0.85 high
box(G25, 'wood', 3.2, 0.06, 1.1, 0, 0.82, 0, 0.02); box(G25, 'top', 2.8, 0.012, 0.76, 0, 0.852, 0); box(G25, 'wood_d', 2.9, 0.12, 0.84, 0, 0.73, 0);
for (const x of [-1.38, 1.38]) for (const z of [-0.36, 0.36]) turned(G25, 'wood', 'y', [x, 0, z], [[0, 0.045], [0.1, 0.06], [0.14, 0.04], [0.42, 0.065], [0.6, 0.045], [0.68, 0.075]], 8);
const G26 = 'lm_papers'; // a stack of files, a legal pad and a pen
box(G26, 'card', 0.34, 0.03, 0.26, -0.1, 0.015, 0); box(G26, 'paper', 0.32, 0.03, 0.24, -0.09, 0.045, 0.004); box(G26, 'green', 0.34, 0.025, 0.26, -0.1, 0.073, 0, 0, 0.02);
box(G26, 'yellow', 0.2, 0.02, 0.28, 0.24, 0.01, 0.02); box(G26, 'red', 0.2, 0.004, 0.03, 0.24, 0.022, -0.1); rod(G26, 'dark', [0.17, 0.028, 0.1], [0.3, 0.028, -0.02], 0.014);
const G27 = 'lm_gavel';
turned(G27, 'wood', 'y', [0, 0, 0], [[0, 0.1], [0.03, 0.1], [0.045, 0.08]], 12); turned(G27, 'wood_d', 'x', [-0.09, 0.1, 0], [[0, 0.045], [0.03, 0.05], [0.04, 0.04], [0.14, 0.04], [0.15, 0.05], [0.18, 0.045]], 10); turned(G27, 'metal_brass', 'x', [-0.012, 0.1, 0], [[0, 0.043], [0.024, 0.043]], 10); rod(G27, 'wood', [0, 0.1, 0], [0.04, 0.03, 0.3], 0.028);

const G28 = 'lm_scales'; // the scales of justice for a wall, 1.6 across
turned(G28, 'metal_brass', 'y', [0, 0, 0.12], [[0, 0.2], [0.05, 0.2], [0.09, 0.08], [0.2, 0.04], [0.6, 0.045], [0.64, 0.07], [0.68, 0.04], [1.15, 0.03], [1.2, 0.07], [1.26, 0.07], [1.34, 0.01]], 10);
path(G28, 'metal_brass', [[-0.7, 1.02, 0.12], [-0.35, 1.12, 0.12], [0, 1.1, 0.12], [0.35, 1.12, 0.12], [0.7, 1.02, 0.12]], 0.05, 0.04);
for (const s of [-1, 1]) { for (const e of [-1, 0, 1]) rod(G28, 'metal_brass', [s * 0.7, 1.02, 0.12], [s * 0.7 + e * 0.2, 0.5, 0.12 + (e ? 0 : 0.18)], 0.014); turned(G28, 'metal_brass', 'y', [s * 0.7, 0.4, 0.14], [[0, 0.06], [0.05, 0.17], [0.1, 0.23], [0.12, 0.23]], 12); }

const G29 = 'lm_chandelier'; // y = 0 is its lowest point, the rod reaches 2.4
turned(G29, 'metal_brass', 'y', [0, 0, 0], [[0, 0.02], [0.06, 0.07], [0.14, 0.05], [0.2, 0.12], [0.34, 0.13], [0.42, 0.05], [0.55, 0.03], [2.4, 0.03]], 10);
each(6, (i) => { const a = i / 6 * TAU, c = Math.cos(a), s = Math.sin(a), p = (r, y) => [c * r, y, s * r]; path(G29, 'metal_brass', [p(0.1, 0.26), p(0.32, 0.14), p(0.55, 0.18), p(0.62, 0.3)], 0.035); turned(G29, 'metal_brass', 'y', p(0.62, 0.3), [[0, 0.03], [0.03, 0.09], [0.05, 0.09]], 8); turned(G29, 'glow_opal', 'y', p(0.62, 0.34), [[0, 0.07], [0.07, 0.12], [0.16, 0.11], [0.22, 0.05]], 8); });

const fluted = (g, m, r, y0, y1, z = 0) => { const seg = 24, ring = (y, k) => [...Array(seg).keys()].map((i) => { const a = i / seg * TAU, q = r * k * (i % 2 ? 0.88 : 1); return [Math.cos(a) * q, y, z + Math.sin(a) * q]; }); K.loft(g, m, [ring(y0, 1), ring(y0 + (y1 - y0) * 0.35, 1), ring(y1, 0.84)]); };
const G30 = 'lm_column'; // 6.96 high, 0.98 square at the foot
box(G30, 'stone_d', 0.98, 0.18, 0.98, 0, 0.09, 0, 0.015); turned(G30, 'stone', 'y', [0, 0.18, 0], [[0, 0.44], [0.08, 0.48], [0.16, 0.44], [0.19, 0.37], [0.24, 0.4], [0.3, 0.38]], 16);
fluted(G30, 'stone', 0.36, 0.46, 6.4); turned(G30, 'stone', 'y', [0, 6.4, 0], [[0, 0.31], [0.04, 0.35], [0.08, 0.31], [0.22, 0.44], [0.28, 0.46]], 16); box(G30, 'stone', 0.98, 0.16, 0.98, 0, 6.76, 0, 0.02); box(G30, 'stone_d', 0.88, 0.12, 0.88, 0, 6.9, 0);
for (const s of [-1, 1]) for (const z of [-0.44, 0.44]) turned(G30, 'stone_d', 'z', [s * 0.38, 6.6, z - 0.05], [[0, 0.13], [0.1, 0.13]], 10);
const G31 = 'lm_pediment'; // a gable 21.8 wide and 2.2 high, with a seal in the middle
K.loft(G31, 'stone_d', [-0.25, 0.12].map((z) => [[-10.3, 0.1, z], [10.3, 0.1, z], [0, 1.95, z]]));
box(G31, 'stone', 21.8, 0.2, 0.8, 0, 0.1, 0, 0.02);
for (const s of [-1, 1]) { rod(G31, 'stone', [s * 10.9, 0.2, 0], [0, 2.14, 0], 0.8, 0.22); each(15, (i) => box(G31, 'stone', 0.26, 0.16, 0.16, s * (0.5 + i * 0.68), 0.27, 0.2)); }
turned(G31, 'metal_brass', 'z', [0, 1.02, 0.12], [[0, 0.58], [0.06, 0.58], [0.1, 0.48]], 20); turned(G31, 'blue', 'z', [0, 1.02, 0.2], [[0, 0.44], [0.03, 0.44]], 20);
prism(G31, 'metal_brass', [[0.22, 0.78], [0.27, 0.78], [0.27, 0.86], [0.22, 0.86]], -0.3, 0.3); box(G31, 'metal_brass', 0.08, 0.44, 0.05, 0, 1.06, 0.245); path(G31, 'metal_brass', [[-0.24, 1.0, 0.245], [-0.16, 0.86, 0.245], [0, 0.8, 0.245], [0.16, 0.86, 0.245], [0.24, 1.0, 0.245]], 0.05); box(G31, 'metal_brass', 0.28, 0.06, 0.05, 0, 1.2, 0.245); // an anchor
const G32 = 'lm_lantern'; // on a wall behind it, y = 0 its lowest point
turned(G32, 'metal_brass', 'y', [0, 0, 0.3], [[0, 0.02], [0.06, 0.05], [0.1, 0.13], [0.13, 0.13]], 6); turned(G32, 'glow_opal', 'y', [0, 0.13, 0.3], [[0, 0.1], [0.34, 0.14]], 6);
each(6, (i) => { const a = (i + 0.5) / 6 * TAU; rod(G32, 'metal_brass', [Math.cos(a) * 0.12, 0.12, 0.3 + Math.sin(a) * 0.12], [Math.cos(a) * 0.16, 0.48, 0.3 + Math.sin(a) * 0.16], 0.025); }); turned(G32, 'metal_brass', 'y', [0, 0.47, 0.3], [[0, 0.2], [0.03, 0.2], [0.17, 0.05], [0.24, 0.03]], 6);
path(G32, 'metal_brass', [[0, 0.7, 0.3], [0, 0.78, 0.2], [0, 0.6, 0.03]], 0.035); box(G32, 'metal_brass', 0.14, 0.36, 0.03, 0, 0.5, 0.015, 0.01);
const G33 = 'lm_flag'; // a flag furled on a stand
turned(G33, 'metal_brass', 'y', [0, 0, 0], [[0, 0.2], [0.04, 0.2], [0.08, 0.06], [0.12, 0.03]], 12); turned(G33, 'wood', 'y', [0, 0.1, 0], [[0, 0.022], [2.35, 0.022]], 8); turned(G33, 'metal_brass', 'y', [0, 2.44, 0], [[0, 0.02], [0.04, 0.05], [0.14, 0.005]], 8);
K.loft(G33, 'paint', [[2.38, 0.05, 0.05], [2.0, 0.16, 0.1], [1.4, 0.24, 0.14], [0.8, 0.3, 0.17]].map(([y, w, d]) => [...Array(12).keys()].map((i) => { const a = i / 12 * TAU, k = i % 2 ? 0.72 : 1; return [0.08 + Math.cos(a) * w * k, y, Math.sin(a) * d * k]; })));
each(3, (i) => rod(G33, 'cream', [0.02 + i * 0.09, 2.0 - i * 0.12, 0.1], [0.06 + i * 0.13, 0.85, 0.17], 0.035, 0.02)); path(G33, 'metal_brass', [[0.03, 2.4, 0.04], [0.12, 1.9, 0.16], [0.11, 1.65, 0.18]], 0.025);

/* ---------------- the bank ---------------- */
const G34 = 'lm_vault_door'; // 3.5 across, centred on y = 1.75
{ const Y = 1.75; turned(G34, 'metal_dark', 'z', [0, Y, -0.2], [[0, 1.75], [0.16, 1.75], [0.2, 1.66]], 32); turned(G34, 'metal_steel', 'z', [0, Y, 0], [[0, 1.55], [0.1, 1.55], [0.16, 1.46], [0.17, 1.12], [0.13, 1.08], [0.13, 0.6], [0.2, 0.56], [0.24, 0.5]], 32);
  turned(G34, 'metal_brass', 'z', [0, Y, 0.12], [[0, 1.3], [0.055, 1.28], [0.055, 1.2], [0, 1.18]], 32); each(12, (i) => { const a = i / 12 * TAU; turned(G34, 'metal_dark', 'z', [Math.cos(a) * 1.4, Y + Math.sin(a) * 1.4, 0.12], [[0, 0.07], [0.06, 0.07], [0.09, 0.04]], 8); });
  each(8, (i) => { const a = (i + 0.5) / 8 * TAU, p = (r) => [Math.cos(a) * r, Y + Math.sin(a) * r, 0.19]; rod(G34, 'metal_steel', p(0.45), p(1.06), 0.1, 0.1, [0, 0, 1], 0.02); box(G34, 'metal_brass', 0.14, 0.14, 0.09, p(0.98)[0], p(0.98)[1], 0.19, 0.02); });
  wheel(G34, 'metal_brass', 0, Y, 0.42, 0.46, 0.06, 16, 5); turned(G34, 'metal_brass', 'z', [0, Y, 0.2], [[0, 0.16], [0.1, 0.12], [0.26, 0.1], [0.3, 0.05]], 12);
  for (const y of [0.95, 2.55]) { box(G34, 'metal_dark', 0.5, 0.42, 0.3, 1.72, y, 0.02, 0.04); turned(G34, 'metal_steel', 'y', [1.86, y - 0.3, 0.08], [[0, 0.13], [0.6, 0.13]], 10); } }
const G35 = 'lm_bank_bench'; // 3.6 x 0.85, seat 0.55
box(G35, 'wood_d', 3.4, 0.08, 0.7, 0, 0.2, 0, 0.015); for (const x of [-1.5, 0, 1.5]) for (const z of [-0.27, 0.27]) turned(G35, 'metal_brass', 'y', [x, 0, z], [[0, 0.025], [0.17, 0.04]], 8);
box(G35, 'wood', 3.6, 0.12, 0.85, 0, 0.3, 0, 0.02); each(3, (i) => { box(G35, 'cloth', 1.12, 0.2, 0.76, -1.17 + i * 1.17, 0.45, 0, 0.05); box(G35, 'cloth_d', 1.125, 0.014, 0.765, -1.17 + i * 1.17, 0.45, 0); each(3, (k) => turned(G35, 'cloth_d', 'y', [-1.17 + i * 1.17 + (k - 1) * 0.32, 0.545, 0], [[0, 0.03], [0.012, 0.02]], 6)); });
const G36 = 'lm_files'; // one filing cabinet of a bank of them, 0.6 x 2.15 x 0.75
box(G36, 'paint', 0.59, 2.05, 0.7, 0, 1.1, -0.02, 0.012); box(G36, 'dark', 0.55, 0.08, 0.64, 0, 0.04, -0.03);
each(5, (i) => { const y = 0.29 + i * 0.4; box(G36, 'paint_d', 0.53, 0.37, 0.03, 0, y, 0.335, 0.012); pull(G36, 'metal_steel', 0, y - 0.06, 0.345, 0.15); box(G36, 'paper', 0.16, 0.06, 0.01, 0, y + 0.08, 0.355); });
const G37 = 'lm_terminal'; // a teller's green screen and keyboard, facing +z
box(G37, 'cream', 0.5, 0.05, 0.42, 0, 0.025, -0.05, 0.012); box(G37, 'cream', 0.46, 0.36, 0.3, 0, 0.26, -0.04, 0.03); K.loft(G37, 'light', [[-0.19, 0.17, 0.13], [-0.38, 0.11, 0.09]].map(([z, w, h]) => [[-w, 0.26 - h, z], [w, 0.26 - h, z], [w, 0.26 + h, z], [-w, 0.26 + h, z]]));
box(G37, 'dark', 0.38, 0.28, 0.02, 0, 0.275, 0.11, 0.008); box(G37, 'glow_screen', 0.32, 0.22, 0.012, 0, 0.275, 0.12); each(3, (i) => box(G37, 'dark', 0.2 - i * 0.05, 0.014, 0.006, -0.03 - i * 0.02, 0.33 - i * 0.045, 0.128));
box(G37, 'light', 0.46, 0.035, 0.17, 0, 0.018, 0.25, 0.01, 0.08); each(3, (i) => box(G37, 'cream', 0.4, 0.014, 0.036, 0, 0.044 - i * 0.004, 0.2 + i * 0.05));

/* ---------------- the precinct ---------------- */
const G38 = 'lm_bunk'; // 2.2 x 0.75
for (const x of [-1.05, 1.05]) { box(G38, 'metal_dark', 0.06, 0.52, 0.7, x, 0.26, 0); }
box(G38, 'metal_dark', 2.2, 0.06, 0.75, 0, 0.44, 0); box(G38, 'metal_steel', 2.2, 0.08, 0.03, 0, 0.44, 0.375);
box(G38, 'cloth', 2.0, 0.13, 0.66, 0, 0.535, 0, 0.04); each(6, (i) => box(G38, 'cloth_d', 0.05, 0.134, 0.664, -0.8 + i * 0.32, 0.535, 0, 0.04)); box(G38, 'paper', 0.4, 0.09, 0.5, -0.76, 0.635, 0, 0.035); box(G38, 'mid', 0.62, 0.05, 0.67, 0.6, 0.62, 0, 0.02);
const G39 = 'lm_toilet';
turned(G39, 'metal_steel', 'y', [0, 0, 0.06], [[0, 0.15], [0.06, 0.13], [0.25, 0.13], [0.4, 0.21], [0.45, 0.22], [0.45, 0.16], [0.36, 0.1]], 12); box(G39, 'metal_steel', 0.5, 0.95, 0.16, 0, 0.475, -0.2, 0.02); turned(G39, 'metal_dark', 'y', [0, 0.95, -0.12], [[0, 0.17], [0.03, 0.17], [0.02, 0.1]], 10); path(G39, 'metal_steel', [[0, 0.95, -0.22], [0, 1.12, -0.2], [0, 1.1, -0.08]], 0.035);
const G40 = 'lm_locker'; // 0.52 x 2.1 x 0.65
box(G40, 'paint', 0.515, 2.0, 0.6, 0, 1.08, -0.02, 0.01); box(G40, 'dark', 0.5, 0.08, 0.56, 0, 0.04, -0.03);
box(G40, 'paint_d', 0.46, 1.88, 0.03, 0, 1.09, 0.29, 0.01); for (const y of [1.66, 0.36]) each(4, (i) => box(G40, 'dark', 0.24, 0.018, 0.008, 0, y + i * 0.05, 0.307)); box(G40, 'metal_steel', 0.04, 0.16, 0.04, 0.16, 1.08, 0.32, 0.01); box(G40, 'paper', 0.13, 0.06, 0.008, 0, 1.52, 0.307);
prism(G40, 'paint', [[-0.32, 2.08], [0.29, 2.08], [-0.32, 2.2]], -0.257, 0.257);
const G41 = 'lm_dispatch'; // 1.28 of console, 1.4 deep, desk 1.05 high, the operator at +z
box(G41, 'paint_d', 1.28, 0.1, 1.1, 0, 0.05, -0.1); box(G41, 'paint', 1.28, 0.85, 0.9, 0, 0.52, -0.22); box(G41, 'wood', 1.28, 0.06, 0.6, 0, 1.0, 0.4, 0.01); box(G41, 'trim', 1.28, 0.03, 0.03, 0, 0.99, 0.7);
prism(G41, 'cream', [[-0.68, 0.94], [0.12, 0.94], [0.12, 1.04], [-0.14, 1.24], [-0.16, 1.72], [-0.6, 1.72], [-0.68, 1.6]], -0.625, 0.625); for (const s of [-1, 1]) prism(G41, 'paint', [[-0.7, 0.94], [0.16, 0.94], [0.16, 1.06], [-0.1, 1.27], [-0.12, 1.76], [-0.62, 1.76], [-0.7, 1.62]], s * 0.632 - 0.012, s * 0.632 + 0.012);
box(G41, 'dark', 0.56, 0.4, 0.03, -0.28, 1.48, -0.145, 0.012); box(G41, 'glow_screen', 0.47, 0.31, 0.012, -0.28, 1.48, -0.13); each(3, (i) => box(G41, 'dark', 0.28 - i * 0.07, 0.016, 0.006, -0.34 + i * 0.01, 1.56 - i * 0.06, -0.121));
box(G41, 'dark', 0.5, 0.2, 0.02, 0.32, 1.58, -0.148); each(8, (i) => box(G41, ['glow_amber', 'glow_key', 'glow_red', 'glow_amber'][(i * 3) % 4], 0.07, 0.045, 0.012, 0.15 + (i % 4) * 0.112, 1.62 - Math.floor(i / 4) * 0.08, -0.136)); each(4, (i) => box(G41, 'dark', 0.42, 0.012, 0.012, 0.32, 1.43 - i * 0.035, -0.143));
each(12, (i) => box(G41, ['red', 'paper', 'yellow', 'paper'][(i * 5) % 4], 0.06, 0.02, 0.05, -0.5 + (i % 6) * 0.11, 1.115 + Math.floor(i / 6) * 0.062, 0.035 - Math.floor(i / 6) * 0.08, 0, 0.65)); path(G41, 'dark', [[0.4, 1.12, 0], [0.4, 1.3, 0.05], [0.4, 1.38, 0.2]], 0.02); turned(G41, 'dark', 'z', [0.4, 1.39, 0.18], [[0, 0.02], [0.03, 0.035], [0.09, 0.035]], 8);
box(G41, 'light', 0.44, 0.03, 0.16, -0.2, 1.045, 0.42, 0.01); each(3, (i) => box(G41, 'dark', 0.38, 0.014, 0.034, -0.2, 1.065, 0.37 + i * 0.048));
const G42 = 'lm_steel_desk'; // a detective's desk with the night's work on it: 2.8 x 1.3, top at 1.0
box(G42, 'top', 2.8, 0.06, 1.3, 0, 0.97, 0, 0.015); box(G42, 'metal_steel', 2.82, 0.03, 1.32, 0, 0.955, 0);
for (const s of [-1, 1]) { box(G42, 'paint', 0.72, 0.84, 1.14, s * 0.98, 0.52, 0, 0.012); box(G42, 'dark', 0.66, 0.1, 1.06, s * 0.98, 0.05, 0); each(3, (i) => { box(G42, 'paint_d', 0.62, 0.24, 0.03, s * 0.98, 0.24 + i * 0.27, -0.575, 0.01); pull(G42, 'metal_steel', s * 0.98, 0.27 + i * 0.27, -0.63, 0.2); }); }
box(G42, 'paint', 1.3, 0.62, 0.04, 0, 0.6, 0.5); box(G42, 'paint_d', 1.0, 0.4, 0.03, 0, 0.62, 0.525, 0.01);
box(G42, 'green', 0.9, 0.012, 0.56, 0, 1.006, -0.3); box(G42, 'paper', 0.24, 0.012, 0.32, 0.1, 1.018, -0.3); box(G42, 'card', 0.34, 0.09, 0.26, 1.05, 1.045, 0.3); box(G42, 'card_d', 0.32, 0.05, 0.25, 1.04, 1.11, 0.31, 0, 0.03); box(G42, 'paper', 0.3, 0.03, 0.24, 1.06, 1.148, 0.3);
box(G42, 'dark', 0.24, 0.07, 0.2, -0.75, 1.035, -0.3, 0.02); path(G42, 'dark', [[-0.88, 1.09, -0.28], [-0.82, 1.12, -0.28], [-0.68, 1.12, -0.28], [-0.62, 1.09, -0.28]], 0.05, 0.05); box(G42, 'cream', 0.09, 0.012, 0.09, -0.75, 1.076, -0.35);
turned(G42, 'metal_brass', 'y', [-1.15, 1, 0.2], [[0, 0.1], [0.03, 0.08], [0.04, 0.015], [0.34, 0.015]], 10); prism(G42, 'green', [[0.08, 1.34], [0.32, 1.34], [0.27, 1.42], [0.13, 1.42]], -1.35, -0.95, 0.01); box(G42, 'glow_opal', 0.36, 0.012, 0.18, -1.15, 1.337, 0.2);
turned(G42, 'cream', 'y', [0.62, 1, -0.42], [[0, 0.04], [0.1, 0.045]], 8);
const G43 = 'lm_precinct_lamp'; // a blue globe on its pillar, 2.1 high
box(G43, 'stone_d', 0.65, 0.16, 0.65, 0, 0.08, 0, 0.02); K.loft(G43, 'stone', [[0.16, 0.27], [1.2, 0.22]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]), 0.03); box(G43, 'stone_d', 0.56, 0.12, 0.56, 0, 1.26, 0, 0.03);
turned(G43, 'metal_dark', 'y', [0, 1.32, 0], [[0, 0.16], [0.05, 0.14], [0.08, 0.09], [0.14, 0.17], [0.17, 0.17]], 12); turned(G43, 'metal_dark', 'y', [0, 2.02, 0], [[0, 0.16], [0.04, 0.12], [0.1, 0.03], [0.16, 0.01]], 12);
const G44 = 'lm_badge'; // the force's star, 1.2 across, for a wall or laid in a floor
{ const star = (r0, r1, z) => [...Array(10).keys()].map((i) => { const a = Math.PI / 2 + i / 10 * TAU, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, 0.6 + Math.sin(a) * r, z]; });
  turned(G44, 'paint_d', 'z', [0, 0.6, 0], [[0, 0.6], [0.02, 0.6]], 24); turned(G44, 'metal_brass', 'z', [0, 0.6, 0.02], [[0, 0.56], [0.012, 0.54], [0.012, 0.49], [0, 0.48]], 24);
  K.loft(G44, 'metal_brass', [star(0.45, 0.2, 0.018), star(0.45, 0.2, 0.034), star(0.1, 0.06, 0.06)]); turned(G44, 'paint', 'z', [0, 0.6, 0.05], [[0, 0.13], [0.018, 0.12]], 14); }

/* ---------------- hangars ---------------- */
const G45 = 'lm_tool_chest'; // 1.4 x 1.3 x 0.7
for (const x of [-0.58, 0.58]) for (const z of [-0.24, 0.24]) turned(G45, 'rubber', 'x', [x - 0.03, 0.08, z], [[0, 0.08], [0.06, 0.08]], 10);
box(G45, 'paint', 1.36, 0.7, 0.64, 0, 0.5, -0.01, 0.02); box(G45, 'paint', 1.22, 0.36, 0.52, 0, 1.05, -0.04, 0.02); box(G45, 'dark', 1.38, 0.03, 0.66, 0, 0.865, -0.01); box(G45, 'paint_d', 1.24, 0.06, 0.54, 0, 1.26, -0.04, 0.02);
each(3, (i) => { box(G45, 'paint_d', 1.24, 0.2, 0.025, 0, 0.27 + i * 0.22, 0.32, 0.01); pull(G45, 'metal_steel', 0, 0.31 + i * 0.22, 0.33, 0.7); }); each(3, (i) => { box(G45, 'paint_d', 1.1, 0.09, 0.025, 0, 0.935 + i * 0.1, 0.23, 0.008); pull(G45, 'metal_steel', 0, 0.95 + i * 0.1, 0.24, 0.5); }); path(G45, 'metal_steel', [[0.68, 0.7, 0.25], [0.76, 0.75, 0.25], [0.76, 0.75, -0.27], [0.68, 0.7, -0.27]], 0.03);
const G46 = 'lm_drums'; // three drums on a pallet, 2.2 x 1.4
each(5, (i) => box(G46, 'wood_l', 2.2, 0.03, 0.22, 0, 0.135, -0.58 + i * 0.29)); for (const x of [-1, 0, 1]) box(G46, 'wood', 0.12, 0.11, 1.38, x, 0.06, 0);
for (const [x, z, m] of [[-0.68, -0.12, 'paint'], [0.02, 0.2, 'red'], [0.7, -0.14, 'paint']]) { turned(G46, m, 'y', [x, 0.15, z], [[0, 0.3], [0.02, 0.32], [0.3, 0.32], [0.32, 0.345], [0.35, 0.32], [0.62, 0.32], [0.64, 0.345], [0.67, 0.32], [0.93, 0.32], [0.95, 0.335], [0.95, 0.3], [0.92, 0.29]], 14); turned(G46, 'metal_steel', 'y', [x + 0.17, 1.07, z], [[0, 0.045], [0.04, 0.045]], 8); box(G46, 'cream', 0.26, 0.2, 0.01, x, 0.64, z + 0.32, 0); }
path(G46, 'dark', [[0.19, 1.1, 0.2], [0.19, 1.3, 0.2], [0.32, 1.34, 0.26]], 0.05); box(G46, 'orange', 0.1, 0.06, 0.24, 0.19, 1.33, 0.2, 0.01);
const G47 = 'lm_tug'; // an aircraft tug, 2.4 long (x) and 1.6 wide; it points +x
box(G47, 'metal_paint', 2.3, 0.34, 1.3, 0, 0.5, 0, 0.05); K.loft(G47, 'metal_paint', [[0.62, 0.05, 1.12, 0.62], [0.96, 0.2, 1.06, 0.54]].map(([y, x0, x1, w]) => [[x0, y, -w], [x1, y, -w], [x1, y, w], [x0, y, w]]), 0.04); box(G47, 'dark', 2.36, 0.14, 1.34, 0, 0.36, 0, 0.02);
for (const x of [-0.75, 0.75]) for (const s of [-1, 1]) { turned(G47, 'rubber', 'z', [x, 0.3, s * 0.68 - 0.12], [[0, 0.26], [0.04, 0.3], [0.2, 0.3], [0.24, 0.26]], 14); turned(G47, 'cream', 'z', [x, 0.3, s * 0.68 - 0.13], [[0, 0.13], [0.26, 0.13]], 10); box(G47, 'metal_paint', 0.72, 0.06, 0.3, x, 0.66, s * 0.66, 0.02); }
box(G47, 'dark', 0.5, 0.13, 0.9, -0.45, 0.74, 0, 0.04); box(G47, 'dark', 0.13, 0.42, 0.9, -0.78, 0.96, 0, 0.04); rod(G47, 'metal_dark', [0.18, 0.75, 0], [-0.02, 1.05, 0], 0.04); { const at = (a) => [-0.03 + Math.sin(a) * 0.1, 1.07 + Math.sin(a) * 0.06, Math.cos(a) * 0.17]; each(10, (i) => rod(G47, 'dark', at(i / 10 * TAU), at((i + 1) / 10 * TAU), 0.03)); }
each(5, (i) => box(G47, 'dark', 0.02, 0.2, 0.09, 1.1, 0.79, -0.36 + i * 0.18)); for (const s of [-1, 1]) { turned(G47, 'glow_opal', 'x', [1.13, 0.55, s * 0.48], [[0, 0.08], [0.04, 0.07]], 10); box(G47, 'red', 0.03, 0.08, 0.14, -1.16, 0.55, s * 0.5); } box(G47, 'metal_dark', 0.2, 0.1, 0.16, -1.2, 0.42, 0, 0.02); turned(G47, 'glow_amber', 'y', [0.65, 0.97, -0.35], [[0, 0.07], [0.1, 0.06], [0.12, 0.03]], 8); each(3, (i) => box(G47, 'dark', 0.12, 0.345, 1.306, -0.25 + i * 0.26, 0.5, 0, 0.05));
const G48 = 'lm_tarp_load'; // 3 x 1.6 x 2, roped down on skids
for (const x of [-1.2, 0, 1.2]) box(G48, 'wood', 0.16, 0.12, 1.96, x, 0.06, 0); box(G48, 'wood_l', 2.96, 0.05, 1.94, 0, 0.145, 0);
{ const ring = (y, w, d, k) => [...Array(20).keys()].map((i) => { const a = (i + 0.5) / 20 * TAU, c = Math.cos(a), s = Math.sin(a), m = Math.max(Math.abs(c), Math.abs(s)), q = 1 - (i % 2) * k; return [c / m * w * q, y + (i % 3 ? 0 : 0.02), s / m * d * q]; }); K.loft(G48, 'tarp', [ring(0.2, 1.47, 0.97, 0.05), ring(0.75, 1.4, 0.92, 0.03), ring(1.3, 1.36, 0.88, 0.02), ring(1.5, 1.05, 0.65, 0.02), ring(1.6, 0.45, 0.25, 0)]); }
for (const x of [-0.75, 0.75]) path(G48, 'cream', [[x, 0.17, 0.99], [x, 1.3, 0.92], [x, 1.53, 0.66], [x, 1.57, 0], [x, 1.53, -0.66], [x, 1.3, -0.92], [x, 0.17, -0.99]], 0.045, 0.045); path(G48, 'cream', [[-1.49, 0.6, 0], [-1.4, 1.3, 0], [-1.05, 1.53, 0], [0, 1.63, 0], [1.05, 1.53, 0], [1.4, 1.3, 0], [1.49, 0.6, 0]], 0.045, 0.045); box(G48, 'yellow', 0.3, 0.2, 0.02, 0.2, 0.85, 0.955);
const G49 = 'lm_engine'; // a radial on a rolling stand, its shaft to +x
for (const s of [-1, 1]) { rod(G49, 'red', [-0.4, 0.12, s * 0.42], [0.4, 0.12, s * 0.42], 0.08); rod(G49, 'red', [-0.34, 0.12, s * 0.42], [-0.2, 1.1, s * 0.24], 0.07); for (const x of [-0.42, 0.42]) turned(G49, 'rubber', 'z', [x, 0.06, s * 0.42 - 0.025], [[0, 0.06], [0.05, 0.06]], 8); } rod(G49, 'red', [0.36, 0.12, -0.4], [0.36, 0.12, 0.4], 0.08); rod(G49, 'red', [-0.38, 0.12, -0.4], [-0.38, 0.12, 0.4], 0.08);
turned(G49, 'metal_dark', 'x', [-0.3, 1.3, 0], [[0, 0.2], [0.1, 0.27], [0.45, 0.27], [0.55, 0.18], [0.68, 0.1], [0.86, 0.05]], 12); each(7, (i) => { const a = i / 7 * TAU + 0.45, p = (r, x = 0) => [x, 1.3 + Math.cos(a) * r, Math.sin(a) * r]; rod(G49, 'metal_steel', p(0.24), p(0.5), 0.2, 0.2, [1, 0, 0], 0.03); each(3, (k) => rod(G49, 'metal_dark', p(0.3 + k * 0.07), p(0.325 + k * 0.07), 0.24, 0.24, [1, 0, 0])); rod(G49, 'cream', p(0.49), p(0.58), 0.18, 0.14, [1, 0, 0], 0.03); rod(G49, 'metal_brass', p(0.2, 0.17), p(0.52, 0.12), 0.025); });
const G50 = 'lm_bowser'; // the airfield's fuel truck: 1 unit = 1 m, 4.6 long (x), 2 wide, nose to +x
box(G50, 'dark', 4.6, 0.22, 1.5, 0, 0.55, 0, 0.02); for (const x of [-1.25, 1.4]) for (const s of [-1, 1]) { turned(G50, 'rubber', 'z', [x, 0.4, s * 0.84 - 0.15], [[0, 0.35], [0.04, 0.4], [0.26, 0.4], [0.3, 0.35]], 16); turned(G50, 'cream', 'z', [x, 0.4, s * 0.84 - 0.16], [[0, 0.2], [0.32, 0.2]], 10); }
K.loft(G50, 'paint', [-1, 1].map((s) => [[0.85, 0.6], [2.3, 0.6], [2.32, 1.18], [2.2, 1.28], [1.95, 2.02], [1.8, 2.12], [0.95, 2.12], [0.85, 2.02]].map(([x, y]) => [x, y, s * 0.96])), 0.05);
{ const q = (x, y) => [x, y]; const [a, b] = [q(2.2, 1.34), q(1.985, 1.98)]; sheet(G50, 'dark', [[a[0] + 0.02, a[1], -0.8], [a[0] + 0.02, a[1], 0.8], [b[0] + 0.02, b[1], 0.76], [b[0] + 0.02, b[1], -0.76]], [[0, 1, 2, 3]], () => [1, 0.3, 0]); }
for (const s of [-1, 1]) { sheet(G50, 'dark', [[1.02, 1.36, s * 0.975], [2.06, 1.36, s * 0.975], [1.86, 1.94, s * 0.975], [1.02, 1.94, s * 0.975]], [[0, 1, 2, 3]], () => [0, 0, s]); box(G50, 'dark', 0.1, 0.03, 0.02, 1.2, 1.22, s * 0.975); box(G50, 'dark', 0.06, 0.24, 0.16, 2.02, 1.6, s * 1.06, 0.02); box(G50, 'paint_d', 0.94, 0.12, 0.2, 1.4, 0.86, s * 0.94, 0.03); turned(G50, 'glow_opal', 'x', [2.29, 0.92, s * 0.68], [[0, 0.11], [0.05, 0.1]], 12); box(G50, 'red', 0.03, 0.12, 0.2, -2.31, 0.62, s * 0.55); }
box(G50, 'cream', 0.1, 0.16, 1.9, 2.36, 0.52, 0, 0.03); each(4, (i) => box(G50, 'dark', 0.02, 0.04, 0.9, 2.325, 0.8 + i * 0.09, 0)); turned(G50, 'glow_amber', 'y', [1.4, 2.12, 0], [[0, 0.09], [0.12, 0.07], [0.15, 0.03]], 8);
turned(G50, 'metal_steel', 'x', [-2.2, 1.42, 0], [[0, 0.6], [0.1, 0.78], [0.18, 0.82], [2.72, 0.82], [2.8, 0.78], [2.9, 0.6]], 18); for (const x of [-1.7, -0.75, 0.2]) turned(G50, 'paint', 'x', [x - 0.05, 1.42, 0], [[0, 0.835], [0.1, 0.835]], 18); turned(G50, 'metal_dark', 'y', [-0.3, 2.22, 0], [[0, 0.22], [0.08, 0.22], [0.1, 0.16]], 12); for (const x of [-1.6, 0.1]) for (const s of [-1, 1]) box(G50, 'dark', 0.2, 0.3, 0.1, x, 0.72, s * 0.52);
wheel(G50, 'rubber', -1.9, 0.95, 0.92, 0.22, 0.07, 12, 0); box(G50, 'paint', 0.62, 0.5, 0.2, -1.9, 0.92, 0.78, 0.02); each(4, (i) => { box(G50, 'dark', 0.03, 0.03, 0.4, -2.27, 0.95 + i * 0.3, -0.1); }); for (const z of [-0.3, 0.1]) rod(G50, 'dark', [-2.27, 0.7, z], [-2.27, 2.1, z], 0.035);

/* ---------------- Al's ---------------- */
const G51 = 'lm_parts_bin'; // a drawer box of valves and fuses, 0.36 wide, front to +z
box(G51, 'paint', 0.38, 0.26, 0.26, 0, 0.13, 0, 0.012); box(G51, 'paint_d', 0.39, 0.04, 0.27, 0, 0.24, 0); box(G51, 'paper', 0.2, 0.09, 0.008, 0, 0.14, 0.133); box(G51, 'red', 0.2, 0.022, 0.01, 0, 0.165, 0.134); box(G51, 'dark', 0.09, 0.02, 0.02, 0, 0.06, 0.135);
const G52 = 'lm_tv'; // a table set, 0.8 x 0.62 x 0.5
box(G52, 'wood', 0.8, 0.52, 0.42, 0, 0.33, 0.02, 0.025); for (const s of [-1, 1]) for (const z of [-0.14, 0.16]) rod(G52, 'wood_d', [s * 0.3, 0.09, z], [s * 0.34, 0, z * 1.15], 0.035); K.loft(G52, 'dark', [[-0.19, 0.32, 0.2], [-0.32, 0.18, 0.12]].map(([z, w, h]) => [[-w, 0.33 - h, z], [w, 0.33 - h, z], [w, 0.33 + h, z], [-w, 0.33 + h, z]]));
box(G52, 'cream', 0.54, 0.43, 0.02, -0.09, 0.335, 0.235, 0.02); box(G52, 'screen_off', 0.45, 0.34, 0.03, -0.09, 0.335, 0.24, 0.03); box(G52, 'metal_steel', 0.17, 0.43, 0.02, 0.28, 0.335, 0.235); for (const y of [0.48, 0.37]) disc(G52, 'dark', 0.28, y, 0.24, 0.045, 0.04, 10); each(4, (i) => box(G52, 'dark', 0.12, 0.012, 0.008, 0.28, 0.27 - i * 0.03, 0.247)); rod(G52, 'metal_steel', [0.02, 0.59, -0.05], [-0.22, 0.95, -0.08], 0.012); rod(G52, 'metal_steel', [0.02, 0.59, -0.05], [0.22, 0.92, -0.08], 0.012);
const G53 = 'lm_boombox'; // 0.8 x 0.36 x 0.26
box(G53, 'paint', 0.8, 0.34, 0.24, 0, 0.18, 0, 0.025); box(G53, 'metal_steel', 0.74, 0.055, 0.02, 0, 0.3, 0.118); each(5, (i) => box(G53, 'dark', 0.045, 0.02, 0.03, -0.12 + i * 0.06, 0.355, 0.06)); for (const s of [-1, 1]) { turned(G53, 'metal_steel', 'z', [s * 0.25, 0.15, 0.115], [[0, 0.125], [0.02, 0.12], [0.02, 0.1]], 14); turned(G53, 'dark', 'z', [s * 0.25, 0.15, 0.12], [[0, 0.1], [0.012, 0.095], [0.005, 0.045], [0.022, 0.03]], 12); }
box(G53, 'dark', 0.19, 0.14, 0.02, 0, 0.16, 0.12, 0.008); box(G53, 'glow_amber', 0.11, 0.03, 0.006, 0, 0.3, 0.131); path(G53, 'metal_steel', [[-0.34, 0.34, -0.03], [-0.32, 0.46, -0.03], [0.32, 0.46, -0.03], [0.34, 0.34, -0.03]], 0.025);
const G54 = 'lm_fur_coat'; // on its hanger: y = 0 is the rail, the coat hangs below; seen from the side (x)
{ const ring = (y, w, d) => [...Array(12).keys()].map((i) => { const a = i / 12 * TAU, k = i % 2 ? 0.9 : 1.04; return [Math.cos(a) * w * k, y, Math.sin(a) * d * k]; }); K.loft(G54, 'fur', [ring(-1.16, 0.12, 0.33), ring(-0.75, 0.13, 0.28), ring(-0.4, 0.12, 0.25), ring(-0.22, 0.1, 0.22), ring(-0.15, 0.06, 0.1)]); for (const s of [-1, 1]) K.loft(G54, 'fur_d', [[-0.92, 0.38, 0.075], [-0.55, 0.34, 0.08], [-0.24, 0.2, 0.06]].map(([y, z, r]) => [...Array(8).keys()].map((i) => [Math.cos(i / 8 * TAU) * r, y, s * z + Math.sin(i / 8 * TAU) * r * 0.9]))); K.loft(G54, 'fur_d', [ring(-0.3, 0.13, 0.17), ring(-0.2, 0.14, 0.18), ring(-0.12, 0.08, 0.11)]); }
rod(G54, 'metal_steel', [0, -0.15, 0], [0, 0.02, 0], 0.018); box(G54, 'paper', 0.012, 0.12, 0.08, 0.14, -0.8, 0.2);
const G55 = 'lm_crate'; // 1.8 x 1.5 x 1.7, planked, front to +z
box(G55, 'card_d', 1.7, 1.4, 1.6, 0, 0.75, 0); for (const s of [-1, 1]) { each(5, (i) => { box(G55, i % 2 ? 'card' : 'wood_l', 1.72, 0.25, 0.03, 0, 0.17 + i * 0.285, s * 0.81); box(G55, i % 2 ? 'card' : 'wood_l', 0.03, 0.25, 1.62, s * 0.86, 0.17 + i * 0.285, 0); }); for (const x of [-0.8, 0.8]) box(G55, 'wood_l', 0.17, 1.5, 0.05, x, 0.75, s * 0.845, 0.01); for (const z of [-0.74, 0.74]) box(G55, 'wood_l', 0.05, 1.5, 0.15, s * 0.895, 0.75, z, 0.01); rod(G55, 'wood_l', [-0.7, 0.15, s * 0.84], [0.7, 1.35, s * 0.84], 0.14, 0.03, [0, 1, 0]); }
each(6, (i) => box(G55, i % 2 ? 'card' : 'wood_l', 1.76, 0.04, 0.26, 0, 1.47, -0.68 + i * 0.272)); box(G55, 'metal_dark', 1.82, 0.05, 0.06, 0, 1.475, 0.5); box(G55, 'metal_dark', 1.82, 0.05, 0.06, 0, 1.475, -0.5);

/* ---------------- cars and wrecks standing in the hideouts' yards ---------------- */
// 4.6 long (x, nose to +x), 1.9 wide, 1.4 high. The paintwork is its own model, so the game can lift it at night.
const G56 = 'lm_yard_car_paint', G57 = 'lm_yard_car_trim';
{ const side = [[-2.28, 0.34], [-1.8, 0.3], [1.85, 0.3], [2.26, 0.36], [2.3, 0.62], [2.2, 0.8], [0.95, 0.88], [-1.55, 0.9], [-2.24, 0.86], [-2.3, 0.6]];
  K.loft(G56, 'paint', [[-0.93, 0.95], [-0.88, 1], [0.88, 1], [0.93, 0.95]].map(([z, k]) => side.map(([x, y]) => [x * (k < 1 ? 0.99 : 1), 0.6 + (y - 0.6) * k, z])));
  K.loft(G57, 'dark', [[0.86, 0.98, -1.62, 0.95, 0.86], [1.34, 0.78, -1.2, 0.36, 0.7]].map(([y, , x0, x1, w]) => [[x0, y, -w], [x1, y, -w], [x1, y, w], [x0, y, w]]));
  K.loft(G56, 'paint', [[1.33, -1.24, 0.4, 0.73], [1.4, -1.12, 0.26, 0.64]].map(([y, x0, x1, w]) => [[x0, y, -w], [x1, y, -w], [x1, y, w], [x0, y, w]]));
  for (const s of [-1, 1]) {
    for (const [a, b] of [[[0.97, 0.87, 0.86], [0.38, 1.35, 0.7]], [[-0.3, 0.87, 0.875], [-0.36, 1.35, 0.715]], [[-1.63, 0.87, 0.86], [-1.21, 1.35, 0.7]]]) rod(G56, 'paint', [a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], 0.09, 0.06, [1, 0, 0]);
    for (const x of [-1.45, 1.42]) { turned(G57, 'rubber', 'z', [x, 0.34, s * 0.84 - 0.11], [[0, 0.3], [0.03, 0.34], [0.19, 0.34], [0.22, 0.3]], 14); turned(G57, 'light', 'z', [x, 0.34, s * 0.84 + (s > 0 ? 0.1 : -0.125)], [[0, 0.2], [0.025, 0.17]], 10); box(G56, 'paint', 0.86, 0.06, 0.05, x, 0.72, s * 0.94, 0.02); }
    box(G57, 'light', 3.6, 0.045, 0.03, 0, 0.56, s * 0.935); for (const x of [0.92, -0.33, -1.2]) box(G57, 'dark', 0.018, 0.4, 0.01, x, 0.66, s * 0.932); for (const x of [-0.12, -1.0]) box(G57, 'light', 0.17, 0.035, 0.03, x, 0.77, s * 0.94); box(G57, 'dark', 0.09, 0.11, 0.17, 0.72, 0.95, s * 0.95, 0.02);
  }
  for (const s of [-1, 1]) { box(G57, 'light', 0.13, 0.13, 1.84, s * 2.32, 0.42, 0, 0.03); box(G57, 'dark', 0.05, 0.04, 1.86, s * 2.38, 0.42, 0); box(G57, 'cream', 0.02, 0.1, 0.34, s * 2.395, 0.5, 0); }
  box(G57, 'dark', 0.04, 0.16, 0.95, 2.29, 0.64, 0); each(3, (i) => box(G57, 'light', 0.02, 0.018, 0.93, 2.315, 0.595 + i * 0.045, 0)); for (const z of [-0.45, 0.45]) box(G57, 'dark', 1.05, 0.012, 0.025, 1.6, 0.852, z, 0, 0); }

/* ---------------- the holding cells ---------------- */
const G58 = 'lm_vent'; // a louvred air grille
box(G58, 'metal_steel', 0.96, 0.56, 0.03, 0, 0.28, 0.015, 0.008); box(G58, 'dark', 0.84, 0.44, 0.01, 0, 0.28, 0.033); each(7, (i) => box(G58, 'metal_steel', 0.84, 0.035, 0.03, 0, 0.095 + i * 0.062, 0.045, 0.004));
for (const x of [-0.45, 0.45]) for (const y of [0.03, 0.53]) disc(G58, 'metal_dark', x, y, 0.03, 0.014, 0.01, 6);
const G59 = 'lm_cell_mirror'; // polished steel, screwed to the wall over the basin
box(G59, 'metal_dark', 0.5, 0.62, 0.03, 0, 0.42, 0.015, 0.012); box(G59, 'light', 0.42, 0.54, 0.012, 0, 0.42, 0.034, 0.005); box(G59, 'metal_steel', 0.5, 0.025, 0.16, 0, 0.05, 0.08, 0.008);
for (const x of [-0.18, 0.18]) box(G59, 'metal_dark', 0.02, 0.08, 0.1, x, 0.005, 0.05); turned(G59, 'cream', 'y', [0.12, 0.0625, 0.08], [[0, 0.032], [0.1, 0.036]], 8); box(G59, 'green', 0.09, 0.03, 0.05, -0.1, 0.078, 0.08, 0.008);
const G60 = 'lm_payphone'; // a public phone on its steel backboard, with a book on the shelf
box(G60, 'metal_steel', 0.62, 1.0, 0.03, 0, 0.5, 0.015, 0.012); for (const s of [-1, 1]) box(G60, 'blue', 0.03, 0.86, 0.32, s * 0.31, 0.55, 0.16, 0.012); box(G60, 'blue', 0.65, 0.16, 0.34, 0, 1.0, 0.17, 0.02); box(G60, 'cream', 0.44, 0.08, 0.01, 0, 1.0, 0.345);
box(G60, 'dark', 0.36, 0.54, 0.14, 0.06, 0.62, 0.1, 0.03); box(G60, 'metal_steel', 0.32, 0.24, 0.02, 0.06, 0.74, 0.178, 0.006); box(G60, 'metal_steel', 0.32, 0.2, 0.02, 0.06, 0.47, 0.178, 0.006);
for (let i = 0; i < 12; i++) box(G60, 'cream', 0.036, 0.03, 0.014, 0.06 + ((i % 3) - 1) * 0.055, 0.81 - Math.floor(i / 3) * 0.045, 0.194, 0.004);
box(G60, 'dark', 0.06, 0.014, 0.008, 0.16, 0.83, 0.19); box(G60, 'dark', 0.12, 0.07, 0.012, 0.13, 0.43, 0.19); disc(G60, 'metal_brass', -0.03, 0.47, 0.188, 0.02, 0.012, 8);
box(G60, 'rubber', 0.055, 0.24, 0.05, -0.2, 0.66, 0.15, 0.018); for (const y of [0.55, 0.77]) box(G60, 'rubber', 0.07, 0.07, 0.08, -0.2, y, 0.16, 0.02); box(G60, 'metal_dark', 0.05, 0.1, 0.1, -0.2, 0.71, 0.08, 0.01);
path(G60, 'metal_steel', [[-0.2, 0.52, 0.15], [-0.19, 0.4, 0.18], [-0.1, 0.33, 0.18], [0.0, 0.36, 0.14]], 0.02);
box(G60, 'metal_dark', 0.6, 0.03, 0.3, 0, 0.14, 0.16, 0.008); box(G60, 'yellow', 0.24, 0.06, 0.19, 0.12, 0.185, 0.17, 0.01); box(G60, 'paper', 0.225, 0.045, 0.01, 0.12, 0.185, 0.262);

await ba.asset.export(await finish(params.out));

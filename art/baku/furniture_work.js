// Office, bank, shop and workshop furniture for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session furniture_work script --params '{"out":"<abs path>/src/assets/models/art/furniture_work.glb"}' art/baku/furniture_work.js
// Each group is one model on its own origin: base on y = 0, front to +z. furnitureArtWork.ts puts them together, stretching
// the plain parts to a piece's length. `wood*`, `metal_trim`, `top`, `body*`, `door*` are recoloured to suit the room.
import { kit } from './kit.js';
await ba.session.reset({});
const K = kit({
  wood: 0x7a4a2b, wood_dark: 0x54311c, wood_light: 0x94613c, metal_trim: 0xb08a4a, top: 0xe6ddc8,
  body: 0x8f989a, body_dark: 0x6d777b, door: 0x7f949d,
  metal_steel: 0x98a1a3, metal_dark: 0x565e63, black: 0x1f2224, grey: 0x5a6165, soot: 0x34373a,
  cream: 0xe7dfca, cream_dark: 0xc6bba0, cream_line: 0x8d8572, paper: 0xf6f1e2, ink: 0x545a62,
  green: 0x3f6a4c, green_dark: 0x2c4a36, red: 0xb8402f, red_dark: 0x842c22, orange: 0xd9803a, mustard: 0xd8a63c, teal: 0x2f7f8c, teal_dark: 0x225f6a, blue: 0x3f6f9c, blue_light: 0xa9cbe6, plum: 0x7a4a6c, brown: 0x7a5638,
  plank_a: 0xb38d58, plank_b: 0xa47d4b, plank_c: 0xc09b66, batten: 0x86602f, gap: 0x4a3420,
  lathe: 0x4f7a6a, lathe_dark: 0x3a5c50, lathe_light: 0x668f7e, press: 0x3f5f6c, press_dark: 0x2d4650, press_light: 0x587c8a,
  white: 0xdfe3e2, white_dark: 0xb4bcbd,
  paint: 0x3f6f9c, paint_dark: 0x30557a, trim: 0xc9ccc8, cloth_a: 0xb8402f, cloth_a_lo: 0x97332a, cloth_b: 0xe7dfca, cloth_b_lo: 0xc9bfa6, stock_a: 0xb8332a, stock_b: 0xe3b13a, stock_c: 0x2f6f78, glass_pane: 0xbfe0e6,
  glow_screen: 0x1f8a7c, glow_text: 0xa4f7e0, glow_amber: 0xffc45a, glow_red: 0xff5a48, glow_lamp: 0xfff1d2,
});
const { finish } = K;
const range = (n) => [...Array(n).keys()];

// every piece drawn inside place() is moved together, so small things can be reused at any spot and angle
let made = [];
const keep = (f) => (...a) => { const o = f(...a); if (o) made.push(o); return o; };
const mesh = keep(K.mesh), sheet = keep(K.sheet), loft = keep(K.loft);
const box = keep(K.box), prism = keep(K.prism), turned = keep(K.turned), rod = keep(K.rod);
function place(fn, x, y, z, yaw = 0, pitch = 0) {
  const outer = made; made = [];
  fn();
  const [c, s, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  for (const o of made) for (const v of o.data.vertices) {
    const [gx, gy, gz] = [v.co[0], v.co[2], -v.co[1]];
    const py = gy * cp - gz * sp, pz = gy * sp + gz * cp;
    v.co = [gx * c + pz * s + x, -(-gx * s + pz * c + z), py + y];
  }
  outer.push(...made); made = outer;
}
const quads = (g, mat, list, dir) => sheet(g, mat, list.flat(), list.map((_, i) => range(4).map((k) => i * 4 + k)), () => dir);
/** Flat paint on a face: rectangles [x0, y0, x1, y1] at depth z, [z0, y0, z1, y1] at side x, [x0, z0, x1, z1] at height y */
const onZ = (g, mat, z, rects, dir = 1) => quads(g, mat, rects.map(([a, b, c, d]) => [[a, b, z], [c, b, z], [c, d, z], [a, d, z]]), [0, 0, dir]);
const onX = (g, mat, x, rects, dir = 1) => quads(g, mat, rects.map(([a, b, c, d]) => [[x, b, a], [x, b, c], [x, d, c], [x, d, a]]), [dir, 0, 0]);
const onY = (g, mat, y, rects) => quads(g, mat, rects.map(([a, b, c, d]) => [[a, y, b], [c, y, b], [c, y, d], [a, y, d]]), [0, 1, 0]);
/** An (x, y) outline pushed from z0 to z1 */
const slab = (g, mat, outline, z0, z1, bevel = 0) => loft(g, mat, [z0, z1].map((z) => outline.map(([x, y]) => [x, y, z])), bevel);
const rows = (n, step, f) => range(n).forEach((i) => f((i - (n - 1) / 2) * step, i));
const both = (f) => [-1, 1].forEach(f);

/* ---------------- things that stand on desks ---------------- */
function crt(g, x, y, z, yaw = 0) {
  place(() => {
    box(g, 'cream_dark', 0.28, 0.04, 0.26, 0, 0.02, -0.02);
    const ring = (zz, w, y0, y1) => [[-w, y0, zz], [w, y0, zz], [w, y1, zz], [-w, y1, zz]];
    loft(g, 'cream', [ring(0.2, 0.23, 0.04, 0.42), ring(0.05, 0.235, 0.035, 0.425), ring(-0.2, 0.16, 0.08, 0.35)], 0.014);
    onZ(g, 'soot', 0.206, [[-0.195, 0.095, 0.195, 0.395]]);
    const [a, b, c] = [0.17, 0.125, 0.025];
    sheet(g, 'glow_screen', [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]].map(([u, v]) => [u, v + 0.245, 0.212]), [range(8)], () => [0, 0, 1]);
    onZ(g, 'glow_text', 0.217, [[-0.14, 0.325, 0.02, 0.34], [-0.14, 0.292, 0.1, 0.307], [-0.1, 0.259, 0.07, 0.274], [-0.1, 0.226, 0.13, 0.241], [-0.14, 0.16, -0.09, 0.178]]);
    onZ(g, 'teal', 0.206, [[-0.195, 0.062, -0.09, 0.076]]);
    onZ(g, 'glow_amber', 0.206, [[0.165, 0.06, 0.185, 0.078]]);
    both((s) => onX(g, 'cream_line', s * 0.2365, range(4).map((i) => [0.06 + i * 0.032, 0.25, 0.076 + i * 0.032, 0.37]), s));
    onZ(g, 'cream_line', -0.206, range(4).map((i) => [-0.11, 0.21 + i * 0.03, 0.11, 0.224 + i * 0.03]), -1);
    box(g, 'black', 0.08, 0.05, 0.03, 0.05, 0.13, -0.215);
  }, x, y, z, yaw);
}
function keyboard(g, x, y, z, yaw = 0) {
  place(() => {
    prism(g, 'cream', [[-0.09, 0], [0.09, 0], [0.09, 0.018], [-0.09, 0.05]], -0.235, 0.235);
    for (const [zz, w, xx, m] of [[-0.055, 0.3, -0.06, 'soot'], [-0.018, 0.3, -0.06, 'soot'], [0.019, 0.3, -0.06, 'soot'], [0.056, 0.17, -0.06, 'cream_dark'], [-0.018, 0.09, 0.165, 'teal']])
      box(g, m, w, 0.012, m === 'teal' ? 0.105 : 0.029, xx, 0.039 - (zz + 0.018) * 0.178, zz, 0, 0.176);
  }, x, y, z, yaw);
}
function typewriter(g, x, y, z, yaw, mat, dark) {
  place(() => {
    prism(g, mat, [[-0.17, 0.015], [0.2, 0.015], [0.2, 0.05], [0.04, 0.1], [0, 0.155], [-0.17, 0.155]], -0.19, 0.19);
    box(g, dark, 0.34, 0.02, 0.32, 0, 0.01, 0.01);
    range(4).forEach((i) => box(g, i === 3 ? 'cream' : 'black', i === 3 ? 0.16 : 0.28, 0.016, 0.024, 0, 0.069 + 0.009 - (i - 1.2) * 0.012, 0.075 + i * 0.034, 0, 0.3));
    turned(g, 'black', 'x', [-0.22, 0.175, -0.09], [[0, 0.03], [0.44, 0.03]], 6);
    both((s) => box(g, 'cream_dark', 0.025, 0.05, 0.05, s * 0.215, 0.175, -0.09));
    rod(g, 'metal_steel', [-0.2, 0.19, -0.08], [-0.25, 0.23, 0.02], 0.014);
    box(g, 'paper', 0.24, 0.2, 0.006, 0, 0.275, -0.115, 0, -0.22);
    place(() => onZ(g, 'ink', 0, range(4).map((i) => [-0.09, 0.05 + i * 0.032, i ? 0.09 : 0.02, 0.061 + i * 0.032])), 0, 0.175, -0.088, 0, -0.22);
  }, x, y, z, yaw);
}
function phone(g, x, y, z, yaw, mat, dark) {
  place(() => {
    prism(g, mat, [[-0.1, 0], [0.11, 0], [0.11, 0.025], [-0.02, 0.085], [-0.1, 0.085]], -0.095, 0.095);
    place(() => { turned(g, 'cream', 'y', [0, 0, 0], [[0, 0.052], [0.012, 0.05]], 8); turned(g, dark, 'y', [0, 0.012, 0], [[0, 0.024], [0.008, 0.02]], 6); }, 0, 0.057, 0.045, 0, 0.43);
    box(g, mat, 0.2, 0.03, 0.036, 0, 0.128, -0.055);
    both((s) => box(g, dark, 0.055, 0.04, 0.056, s * 0.085, 0.105, -0.055));
  }, x, y, z, yaw);
}
function bankersLamp(g, x, y, z, yaw = 0) {
  place(() => {
    turned(g, 'metal_trim', 'y', [0, 0, 0], [[0, 0.085], [0.015, 0.085], [0.03, 0.03]], 8);
    turned(g, 'metal_trim', 'y', [0, 0.03, 0], [[0, 0.013], [0.3, 0.013]], 6);
    prism(g, 'green', [[-0.085, 0.315], [0.085, 0.315], [0.07, 0.37], [0.03, 0.405], [-0.03, 0.405], [-0.07, 0.37]], -0.165, 0.165);
    box(g, 'metal_trim', 0.342, 0.014, 0.182, 0, 0.317, 0);
    box(g, 'glow_lamp', 0.3, 0.014, 0.13, 0, 0.306, 0);
  }, x, y, z, yaw);
}
const papers = (g, x, y, z, yaw) => place(() => {
  box(g, 'paper', 0.21, 0.012, 0.29, 0, 0.006, 0);
  onY(g, 'ink', 0.0165, range(5).map((i) => [-0.075, -0.11 + i * 0.036, i % 3 ? 0.075 : 0.02, -0.1 + i * 0.036]));
}, x, y, z, yaw);
function mug(g, mat, x, y, z, yaw = 0) {
  place(() => { turned(g, mat, 'y', [0, 0, 0], [[0, 0.036], [0.085, 0.04]], 7); onY(g, 'gap', 0.09, [[-0.024, -0.024, 0.024, 0.024]]); box(g, mat, 0.03, 0.045, 0.014, 0.05, 0.045, 0); }, x, y, z, yaw);
}
function trays(g, x, y, z, yaw = 0) {
  place(() => {
    for (const h of [0, 0.1]) {
      box(g, 'wood_dark', 0.27, 0.014, 0.34, 0, h + 0.012, 0);
      both((s) => box(g, 'wood_dark', 0.014, 0.05, 0.34, s * 0.128, h + 0.035, 0));
      box(g, 'paper', 0.21, 0.026, 0.29, 0.005, h + 0.032, 0.01);
    }
    both((s) => box(g, 'metal_trim', 0.012, 0.07, 0.3, s * 0.128, 0.07, 0));
  }, x, y, z, yaw);
}
const blotter = (g, y, z = 0) => {
  box(g, 'green', 0.72, 0.01, 0.46, 0, y + 0.005, z);
  onY(g, 'green_dark', y + 0.0145, [[-0.36, z - 0.23, -0.29, z + 0.23], [0.29, z - 0.23, 0.36, z + 0.23]]);
};
const books = (g, x, y, z, yaw, mats) => place(() => mats.forEach((m, i) => box(g, m, 0.2 - (i % 2) * 0.02, 0.036, 0.27 - i * 0.015, (i % 2) * 0.012, 0.018 + i * 0.036, 0)), x, y, z, yaw);

/* ---------------- desk: two pedestals, a top and kneehole that stretch, and one set of things on it ---------------- */
// chairs stand on either side of these in the game, so there are drawers on both faces
box('desk_pedestal', 'wood_dark', 0.44, 0.07, 0.8, 0, 0.035, 0);
box('desk_pedestal', 'wood', 0.48, 0.665, 0.86, 0, 0.4025, 0, 0.014);
both((s) => {
  for (const [y, h] of [[0.62, 0.15], [0.445, 0.15], [0.22, 0.26]]) {
    box('desk_pedestal', 'wood_light', 0.41, h, 0.018, 0, y, s * 0.434);
    box('desk_pedestal', 'metal_trim', 0.13, 0.022, 0.026, 0, y + h * 0.14, s * 0.452);
  }
  onX('desk_pedestal', 'wood_dark', s * 0.2445, [[-0.36, 0.13, 0.36, 0.145], [-0.36, 0.665, 0.36, 0.68], [-0.36, 0.145, -0.345, 0.665], [0.345, 0.145, 0.36, 0.665]], s);
});
box('desk_top', 'wood', 1, 0.055, 1, 0, 0.7675, 0, 0.012);
box('desk_top', 'wood_dark', 0.94, 0.02, 0.93, 0, 0.732, 0);
box('desk_knee', 'wood', 1, 0.5, 0.03, 0, 0.47, 0);
both((s) => { box('desk_knee', 'wood_light', 1, 0.08, 0.02, 0, 0.685, s * 0.41); onZ('desk_knee', 'wood_dark', s * 0.0195, [[-0.4, 0.28, 0.4, 0.3], [-0.4, 0.62, 0.4, 0.64]], s); });

const DT = 0.795;
{ // typing pool
  const g = 'desk_set_type';
  blotter(g, DT);
  typewriter(g, 0.02, DT + 0.01, 0.02, Math.PI, 'teal', 'teal_dark');
  papers(g, -0.52, DT, -0.12, 0.2); papers(g, -0.54, DT + 0.012, -0.1, -0.12);
  phone(g, 0.68, DT, -0.05, Math.PI - 0.3, 'black', 'soot');
  bankersLamp(g, -0.72, DT, 0.22, 0.25);
  mug(g, 'orange', 0.5, DT, 0.22, 0.6);
}
{ // paperwork
  const g = 'desk_set_paper';
  blotter(g, DT);
  papers(g, -0.12, DT + 0.01, 0.02, 0.12); papers(g, 0.16, DT + 0.01, -0.02, -0.18);
  rod(g, 'red', [0.0, DT + 0.03, -0.12], [0.1, DT + 0.03, 0.06], 0.012);
  phone(g, 0.56, DT, 0.12, Math.PI + 0.25, 'cream', 'cream_line');
  trays(g, 0.78, DT, -0.18, 0.05);
  bankersLamp(g, -0.7, DT, 0.16, -0.2);
  books(g, -0.72, DT, -0.24, 0.3, ['red', 'mustard', 'teal']);
  mug(g, 'cream', -0.45, DT, -0.2);
}
{ // the reporter with the electric machine
  const g = 'desk_set_busy';
  typewriter(g, -0.42, DT, 0.02, Math.PI + 0.15, 'cream', 'cream_dark');
  papers(g, 0.08, DT, 0.04, -0.1); papers(g, 0.12, DT + 0.012, 0.0, 0.25); papers(g, 0.36, DT, -0.16, -0.35);
  phone(g, 0.62, DT, 0.14, Math.PI - 0.2, 'red', 'red_dark');
  bankersLamp(g, 0.8, DT, -0.22, -0.4);
  books(g, -0.82, DT, 0.16, 0.12, ['blue', 'cream_dark', 'red', 'green']);
  turned(g, 'metal_steel', 'y', [0.34, DT, 0.26], [[0, 0.036], [0.1, 0.036]], 8);
  for (const [x, z, m] of [[0.015, 0, 'mustard'], [-0.012, 0.01, 'red'], [0, -0.014, 'teal']]) rod(g, m, [0.34 + x, DT + 0.09, 0.26 + z], [0.34 + x * 2.4, DT + 0.19, 0.26 + z * 2.4], 0.01);
}
{ // a narrow writing desk against a bedroom wall
  const g = 'desk_set_home';
  blotter(g, DT, 0.06);
  papers(g, 0.02, DT + 0.01, 0.08, 0.15);
  bankersLamp(g, -0.46, DT, -0.24, 0.3);
  books(g, 0.48, DT, -0.24, -0.2, ['plum', 'mustard', 'blue']);
  mug(g, 'teal', 0.46, DT, 0.14);
}
{ // a table to meet round, with a sheet at each place
  const g = 'desk_set_meeting';
  for (const [x, z, a] of [[-0.8, 0.32, 0.1], [0.8, 0.34, -0.12], [-0.8, -0.32, Math.PI + 0.1], [0.8, -0.3, Math.PI - 0.15]]) papers(g, x, DT, z, a);
  phone(g, 0.02, DT, 0.0, 0.3, 'black', 'soot');
  mug(g, 'orange', -0.55, DT, 0.12); mug(g, 'cream', 0.52, DT, -0.1, 2);
  books(g, 0.38, DT, 0.3, 0.3, ['red', 'cream_dark', 'teal']);
  turned(g, 'green', 'y', [-0.28, DT, -0.1], [[0, 0.08], [0.025, 0.09]], 8);
}
// the far ends of a long desk: a tray of letters, and a fan
trays('desk_tray', 0, DT, 0);
turned('desk_fan', 'cream', 'y', [0, DT, 0], [[0, 0.09], [0.02, 0.09], [0.035, 0.03], [0.16, 0.018]], 10);
turned('desk_fan', 'cream_dark', 'z', [0, DT + 0.26, -0.09], [[0, 0.035], [0.08, 0.045]], 8);
range(4).forEach((i) => { const a = i * Math.PI / 2 + 0.4; rod('desk_fan', 'teal', [Math.cos(a) * 0.02, DT + 0.26 + Math.sin(a) * 0.02, 0.012], [Math.cos(a) * 0.115, DT + 0.26 + Math.sin(a) * 0.115, 0.02], 0.06, 0.006, [0.4, 0.4, 0.6]); });
range(10).forEach((i) => {
  const p = (k, r, z) => [Math.cos(k * Math.PI / 5) * r, DT + 0.26 + Math.sin(k * Math.PI / 5) * r, z];
  rod('desk_fan', 'metal_steel', p(i, 0.14, 0.02), p(i + 1, 0.14, 0.02), 0.012, 0.03, [0, 0, 1]);
  if (i % 2) rod('desk_fan', 'metal_steel', p(i, 0.02, 0.055), p(i, 0.14, 0.03), 0.006);
});

/* ---------------- terminal: a steel workstation and what is plugged in on it ---------------- */
{
  const g = 'terminal_desk';
  box(g, 'wood', 1.5, 0.045, 0.85, 0, 0.7475, 0, 0.01);
  box(g, 'soot', 1.503, 0.014, 0.853, 0, 0.7475, 0);
  box(g, 'metal_dark', 1.4, 0.05, 0.75, 0, 0.7, 0);
  // one side stands on a bank of drawers, the other on a splayed leg
  box(g, 'metal_steel', 0.4, 0.6, 0.7, 0.51, 0.375, 0, 0.012);
  box(g, 'soot', 0.36, 0.075, 0.64, 0.51, 0.0375, 0);
  both((s) => {
    for (const [y, h] of [[0.6, 0.12], [0.45, 0.14], [0.22, 0.26]]) { box(g, 'cream_dark', 0.35, h, 0.014, 0.51, y, s * 0.354); box(g, 'metal_dark', 0.12, 0.02, 0.022, 0.51, y + h * 0.2, s * 0.366); }
    rod(g, 'metal_dark', [-0.66, 0.03, s * 0.3], [-0.66, 0.68, s * 0.12], 0.05, 0.05, [0, 0, 1]);
  });
  box(g, 'metal_dark', 0.07, 0.04, 0.78, -0.66, 0.02, 0);
  box(g, 'metal_steel', 1.0, 0.36, 0.024, -0.18, 0.5, -0.3);
  onZ(g, 'metal_dark', -0.317, range(3).map((i) => [-0.56, 0.4 + i * 0.05, 0.2, 0.415 + i * 0.05]), -1);
  rod(g, 'black', [-0.14, 0.72, -0.36], [-0.08, 0.05, -0.38], 0.022);
}
const TT = 0.77;
crt('terminal_set_phone', -0.2, TT, -0.12);
keyboard('terminal_set_phone', -0.2, TT, 0.24);
phone('terminal_set_phone', 0.5, TT, 0.02, -0.2, 'black', 'soot');
papers('terminal_set_phone', 0.24, TT, 0.2, 0.15);
mug('terminal_set_phone', 'red', -0.56, TT, 0.16);
trays('terminal_set_phone', 0.52, TT, -0.24, 0.02);
{
  const g = 'terminal_set_printer';
  crt(g, -0.34, TT, -0.12, 0.1);
  keyboard(g, -0.32, TT, 0.25, 0.08);
  place(() => { // a dot matrix printer with its paper folding out behind
    prism(g, 'cream', [[-0.17, 0], [0.17, 0], [0.17, 0.07], [0.08, 0.125], [-0.17, 0.125]], -0.24, 0.24, 0.012);
    box(g, 'soot', 0.36, 0.016, 0.1, 0, 0.128, -0.03);
    onZ(g, 'teal', 0.176, [[-0.24, 0.02, 0.24, 0.035]]);
    both((s) => turned(g, 'cream_dark', 'x', [s * 0.255 - 0.015, 0.09, -0.03], [[0, 0.028], [0.03, 0.028]], 8));
    box(g, 'paper', 0.32, 0.19, 0.006, 0, 0.21, -0.075, 0, -0.35);
    place(() => onZ(g, 'ink', 0, range(5).map((i) => [-0.12, 0.02 + i * 0.032, i % 2 ? 0.12 : 0.04, 0.03 + i * 0.032])), 0, 0.125, -0.04, 0, -0.35);
    box(g, 'paper', 0.32, 0.03, 0.22, 0, 0.015, -0.26);
    onZ(g, 'glow_amber', 0.176, [[0.17, 0.045, 0.2, 0.058]]);
  }, 0.4, TT, 0.06, -0.06);
  mug(g, 'teal', -0.66, TT, 0.18);
}
{
  const g = 'terminal_set_disks';
  crt(g, -0.12, TT, -0.14, -0.08);
  keyboard(g, -0.14, TT, 0.23, -0.04);
  place(() => { // twin disk drives with a box of diskettes on top
    box(g, 'cream', 0.3, 0.15, 0.36, 0, 0.075, 0, 0.01);
    for (const y of [0.045, 0.108]) { box(g, 'soot', 0.25, 0.046, 0.012, 0, y, 0.182); box(g, 'cream_dark', 0.05, 0.03, 0.016, 0.02, y, 0.192); onZ(g, 'glow_red', 0.19, [[-0.11, y - 0.01, -0.09, y + 0.006]]); }
    box(g, 'teal', 0.17, 0.09, 0.2, -0.03, 0.195, -0.03);
    rows(4, 0.036, (z, i) => box(g, i % 2 ? 'soot' : 'mustard', 0.14, 0.06, 0.012, -0.03, 0.245, z - 0.03));
  }, 0.48, TT, -0.06, -0.12);
  books(g, -0.58, TT, -0.14, 0.15, ['orange', 'cream', 'teal']);
  papers(g, -0.56, TT, 0.2, -0.2);
}

/* ---------------- counter: metre-wide bays between two end panels, staff behind at -z ---------------- */
{
  const g = 'counter_bay';
  box(g, 'soot', 1, 0.1, 0.68, 0, 0.05, 0);
  box(g, 'wood', 1, 0.95, 0.5, 0, 0.575, 0.13);
  box(g, 'wood_light', 0.86, 0.64, 0.022, 0, 0.58, 0.389, 0.012);
  onZ(g, 'wood', 0.404, [[-0.35, 0.34, 0.35, 0.82]]);
  onZ(g, 'wood_dark', 0.4075, range(6).map((i) => [-0.302 + i * 0.12, 0.34, -0.294 + i * 0.12, 0.82]));
  box(g, 'metal_trim', 1, 0.05, 0.02, 0, 0.14, 0.388);
  box(g, 'wood_dark', 1, 0.05, 0.03, 0, 1.0, 0.392);
  // shelves and a drawer on the staff side
  for (const y of [0.13, 0.48]) box(g, 'wood_light', 1, 0.03, 0.26, 0, y, -0.25);
  for (const x of [-0.485, 0.485]) box(g, 'wood_dark', 0.03, 0.9, 0.26, x, 0.55, -0.25);
  box(g, 'wood_light', 0.94, 0.17, 0.25, 0, 0.93, -0.255); box(g, 'metal_trim', 0.14, 0.022, 0.024, 0, 0.95, -0.39);
  box(g, 'cream_dark', 0.3, 0.17, 0.2, -0.26, 0.24, -0.24); box(g, 'red', 0.22, 0.06, 0.2, 0.2, 0.175, -0.24); box(g, 'mustard', 0.2, 0.05, 0.18, 0.21, 0.23, -0.24);
  for (const [x, m] of [[-0.35, 'teal'], [-0.27, 'red'], [-0.19, 'cream']]) box(g, m, 0.06, 0.24, 0.18, x, 0.615, -0.24);
  box(g, 'paper', 0.26, 0.1, 0.18, 0.2, 0.545, -0.24);
  // a top with a rounded nose over each edge
  prism(g, 'top', [[-0.46, 1.075], [0.46, 1.075], [0.48, 1.09], [0.48, 1.12], [0.46, 1.135], [-0.46, 1.135], [-0.48, 1.12], [-0.48, 1.09]], -0.5, 0.5);
  box(g, 'wood_dark', 1, 0.05, 0.8, 0, 1.05, 0);
}
{
  const g = 'counter_end';
  box(g, 'wood_dark', 0.05, 1.03, 0.82, 0, 0.56, 0, 0.012);
  box(g, 'top', 0.08, 0.06, 0.96, 0, 1.105, 0, 0.012);
  onX(g, 'wood', 0.029, [[-0.33, 0.2, 0.33, 0.94]]); onX(g, 'wood', -0.029, [[-0.33, 0.2, 0.33, 0.94]], -1);
}
const CT = 1.135;
{ // an electronic till, keys to the staff and the price shown to the customer
  const g = 'counter_till';
  box(g, 'soot', 0.42, 0.1, 0.42, 0, CT + 0.05, 0, 0.01);
  box(g, 'metal_steel', 0.36, 0.07, 0.012, 0, CT + 0.05, -0.214);
  prism(g, 'cream', [[-0.19, CT + 0.1], [0.17, CT + 0.1], [0.17, CT + 0.27], [0.05, CT + 0.27], [-0.19, CT + 0.15]], -0.19, 0.19, 0.012);
  place(() => { for (const [m, x, n] of [['soot', -0.11, 4], ['teal', 0.02, 4], ['red', 0.12, 3]]) range(n).forEach((i) => box(g, m, m === 'soot' ? 0.11 : 0.06, 0.012, 0.03, x, 0, i * 0.042 - 0.07)); }, 0, CT + 0.223, -0.07, 0, -0.464);
  for (const s of [1, -1]) onZ(g, 'soot', s > 0 ? 0.176 : 0.044, [[-0.13, s > 0 ? CT + 0.19 : CT + 0.275, 0.13, s > 0 ? CT + 0.255 : CT + 0.276]], s);
  onZ(g, 'glow_amber', 0.181, [0, 1, 2, 3].map((i) => [-0.02 + i * 0.032, CT + 0.2, 0.002 + i * 0.032, CT + 0.245]));
  box(g, 'paper', 0.07, 0.12, 0.006, -0.11, CT + 0.32, 0.1, 0, 0.3);
}
{ // a bell, a card holder and leaflets for whoever is waiting
  const g = 'counter_bell';
  turned(g, 'metal_trim', 'y', [0.24, CT, 0.2], [[0, 0.055], [0.012, 0.055], [0.014, 0.046], [0.04, 0.036], [0.055, 0.01], [0.07, 0.01]], 10);
  prism(g, 'wood_dark', [[-0.06, CT], [0.06, CT], [0.02, CT + 0.05], [-0.06, CT + 0.05]].map(([z, y]) => [z + 0.2, y]), -0.13, 0.13);
  rows(3, 0.08, (x, i) => { box(g, ['teal', 'orange', 'cream'][i], 0.068, 0.16, 0.012, x, CT + 0.12, 0.19, 0, -0.2); });
  papers(g, 0.02, CT, -0.16, 0.14);
  rod(g, 'blue', [0.1, CT + 0.02, -0.26], [0.18, CT + 0.02, -0.12], 0.012);
}
phone('counter_phone', 0, CT, -0.05, Math.PI - 0.2, 'black', 'soot');
books('counter_phone', 0.3, CT, -0.1, 0.2, ['cream_dark', 'red', 'green']);
bankersLamp('counter_lamp', 0, CT, 0);

/* ---------------- drafting table ---------------- */
{
  const g = 'drafting_table';
  both((s) => {
    box(g, 'metal_dark', 0.07, 0.05, 0.76, s * 0.62, 0.025, 0.02, 0.01);
    box(g, 'metal_trim', 0.06, 0.8, 0.1, s * 0.62, 0.44, 0);
    rod(g, 'metal_trim', [s * 0.62, 0.3, 0.02], [s * 0.62, 0.78, 0.3], 0.04, 0.03);
    turned(g, 'soot', 'x', [s * 0.62 + (s > 0 ? 0.03 : -0.08), 0.84, 0], [[0, 0.055], [0.05, 0.045]], 8);
  });
  box(g, 'metal_trim', 1.2, 0.05, 0.05, 0, 0.25, 0); box(g, 'wood_dark', 1.2, 0.03, 0.2, 0, 0.29, 0.08);
  place(() => {
    box(g, 'wood', 1.6, 0.045, 0.95, 0, 0, 0, 0.01);
    box(g, 'cream', 1.52, 0.012, 0.87, 0, 0.025, 0);
    box(g, 'blue', 1.12, 0.008, 0.68, -0.06, 0.034, -0.01);
    const y = 0.042, w = 0.007;
    const frame = (a, b, c, d) => [[a, b, c, b + w], [a, d - w, c, d], [a, b, a + w, d], [c - w, b, c, d]];
    onY(g, 'blue_light', y, [...frame(-0.59, -0.32, 0.47, 0.3), ...frame(-0.45, -0.2, 0.06, 0.14), ...frame(-0.45, -0.2, -0.2, -0.02), ...frame(-0.2, -0.02, 0.06, 0.14), [-0.52, 0.21, 0.12, 0.216], [-0.45, 0.19, -0.443, 0.235], [0.06, 0.19, 0.067, 0.235],
      ...frame(0.2, 0.14, 0.44, 0.27), [0.23, 0.18, 0.4, 0.187], [0.23, 0.215, 0.36, 0.222]]);
    const arc = (r) => range(8).flatMap((i) => { const [a, b] = [i, i + 0.75].map((k) => k * Math.PI / 4); return [[[0.3 + Math.cos(a) * r, y, -0.08 + Math.sin(a) * r], [0.3 + Math.cos(b) * r, y, -0.08 + Math.sin(b) * r], [0.3 + Math.cos(b) * (r - w), y, -0.08 + Math.sin(b) * (r - w)], [0.3 + Math.cos(a) * (r - w), y, -0.08 + Math.sin(a) * (r - w)]]]; });
    quads(g, 'blue_light', [...arc(0.12), ...arc(0.05)], [0, 1, 0]);
    box(g, 'metal_steel', 1.5, 0.02, 0.05, 0, 0.056, 0.17); box(g, 'cream_dark', 0.09, 0.03, 0.09, -0.4, 0.06, 0.17);
    both((s) => box(g, 'metal_steel', 0.02, 0.02, 0.9, s * 0.775, 0.04, 0));
    box(g, 'metal_trim', 1.4, 0.03, 0.03, 0, 0.035, 0.462);
    for (const [x, m] of [[0.42, 'red'], [0.5, 'mustard'], [0.58, 'green']]) rod(g, m, [x, 0.052, 0.4], [x + 0.13, 0.052, 0.42], 0.012);
    box(g, 'cream_dark', 0.05, 0.02, 0.035, 0.32, 0.045, 0.4);
  }, 0, 0.98, 0, 0, 0.35);
  // a sprung lamp clamped to the back edge
  const x = 0.62;
  box(g, 'soot', 0.06, 0.08, 0.06, x, 1.13, -0.43);
  for (const e of [-0.014, 0.014]) { rod(g, 'red', [x + e, 1.16, -0.43], [x + e, 1.4, -0.56 + 0.12], 0.012); rod(g, 'red', [x + e, 1.4, -0.44], [x - 0.12 + e, 1.52, -0.2], 0.012); }
  turned(g, 'soot', 'x', [x - 0.03, 1.4, -0.44], [[0, 0.02], [0.06, 0.02]], 6);
  turned(g, 'red', 'y', [x - 0.14, 1.4, -0.17], [[0, 0.1], [0.08, 0.05], [0.13, 0.04]], 8);
  onYDown(g, 'glow_lamp', x - 0.14, 1.396, -0.17, 0.08);
  // rolled plans in a bin
  prism(g, 'wood_dark', [[-0.12, 0.31], [0.1, 0.31], [0.12, 0.42], [-0.14, 0.42]], -0.3, 0.2);
  for (const [px, pz, m] of [[-0.18, -0.02, 'paper'], [-0.08, 0.03, 'blue'], [0.02, -0.03, 'paper'], [0.1, 0.03, 'cream_dark']]) turned(g, m, 'y', [px, 0.33, pz], [[0, 0.033], [0.36 + px * 0.3, 0.033]], 6);
}
function onYDown(g, mat, x, y, z, r) { sheet(g, mat, range(8).map((i) => [x + Math.cos(i * Math.PI / 4) * r, y, z + Math.sin(i * Math.PI / 4) * r]), [range(8)], () => [0, -1, 0]); }

/* ---------------- filing cabinet, 0.6 m a bay ---------------- */
{
  const g = 'files_bay';
  box(g, 'soot', 0.54, 0.05, 0.5, 0, 0.025, -0.02);
  box(g, 'body', 0.585, 1.35, 0.55, 0, 0.725, -0.025, 0.012);
  range(4).forEach((j) => {
    const y = 0.225 + j * 0.33;
    box(g, 'door', 0.53, 0.3, 0.026, 0, y, 0.258, 0.008);
    box(g, 'metal_dark', 0.17, 0.028, 0.03, 0, y + 0.03, 0.28);
    box(g, 'metal_steel', 0.13, 0.06, 0.008, 0, y + 0.092, 0.273);
    onZ(g, 'paper', 0.2795, [[-0.052, y + 0.075, 0.052, y + 0.11]]);
    onZ(g, 'ink', 0.283, [[-0.035, y + 0.088, 0.03, y + 0.097]]);
  });
  turned(g, 'metal_trim', 'z', [0.23, 1.33, 0.262], [[0, 0.018], [0.02, 0.015]], 6);
  onZ(g, 'body_dark', -0.3045, [[-0.24, 0.12, 0.24, 0.13], [-0.24, 1.32, 0.24, 1.33], [-0.24, 0.13, -0.23, 1.32], [0.23, 0.13, 0.24, 1.32], [-0.23, 0.72, 0.23, 0.73]], -1);
}
{ // what gets left on top of filing cabinets: boxes of files, a fan, a plant
  const g = 'files_boxes';
  box(g, 'cream_dark', 0.36, 0.22, 0.28, 0, 1.51, 0); box(g, 'cream', 0.38, 0.06, 0.3, 0, 1.63, 0); onZ(g, 'red', 0.1445, [[-0.09, 1.47, 0.09, 1.55]]);
  books(g, 0.36, 1.4, 0, 0.15, ['red', 'teal', 'mustard']);
  const p = 'files_plant';
  turned(p, 'orange', 'y', [0, 1.4, 0], [[0, 0.07], [0.12, 0.095], [0.14, 0.095]], 8); onY(p, 'gap', 1.544, [[-0.055, -0.055, 0.055, 0.055]]);
  range(9).forEach((i) => { const a = i * 2.4, r = 0.13 + (i % 3) * 0.035; rod(p, i % 2 ? 'green' : 'green_dark', [Math.sin(a) * 0.03, 1.53, Math.cos(a) * 0.03], [Math.sin(a) * r, 1.72 - (i % 3) * 0.05, Math.cos(a) * r], 0.055, 0.008, [Math.cos(a), 0, -Math.sin(a)]); });
}

/* ---------------- floor safe ---------------- */
{
  const g = 'safe_floor';
  both((s) => both((t) => box(g, 'metal_dark', 0.16, 0.07, 0.16, s * 0.38, 0.035, t * 0.3 - 0.05)));
  box(g, 'green_dark', 1, 1.33, 0.76, 0, 0.735, -0.05, 0.035);
  box(g, 'soot', 0.84, 1.16, 0.03, 0, 0.735, 0.335);
  box(g, 'green', 0.78, 1.1, 0.09, 0, 0.735, 0.37, 0.025);
  const line = (a, b, c, d, w = 0.01) => [[a, b, c, b + w], [a, d - w, c, d], [a, b + w, a + w, d - w], [c - w, b + w, c, d - w]];
  onZ(g, 'mustard', 0.419, line(-0.33, 0.25, 0.33, 1.22));
  both((s) => onX(g, 'mustard', s * 0.504, line(-0.36, 0.17, 0.26, 1.3), s));
  onZ(g, 'mustard', -0.434, line(-0.42, 0.17, 0.42, 1.3), -1);
  for (const y of [0.4, 1.07]) turned(g, 'metal_steel', 'y', [-0.42, y - 0.08, 0.365], [[0, 0.035], [0.16, 0.035]], 8);
  turned(g, 'metal_steel', 'z', [0.1, 0.92, 0.41], [[0, 0.1], [0.02, 0.095]], 16);
  turned(g, 'black', 'z', [0.1, 0.92, 0.43], [[0, 0.07], [0.03, 0.055]], 12);
  onZ(g, 'paper', 0.464, [[0.096, 0.945, 0.104, 0.972]]);
  turned(g, 'metal_trim', 'z', [0.1, 0.62, 0.41], [[0, 0.055], [0.03, 0.045], [0.06, 0.03]], 10);
  range(3).forEach((i) => { const a = i * Math.PI * 2 / 3 + 0.5; const [c, s] = [Math.cos(a), Math.sin(a)]; rod(g, 'metal_trim', [0.1, 0.62, 0.455], [0.1 + c * 0.14, 0.62 + s * 0.14, 0.455], 0.022); place(() => turned(g, 'metal_trim', 'z', [0, 0, 0], [[0, 0.026], [0.035, 0.02]], 6), 0.1 + c * 0.145, 0.62 + s * 0.145, 0.438); });
  box(g, 'metal_trim', 0.26, 0.07, 0.01, 0, 1.13, 0.42); onZ(g, 'gap', 0.4285, [[-0.1, 1.128, 0.1, 1.142], [-0.06, 1.108, 0.06, 1.117]]);
}

/* ---------------- computer cabinets, finished on every side since rooms are walked from behind ---------------- */
function rackBody(g, stripe) {
  box(g, 'soot', 1.46, 0.09, 0.74, 0, 0.045, -0.03);
  box(g, 'cream', 1.56, 1.87, 0.8, 0, 1.025, -0.04, 0.016);
  box(g, 'cream_dark', 1.3, 0.04, 0.5, 0, 1.978, -0.06);
  onY(g, 'soot', 2.002, range(5).map((i) => [-0.55, -0.26 + i * 0.09, 0.55, -0.22 + i * 0.09]));
  both((s) => { // a lift-off side panel: seams, a coloured band, louvres and catches
    const x = s * 0.7845;
    onX(g, 'cream_dark', x, [[-0.38, 0.2, 0.3, 1.52]], s);
    onX(g, stripe, x, [[-0.436, 1.6, 0.354, 1.74]], s);
    onX(g, 'cream_line', s * 0.7885, [...range(6).map((i) => [-0.28, 0.3 + i * 0.06, 0.2, 0.325 + i * 0.06]), [-0.05, 0.75, -0.04, 1.52]], s);
    onX(g, 'soot', s * 0.789, [[-0.33, 1.42, -0.27, 1.46], [0.19, 1.42, 0.25, 1.46]], s);
  });
  // the back: a pair of doors with handles, vents and a duct of cable
  both((s) => {
    box(g, 'cream_dark', 0.72, 1.6, 0.02, s * 0.375, 1.0, -0.448, 0.008);
    onZ(g, 'soot', -0.461, range(5).map((i) => [Math.min(s * 0.14, s * 0.62), 0.32 + i * 0.055, Math.max(s * 0.14, s * 0.62), 0.345 + i * 0.055]), -1);
    onZ(g, 'cream_line', -0.461, range(3).map((i) => [Math.min(s * 0.14, s * 0.62), 1.5 + i * 0.055, Math.max(s * 0.14, s * 0.62), 1.52 + i * 0.055]), -1);
    box(g, 'metal_dark', 0.03, 0.18, 0.03, s * 0.07, 1.05, -0.468);
  });
  onZ(g, stripe, -0.4445, [[-0.764, 1.83, 0.764, 1.92]], -1);
  box(g, 'mustard', 0.16, 0.1, 0.008, 0.38, 1.25, -0.461); onZ(g, 'soot', -0.4685, [[0.33, 1.235, 0.43, 1.25], [0.33, 1.265, 0.43, 1.28]], -1);
}
{
  const g = 'mainframe_tape';
  rackBody(g, 'teal');
  onZ(g, 'teal', 0.3645, [[-0.764, 1.72, 0.764, 1.94]]);
  onZ(g, 'paper', 0.3685, [[-0.7, 1.79, -0.36, 1.82], [-0.7, 1.84, -0.48, 1.87]]);
  range(8).forEach((i) => box(g, i % 3 ? 'glow_screen' : 'glow_amber', 0.055, 0.045, 0.014, 0.08 + i * 0.085, 1.83, 0.37));
  box(g, 'metal_steel', 1.4, 0.98, 0.02, 0, 1.18, 0.366);
  box(g, 'soot', 1.34, 0.92, 0.02, 0, 1.18, 0.372);
  both((s) => {
    const [x, y] = [s * 0.35, 1.32];
    turned(g, 'plum', 'z', [x, y, 0.382], [[0, 0.21], [0.022, 0.21]], 16);
    turned(g, 'metal_steel', 'z', [x, y, 0.404], [[0, 0.262], [0.01, 0.258]], 18);
    range(3).forEach((i) => { const a = i * Math.PI * 2 / 3 + 0.4 + s * 0.35; place(() => turned(g, 'soot', 'z', [0, 0, 0], [[0, 0.06], [0.005, 0.06]], 8), x + Math.cos(a) * 0.155, y + Math.sin(a) * 0.155, 0.4125); });
    turned(g, 'cream', 'z', [x, y, 0.412], [[0, 0.07], [0.025, 0.055]], 10);
    box(g, 'metal_dark', 0.2, 0.3, 0.02, s * 0.33, 0.89, 0.39); onZ(g, 'grey', 0.403, [[s * 0.33 - 0.07, 0.76, s * 0.33 + 0.07, 1.02]]);
    turned(g, 'metal_steel', 'z', [s * 0.14, 1.0, 0.38], [[0, 0.03], [0.04, 0.03]], 8);
  });
  box(g, 'metal_steel', 0.16, 0.2, 0.05, 0, 0.85, 0.4, 0.01);
  both((s) => rod(g, 'plum', [s * 0.14, 1.03, 0.41], [s * 0.2, 1.17, 0.41], 0.012, 0.008));
  rod(g, 'plum', [-0.14, 0.968, 0.41], [0.14, 0.968, 0.41], 0.012, 0.008);
  box(g, 'cream_dark', 1.4, 0.44, 0.02, 0, 0.42, 0.366, 0.008);
  onZ(g, 'cream_line', 0.379, range(5).map((i) => [-0.6, 0.28 + i * 0.055, 0.1, 0.3 + i * 0.055]));
  box(g, 'metal_dark', 0.2, 0.03, 0.03, 0.42, 0.5, 0.386);
}
{
  const g = 'mainframe_disk';
  rackBody(g, 'orange');
  onZ(g, 'orange', 0.3645, [[-0.764, 1.72, 0.764, 1.94]]);
  onZ(g, 'paper', 0.3685, [[-0.7, 1.79, -0.4, 1.82], [-0.7, 1.84, -0.54, 1.87]]);
  // an operator's panel of lights and switches over four pull-out drives
  box(g, 'soot', 1.4, 0.42, 0.03, 0, 1.44, 0.372);
  for (const [r, n] of [[0, 14], [1, 14], [2, 14]]) {
    const at = (i) => [-0.62 + i * 0.066, 1.53 - r * 0.075];
    for (const [m, k] of [['glow_amber', 0], ['glow_screen', 1], ['glow_red', 2]]) { const list = range(n).filter((i) => (i * 5 + r * 3) % 7 % 3 === k); if (list.length) onZ(g, m, 0.392, list.map((i) => { const [x, y] = at(i); return [x, y, x + 0.036, y + 0.036]; })); }
  }
  rows(10, 0.09, (x, i) => box(g, i % 4 ? 'cream' : 'red', 0.04, 0.05, 0.03, x - 0.17, 1.29, 0.395));
  box(g, 'cream_dark', 0.26, 0.3, 0.02, 0.51, 1.44, 0.39); turned(g, 'black', 'z', [0.51, 1.47, 0.4], [[0, 0.06], [0.03, 0.045]], 10); onZ(g, 'ink', 0.404, [[0.43, 1.33, 0.59, 1.35]]);
  both((s) => { for (const y of [0.42, 0.9]) {
    box(g, 'cream_dark', 0.68, 0.44, 0.03, s * 0.355, y, 0.37, 0.01);
    box(g, 'grey', 0.5, 0.16, 0.03, s * 0.355, y + 0.07, 0.385, 0.01);
    box(g, 'metal_steel', 0.3, 0.03, 0.03, s * 0.355, y - 0.1, 0.4);
    onZ(g, 'glow_amber', 0.391, [[s * 0.355 - 0.27, y - 0.15, s * 0.355 - 0.235, y - 0.13]]);
  } });
}

/* ---------------- wall of screens: a bay for each column of two. The data faces are painted on by the game ---------------- */
{
  const g = 'screens_bay';
  box(g, 'soot', 1.5, 2.96, 0.24, 0, 1.58, -0.08);
  box(g, 'black', 1.5, 0.12, 0.3, 0, 0.06, -0.05);
  for (const y of [0.18, 1.67, 3.08]) box(g, 'metal_dark', 1.5, y > 3 ? 0.06 : 0.09, 0.1, 0, y, 0.08);
  both((s) => box(g, 'metal_dark', 0.05, 2.86, 0.1, s * 0.725, 1.6, 0.08));
  onZ(g, 'glow_red', 0.1345, [[0.6, 0.17, 0.63, 0.19]]); onZ(g, 'glow_amber', 0.1345, [[0.54, 0.17, 0.57, 0.19]]);
  onZ(g, 'black', 0.1345, range(8).map((i) => [-0.6 + i * 0.06, 0.155, -0.57 + i * 0.06, 0.205]));
  for (const y of [0.95, 2.39]) { box(g, 'grey', 1.1, 0.9, 0.03, 0, y, -0.21, 0.01); onZ(g, 'black', -0.229, range(6).map((i) => [-0.4, y - 0.3 + i * 0.1, 0.4, y - 0.26 + i * 0.1]), -1); }
}
/* ---------------- directory stand. The words are painted on by the game, front and back at z = 0.065 ---------------- */
{
  const g = 'directory_stand';
  box(g, 'wood_dark', 2.16, 0.07, 0.36, 0, 0.035, 0, 0.012); box(g, 'wood', 2.04, 0.1, 0.26, 0, 0.115, 0, 0.02);
  both((s) => { turned(g, 'metal_trim', 'y', [s * 1.03, 0.07, 0], [[0, 0.075], [0.05, 0.075], [0.08, 0.04], [1.96, 0.04], [1.98, 0.062], [2.02, 0.062], [2.08, 0.03], [2.1, 0.01]], 10); });
  box(g, 'black', 1.98, 1.56, 0.11, 0, 1.36, 0);
  for (const y of [0.575, 2.145]) box(g, 'wood', 2.02, 0.09, 0.19, 0, y, 0, 0.018);
  both((s) => box(g, 'wood', 0.045, 1.5, 0.19, s * 0.97, 1.36, 0));
  both((t) => { for (const y of [0.625, 2.095]) box(g, 'metal_trim', 1.9, 0.014, 0.012, 0, y, t * 0.088); });
  rod(g, 'metal_trim', [-1.0, 0.36, 0], [1.0, 0.36, 0], 0.035);
}

/* ---------------- turnstile: arms reach out to +x ---------------- */
{
  const g = 'turnstile_gate';
  box(g, 'metal_dark', 0.32, 0.04, 1.46, 0, 0.02, 0);
  const pill = (w, l, n = 4) => [...range(n + 1).map((i) => { const a = Math.PI * i / n; return [Math.cos(a) * w, l + Math.sin(a) * w]; }), ...range(n + 1).map((i) => { const a = Math.PI * (1 + i / n); return [Math.cos(a) * w, -l + Math.sin(a) * w]; })];
  const up = (mat, w, l, y0, y1, e = 0) => loft(g, mat, [y0, y1].map((y) => pill(w, l).map(([x, z]) => [x, y, z])), e);
  up('metal_steel', 0.145, 0.57, 0.04, 0.95, 0.008);
  up('metal_trim', 0.17, 0.58, 0.95, 1.03, 0.012);
  up('soot', 0.12, 0.56, 1.03, 1.04);
  for (const s of [-1, 1]) { onX(g, 'metal_dark', s * 0.1495, [[-0.5, 0.14, 0.5, 0.15], [-0.5, 0.84, 0.5, 0.85], [-0.5, 0.15, -0.49, 0.84], [0.49, 0.15, 0.5, 0.84]], s); onX(g, 'metal_trim', s * 0.15, [[-0.46, 0.5, 0.46, 0.54]], s); }
  box(g, 'black', 0.12, 0.03, 0.2, 0, 1.045, -0.5); onY(g, 'glow_amber', 1.063, [[-0.04, -0.58, 0.04, -0.55]]);
  quads(g, 'glow_amber', [[[-0.045, 1.063, -0.5], [0.045, 1.063, -0.5], [0.006, 1.063, -0.43], [-0.006, 1.063, -0.43]]], [0, 1, 0]);
  onZ(g, 'glow_screen', 0.72, [[-0.03, 0.8, 0.03, 0.86]]);
  // the tripod hub, tipped so one arm always bars the way
  turned(g, 'metal_dark', 'x', [0.14, 0.86, 0], [[0, 0.1], [0.05, 0.09], [0.09, 0.05]], 10);
  rod(g, 'metal_steel', [0.19, 0.87, 0], [0.54, 0.89, 0], 0.045, 0.045, [0, 0, 1], 0.01);
  both((s) => rod(g, 'metal_steel', [0.19, 0.84, s * 0.02], [0.28, 0.58, s * 0.3], 0.045, 0.045, [1, 0, 0], 0.01));
}

/* ---------------- vault door ---------------- */
{
  const g = 'vault_door';
  const [cy, tau] = [1.5, Math.PI * 2];
  box(g, 'metal_dark', 3, 3, 0.34, 0, 1.5, -0.18, 0.02);
  both((s) => box(g, 'metal_steel', 0.16, 2.9, 0.06, s * 1.4, 1.5, 0.02, 0.012));
  for (const y of [0.1, 2.9]) box(g, 'metal_steel', 2.64, 0.16, 0.06, 0, y, 0.02, 0.012);
  for (const [x, y] of [...range(5).flatMap((i) => [[-1.4, 0.3 + i * 0.6], [1.4, 0.3 + i * 0.6]]), ...range(4).flatMap((i) => [[-0.9 + i * 0.6, 0.1], [-0.9 + i * 0.6, 2.9]])]) turned(g, 'metal_trim', 'z', [x, y, 0.05], [[0, 0.03], [0.02, 0.018]], 5);
  turned(g, 'soot', 'z', [0, cy, -0.01], [[0, 1.3], [0.07, 1.27]], 24);
  turned(g, 'metal_steel', 'z', [0, cy, 0.05], [[0, 1.2], [0.08, 1.2], [0.12, 1.15], [0.12, 0.98], [0.15, 0.95], [0.15, 0.6], [0.18, 0.57]], 24);
  turned(g, 'metal_trim', 'z', [0, cy, 0.165], [[0, 1.0], [0.015, 0.99]], 24);
  turned(g, 'metal_dark', 'z', [0, cy, 0.19], [[0, 0.93], [0.02, 0.92]], 24);
  turned(g, 'metal_steel', 'z', [0, cy, 0.2], [[0, 0.52], [0.04, 0.48]], 18);
  range(12).forEach((i) => { const a = i * tau / 12; const [c, s] = [Math.cos(a), Math.sin(a)]; place(() => turned(g, 'metal_trim', 'z', [0, 0, 0], [[0, 0.055], [0.05, 0.045]], 8), c * 1.08, cy + s * 1.08, 0.165); rod(g, 'metal_steel', [c * 0.5, cy + s * 0.5, 0.225], [c * 0.88, cy + s * 0.88, 0.225], 0.07, 0.05, [0, 0, 1]); });
  // the wheel stands proud of the door on its spindle
  turned(g, 'metal_trim', 'z', [0, cy, 0.23], [[0, 0.13], [0.06, 0.12], [0.08, 0.07], [0.13, 0.06]], 12);
  range(5).forEach((i) => { const a = i * tau / 5 + 0.3; rod(g, 'metal_trim', [0, cy, 0.34], [Math.cos(a) * 0.44, cy + Math.sin(a) * 0.44, 0.34], 0.04, 0.03); place(() => turned(g, 'metal_trim', 'z', [0, 0, 0], [[0, 0.03], [0.05, 0.04], [0.09, 0.02]], 6), Math.cos(a) * 0.46, cy + Math.sin(a) * 0.46, 0.3); });
  range(10).forEach((i) => { const p = (k) => [Math.cos(k * tau / 10) * 0.36, cy + Math.sin(k * tau / 10) * 0.36, 0.34]; rod(g, 'metal_trim', p(i), p(i + 1), 0.035); });
  // two dials and the time lock's little window
  for (const [x, y] of [[-0.3, cy + 0.72], [0.3, cy + 0.72]]) { turned(g, 'soot', 'z', [x, y, 0.2], [[0, 0.09], [0.04, 0.08]], 12); turned(g, 'metal_trim', 'z', [x, y, 0.24], [[0, 0.04], [0.03, 0.03]], 8); }
  box(g, 'metal_trim', 0.34, 0.16, 0.03, 0, cy - 0.72, 0.215); onZ(g, 'soot', 0.234, [[-0.14, cy - 0.775, 0.14, cy - 0.665]]); onZ(g, 'cream', 0.238, [-0.09, 0, 0.09].map((x) => [x - 0.032, cy - 0.755, x + 0.032, cy - 0.685]));
  // hinges down the left
  for (const y of [0.85, 2.15]) { turned(g, 'metal_dark', 'y', [-1.26, y - 0.2, 0.13], [[0, 0.09], [0.4, 0.09]], 10); box(g, 'metal_dark', 0.4, 0.2, 0.1, -1.06, y, 0.15, 0.015); for (const e of [-0.21, 0.2]) turned(g, 'metal_trim', 'y', [-1.26, y + e - 0.02, 0.13], [[0, 0.06], [0.04, 0.05]], 8); }
}

/* ---------------- lockers, half a metre a column, two high ---------------- */
for (const g of ['lockers_bay', 'lockers_bay_used']) {
  const used = g === 'lockers_bay_used';
  box(g, 'soot', 0.48, 0.07, 0.42, 0, 0.035, -0.02);
  box(g, 'body', 0.498, 1.83, 0.47, 0, 0.985, -0.015);
  for (const y of [0.53, 1.43]) {
    box(g, 'door', 0.45, 0.85, 0.022, 0, y, 0.229, 0.008);
    onZ(g, 'body_dark', 0.2435, range(3).flatMap((i) => [[-0.1, y + 0.29 + i * 0.035, 0.1, y + 0.306 + i * 0.035], [-0.1, y - 0.37 + i * 0.035, 0.1, y - 0.354 + i * 0.035]]));
    box(g, 'metal_dark', 0.06, 0.15, 0.012, 0.165, y, 0.243); box(g, 'metal_steel', 0.024, 0.08, 0.03, 0.165, y + 0.01, 0.256);
    onZ(g, 'cream', 0.2435, [[-0.045, y + 0.2, 0.045, y + 0.245]]); onZ(g, 'ink', 0.2475, [[-0.025, y + 0.215, 0.025, y + 0.23]]);
    both((s) => box(g, 'metal_steel', 0.014, 0.06, 0.02, -0.226, y + s * 0.3, 0.24));
  }
  if (used) {
    box(g, 'metal_trim', 0.045, 0.045, 0.02, 0.165, 1.36, 0.268); // a padlock, and stickers nobody will ever get off
    quads(g, 'red', [[[-0.17, 1.35, 0.244], [-0.03, 1.38, 0.244], [-0.045, 1.46, 0.244], [-0.185, 1.43, 0.244]]], [0, 0, 1]);
    quads(g, 'mustard', [[[-0.08, 1.24, 0.248], [0.05, 1.21, 0.248], [0.07, 1.29, 0.248], [-0.06, 1.32, 0.248]]], [0, 0, 1]);
    rod(g, 'orange', [-0.2, 0.93, 0.25], [0.0, 0.93, 0.25], 0.06, 0.02, [0, 1, 0]); // a sleeve caught in the door
    box(g, 'brown', 0.36, 0.14, 0.26, 0, 1.97, 0, 0.02);
  }
  onZ(g, 'body_dark', -0.2545, [[-0.2, 0.2, 0.2, 0.21], [-0.2, 1.76, 0.2, 1.77]], -1);
}
box('lockers_end', 'body', 0.02, 1.86, 0.49, 0, 0.98, -0.005, 0.006);
onX('lockers_end', 'body_dark', 0.0145, [[-0.18, 0.3, 0.18, 0.31], [-0.18, 1.6, 0.18, 1.61]]); onX('lockers_end', 'body_dark', -0.0145, [[-0.18, 0.3, 0.18, 0.31], [-0.18, 1.6, 0.18, 1.61]], -1);

/* ---------------- stocked shelves, 0.78 m a bay ---------------- */
{
  const e = 'shelf_end';
  box(e, 'wood', 0.05, 2.06, 0.48, 0, 1.03, 0, 0.01);
  onX(e, 'wood_dark', 0.029, [[-0.18, 0.16, 0.18, 0.18], [-0.18, 1.92, 0.18, 1.94], [-0.18, 0.18, -0.165, 1.92], [0.165, 0.18, 0.18, 1.92]]);
  onX(e, 'wood_dark', -0.029, [[-0.18, 0.16, 0.18, 0.18], [-0.18, 1.92, 0.18, 1.94], [-0.18, 0.18, -0.165, 1.92], [0.165, 0.18, 0.18, 1.92]], -1);
  const at = [0.12, 0.6, 1.08, 1.56];
  const carton = (g, m, band, w, h, d, x, y) => { box(g, m, w, h, d, x, y + h / 2, 0.02); onZ(g, band, 0.0245 + d / 2, [[x - w / 2 + 0.01, y + h * 0.35, x + w / 2 - 0.01, y + h * 0.68]]); };
  const jar = (g, m, x, y, r = 0.045, h = 0.15) => { turned(g, m, 'y', [x, y, 0.06], [[0, r], [h, r]], 7); turned(g, 'cream_dark', 'y', [x, y + h, 0.06], [[0, r * 0.8], [0.025, r * 0.8]], 7); };
  const radio = (g, x, y, m) => { box(g, m, 0.32, 0.19, 0.13, x, y + 0.095, 0.05, 0.008); onZ(g, 'soot', 0.119, [[x - 0.14, y + 0.03, x - 0.02, y + 0.14]]); onZ(g, 'cream', 0.119, [[x + 0.01, y + 0.1, x + 0.14, y + 0.14]]); both((s) => turned(g, 'metal_steel', 'z', [x + 0.075 + s * 0.035, y + 0.055, 0.115], [[0, 0.02], [0.018, 0.018]], 6)); };
  const row = (g, x, y, n, mats) => range(n).forEach((i) => { const h = 0.2 + ((i * 5) % 4) * 0.02; box(g, mats[i % mats.length], 0.042, h, 0.18, x + i * 0.047, y + h / 2, 0.03); });
  for (const g of ['shelf_bay_a', 'shelf_bay_b']) {
    box(g, 'soot', 0.78, 0.09, 0.4, 0, 0.045, -0.01);
    box(g, 'wood_dark', 0.78, 1.96, 0.024, 0, 1.06, -0.225);
    onZ(g, 'wood', -0.2415, [[-0.39, 0.1, -0.33, 2.03], [0.33, 0.1, 0.39, 2.03], [-0.33, 0.1, 0.33, 0.18], [-0.33, 1.02, 0.33, 1.1], [-0.33, 1.95, 0.33, 2.03]], -1);
    for (const y of [...at, 2.03]) { box(g, 'wood', 0.78, 0.036, 0.46, 0, y - 0.018, 0); onZ(g, 'wood_light', 0.2345, [[-0.39, y - 0.03, 0.39, y - 0.006]]); }
    for (const x of [-0.24, 0.02, 0.27]) onZ(g, 'paper', 0.2385, at.map((y) => [x - 0.035, y - 0.034, x + 0.035, y - 0.004]));
  }
  let g = 'shelf_bay_a';
  carton(g, 'red', 'cream', 0.24, 0.24, 0.3, -0.24, at[0]); carton(g, 'brown', 'mustard', 0.3, 0.3, 0.32, 0.06, at[0]); carton(g, 'teal', 'cream', 0.13, 0.2, 0.26, 0.3, at[0]);
  radio(g, -0.19, at[1], 'mustard'); carton(g, 'blue', 'paper', 0.17, 0.27, 0.24, 0.09, at[1]); carton(g, 'cream', 'red', 0.14, 0.22, 0.24, 0.27, at[1]);
  range(4).forEach((i) => jar(g, ['orange', 'red', 'green', 'orange'][i], -0.31 + i * 0.105, at[2])); carton(g, 'plum', 'cream', 0.24, 0.17, 0.26, 0.22, at[2]); carton(g, 'cream_dark', 'teal', 0.2, 0.12, 0.22, 0.22, at[2] + 0.17);
  row(g, -0.33, at[3], 7, ['teal', 'red', 'cream', 'mustard', 'blue']); carton(g, 'orange', 'cream', 0.26, 0.28, 0.26, 0.21, at[3]);
  g = 'shelf_bay_b';
  carton(g, 'cream_dark', 'blue', 0.34, 0.22, 0.32, -0.19, at[0]); carton(g, 'cream_dark', 'red', 0.28, 0.14, 0.28, -0.17, at[0] + 0.22); carton(g, 'green', 'mustard', 0.24, 0.32, 0.28, 0.2, at[0]);
  row(g, -0.32, at[1], 6, ['mustard', 'plum', 'green', 'cream', 'red']); range(3).forEach((i) => jar(g, ['teal', 'mustard', 'teal'][i], 0.07 + i * 0.12, at[1], 0.05, 0.2));
  carton(g, 'orange', 'soot', 0.2, 0.25, 0.26, -0.26, at[2]); radio(g, 0.05, at[2], 'red'); carton(g, 'teal', 'mustard', 0.12, 0.28, 0.22, 0.31, at[2]);
  carton(g, 'mustard', 'red', 0.26, 0.2, 0.28, -0.22, at[3]); turned(g, 'cream', 'y', [0.05, at[3], 0.04], [[0, 0.05], [0.08, 0.09], [0.2, 0.05], [0.27, 0.06]], 8); carton(g, 'blue', 'cream', 0.18, 0.3, 0.24, 0.26, at[3]);
}

/* ---------------- clothes rail ---------------- */
{
  const e = 'rack_end';
  box(e, 'metal_dark', 0.05, 0.035, 0.52, 0, 0.09, 0, 0.008);
  both((s) => turned(e, 'black', 'x', [-0.02, 0.035, s * 0.23], [[0, 0.035], [0.04, 0.035]], 8));
  turned(e, 'metal_steel', 'y', [0, 0.1, 0], [[0, 0.028], [0.04, 0.02], [1.5, 0.02], [1.52, 0.03], [1.56, 0.03], [1.59, 0.012]], 8);
  turned('rack_rail', 'metal_steel', 'x', [-0.5, 1.64, 0], [[0, 0.018], [1, 0.018]], 8);
  turned('rack_rail', 'metal_dark', 'x', [-0.5, 0.2, 0], [[0, 0.014], [1, 0.014]], 6);
  // big-shouldered jackets, shirts and dresses, seen edge on along the rail
  const hook = (g, x) => { rod(g, 'metal_steel', [x, 1.53, 0], [x, 1.665, 0.012], 0.01); box(g, 'brown', 0.02, 0.025, 0.4, x, 1.52, 0); };
  const hang = (g, x, y0, m, trim, w, hem) => { prism(g, m, [[-0.07, 1.535], [0.07, 1.535], [0.235, 1.47], [0.25, 1.4], [w, y0 + 0.3], [w + hem, y0], [-w - hem, y0], [-w, y0 + 0.3], [-0.25, 1.4], [-0.235, 1.47]], x - 0.045, x + 0.045); box(g, trim, 0.096, 0.03, 0.14, x, 1.535, 0); };
  const jacket = (g, x, m, trim) => { hook(g, x); hang(g, x, 0.86, m, trim, 0.19, 0.01); both((s) => rod(g, m, [x, 1.42, s * 0.23], [x + 0.01, 0.95, s * 0.225], 0.07, 0.075, [0, 0, 1])); onX(g, trim, x + 0.0495, [[-0.02, 0.9, -0.005, 1.5], [0.05, 1.05, 0.13, 1.07]]); };
  const dress = (g, x, m, trim) => { hook(g, x); hang(g, x, 0.5, m, trim, 0.13, 0.1); box(g, trim, 0.1, 0.04, 0.3, x, 1.0, 0); };
  jacket('rack_run_a', -0.32, 'red', 'black'); dress('rack_run_a', -0.17, 'teal', 'mustard'); jacket('rack_run_a', -0.02, 'cream', 'brown'); jacket('rack_run_a', 0.15, 'blue', 'cream'); dress('rack_run_a', 0.31, 'plum', 'cream');
  jacket('rack_run_b', -0.31, 'mustard', 'brown'); jacket('rack_run_b', -0.14, 'green', 'cream'); dress('rack_run_b', 0.01, 'orange', 'red'); jacket('rack_run_b', 0.17, 'grey', 'red'); dress('rack_run_b', 0.32, 'cream', 'teal');
}

/* ---------------- workbench ---------------- */
{
  const g = 'workbench_full';
  box(g, 'wood_light', 2.6, 0.08, 0.8, 0, 0.89, 0, 0.012);
  box(g, 'wood', 2.44, 0.12, 0.03, 0, 0.79, 0.34);
  both((s) => {
    both((t) => box(g, 'metal_dark', 0.08, 0.85, 0.08, s * 1.18, 0.425, t * 0.31, 0.01));
    box(g, 'metal_dark', 0.05, 0.06, 0.6, s * 1.18, 0.7, 0);
  });
  box(g, 'wood', 2.36, 0.035, 0.62, 0, 0.25, 0);
  box(g, 'metal_dark', 2.4, 0.05, 0.05, 0, 0.22, 0.32);
  // under it: paint tins, a jerry can, a crate of offcuts
  for (const [x, m] of [[-0.95, 'cream_dark'], [-0.74, 'red']]) { turned(g, m, 'y', [x, 0.268, 0.08], [[0, 0.09], [0.18, 0.09]], 10); turned(g, 'metal_steel', 'y', [x, 0.448, 0.08], [[0, 0.095], [0.02, 0.09]], 10); }
  box(g, 'green', 0.16, 0.34, 0.3, 0.95, 0.44, 0.04, 0.02); box(g, 'green_dark', 0.05, 0.05, 0.18, 0.95, 0.63, 0.02);
  box(g, 'plank_a', 0.5, 0.2, 0.36, 0.2, 0.37, 0.05); onZ(g, 'gap', 0.2345, [[-0.04, 0.36, 0.44, 0.375]]); rod(g, 'plank_c', [0.05, 0.45, 0.05], [0.42, 0.56, 0], 0.08, 0.03);
  // drawers under the top
  both((s) => { box(g, 'red', 0.42, 0.14, 0.5, s * 0.62, 0.78, 0.13, 0.008); box(g, 'metal_steel', 0.16, 0.02, 0.025, s * 0.62, 0.79, 0.395); });
  // pegboard with every tool on its hook, and one hook empty
  box(g, 'wood', 2.6, 0.58, 0.03, 0, 1.21, -0.375); box(g, 'cream_dark', 2.5, 0.5, 0.012, 0, 1.21, -0.355);
  onZ(g, 'wood_dark', -0.3945, [-1.24, -0.43, 0.37, 1.18].map((x) => [x, 0.94, x + 0.06, 1.48]), -1); box(g, 'wood', 2.44, 0.12, 0.03, 0, 0.79, -0.34);
  const z = -0.335;
  rod(g, 'wood_light', [-1.05, 1.02, z], [-1.05, 1.33, z], 0.032, 0.026); box(g, 'metal_dark', 0.14, 0.055, 0.04, -1.05, 1.36, z);
  slab(g, 'metal_steel', [[-0.85, 1.12], [-0.4, 1.2], [-0.4, 1.32], [-0.85, 1.32]], z - 0.008, z + 0.004); box(g, 'orange', 0.12, 0.16, 0.03, -0.35, 1.26, z);
  for (const [x, h, m] of [[-0.18, 0.24, 'red'], [-0.08, 0.21, 'mustard'], [0.02, 0.18, 'red']]) { box(g, m, 0.035, 0.1, 0.03, x, 1.35, z); box(g, 'metal_steel', 0.012, h, 0.012, x, 1.3 - h / 2, z); }
  for (const [x, h] of [[0.18, 0.34], [0.28, 0.28], [0.37, 0.23]]) { box(g, 'metal_steel', 0.03, h, 0.012, x, 1.38 - h / 2, z); box(g, 'metal_steel', 0.06, 0.05, 0.016, x, 1.38, z); box(g, 'metal_steel', 0.055, 0.045, 0.016, x, 1.38 - h, z); }
  both((s) => rod(g, 'red', [0.56, 1.24, z], [0.56 + s * 0.05, 1.05, z], 0.026, 0.02)); both((s) => rod(g, 'metal_dark', [0.56 + s * 0.012, 1.24, z], [0.56 + s * 0.012, 1.36, z], 0.026, 0.02));
  turned(g, 'mustard', 'z', [0.85, 1.24, z - 0.02], [[0, 0.11], [0.05, 0.11]], 12); turned(g, 'cream_dark', 'z', [0.85, 1.24, z + 0.031], [[0, 0.055], [0.004, 0.055]], 10);
  box(g, 'metal_dark', 0.012, 0.04, 0.03, 1.1, 1.36, z);
  // the red toolbox, a vice and a job half done
  slab(g, 'red', [[-0.98, 0.93], [-0.48, 0.93], [-0.48, 1.08], [-0.56, 1.15], [-0.9, 1.15], [-0.98, 1.08]], -0.12, 0.16, 0.01);
  onZ(g, 'red_dark', 0.1645, [[-0.965, 1.055, -0.495, 1.065]]); both((s) => box(g, 'metal_steel', 0.04, 0.05, 0.012, -0.73 + s * 0.14, 1.06, 0.166));
  both((s) => box(g, 'metal_dark', 0.02, 0.05, 0.02, -0.73 + s * 0.09, 1.17, 0.02)); box(g, 'metal_dark', 0.22, 0.02, 0.025, -0.73, 1.2, 0.02);
  turned(g, 'metal_dark', 'y', [0.9, 0.93, 0.18], [[0, 0.11], [0.04, 0.1], [0.05, 0.06], [0.09, 0.06]], 10);
  box(g, 'teal', 0.16, 0.1, 0.2, 0.9, 1.06, 0.14, 0.012); box(g, 'teal', 0.18, 0.12, 0.05, 0.9, 1.09, 0.27, 0.01); box(g, 'teal', 0.18, 0.12, 0.05, 0.9, 1.09, 0.355, 0.01);
  for (const e of [0.298, 0.328]) box(g, 'metal_steel', 0.17, 0.035, 0.008, 0.9, 1.135, e);
  rod(g, 'metal_steel', [0.9, 1.05, 0.36], [0.9, 1.05, 0.47], 0.03); rod(g, 'metal_steel', [0.8, 1.01, 0.46], [1.0, 1.09, 0.46], 0.016);
  papers(g, 0.25, 0.93, 0.12, 0.2); rod(g, 'mustard', [0.4, 0.94, 0.2], [0.52, 0.94, 0.1], 0.014);
  turned(g, 'metal_steel', 'y', [0.02, 0.93, -0.08], [[0, 0.055], [0.05, 0.055], [0.055, 0.035], [0.12, 0.035]], 8);
  turned(g, 'blue', 'y', [-0.25, 0.93, -0.12], [[0, 0.045], [0.11, 0.045], [0.14, 0.015], [0.2, 0.01]], 8);
}

/* ---------------- metal lathe ---------------- */
{
  const g = 'lathe_full';
  for (const [x, w] of [[-0.78, 0.6], [0.84, 0.44]]) {
    box(g, 'lathe_dark', w, 0.08, 0.72, x, 0.04, 0, 0.012);
    box(g, 'lathe', w - 0.04, 0.64, 0.64, x, 0.4, 0, 0.03);
    onZ(g, 'lathe_dark', 0.3245, [[x - w / 2 + 0.09, 0.16, x + w / 2 - 0.09, 0.62]]); box(g, 'metal_steel', 0.03, 0.08, 0.02, x + w / 2 - 0.13, 0.42, 0.33);
    onZ(g, 'lathe_dark', -0.3245, range(4).map((i) => [x - w / 2 + 0.1, 0.24 + i * 0.07, x + w / 2 - 0.1, 0.27 + i * 0.07]), -1);
  }
  box(g, 'lathe_dark', 1.2, 0.05, 0.6, 0.06, 0.55, 0); box(g, 'metal_dark', 1.16, 0.02, 0.56, 0.06, 0.585, 0);
  box(g, 'lathe', 2.14, 0.17, 0.36, 0, 0.8, -0.02, 0.012);
  both((s) => prism(g, 'metal_steel', [[-0.05, 0.885], [0.05, 0.885], [0.03, 0.92], [-0.03, 0.92]].map(([z, y]) => [z + s * 0.11 - 0.02, y]), -0.5, 1.04));
  // headstock, its levers and the chuck gripping a bar
  slab(g, 'lathe', [[-1.08, 0.72], [-0.5, 0.72], [-0.5, 1.24], [-0.56, 1.32], [-1.02, 1.32], [-1.08, 1.24]], -0.3, 0.26, 0.018);
  onZ(g, 'lathe_light', 0.2645, [[-1.02, 0.82, -0.56, 1.22]]); box(g, 'cream', 0.2, 0.09, 0.008, -0.88, 1.15, 0.269); onZ(g, 'ink', 0.277, range(3).map((i) => [-0.96, 1.12 + i * 0.022, -0.82, 1.128 + i * 0.022]));
  for (const [x, y, a] of [[-0.66, 1.14, 0.5], [-0.92, 0.95, -0.6], [-0.72, 0.95, 0.3]]) { turned(g, 'metal_dark', 'z', [x, y, 0.262], [[0, 0.042], [0.03, 0.035]], 8); rod(g, 'metal_steel', [x, y, 0.29], [x + Math.sin(a) * 0.11, y + Math.cos(a) * 0.11, 0.31], 0.016); box(g, 'red', 0.035, 0.035, 0.035, x + Math.sin(a) * 0.12, y + Math.cos(a) * 0.12, 0.31); }
  turned(g, 'metal_steel', 'x', [-0.5, 1.12, -0.02], [[0, 0.1], [0.05, 0.1], [0.05, 0.16], [0.15, 0.16], [0.16, 0.14]], 14);
  range(3).forEach((i) => { const a = i * Math.PI * 2 / 3 + 0.5; rod(g, 'metal_dark', [-0.33, 1.12 + Math.sin(a) * 0.05, -0.02 + Math.cos(a) * 0.05], [-0.33, 1.12 + Math.sin(a) * 0.14, -0.02 + Math.cos(a) * 0.14], 0.05, 0.04, [1, 0, 0]); });
  turned(g, 'metal_steel', 'x', [-0.33, 1.12, -0.02], [[0, 0.045], [0.4, 0.045], [0.4, 0.03], [0.95, 0.03]], 10);
  // carriage with its handwheels, tool post, tailstock and lead screw
  box(g, 'lathe_light', 0.32, 0.07, 0.5, 0.14, 0.95, 0.03, 0.012); box(g, 'lathe', 0.32, 0.24, 0.07, 0.14, 0.8, 0.24, 0.01);
  box(g, 'metal_steel', 0.12, 0.05, 0.3, 0.14, 1.0, 0.08); box(g, 'metal_dark', 0.11, 0.08, 0.11, 0.14, 1.06, 0.12, 0.01); rod(g, 'metal_steel', [0.1, 1.09, 0.1], [0.06, 1.1, 0.02], 0.025);
  const wheel = (x, y, zz, r, axis) => { const p = axis === 'z' ? [x, y, zz] : [x, y, zz]; turned(g, 'metal_steel', axis, p, [[0, r], [0.022, r]], 12); turned(g, 'metal_dark', axis, axis === 'z' ? [x, y, zz + 0.02] : [x + 0.02, y, zz], [[0, r * 0.4], [0.03, r * 0.3]], 8); };
  wheel(0.08, 0.82, 0.285, 0.085, 'z'); rod(g, 'black', [0.08, 0.88, 0.31], [0.08, 0.88, 0.36], 0.022); wheel(0.14, 1.0, 0.3, 0.05, 'z');
  slab(g, 'lathe', [[0.66, 0.92], [1.0, 0.92], [0.98, 1.2], [0.7, 1.2]], -0.14, 0.1, 0.012); turned(g, 'metal_steel', 'x', [0.58, 1.12, -0.02], [[0, 0.02], [0.06, 0.05], [0.4, 0.05]], 10); wheel(1.0, 1.12, -0.02, 0.08, 'x');
  rod(g, 'metal_steel', [-0.5, 0.78, 0.2], [1.02, 0.78, 0.2], 0.026); rod(g, 'metal_steel', [-0.5, 0.73, 0.2], [1.02, 0.73, 0.2], 0.02);
  // splash guard and a work light
  box(g, 'lathe_dark', 1.45, 0.42, 0.02, 0.3, 0.99, -0.27); rod(g, 'metal_dark', [-0.6, 1.3, -0.2], [-0.4, 1.33, -0.1], 0.02); turned(g, 'mustard', 'y', [-0.36, 1.26, -0.08], [[0, 0.07], [0.06, 0.035], [0.09, 0.03]], 8); onYDown(g, 'glow_lamp', -0.36, 1.256, -0.08, 0.055);
}

/* ---------------- crates on a pallet ---------------- */
{
  const PL = ['plank_a', 'plank_b', 'plank_c'];
  let seed = 1;
  const pick = () => PL[(seed = (seed * 7 + 3) % 31) % 3];
  const crate = (g, w, h, d, x, y, z, mark = 0, a = 0) => place(() => {
    box(g, 'gap', w - 0.05, h - 0.02, d - 0.05, 0, h / 2, 0);
    const n = Math.round(h / 0.19), step = (h - 0.02) / n, m = Math.round(d / 0.2), lid = d / m;
    const [hw, hd] = [w / 2 - 0.018, d / 2 - 0.018];
    const by = { plank_a: [[], [], [], [], []], plank_b: [[], [], [], [], []], plank_c: [[], [], [], [], []] };
    range(n).forEach((i) => {
      const [lo, hi] = [0.01 + i * step + 0.006, 0.01 + (i + 1) * step - 0.006];
      by[pick()][0].push([-hw, lo, hw, hi]); by[pick()][1].push([-hw, lo, hw, hi]); by[pick()][2].push([-hd, lo, hd, hi]); by[pick()][3].push([-hd, lo, hd, hi]);
    });
    range(m).forEach((i) => by[pick()][4].push([-w / 2, -d / 2 + i * lid + 0.006, w / 2, -d / 2 + (i + 1) * lid - 0.006]));
    for (const [p, [f, b, r, l, t]] of Object.entries(by)) {
      if (f.length) onZ(g, p, hd, f); if (b.length) onZ(g, p, -hd, b, -1); if (r.length) onX(g, p, hw, r); if (l.length) onX(g, p, -hw, l, -1); if (t.length) onY(g, p, h, t);
    }
    // battens: posts at the corners, rails top and bottom, and a brace across the front and back
    both((s) => both((t) => box(g, 'batten', 0.1, h, 0.1, s * (w / 2 - 0.048), h / 2, t * (d / 2 - 0.048))));
    both((t) => { for (const e of [0.05, h - 0.05]) box(g, 'batten', w - 0.19, 0.09, 0.03, 0, e, t * (d / 2 - 0.013)); rod(g, 'batten', [-(w / 2 - 0.12), 0.1, t * (d / 2 - 0.011)], [w / 2 - 0.12, h - 0.1, t * (d / 2 - 0.011)], 0.08, 0.024, [0, 1, 0]); });
    both((s) => { for (const e of [0.05, h - 0.05]) box(g, 'batten', 0.03, 0.09, d - 0.19, s * (w / 2 - 0.013), e, 0); });
    // stencils: which way is up, and a shipping label
    const up = (cx, cy, k) => [[[k, cy - 0.09, cx - 0.018], [k, cy - 0.09, cx + 0.018], [k, cy + 0.02, cx + 0.018], [k, cy + 0.02, cx - 0.018]], [[k, cy + 0.02, cx - 0.055], [k, cy + 0.02, cx + 0.055], [k, cy + 0.09, cx + 0.004], [k, cy + 0.09, cx - 0.004]]];
    both((s) => quads(g, mark ? 'red_dark' : 'gap', [...up(-0.09, h / 2, s * (hw + 0.005)), ...up(0.07, h / 2, s * (hw + 0.005))], [s, 0, 0]));
    both((s) => { onX(g, 'paper', s * (hw + 0.005), [[0.2, h * 0.38, 0.38, h * 0.6]], s); onX(g, 'ink', s * (hw + 0.009), [[0.22, h * 0.52, 0.34, h * 0.545], [0.22, h * 0.45, 0.36, h * 0.47]], s); });
  }, x, y, z, a);
  const pallet = (g) => {
    for (const x of [-1.0, 0, 1.0]) box(g, 'plank_b', 0.12, 0.08, 1.5, x, 0.04, 0);
    range(7).forEach((i) => box(g, PL[i % 3], 2.2, 0.035, 0.17, 0, 0.0975, -0.69 + i * 0.23));
  };
  const P = 0.116;
  let g = 'crates_a';
  pallet(g); crate(g, 1.04, 0.95, 1.42, -0.54, P, 0); crate(g, 1.04, 0.95, 1.42, 0.54, P, 0, 1); crate(g, 1.1, 0.8, 1.08, -0.2, P + 0.952, 0.05, 1, 0.08);
  g = 'crates_b'; // one big crate, two small ones and a pair of sacks
  pallet(g); crate(g, 1.3, 1.12, 1.42, -0.42, P, 0, 1); crate(g, 0.74, 0.62, 0.72, 0.68, P, 0.36); crate(g, 0.74, 0.62, 0.68, 0.68, P, -0.36, 1); crate(g, 0.9, 0.64, 0.9, -0.5, P + 1.122, -0.08, 0, -0.16);
  for (const [y, z, m] of [[0.62, 0.16, 'cream_dark'], [0.62, -0.38, 'cream_dark'], [0.79, -0.08, 'cream']]) loft(g, m, [[-0.34, 0.5], [-0.26, 1], [0.26, 1], [0.34, 0.5]].map(([x, k]) => [[-0.22, 0.05], [-0.15, 0], [0.15, 0], [0.22, 0.05], [0.16, 0.18], [-0.16, 0.18]].map(([w, h]) => [0.68 + x, P + y + 0.01 + 0.09 + (h - 0.09) * k, z + w * k])));
  g = 'crates_c'; // drums beside a crate, and a box strapped on top
  pallet(g); crate(g, 1.12, 1.0, 1.42, 0.5, P, 0); crate(g, 0.98, 0.78, 1.1, 0.46, P + 1.002, 0, 1, 0.06);
  for (const [z, m, dark] of [[0.36, 'blue', 'teal_dark'], [-0.36, 'red', 'red_dark']]) { turned(g, m, 'y', [-0.62, P, z], [[0, 0.3], [0.3, 0.3], [0.32, 0.32], [0.34, 0.3], [0.6, 0.3], [0.62, 0.32], [0.64, 0.3], [0.92, 0.3]], 14); turned(g, dark, 'y', [-0.62, P + 0.92, z], [[0, 0.315], [0.03, 0.315]], 14); turned(g, 'metal_steel', 'y', [-0.62 + 0.18, P + 0.95, z], [[0, 0.04], [0.02, 0.035]], 8); }
}

/* ---------------- newspaper press ---------------- */
{
  const g = 'press_full';
  const side = [[-0.9, 0], [0.88, 0], [0.88, 0.5], [0.66, 0.78], [0.62, 1.55], [0.4, 1.98], [-0.05, 2.06], [-0.88, 1.96], [-0.9, 1.5]];
  both((s) => {
    const x = s * 1.6;
    prism(g, 'press', side, x - 0.09, x + 0.09, 0.022);
    for (const f of [-1, 1]) sheet(g, 'press_light', [[-0.7, 0.22], [0.66, 0.22], [0.52, 0.72], [0.46, 1.5], [0.3, 1.82], [-0.7, 1.82]].map(([z, y]) => [x + f * 0.0945, y, z]), [range(6)], () => [f, 0, 0]);
    for (const [y, z, r] of [[0.82, 0.32, 0.16], [0.82, -0.3, 0.16], [1.42, 0.14, 0.16], [1.5, -0.55, 0.13], [1.84, 0.1, 0.08]]) turned(g, 'metal_dark', 'x', [x + (s > 0 ? 0.095 : -0.145), y, z], [[0, r], [0.05, r * 0.85]], 12);
  });
  box(g, 'press_dark', 3.02, 0.36, 1.5, 0, 0.2, -0.04, 0.02); onZ(g, 'press', 0.7145, [[-1.4, 0.08, -0.06, 0.32], [0.06, 0.08, 1.4, 0.32]]);
  onZ(g, 'press', -0.7945, [[-1.4, 0.08, -0.06, 0.32], [0.06, 0.08, 1.4, 0.32]], -1);
  // cylinders: two that press, the one that carries the plates, inkers above
  for (const z of [-0.3, 0.32]) turned(g, 'metal_steel', 'x', [-1.51, 0.82, z], [[0, 0.24], [0.05, 0.24], [0.06, 0.29], [2.96, 0.29], [2.97, 0.24], [3.02, 0.24]], 16);
  turned(g, 'metal_steel', 'x', [-1.51, 1.4, 0.14], [[0, 0.24], [0.05, 0.24], [0.06, 0.29], [2.96, 0.29], [2.97, 0.24], [3.02, 0.24]], 16);
  range(4).forEach((k) => { // curved plates with their columns of type
    const x0 = -1.36 + k * 0.7, ring = (a, r) => [1.4 + Math.sin(a) * r, 0.14 + Math.cos(a) * r];
    range(3).forEach((i) => { const [a, b] = [-0.35 + i * 0.35, i * 0.35]; const [[y0, z0], [y1, z1]] = [ring(a, 0.297), ring(b, 0.297)], dir = [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)];
      quads(g, 'cream_dark', [[[x0, y0, z0], [x0 + 0.62, y0, z0], [x0 + 0.62, y1, z1], [x0, y1, z1]]], dir);
      const at = (t, x) => { const q = a + (b - a) * t; const c = 0.303 * Math.cos(0.175) / Math.cos(q - (a + b) / 2); return [x, 1.4 + Math.sin(q) * c, 0.14 + Math.cos(q) * c]; };
      const bar = (u0, u1, t0, t1) => [at(t0, x0 + u0), at(t0, x0 + u1), at(t1, x0 + u1), at(t1, x0 + u0)];
      quads(g, 'ink', i === 2 ? [bar(0.05, 0.57, 0.3, 0.75)] : [[0.05, 0.19], [0.24, 0.38], [0.43, 0.57]].map(([u, v]) => bar(u, v, 0.08, 0.92)), dir); });
  });
  turned(g, 'black', 'x', [-1.5, 1.78, 0.2], [[0, 0.1], [3, 0.1]], 10); turned(g, 'black', 'x', [-1.5, 1.62, -0.1], [[0, 0.08], [3, 0.08]], 8);
  prism(g, 'press_dark', [[0.0, 1.88], [0.34, 1.88], [0.3, 2.0], [-0.02, 2.04]], -1.5, 1.5); onY(g, 'metal_steel', 2.045, [[-1.3, 0.02, 1.3, 0.05]]);
  rows(9, 0.32, (x) => box(g, 'metal_trim', 0.05, 0.05, 0.04, x, 1.93, 0.35));
  // the roll of newsprint at the back, and the web down through the cylinders to the folder
  turned(g, 'paper', 'x', [-1.25, 1.5, -0.56], [[0, 0.33], [2.5, 0.33]], 16); turned(g, 'brown', 'x', [-1.51, 1.5, -0.56], [[0, 0.07], [3.02, 0.07]], 10);
  both((s) => turned(g, 'cream_dark', 'x', [s * 1.252 - 0.004, 1.5, -0.56], [[0, 0.22], [0.008, 0.22]], 16));
  rod(g, 'paper', [0, 1.2, -0.44], [0, 1.02, -0.02], 2.5, 0.008, [1, 0, 0]);
  rod(g, 'paper', [0, 0.72, 0.58], [0, 0.6, 0.72], 2.5, 0.008, [1, 0, 0]);
  // delivery table with folded papers riding down it
  place(() => {
    box(g, 'press_dark', 2.96, 0.05, 0.5, 0, 0, 0); rows(6, 0.5, (x) => box(g, 'metal_steel', 0.05, 0.014, 0.48, x, 0.03, 0));
    rows(5, 0.52, (x, i) => place(() => {
      box(g, 'paper', 0.36, 0.05 + (i % 2) * 0.03, 0.28, 0, 0.055, 0);
      const y = 0.0845 + (i % 2) * 0.015;
      onY(g, 'black', y, [[-0.15, -0.115, 0.15, -0.075]]); onY(g, 'grey', y, [[-0.15, -0.05, 0.02, 0.06]]); onY(g, 'ink', y, [...range(4).map((k) => [0.04, -0.05 + k * 0.03, 0.15, -0.035 + k * 0.03]), [-0.15, 0.08, 0.15, 0.09], [-0.15, 0.105, 0.1, 0.115]]);
    }, x, 0, 0.02 - (i % 3) * 0.05, (i % 2 ? 0.08 : -0.06)));
  }, 0, 0.55, 0.68, 0, 0.3);
  // drive side: a guarded gear and a handwheel. Other side: the operator's box
  turned(g, 'red', 'x', [-1.9, 0.82, 0.0], [[0, 0.42], [0.03, 0.45], [0.2, 0.45]], 16); turned(g, 'press_dark', 'x', [-1.925, 0.82, 0], [[0, 0.18], [0.03, 0.2]], 12);
  box(g, 'press_dark', 0.36, 0.42, 0.5, -1.87, 0.21, -0.45, 0.02); onZ(g, 'black', -0.196, range(4).map((i) => [-2.0, 0.12 + i * 0.06, -1.74, 0.15 + i * 0.06]));
  box(g, 'soot', 0.3, 0.62, 0.46, 1.86, 1.12, 0.28, 0.018); box(g, 'metal_dark', 0.1, 0.82, 0.12, 1.86, 0.41, 0.28); box(g, 'metal_dark', 0.28, 0.03, 0.36, 1.86, 0.015, 0.28);
  onX(g, 'cream', 2.0145, [[0.12, 1.3, 0.44, 1.38]]); onX(g, 'ink', 2.0185, [[0.15, 1.33, 0.36, 1.35]]);
  for (const [z, y, m] of [[0.16, 1.2, 'green'], [0.28, 1.2, 'mustard'], [0.4, 1.2, 'red']]) turned(g, m, 'x', [2.01, y, z], [[0, 0.04], [0.03, 0.034]], 8);
  turned(g, 'red', 'x', [2.01, 1.0, 0.28], [[0, 0.03], [0.03, 0.03], [0.03, 0.065], [0.06, 0.055]], 10);
  onZ(g, 'glow_amber', 0.515, [[1.76, 1.3, 1.82, 1.35]]); onZ(g, 'glow_screen', 0.515, [[1.88, 1.3, 1.94, 1.35]]);
}

/* ---------------- rooftop air conditioning ---------------- */
{
  const g = 'ac_unit';
  for (const x of [-1.2, 0, 1.2]) box(g, 'metal_dark', 0.14, 0.12, 1.76, x, 0.06, 0);
  box(g, 'body', 2.96, 1.18, 1.76, 0, 0.71, 0, 0.025);
  box(g, 'body_dark', 3.0, 0.07, 1.8, 0, 1.33, 0, 0.012);
  both((s) => { box(g, 'body_dark', 0.05, 1.12, 0.03, s * 1.42, 0.71, 0.885); box(g, 'body_dark', 0.05, 1.12, 0.03, s * 1.42, 0.71, -0.885); });
  // a louvred coil on one half of the front, doors on the other
  onZ(g, 'soot', 0.8845, [[-1.34, 0.22, 0.24, 1.2]]);
  range(9).forEach((i) => box(g, 'body', 1.6, 0.05, 0.03, -0.55, 0.27 + i * 0.108, 0.9, 0, -0.5));
  box(g, 'body_dark', 0.04, 1.1, 0.04, -0.55, 0.71, 0.905);
  for (const x of [0.58, 1.11]) { box(g, 'door', 0.5, 1.0, 0.02, x, 0.71, 0.89, 0.008); box(g, 'metal_dark', 0.03, 0.14, 0.03, x + 0.18, 0.72, 0.91); }
  box(g, 'mustard', 0.14, 0.12, 0.008, 0.52, 1.05, 0.904); onZ(g, 'soot', 0.912, [[0.505, 1.02, 0.535, 1.08]]);
  // the back has its own grille, pipes and a switch box
  onZ(g, 'soot', -0.8845, range(8).map((i) => [-0.4, 0.3 + i * 0.1, 1.2, 0.35 + i * 0.1]), -1);
  box(g, 'body_dark', 0.36, 0.46, 0.12, -1.0, 0.8, -0.92, 0.012);
  for (const x of [-0.72, -0.62]) { rod(g, 'orange', [x, 0.5, -0.9], [x, 0.03, -0.9], 0.045); }
  both((s) => onX(g, 'body_dark', s * 1.4845, [[-0.7, 0.22, 0.7, 0.24], [-0.7, 1.18, 0.7, 1.2], [-0.7, 0.24, -0.68, 1.18], [0.68, 0.24, 0.7, 1.18], [-0.68, 0.7, 0.68, 0.715]], s));
  for (const x of [-0.72, 0.72]) {
    turned(g, 'body_dark', 'y', [x, 1.36, 0], [[0, 0.64], [0.1, 0.6], [0.14, 0.6]], 18);
    turned(g, 'black', 'y', [x, 1.495, 0], [[0, 0.54], [0.006, 0.54]], 18);
    range(5).forEach((i) => { const a = i * Math.PI * 0.4 + x; rod(g, 'metal_steel', [x + Math.cos(a) * 0.1, 1.508, Math.sin(a) * 0.1], [x + Math.cos(a) * 0.5, 1.508, Math.sin(a) * 0.5], 0.19, 0.008, [Math.sin(a), 0.25, -Math.cos(a)]); });
    turned(g, 'metal_dark', 'y', [x, 1.5, 0], [[0, 0.12], [0.03, 0.09]], 10);
    both((s) => { box(g, 'metal_dark', 1.16, 0.016, 0.02, x, 1.54, s * 0.2); box(g, 'metal_dark', 0.02, 0.016, 1.16, x + s * 0.2, 1.535, 0); });
  }
}

/* ---------------- water tower ---------------- */
{
  const g = 'tank_tower', S = 20, tau = Math.PI * 2;
  both((s) => both((t) => { box(g, 'metal_dark', 0.3, 0.04, 0.3, s * 0.85, 0.02, t * 0.85); box(g, 'metal_steel', 0.13, 0.86, 0.13, s * 0.85, 0.45, t * 0.85); }));
  both((t) => both((s) => { rod(g, 'metal_dark', [-s * 0.82, 0.12, t * 0.85], [s * 0.82, 0.8, t * 0.85], 0.045, 0.02); rod(g, 'metal_dark', [t * 0.85, 0.12, -s * 0.82], [t * 0.85, 0.8, s * 0.82], 0.045, 0.02); }));
  both((s) => box(g, 'metal_steel', 2.3, 0.12, 0.12, 0, 0.88, s * 0.85));
  rows(5, 0.5, (x) => box(g, 'wood_dark', 0.14, 0.1, 2.5 - Math.abs(x) * 0.7, x, 0.97, 0));
  const ring = (i, r, y) => { const a = (i / S) * tau; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  onYDown(g, 'wood_dark', 0, 1.02, 0, 1.24);
  for (const [k, m] of ['wood', 'wood_light', 'wood_dark'].entries()) { // staves in three shades
    const list = range(S * 2).filter((i) => [0, 1, 0, 0, 2, 1, 0, 1, 0, 2, 0, 1, 1][i % 13] === k);
    sheet(g, m, list.flatMap((i) => [ring(i / 2, 1.3, 1.02), ring(i / 2 + 0.47, 1.3, 1.02), ring(i / 2 + 0.47, 1.25, 3.06), ring(i / 2, 1.25, 3.06)]), list.map((_, i) => range(4).map((j) => i * 4 + j)), (p) => [p[0], 0, p[2]]);
  }
  turned(g, 'gap', 'y', [0, 1.03, 0], [[0, 1.27], [2.0, 1.222]], S);
  for (const y of [1.14, 1.44, 1.78, 2.16, 2.58, 2.96]) { const r = 1.322 - (y - 1.02) * 0.0245; turned(g, 'metal_dark', 'y', [0, y, 0], [[0, r], [0.045, r - 0.001]], S); }
  turned(g, 'wood_dark', 'y', [0, 3.0, 0], [[0, 1.4], [0.04, 1.4], [0.6, 0.12], [0.64, 0.12]], 16);
  range(16).forEach((i) => { const a = ((i + 0.5) / 16) * tau; rod(g, 'metal_dark', [Math.cos(a) * 1.4, 3.05, Math.sin(a) * 1.4], [Math.cos(a) * 0.13, 3.62, Math.sin(a) * 0.13], 0.035, 0.03); });
  turned(g, 'metal_steel', 'y', [0, 3.62, 0], [[0, 0.16], [0.05, 0.12], [0.1, 0.02]], 8);
  // ladder up the front, feed pipe down the middle
  both((s) => rod(g, 'metal_steel', [0.3 + s * 0.17, 0.02, 1.37], [0.3 + s * 0.17, 3.1, 1.33], 0.035)); range(10).forEach((i) => box(g, 'metal_steel', 0.34, 0.025, 0.025, 0.3, 0.3 + i * 0.3, 1.365 - i * 0.004));
  turned(g, 'orange', 'y', [0, 0, 0], [[0, 0.16], [0.04, 0.16], [0.04, 0.09], [1.0, 0.09]], 10);
  box(g, 'cream', 0.5, 0.34, 0.03, -0.35, 2.36, 1.24); onZ(g, 'blue', 1.2595, [[-0.55, 2.42, -0.15, 2.46], [-0.55, 2.28, -0.3, 2.32], [-0.55, 2.35, -0.2, 2.38]]);
}

/* ---------------- satellite dish ---------------- */
{
  const g = 'dish_full';
  box(g, 'soot', 1.2, 0.1, 1.2, 0, 0.05, 0, 0.015); box(g, 'metal_dark', 0.7, 0.05, 0.7, 0, 0.125, 0);
  both((s) => both((t) => { turned(g, 'metal_steel', 'y', [s * 0.27, 0.15, t * 0.27], [[0, 0.03], [0.03, 0.025]], 6); }));
  turned(g, 'metal_steel', 'y', [0, 0.15, 0], [[0, 0.16], [0.05, 0.11], [1.0, 0.1], [1.02, 0.15], [1.12, 0.15]], 10);
  both((s) => { rod(g, 'metal_dark', [s * 0.4, 0.1, 0], [0, 0.7, 0], 0.05); rod(g, 'metal_dark', [0, 0.1, s * 0.4], [0, 0.7, 0], 0.05, 0.05, [1, 0, 0]); });
  both((s) => box(g, 'metal_dark', 0.05, 0.5, 0.2, s * 0.17, 1.45, -0.06, 0.01)); turned(g, 'metal_trim', 'x', [-0.22, 1.6, -0.06], [[0, 0.05], [0.44, 0.05]], 8);
  rod(g, 'metal_steel', [0, 0.95, -0.12], [0, 1.45, -0.31], 0.06); rod(g, 'metal_trim', [0, 1.4, -0.3], [0, 1.93, -0.25], 0.035); // the ram that tips it
  box(g, 'cream', 0.3, 0.4, 0.18, 0, 0.62, 0.17, 0.012); onZ(g, 'cream_line', 0.2645, range(3).map((i) => [-0.09, 0.5 + i * 0.04, 0.09, 0.515 + i * 0.04])); rod(g, 'black', [0.08, 0.42, 0.18], [0.3, 0.12, 0.3], 0.025);
  place(() => {
    const [n, r] = [18, [0.16, 0.5, 0.8, 1.02]], hgt = [0, 0.1, 0.27, 0.46];
    turned(g, 'white', 'y', [0, 0, 0], [...r.map((q, i) => [hgt[i], q]), [0.49, 1.02], [0.47, 0.985], [0.3, 0.78], [0.13, 0.48], [0.04, 0.12]], n);
    // panel seams inside, ribs behind
    range(6).forEach((i) => { const a = i * Math.PI / 3 + Math.PI / 18, p = (q, y) => [Math.cos(a) * q, y, Math.sin(a) * q];
      for (const [[q, y], [v, w]] of [[[0.14, -0.02], [0.5, 0.075]], [[0.5, 0.075], [0.8, 0.245]], [[0.8, 0.245], [1.0, 0.43]]]) rod(g, 'white_dark', p(q, y), p(v, w), 0.03, 0.05, [-Math.sin(a), 0, Math.cos(a)]); });
    for (const [q, y] of [[0.63, 0.222], [0.3, 0.095]]) range(n).forEach((i) => { const p = (k, e) => [Math.cos(k / n * Math.PI * 2) * e, y + (e - q) * 0.52, Math.sin(k / n * Math.PI * 2) * e]; quads(g, 'white_dark', [[p(i, q), p(i + 1, q), p(i + 1, q + 0.02), p(i, q + 0.02)]], [0, 1, 0]); });
    turned(g, 'metal_dark', 'y', [0, -0.1, 0], [[0, 0.14], [0.12, 0.2]], 10);
    range(3).forEach((i) => { const a = i * Math.PI * 2 / 3 + 0.5; rod(g, 'metal_steel', [Math.cos(a) * 0.84, 0.36, Math.sin(a) * 0.84], [Math.cos(a) * 0.05, 1.12, Math.sin(a) * 0.05], 0.028); });
    turned(g, 'red', 'y', [0, 1.0, 0], [[0, 0.045], [0.06, 0.09], [0.2, 0.09], [0.24, 0.05]], 10); turned(g, 'cream', 'y', [0, 0.95, 0], [[0, 0.07], [0.05, 0.03]], 8);
  }, 0, 1.65, 0, 0, 0.8);
}

/* ---------------- the hand-dressed shops (shopInteriorKit.ts, laundromatInterior.ts, fenceInterior.ts) ---------------- */
// `paint`, `paint_dark`, `trim`, `cloth_a/b`, `stock_a/b/c` are recoloured by each shop. Runs are a metre long and stretch.
/** A framed panel in a face at z = 0, looking to +z: rails proud of a sunk middle, inside x0..x1, y0..y1 */
const framed = (g, m, dark, x0, x1, y0, y1, z, dir = 1, rail = 0.07) => {
  onZ(g, dark, z + dir * 0.002, [[x0 + rail, y0 + rail, x1 - rail, y1 - rail]], dir);
  for (const [a, b, c, d] of [[x0, y0, x1, y0 + rail], [x0, y1 - rail, x1, y1], [x0, y0 + rail, x0 + rail, y1 - rail], [x1 - rail, y0 + rail, x1, y1 - rail]]) box(g, m, c - a, d - b, 0.018, (a + c) / 2, (b + d) / 2, z + dir * 0.009);
  onZ(g, m, z + dir * 0.004, [[x0 + rail + 0.035, y0 + rail + 0.035, x1 - rail - 0.035, y1 - rail - 0.035]], dir);
};
{ // the counter: panels to the customer, open shelves with bags and a cash drawer behind
  const g = 'shop_counter';
  box(g, 'soot', 1, 0.1, 1.14, 0, 0.05, 0);
  box(g, 'paint', 1, 0.96, 0.05, 0, 0.58, 0.605); // front
  framed(g, 'paint', 'paint_dark', -0.49, 0.49, 0.12, 0.9, 0.63);
  box(g, 'trim', 1, 0.045, 0.03, 0, 0.94, 0.645); box(g, 'trim', 1, 0.03, 0.02, 0, 0.115, 0.64);
  box(g, 'paint_dark', 1, 0.03, 1.2, 0, 0.115, 0); box(g, 'paint_dark', 1, 0.025, 1.16, 0, 0.5, 0);
  for (const s of [-1, 1]) box(g, 'paint', 0.03, 0.95, 1.2, s * 0.485, 0.585, -0.02);
  box(g, 'paint', 1, 0.12, 0.04, 0, 1.0, -0.6);
  box(g, 'paint', 0.88, 0.13, 0.03, 0, 0.88, -0.61); box(g, 'trim', 0.2, 0.025, 0.03, 0, 0.89, -0.64);
  box(g, 'paper', 0.26, 0.16, 0.34, -0.26, 0.21, -0.35); box(g, 'plank_b', 0.3, 0.2, 0.36, 0.2, 0.23, -0.36); onZ(g, 'cream', -0.545, [[0.12, 0.2, 0.28, 0.26]], -1);
  range(5).forEach((i) => box(g, i % 2 ? 'plank_a' : 'plank_b', 0.24, 0.022, 0.3, -0.24 + (i % 2) * 0.012, 0.525 + i * 0.022, -0.36)); // paper bags
  box(g, 'red_dark', 0.1, 0.24, 0.26, 0.12, 0.635, -0.38); box(g, 'teal_dark', 0.08, 0.22, 0.26, 0.22, 0.625, -0.38); box(g, 'mustard', 0.07, 0.2, 0.25, 0.31, 0.615, -0.38);
  box(g, 'top', 1, 0.06, 1.44, 0, 1.08, 0, 0); box(g, 'trim', 1, 0.03, 1.452, 0, 1.075, 0);
}
{ // outside to +x
  const g = 'shop_counter_end';
  box(g, 'paint', 0.03, 0.98, 1.26, 0, 0.56, 0); box(g, 'soot', 0.03, 0.09, 1.16, -0.02, 0.05, 0);
  place(() => { framed(g, 'paint', 'paint_dark', -0.62, -0.005, 0.12, 0.98, 0.015); framed(g, 'paint', 'paint_dark', 0.005, 0.62, 0.12, 0.98, 0.015); }, 0, 0, 0, Math.PI / 2);
  box(g, 'trim', 0.045, 0.045, 1.28, 0.012, 0.94, 0); box(g, 'top', 0.05, 0.06, 1.44, 0.015, 1.08, 0); box(g, 'trim', 0.05, 0.03, 1.452, 0.02, 1.075, 0);
}
{ // heavy cloth in pleats, gathered at the hooks and fuller at the hem; a hem band and a chain weight
  const g = 'shop_curtain', n = 12, levels = [[2.5, 0.022, 0], [2.36, 0.036, 0.3], [1.3, 0.05, 0.5], [0.16, 0.066, 0.8], [0.03, 0.068, 0.8]];
  const at = (i, [y, a, w]) => [-0.5 + i / n + (i % n ? Math.sin(i * 2.4) * 0.014 * w : 0), y, (i % 2 ? a : -a) * (0.8 + 0.2 * Math.cos(i % n * 1.7))];
  for (const dir of [1, -1]) for (const [k, m] of ['cloth_a', 'cloth_a_lo', 'cloth_b', 'cloth_b_lo'].entries()) {
    const list = [];
    levels.slice(1).forEach((lo, j) => range(n).forEach((i) => { const c = (Math.floor(i / 2) % 2) * 2 + (i % 2); if (c === k) list.push([at(i, lo), at(i + 1, lo), at(i + 1, levels[j]), at(i, levels[j])]); }));
    quads(g, m, list, [0, 0, dir]);
  }
  turned(g, 'metal_steel', 'x', [-0.5, 2.56, 0], [[0, 0.017], [1, 0.017]], 6);
  range(6).forEach((i) => box(g, 'metal_dark', 0.012, 0.075, 0.05, -0.5 + (i + 0.5) / 6, 2.535, 0));
}
/* stock: a metre of it, front to +z, in runs of three as the shelves are filled */
const run3 = (i) => ['stock_a', 'stock_b', 'stock_c'][Math.floor(i / 3) % 3];
// (nobody sees the backs of the round ones, so only the four sides towards the room are drawn)
const shown = (g, m, x, z, prof) => { const p = (k, r) => { const a = (k * 60 - 30) * Math.PI / 180; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; };
  const list = prof.slice(1).flatMap(([y1, r1], j) => range(4).map((k) => { const [y0, r0] = prof[j]; return [[p(k, r0), y0], [p(k + 1, r0), y0], [p(k + 1, r1), y1], [p(k, r1), y1]].map(([[u, w], y]) => [u, y, w]); }));
  sheet(g, m, list.flat(), list.map((_, i) => range(4).map((k) => i * 4 + k)), (q) => [q[0] - x, 0, q[2] - z]); };
range(18).forEach((i) => { // tins, two high
  const g = 'shop_tins', k = i % 9, y = i > 8 ? 0.132 : 0, x = (k - 4) * 0.111;
  shown(g, run3(k + (i > 8 ? 3 : 0)), x, 0, [[y, 0.049], [y + 0.11, 0.049]]); shown(g, 'metal_steel', x, 0, [[y + 0.11, 0.051], [y + 0.128, 0.051]]);
  sheet(g, 'metal_steel', range(6).map((q) => { const a = (q * 60 - 30) * Math.PI / 180; return [x + Math.cos(a) * 0.051, y + 0.128, Math.sin(a) * 0.051]; }), [range(6)], () => [0, 1, 0]);
  onZ(g, 'cream', 0.0515, [[x - 0.022, y + 0.03, x + 0.022, y + 0.08]]);
});
range(10).forEach((i) => { // packets of three sizes, now and then one pulled forward
  const g = 'shop_boxes', h = [0.24, 0.2, 0.27][Math.floor(i / 3) % 3], x = (i - 4.5) * 0.1, z = i % 7 === 4 ? 0.02 : 0;
  box(g, run3(i), 0.09, h, 0.13, x, h / 2, z);
  onZ(g, 'cream', z + 0.0665, [[x - 0.045, h * 0.62, x + 0.045, h * 0.8]]); onZ(g, 'ink', z + 0.0665, [[x - 0.022, h * 0.22, x + 0.022, h * 0.45]]);
});
range(11).forEach((i) => { // bottles
  const g = 'shop_bottles', x = (i - 5) * 0.091, k = Math.floor(i / 3) % 3, h = [0.29, 0.25, 0.28][k], r = [0.034, 0.04, 0.036][k];
  shown(g, run3(i), x, 0, [[0, r], [h * 0.58, r], [h * 0.74, 0.014], [h * 0.92, 0.014]]);
  shown(g, 'metal_trim', x, 0, [[h * 0.9, 0.018], [h, 0.016]]); onY(g, 'metal_trim', h, [[x - 0.013, -0.013, x + 0.013, 0.013]]);
  shown(g, 'cream', x, 0, [[h * 0.16, r + 0.002], [h * 0.42, r + 0.002]]);
});
{ // the end of a shelf unit: pegboard with packets on hooks. One metre square, front to +z
  const g = 'shop_pegs';
  box(g, 'paint', 1, 1, 0.02, 0, 0.5, 0.01); both((s) => box(g, 'paint', 0.05, 1, 0.045, s * 0.475, 0.5, 0.022)); box(g, 'trim', 1, 0.05, 0.05, 0, 0.975, 0.025);
  onZ(g, 'paint_dark', 0.0215, range(40).map((i) => { const x = -0.4 + (i % 8) * 0.114, y = 0.1 + Math.floor(i / 8) * 0.2; return [x - 0.008, y - 0.008, x + 0.008, y + 0.008]; }));
  range(9).forEach((i) => { const x = (i % 3 - 1) * 0.29, y = 0.07 + Math.floor(i / 3) * 0.3; box(g, 'metal_steel', 0.012, 0.012, 0.1, x, y + 0.235, 0.07);
    range(2).forEach((j) => { box(g, run3(i * 3 + Math.floor(i / 3) * 3), 0.2, 0.2, 0.02, x, y + 0.11, 0.05 + j * 0.035); }); onZ(g, 'cream', 0.0965, [[x - 0.1, y + 0.17, x + 0.1, y + 0.21]]); onZ(g, 'ink', 0.0965, [[x - 0.05, y + 0.06, x + 0.05, y + 0.12]]); });
}
{ // the closed side of a cabinet, a metre square, front to +z
  const g = 'shop_side';
  box(g, 'paint', 1, 1, 0.02, 0, 0.5, 0.01); framed(g, 'paint', 'paint_dark', -0.5, 0.5, 0.06, 0.5, 0.02); framed(g, 'paint', 'paint_dark', -0.5, 0.5, 0.5, 1, 0.02); box(g, 'soot', 1, 0.055, 0.03, 0, 0.0275, 0.014);
}
{ // the side or back of a drinks machine or a cooler: pressed ribs, louvres, a rating plate and a flex
  const g = 'shop_steel_side';
  box(g, 'paint', 1, 1, 0.02, 0, 0.5, 0.01, 0); both((s) => box(g, 'trim', 0.04, 1, 0.045, s * 0.48, 0.5, 0.022)); box(g, 'trim', 1, 0.03, 0.045, 0, 0.985, 0.022); box(g, 'soot', 1, 0.06, 0.04, 0, 0.03, 0.02);
  rows(4, 0.19, (x) => box(g, 'paint', 0.09, 0.54, 0.018, x, 0.66, 0.028, 0.008));
  range(6).forEach((i) => box(g, 'paint_dark', 0.62, 0.02, 0.03, -0.1, 0.11 + i * 0.037, 0.026, 0, -0.5));
  box(g, 'metal_steel', 0.13, 0.06, 0.008, 0.32, 0.27, 0.024); onZ(g, 'ink', 0.0285, range(3).map((i) => [0.27, 0.252 + i * 0.015, 0.37, 0.258 + i * 0.015]));
  both((s) => range(4).forEach((i) => box(g, 'metal_dark', 0.014, 0.008, 0.01, s * 0.48, 0.14 + i * 0.25, 0.048)));
}
{ // a glass cooler door, a metre by a metre
  const g = 'shop_cool_door';
  both((s) => { box(g, 'metal_steel', 0.055, 1, 0.05, s * 0.4725, 0.5, 0.025); box(g, 'black', 0.014, 0.93, 0.03, s * 0.44, 0.5, 0.02); });
  for (const y of [0.02, 0.98]) box(g, 'metal_steel', 1, 0.04, 0.05, 0, y, 0.025);
  box(g, 'black', 0.03, 0.22, 0.05, 0.43, 0.52, 0.085); both((s) => box(g, 'black', 0.03, 0.02, 0.06, 0.43, 0.52 + s * 0.1, 0.06));
  quads(g, 'glass_pane', [[[-0.43, 0.04, 0.03], [0.43, 0.04, 0.03], [0.43, 0.96, 0.03], [-0.43, 0.96, 0.03]]], [0, 0, 1]);
}
{ // a diner booth's bench, front to +z
  const g = 'shop_booth', w = 2.1;
  box(g, 'metal_dark', w - 0.1, 0.1, 0.46, 0, 0.05, 0); box(g, 'paint_dark', w - 0.03, 0.26, 0.5, 0, 0.23, 0); box(g, 'metal_steel', w, 0.035, 0.53, 0, 0.115, 0);
  rows(7, 0.292, (x) => { // stuffed channels, seat and back
    loft(g, 'paint', [-1, -0.7, 0.7, 1].map((k) => { const i = Math.abs(k) === 1 ? 0.022 : 0; return [[-0.11, 0.36], [0.27 - i, 0.36], [0.285 - i, 0.43], [0.25 - i, 0.485 - i], [-0.11, 0.47 - i]].map(([z, y]) => [x + k * 0.143, y, z]); }));
    loft(g, 'paint', [-1, -0.7, 0.7, 1].map((k) => { const i = Math.abs(k) === 1 ? 0.02 : 0; return [[-0.24, 0.42], [-0.075 - i, 0.42], [-0.05 - i, 0.7], [-0.09 - i, 1.0], [-0.24, 1.0]].map(([z, y]) => [x + k * 0.143, y, z]); }));
  });
  box(g, 'paint_dark', w, 0.7, 0.04, 0, 0.68, -0.255); framed(g, 'paint', 'paint_dark', -w / 2, 0, 0.36, 1.02, -0.262, -1); framed(g, 'paint', 'paint_dark', 0, w / 2, 0.36, 1.02, -0.262, -1);
  box(g, 'cream', w + 0.02, 0.11, 0.2, 0, 1.075, -0.17, 0.02); box(g, 'cream', w, 0.022, 0.03, 0, 0.485, 0.262);
  both((s) => { prism(g, 'paint_dark', [[-0.28, 0.1], [0.27, 0.1], [0.27, 0.5], [-0.03, 0.56], [-0.09, 1.02], [-0.28, 1.02]], s * w / 2 - 0.012, s * w / 2 + 0.012); });
}
{ // its table
  const g = 'shop_booth_table', w = 1.9;
  box(g, 'white', w, 0.035, 0.8, 0, 0.7825, 0, 0.008); box(g, 'metal_steel', w + 0.02, 0.05, 0.82, 0, 0.752, 0); both((s) => onZ(g, 'metal_dark', s * 0.4115, [[-0.94, 0.748, 0.94, 0.756]], s));
  onY(g, 'cream_dark', 0.802, [[-0.86, -0.34, 0.86, -0.325], [-0.86, 0.325, 0.86, 0.34], [-0.86, -0.34, -0.845, 0.34], [0.845, -0.34, 0.86, 0.34]]);
  both((s) => { turned(g, 'metal_steel', 'y', [s * 0.55, 0, 0], [[0, 0.2], [0.025, 0.2], [0.06, 0.06], [0.1, 0.045], [0.7, 0.045], [0.73, 0.12]], 8); });
}
{ // a ship's wheel on the wall, middle at the origin
  const g = 'shop_wheel', n = 8, tau = Math.PI * 2, ring = (r, z, k) => [Math.cos((k / 16) * tau) * r, Math.sin((k / 16) * tau) * r, z];
  for (const [k, m] of ['wood_light', 'wood'].entries()) range(n).forEach((i) => { const a = i * 2 + k; loft(g, m, [a, a + 1].map((q) => [ring(0.35, 0.03, q), ring(0.35, 0.09, q), ring(0.38, 0.105, q), ring(0.43, 0.105, q), ring(0.46, 0.09, q), ring(0.46, 0.03, q)])); });
  range(16).forEach((q) => { const [a, b] = [ring(0.415, 0.107, q), ring(0.415, 0.107, q + 1)]; rod(g, 'metal_trim', a, b, 0.006, 0.02, [0, 0, 1]); });
  range(n).forEach((i) => { const a = (i / n) * tau + tau / 32, d = [Math.cos(a), Math.sin(a), 0], p = (r) => [d[0] * r, d[1] * r, 0.06];
    const lathe = [[0.07, 0.022], [0.16, 0.03], [0.24, 0.018], [0.34, 0.024], [0.46, 0.016], [0.5, 0.026], [0.57, 0.024], [0.6, 0.012]], u = [-d[1], d[0], 0];
    loft(g, 'wood', lathe.map(([r, t]) => range(6).map((j) => { const b = (j / 6) * tau; return [p(r)[0] + u[0] * Math.cos(b) * t, p(r)[1] + u[1] * Math.cos(b) * t, 0.06 + Math.sin(b) * t]; }))); });
  turned(g, 'wood_dark', 'z', [0, 0, 0], [[0, 0.12], [0.1, 0.12], [0.115, 0.1]], 8); turned(g, 'metal_trim', 'z', [0, 0, 0.11], [[0, 0.085], [0.02, 0.075], [0.045, 0.025]], 8);
}
{ // two crossed oars: leathers, painted tips, a lashing where they meet. Foot at y = 0
  const g = 'shop_oars';
  both((s) => { const t = 0.36 * s, at = (r, o, z) => [Math.sin(t) * r + Math.cos(t) * o, 0.86 + Math.cos(t) * r - Math.sin(t) * o, z + 0.035 + (s > 0 ? 0.045 : 0)];
    const cut = (m, list) => loft(g, m, list.map(([r, w, d]) => range(6).map((j) => { const a = (j / 6) * Math.PI * 2; return at(r, Math.cos(a) * w, Math.sin(a) * d); })));
    cut('wood_light', [[0.92, 0.012, 0.012], [0.9, 0.024, 0.024], [0.76, 0.02, 0.02], [0.74, 0.027, 0.027], [-0.3, 0.025, 0.025]]);
    cut('brown', [[0.36, 0.032, 0.032], [0.14, 0.032, 0.032]]); cut('metal_trim', [[0.385, 0.038, 0.038], [0.36, 0.038, 0.038]]);
    cut('wood_light', [[-0.28, 0.026, 0.026], [-0.4, 0.06, 0.018], [-0.6, 0.085, 0.012]]); cut('paint', [[-0.6, 0.086, 0.013], [-0.72, 0.09, 0.012]]); cut('cream', [[-0.72, 0.09, 0.012], [-0.75, 0.09, 0.012]]); cut('paint', [[-0.75, 0.09, 0.012], [-0.88, 0.08, 0.01]]); });
  range(4).forEach((i) => rod(g, 'plank_c', [-0.06, 0.83 + i * 0.02, 0.09], [0.06, 0.83 + i * 0.02, 0.09], 0.016, 0.1)); both((s) => box(g, 'metal_dark', 0.03, 0.05, 0.05, s * 0.2, 1.36, 0.025));
}
/** A sealed carton: seam, tape down each end, a label and an arrow */
const carton = (g, m, w, h, d, x, y, z, yaw = 0, mark = 'red') => place(() => {
  box(g, m, w, h, d, 0, h / 2, 0); onY(g, 'plank_c', h + 0.0015, [[-w / 2, -0.032, w / 2, 0.032]]); both((s) => { onX(g, 'plank_c', s * (w / 2 + 0.0015), [[-0.032, h * 0.68, 0.032, h]], s);
    onZ(g, 'cream', s * (d / 2 + 0.0015), [[-w * 0.34, h * 0.28, w * 0.06, h * 0.62]], s); onZ(g, 'ink', s * (d / 2 + 0.003), [[-w * 0.3, h * 0.48, -w * 0.02, h * 0.53], [-w * 0.3, h * 0.37, -w * 0.1, h * 0.42]], s);
    onZ(g, mark, s * (d / 2 + 0.0015), [[w * 0.2, h * 0.2, w * 0.24, h * 0.55], [w * 0.3, h * 0.2, w * 0.34, h * 0.55], [w * 0.17, h * 0.55, w * 0.37, h * 0.6], [-w / 2, h * 0.86, w / 2, h * 0.93]], s); });
}, x, y, z, yaw);
{ // stockroom shelving, 1.4 m long and a metre deep
  const g = 'shop_rack';
  both((s) => both((t) => box(g, 'metal_dark', 0.045, 1.98, 0.045, s * 0.675, 0.99, t * 0.475)));
  for (const y of [0.16, 0.85, 1.6]) { box(g, 'metal_steel', 1.36, 0.02, 0.96, 0, y, 0); both((t) => box(g, 'metal_dark', 1.36, 0.06, 0.02, 0, y - 0.01, t * 0.475)); }
  both((s) => { rod(g, 'metal_dark', [s * 0.675, 0.2, -0.46], [s * 0.675, 0.82, 0.46], 0.02); rod(g, 'metal_dark', [s * 0.675, 0.88, 0.46], [s * 0.675, 1.56, -0.46], 0.02); });
  carton(g, 'plank_a', 0.56, 0.42, 0.7, -0.34, 0.17, 0, 0.04); carton(g, 'plank_b', 0.5, 0.32, 0.62, 0.3, 0.17, 0.05, -0.08, 'teal'); carton(g, 'plank_c', 0.4, 0.2, 0.5, 0.32, 0.49, 0.03, 0.1, 'blue');
  carton(g, 'plank_b', 0.5, 0.36, 0.66, 0.36, 0.86, 0, 0.05, 'orange'); carton(g, 'plank_c', 0.44, 0.44, 0.6, -0.4, 0.86, 0.05, -0.06); 
  carton(g, 'plank_a', 0.46, 0.3, 0.6, -0.36, 1.61, 0, 0.08, 'green'); range(3).forEach((i) => box(g, i % 2 ? 'paper' : 'cream', 0.3, 0.07, 0.42, 0.06 + (i % 2) * 0.02, 1.645 + i * 0.07, 0)); turned(g, 'blue', 'y', [0.44, 1.61, 0.1], [[0, 0.11], [0.26, 0.12], [0.27, 0.13]], 8);
}
carton('shop_carton', 'plank_a', 0.6, 0.44, 0.5, 0, 0, 0, 0, 'orange');
carton('shop_carton_low', 'plank_b', 0.6, 0.3, 0.46, 0, 0, 0, 0, 'teal');
{ // a mop standing in its bucket
  const g = 'shop_mop';
  loft(g, 'mustard', [[0.05, 0.15, 0.12], [0.34, 0.2, 0.16]].map(([y, a, b]) => [[-a + 0.03, -b], [a - 0.03, -b], [a, -b + 0.03], [a, b - 0.03], [a - 0.03, b], [-a + 0.03, b], [-a, b - 0.03], [-a, -b + 0.03]].map(([x, z]) => [x, y, z])));
  box(g, 'gap', 0.32, 0.012, 0.24, 0, 0.342, 0); box(g, 'metal_steel', 0.2, 0.1, 0.3, 0.1, 0.4, 0, 0.01); both((s) => both((t) => turned(g, 'black', 'x', [s * 0.13 - 0.012, 0.03, t * 0.1], [[0, 0.03], [0.024, 0.03]], 6)));
  rod(g, 'wood_light', [-0.05, 0.3, 0], [-0.13, 1.5, -0.14], 0.03); box(g, 'cream_dark', 0.12, 0.14, 0.12, -0.05, 0.36, 0, 0.02);
}

await ba.asset.export(await finish(params.out));

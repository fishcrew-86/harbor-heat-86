// Home furniture for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session furniture_home script --params '{"out":"<abs path>/src/assets/models/art/furniture_home.glb"}' art/baku/furniture_home.js
// Each group is one model on its own origin: base on y = 0, front to +z. Material names set the finish (metal_, gloss_,
// glow_, glass_, else matte). furnitureArtHome.ts recolours seat, wood, trim and top to suit the room, with a lighter
// (_hi) and a darker (_lo) partner for each, so every piece keeps related shades whatever the room's colours are.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, loft, prism, rod, path, sheet, mesh, finish } = kit({
  seat: 0xb0543a, seat_lo: 0x7c3827, seat_hi: 0xc87a5e, wood: 0x7a4a2b, wood_lo: 0x4f2f1c, wood_hi: 0x9a6a44, trim: 0xb98a4a, metal_trim: 0xb98a4a, top: 0xe6ddc8, top_lo: 0xb8ae98,
  dark: 0x2b2a2c, black: 0x17181b, grey: 0x6d7276, cream: 0xefe6d0, paper: 0xf4efe0, ink: 0x5b5a5c, red: 0xb8402f, orange: 0xd9783a, amber: 0xe0a83c, teal: 0x2f8f8c, blue: 0x3f5f8c, green: 0x55784a, pink: 0xd77a8c, tan: 0xc49a68, skin: 0xd9a47c,
  metal_chrome: 0xb9c0c3, metal_dark: 0x3a3d42, metal_brass: 0xc79a4c, gloss_china: 0xeeece2, gloss_shade: 0xc9c8bf, gloss_body: 0xefe8d4, gloss_line: 0x8e8878, gloss_black: 0x191a1e, gloss_blue: 0x4f9fb4, gloss_deep: 0x2f7488,
  gloss_mirror: 0x9fb9c0, gloss_shine: 0xc9dade,
  glow_shade: 0xffe7b8, glow_rim: 0xf0c486, glow_white: 0xfff6e2, glow_screen: 0x47c9bd, glow_deep: 0x1f7f8c, glow_red: 0xff5a3c, glow_skin: 0xf0b98a, glow_hair: 0x3a2a30, glow_coat: 0x5a3f78, glow_gold: 0xffcf5a, glass_pane: 0xbfe0e6,
});
const range = (n) => [...Array(n).keys()];
const quad = (g, m, pts, dir) => sheet(g, m, pts, [[0, 1, 2, 3]], () => dir);
/** Flat marks: on top of something (y fixed), or on its front (z fixed) */
const mark = (g, m, w, d, x, y, z, yaw = 0) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  quad(g, m, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (i * w * c + j * d * s) / 2, y, z + (j * d * c - i * w * s) / 2]), [0, 1, 0]);
};
const plate = (g, m, w, h, x, y, z) => quad(g, m, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w / 2, y + j * h / 2, z]), [0, 0, 1]);
/** A rectangle with its corners cut off by `c` */
const cut = (w, d, c) => { const a = w / 2, b = d / 2; return [[a - c, -b], [a, c - b], [a, b - c], [a - c, b], [c - a, b], [-a, b - c], [-a, c - b], [c - a, -b]]; };
/** An upright body with cut corners; levels are [height, how far it draws in] */
const casing = (g, m, w, d, c, levels, x = 0, z = 0) => loft(g, m, levels.map(([y, i]) => cut(w - 2 * i, d - 2 * i, c).map(([u, v]) => [x + u, y, z + v])));
/** A stuffed cushion, fat round the middle. It lies flat, or stands facing +z when `up` */
function puff(g, m, w, h, d, x, y, z, { c = 0.06, i = 0.035, up = false, tilt = 0, yaw = 0, roll = 0 } = {}) {
  const t = up ? d : h, [ct, st, cy, sy, cr, sr] = [Math.cos(tilt), Math.sin(tilt), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
  return loft(g, m, [[-0.5, i], [-0.22, 0], [0.22, 0], [0.5, i]].map(([k, n]) => cut(w - 2 * n, (up ? h : d) - 2 * n, c).map(([u, v]) => {
    let [a, b, e] = up ? [u, v, k * t] : [u, k * t, v];
    [a, b] = [a * cr - b * sr, a * sr + b * cr];
    [b, e] = [b * ct - e * st, b * st + e * ct];
    [a, e] = [a * cy + e * sy, e * cy - a * sy];
    return [x + a, y + b, z + e];
  })));
}
/** The seam round a cushion's middle, the same shape as the cushion and a touch prouder */
const seam = (g, m, w, h, d, x, y, z, o = {}) => puff(g, m, w + 0.008, o.up ? h + 0.008 : 0.016, o.up ? 0.016 : d + 0.008, x, y, z, { ...o, i: 0.001 });
/** A tube bent into a level ring */
function hoop(g, m, R, r, x, y, z, n = 12) {
  const v = range(n).flatMap((i) => { const a = (i / n) * Math.PI * 2; return [[r, 0], [0, r], [-r, 0], [0, -r]].map(([o, u]) => [x + Math.cos(a) * (R + o), y + u, z + Math.sin(a) * (R + o)]); });
  mesh(g, m, v, range(n).flatMap((i) => range(4).map((k) => [i * 4 + k, i * 4 + (k + 1) % 4, ((i + 1) % n) * 4 + (k + 1) % 4, ((i + 1) % n) * 4 + k])));
}
/** Four of the same thing, mirrored to the corners */
const corners = (x, z, draw) => { for (const s of [-1, 1]) for (const t of [-1, 1]) draw(s * x, t * z, s, t); };
/** A typed sheet: a heading and lines of print */
function page(g, x, y, z, w, d, yaw = 0, head = 'red') {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (u, v) => [x + u * c + v * s, z + v * c - u * s];
  mark(g, 'paper', w, d, x, y, z, yaw);
  const [hx, hz] = at(-w * 0.08, -d * 0.36);
  mark(g, head, w * 0.66, d * 0.1, hx, y + 0.003, hz, yaw);
  for (const i of range(4)) { const [lx, lz] = at(i === 3 ? -w * 0.16 : 0, d * (-0.18 + i * 0.16)); mark(g, 'ink', w * (i === 3 ? 0.44 : 0.76), d * 0.04, lx, y + 0.003, lz, yaw); }
}
const mug = (g, m, x, y, z, side = 1) => {
  turned(g, m, 'y', [x, y, z], [[0, 0.034], [0.085, 0.04]], 8);
  mark(g, 'wood_lo', 0.045, 0.045, x, y + 0.088, z, 0.78);
  path(g, m, [[x + side * 0.036, y + 0.066, z], [x + side * 0.066, y + 0.056, z], [x + side * 0.062, y + 0.028, z], [x + side * 0.034, y + 0.02, z]], 0.014, 0.012, [0, 0, 1]);
};

// ---- sofa: two arms and as many 0.8 m seats as fit between them
box('sofa_seat', 'wood_lo', 0.8, 0.08, 0.92, 0, 0.12, 0);
box('sofa_seat', 'seat_lo', 0.8, 0.2, 0.98, 0, 0.26, 0.01, 0.02);
puff('sofa_seat', 'seat', 0.78, 0.18, 0.76, 0, 0.44, 0.13, { c: 0.05, i: 0.04 });
seam('sofa_seat', 'seat_lo', 0.78, 0, 0.76, 0, 0.44, 0.13, { c: 0.05 });
puff('sofa_seat', 'seat', 0.77, 0.48, 0.22, 0, 0.72, -0.31, { up: true, c: 0.07, i: 0.05, tilt: -0.16 });
box('sofa_seat', 'seat_lo', 0.8, 0.52, 0.12, 0, 0.56, -0.46, 0.03);
for (const x of [-0.17, 0.17]) turned('sofa_seat', 'seat_lo', 'z', [x, 0.76, -0.215], [[0, 0.024], [0.02, 0.014]], 6);
box('sofa_arm', 'seat', 0.25, 0.46, 1.03, 0, 0.37, 0, 0.03);
turned('sofa_arm', 'seat', 'z', [0, 0.6, -0.5], [[0, 0.1], [0.02, 0.135], [1, 0.135], [1.02, 0.1]], 12, 0.8);
turned('sofa_arm', 'seat_lo', 'z', [0, 0.6, 0.51], [[0, 0.095], [0.02, 0.075]], 12, 0.8);
turned('sofa_arm', 'metal_trim', 'z', [0, 0.6, 0.53], [[0, 0.02], [0.012, 0.012]], 6);
box('sofa_arm', 'seat_lo', 0.254, 0.02, 1.034, 0, 0.17, 0);
for (const z of [-0.42, 0.42]) turned('sofa_arm', 'wood', 'y', [0, 0, z], [[0, 0.025], [0.15, 0.045]], 8);
puff('sofa_pillow', 'trim', 0.4, 0.4, 0.14, 0, 0.7, 0, { up: true, c: 0.05, i: 0.06, tilt: -0.3, roll: 0.2 });
puff('sofa_pillow', 'top', 0.24, 0.24, 0.155, 0, 0.7, 0, { up: true, c: 0.005, i: 0.02, tilt: -0.3, roll: 0.985 });

// ---- armchairs: a club chair to match the sofa, and an open wooden frame with loose cushions
corners(0.29, 0.29, (x, z) => turned('armchair_club', 'wood', 'y', [x, 0, z], [[0, 0.022], [0.12, 0.04]], 6));
casing('armchair_club', 'seat_lo', 0.74, 0.72, 0.05, [[0.1, 0.03], [0.14, 0], [0.33, 0]]);
puff('armchair_club', 'seat', 0.5, 0.18, 0.62, 0, 0.42, 0.07, { c: 0.05 });
seam('armchair_club', 'seat_lo', 0.5, 0, 0.62, 0, 0.42, 0.07, { c: 0.05 });
puff('armchair_club', 'seat', 0.6, 0.6, 0.2, 0, 0.68, -0.25, { up: true, c: 0.13, i: 0.045, tilt: -0.12 });
puff('armchair_club', 'seat_lo', 0.68, 0.56, 0.1, 0, 0.6, -0.345, { up: true, c: 0.14, i: 0.02, tilt: -0.06 });
for (const [x, y] of [[-0.13, 0.8], [0.13, 0.8], [0, 0.68]]) turned('armchair_club', 'seat_lo', 'z', [x, y, -0.178 - (0.8 - y) * 0.1], [[0, 0.02], [0.02, 0.012]], 6);
for (const s of [-1, 1]) {
  box('armchair_club', 'seat', 0.13, 0.32, 0.66, s * 0.315, 0.46, 0.02, 0.02);
  turned('armchair_club', 'seat', 'z', [s * 0.32, 0.63, -0.32], [[0, 0.06], [0.02, 0.085], [0.68, 0.085], [0.7, 0.06]], 10, 0.8);
  turned('armchair_club', 'seat_lo', 'z', [s * 0.32, 0.63, 0.375], [[0, 0.058], [0.014, 0.044]], 10, 0.8);
}
for (const s of [-1, 1]) {
  const x = s * 0.34;
  rod('armchair_frame', 'wood', [x, 0, 0.33], [x, 0.6, 0.27], 0.05, 0.045);
  rod('armchair_frame', 'wood', [x, 0, -0.38], [x, 0.62, -0.22], 0.05, 0.045);
  loft('armchair_frame', 'wood_hi', [[-0.36, 0.028], [-0.3, 0.034], [0.18, 0.05], [0.33, 0.056], [0.38, 0.034]].map(([z, r]) => [[r, 0], [r, 0.03], [-r, 0.03], [-r, 0]].map(([u, v]) => [x + u, 0.6 + v + (z + 0.36) * 0.03, z])), 0.008);
  rod('armchair_frame', 'wood_lo', [x, 0.32, 0.31], [x, 0.27, -0.31], 0.06, 0.035, [0, 1, 0]);
  rod('armchair_frame', 'wood', [s * 0.24, 0.26, -0.28], [s * 0.24, 0.93, -0.41], 0.05, 0.03);
}
box('armchair_frame', 'wood_lo', 0.66, 0.06, 0.04, 0, 0.3, 0.3);
box('armchair_frame', 'wood_lo', 0.66, 0.05, 0.04, 0, 0.25, -0.3);
for (const y of [0.5, 0.7, 0.9]) box('armchair_frame', 'wood_hi', 0.52, 0.06, 0.022, 0, y, -0.325 - (y - 0.5) * 0.19, 0, -0.19);
puff('armchair_frame', 'seat', 0.6, 0.15, 0.62, 0, 0.42, 0.05, { c: 0.05, tilt: -0.05 });
seam('armchair_frame', 'seat_lo', 0.6, 0, 0.62, 0, 0.42, 0.05, { c: 0.05, tilt: -0.05 });
puff('armchair_frame', 'seat', 0.58, 0.52, 0.15, 0, 0.72, -0.25, { up: true, c: 0.05, tilt: -0.19 });
seam('armchair_frame', 'seat_lo', 0.58, 0.52, 0, 0, 0.72, -0.25, { up: true, c: 0.05, tilt: -0.19 });
for (const x of [-0.15, 0.15]) turned('armchair_frame', 'seat_lo', 'z', [x, 0.79, -0.196], [[0, 0.02], [0.018, 0.012]], 6);

// ---- chairs: swivel for offices, ladder-back for homes, chrome and vinyl for kitchens and cafes
for (const i of range(5)) {
  const a = (i / 5) * Math.PI * 2 + 0.3, [c, s] = [Math.cos(a), Math.sin(a)];
  rod('chair_office', 'metal_dark', [0, 0.115, 0], [c * 0.255, 0.075, s * 0.255], 0.045, 0.03, [0, 1, 0]);
  turned('chair_office', 'black', 'x', [c * 0.25 - 0.02, 0.03, s * 0.25], [[0, 0.03], [0.04, 0.03]], 6);
}
turned('chair_office', 'metal_dark', 'y', [0, 0.08, 0], [[0, 0.05], [0.07, 0.04], [0.071, 0.028], [0.34, 0.028]], 8);
box('chair_office', 'black', 0.26, 0.035, 0.26, 0, 0.425, 0);
puff('chair_office', 'seat', 0.52, 0.11, 0.5, 0, 0.49, 0.01, { c: 0.09, i: 0.03 });
box('chair_office', 'black', 0.45, 0.02, 0.43, 0, 0.442, 0.01, 0.006);
puff('chair_office', 'seat', 0.47, 0.42, 0.1, 0, 0.8, -0.23, { up: true, c: 0.09, i: 0.03, tilt: -0.1 });
box('chair_office', 'black', 0.4, 0.34, 0.03, 0, 0.8, -0.282, 0.012, -0.1);
path('chair_office', 'metal_dark', [[0, 0.42, -0.08], [0, 0.43, -0.28], [0, 0.72, -0.3]], 0.05, 0.022, [1, 0, 0]);
rod('chair_office', 'black', [0.12, 0.41, 0.02], [0.29, 0.4, 0.06], 0.02);

for (const s of [-1, 1]) {
  turned('chair_wood', 'wood', 'y', [s * 0.21, 0, 0.2], [[0, 0.017], [0.3, 0.026], [0.34, 0.032], [0.37, 0.024], [0.46, 0.028]], 8);
  path('chair_wood', 'wood', [[s * 0.2, 0, -0.26], [s * 0.2, 0.46, -0.2], [s * 0.2, 1, -0.28]], 0.042, 0.036, [0, 0, 1]);
  turned('chair_wood', 'wood_lo', 'y', [s * 0.2, 0.995, -0.28], [[0, 0.018], [0.02, 0.026], [0.045, 0.01]], 6);
  rod('chair_wood', 'wood_lo', [s * 0.21, 0.2, 0.2], [s * 0.2, 0.2, -0.24], 0.026);
}
rod('chair_wood', 'wood_lo', [-0.21, 0.27, 0.2], [0.21, 0.27, 0.2], 0.028);
casing('chair_wood', 'wood', 0.5, 0.48, 0.03, [[0.43, 0.01], [0.445, 0], [0.475, 0]], 0, 0);
puff('chair_wood', 'seat', 0.44, 0.075, 0.42, 0, 0.503, 0.01, { c: 0.05, i: 0.025 });
for (const [i, y] of [0.62, 0.76, 0.9].entries()) {
  const z = -0.2 - (y - 0.46) * 0.148, h = 0.06 + i * 0.014;
  loft('chair_wood', 'wood_hi', [-0.19, 0, 0.19].map((x) => [[-0.012, -h / 2], [0.012, -h / 2], [0.012, h / 2 + (x ? 0 : 0.018)], [-0.012, h / 2 + (x ? 0 : 0.018)]].map(([a, b]) => [x, y + b, z + a - (x ? 0 : 0.02)])));
}

for (const s of [-1, 1]) {
  path('chair_chrome', 'metal_chrome', [[s * 0.2, 0, 0.23], [s * 0.21, 0.44, 0.19], [s * 0.21, 0.44, -0.19], [s * 0.2, 0, -0.25]], 0.026, 0.026, [1, 0, 0]);
  path('chair_chrome', 'metal_chrome', [[s * 0.21, 0.44, -0.12], [s * 0.21, 0.56, -0.22], [s * 0.2, 0.96, -0.28]], 0.026, 0.026, [1, 0, 0]);
  for (const z of [0.23, -0.25]) turned('chair_chrome', 'black', 'y', [s * 0.2, 0, z], [[0, 0.022], [0.03, 0.02]], 6);
}
rod('chair_chrome', 'metal_chrome', [-0.2, 0.95, -0.28], [0.2, 0.95, -0.28], 0.026);
puff('chair_chrome', 'seat', 0.46, 0.09, 0.45, 0, 0.495, 0.01, { c: 0.07, i: 0.022 });
seam('chair_chrome', 'cream', 0.46, 0, 0.45, 0, 0.495, 0.01, { c: 0.07 });
puff('chair_chrome', 'seat', 0.44, 0.3, 0.065, 0, 0.79, -0.235, { up: true, c: 0.07, i: 0.02, tilt: -0.14 });
seam('chair_chrome', 'cream', 0.44, 0.3, 0, 0, 0.79, -0.235, { up: true, c: 0.07, tilt: -0.14 });

// ---- stools
turned('stool_chrome', 'metal_chrome', 'y', [0, 0, 0], [[0, 0.2], [0.02, 0.2], [0.045, 0.12], [0.09, 0.045], [0.6, 0.032], [0.66, 0.07]], 12);
hoop('stool_chrome', 'metal_chrome', 0.16, 0.012, 0, 0.27, 0, 10);
for (const a of [0, 2.1, 4.2]) rod('stool_chrome', 'metal_chrome', [0, 0.27, 0], [Math.cos(a) * 0.16, 0.27, Math.sin(a) * 0.16], 0.014);
turned('stool_chrome', 'metal_chrome', 'y', [0, 0.655, 0], [[0, 0.185], [0.012, 0.202], [0.045, 0.202], [0.05, 0.19]], 14);
turned('stool_chrome', 'seat', 'y', [0, 0.7, 0], [[0, 0.196], [0.03, 0.2], [0.05, 0.176], [0.062, 0.1]], 14);
turned('stool_chrome', 'seat_lo', 'y', [0, 0.757, 0], [[0, 0.02], [0.012, 0.012]], 6);
corners(1, 1, (x, z) => rod('stool_wood', 'wood', [x * 0.15, 0, z * 0.15], [x * 0.09, 0.68, z * 0.09], 0.036, 0.036, [x, 0, z]));
for (const s of [-1, 1]) { rod('stool_wood', 'wood_lo', [-0.128, 0.25, s * 0.128], [0.128, 0.25, s * 0.128], 0.024); rod('stool_wood', 'wood_lo', [s * 0.118, 0.36, -0.118], [s * 0.118, 0.36, 0.118], 0.024); }
turned('stool_wood', 'wood_hi', 'y', [0, 0.665, 0], [[0, 0.17], [0.012, 0.19], [0.035, 0.19]], 14);
turned('stool_wood', 'seat', 'y', [0, 0.7, 0], [[0, 0.178], [0.03, 0.184], [0.05, 0.16], [0.06, 0.09]], 14);
turned('stool_wood', 'metal_trim', 'y', [0, 0.698, 0], [[0, 0.187], [0.008, 0.187]], 14);

// ---- sun lounger: feet to +z, back raised at the head
for (const s of [-1, 1]) {
  path('lounger', 'metal_chrome', [[s * 0.32, 0.3, -0.36], [s * 0.32, 0.3, 0.9]], 0.035, 0.035);
  rod('lounger', 'metal_chrome', [s * 0.32, 0.3, -0.36], [s * 0.32, 0.72, -0.93], 0.035);
  path('lounger', 'metal_chrome', [[s * 0.32, 0.29, 0.62], [s * 0.32, 0.015, 0.72], [s * 0.32, 0.015, 0.8]], 0.03, 0.03, [1, 0, 0]);
  rod('lounger', 'metal_chrome', [s * 0.32, 0.29, -0.2], [s * 0.32, 0.1, -0.42], 0.03);
  turned('lounger', 'dark', 'x', [s * 0.32 - 0.025, 0.09, -0.44], [[0, 0.09], [0.05, 0.09]], 10);
  turned('lounger', 'top', 'x', [s * 0.32 - 0.03, 0.09, -0.44], [[0, 0.04], [0.06, 0.04]], 8);
}
for (const [a, b] of [[[0, 0.3, 0.9], 0], [[0, 0.72, -0.93], 0], [[0, 0.015, 0.8], 0]].map(([p]) => [[-0.32, p[1], p[2]], [0.32, p[1], p[2]]])) rod('lounger', 'metal_chrome', a, b, 0.032);
for (const i of range(4)) puff('lounger', i % 2 ? 'orange' : 'cream', 0.62, 0.09, 0.305, 0, 0.35, 0.76 - i * 0.305, { c: 0.03, i: 0.022 });
for (const i of range(3)) { const t = 0.12 + i * 0.235; puff('lounger', i % 2 ? 'orange' : 'cream', 0.62, 0.09, 0.24, 0, 0.345 + t * 0.593, -0.37 - t * 0.805, { c: 0.03, i: 0.022, tilt: 0.635 }); }
puff('lounger', 'orange', 0.44, 0.09, 0.22, 0, 0.8, -0.8, { c: 0.06, i: 0.03, tilt: 0.635 });
puff('lounger', 'teal', 0.4, 0.045, 0.2, 0, 0.415, 0.72, { c: 0.02, i: 0.01, yaw: 0.2 });
mark('lounger', 'cream', 0.05, 0.19, 0.1, 0.44, 0.7, 0.2);

// ---- low table: the top stretches to the room's size and the legs stay the same
casing('table_top', 'wood_lo', 1.36, 0.86, 0.02, [[0.35, 0], [0.41, 0]]);
casing('table_top', 'wood', 1.5, 1, 0.045, [[0.4, 0.02], [0.415, 0], [0.445, 0], [0.458, 0.012]]);
mark('table_top', 'wood_hi', 1.34, 0.84, 0, 0.46, 0);
mark('table_top', 'wood', 1.3, 0.8, 0, 0.4625, 0);
for (const x of [-0.325, 0, 0.325]) mark('table_top', 'wood_lo', 0.006, 0.8, x, 0.465, 0);
rod('table_leg', 'wood', [0, 0.41, 0], [0.035, 0.05, 0.035], 0.06, 0.06, [1, 0, 1]);
rod('table_leg', 'metal_trim', [0.034, 0.06, 0.034], [0.04, 0, 0.04], 0.05, 0.05, [1, 0, 1]);
// magazines, an open newspaper and an ashtray
page('table_papers', -0.22, 0.468, 0.05, 0.22, 0.31, 0.25, 'ink');
page('table_papers', -0.005, 0.471, -0.005, 0.22, 0.31, 0.25, 'blue');
for (const [i, [cover, band]] of [['teal', 'amber'], ['red', 'cream']].entries()) {
  const [x, z, yaw] = [0.32 - i * 0.02, 0.1 + i * 0.03, -0.3 + i * 0.55], y = 0.476 + i * 0.014;
  puff('table_papers', cover, 0.21, 0.012, 0.28, x, y, z, { c: 0.004, i: 0.001, yaw });
  mark('table_papers', band, 0.17, 0.05, x - Math.sin(yaw) * 0.09, y + 0.009, z - Math.cos(yaw) * 0.09, yaw);
  mark('table_papers', i ? 'pink' : 'orange', 0.1, 0.11, x + Math.sin(yaw) * 0.03, y + 0.009, z + Math.cos(yaw) * 0.03, yaw);
}
turned('table_papers', 'amber', 'y', [0.34, 0.462, -0.2], [[0, 0.06], [0.035, 0.075], [0.036, 0.055], [0.02, 0.045]], 8);
// two places laid across from each other, and a bowl of fruit
for (const s of [-1, 1]) {
  mark('table_laid', 'seat', 0.46, 0.3, 0, 0.468, s * 0.3);
  mark('table_laid', 'seat_hi', 0.4, 0.24, 0, 0.471, s * 0.3);
  turned('table_laid', 'cream', 'y', [0, 0.472, s * 0.3], [[0, 0.07], [0.018, 0.115], [0.02, 0.09], [0.012, 0.07]], 12);
  mark('table_laid', 'metal_chrome', 0.016, 0.17, s * 0.15, 0.474, s * 0.3);
  mark('table_laid', 'metal_chrome', 0.022, 0.17, -s * 0.15, 0.474, s * 0.3);
  mug('table_laid', s > 0 ? 'teal' : 'orange', s * 0.27, 0.464, s * 0.18, s);
}
turned('table_laid', 'wood_hi', 'y', [-0.42, 0.464, 0], [[0, 0.06], [0.02, 0.06], [0.08, 0.14], [0.082, 0.125], [0.05, 0.08]], 10);
for (const [m, x, y, z] of [['orange', -0.47, 0.55, 0.03], ['red', -0.38, 0.55, 0.05], ['green', -0.42, 0.55, -0.05], ['orange', -0.415, 0.605, 0.01]]) turned('table_laid', m, 'y', [x, y - 0.042, z], [[0, 0.02], [0.022, 0.042], [0.06, 0.042], [0.082, 0.02]], 6);
turned('table_laid', 'paper', 'y', [0.44, 0.464, -0.03], [[0, 0.025], [0.06, 0.022], [0.075, 0.012]], 6);
turned('table_laid', 'dark', 'y', [0.44, 0.464, 0.04], [[0, 0.025], [0.06, 0.022], [0.075, 0.012]], 6);

// ---- cafe table: cast foot, laminate top with a metal band, and what stands on every cafe table
for (const i of range(4)) {
  const a = (i + 0.5) * Math.PI / 2, [c, s] = [Math.cos(a), Math.sin(a)];
  loft('cafe_table', 'metal_dark', [[0.03, 0.05, 0.12, 0.03], [0.2, 0.02, 0.055, 0.03], [0.29, 0, 0.035, 0.022]].map(([r, lo, hi, w]) => [[-w, lo], [w, lo], [w * 0.6, hi], [-w * 0.6, hi]].map(([u, y]) => [c * r - s * u, y, s * r + c * u])));
}
turned('cafe_table', 'metal_dark', 'y', [0, 0.04, 0], [[0, 0.05], [0.1, 0.05], [0.13, 0.034], [0.62, 0.034], [0.68, 0.075]], 10);
turned('cafe_table', 'metal_chrome', 'y', [0, 0.72, 0], [[0, 0.42], [0.008, 0.45], [0.044, 0.45], [0.05, 0.444]], 20);
turned('cafe_table', 'top', 'y', [0, 0.765, 0], [[0, 0.442], [0.015, 0.438]], 20);
box('cafe_items', 'metal_chrome', 0.13, 0.13, 0.09, 0, 0.85, -0.06, 0.012);
for (const s of [-1, 1]) plate('cafe_items', 'paper', 0.09, 0.09, 0, 0.85, -0.0145 * 1);
quad('cafe_items', 'paper', [[-0.045, 0.805, -0.106], [0.045, 0.805, -0.106], [0.045, 0.895, -0.106], [-0.045, 0.895, -0.106]], [0, 0, -1]);
for (const [m, x] of [['red', -0.12], ['amber', -0.185]]) turned('cafe_items', m, 'y', [x, 0.78, -0.06], [[0, 0.028], [0.1, 0.028], [0.125, 0.012], [0.16, 0.006]], 8);
turned('cafe_items', 'paper', 'y', [0.12, 0.78, -0.07], [[0, 0.028], [0.075, 0.024]], 8);
turned('cafe_items', 'metal_chrome', 'y', [0.12, 0.855, -0.07], [[0, 0.026], [0.02, 0.016]], 8);
for (const s of [1]) {
  turned('cafe_items', 'cream', 'y', [0.17, 0.781, 0.17], [[0, 0.04], [0.012, 0.075]], 10);
  mug('cafe_items', 'cream', 0.17, 0.79, 0.17, s);
  mark('cafe_items', 'red', 0.16, 0.22, -0.14, 0.7835, 0.19, 0.4);
  mark('cafe_items', 'paper', 0.12, 0.13, -0.134, 0.7865, 0.205, 0.4);
  for (const k of [0, 1, 2]) mark('cafe_items', 'ink', 0.085, 0.01, -0.15 + k * 0.014, 0.789, 0.17 + k * 0.034, 0.4);
}

// ---- bed: head to -z, with a headboard chosen for the room
corners(0.78, 0.96, (x, z) => turned('bed_base', 'wood_lo', 'y', [x, 0, z], [[0, 0.03], [0.1, 0.045]], 6));
box('bed_base', 'wood', 1.68, 0.22, 2.02, 0, 0.21, 0.02, 0.02);
box('bed_base', 'wood', 1.7, 0.4, 0.07, 0, 0.29, 1.01, 0.02);
box('bed_base', 'wood_hi', 1.4, 0.2, 0.02, 0, 0.32, 1.045, 0.008);
casing('bed_base', 'cream', 1.6, 1.8, 0.08, [[0.32, 0.01], [0.36, 0], [0.5, 0], [0.545, 0.03]], 0, -0.05);
casing('bed_base', 'seat', 1.69, 1.42, 0.05, [[0.2, 0], [0.5, 0], [0.575, 0.05]], 0, 0.255);
for (const i of range(5)) for (const j of range(4)) mark('bed_base', (i + j) % 2 ? 'seat_hi' : 'seat_lo', 0.25, 0.25, (i - 2) * 0.29, 0.579, 0.17 + (j - 0.6) * 0.29);
box('bed_base', 'top', 1.7, 0.05, 0.24, 0, 0.575, -0.42, 0.02);
for (const s of [-1, 1]) box('bed_base', 'top', 0.03, 0.26, 0.24, s * 0.845, 0.44, -0.42);
for (const s of [-1, 1]) puff('bed_base', 'top', 0.66, 0.15, 0.4, s * 0.37, 0.62, -0.75, { c: 0.07, i: 0.05, tilt: 0.12, yaw: s * 0.05 });
puff('bed_base', 'seat_hi', 0.42, 0.12, 0.26, 0.05, 0.7, -0.66, { c: 0.06, i: 0.04, tilt: 0.3, yaw: 0.1 });
for (const s of [-1, 1]) {
  turned('bed_head_wood', 'wood', 'y', [s * 0.8, 0, -1.005], [[0, 0.03], [0.1, 0.045], [0.98, 0.045], [1, 0.03], [1.04, 0.05], [1.09, 0.02]], 8);
}
loft('bed_head_wood', 'wood', [-0.76, -0.4, 0, 0.4, 0.76].map((x, i) => { const y = [0.86, 0.97, 1.03, 0.97, 0.86][i]; return [[-1.03, 0.4], [-0.98, 0.4], [-0.98, y], [-1.03, y]].map(([z, v]) => [x, v, z]); }));
for (const x of [-0.48, 0, 0.48]) box('bed_head_wood', 'wood_hi', 0.38, 0.22, 0.025, x, 0.72, -0.975, 0.012);
puff('bed_head_pad', 'seat_lo', 1.7, 0.96, 0.09, 0, 0.56, -1.0, { up: true, c: 0.12, i: 0.02 });
for (const i of range(4)) puff('bed_head_pad', 'seat', 0.4, 0.46, 0.09, (i - 1.5) * 0.405, 0.76, -0.95, { up: true, c: 0.05, i: 0.035 });
box('bed_head_pad', 'metal_trim', 1.62, 0.018, 0.012, 0, 0.5, -0.95);

// ---- nightstand: lamp, note and an alarm clock
corners(0.22, 0.17, (x, z, s, t) => rod('nightstand', 'wood_lo', [x + s * 0.02, 0, z + t * 0.015], [x, 0.17, z], 0.035, 0.035));
box('nightstand', 'wood', 0.51, 0.4, 0.42, 0, 0.36, -0.005, 0.012);
casing('nightstand', 'wood_hi', 0.55, 0.45, 0.02, [[0.56, 0.01], [0.57, 0], [0.592, 0], [0.6, 0.008]]);
for (const y of [0.26, 0.455]) { box('nightstand', 'wood_hi', 0.44, 0.165, 0.02, 0, y, 0.21, 0.008); turned('nightstand', 'metal_trim', 'z', [0, y, 0.22], [[0, 0.01], [0.012, 0.02], [0.026, 0.014]], 8); }
turned('nightstand', 'trim', 'y', [-0.13, 0.6, -0.07], [[0, 0.055], [0.015, 0.055], [0.03, 0.03], [0.08, 0.05], [0.13, 0.035], [0.16, 0.012], [0.21, 0.012]], 10);
turned('nightstand', 'glow_shade', 'y', [-0.13, 0.79, -0.07], [[0, 0.13], [0.16, 0.08]], 12);
for (const [y, r] of [[0.783, 0.133], [0.945, 0.083]]) turned('nightstand', 'glow_rim', 'y', [-0.13, y, -0.07], [[0, r], [0.012, r]], 12);
page('nightstand', 0.03, 0.604, 0.1, 0.13, 0.17, 0.2);
prism('nightstand', 'dark', [[-0.1, 0.6], [0.01, 0.6], [-0.005, 0.675], [-0.1, 0.675]], 0.08, 0.24, 0.006);
quad('nightstand', 'black', [[0.09, 0.61, 0.0125], [0.23, 0.61, 0.0125], [0.23, 0.665, 0.0015], [0.09, 0.665, 0.0015]], [0, 0, 1]);
for (const x of [0.112, 0.14, 0.18, 0.208]) quad('nightstand', 'glow_red', [[x - 0.009, 0.623, 0.0135], [x + 0.009, 0.623, 0.0135], [x + 0.009, 0.653, 0.0075], [x - 0.009, 0.653, 0.0075]], [0, 0, 1]);

// ---- wardrobe
box('wardrobe', 'wood_lo', 1.42, 0.1, 0.57, 0, 0.05, -0.01);
box('wardrobe', 'wood', 1.48, 1.92, 0.6, 0, 1.06, -0.02, 0.012);
casing('wardrobe', 'wood_hi', 1.56, 0.69, 0.03, [[2.0, 0.04], [2.05, 0.005], [2.08, 0], [2.1, 0.015]], 0, 0);
for (const s of [-1, 1]) {
  box('wardrobe', 'wood_hi', 0.69, 1.42, 0.03, s * 0.355, 1.27, 0.29, 0.01);
  box('wardrobe', 'wood_lo', 0.52, 0.72, 0.006, s * 0.355, 1.55, 0.306);
  box('wardrobe', 'wood', 0.48, 0.68, 0.016, s * 0.355, 1.55, 0.31, 0.008);
  box('wardrobe', 'wood_lo', 0.52, 0.4, 0.006, s * 0.355, 0.87, 0.306);
  box('wardrobe', 'wood', 0.48, 0.36, 0.016, s * 0.355, 0.87, 0.31, 0.008);
  box('wardrobe', 'wood_hi', 0.69, 0.32, 0.03, s * 0.355, 0.32, 0.29, 0.01);
  box('wardrobe', 'metal_trim', 0.02, 0.17, 0.02, s * 0.05, 1.22, 0.33, 0.006);
  for (const x of [-0.16, 0.16]) turned('wardrobe', 'metal_trim', 'z', [s * 0.355 + x, 0.33, 0.302], [[0, 0.012], [0.012, 0.024], [0.026, 0.015]], 8);
  for (const y of [0.75, 1.8]) box('wardrobe', 'metal_trim', 0.014, 0.07, 0.014, s * 0.704, y, 0.303);
}
box('suitcase', 'tan', 0.68, 0.2, 0.42, 0, 0.1, 0, 0.03);
box('suitcase', 'wood_lo', 0.686, 0.014, 0.426, 0, 0.11, 0, 0.004);
for (const x of [-0.2, 0.2]) { box('suitcase', 'wood', 0.045, 0.208, 0.428, x, 0.1, 0); box('suitcase', 'metal_trim', 0.05, 0.035, 0.012, x, 0.12, 0.216); }
path('suitcase', 'wood_lo', [[-0.07, 0.09, 0.21], [-0.06, 0.09, 0.25], [0.06, 0.09, 0.25], [0.07, 0.09, 0.21]], 0.03, 0.016, [0, 1, 0]);
plate('suitcase', 'teal', 0.1, 0.07, 0.29, 0.1, 0.2115); plate('suitcase', 'red', 0.07, 0.07, -0.285, 0.09, 0.2115);
puff('blankets', 'seat', 0.58, 0.1, 0.44, 0, 0.05, 0, { c: 0.05, i: 0.02 });
puff('blankets', 'top', 0.55, 0.09, 0.42, 0.01, 0.142, 0, { c: 0.05, i: 0.02, yaw: 0.05 });
puff('blankets', 'seat_hi', 0.54, 0.08, 0.4, -0.01, 0.225, 0, { c: 0.05, i: 0.02, yaw: -0.05 });

// ---- fitted kitchen: a 0.62 m stove and hood, then 0.64 m units that stretch to fill the wall
const HANDLE = (g, x, y, z, w = 0.13) => path(g, 'metal_trim', [[x - w / 2, y, z], [x - w / 2, y, z + 0.028], [x + w / 2, y, z + 0.028], [x + w / 2, y, z]], 0.016, 0.012, [0, 1, 0]);
for (const g of ['kitunit_drawers', 'kitunit_sink', 'kitunit_door']) {
  box(g, 'dark', 0.64, 0.1, 0.58, 0, 0.05, -0.05);
  box(g, 'wood_lo', 0.64, 0.76, 0.64, 0, 0.48, -0.03);
  box(g, 'top', 0.64, 0.045, 0.7, 0, 0.8975, 0);
  prism(g, 'top_lo', [[0.35, 0.875], [0.366, 0.885], [0.366, 0.91], [0.35, 0.92]], -0.32, 0.32);
  box(g, 'cream', 0.64, 0.5, 0.012, 0, 1.17, -0.342);
  for (const y of [1.08, 1.25]) plate(g, 'top_lo', 0.64, 0.008, 0, y, -0.334);
  for (const x of [-0.24, -0.08, 0.08, 0.24]) plate(g, 'top_lo', 0.008, 0.5, x, 1.17, -0.333);
}
for (const [y, h] of [[0.23, 0.23], [0.48, 0.23], [0.72, 0.21]]) { box('kitunit_drawers', 'wood', 0.6, h, 0.025, 0, y, 0.302, 0.01); HANDLE('kitunit_drawers', 0, y + 0.03, 0.312); }
for (const s of [-1, 1]) for (const g of ['kitunit_sink', 'kitunit_door']) {
  const h = g === 'kitunit_sink' ? 0.7 : 0.48, y = 0.115 + h / 2;
  box(g, 'wood', 0.295, h, 0.025, s * 0.155, y, 0.302, 0.01);
  box(g, 'wood_hi', 0.2, h - 0.12, 0.012, s * 0.155, y, 0.314, 0.006);
  box(g, 'metal_trim', 0.012, 0.1, 0.022, s * 0.035, y + h / 2 - 0.1, 0.326);
}
box('kitunit_door', 'wood', 0.6, 0.21, 0.025, 0, 0.72, 0.302, 0.01); HANDLE('kitunit_door', 0, 0.73, 0.312);
// sink, tap and a rack of plates
box('kitunit_sink', 'metal_chrome', 0.5, 0.012, 0.44, 0, 0.925, 0.02, 0.005);
mark('kitunit_sink', 'metal_dark', 0.42, 0.33, 0, 0.9335, 0.05);
mark('kitunit_sink', 'grey', 0.36, 0.25, 0, 0.9365, 0.03);
mark('kitunit_sink', 'black', 0.05, 0.05, 0, 0.9395, 0.03);
path('kitunit_sink', 'metal_chrome', [[0, 0.92, -0.2], [0, 1.14, -0.2], [0, 1.19, -0.15], [0, 1.18, -0.05], [0, 1.13, -0.03]], 0.026, 0.026, [1, 0, 0]);
for (const s of [-1, 1]) turned('kitunit_sink', 'metal_chrome', 'y', [s * 0.09, 0.92, -0.2], [[0, 0.014], [0.03, 0.014], [0.032, 0.03], [0.05, 0.026]], 6);
turned('kitunit_sink', 'green', 'y', [0.22, 0.92, -0.23], [[0, 0.03], [0.11, 0.03], [0.14, 0.012], [0.17, 0.012]], 8);
// jars for the drawers' worktop, a toaster for the other
for (const [m, x, h] of [['orange', -0.2, 0.2], ['amber', -0.06, 0.16], ['tan', 0.06, 0.13]]) {
  turned('kitunit_drawers', m, 'y', [x, 0.92, -0.2], [[0, 0.056], [h, 0.056]], 10);
  turned('kitunit_drawers', 'wood_lo', 'y', [x, 0.92 + h, -0.2], [[0, 0.06], [0.02, 0.06], [0.021, 0.015], [0.04, 0.012]], 10);
}
casing('kitunit_drawers', 'wood_hi', 0.24, 0.16, 0.02, [[0.92, 0], [0.94, 0]], 0.1, 0.1);
turned('kitunit_drawers', 'tan', 'x', [0.01, 0.985, 0.1], [[0, 0.03], [0.03, 0.05], [0.13, 0.05], [0.17, 0.03]], 8, 0.85);
casing('kitunit_door', 'metal_chrome', 0.27, 0.17, 0.03, [[0.93, 0.01], [0.95, 0], [1.07, 0], [1.1, 0.025]], 0.04, -0.12);
for (const z of [-0.15, -0.09]) mark('kitunit_door', 'black', 0.17, 0.022, 0.04, 1.103, z);
box('kitunit_door', 'tan', 0.13, 0.07, 0.014, 0.04, 1.12, -0.09, 0.005);
box('kitunit_door', 'black', 0.03, 0.02, 0.03, 0.19, 1.02, -0.12);
mug('kitunit_door', 'teal', -0.2, 0.92, -0.14, -1); mug('kitunit_door', 'red', -0.19, 0.92, 0, -1);
// wall cupboards
box('kitwall', 'wood_lo', 0.64, 0.6, 0.31, 0, 1.79, -0.195);
box('kitwall', 'wood_hi', 0.64, 0.035, 0.36, 0, 2.085, -0.17);
for (const s of [-1, 1]) {
  box('kitwall', 'wood', 0.3, 0.55, 0.024, s * 0.158, 1.785, -0.028, 0.01);
  box('kitwall', 'wood_hi', 0.2, 0.43, 0.012, s * 0.158, 1.785, -0.016, 0.006);
  box('kitwall', 'metal_trim', 0.012, 0.09, 0.022, s * 0.035, 1.6, -0.006);
}
// stove
const ST = 'kitchen_stove';
box(ST, 'dark', 0.58, 0.08, 0.58, 0, 0.04, -0.04);
box(ST, 'gloss_body', 0.61, 0.82, 0.66, 0, 0.49, -0.015, 0.015);
box(ST, 'gloss_body', 0.55, 0.52, 0.035, 0, 0.5, 0.325, 0.012);
box(ST, 'gloss_line', 0.57, 0.012, 0.03, 0, 0.215, 0.315);
box(ST, 'gloss_black', 0.4, 0.26, 0.012, 0, 0.47, 0.342, 0.005);
quad(ST, 'gloss_blue', [[-0.16, 0.38, 0.3495], [-0.11, 0.38, 0.3495], [0.01, 0.57, 0.3495], [-0.04, 0.57, 0.3495]], [0, 0, 1]);
path(ST, 'metal_chrome', [[-0.2, 0.68, 0.34], [-0.2, 0.68, 0.38], [0.2, 0.68, 0.38], [0.2, 0.68, 0.34]], 0.022, 0.018, [0, 1, 0]);
box(ST, 'metal_chrome', 0.59, 0.075, 0.02, 0, 0.83, 0.318);
for (const x of [-0.22, -0.11, 0.11, 0.22]) { turned(ST, 'black', 'z', [x, 0.83, 0.328], [[0, 0.026], [0.024, 0.02]], 8); plate(ST, 'cream', 0.006, 0.02, x, 0.84, 0.3535); }
mark(ST, 'dark', 0.55, 0.52, 0, 0.904, -0.02);
for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.12]) { hoop(ST, 'metal_dark', 0.085, 0.01, x, 0.915, z, 8); hoop(ST, 'metal_dark', 0.045, 0.01, x, 0.915, z, 6); }
box(ST, 'gloss_body', 0.61, 0.17, 0.05, 0, 0.98, -0.315, 0.012);
box(ST, 'black', 0.18, 0.07, 0.008, 0, 0.995, -0.288);
for (const x of [-0.045, -0.018, 0.022, 0.049]) plate(ST, 'glow_red', 0.016, 0.034, x, 0.995, -0.2825);
turned(ST, 'red', 'y', [0.14, 0.925, -0.14], [[0, 0.1], [0.015, 0.115], [0.12, 0.115], [0.125, 0.12], [0.135, 0.12], [0.165, 0.06]], 12);
turned(ST, 'black', 'y', [0.14, 1.088, -0.14], [[0, 0.012], [0.012, 0.024], [0.028, 0.016]], 6);
for (const s of [-1, 1]) box(ST, 'black', 0.04, 0.02, 0.06, 0.14 + s * 0.13, 1.02, -0.14, 0.006);
turned(ST, 'metal_chrome', 'y', [-0.14, 0.925, 0.12], [[0, 0.09], [0.05, 0.105], [0.09, 0.08], [0.11, 0.03], [0.13, 0.012]], 10);
path(ST, 'black', [[-0.22, 1, 0.12], [-0.21, 1.1, 0.12], [-0.07, 1.1, 0.12], [-0.06, 1, 0.12]], 0.024, 0.014, [0, 0, 1]);
rod(ST, 'metal_chrome', [-0.14, 0.965, 0.2], [-0.14, 1.03, 0.27], 0.026);
box(ST, 'cream', 0.62, 0.5, 0.012, 0, 1.17, -0.342);
for (const y of [1.25]) plate(ST, 'top_lo', 0.62, 0.008, 0, y, -0.334);
loft(ST, 'gloss_body', [[1.5, 0.3, 0.14], [1.56, 0.3, 0.14], [1.7, 0.17, -0.06], [2.1, 0.17, -0.06]].map(([y, x, z]) => [[-x, y, -0.35], [x, y, -0.35], [x, y, z], [-x, y, z]]));
box(ST, 'metal_chrome', 0.606, 0.02, 0.495, 0, 1.535, -0.105);
box(ST, 'glow_white', 0.2, 0.008, 0.08, 0, 1.497, 0.02);

// ---- fridge with a note and magnets on the door
box('fridge', 'dark', 0.7, 0.1, 0.62, 0, 0.05, -0.02);
for (const i of range(4)) box('fridge', 'metal_chrome', 0.62, 0.01, 0.01, 0, 0.025 + i * 0.018, 0.295);
casing('fridge', 'gloss_body', 0.79, 0.64, 0.03, [[0.1, 0], [1.72, 0], [1.775, 0.02], [1.8, 0.06]], 0, -0.055);
box('fridge', 'gloss_line', 0.755, 1.6, 0.03, 0, 0.93, 0.27);
puff('fridge', 'gloss_body', 0.79, 1.08, 0.1, 0, 0.65, 0.325, { up: true, c: 0.05, i: 0.022 });
puff('fridge', 'gloss_body', 0.79, 0.52, 0.1, 0, 1.475, 0.325, { up: true, c: 0.05, i: 0.022 });
for (const [y0, y1] of [[0.78, 1.08], [1.29, 1.5]]) path('fridge', 'metal_chrome', [[-0.29, y0, 0.37], [-0.29, y0 + 0.03, 0.41], [-0.29, y1 - 0.03, 0.41], [-0.29, y1, 0.37]], 0.035, 0.02, [1, 0, 0]);
box('fridge', 'metal_chrome', 0.18, 0.03, 0.01, 0.2, 1.64, 0.377);
box('fridge', 'red', 0.05, 0.03, 0.012, 0.09, 1.64, 0.379);
plate('fridge', 'paper', 0.17, 0.22, 0.14, 0.95, 0.3785);
for (const i of range(4)) plate('fridge', 'ink', i === 3 ? 0.07 : 0.12, 0.009, i === 3 ? 0.115 : 0.14, 0.99 - i * 0.034, 0.381);
plate('fridge', 'amber', 0.13, 0.1, -0.06, 0.83, 0.3785); plate('fridge', 'blue', 0.1, 0.035, -0.06, 0.845, 0.381); plate('fridge', 'red', 0.03, 0.03, -0.03, 0.805, 0.381);
for (const [m, x, y] of [['red', 0.14, 1.05], ['teal', -0.06, 0.875], ['orange', 0.26, 0.86], ['green', 0.0, 1.03]]) turned('fridge', m, 'z', [x, y, 0.378], [[0, 0.018], [0.012, 0.014]], 6);

// ---- television on a console, with a video recorder and rabbit ears
corners(0.52, 0.2, (x, z, s, t) => turned('tv_set', 'wood_lo', 'y', [x, 0, z], [[0, 0.018], [0.1, 0.032]], 6));
box('tv_set', 'wood', 1.18, 0.38, 0.5, 0, 0.29, -0.01, 0.012);
casing('tv_set', 'wood_hi', 1.2, 0.54, 0.02, [[0.47, 0.01], [0.48, 0], [0.5, 0]]);
for (const s of [-1, 1]) {
  box('tv_set', 'wood_hi', 0.33, 0.32, 0.018, s * 0.4, 0.29, 0.245, 0.007);
  for (const i of range(5)) plate('tv_set', 'wood_lo', 0.25, 0.012, s * 0.4, 0.19 + i * 0.05, 0.2555);
  turned('tv_set', 'metal_trim', 'z', [s * 0.265, 0.3, 0.254], [[0, 0.01], [0.02, 0.016]], 6);
}
box('tv_set', 'wood_lo', 0.42, 0.32, 0.01, 0, 0.29, 0.236);
box('tv_set', 'dark', 0.38, 0.1, 0.06, 0, 0.36, 0.225, 0.008);
plate('tv_set', 'black', 0.17, 0.045, -0.07, 0.365, 0.257);
for (const x of [0.07, 0.092, 0.122, 0.144]) plate('tv_set', 'glow_red', 0.013, 0.026, x, 0.365, 0.257);
for (const [m, x] of [['red', -0.15], ['blue', -0.115], ['amber', -0.08], ['dark', -0.045], ['cream', -0.01]]) box('tv_set', m, 0.028, 0.19 - Math.abs(x) * 0.2, 0.05, x, 0.205, 0.224);
box('tv_set', 'grey', 0.1, 0.02, 0.05, 0.1, 0.145, 0.224);
const TV = (m, w0, h0, z0, w1, h1, z1, x, y, c0 = 0.03, c1 = 0.05) => loft('tv_set', m, [[w0, h0, z0, c0], [w1, h1, z1, c1]].map(([w, h, z, c]) => cut(w, h, c).map(([u, v]) => [x + u, y + v, z])));
TV('dark', 0.5, 0.4, -0.25, 0.8, 0.54, 0, 0, 0.8);
TV('wood', 0.88, 0.62, -0.04, 0.88, 0.62, 0.2, 0, 0.82);
TV('black', 0.84, 0.58, 0.19, 0.82, 0.56, 0.215, 0, 0.82);
TV('metal_chrome', 0.62, 0.5, 0.21, 0.6, 0.48, 0.225, -0.09, 0.82);
TV('glow_deep', 0.565, 0.445, 0.215, 0.55, 0.43, 0.232, -0.09, 0.82, 0.05, 0.05);
{ // the evening news
  const X = -0.09, z = 0.2345, p = (m, w, h, x, y, k = 0) => plate('tv_set', m, w, h, X + x, y, z + k * 0.0015);
  sheet('tv_set', 'glow_screen', cut(0.52, 0.4, 0.045).map(([u, v]) => [X + u, 0.82 + v, z]), [range(8)], () => [0, 0, 1]);
  p('glow_deep', 0.52, 0.09, 0, 0.665, 1); p('glow_gold', 0.13, 0.1, 0.16, 0.92, 1); p('glow_red', 0.13, 0.03, 0.16, 0.9, 2);
  quad('tv_set', 'glow_coat', [[X - 0.17, 0.71, z + 0.003], [X + 0.05, 0.71, z + 0.003], [X + 0.02, 0.8, z + 0.003], [X - 0.14, 0.8, z + 0.003]], [0, 0, 1]);
  p('glow_white', 0.05, 0.07, -0.06, 0.765, 3); p('glow_red', 0.016, 0.06, -0.06, 0.76, 4);
  p('glow_hair', 0.13, 0.13, -0.06, 0.885, 2); p('glow_skin', 0.092, 0.11, -0.06, 0.858, 3); p('glow_hair', 0.06, 0.014, -0.06, 0.838, 4);
  p('glow_white', 0.3, 0.02, -0.06, 0.675, 2);
}
for (const [y, r] of [[1.0, 0.034], [0.9, 0.034]]) { turned('tv_set', 'metal_chrome', 'z', [0.31, y, 0.214], [[0, r], [0.012, r], [0.013, 0.02], [0.035, 0.016]], 10); }
for (const i of range(6)) plate('tv_set', 'grey', 0.12, 0.009, 0.31, 0.62 + i * 0.032, 0.2175);
turned('tv_set', 'black', 'y', [0.1, 1.13, 0.05], [[0, 0.06], [0.03, 0.04]], 8);
for (const s of [-1, 1]) rod('tv_set', 'metal_chrome', [0.1, 1.15, 0.05], [0.1 + s * 0.2, 1.46, 0.02], 0.01);

// ---- bathroom
const ring8 = (w, d, c, y) => cut(w, d, c).map(([u, v]) => [u, y, v]);
/** An open vessel: outside, over the rim and down the inside to a floor */
function vessel(g, m, rings, x = 0, z = 0) {
  const n = rings[0].length, v = rings.flat().map(([a, b, c]) => [a + x, b, c + z]);
  loft(g, m, rings.map((r) => r.map(([a, b, c]) => [a + x, b, c + z])));
  return v.length / n;
}
vessel('bath_tub', 'gloss_china', [ring8(1.96, 0.7, 0.05, 0.05), ring8(2.02, 0.77, 0.06, 0.12), ring8(2.02, 0.77, 0.06, 0.5), ring8(2.1, 0.85, 0.1, 0.54), ring8(2.1, 0.85, 0.1, 0.585), ring8(2.07, 0.82, 0.1, 0.6), ring8(1.86, 0.6, 0.16, 0.6), ring8(1.78, 0.52, 0.18, 0.5)]);
box('bath_tub', 'dark', 1.9, 0.06, 0.66, 0, 0.03, 0);
sheet('bath_tub', 'gloss_blue', ring8(1.8, 0.54, 0.17, 0.53), [range(8)], () => [0, 1, 0]);
mark('bath_tub', 'gloss_shine', 0.5, 0.03, -0.3, 0.534, 0.08, 0.1); mark('bath_tub', 'gloss_shine', 0.3, 0.025, 0.2, 0.534, -0.1, 0.1);
for (const x of [-0.5, 0.5]) box('bath_tub', 'gloss_shade', 0.9, 0.3, 0.012, x, 0.31, 0.386, 0.006);
path('bath_tub', 'metal_chrome', [[0.99, 0.6, 0], [0.99, 0.76, 0], [0.92, 0.79, 0], [0.82, 0.76, 0]], 0.04, 0.03, [0, 0, 1]);
for (const z of [-0.11, 0.11]) turned('bath_tub', 'metal_chrome', 'y', [0.985, 0.6, z], [[0, 0.018], [0.05, 0.018], [0.052, 0.036], [0.075, 0.032]], 8);
for (const [m, y0, z0] of [['teal', 0.6, 0]]) { box('bath_tub', m, 0.36, 0.022, 0.16, -0.55, 0.612, 0.35, 0.006); box('bath_tub', m, 0.36, 0.34, 0.022, -0.55, 0.45, 0.432, 0.006); plate('bath_tub', 'cream', 0.36, 0.03, -0.55, 0.33, 0.445); }
turned('bath_tub', 'amber', 'y', [0.35, 0.53, 0.06], [[0, 0.04], [0.02, 0.055], [0.045, 0.045], [0.06, 0.02]], 8);
turned('bath_tub', 'amber', 'y', [0.38, 0.585, 0.06], [[0, 0.02], [0.018, 0.03], [0.045, 0.02]], 6); box('bath_tub', 'red', 0.025, 0.01, 0.02, 0.415, 0.607, 0.06);

vessel('toilet_pan', 'gloss_china', [[0.02, 0.12, 0.17, 0], [0.06, 0.1, 0.15, 0.02], [0.2, 0.1, 0.14, 0.02], [0.33, 0.17, 0.22, 0.05], [0.4, 0.195, 0.26, 0.08], [0.41, 0.13, 0.19, 0.09], [0.34, 0.08, 0.12, 0.09]].map(([y, a, b, z]) => range(12).map((i) => { const t = (i + 0.5) / 12 * Math.PI * 2; return [Math.cos(t) * a, y, z + Math.sin(t) * b]; })));
turned('toilet_pan', 'gloss_blue', 'y', [0, 0.352, 0.09], [[0, 0.09], [0.004, 0.09]], 10, 1.4);
{ // seat down, lid up against the tank
  const R = (a, b, y) => range(12).map((i) => { const t = (i + 0.5) / 12 * Math.PI * 2; return [Math.cos(t) * a, y, 0.08 + Math.sin(t) * b]; });
  const v = [...R(0.2, 0.265, 0.412), ...R(0.2, 0.265, 0.436), ...R(0.125, 0.18, 0.436), ...R(0.125, 0.18, 0.412)];
  mesh('toilet_pan', 'wood', v, range(4).flatMap((k) => range(12).map((i) => [k * 12 + i, k * 12 + (i + 1) % 12, ((k + 1) % 4) * 12 + (i + 1) % 12, ((k + 1) % 4) * 12 + i])));
  loft('toilet_pan', 'wood', [0, 0.022].map((q) => range(12).map((i) => { const t = (i + 0.5) / 12 * Math.PI * 2; return [Math.cos(t) * 0.19, 0.68 + Math.sin(t) * 0.24, -0.185 + q - Math.sin(t) * 0.03]; })));
  loft('toilet_pan', 'wood_hi', [0.022, 0.028].map((q) => range(12).map((i) => { const t = (i + 0.5) / 12 * Math.PI * 2; return [Math.cos(t) * 0.14, 0.68 + Math.sin(t) * 0.18, -0.185 + q - Math.sin(t) * 0.0225]; })));
}
box('toilet_pan', 'gloss_china', 0.24, 0.3, 0.16, 0, 0.27, -0.24, 0.02);
casing('toilet_pan', 'gloss_china', 0.46, 0.17, 0.03, [[0.42, 0.02], [0.46, 0], [0.84, 0]], 0, -0.28);
casing('toilet_pan', 'gloss_china', 0.5, 0.2, 0.03, [[0.845, 0], [0.88, 0], [0.9, 0.02]], 0, -0.275);
box('toilet_pan', 'gloss_shade', 0.44, 0.01, 0.16, 0, 0.842, -0.28);
turned('toilet_pan', 'metal_chrome', 'z', [-0.17, 0.77, -0.196], [[0, 0.018], [0.014, 0.018]], 8);
box('toilet_pan', 'metal_chrome', 0.09, 0.016, 0.014, -0.14, 0.77, -0.175);
turned('toilet_pan', 'paper', 'x', [0.06, 0.95, -0.28], [[0, 0.05], [0.1, 0.05]], 10);

turned('basin_set', 'gloss_china', 'y', [0, 0, -0.06], [[0, 0.13], [0.04, 0.12], [0.1, 0.075], [0.55, 0.065], [0.68, 0.11]], 10);
vessel('basin_set', 'gloss_china', [ring8(0.3, 0.26, 0.07, 0.64), ring8(0.54, 0.44, 0.1, 0.76), ring8(0.6, 0.5, 0.1, 0.8), ring8(0.6, 0.5, 0.1, 0.85), ring8(0.58, 0.48, 0.1, 0.862)]);
{ const b = [ring8(0.44, 0.29, 0.1, 0.866), ring8(0.28, 0.16, 0.06, 0.8)].map((r) => r.map(([x, y, z]) => [x, y + (y < 0.85 ? 0.066 : 0), z + 0.06]));
  sheet('basin_set', 'gloss_shade', b[0], [range(8)], () => [0, 1, 0]); sheet('basin_set', 'gloss_line', b[1].map(([x, y, z]) => [x, 0.869, z]), [range(8)], () => [0, 1, 0]); mark('basin_set', 'metal_dark', 0.04, 0.04, 0, 0.872, 0.06); }
path('basin_set', 'metal_chrome', [[0, 0.86, -0.17], [0, 0.96, -0.17], [0, 0.98, -0.12], [0, 0.95, -0.04]], 0.03, 0.026, [1, 0, 0]);
for (const s of [-1, 1]) { turned('basin_set', 'metal_chrome', 'y', [s * 0.12, 0.86, -0.17], [[0, 0.015], [0.035, 0.015], [0.037, 0.032], [0.056, 0.028]], 8); mark('basin_set', s > 0 ? 'blue' : 'red', 0.018, 0.018, s * 0.12, 0.919, -0.17); }
box('basin_set', 'pink', 0.075, 0.03, 0.05, 0.23, 0.875, -0.14, 0.01);
turned('basin_set', 'teal', 'y', [-0.235, 0.86, -0.13], [[0, 0.03], [0.09, 0.036]], 8);
for (const [m, dx] of [['red', 0.02], ['amber', -0.02]]) rod('basin_set', m, [-0.235, 0.88, -0.13], [-0.235 + dx, 1.03, -0.14], 0.012);
// bathroom cabinet: a mirror you can tell is a mirror, with a lit strip over it
box('basin_set', 'wood_hi', 0.54, 0.72, 0.05, 0, 1.55, -0.225, 0.012);
plate('basin_set', 'gloss_mirror', 0.47, 0.65, 0, 1.55, -0.198);
for (const [x, w] of [[-0.12, 0.09], [0.02, 0.035]]) quad('basin_set', 'gloss_shine', [[x - 0.09, 1.28, -0.195], [x - 0.09 + w, 1.28, -0.195], [x + 0.09 + w, 1.82, -0.195], [x + 0.09, 1.82, -0.195]], [0, 0, 1]);
box('basin_set', 'metal_chrome', 0.46, 0.05, 0.05, 0, 1.95, -0.225, 0.01);
box('basin_set', 'glow_white', 0.4, 0.04, 0.03, 0, 1.945, -0.19, 0.01);

// ---- standard lamps
for (const [g, stem] of [['lamp_drum', 'wood'], ['lamp_cone', 'metal_trim']]) {
  turned(g, 'metal_trim', 'y', [0, 0, 0], [[0, 0.18], [0.02, 0.18], [0.035, 0.12], [0.06, 0.03]], 14);
  if (g === 'lamp_drum') turned(g, stem, 'y', [0, 0.05, 0], [[0, 0.03], [0.2, 0.022], [0.55, 0.026], [0.6, 0.04], [0.65, 0.026], [1.2, 0.018], [1.42, 0.02], [1.46, 0.045], [1.5, 0.018]], 8);
  else turned(g, stem, 'y', [0, 0.05, 0], [[0, 0.016], [1.55, 0.016]], 8);
}
turned('lamp_drum', 'glow_shade', 'y', [0, 1.59, 0], [[0, 0.24], [0.32, 0.17]], 14);
turned('lamp_drum', 'glow_rim', 'y', [0, 1.575, 0], [[0, 0.246], [0.022, 0.246]], 14); turned('lamp_drum', 'glow_rim', 'y', [0, 1.9, 0], [[0, 0.176], [0.016, 0.176]], 14);
turned('lamp_drum', 'metal_trim', 'y', [0, 1.91, 0], [[0, 0.01], [0.03, 0.02], [0.05, 0.006]], 6);
rod('lamp_drum', 'metal_trim', [0.07, 1.6, 0.03], [0.07, 1.42, 0.03], 0.006); turned('lamp_drum', 'metal_trim', 'y', [0.07, 1.4, 0.03], [[0, 0.01], [0.025, 0.006]], 6);
for (const [r, y] of [[0.24, 1.58], [0.215, 1.67], [0.19, 1.76], [0.165, 1.85]]) { turned('lamp_cone', 'glow_shade', 'y', [0, y, 0], [[0, r], [0.076, r - 0.02]], 14); turned('lamp_cone', 'glow_rim', 'y', [0, y + 0.074, 0], [[0, r - 0.03], [0.018, r - 0.03]], 14); }

// ---- cinema seat: hundreds in a room, so at most 250 triangles with its arm
puff('cinema_seat', 'seat', 0.5, 0.56, 0.12, 0, 0.73, -0.24, { up: true, c: 0.1, i: 0.03, tilt: -0.1 });
box('cinema_seat', 'seat_lo', 0.46, 0.5, 0.03, 0, 0.7, -0.305, 0, -0.1);
puff('cinema_seat', 'seat', 0.5, 0.13, 0.48, 0, 0.44, 0.08, { c: 0.08, i: 0.03 });
box('cinema_seat', 'dark', 0.44, 0.04, 0.4, 0, 0.36, 0.06);
plate('cinema_seat', 'trim', 0.07, 0.035, 0, 0.93, -0.193);
prism('cinema_arm', 'dark', [[-0.2, 0.03], [0.14, 0.03], [0.2, 0.3], [0.24, 0.54], [-0.26, 0.54], [-0.26, 0.3]], -0.03, 0.03);
box('cinema_arm', 'black', 0.12, 0.03, 0.42, 0, 0.015, -0.02);
box('cinema_arm', 'wood', 0.09, 0.05, 0.5, 0, 0.565, 0.01, 0.014);

// ---- reception booth: panelled base, glass all round, a clerk's window to +z
const BO = 'guard_booth';
box(BO, 'dark', 1.78, 0.1, 1.78, 0, 0.05, 0);
box(BO, 'wood', 1.74, 0.92, 1.74, 0, 0.52, 0);
casing(BO, 'top', 1.86, 1.86, 0.05, [[0.98, 0.02], [1.0, 0], [1.04, 0], [1.06, 0.015]]);
const turnBox = (m, w, h, d, u, y, out, q, bevel = 0) => { const s = [[0, 1], [1, 0], [0, -1], [-1, 0]][q]; const side = q % 2; box(BO, m, side ? d : w, h, side ? w : d, s[0] * out + (side ? 0 : u), y, s[1] * out + (side ? u : 0), bevel); };
for (const q of range(4)) {
  for (const u of [-0.54, 0, 0.54]) { turnBox('wood_lo', 0.46, 0.62, 0.012, u, 0.55, 0.872, q); turnBox('wood_hi', 0.38, 0.54, 0.018, u, 0.55, 0.878, q, 0.008); }
  turnBox('metal_trim', 1.72, 0.035, 0.02, 0, 0.13, 0.875, q); turnBox('metal_trim', 1.72, 0.025, 0.02, 0, 0.93, 0.875, q);
  turnBox('trim', 1.62, 0.05, 0.05, 0, 1.085, 0.85, q); turnBox('trim', 1.62, 0.05, 0.05, 0, 2.36, 0.85, q);
  if (q) turnBox('trim', 0.035, 1.24, 0.035, 0, 1.72, 0.85, q);
  if (q) turnBox('glass_pane', 1.6, 1.24, 0.012, 0, 1.72, 0.85, q);
  turnBox('metal_trim', 1.86, 0.03, 0.02, 0, 2.45, 0.955, q);
}
for (const s of [-1, 1]) { box(BO, 'trim', 0.035, 1.24, 0.035, s * 0.3, 1.72, 0.85); box(BO, 'glass_pane', 0.48, 1.24, 0.012, s * 0.56, 1.72, 0.85); }
box(BO, 'trim', 0.6, 0.035, 0.035, 0, 1.55, 0.85); box(BO, 'glass_pane', 0.57, 0.78, 0.012, 0, 1.95, 0.85);
box(BO, 'metal_chrome', 0.4, 0.02, 0.2, 0, 1.07, 0.86, 0.006);
corners(0.85, 0.85, (x, z) => { box(BO, 'trim', 0.09, 1.32, 0.09, x, 1.72, z, 0.015); });
casing(BO, 'wood', 1.9, 1.9, 0.06, [[2.38, 0.05], [2.42, 0], [2.49, 0], [2.52, 0.03]]);
casing(BO, 'wood_lo', 1.5, 1.5, 0.1, [[2.515, 0], [2.56, 0.05]]);
box(BO, 'glow_white', 0.9, 0.02, 0.16, 0, 2.365, 0);
loft(BO, 'metal_trim', [0.965, 0.985].map((z) => [[0, 2.33], [0.09, 2.37], [0.11, 2.47], [0.06, 2.56], [0, 2.6], [-0.06, 2.56], [-0.11, 2.47], [-0.09, 2.37]].map(([x, y]) => [x, y, z])));
loft(BO, 'blue', [0.985, 0.992].map((z) => [[0, 2.36], [0.065, 2.39], [0.08, 2.47], [0, 2.565], [-0.08, 2.47], [-0.065, 2.39]].map(([x, y]) => [x, y, z])));
// inside: a clerk's chair back, a monitor, a telephone and a rack of keys
puff(BO, 'seat', 0.46, 0.5, 0.09, 0, 1.3, -0.25, { up: true, c: 0.09, tilt: -0.1 });
box(BO, 'cream', 0.36, 0.3, 0.28, 0.5, 1.23, 0.35, 0.03); box(BO, 'glow_deep', 0.26, 0.2, 0.01, 0.5, 1.24, 0.206); box(BO, 'grey', 0.2, 0.012, 0.012, 0.5, 1.31, 0.494);
box(BO, 'dark', 0.2, 0.06, 0.18, -0.5, 1.09, 0.4, 0.015); rod(BO, 'dark', [-0.6, 1.145, 0.4], [-0.4, 1.145, 0.4], 0.045, 0.035); page(BO, -0.1, 1.066, 0.4, 0.2, 0.27, 0.1, 'blue');

// ---- electronics bench: one top per metre with an instrument on each, and end frames
const BE = 'testbench_top';
box(BE, 'top', 1, 0.05, 0.9, 0, 0.925, 0); prism(BE, 'dark', [[0.45, 0.9], [0.462, 0.908], [0.462, 0.942], [0.45, 0.95]], -0.5, 0.5);
box(BE, 'metal_dark', 1, 0.05, 0.05, 0, 0.875, 0.36); box(BE, 'metal_dark', 1, 0.05, 0.05, 0, 0.3, -0.32);
box(BE, 'grey', 1, 0.62, 0.03, 0, 0.59, -0.36); box(BE, 'wood_lo', 1, 0.03, 0.36, 0, 1.3, -0.25, 0.006);
box(BE, 'grey', 1, 0.09, 0.035, 0, 1.225, -0.41);
for (const x of [-0.3, -0.1, 0.1, 0.3]) { plate(BE, 'cream', 0.06, 0.05, x, 1.225, -0.392); for (const s of [-1, 1]) plate(BE, 'black', 0.007, 0.018, x + s * 0.012, 1.227, -0.389); }
const BD = 'testbench_drawers';
box(BD, 'wood', 0.44, 0.6, 0.7, 0, 0.57, -0.02, 0.012);
for (const [y, h] of [[0.79, 0.12], [0.65, 0.12], [0.43, 0.27]]) { box(BD, 'wood_hi', 0.4, h, 0.02, 0, y, 0.335, 0.008); HANDLE(BD, 0, y, 0.343, 0.11); }
for (const z of [-0.36, 0.36]) { box('testbench_end', 'metal_dark', 0.06, 0.9, 0.06, 0, 0.45, z, 0.01); turned('testbench_end', 'black', 'y', [0, 0, z], [[0, 0.045], [0.025, 0.045]], 8); }
box('testbench_end', 'metal_dark', 0.045, 0.045, 0.7, 0, 0.3, 0); box('testbench_end', 'metal_dark', 0.045, 0.4, 0.045, 0, 1.12, -0.4);
rod('testbench_end', 'metal_dark', [0, 1.14, -0.39], [0, 1.28, -0.12], 0.03);
const knob = (g, x, y, z, r = 0.018, m = 'black') => { turned(g, m, 'z', [x, y, z], [[0, r], [0.02, r * 0.8]], 6); };
{ // oscilloscope with a trace on a round-cornered screen
  const g = 'bench_scope';
  casing(g, 'teal', 0.46, 0.42, 0.02, [[0.97, 0], [1.26, 0]], 0, -0.1); box(g, 'cream', 0.44, 0.27, 0.02, 0, 1.115, 0.115, 0.008);
  for (const s of [-1, 1]) box(g, 'black', 0.04, 0.025, 0.36, s * 0.18, 0.962, -0.1);
  box(g, 'black', 0.22, 0.19, 0.014, -0.085, 1.125, 0.128, 0.006); plate(g, 'glow_deep', 0.19, 0.16, -0.085, 1.125, 0.1375);
  const w = range(9).map((i) => [-0.17 + i * 0.0213, 1.125 + [0, 0.045, 0.06, 0.03, -0.02, -0.055, -0.04, 0, 0.045][i]]);
  for (const i of range(8)) quad(g, 'glow_gold', [[w[i][0], w[i][1] - 0.005, 0.14], [w[i + 1][0], w[i + 1][1] - 0.005, 0.14], [w[i + 1][0], w[i + 1][1] + 0.005, 0.14], [w[i][0], w[i][1] + 0.005, 0.14]], [0, 0, 1]);
  for (const y of [1.06, 1.125, 1.19]) for (const x of [0.085, 0.16]) knob(g, x, y, 0.124); plate(g, 'red', 0.03, 0.015, 0.16, 1.225, 0.1265);
  path(g, 'black', [[-0.19, 1.26, -0.1], [-0.17, 1.31, -0.1], [0.17, 1.31, -0.1], [0.19, 1.26, -0.1]], 0.03, 0.014, [0, 0, 1]);
}
{ // green-screen monitor and keyboard
  const g = 'bench_crt', T = (m, w0, h0, z0, w1, h1, z1, y = 1.19) => loft(g, m, [[w0, h0, z0], [w1, h1, z1]].map(([w, h, z]) => cut(w, h, 0.03).map(([u, v]) => [u, y + v, z])));
  box(g, 'cream', 0.44, 0.08, 0.36, 0, 0.99, -0.15, 0.012); plate(g, 'black', 0.14, 0.014, 0.1, 0.995, 0.0315); plate(g, 'glow_red', 0.014, 0.014, -0.17, 0.995, 0.0315);
  T('top_lo', 0.32, 0.24, -0.36, 0.44, 0.33, -0.12); T('cream', 0.46, 0.35, -0.13, 0.45, 0.34, 0.04); T('black', 0.37, 0.27, 0.035, 0.36, 0.26, 0.046); T('glow_deep', 0.33, 0.23, 0.04, 0.32, 0.22, 0.05);
  for (const [i, w] of [0.2, 0.13, 0.24, 0.17, 0.08].entries()) plate(g, 'glow_screen', w, 0.013, w / 2 - 0.13, 1.265 - i * 0.034, 0.053);
  loft(g, 'cream', [[0.12, 0.985], [0.3, 0.965]].map(([z, y]) => [[-0.23, 0.95, z], [0.23, 0.95, z], [0.23, y, z], [-0.23, y, z]]));
  for (const r of range(3)) quad(g, r === 1 ? 'grey' : 'dark', [[-0.2, 0.9855 - r * 0.0055, 0.14 + r * 0.05], [0.2, 0.9855 - r * 0.0055, 0.14 + r * 0.05], [0.2, 0.981 - r * 0.0055, 0.18 + r * 0.05], [-0.2, 0.981 - r * 0.0055, 0.18 + r * 0.05]], [0, 1, 0]);
}
{ // signal generator, soldering iron and a half-built board
  const g = 'bench_solder';
  box(g, 'cream', 0.4, 0.17, 0.32, -0.12, 1.045, -0.18, 0.014); box(g, 'blue', 0.38, 0.15, 0.012, -0.12, 1.045, -0.018, 0.005);
  turned(g, 'cream', 'z', [-0.21, 1.045, -0.013], [[0, 0.05], [0.008, 0.05]], 12); turned(g, 'black', 'z', [-0.21, 1.045, -0.006], [[0, 0.03], [0.024, 0.022]], 8);
  for (const x of [-0.1, -0.03]) for (const y of [1.015, 1.075]) knob(g, x, y, -0.012, 0.014); plate(g, 'glow_red', 0.02, 0.012, 0.03, 1.085, -0.0105);
  mark(g, 'green', 0.26, 0.17, 0.05, 0.957, 0.2, 0.15); for (const [x, z, m] of [[0.0, 0.17, 'black'], [0.09, 0.15, 'black'], [0.05, 0.24, 'grey'], [0.12, 0.23, 'red'], [-0.03, 0.24, 'amber']]) box(g, m, 0.05, 0.02, 0.022, x, 0.966, z);
  box(g, 'black', 0.1, 0.02, 0.1, 0.3, 0.96, 0.0, 0.004); turned(g, 'metal_chrome', 'y', [0.3, 0.97, 0], [[0, 0.02], [0.1, 0.03]], 8); rod(g, 'orange', [0.3, 1.06, 0], [0.33, 1.2, 0.03], 0.026);
  path(g, 'black', [[0.33, 1.2, 0.03], [0.38, 1.23, 0], [0.42, 1.1, -0.1], [0.4, 0.957, -0.2]], 0.01, 0.01);
}
for (const [i, m] of ['orange', 'teal', 'orange', 'amber', 'teal'].entries()) {
  // parts bins: open at the front, with a label on the lip
  const x = -0.34 + i * 0.165;
  prism('bench_bins', m, [[-0.36, 1.315], [-0.13, 1.315], [-0.12, 1.36], [-0.2, 1.43], [-0.36, 1.43]], x - 0.072, x + 0.072, 0.006);
  quad('bench_bins', 'dark', [[x - 0.056, 1.372, -0.129], [x + 0.056, 1.372, -0.129], [x + 0.056, 1.424, -0.188], [x - 0.056, 1.424, -0.188]], [0, 0.5, 1]);
  quad('bench_bins', 'paper', [[x - 0.035, 1.325, -0.1235], [x + 0.035, 1.325, -0.1235], [x + 0.035, 1.35, -0.1175], [x - 0.035, 1.35, -0.1175]], [0, 0, 1]);
}

// ---- bookcase: 0.9 m bays between uprights, each bay stocked differently
box('bookcase_side', 'wood', 0.05, 2.24, 0.46, 0, 1.12, -0.01, 0.01); box('bookcase_side', 'wood_hi', 0.03, 2.0, 0.01, 0, 1.15, 0.224);
const BOOKS = ['seat', 'green', 'cream', 'dark', 'blue', 'tan', 'red', 'wood_lo', 'teal', 'amber'];
/** A book seen from the front, top and sides; nothing of it touches the back or the shelf that you could see */
function book(g, m, x, y, w, h, d, z, lean, band) {
  const f = z + d, c = Math.cos(lean), s = Math.sin(lean), at = (u, v, k) => [x + u * c + v * s, y + v * c - u * s + (lean > 0 ? w * s : 0), k];
  const v = [at(0, 0, f), at(w, 0, f), at(w, h, f), at(0, h, f), at(0, h, z), at(w, h, z), at(0, 0, z), at(w, 0, z)], mid = at(w / 2, h / 2, z + d / 2);
  sheet(g, m, v, [[0, 1, 2, 3], [3, 2, 5, 4], [0, 3, 4, 6], [1, 7, 5, 2]], (p) => p.map((q, i) => q - mid[i]));
  if (band) quad(g, band, [at(0.006, h * 0.68, f + 0.003), at(w - 0.006, h * 0.68, f + 0.003), at(w - 0.006, h * 0.8, f + 0.003), at(0.006, h * 0.8, f + 0.003)], [0, 0, 1]);
}
const SHELF = [0.12, 0.655, 1.19, 1.725];
for (const [n, g] of ['bookcase_bay1', 'bookcase_bay2', 'bookcase_bay3'].entries()) {
  let seed = 7 + n * 31; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  box(g, 'wood_lo', 0.9, 0.1, 0.4, 0, 0.05, -0.02); box(g, 'wood_lo', 0.9, 2.14, 0.02, 0, 1.17, -0.23);
  for (const y of [...SHELF, 2.225]) { box(g, 'wood', 0.9, 0.035, 0.42, 0, y - 0.0175, -0.02); plate(g, 'wood_hi', 0.9, 0.03, 0, y - 0.0175, 0.193); }
  prism(g, 'wood_hi', [[-0.25, 2.225], [0.21, 2.225], [0.25, 2.28], [0.25, 2.3], [-0.25, 2.3]], -0.45, 0.45);
  for (const [r, y] of SHELF.entries()) {
    const gap = (r * 2 + n) % 4, from = gap === 0 ? -0.12 : -0.415, to = gap === 2 ? 0.1 : 0.4;
    let x = from, last = -1;
    while (x < to - 0.09) {
      const w = 0.045 + rnd() * 0.045, h = 0.27 + rnd() * 0.15, d = 0.2 + rnd() * 0.05;
      let c = Math.floor(rnd() * BOOKS.length); if (c === last) c = (c + 1) % BOOKS.length; last = c;
      book(g, BOOKS[c], x, y, w, h, d, -0.12, 0, rnd() > 0.35 ? (['cream', 'tan', 'amber'].includes(BOOKS[c]) ? 'red' : 'amber') : null);
      x += w + 0.004;
    }
    if (x < 0.32) book(g, BOOKS[(n + r * 3) % 10], x + 0.002, y, 0.055, 0.34, 0.22, -0.12, -0.22, 'cream');
    const ox = gap === 0 ? -0.29 : gap === 2 ? 0.31 : null;
    if (ox === null) continue;
    const kind = (n + r) % 4;
    if (kind === 0) turned(g, 'teal', 'y', [ox, y, 0], [[0, 0.05], [0.03, 0.05], [0.12, 0.085], [0.2, 0.05], [0.26, 0.028], [0.29, 0.045]], 10);
    else if (kind === 1) { box(g, 'metal_trim', 0.2, 0.25, 0.02, ox, y + 0.13, 0.02, 0.008, -0.15); quad(g, 'cream', [[ox - 0.08, y + 0.03, 0.0465], [ox + 0.08, y + 0.03, 0.0465], [ox + 0.08, y + 0.23, 0.0165], [ox - 0.08, y + 0.23, 0.0165]], [0, 0.1, 1]); quad(g, 'blue', [[ox - 0.06, y + 0.06, 0.045], [ox + 0.06, y + 0.06, 0.045], [ox + 0.06, y + 0.15, 0.0315], [ox - 0.06, y + 0.15, 0.0315]], [0, 0.1, 1]); }
    else if (kind === 2) { for (const [i, m] of ['red', 'cream', 'blue'].entries()) box(g, m, 0.22 - i * 0.02, 0.045, 0.24, ox + i * 0.008, y + 0.023 + i * 0.046, 0, 0.006); turned(g, 'metal_trim', 'y', [ox, y + 0.138, 0], [[0, 0.04], [0.02, 0.04], [0.03, 0.014], [0.08, 0.014], [0.1, 0.045], [0.14, 0.05]], 8); }
    else { box(g, 'grey', 0.24, 0.16, 0.16, ox, y + 0.08, 0, 0.012); for (const s of [-1, 1]) turned(g, 'black', 'z', [ox + s * 0.065, y + 0.065, 0.08], [[0, 0.045], [0.008, 0.035]], 10); plate(g, 'cream', 0.2, 0.025, ox, y + 0.135, 0.083); }
  }
}

// ---- grand piano: keys to +z, bass and the lid's hinge at -x
const PI = 'grand_piano';
const RIM = [[-0.75, 0.6], [0.75, 0.6], [0.75, 0.08], [0.7, -0.12], [0.55, -0.32], [0.36, -0.46], [0.24, -0.6], [0.16, -0.78], [0.02, -0.9], [-0.2, -0.95], [-0.6, -0.95], [-0.72, -0.9], [-0.75, -0.8]];
const inset = (k, y) => RIM.map(([x, z]) => [-0.2 + (x + 0.2) * k, y, -0.17 + (z + 0.17) * k]);
loft(PI, 'gloss_black', [inset(0.97, 0.66), inset(1, 0.7), inset(1, 0.99), inset(0.985, 1.0)]);
sheet(PI, 'wood_hi', inset(0.92, 1.004), [range(13)], () => [0, 1, 0]); sheet(PI, 'metal_brass', inset(0.83, 1.008), [range(13)], () => [0, 1, 0]);
for (const i of range(9)) { const x = -0.6 + i * 0.115, z1 = [-0.72, -0.76, -0.76, -0.74, -0.7, -0.58, -0.38, -0.28, -0.18][i]; quad(PI, 'metal_dark', [[x, 1.012, 0.3], [x + 0.012, 1.012, 0.3], [x + 0.002, 1.012, z1], [x - 0.01, 1.012, z1]], [0, 1, 0]); }
for (const [x, z] of [[-0.4, -0.7], [0.05, -0.62]]) rod(PI, 'metal_brass', [x + 0.05, 1.022, 0.3], [x, 1.022, z], 0.035, 0.025, [1, 0, 0]);
box(PI, 'gloss_black', 1.3, 0.03, 0.16, -0.02, 1.02, 0.36, 0.008);
{ const a = 0.62, [c, s] = [Math.cos(a), Math.sin(a)]; const up = (y) => RIM.slice().map(([x, z]) => { const u = (x + 0.75) * 1.01, zz = Math.min(z, 0.24); return [-0.75 + u * c - y * s, 1.005 + u * s + y * c, zz]; });
  loft(PI, 'gloss_black', [up(0), up(0.028)]); rod(PI, 'gloss_black', [0.62, 1, 0.1], [0.4, 1.8, 0.05], 0.03); }
box(PI, 'gloss_black', 1.5, 0.12, 0.38, 0, 0.7, 0.75, 0.015);
for (const s of [-1, 1]) box(PI, 'gloss_black', 0.1, 0.12, 0.36, s * 0.7, 0.81, 0.75, 0.02);
box(PI, 'gloss_black', 1.3, 0.16, 0.03, 0, 0.88, 0.605, 0.008, -0.12); plate(PI, 'metal_brass', 0.16, 0.022, 0, 0.9, 0.627);
box(PI, 'red', 1.3, 0.012, 0.012, 0, 0.785, 0.632); box(PI, 'cream', 1.3, 0.03, 0.27, 0, 0.775, 0.77);
for (const i of range(29)) mark(PI, 'ink', 0.004, 0.27, -0.65 + (i + 1) * (1.3 / 30), 0.793, 0.77);
for (const i of range(30)) if (![2, 6].includes(i % 7) && i < 29) box(PI, 'black', 0.024, 0.022, 0.16, -0.65 + (i + 1) * (1.3 / 30), 0.801, 0.715);
box(PI, 'gloss_black', 0.6, 0.26, 0.02, 0, 1.17, 0.42, 0.01, -0.3); box(PI, 'gloss_black', 0.6, 0.02, 0.05, 0, 1.045, 0.475);
for (const s of [-1, 1]) { const P = (u, v) => [u, 1.18 + v * 0.955, 0.434 - v * 0.296]; const x0 = s * 0.09; const at = (u, v) => { const [a, b, e] = P(x0 + u, v); return [a, b, e]; };
  quad(PI, 'paper', [at(-0.085, -0.11), at(0.085, -0.11), at(0.085, 0.12), at(-0.085, 0.12)], [0, 0.3, 1]);
  for (const k of range(5)) { const v = 0.085 - k * 0.04; quad(PI, 'ink', [at(-0.065, v), at(0.065, v), at(0.065, v + 0.006), at(-0.065, v + 0.006)].map(([a, b, e]) => [a, b, e + 0.003]), [0, 0.3, 1]); quad(PI, 'black', [at(-0.04 + k * 0.017, v), at(-0.025 + k * 0.017, v), at(-0.025 + k * 0.017, v + 0.018), at(-0.04 + k * 0.017, v + 0.018)].map(([a, b, e]) => [a, b, e + 0.005]), [0, 0.3, 1]); } }
for (const [x, z] of [[-0.62, 0.52], [0.62, 0.52], [-0.32, -0.72]]) { turned(PI, 'gloss_black', 'y', [x, 0.07, z], [[0, 0.04], [0.04, 0.045], [0.4, 0.06], [0.46, 0.085], [0.61, 0.085]], 8); turned(PI, 'metal_brass', 'x', [x - 0.018, 0.036, z], [[0, 0.036], [0.036, 0.036]], 8); }
for (const s of [-1, 1]) rod(PI, 'gloss_black', [s * 0.09, 0.68, 0.36], [s * 0.05, 0.16, 0.36], 0.026);
box(PI, 'gloss_black', 0.26, 0.08, 0.12, 0, 0.13, 0.36, 0.015); for (const x of [-0.07, 0, 0.07]) box(PI, 'metal_brass', 0.03, 0.014, 0.13, x, 0.11, 0.47, 0.004);

// ---- railing: sleeves over the plain bars and posts sceneBuilder draws for every railing, a metre of rail that stretches
loft('rail_bar', 'wood', [-0.5, 0.5].map((x) => [[-0.045, 0.965], [0.045, 0.965], [0.062, 0.995], [0.062, 1.03], [0.035, 1.062], [-0.035, 1.062], [-0.062, 1.03], [-0.062, 0.995]].map(([z, y]) => [x, y, z])));
box('rail_bar', 'metal_trim', 1, 0.022, 0.07, 0, 0.955, 0);
box('rail_bar', 'metal_trim', 1, 0.082, 0.082, 0, 0.525, 0, 0.008); box('rail_bar', 'metal_trim', 1, 0.03, 0.03, 0, 0.16, 0);
turned('rail_post', 'metal_trim', 'y', [0, 0, 0], [[0, 0.085], [0.018, 0.085], [0.04, 0.052], [0.44, 0.05], [0.45, 0.066], [0.6, 0.066], [0.61, 0.05], [0.94, 0.05], [0.95, 0.075], [1.075, 0.075], [1.09, 0.04], [1.11, 0.055], [1.14, 0.055], [1.165, 0.025]], 8);

await ba.asset.export(await finish(params.out));

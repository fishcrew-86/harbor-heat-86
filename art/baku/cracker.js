// The Cracker, his den and the locked crates (#15). From the repo root:
//   ba --session cracker script --params '{"out":"<abs path>/src/assets/models/art/cracker.glb"}' art/baku/cracker.js
// Game coordinates: x to the left of whoever faces +z, y up, z forwards, in metres. `ck_him_*` are parts of one man, each on
// its own joint (HIM in crackerDen.ts holds the same joints), so he can breathe, look up and work. `ck_den_*`, the things in his den, are
// laid out round him, his bench a metre in front. The crates stand on y = 0, their sizes the ones in lockedCrateMesh.ts.
import { kit } from './kit.js';
await ba.session.reset({});
const { mesh, sheet, box, turned, rod, path, loft, pivot, finish } = kit({
  skin: 0xd39b74, skin_dark: 0xa56f4e, skin_light: 0xe0ac86, lip: 0x9a5a48, grey: 0xe4e2dc, grey_dark: 0xb9b6af, white: 0xf5f0e4, iris: 0x3f6b63, eye: 0x1d1613,
  wool: 0x3d86a0, wool_dark: 0x2c6379, wool_hi: 0x55a2bb, shirt: 0xe4d9bf, shirt_dark: 0xbfb193, scarf: 0xc23b33, scarf_dark: 0x8f2925, jeans: 0x3c4f6b, jeans_dark: 0x2c3b52,
  leather: 0x7c4a2a, leather_dark: 0x54301b, leather_hi: 0x9a6239, stitch: 0xe0b878, glove: 0x2b2a2e, glove_hi: 0x3d3c42, boot: 0x33251c, sole: 0x17130f,
  metal_brass: 0xd9a441, metal_brass_dark: 0x9c6f26, metal_steel: 0xb4bcc4, metal_iron: 0x565d66, metal_dark: 0x2e333a, gloss_lens: 0x8fd6e6, gloss_dark: 0x17181d,
  wood: 0xa9743f, wood_hi: 0xc48d54, wood_lo: 0x7c5029, plank: 0x8e5e33, plank_hi: 0xa8733f, plank_lo: 0x6d4524, batten: 0x51331c, straw: 0xe0bd5e, straw_dark: 0xb98f3b,
  peg: 0x5d5a58, hole: 0x2b2927, red: 0xc5352c, red_dark: 0x8d221d, red_hi: 0xdd5348, safe: 0x6d8f87, safe_hi: 0x86a9a0, safe_dark: 0x47605a, inside: 0x1b1f20, pale: 0xefe5cc,
  dark: 0x1c1d22, dark_hi: 0x2e3038, rubber: 0x1f2023, tin: 0x3f7a57, cream: 0xe9dcb6, blue: 0x3b6fa8, mat: 0x4b4a52, mat_hi: 0x605f69, card: 0xc39a62,
  case: 0x36414f, case_hi: 0x4a5767, case_dark: 0x222a35, vault: 0x25262d, vault_hi: 0x3a3b45, metal_gold: 0xe0ac34, metal_gold_dark: 0xa77a1c,
  glow_bulb: 0xfff0c4, glow_amber: 0xffb347, glow_cyan: 0x22e4ff, glow_red: 0xff2f4b, glow_pink: 0xff2e88, glow_seal: 0xffc04d,
});
const T = Math.PI * 2, range = (n) => [...Array(n).keys()];
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b) => a.map((v, i) => v + b[i]), mul = (a, k) => a.map((v) => v * k);
const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const pw = (v, p) => Math.sign(v) * Math.abs(v) ** p;
/** Level ring at [y, rx, rz, cz, cx]; sq under 1 squares it off */
const ring = ([y, rx, rz, cz = 0, cx = 0], n = 14, sq = 0.85) => range(n).map((i) => { const a = ((i + 0.5) / n) * T; return [cx + pw(Math.sin(a), sq) * rx, y, cz + pw(Math.cos(a), sq) * rz]; });
const solid = (g, m, st, n, sq) => loft(g, m, st.map((s) => ring(s, n, sq)));
/** Round limb through [x, y, z, r, r2] points */
function limb(g, m, pts, n = 9) {
  let side = [1, 0, 0];
  loft(g, m, pts.map(([x, y, z, r, r2 = r], i) => {
    const d = unit(sub(pts[Math.min(pts.length - 1, i + 1)].slice(0, 3), pts[Math.max(0, i - 1)].slice(0, 3)));
    const w = unit(cross(d, side)); side = unit(cross(w, d));
    return range(n).map((k) => { const a = ((k + 0.5) / n) * T; return add([x, y, z], add(mul(side, Math.cos(a) * r), mul(w, Math.sin(a) * r2))); });
  }));
}
/** Part of a garment: the arc from angle a0 to a1 (0 is the front) of [y, rx, rz, cz] stations, t thick, `out` clear of what is under it */
function panel(g, m, st, a0, a1, out, t = 0.012, n = 9, sq = 0.85) {
  const side = ([y, rx, rz, cz = 0, k = 1], o) => range(n).map((i) => { const a = (a0 + (a1 - a0) * i / (n - 1)) * k; return [pw(Math.sin(a), sq) * (rx + o), y, cz + pw(Math.cos(a), sq) * (rz + o)]; });
  loft(g, m, st.map((s) => [...side(s, out + t), ...side(s, out).reverse()]));
}
/** A flat outline of [x, y] in a plane at z, d thick */
const plate = (g, m, pts, z, d) => loft(g, m, [z - d / 2, z + d / 2].map((q) => pts.map(([x, y]) => [x, y, q])));
/** A ring of tube round an axis */
function hoop(g, m, [x, y, z], R, r, axis = 'z', from = 0, to = T, n = 14, k = 6) {
  const whole = to - from > T - 0.01, st = range(whole ? n : n + 1).map((i) => { const a = from + (to - from) * i / n, c = Math.cos(a), s = Math.sin(a);
    return range(k).map((j) => { const b = j / k * T, q = R + Math.cos(b) * r, o = Math.sin(b) * r; return axis === 'z' ? [x + c * q, y + s * q, z + o] : axis === 'y' ? [x + c * q, y + o, z + s * q] : [x + o, y + s * q, z + c * q]; }); });
  if (!whole) return loft(g, m, st);
  const v = st.flat(), f = []; for (const i of range(n)) for (const j of range(k)) { const p = (i + 1) % n, q = (j + 1) % k; f.push([i * k + j, i * k + q, p * k + q, p * k + j]); }
  mesh(g, m, v, f);
}

/* ================= him ================= */
const HIP = [0, 0.93, 0], NECK = [0, 1.47, 0.05], SHOULDER = { l: [0.215, 1.375, 0.03], r: [-0.215, 1.375, 0.03] };
const both = (f) => { f(1, 'l'); f(-1, 'r'); };
{ const g = 'ck_him_legs';
  both((s) => {
    limb(g, 'jeans', [[s * 0.075, 0.95, 0, 0.098, 0.108], [s * 0.1, 0.8, 0.005, 0.098, 0.106], [s * 0.115, 0.52, 0.02, 0.073, 0.078], [s * 0.12, 0.44, 0.02, 0.07, 0.074], [s * 0.125, 0.16, -0.005, 0.064, 0.07]], 10);
    limb(g, 'jeans_dark', [[s * 0.125, 0.185, -0.004, 0.071, 0.077], [s * 0.126, 0.125, -0.006, 0.073, 0.08]], 10); // turned-up cuffs
    limb(g, 'boot', [[s * 0.126, 0.14, -0.005, 0.058, 0.066], [s * 0.128, 0.05, 0, 0.06, 0.075]], 10);
    loft(g, 'boot', [[0.03, 0.058, 0.125], [0.075, 0.054, 0.115], [0.112, 0.036, 0.06]].map(([y, w, l]) => ring([y, w, l, 0.06, s * 0.132], 12, 0.75)));
    loft(g, 'sole', [[0, 0.06, 0.13], [0.032, 0.063, 0.134]].map(([y, w, l]) => ring([y, w, l, 0.058, s * 0.132], 12, 0.75)));
  });
  solid(g, 'jeans', [[0.8, 0.13, 0.095], [0.88, 0.17, 0.12], [0.96, 0.172, 0.122]], 14);
}
// the body: a cream work shirt, a red scarf, and a leather apron that crosses at his back
const TRUNK = [[0.92, 0.172, 0.12, 0], [1.0, 0.176, 0.13, 0.008], [1.12, 0.18, 0.138, 0.016], [1.24, 0.194, 0.135, 0.02], [1.33, 0.202, 0.126, 0.02], [1.4, 0.185, 0.108, 0.02], [1.445, 0.125, 0.088, 0.028], [1.475, 0.075, 0.07, 0.04]];
{ const g = 'ck_him_body'; pivot(g, ...HIP);
  solid(g, 'shirt', TRUNK, 16);
  panel(g, 'leather_dark', [[0.935, 0.174, 0.122], [0.985, 0.177, 0.13]], -Math.PI * 0.98, Math.PI * 0.98, 0.006, 0.012, 22); // belt
  // the apron, waist to shin and bib, with a rolled edge and stitching
  const skirt = [[0.42, 0.2, 0.16, 0.03], [0.62, 0.195, 0.152, 0.022], [0.84, 0.186, 0.138, 0.01], [0.95, 0.176, 0.126, 0.002], [1.02, 0.178, 0.132, 0.009]];
  panel(g, 'leather', skirt, -1.5, 1.5, 0.02, 0.014, 11);
  panel(g, 'leather_dark', [[0.405, 0.2, 0.16, 0.031], [0.435, 0.2, 0.16, 0.03]], -1.52, 1.52, 0.016, 0.022, 11);
  const bib = [[1.0, 0.177, 0.131, 0.008, 1], [1.1, 0.18, 0.138, 0.015, 0.86], [1.22, 0.192, 0.136, 0.019, 0.72], [1.335, 0.203, 0.127, 0.02, 0.6]];
  panel(g, 'leather', bib, -1.35, 1.35, 0.014, 0.014, 9);
  panel(g, 'leather_dark', [[1.322, 0.202, 0.127, 0.02, 0.62], [1.35, 0.2, 0.125, 0.02, 0.6]], -1.35, 1.35, 0.012, 0.022, 9);
  panel(g, 'stitch', [[1.3, 0.2, 0.129, 0.02, 0.6], [1.305, 0.2, 0.129, 0.02, 0.6]], -1.25, 1.25, 0.022, 0.0085, 9);
  // straps over the shoulders, brass buckles
  both((s) => {
    limb(g, 'leather_dark', [[s * 0.105, 1.335, 0.158, 0.019, 0.006], [s * 0.108, 1.4, 0.142, 0.019, 0.007], [s * 0.105, 1.44, 0.09, 0.019, 0.008], [s * 0.098, 1.452, 0.03, 0.019, 0.008], [s * 0.085, 1.42, -0.055, 0.019, 0.008], [s * 0.03, 1.25, -0.128, 0.019, 0.008], [-s * 0.07, 1.02, -0.13, 0.019, 0.008]], 6);
    box(g, 'metal_brass', 0.05, 0.042, 0.012, s * 0.105, 1.348, 0.166, 0.004); box(g, 'leather_dark', 0.026, 0.02, 0.014, s * 0.105, 1.348, 0.1675);
  });
  // chest pocket of picks
  panel(g, 'leather_hi', [[1.115, 0.182, 0.139, 0.016], [1.225, 0.193, 0.137, 0.019]], -0.42, 0.42, 0.03, 0.012, 7);
  panel(g, 'stitch', [[1.212, 0.192, 0.137, 0.019], [1.217, 0.192, 0.137, 0.019]], -0.4, 0.4, 0.036, 0.0085, 7);
  [-0.055, -0.03, -0.005, 0.02, 0.045].forEach((x, i) => { const h = 1.265 + (i % 3) * 0.014; rod(g, 'metal_steel', [x, 1.18, 0.187], [x, h, 0.187], 0.007, 0.007); box(g, i % 2 ? 'red' : 'metal_brass', 0.013, 0.028, 0.013, x, h, 0.187); });
  // two big pockets on the skirt, a folding rule in one and a rag out of the other
  both((s) => {
    const z = 0.166;
    plate(g, 'leather_hi', [[s * 0.03, 0.66], [s * 0.125, 0.66], [s * 0.128, 0.82], [s * 0.03, 0.82]], z, 0.02);
    box(g, 'stitch', 0.092, 0.005, 0.006, s * 0.078, 0.808, z + 0.011);
  });
  box(g, 'pale', 0.024, 0.13, 0.012, 0.055, 0.85, 0.168); box(g, 'straw', 0.024, 0.13, 0.01, 0.075, 0.838, 0.166);
  mesh(g, 'scarf', [[-0.105, 0.83, 0.17], [-0.05, 0.835, 0.17], [-0.045, 0.72, 0.19], [-0.08, 0.69, 0.192], [-0.115, 0.735, 0.188], [-0.08, 0.83, 0.15], [-0.08, 0.73, 0.166]], [[0, 1, 2, 3, 4], [1, 0, 5], [2, 1, 5, 6], [3, 2, 6], [4, 3, 6], [0, 4, 6, 5]]);
  // scarf: a rolled band round the neck and its knot
  loft(g, 'scarf', [[1.425, 0.118, 0.105, 0.036], [1.452, 0.114, 0.108, 0.042], [1.485, 0.09, 0.09, 0.046], [1.5, 0.074, 0.076, 0.048]].map((s) => ring(s, 14, 0.95)));
  loft(g, 'scarf_dark', [[1.44, 0.024, 0.02, 0.152], [1.462, 0.03, 0.026, 0.152], [1.482, 0.02, 0.018, 0.146]].map((s) => ring(s, 8)));
  both((s) => mesh(g, s > 0 ? 'scarf' : 'scarf_dark', [[0, 1.462, 0.158], [s * 0.05, 1.41, 0.176], [s * 0.018, 1.38, 0.182], [-s * 0.012, 1.44, 0.17], [s * 0.012, 1.44, 0.145]], s > 0 ? [[0, 1, 2, 3].reverse(), [0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]] : [[0, 1, 2, 3], [0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]]));
}
{ const g = 'ck_him_head', Z = 0.075, at = (st) => st.map(([y, rx, rz, cz = 0]) => [y, rx, rz, cz + Z]); pivot(g, ...NECK);
  limb(g, 'skin', [[0, 1.44, 0.04, 0.056], [0, 1.52, 0.055, 0.054], [0, 1.57, 0.065, 0.058]], 10);
  // skull and jaw
  solid(g, 'skin', at([[1.508, 0.03, 0.026, 0.066], [1.52, 0.052, 0.052, 0.046], [1.552, 0.074, 0.084, 0.02], [1.6, 0.086, 0.1, 0.006], [1.65, 0.092, 0.106, 0], [1.7, 0.092, 0.107, 0], [1.75, 0.084, 0.098, -0.004], [1.785, 0.055, 0.064, -0.006]]), 14, 0.88);
  // beard along the jaw, cropped and grey, and hair at the sides under the hat
  panel(g, 'grey_dark', at([[1.507, 0.034, 0.03, 0.064, 1], [1.522, 0.056, 0.055, 0.046, 1], [1.553, 0.076, 0.086, 0.02, 1], [1.585, 0.084, 0.097, 0.009, 1]]), -1.75, 1.75, 0.0, 0.009, 13, 0.88);
  both((s) => { panel(g, 'grey_dark', at([[1.58, 0.084, 0.097, 0.009], [1.665, 0.092, 0.106, 0]]), s * 1.3, s * 1.72, -0.003, 0.007, 4, 0.88); });
  panel(g, 'grey', at([[1.575, 0.08, 0.094, 0.01], [1.66, 0.092, 0.106, 0], [1.69, 0.092, 0.107, 0]]), 1.95, T - 1.95, 0, 0.011, 9, 0.88);
  // the face: broad nose, moustache, cheeks, ears, heavy brows
  const F = 0.106 + Z;
  loft(g, 'skin_light', [[[-0.011, 1.672, F - 0.012], [0.011, 1.672, F - 0.012], [0.008, 1.672, F + 0.012], [-0.008, 1.672, F + 0.012]], [[-0.02, 1.622, F - 0.012], [0.02, 1.622, F - 0.012], [0.013, 1.626, F + 0.034], [-0.013, 1.626, F + 0.034]], [[-0.022, 1.606, F - 0.012], [0.022, 1.606, F - 0.012], [0.012, 1.604, F + 0.026], [-0.012, 1.604, F + 0.026]]]);
  both((s) => {
    limb(g, 'skin', [[s * 0.026, 1.624, F - 0.018, 0.008, 0.008], [s * 0.042, 1.618, F - 0.017, 0.016, 0.014], [s * 0.058, 1.62, F - 0.027, 0.018, 0.015], [s * 0.076, 1.628, F - 0.05, 0.01, 0.01]], 9);
    loft(g, 'grey', [[0, 1.594, F + 0.012, 0.013], [s * 0.022, 1.59, F + 0.012, 0.014], [s * 0.044, 1.575, F - 0.002, 0.011], [s * 0.058, 1.553, F - 0.018, 0.004]].map(([x, y, z, r]) => [[x, y + r, z - 0.006], [x, y + r * 0.2, z + r * 0.75], [x, y - r, z], [x, y - r * 0.4, z - 0.016]]));
    loft(g, 'skin', [0, 1].map((k) => [[s * (0.09 + k * 0.016), 1.6, Z + 0.004], [s * (0.09 + k * 0.021), 1.625, Z + 0.02 - k * 0.006], [s * (0.09 + k * 0.022), 1.66, Z + 0.016 - k * 0.012], [s * (0.09 + k * 0.018), 1.662, Z - 0.012], [s * (0.09 + k * 0.016), 1.62, Z - 0.014]]));
  });
  box(g, 'lip', 0.04, 0.009, 0.01, 0, 1.567, F - 0.0045);
  // his right eye, open and looking at you; a brow over it
  const ex = -0.036, ey = 1.662, plane = F - 0.0045;
  plate(g, 'white', [[-0.021, -0.001], [-0.009, -0.0105], [0.01, -0.01], [0.02, 0.001], [0.009, 0.011], [-0.01, 0.0115]].map(([x, y]) => [ex + x, ey + y]), plane, 0.012);
  plate(g, 'iris', range(8).map((i) => [ex + 0.002 + Math.cos(i / 8 * T) * 0.0088, ey + Math.sin(i / 8 * T) * 0.0094]), plane + 0.002, 0.012);
  plate(g, 'eye', range(6).map((i) => [ex + 0.002 + Math.cos(i / 6 * T) * 0.0045, ey + Math.sin(i / 6 * T) * 0.0045]), plane + 0.004, 0.012);
  plate(g, 'skin_dark', [[-0.024, 0.004], [0.022, 0.006], [0.012, 0.0165], [-0.012, 0.0165]].map(([x, y]) => [ex + x, ey + y]), plane + 0.004, 0.012);
  plate(g, 'grey', [[-0.034, 0.017], [0.02, 0.018], [0.024, 0.026], [-0.004, 0.035], [-0.034, 0.028]].map(([x, y]) => [ex + x, ey + y]), plane + 0.004, 0.02);
  plate(g, 'grey', [[0.034, 0.021], [-0.02, 0.022], [-0.024, 0.03], [0.004, 0.041], [0.034, 0.033]].map(([x, y]) => [-ex + x, ey + y]), plane + 0.004, 0.02);
  // the loupe over his left: a stepped brass barrel with a lens, on a leather strap round the hat
  const lx = 0.037, ly = 1.66;
  turned(g, 'leather_dark', 'z', [lx, ly, F - 0.02], [[0, 0.03], [0.022, 0.03]], 14);
  turned(g, 'metal_brass', 'z', [lx, ly, F], [[0, 0.024], [0.012, 0.025], [0.014, 0.021], [0.034, 0.021], [0.036, 0.027], [0.054, 0.029], [0.056, 0.024], [0.05, 0.023]], 16);
  turned(g, 'metal_brass_dark', 'z', [lx, ly, F + 0.02], [[0, 0.0225], [0.008, 0.0225]], 16);
  turned(g, 'gloss_lens', 'z', [lx, ly, F + 0.046], [[0, 0.0235], [0.004, 0.0235], [0.008, 0.012]], 14);
  // knitted hat, its turned-up edge ribbed, pulled back a little
  const hat = at([[1.688, 0.097, 0.113, -0.003], [1.74, 0.101, 0.115, -0.006], [1.79, 0.09, 0.103, -0.013], [1.825, 0.062, 0.072, -0.022], [1.842, 0.026, 0.03, -0.028]]);
  solid(g, 'wool', hat, 16, 0.92);
  range(24).forEach((i) => { const a = i / 24 * T; panel(g, i % 2 ? 'wool_hi' : 'wool_dark', at([[1.682, 0.098, 0.114, -0.002], [1.736, 0.1, 0.116, -0.004]]), a, a + T / 24, 0.002, i % 2 ? 0.0125 : 0.009, 2, 0.92); });
  panel(g, 'leather_dark', at([[1.698, 0.098, 0.114, -0.002], [1.718, 0.099, 0.115, -0.003]]), 0.42, T - 0.0, 0.0145, 0.006, 24, 0.92);
  limb(g, 'leather_dark', [[lx + 0.008, ly + 0.024, F + 0.004, 0.009, 0.005], [lx + 0.012, 1.692, F + 0.024, 0.01, 0.005], [lx + 0.012, 1.716, F + 0.022, 0.01, 0.005]], 5);
}
/** A gloved hand with bare fingertips: at the wrist W, fingers towards f, the back of it towards u; curl 0 is flat, 1 a fist */
function hand(g, W, f, u, s, curl) {
  f = unit(f); u = unit(sub(u, mul(f, f[0] * u[0] + f[1] * u[1] + f[2] * u[2]))); const r = mul(cross(f, u), s); // r points to the thumb
  const p = (a, b, c) => add(W, add(mul(f, a), add(mul(r, b), mul(u, c))));
  const slab = (m, st) => loft(g, m, st.map(([a, w0, w1, h0, h1]) => [p(a, w0, h0), p(a, w1, h0), p(a, w1 + 0.002, (h0 + h1) / 2), p(a, w1, h1), p(a, w0, h1), p(a, w0 - 0.002, (h0 + h1) / 2)]));
  slab('glove', [[-0.012, -0.027, 0.027, -0.019, 0.017], [0.02, -0.035, 0.034, -0.02, 0.016], [0.07, -0.042, 0.04, -0.017, 0.014], [0.086, -0.04, 0.038, -0.013, 0.009]]);
  slab('glove_hi', [[0.022, -0.02, 0.02, 0.012, 0.02], [0.06, -0.026, 0.026, 0.01, 0.0185]]);
  range(4).forEach((i) => {
    const b = -0.031 + i * 0.0205, long = [0.84, 1, 1.06, 0.98][i]; let a = 0.08, c = 0, ang = 0; const pts = [[...p(a, b, c), 0.0105]];
    [0.034, 0.026, 0.022].forEach((l, k) => { ang += curl * [0.75, 1.1, 0.8][k]; a += Math.cos(ang) * l * long; c -= Math.sin(ang) * l * long; pts.push([...p(a, b, c), [0.0103, 0.0095, 0.0072][k]]); });
    limb(g, 'glove', pts.slice(0, 2), 6); limb(g, 'skin', pts.slice(1), 6);
  });
  limb(g, 'glove', [[...p(0.016, 0.026, -0.008), 0.015], [...p(0.044, 0.05, -0.016), 0.0125]], 6);
  limb(g, 'skin', [[...p(0.044, 0.05, -0.016), 0.0115], [...p(0.07, 0.054, -0.026), 0.0105], [...p(0.09, 0.046, -0.034), 0.007]], 6);
}
// arms: sleeves rolled over the elbow, bare forearms reaching for the bench
both((s, e) => { const g = `ck_him_arm_${e}`, S = SHOULDER[e], E = [s * 0.305, 1.12, 0.1], W = s > 0 ? [0.12, 0.985, 0.36] : [-0.1, 1.03, 0.35];
  const mid = (a, b, k) => add(a, mul(sub(b, a), k)); pivot(g, ...S);
  limb(g, 'shirt', [[s * 0.1, 1.4, 0.022, 0.05, 0.068], [s * 0.16, 1.39, 0.026, 0.062, 0.074], [S[0] + s * 0.006, 1.35, 0.03, 0.066, 0.072], [...mid(S, E, 0.45), 0.06, 0.063], [...mid(S, E, 0.85), 0.055, 0.058], [...E, 0.052, 0.054]], 11);
  limb(g, 'shirt_dark', [[...mid(E, W, -0.02), 0.057], [...mid(E, W, 0.1), 0.062], [...mid(E, W, 0.22), 0.059]], 11);
  limb(g, 'shirt', [[...mid(E, W, 0.16), 0.0635], [...mid(E, W, 0.25), 0.0615]], 11);
  limb(g, 'skin', [[...mid(E, W, 0.15), 0.047], [...mid(E, W, 0.42), 0.049, 0.046], [...mid(E, W, 0.75), 0.036, 0.034], [...mid(E, W, 1), 0.029, 0.026]], 10);
  limb(g, 'leather_dark', [[...mid(E, W, 0.85), 0.037, 0.035], [...mid(E, W, 0.97), 0.035, 0.033]], 10);
  if (s > 0) { // holds the lock he is on
    hand(g, W, [-0.5, -0.12, 0.62], [0.45, 0.85, 0.2], s, 0.62);
    const c = [0.045, 0.93, 0.455];
    box(g, 'metal_brass', 0.07, 0.062, 0.03, ...c, 0.006); box(g, 'metal_brass_dark', 0.074, 0.012, 0.034, c[0], c[1] - 0.022, c[2]); box(g, 'gloss_dark', 0.01, 0.022, 0.004, c[0], c[1], c[2] + 0.016);
    hoop(g, 'metal_steel', [c[0], c[1] + 0.032, c[2]], 0.022, 0.0055, 'z', 0, Math.PI, 8, 6);
  } else { // and a pick between his fingers
    hand(g, W, [0.42, -0.35, 0.6], [-0.3, 0.9, 0.3], s, 0.72);
    const a = [-0.055, 0.975, 0.45], b = [0.03, 0.935, 0.475];
    rod(g, 'metal_steel', a, b, 0.006, 0.006); rod(g, 'red', add(a, [-0.055, 0.03, -0.014]), a, 0.013, 0.013);
  }
});

/* ================= things ================= */
/** Tools lie or hang with their back on z = 0 at (x, y) */
function crowbar(g, x, y, z, m, tilt = 0, k = 1) {
  const c = Math.cos(tilt), s = Math.sin(tilt), P = (u, v, w = 0, r = 0.013) => [x + (u * c - v * s) * k, y + (u * s + v * c) * k, z + w, r];
  limb(g, m, [P(0, -0.36, 0.012, 0.006), P(0, -0.33, 0.016), P(0, 0.3), P(0.012, 0.345), P(0.045, 0.365), P(0.075, 0.345), P(0.085, 0.315, 0, 0.007)], 6);
  limb(g, 'metal_steel', [P(0, -0.375, 0.012, 0.012), P(0, -0.355, 0.012, 0.0125)], 6);
}
function padlock(g, x, y, z, m, { open = false, k = 1, flat = false, far = false } = {}) { // far: fewer sides, for one seen from across the room
  const w = 0.085 * k, h = 0.075 * k, d = 0.034 * k;
  if (flat) { box(g, m, w, d, h, x, y + d / 2, z, 0.006 * k); box(g, 'gloss_dark', 0.012 * k, 0.002, 0.026 * k, x, y + d + 0.001, z); hoop(g, 'metal_steel', [x + (open ? 0.014 * k : 0), y + d / 2, z - h / 2 - (open ? 0.012 : 0)], 0.026 * k, 0.006 * k, 'y', Math.PI, T, 8, 6); return; }
  box(g, m, w, h, d, x, y + h / 2, z, 0.006 * k); box(g, m === 'metal_steel' ? 'metal_iron' : 'metal_brass_dark', w * 1.03, 0.01 * k, d * 1.05, x, y + 0.014 * k, z);
  turned(g, 'gloss_dark', 'z', [x, y + h * 0.56, z + d / 2 - 0.001], [[0, 0.009 * k], [0.003, 0.009 * k]], far ? 5 : 8); box(g, 'gloss_dark', 0.007 * k, 0.022 * k, 0.003, x, y + h * 0.38, z + d / 2 + 0.001);
  for (const s of [-1, 1]) if (s < 0 || !open) rod(g, 'metal_steel', [x + s * 0.026 * k, y + h, z], [x + s * 0.026 * k, y + h + 0.018 * k, z], 0.012 * k, 0.012 * k);
  hoop(g, 'metal_steel', [x + (open ? 0.004 : 0), y + h + (open ? 0.034 : 0.016) * k, z], 0.026 * k, 0.0062 * k, 'z', open ? 0.35 : 0, Math.PI + (open ? 0.35 : 0), far ? 6 : 8, far ? 4 : 6);
}
/** Planks across x with a little of each showing its own shade */
const planks = (g, n, w, h, d, x, y, z, up = true) => range(n).forEach((i) => { const k = (i + 0.5) / n - 0.5; box(g, ['plank', 'plank_hi', 'plank', 'plank_lo'][(i * 7 + n) % 4], up ? w : w / n - 0.006, up ? h / n - 0.006 : h, d + (i % 3) * 0.002, x + (up ? 0 : k * w), y + (up ? k * h : 0), z, 0.004); });

/* ---------------- the den round him: he stands at (0.62, 0, 0.22) ---------------- */
{ let g = 'ck_den_bench'; const Y = 0.8;
  // workbench, built over the folding table: thick top, plank front with drawers, steel corners
  range(5).forEach((i) => box(g, ['wood', 'wood_hi', 'wood', 'wood_lo', 'wood_hi'][i], 2.06, 0.08, 0.172, 0, Y - 0.04, 0.652 + i * 0.176, 0.006));
  for (const s of [-1, 1]) for (const z of [0.64, 1.37]) { box(g, 'batten', 0.1, 0.72, 0.1, s * 0.955, 0.36, z, 0.008); box(g, 'metal_iron', 0.112, 0.06, 0.112, s * 0.955, 0.69, z, 0.006); box(g, 'metal_iron', 0.112, 0.05, 0.112, s * 0.955, 0.025, z, 0.004); }
  planks(g, 4, 1.82, 0.46, 0.03, 0, 0.27, 1.4);
  box(g, 'batten', 1.84, 0.66, 0.02, 0, 0.41, 1.375);
  for (const s of [-1, 1]) planks(g, 5, 0.03, 0.66, 0.66, s * 0.97, 0.38, 1.0);
  for (const x of [-0.6, 0, 0.6]) { box(g, 'wood_hi', 0.54, 0.17, 0.035, x, 0.61, 1.405, 0.008); box(g, 'wood', 0.47, 0.11, 0.012, x, 0.61, 1.425, 0.004); limb(g, 'metal_brass', [[x - 0.06, 0.615, 1.43, 0.007], [x - 0.05, 0.605, 1.455, 0.008], [x + 0.05, 0.605, 1.455, 0.008], [x + 0.06, 0.615, 1.43, 0.007]], 6); }
  box(g, 'metal_iron', 2.08, 0.022, 0.02, 0, Y - 0.05, 1.446); // steel nosing
  range(9).forEach((i) => turned(g, 'metal_steel', 'z', [-0.96 + i * 0.24, Y - 0.05, 1.454], [[0, 0.007], [0.005, 0.004]], 6));
  g = 'ck_den_benchtop';
  // leather mat he works on, with a roll of picks, open locks and springs
  box(g, 'leather_dark', 0.66, 0.012, 0.5, 0.56, Y + 0.006, 1.0, 0.004); box(g, 'leather', 0.62, 0.006, 0.46, 0.56, Y + 0.013, 1.0);
  box(g, 'leather_hi', 0.3, 0.01, 0.24, -0.015, Y + 0.006, 0.87, 0.003); box(g, 'stitch', 0.29, 0.003, 0.012, -0.015, Y + 0.012, 0.83);
  range(8).forEach((i) => { const x = -0.135 + i * 0.034; rod(g, 'metal_steel', [x, Y + 0.018, 0.77], [x, Y + 0.018, 0.92], 0.007, 0.006, [1, 0, 0]); rod(g, ['red', 'metal_brass', 'blue'][i % 3], [x, Y + 0.019, 0.88], [x, Y + 0.02, 0.96], 0.014, 0.012, [1, 0, 0]); });
  padlock(g, 0.93, Y, 1.34, 'metal_brass', { open: true, k: 1.5 }); padlock(g, 0.96, Y, 1.12, 'metal_steel', { open: true, flat: true, k: 1.3 }); padlock(g, 0.06, Y, 1.33, 'metal_steel', { k: 1.3 });
  range(7).forEach((i) => turned(g, i % 2 ? 'metal_brass' : 'metal_steel', 'y', [0.34 + (i * 0.37 % 0.16), Y, 1.22 + (i * 0.53 % 0.14)], [[0, 0.012], [0.008, 0.012]], 7));
  // desk lamp on a sprung arm, over the mat
  turned(g, 'red_dark', 'y', [0.95, Y, 0.72], [[0, 0.085], [0.018, 0.085], [0.035, 0.03], [0.05, 0.02]], 14);
  for (const o of [-0.016, 0.016]) { rod(g, 'metal_steel', [0.95 + o, Y + 0.04, 0.72], [1.03 + o, 1.16, 0.64], 0.01, 0.01); rod(g, 'metal_steel', [1.03 + o, 1.16, 0.64], [0.93 + o, 1.4, 0.8], 0.01, 0.01); }
  turned(g, 'red', 'x', [1.0, 1.16, 0.64], [[0, 0.022], [0.06, 0.022]], 10);
  { const a = [0.93, 1.41, 0.8], d = unit([-0.35, -0.8, 0.3]); limb(g, 'red', [[...add(a, mul(d, -0.03)), 0.024], [...add(a, mul(d, 0.02)), 0.034], [...add(a, mul(d, 0.05)), 0.05], [...add(a, mul(d, 0.13)), 0.098], [...add(a, mul(d, 0.14)), 0.1]], 14); limb(g, 'glow_bulb', [[...add(a, mul(d, 0.139)), 0.085], [...add(a, mul(d, 0.146)), 0.08]], 14); }
  // a mug, an oil can and a stethoscope
  turned(g, 'cream', 'y', [-0.12, Y, 1.24], [[0, 0.036], [0.004, 0.04], [0.09, 0.042], [0.09, 0.035], [0.075, 0.034]], 12); turned(g, 'leather_dark', 'y', [-0.12, Y + 0.06, 1.24], [[0, 0.03], [0.016, 0.034]], 12); hoop(g, 'cream', [-0.165, Y + 0.047, 1.24], 0.024, 0.006, 'z', Math.PI * 0.5, Math.PI * 1.5, 7, 6); box(g, 'red', 0.03, 0.03, 0.004, -0.12, Y + 0.05, 1.281);
  turned(g, 'tin', 'y', [-0.2, Y, 0.74], [[0, 0.05], [0.06, 0.05], [0.09, 0.02], [0.1, 0.016]], 12); limb(g, 'metal_steel', [[-0.2, Y + 0.09, 0.74, 0.009], [-0.2, Y + 0.16, 0.755, 0.006], [-0.2, Y + 0.21, 0.79, 0.003]], 6);
  limb(g, 'rubber', [[0.3, Y + 0.012, 1.4, 0.007], [0.4, Y + 0.012, 1.33, 0.007], [0.52, Y + 0.012, 1.39, 0.007], [0.62, Y + 0.012, 1.33, 0.007], [0.66, Y + 0.012, 1.38, 0.007]], 6); turned(g, 'metal_steel', 'y', [0.68, Y, 1.39], [[0, 0.026], [0.014, 0.028], [0.022, 0.016]], 12);
  for (const s of [-1, 1]) limb(g, 'metal_steel', [[0.3, Y + 0.012, 1.4, 0.005], [0.24, Y + 0.012, 1.4 + s * 0.035, 0.005], [0.18, Y + 0.012, 1.4 + s * 0.02, 0.007]], 6);
  // vise bolted to the customer's left end
  box(g, 'blue', 0.13, 0.05, 0.14, -0.9, Y + 0.025, 0.72, 0.01); box(g, 'blue', 0.1, 0.1, 0.07, -0.9, Y + 0.095, 0.69, 0.012); box(g, 'blue', 0.1, 0.09, 0.05, -0.9, Y + 0.095, 0.81, 0.012); for (const z of [0.729, 0.781]) box(g, 'metal_steel', 0.12, 0.035, 0.012, -0.9, Y + 0.13, z, 0.002); turned(g, 'metal_steel', 'z', [-0.9, Y + 0.075, 0.73], [[0, 0.014], [0.17, 0.014]], 8); rod(g, 'metal_steel', [-0.97, Y + 0.075, 0.89], [-0.83, Y + 0.075, 0.89], 0.011, 0.011);

  // pegboard in a frame behind him
  g = 'ck_den_tools';
  const bz = -1.13, by = 1.62;
  box(g, 'peg', 2.9, 1.04, 0.025, 0, by, bz); for (const y of [-0.54, 0.54]) box(g, 'batten', 3.0, 0.06, 0.05, 0, by + y, bz + 0.012, 0.006); for (const x of [-1.47, 1.47]) box(g, 'batten', 0.06, 1.1, 0.05, x, by, bz + 0.012, 0.006);
  { const at = range(23 * 8).map((k) => [-1.38 + (k % 23) * 0.1254, by - 0.44 + Math.floor(k / 23) * 0.1254]);
    sheet(g, 'hole', at.flatMap(([x, y]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * 0.007, y + j * 0.007, bz + 0.0155])), at.map((_, k) => range(4).map((i) => k * 4 + i)), () => [0, 0, 1]); }
  const z = bz + 0.035;
  crowbar(g, -1.3, by, z, 'red', 0.05, 1.15); crowbar(g, -1.14, by + 0.04, z, 'metal_dark', -0.04, 1); crowbar(g, -1.0, by + 0.1, z, 'blue', 0.03, 0.75);
  // bolt cutters
  for (const s of [-1, 1]) { limb(g, 'red', [[-0.76 + s * 0.085, by - 0.42, z, 0.017], [-0.76 + s * 0.08, by - 0.25, z, 0.017], [-0.76 + s * 0.022, by + 0.12, z, 0.013]], 7); limb(g, 'rubber', [[-0.76 + s * 0.087, by - 0.44, z, 0.021], [-0.76 + s * 0.08, by - 0.24, z, 0.021]], 7);
    plate(g, 'metal_steel', [[-0.76 + s * 0.002, by + 0.14], [-0.76 + s * 0.042, by + 0.13], [-0.76 + s * 0.046, by + 0.24], [-0.76 + s * 0.012, by + 0.33], [-0.76 + s * 0.004, by + 0.25]], z, 0.022); }
  turned(g, 'metal_dark', 'z', [-0.76, by + 0.16, z], [[0, 0.02], [0.022, 0.018]], 8);
  // hacksaw, hammer, mallet
  path(g, 'metal_steel', [[-0.52, by + 0.3, z], [-0.52, by + 0.4, z], [-0.12, by + 0.4, z], [-0.12, by + 0.3, z]], 0.018, 0.014); rod(g, 'metal_iron', [-0.52, by + 0.305, z], [-0.12, by + 0.305, z], 0.004, 0.022); limb(g, 'red', [[-0.12, by + 0.3, z, 0.018], [-0.09, by + 0.34, z, 0.02], [-0.06, by + 0.41, z, 0.017]], 7);
  for (const [x, m, w] of [[-0.45, 'metal_iron', 0.15], [-0.22, 'wood_lo', 0.17]]) { limb(g, 'wood_hi', [[x, by - 0.36, z, 0.018], [x, by - 0.2, z, 0.014], [x, by + 0.1, z, 0.013]], 7); box(g, m, w, m === 'wood_lo' ? 0.1 : 0.055, 0.06, x, by + 0.12, z + 0.012, 0.01); if (m !== 'wood_lo') box(g, 'metal_steel', 0.02, 0.05, 0.05, x - 0.082, by + 0.12, z + 0.012, 0.006); }
  g = 'ck_den_locks';
  // trophies: every lock that beat somebody else, and rings of keys
  range(12).forEach((i) => padlock(g, 0.12 + (i % 6) * 0.17, by + 0.24 - Math.floor(i / 6) * 0.27, z + 0.005, i % 3 === 1 ? 'metal_steel' : 'metal_brass', { far: true, open: i % 4 !== 3, k: 1.15 + (i * 7 % 3) * 0.22 }));
  [0.2, 0.52, 0.86].forEach((x, r) => { hoop(g, 'metal_brass', [x, by - 0.26, z], 0.045, 0.004, 'z', 0, T, 10, 4); range(5).forEach((i) => { const a = -Math.PI / 2 + (i - 2) * 0.36, c = Math.cos(a), s = Math.sin(a), at = (d) => [x + c * d, by - 0.26 + s * d, z + i * 0.003], m = ['metal_steel', 'metal_brass', 'metal_iron'][(i + r) % 3]; rod(g, m, at(0.04), at(0.075), 0.026, 0.004, [s, -c, 0]); rod(g, m, at(0.075), at(0.135), 0.01, 0.004, [s, -c, 0]); }); });
  // a coil of rope and his coat on a hook
  range(4).forEach((i) => hoop(g, i % 2 ? 'straw' : 'straw_dark', [1.27, by + 0.12, z + i * 0.014], 0.105 - (i % 2) * 0.012, 0.012, 'z', 0, T, 12, 4)); box(g, 'straw_dark', 0.045, 0.05, 0.075, 1.27, by + 0.225, z + 0.02, 0.008);

  g = 'ck_den_safe';
  // the big safe he has already been through, its door open, on the customer's left
  { const x = -1.28, z0 = -0.72, w = 0.86, h = 1.12, d = 0.72, t = 0.09, f = z0 + d / 2;
    box(g, 'safe_dark', w + 0.04, 0.08, d + 0.04, x, 0.04, z0, 0.01); for (const y of [0.08 + t / 2, h - t / 2]) box(g, 'safe', w, t, d, x, y, z0, 0.012); for (const s of [-1, 1]) box(g, 'safe', t, h - 0.08, d, x + s * (w - t) / 2, (h + 0.08) / 2, z0, 0.012);
    box(g, 'inside', w - 0.1, h - 0.16, 0.05, x, 0.6, z0 - d / 2 + 0.05); box(g, 'inside', w - 0.16, 0.02, d - 0.1, x, 0.6, z0); box(g, 'pale', 0.72, 0.012, 0.006, x, h - 0.045, f + 0.002);
    box(g, 'metal_brass', 0.2, 0.05, 0.012, x, h + 0.03, f - 0.05, 0.004);
    // what is left in it
    range(3).forEach((i) => box(g, i % 2 ? 'cream' : 'card', 0.24, 0.035, 0.3, x - 0.16, 0.63 + i * 0.037, z0 + 0.05, 0.003)); box(g, 'red', 0.12, 0.17, 0.2, x + 0.2, 0.7, z0 + 0.02, 0.006); box(g, 'metal_brass', 0.16, 0.05, 0.08, x - 0.1, 0.195, z0 + 0.15, 0.008); box(g, 'metal_brass', 0.16, 0.05, 0.08, x + 0.09, 0.195, z0 + 0.12, 0.008);
    // the door, swung out to the left, its inside to the room: bolts, dial housing, a drilled hole
    const hx = x - w / 2, a = 1.95, c = Math.cos(a), s = Math.sin(a), D = (u, y, o) => [hx + u * c - o * s * -1, y, f + u * s * 0.55 + 0.02 + o * c * -1];
    const slab = (m, u0, u1, y0, y1, o0, o1) => loft(g, m, [o0, o1].map((o) => [D(u0, y0, o), D(u1, y0, o), D(u1, y1, o), D(u0, y1, o)]), 0.006);
    slab('safe_hi', 0.0, 0.84, 0.1, 1.1, 0, 0.07); slab('safe_dark', 0.08, 0.76, 0.2, 1.0, 0.07, 0.1); slab('metal_steel', 0.2, 0.66, 0.4, 0.8, 0.1, 0.115);
    for (const y of [0.32, 0.6, 0.88]) slab('metal_steel', 0.74, 0.9, y - 0.025, y + 0.025, 0.03, 0.075);
  }
  g = 'ck_den_chest';
  // red rolling tool chest with a cassette radio on it, on the right
  { const x = 1.32, z0 = -0.78, f = z0 + 0.24;
    for (const s of [-1, 1]) for (const q of [-0.17, 0.17]) turned(g, 'rubber', 'x', [x + s * 0.3 - 0.02, 0.05, z0 + q], [[0, 0.05], [0.04, 0.05]], 10);
    box(g, 'red_dark', 0.74, 0.05, 0.48, x, 0.12, z0, 0.006); box(g, 'red', 0.72, 0.78, 0.46, x, 0.53, z0, 0.012); box(g, 'red_dark', 0.76, 0.035, 0.5, x, 0.935, z0, 0.008);
    [[0.24, 0.2], [0.45, 0.19], [0.62, 0.13], [0.755, 0.11], [0.87, 0.09]].forEach(([y, h], i) => { box(g, i === 2 ? 'red' : 'red_hi', 0.66, h - 0.016, 0.022, x, y, f + (i === 2 ? 0.05 : 0), 0.005); box(g, 'metal_steel', 0.6, 0.014, 0.022, x, y + h / 2 - 0.022, f + 0.018 + (i === 2 ? 0.05 : 0), 0.003); });
    rod(g, 'metal_steel', [x + 0.41, 0.55, z0 - 0.16], [x + 0.41, 0.55, z0 + 0.16], 0.02, 0.02, [1, 0, 0]);
    const r = 0.955, rz = z0 + 0.02; box(g, 'dark_hi', 0.5, 0.24, 0.13, x - 0.04, r + 0.12, rz, 0.014); box(g, 'metal_steel', 0.47, 0.05, 0.01, x - 0.04, r + 0.2, rz + 0.066); box(g, 'pale', 0.2, 0.022, 0.006, x - 0.04, r + 0.2, rz + 0.073); box(g, 'red', 0.005, 0.03, 0.006, x - 0.01, r + 0.2, rz + 0.077);
    for (const s of [-1, 1]) { turned(g, 'metal_steel', 'z', [x - 0.04 + s * 0.16, r + 0.095, rz + 0.06], [[0, 0.076], [0.01, 0.076], [0.012, 0.066]], 16); turned(g, 'gloss_dark', 'z', [x - 0.04 + s * 0.16, r + 0.095, rz + 0.066], [[0, 0.064], [0.007, 0.05], [0.01, 0.02]], 16); }
    box(g, 'gloss_dark', 0.13, 0.09, 0.012, x - 0.04, r + 0.1, rz + 0.066, 0.003); for (const s of [-1, 1]) turned(g, 'pale', 'z', [x - 0.04 + s * 0.028, r + 0.105, rz + 0.071], [[0, 0.013], [0.004, 0.013]], 10); path(g, 'metal_steel', [[x - 0.27, r + 0.2, rz], [x - 0.27, r + 0.29, rz], [x + 0.19, r + 0.29, rz], [x + 0.19, r + 0.2, rz]], 0.016, 0.016);
    limb(g, 'metal_steel', [[x + 0.16, r + 0.23, rz - 0.05, 0.004], [x + 0.3, r + 0.52, rz - 0.07, 0.003]], 5); box(g, 'glow_red', 0.01, 0.01, 0.006, x + 0.17, r + 0.2, rz + 0.074);
  }
  g = 'ck_den_floor';
  // rubber mat he stands on, straw round the crates, a bucket of dead locks
  box(g, 'mat', 1.5, 0.018, 0.8, 0.3, 0.009, 0.05, 0.004); range(9).forEach((i) => box(g, 'mat_hi', 1.42, 0.006, 0.02, 0.3, 0.02, -0.27 + i * 0.08));
  range(46).forEach((i) => { const a = i * 2.4, r = 0.12 + (i * 0.37 % 1) * 0.55, cx = i % 2 ? -1.75 : 1.85, cz = i % 2 ? 1.05 : 0.9, x = cx + Math.cos(a) * r * 1.2, zz = cz + Math.sin(a) * r, b = i * 1.7, l = 0.05 + (i % 4) * 0.018; rod(g, i % 3 ? 'straw' : 'straw_dark', [x - Math.cos(b) * l, 0.007 + (i % 3) * 0.004, zz - Math.sin(b) * l], [x + Math.cos(b) * l, 0.01, zz + Math.sin(b) * l], 0.008, 0.005); });
  turned(g, 'metal_iron', 'y', [-0.62, 0, -0.78], [[0, 0.12], [0.01, 0.125], [0.27, 0.16], [0.28, 0.166], [0.28, 0.15], [0.2, 0.14]], 14); range(7).forEach((i) => padlock(g, -0.62 + Math.cos(i * 2.2) * 0.075, 0.2 + (i % 3) * 0.02, -0.78 + Math.sin(i * 2.2) * 0.07, i % 2 ? 'metal_brass' : 'metal_steel', { k: 1.1, open: i % 2 > 0 }));
}
// a crate he has done: lid off and leaning on it, packed with straw, a brass thing looking out
{ const g = 'ck_opened', w = 0.6, h = 0.3, d = 0.42;
  for (const s of [-1, 1]) { planks(g, 3, w, h, 0.024, 0, h / 2, s * (d / 2 - 0.012)); planks(g, 3, 0.024, h, d - 0.05, s * (w / 2 - 0.012), h / 2, 0); for (const t of [-1, 1]) box(g, 'batten', 0.045, h + 0.015, 0.045, s * (w / 2 - 0.004), h / 2, t * (d / 2 - 0.004), 0.004); }
  range(60).forEach((i) => { const a = i * 2.39, r = Math.sqrt(i / 60), x = Math.cos(a) * r * 0.25, z = Math.sin(a) * r * 0.16, b = i * 1.9; rod(g, i % 3 ? 'straw' : 'straw_dark', [x - Math.cos(b) * 0.05, h - 0.045 + (i % 4) * 0.012, z - Math.sin(b) * 0.05], [x + Math.cos(b) * 0.05, h - 0.02 + (i % 5) * 0.012, z + Math.sin(b) * 0.05], 0.013, 0.007); });
  box(g, 'straw_dark', w - 0.06, 0.03, d - 0.06, 0, h - 0.07, 0);
  turned(g, 'metal_brass', 'y', [-0.09, h - 0.05, 0.02], [[0, 0.03], [0.02, 0.055], [0.07, 0.062], [0.11, 0.035], [0.14, 0.028], [0.15, 0.042], [0.16, 0.04]], 12); box(g, 'red', 0.13, 0.05, 0.1, 0.12, h - 0.005, -0.02, 0.006, 0.4);
  loft(g, 'plank_hi', [0, 0.024].map((o) => [[-0.31, 0.02, -d / 2 - 0.02 - o], [0.31, 0.02, -d / 2 - 0.02 - o], [0.31, 0.43, -d / 2 - 0.09 - o], [-0.31, 0.43, -d / 2 - 0.09 - o]])); for (const x of [-0.2, 0.2]) loft(g, 'batten', [0, 0.02].map((o) => [[x - 0.03, 0.03, -d / 2 - 0.02 + o], [x + 0.03, 0.03, -d / 2 - 0.02 + o], [x + 0.03, 0.42, -d / 2 - 0.088 + o], [x - 0.03, 0.42, -d / 2 - 0.088 + o]]));
}

/* ================= the crates: a hollow base, and a lid that hangs from its back edge (CRATE_MODELS in lockedCrateMesh.ts) ================= */
/** Four walls and a floor, t thick, lined */
const tub = (g, m, lining, w, h, d, t, bevel = 0) => {
  box(g, m, w, t, d, 0, t / 2, 0, bevel); for (const s of [-1, 1]) { box(g, m, w, h, t, 0, h / 2, s * (d - t) / 2, bevel); box(g, m, t, h, d, s * (w - t) / 2, h / 2, 0, bevel); }
  const i = 0.004; box(g, lining, w - 2 * t, 0.006, d - 2 * t, 0, t + i, 0); for (const s of [-1, 1]) { box(g, lining, w - 2 * t, h - t - 0.02, 0.006, 0, (h + t) / 2 - 0.006, s * (d / 2 - t - i)); box(g, lining, 0.006, h - t - 0.02, d - 2 * t, s * (w / 2 - t - i), (h + t) / 2 - 0.006, 0); }
};
/** Straw or foam to lie in */
const bed = (g, w, d, y) => range(34).forEach((i) => { const a = i * 2.39, r = Math.sqrt(i / 34), x = Math.cos(a) * r * w, z = Math.sin(a) * r * d, b = i * 1.9; rod(g, i % 3 ? 'straw' : 'straw_dark', [x - Math.cos(b) * 0.05, y + (i % 4) * 0.01, z - Math.sin(b) * 0.05], [x + Math.cos(b) * 0.05, y + 0.02 + (i % 5) * 0.01, z + Math.sin(b) * 0.05], 0.013, 0.007); });
{ const g = 'ck_crate_dockside', L = `${g}_lid`, w = 0.7, h = 0.5, d = 0.52, cut = 0.425; // a padlocked plank crate with a customs seal
  pivot(L, 0, cut, -d / 2);
  for (const s of [-1, 1]) { planks(g, 4, w - 0.03, cut - 0.004, 0.024, 0, cut / 2, s * (d / 2 - 0.012)); range(4).forEach((i) => box(g, ['plank_hi', 'plank', 'plank_lo', 'plank'][i], 0.024, cut / 4 - 0.006, d - 0.03, s * (w / 2 - 0.012), (i + 0.5) * cut / 4, 0, 0.004));
    box(g, 'plank_lo', w - 0.06, cut - 0.03, 0.01, 0, cut / 2, s * (d / 2 - 0.029)); box(g, 'plank_lo', 0.01, cut - 0.03, d - 0.06, s * (w / 2 - 0.029), cut / 2, 0);
    box(g, 'batten', w + 0.03, 0.06, 0.022, 0, 0.035, s * (d / 2 + 0.006), 0.005); box(g, 'batten', 0.022, 0.06, d + 0.03, s * (w / 2 + 0.006), 0.035, 0, 0.005);
    box(L, 'batten', w + 0.03, 0.07, 0.03, 0, h - 0.04, s * (d / 2 + 0.002), 0.005); box(L, 'batten', 0.03, 0.07, d + 0.03, s * (w / 2 + 0.002), h - 0.04, 0, 0.005); }
  box(g, 'plank_lo', w - 0.05, 0.02, d - 0.05, 0, 0.012, 0); bed(g, 0.24, 0.16, 0.24); box(g, 'straw_dark', w - 0.07, 0.2, d - 0.07, 0, 0.13, 0);
  planks(L, 5, w, 0.024, d, 0, h - 0.004, 0, false); for (const x of [-0.2, 0.2]) box(L, 'batten', 0.07, 0.018, d - 0.07, x, h - 0.026, 0, 0.004);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const px = x * (w / 2 - 0.008), pz = z * (d / 2 - 0.008); box(g, 'batten', 0.06, cut - 0.004, 0.06, px, cut / 2, pz, 0.006); box(L, 'batten', 0.06, 0.082, 0.06, px, h - 0.029, pz, 0.006);
    for (const [q, y] of [[g, 0.035], [L, h - 0.045]]) { box(q, 'metal_iron', 0.075, 0.03, 0.075, px, y, pz, 0.004); turned(q, 'metal_steel', 'z', [x * (w / 2 - 0.015), y, z > 0 ? d / 2 + 0.026 : -d / 2 - 0.031], [[0, 0.008], [0.005, 0.006]], 6); } }
  rod(g, 'plank_hi', [-w / 2 + 0.07, 0.08, d / 2 + 0.004], [w / 2 - 0.32, cut - 0.03, d / 2 + 0.004], 0.05, 0.016, [0, 1, 0]); // brace
  box(L, 'metal_iron', 0.1, 0.06, 0.014, 0, h - 0.045, d / 2 + 0.022, 0.004); box(g, 'metal_iron', 0.1, 0.09, 0.014, 0, cut - 0.05, d / 2 + 0.014, 0.004); padlock(g, 0, h - 0.24, d / 2 + 0.034, 'metal_brass', { k: 1.25 }); box(g, 'glow_amber', 0.012, 0.012, 0.004, 0.032, h - 0.225, d / 2 + 0.057);
  box(L, 'glow_seal', 0.08, 0.006, d + 0.03, 0.24, h + 0.0105, 0); box(L, 'glow_seal', 0.08, 0.072, 0.006, 0.24, h - 0.04, d / 2 + 0.021); box(g, 'glow_seal', 0.08, 0.17, 0.006, 0.24, cut - 0.09, d / 2 + 0.004);
}
{ const g = 'ck_crate_syndicate', L = `${g}_lid`, w = 0.6, h = 0.34, d = 0.42, cut = 0.238; // a ribbed flight case with cyan seams and a keypad
  pivot(L, 0, cut, -d / 2); tub(g, 'case', 'case_dark', w, cut - 0.008, d, 0.026); box(L, 'case', w, h - cut - 0.006, d, 0, (h + cut) / 2 + 0.003, 0, 0.018); box(L, 'case_dark', w - 0.05, 0.008, d - 0.05, 0, cut + 0.002, 0);
  for (const s of [-1, 1]) { box(g, 'glow_cyan', w + 0.002, 0.012, 0.02, 0, cut - 0.004, s * (d / 2 - 0.009)); box(g, 'glow_cyan', 0.02, 0.012, d + 0.002, s * (w / 2 - 0.009), cut - 0.004, 0); }
  range(5).forEach((i) => box(g, i % 2 ? 'dark' : 'dark_hi', 0.1, 0.05, d - 0.06, -0.216 + i * 0.108, 0.05, 0, 0.008)); // foam
  for (const x of [-0.21, -0.14, 0.14, 0.21]) for (const s of [-1, 1]) box(g, 'case_hi', 0.03, h * 0.58, 0.014, x, h * 0.34, s * (d / 2 + 0.003), 0.004);
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const [q, y] of [[g, 0.035], [L, h - 0.035]]) box(q, 'metal_steel', 0.07, 0.07, 0.07, x * (w / 2 - 0.028), y, z * (d / 2 - 0.028), 0.014);
  for (const x of [-0.19, 0.19]) { box(L, 'metal_steel', 0.05, 0.035, 0.014, x, cut + 0.022, d / 2 + 0.008, 0.004); box(g, 'metal_steel', 0.05, 0.035, 0.014, x, cut - 0.03, d / 2 + 0.008, 0.004); box(L, 'metal_iron', 0.03, 0.03, 0.01, x, cut + 0.02, d / 2 + 0.018, 0.003); }
  box(g, 'gloss_dark', 0.17, 0.13, 0.022, 0, h * 0.4, d / 2 + 0.008, 0.006); box(g, 'glow_cyan', 0.12, 0.028, 0.004, 0, h * 0.53, d / 2 + 0.02); range(6).forEach((i) => box(g, 'case_hi', 0.03, 0.02, 0.006, -0.042 + (i % 3) * 0.042, h * 0.42 - Math.floor(i / 3) * 0.03, d / 2 + 0.021, 0.002));
  for (const s of [-1, 1]) path(g, 'metal_dark', [[s * (w / 2), h * 0.52, -0.07], [s * (w / 2 + 0.03), h * 0.5, -0.06], [s * (w / 2 + 0.03), h * 0.5, 0.06], [s * (w / 2), h * 0.52, 0.07]], 0.02, 0.02, [0, 1, 0]);
}
{ const g = 'ck_crate_vault', L = `${g}_lid`, w = 0.62, h = 0.42, d = 0.46, cut = 0.309; // a small safe: gold corners, straps, a dial and a red light
  pivot(L, 0, cut, -d / 2); tub(g, 'vault', 'red_dark', w, cut - 0.007, d, 0.05); box(L, 'vault', w, h - cut - 0.007, d, 0, (h + cut) / 2 + 0.0035, 0, 0.014); box(L, 'metal_gold_dark', w - 0.12, 0.01, d - 0.12, 0, cut + 0.003, 0); box(g, 'red', w - 0.12, 0.06, d - 0.12, 0, 0.08, 0, 0.02); // velvet
  for (const s of [-1, 1]) { box(g, 'glow_pink', w - 0.006, 0.014, 0.03, 0, cut - 0.004, s * (d / 2 - 0.018)); box(g, 'glow_pink', 0.03, 0.014, d - 0.006, s * (w / 2 - 0.018), cut - 0.004, 0); }
  for (const x of [-0.19, 0.19]) { for (const s of [-1, 1]) box(g, 'vault_hi', 0.055, cut - 0.012, 0.03, x, cut / 2 - 0.004, s * (d / 2 - 0.008), 0.005); box(L, 'vault_hi', 0.055, h - cut + 0.002, d + 0.014, x, (h + cut) / 2 + 0.007, 0, 0.005); for (const [q, y] of [[g, 0.06], [g, 0.2], [L, 0.36]]) turned(q, 'metal_gold', 'z', [x, y, d / 2 + 0.006], [[0, 0.013], [0.006, 0.01]], 8); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const [q, y] of [[g, 0.04], [L, h - 0.04]]) box(q, 'metal_gold', 0.09, 0.09, 0.09, x * (w / 2 - 0.036), y, z * (d / 2 - 0.036), 0.016);
  box(g, 'metal_gold_dark', 0.19, 0.19, 0.014, 0, h * 0.4, d / 2 + 0.006, 0.02); turned(g, 'metal_gold', 'z', [0, h * 0.4, d / 2 + 0.012], [[0, 0.078], [0.012, 0.078], [0.014, 0.062], [0.024, 0.06]], 20); turned(g, 'gloss_dark', 'z', [0, h * 0.4, d / 2 + 0.034], [[0, 0.04], [0.02, 0.034], [0.024, 0.026]], 14);
  range(12).forEach((i) => { const a = i / 12 * T; rod(g, 'gloss_dark', [Math.sin(a) * 0.064, h * 0.4 + Math.cos(a) * 0.064, d / 2 + 0.026], [Math.sin(a) * 0.075, h * 0.4 + Math.cos(a) * 0.075, d / 2 + 0.026], 0.004, 0.003); }); box(g, 'pale', 0.005, 0.02, 0.003, 0, h * 0.4 + 0.022, d / 2 + 0.059);
  box(L, 'glow_red', 0.03, 0.018, 0.006, 0, h * 0.87, d / 2 + 0.002);
}
const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };

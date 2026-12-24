// Street furniture, trees, fences and yard clutter for the art library (src/game/render/streetArt.ts). Rebuild from the repo root:
//   ba --session street script --params '{"out":"<abs path>/src/assets/models/art/street.glb"}' art/baku/street.js
// Each group is one model on its own origin: base on y = 0, front to +z (the kerb side). `*_bay`, `*_side` and `*_shaft`
// pieces are 1 m long and get stretched to fit; `leaf*`, `paint*`, `bed*` and `board*` are recoloured by the game.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, sheet, mesh, finish } = kit({
  leaf: 0x587348, leaf_hi: 0x7f9a58, leaf_lo: 0x3b5238, bark: 0x6b5848, bark_lo: 0x4c3f35, bloom_a: 0xd9533f, bloom_b: 0xe8b84a, bloom_c: 0xe9dfd0,
  grass: 0x9ab860, grass_hi: 0xb8cc78, reed: 0x8f8550, reed_lo: 0x6b683c, cattail: 0x5a3b26, soil: 0x4a3a2c,
  concrete: 0xa39e93, concrete_hi: 0xb9b4a7, concrete_lo: 0x7d786e, iron: 0x41474d, iron_hi: 0x646c73, rubber: 0x232325,
  white: 0xe8e2d4, paper: 0xe4dcc8, ink: 0x3b3a3a, tape: 0xc9a878, carton: 0xb48a58, carton_lo: 0x94703f, wood: 0xa87d4c, wood_lo: 0x7d5a34, slat: 0x9a6236, slat_hi: 0xb57a45,
  red: 0xc0392b, red_lo: 0x8c2a22, blue: 0x2d62a3, blue_lo: 0x1f4676, yellow: 0xdfae2b, green: 0x4a8a62, green_lo: 0x35664a, rust: 0x8a5230, bag: 0x26282c, bag_hi: 0x3d4046,
  metal_steel: 0x8b9292, metal_dark: 0x4c5355, metal_post: 0x8d9a94, metal_post_lo: 0x64706a, metal_chrome: 0xc3c6c4,
  metal_hyd: 0xc23a2a, metal_hyd_hi: 0xe0b63a, metal_drum: 0x2f61a8, metal_drum_lo: 0x234a80, metal_drumr: 0xa8322f, metal_drumr_lo: 0x7e2523,
  metal_news_a: 0x2459a8, metal_news_b: 0xe0ac27, metal_news_c: 0xb5382e, metal_booth: 0x9aa2a4, metal_booth_lo: 0x394047,
  metal_paint: 0xb05b44, metal_paint_lo: 0x84402f, metal_paint_hi: 0xc47a62, metal_mark: 0xe3ddcf,
  metal_gate: 0xd9b23c, metal_gate_lo: 0x2c2d2f,
  gloss_glass: 0x24323a, gloss_screen: 0x86a08c, glow_booth: 0x4fa8ff, glow_white: 0xf4f1e2, glow_lens: 0xe8dcb8, glass_pane: 0xa8c8d8,
  paint: 0xdde4e6, paint_lo: 0xa9b2b4, paint_trim: 0x3f7fa8, bed: 0x9b695b, bed_hi: 0xb58a78, bed_lo: 0x74493e, board: 0x928069, board_lo: 0x6d5e4b,
  rope: 0xc2a877, net: 0x3f7a6c, float: 0xe2762f, cream: 0xe6d8b4,
});
const range = (n) => [...Array(n).keys()];
const TAU = Math.PI * 2;
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const sub = (a, b) => a.map((c, i) => c - b[i]);
const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];

/* ---------------- foliage: clumps of faceted balls, lit tops and shaded undersides, hidden faces left out ---------------- */
const ico = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => p.map((c) => c / Math.hypot(1, t)));
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const v2 = [...v], mid = new Map(), f2 = [];
  const m = (a, b) => { const k = [a, b].sort((p, q) => p - q).join(); if (!mid.has(k)) { const p = v[a].map((c, i) => c + v[b][i]); const l = Math.hypot(...p); mid.set(k, v2.push(p.map((c) => c / l)) - 1); } return mid.get(k); };
  for (const [a, b, c] of f) { const [x, y, z] = [m(a, b), m(b, c), m(c, a)]; f2.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
  return [{ v, f }, { v: v2, f: f2 }];
})();
/** balls: [x, y, z, radius x, radius y, fine?]. */
function foliage(group, balls, slots = ['leaf_lo', 'leaf', 'leaf_hi'], jitter = 0.12, floor = -Infinity) {
  const made = balls.map(([x, y, z, rx, ry = rx, fine = 0]) => {
    const { v, f } = ico[fine], a = rnd() * TAU, c = Math.cos(a), s = Math.sin(a);
    return { c: [x, y, z], r: [rx, ry, rx], f, v: v.map(([p, q, w]) => { const k = 1 + (rnd() - 0.5) * 2 * jitter; return [x + (p * c - w * s) * rx * k, Math.max(floor, y + q * ry * k), z + (p * s + w * c) * rx * k]; }) };
  });
  for (const b of made) {
    const by = [[], [], []];
    for (const f of b.f) {
      const p = f.map((i) => b.v[i]);
      if (made.some((o) => o !== b && p.every((q) => Math.hypot(...sub(q, o.c).map((d, i) => d / o.r[i])) < 0.86))) continue;
      if (p.every((q) => q[1] <= floor + 1e-6)) continue;
      const mid = [0, 1, 2].map((i) => (p[0][i] + p[1][i] + p[2][i]) / 3);
      let n = cross(sub(p[1], p[0]), sub(p[2], p[0])); const l = Math.hypot(...n) || 1;
      if (n.reduce((t, c, i) => t + c * (mid[i] - b.c[i]), 0) < 0) n = n.map((c) => -c);
      const up = n[1] / l + (rnd() - 0.5) * 0.35;
      by[up > 0.45 ? 2 : up < -0.3 ? 0 : 1].push(f);
    }
    by.forEach((f, i) => { if (f.length) sheet(group, slots[i], b.v, f, (q) => sub(q, b.c)); });
  }
}
/** A limb that narrows from r0 to r1 through the points */
const limb = (group, mat, pts, r0, r1, seg = 6) => loft(group, mat, pts.map((p, i) => {
  const r = r0 + (r1 - r0) * (i / (pts.length - 1));
  return range(seg).map((k) => { const a = (k / seg) * TAU; return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r]; });
}));
/** Upright blade: a three-sided spike leaning out */
const blade = (group, mat, x, z, h, lean, a, w) => {
  const tip = [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean];
  const b = range(3).map((k) => [x + Math.cos(a + (k * TAU) / 3) * w, 0, z + Math.sin(a + (k * TAU) / 3) * w]);
  sheet(group, mat, [...b, tip], [[0, 1, 3], [1, 2, 3], [2, 0, 3]], (p) => sub(p, [x + Math.cos(a) * lean * 0.33, h * 0.33, z + Math.sin(a) * lean * 0.33]));
};

// Trees are drawn at the size of a 4.6 m trunk: the crown's middle sits at that height, as the old ones did.
// a broad street sycamore
limb('st_tree_sycamore', 'bark', [[0, 0, 0], [0.02, 0.25, 0], [0.05, 1.6, 0.03], [0.02, 3.1, 0]], 0.36, 0.2, 7);
for (const [a, l, h] of [[0.4, 1.35, 4.5], [2.3, 1.3, 4.3], [3.9, 1.4, 4.6], [5.3, 1.1, 4.9]]) limb('st_tree_sycamore', 'bark_lo', [[0.02, 2.7, 0], [Math.cos(a) * l * 0.55, 3.5, Math.sin(a) * l * 0.55], [Math.cos(a) * l, h, Math.sin(a) * l]], 0.13, 0.06, 4);
foliage('st_tree_sycamore', [[0.1, 5.3, 0, 1.75, 1.5, 1], [1.45, 4.7, 0.5, 1.15, 0.95, 1], [-1.35, 4.6, 0.75, 1.15, 0.95, 1], [0.1, 4.45, -1.5, 1.15, 0.9, 1], [0.35, 4.3, 1.55, 0.95, 0.75], [-1.3, 5.15, -0.85, 0.95, 0.85], [1.25, 5.6, -0.8, 0.9, 0.85], [-0.55, 6.4, 0.3, 0.95, 0.75], [2.15, 4.25, -0.35, 0.65, 0.5]]);
// an upright linden, crown in tiers
limb('st_tree_linden', 'bark', [[0, 0, 0], [0, 0.2, 0], [0.03, 2, 0], [0, 4.4, 0.02]], 0.31, 0.12, 7);
for (const [a, h] of [[1, 2.6], [3.1, 2.9], [5.2, 2.7]]) limb('st_tree_linden', 'bark_lo', [[0, h - 0.3, 0], [Math.cos(a) * 0.9, h + 0.75, Math.sin(a) * 0.9]], 0.1, 0.05, 4);
foliage('st_tree_linden', [[0, 4.5, 0, 1.55, 1.6, 1], [0, 6.05, 0.05, 1.1, 1.25, 1], [1.05, 3.75, 0.35, 0.95, 0.85, 1], [-0.9, 3.7, 0.7, 0.95, 0.85, 1], [-0.1, 3.65, -1.05, 0.95, 0.85], [0.9, 5.1, -0.75, 0.8, 0.8], [-0.95, 5.2, -0.4, 0.8, 0.8], [0.2, 5.1, 1.1, 0.8, 0.8], [0.05, 7.1, 0, 0.55, 0.7]]);
// a wind-bent shore pine: flat pads of needles on a leaning trunk
limb('st_tree_pine', 'bark', [[0, 0, 0], [0.04, 0.3, 0], [0.32, 1.9, 0.08], [0.2, 3.3, 0], [0.55, 4.7, -0.1], [0.5, 5.7, -0.1]], 0.32, 0.1, 6);
for (const [y, x, z, h] of [[2.9, -1.35, 0.35, 3.75], [3.4, 1.75, 0.3, 4.2], [3.9, 0.1, -1.4, 4.7], [4.1, -0.7, 0.9, 5]]) limb('st_tree_pine', 'bark_lo', [[0.25, y, 0], [x * 0.6 + 0.1, (y + h) / 2 - 0.05, z * 0.6], [x, h, z]], 0.1, 0.05, 4);
foliage('st_tree_pine', [[0.65, 6.05, -0.1, 1.55, 0.62, 1], [-1.35, 4.05, 0.4, 1.15, 0.48, 1], [1.95, 4.5, 0.35, 1.2, 0.5, 1], [0.1, 5, -1.5, 1.15, 0.48, 1], [-0.75, 5.3, 1, 1.05, 0.45, 1], [1.35, 5.45, 1, 0.8, 0.38], [0.3, 6.55, 0.1, 0.8, 0.4]], undefined, 0.16);
// a small ornamental cherry for planting beds
limb('st_tree_small', 'bark', [[0, 0, 0], [0.03, 0.5, 0], [-0.03, 1.25, 0.02]], 0.1, 0.07, 6);
for (const a of [0.6, 2.7, 4.7]) limb('st_tree_small', 'bark_lo', [[-0.02, 1.1, 0], [Math.cos(a) * 0.45, 1.8, Math.sin(a) * 0.45]], 0.055, 0.03, 4);
foliage('st_tree_small', [[0, 2.35, 0, 0.8, 0.68, 1], [0.6, 1.95, 0.2, 0.5, 0.42], [-0.55, 2, 0.3, 0.5, 0.42], [0, 1.95, -0.6, 0.5, 0.42], [0.25, 2.85, 0.1, 0.45, 0.35]]);

// bushes, hedges, bed planting
foliage('st_bush_a', [[0, 0.36, 0, 0.46, 0.42], [0.36, 0.26, 0.12, 0.32, 0.3], [-0.34, 0.28, 0.16, 0.32, 0.3], [0.05, 0.25, -0.35, 0.34, 0.28], [0.08, 0.24, 0.36, 0.26, 0.24]], undefined, 0.14, 0);
foliage('st_bush_b', [[-0.18, 0.34, 0, 0.42, 0.44], [0.3, 0.25, -0.08, 0.38, 0.32], [0.08, 0.2, 0.32, 0.32, 0.24]], undefined, 0.14, 0);
for (const [x, y, z, m] of [[0.42, 0.52, 0.02, 'bloom_c'], [0.18, 0.5, -0.26, 'bloom_c'], [-0.28, 0.74, 0.16, 'bloom_c'], [0.2, 0.38, 0.52, 'bloom_c'], [-0.5, 0.5, 0.16, 'bloom_c'], [0.6, 0.34, 0.1, 'bloom_c']]) foliage('st_bush_b', [[x, y, z, 0.055, 0.05]], [m, m, m], 0);
for (const [i, x, z] of [[0, -0.32, 0.05], [1, 0, -0.12], [2, 0.3, 0.08], [3, -0.1, 0.2], [4, 0.18, -0.22], [5, -0.24, -0.2]]) {
  foliage('st_flowers', [[x, 0.1, z, 0.17, 0.13]], undefined, 0.14, 0);
  const m = ['bloom_a', 'bloom_b', 'bloom_c'][i % 3];
  for (const k of range(3)) turned('st_flowers', m, 'y', [x + Math.cos(k * 2.1 + i) * 0.1, 0.2 + rnd() * 0.05, z + Math.sin(k * 2.1 + i) * 0.1], [[0, 0.015], [0.03, 0.045]], 5);
}
// a clipped hedge, 1 m long; its ends butt up
{
  const ring = (x) => [[-0.4, 0], [-0.46, 0.35], [-0.4, 0.78], [-0.2, 0.92], [0.2, 0.92], [0.4, 0.78], [0.46, 0.35], [0.4, 0]].map(([z, y]) => [x, y + (y ? (rnd() - 0.5) * 0.09 : 0), z + (rnd() - 0.5) * 0.08]);
  const r = [-0.5, -0.27, 0, 0.24, 0.5].map(ring), v = r.flat(), by = { leaf_lo: [], leaf: [], leaf_hi: [] };
  for (const i of range(4)) for (const j of range(7)) { const q = [i * 8 + j, i * 8 + j + 1, i * 8 + j + 9, i * 8 + j + 8]; const m = j === 0 || j === 6 ? 'leaf_lo' : j >= 2 && j <= 4 ? 'leaf_hi' : 'leaf'; by[m].push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); }
  for (const [m, f] of Object.entries(by)) sheet('st_hedge', m, v, f, (p) => sub(p, [p[0], 0.4, 0]));
  for (const [i, s] of [[0, -1], [4, 1]]) sheet('st_hedge', 'leaf', r[i], [range(8)], () => [s, 0, 0]);
}
range(9).forEach((i) => { const a = i * 2.4; blade('st_grass', i % 3 ? 'grass' : 'grass_hi', Math.cos(a) * 0.13 * (i % 4), Math.sin(a) * 0.13 * (i % 4), 0.2 + rnd() * 0.18, 0.1 + rnd() * 0.08, a, 0.035); });
range(16).forEach((i) => { const a = i * 2.4, r = 0.09 * Math.sqrt(i) * 1.5; blade('st_reeds', i % 3 ? 'reed' : 'reed_lo', Math.cos(a) * r, Math.sin(a) * r, 0.65 + rnd() * 0.45, 0.12 + rnd() * 0.14, a, 0.032); });
for (const [x, z, h] of [[-0.2, 0.1, 1.02], [0.18, -0.14, 0.92], [0.05, 0.27, 0.82], [0.33, 0.16, 0.76]]) { rod('st_reeds', 'reed_lo', [x, 0, z], [x * 1.25, h + 0.12, z * 1.25], 0.016); turned('st_reeds', 'cattail', 'y', [x * 1.22, h - 0.12, z * 1.22], [[0, 0.02], [0.03, 0.035], [0.17, 0.035], [0.2, 0.02]], 6); }

/* ---------------- the prop library ---------------- */
turned('st_hydrant', 'metal_hyd', 'y', [0, 0, 0], [[0, 0.155], [0.05, 0.155], [0.07, 0.105], [0.42, 0.1], [0.45, 0.14], [0.5, 0.14], [0.58, 0.115], [0.65, 0.06]], 10);
turned('st_hydrant', 'metal_hyd_hi', 'y', [0, 0.65, 0], [[0, 0.045], [0.08, 0.035]], 5);
for (const s of [-1, 1]) { turned('st_hydrant', 'metal_hyd', 'x', [0, 0.38, 0], [[s * 0.08, 0.058], [s * 0.17, 0.058]], 8); turned('st_hydrant', 'metal_hyd_hi', 'x', [0, 0.38, 0], [[s * 0.17, 0.072], [s * 0.205, 0.072], [s * 0.222, 0.03]], 8); }
turned('st_hydrant', 'metal_hyd', 'z', [0, 0.33, 0], [[0.08, 0.078], [0.14, 0.078]], 8);
turned('st_hydrant', 'metal_hyd_hi', 'z', [0, 0.33, 0], [[0.14, 0.092], [0.175, 0.092], [0.19, 0.035]], 8);
turned('st_hydrant', 'metal_mark', 'y', [0, 0.135, 0], [[0, 0.108], [0.045, 0.107]], 10);

function newsBox(g, x, m) {
  box(g, 'metal_dark', 0.44, 0.04, 0.38, x, 0.02, 0);
  for (const s of [-1, 1]) box(g, 'metal_dark', 0.05, 0.26, 0.28, x + s * 0.14, 0.16, 0);
  prism(g, m, [[-0.2, 0.28], [0.2, 0.28], [0.21, 0.74], [0.13, 0.93], [-0.2, 0.95]], x - 0.235, x + 0.235, 0.015);
  box(g, 'metal_mark', 0.37, 0.3, 0.02, x, 0.58, 0.213);
  box(g, 'gloss_glass', 0.32, 0.25, 0.012, x, 0.58, 0.222);
  box(g, 'paper', 0.24, 0.18, 0.006, x - 0.01, 0.56, 0.231);
  box(g, 'ink', 0.2, 0.035, 0.006, x - 0.01, 0.62, 0.235);
  box(g, 'ink', 0.085, 0.07, 0.006, x - 0.067, 0.545, 0.235);
  box(g, 'metal_chrome', 0.18, 0.025, 0.03, x, 0.4, 0.222);
  box(g, 'metal_chrome', 0.1, 0.1, 0.05, x + 0.13, 0.845, 0.17, 0, -0.38);
  box(g, 'metal_mark', 0.2, 0.06, 0.012, x - 0.07, 0.835, 0.179, 0, -0.4);
}
newsBox('st_news_2', -0.275, 'metal_news_a'); newsBox('st_news_2', 0.275, 'metal_news_b');
newsBox('st_news_3', -0.55, 'metal_news_c'); newsBox('st_news_3', 0, 'metal_news_b'); newsBox('st_news_3', 0.55, 'metal_news_a');

{
  const g = 'st_phone_booth';
  box(g, 'concrete', 0.94, 0.06, 0.94, 0, 0.03, 0);
  for (const x of [-0.42, 0.42]) for (const z of [-0.42, 0.42]) box(g, 'metal_booth', 0.07, 2.02, 0.07, x, 1.07, z, 0.01);
  for (const y of [0.16, 0.62, 2.02]) { box(g, 'metal_booth', 0.78, 0.06, 0.045, 0, y, -0.42); for (const x of [-0.42, 0.42]) box(g, 'metal_booth', 0.045, 0.06, 0.78, x, y, 0); }
  box(g, 'metal_booth', 0.78, 0.06, 0.045, 0, 2.02, 0.42);
  box(g, 'metal_booth_lo', 0.78, 0.4, 0.02, 0, 0.39, -0.42);
  for (const x of [-0.42, 0.42]) { box(g, 'metal_booth_lo', 0.02, 0.4, 0.78, x, 0.39, 0); box(g, 'glass_pane', 0.012, 1.34, 0.77, x, 1.32, 0); }
  box(g, 'glass_pane', 0.77, 1.34, 0.012, 0, 1.32, -0.42);
  box(g, 'metal_booth_lo', 0.94, 0.05, 0.94, 0, 2.075, 0);
  box(g, 'glow_booth', 0.88, 0.17, 0.88, 0, 2.185, 0);
  for (const s of [-1, 1]) for (const [w, h, u, v] of [[0.2, 0.03, 0, 0.03], [0.05, 0.06, -0.09, 0.005], [0.05, 0.06, 0.09, 0.005]]) { box(g, 'glow_white', w, h, 0.008, u, 2.18 + v, s * 0.446); box(g, 'glow_white', 0.008, h, w, s * 0.446, 2.18 + v, u); }
  loft(g, 'metal_booth', [[2.27, 0.47], [2.33, 0.47], [2.38, 0.36]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
  // the telephone: a hooded steel set with a receiver on its hook, and a shelf with the directory
  box(g, 'metal_dark', 0.44, 0.76, 0.05, 0, 1.33, -0.385);
  box(g, 'metal_chrome', 0.25, 0.46, 0.13, 0.03, 1.4, -0.3, 0.015);
  box(g, 'metal_dark', 0.13, 0.15, 0.012, 0.06, 1.36, -0.229);
  for (const r of range(3)) box(g, 'white', 0.1, 0.022, 0.008, 0.06, 1.32 + r * 0.04, -0.221);
  box(g, 'red', 0.13, 0.04, 0.01, 0.06, 1.55, -0.23);
  rod(g, 'ink', [-0.07, 1.27, -0.215], [-0.07, 1.52, -0.215], 0.035, 0.03);
  for (const y of [1.28, 1.51]) box(g, 'ink', 0.055, 0.06, 0.06, -0.07, y, -0.22);
  path(g, 'metal_steel', [[-0.07, 1.25, -0.21], [-0.11, 1.05, -0.18], [-0.04, 1, -0.2], [0, 1.18, -0.24]], 0.014);
  box(g, 'metal_booth', 0.5, 0.03, 0.24, 0, 0.94, -0.28);
  box(g, 'yellow', 0.18, 0.05, 0.2, 0.12, 0.981, -0.28);
}

function slats(g, len, zs, y, mats) { zs.forEach((z, i) => box(g, mats[i % 2], len, 0.035, 0.085, 0, y, z)); }
slats('st_bench', 1.7, [-0.15, -0.05, 0.05, 0.15], 0.45, ['slat', 'slat_hi']);
for (const [i, y] of [[0, 0.6], [1, 0.71], [2, 0.82]]) box('st_bench', i % 2 ? 'slat_hi' : 'slat', 1.7, 0.09, 0.03, 0, y, -0.215 - i * 0.02, 0, -0.17);
for (const x of [-0.72, 0, 0.72]) {
  path('st_bench', 'iron', [[x, 0.86, -0.29], [x, 0.44, -0.215], [x, 0.4, 0.2]], 0.045, 0.035, [1, 0, 0]);
  path('st_bench', 'iron', [[x, 0.42, -0.21], [x, 0.22, -0.14], [x, 0.02, -0.23]], 0.045, 0.035, [1, 0, 0]);
  path('st_bench', 'iron', [[x, 0.42, 0.18], [x, 0.22, 0.13], [x, 0.02, 0.21]], 0.045, 0.035, [1, 0, 0]);
  if (x) path('st_bench', 'iron_hi', [[x, 0.63, -0.25], [x, 0.66, 0.1], [x, 0.44, 0.17]], 0.05, 0.03, [1, 0, 0]);
}
// a backless slatted seat, 2.4 m
slats('st_slat_bench', 2.4, [-0.24, -0.12, 0, 0.12, 0.24], 0.53, ['slat', 'slat_hi']);
for (const x of [-0.85, 0.85]) { box('st_slat_bench', 'iron', 0.07, 0.05, 0.56, x, 0.488, 0); for (const s of [-1, 1]) path('st_slat_bench', 'iron', [[x, 0.48, s * 0.12], [x, 0.24, s * 0.13], [x, 0.02, s * 0.24]], 0.06, 0.04, [1, 0, 0]); box('st_slat_bench', 'iron', 0.1, 0.02, 0.58, x, 0.012, 0); }
box('st_slat_bench', 'iron_hi', 1.64, 0.035, 0.035, 0, 0.24, 0);

turned('st_bin', 'green_lo', 'y', [0, 0, 0], [[0.03, 0.2], [0.74, 0.225]], 10);
for (const i of range(12)) { const a = (i / 12) * TAU; rod('st_bin', 'green', [Math.cos(a) * 0.215, 0.03, Math.sin(a) * 0.215], [Math.cos(a) * 0.245, 0.74, Math.sin(a) * 0.245], 0.07, 0.02, [-Math.sin(a), 0, Math.cos(a)]); }
turned('st_bin', 'iron', 'y', [0, 0, 0], [[0, 0.225], [0.05, 0.235]], 10);
turned('st_bin', 'iron_hi', 'y', [0, 0.72, 0], [[0, 0.262], [0.05, 0.268]], 10);
turned('st_bin', 'iron', 'y', [0, 0.76, 0], [[0, 0.26], [0.05, 0.24], [0.12, 0.13]], 10);
turned('st_bin', 'ink', 'y', [0, 0.88, 0], [[0, 0.12], [0.004, 0.1]], 10);
box('st_bin', 'cream', 0.13, 0.13, 0.012, 0, 0.45, 0.262);
box('st_bin', 'green_lo', 0.08, 0.02, 0.008, 0, 0.47, 0.271); box('st_bin', 'green_lo', 0.06, 0.02, 0.008, 0, 0.43, 0.271);
box('st_bin', 'paper', 0.12, 0.09, 0.03, 0.05, 0.9, 0.02, 0, 0.5);
// the square swing-lid bin outside shops, 0.6 m
box('st_shop_bin', 'iron', 0.52, 0.06, 0.52, 0, 0.03, 0);
loft('st_shop_bin', 'green', [[0.06, 0.27], [0.68, 0.3]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]), 0.03);
loft('st_shop_bin', 'green_lo', [[0.68, 0.3], [0.74, 0.3], [0.93, 0.2], [0.95, 0.12]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
for (const s of [-1, 1]) { sheet('st_shop_bin', 'ink', [[-0.17, 0.77, s * 0.29], [0.17, 0.77, s * 0.29], [0.15, 0.9, s * 0.222], [-0.15, 0.9, s * 0.222]], [[0, 1, 2, 3]], () => [0, 0.3, s]); box('st_shop_bin', 'cream', 0.3, 0.13, 0.012, 0, 0.48, s * 0.296); box('st_shop_bin', 'red', 0.22, 0.03, 0.01, 0, 0.5, s * 0.303); box('st_shop_bin', 'red', 0.16, 0.025, 0.01, 0, 0.455, s * 0.303); }

for (const g of ['st_planter_a', 'st_planter_b']) {
  const sq = (y, r) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
  loft(g, 'concrete_lo', [sq(0, 0.52), sq(0.05, 0.52)]);
  loft(g, 'concrete', [sq(0.05, 0.54), sq(0.38, 0.575)]);
  loft(g, 'concrete_hi', [sq(0.38, 0.6), sq(0.48, 0.6), sq(0.5, 0.58)]);
  for (const s of [-1, 1]) for (const u of [-0.27, 0.27]) { box(g, 'concrete_lo', 0.42, 0.2, 0.02, u, 0.21, s * 0.556, 0, s * 0.1); box(g, 'concrete_lo', 0.02, 0.2, 0.42, s * 0.558, 0.21, u); }
  box(g, 'soil', 1.02, 0.02, 1.02, 0, 0.503, 0);
}
foliage('st_planter_a', [[0, 0.88, 0, 0.42, 0.4, 1], [0.3, 0.72, 0.24, 0.26, 0.26], [-0.3, 0.72, 0.2, 0.26, 0.26], [0.02, 0.7, -0.33, 0.27, 0.24], [-0.25, 0.68, -0.28, 0.22, 0.2]], undefined, 0.12, 0.5);
foliage('st_planter_b', [[0.02, 0.76, -0.05, 0.32, 0.34], [-0.3, 0.64, 0.22, 0.24, 0.2], [0.32, 0.64, 0.24, 0.24, 0.2], [0.3, 0.62, -0.3, 0.24, 0.18], [-0.32, 0.62, -0.28, 0.24, 0.18]], undefined, 0.14, 0.5);
for (const [i, x, z, y] of [[0, 0.36, 0.34, 0.8], [1, 0.22, 0.2, 0.82], [2, -0.36, 0.3, 0.8], [3, -0.24, 0.14, 0.83], [4, 0.36, -0.28, 0.77], [5, -0.36, -0.3, 0.77], [6, 0.04, 0.12, 1.02], [7, -0.12, -0.12, 1.04], [8, 0.18, -0.16, 1]]) foliage('st_planter_b', [[x, y, z, 0.075, 0.06]], Array(3).fill(['bloom_a', 'bloom_b'][i % 2]), 0);

{
  const g = 'st_dumpster';
  prism(g, 'metal_paint', [[-0.52, 0.16], [0.4, 0.16], [0.55, 0.42], [0.55, 1.02], [-0.52, 1.2]], -0.93, 0.93, 0.02);
  for (const x of [-0.62, -0.2, 0.2, 0.62]) { box(g, 'metal_paint_lo', 0.06, 0.6, 0.03, x, 0.72, 0.56); box(g, 'metal_paint_lo', 0.06, 0.9, 0.03, x, 0.68, -0.53); }
  for (const s of [-1, 1]) {
    box(g, 'metal_paint_lo', 0.06, 0.16, 0.8, s * 0.95, 0.72, 0);
    box(g, 'gloss_glass', 0.012, 0.09, 0.2, s * 0.984, 0.72, 0.4);
    box(g, 'metal_paint_hi', 0.05, 0.05, 1.08, s * 0.93, 1.09, 0.02, 0, 0.16);
    // two moulded lids, hinged at the back
    box(g, 'iron', 0.93, 0.045, 1.13, s * 0.475, 1.165, 0.0, 0.012, 0.166);
    for (const u of [-0.24, 0, 0.24]) box(g, 'iron_hi', 0.06, 0.02, 0.92, s * 0.475 + u, 1.193, 0, 0, 0.166);
    box(g, 'metal_steel', 0.3, 0.03, 0.035, s * 0.475, 1.055, 0.585);
    for (const z of [-0.38, 0.3]) { turned(g, 'rubber', 'x', [s * 0.72, 0.085, z], [[-0.035, 0.085], [0.035, 0.085]], 8); box(g, 'metal_dark', 0.1, 0.09, 0.09, s * 0.72, 0.15, z); }
  }
  rod(g, 'metal_dark', [-0.93, 1.25, -0.53], [0.93, 1.25, -0.53], 0.04);
  box(g, 'metal_mark', 0.34, 0.16, 0.012, 0, 0.83, 0.556); box(g, 'metal_paint_lo', 0.26, 0.03, 0.01, 0, 0.86, 0.564); box(g, 'metal_paint_lo', 0.2, 0.03, 0.01, 0, 0.8, 0.564);
  box(g, 'rust', 0.3, 0.1, 0.008, 0.66, 0.46, 0.558); box(g, 'rust', 0.12, 0.2, 0.008, -0.8, 0.52, 0.557);
}
foliage('st_dumpster_bags', [[1.28, 0.2, 0.02, 0.27, 0.23], [1.1, 0.16, 0.34, 0.2, 0.17]], ['bag', 'bag', 'bag_hi'], 0.14, 0);
for (const [x, y, z] of [[1.28, 0.4, 0.02], [1.1, 0.3, 0.34]]) { turned('st_dumpster_bags', 'bag_hi', 'y', [x, y, z], [[0, 0.03], [0.05, 0.02], [0.1, 0.06]], 5); }

function pallet(g, w, d, y = 0) {
  for (const z of [-d / 2 + 0.05, 0, d / 2 - 0.05]) { box(g, 'wood_lo', w, 0.08, 0.08, 0, y + 0.065, z); }
  for (const x of [-w / 2 + 0.06, 0, w / 2 - 0.06]) box(g, 'wood_lo', 0.11, 0.022, d, x, y + 0.012, 0);
  for (const i of range(6)) box(g, i % 2 ? 'wood' : 'slat_hi', w / 6 - 0.03, 0.025, d, -w / 2 + (w / 6) * (i + 0.5), y + 0.12, 0);
}
function carton(g, w, h, d, x, y, z, label = true) {
  box(g, 'carton', w, h, d, x, y + h / 2, z, 0.008);
  box(g, 'tape', 0.06, h * 0.35, d + 0.008, x, y + h * 0.83, z); box(g, 'tape', 0.06, 0.006, d - 0.01, x, y + h + 0.003, z);
  box(g, 'carton_lo', w + 0.006, 0.012, d + 0.006, x, y + 0.03, z);
  if (label) for (const s of [-1, 1]) { box(g, 'white', w * 0.28, h * 0.26, 0.008, x + w * 0.24 * s, y + h * 0.42, z + s * (d / 2 + 0.003)); box(g, 'ink', w * 0.2, 0.02, 0.006, x + w * 0.24 * s, y + h * 0.45, z + s * (d / 2 + 0.008)); }
}
for (const g of ['st_pallet_low', 'st_pallet_high']) {
  pallet(g, 1.2, 1);
  carton(g, 0.54, 0.46, 0.88, -0.28, 0.133, 0); carton(g, 0.54, 0.46, 0.43, 0.28, 0.133, -0.225, false); carton(g, 0.54, 0.46, 0.43, 0.28, 0.133, 0.225);
  if (g === 'st_pallet_high') { carton(g, 0.5, 0.36, 0.62, -0.2, 0.6, 0.04); carton(g, 0.34, 0.28, 0.5, 0.28, 0.6, -0.04, false); }
  else for (const z of [-0.25, 0.25]) box(g, 'blue', 1.13, 0.008, 0.03, 0, 0.6, z);
}
[-1, 0, 1].forEach((d) => {
  const g = 'st_drum_row', x = d * 0.62, [m, lo] = d ? ['metal_drum', 'metal_drum_lo'] : ['metal_drumr', 'metal_drumr_lo'];
  turned(g, m, 'y', [x, 0, 0], [[0.01, 0.275], [0.28, 0.275], [0.3, 0.292], [0.33, 0.275], [0.57, 0.275], [0.6, 0.292], [0.63, 0.275], [0.87, 0.275]], 12);
  turned(g, lo, 'y', [x, 0.86, 0], [[0, 0.29], [0.03, 0.29], [0.03, 0.262], [0.012, 0.255]], 12); turned(g, lo, 'y', [x, 0, 0], [[0, 0.29], [0.03, 0.288]], 12);
  turned(g, 'metal_steel', 'y', [x + 0.15, 0.872, 0.05], [[0, 0.04], [0.022, 0.035]], 6); turned(g, 'metal_steel', 'y', [x - 0.16, 0.872, -0.04], [[0, 0.025], [0.02, 0.02]], 6);
  box(g, 'yellow', 0.17, 0.17, 0.01, x, 0.45, 0.281); box(g, 'ink', 0.1, 0.03, 0.008, x, 0.48, 0.288); box(g, 'ink', 0.13, 0.02, 0.008, x, 0.42, 0.288);
  if (d === 1) box(g, 'rust', 0.14, 0.2, 0.01, x - 0.09, 0.74, 0.262);
});
function bollard(g, x) {
  turned(g, 'metal_dark', 'y', [x, 0, 0], [[0, 0.13], [0.03, 0.13], [0.045, 0.1]], 8);
  turned(g, 'metal_gate', 'y', [x, 0.03, 0], [[0, 0.09], [0.86, 0.09], [0.93, 0.07], [0.965, 0.03]], 8);
  for (const y of [0.55, 0.75]) turned(g, 'metal_gate_lo', 'y', [x, y, 0], [[0, 0.094], [0.09, 0.094]], 8);
  turned(g, 'metal_mark', 'y', [x, 0.66, 0], [[0, 0.095], [0.07, 0.095]], 8);
}
bollard('st_bollards', -0.7); bollard('st_bollards', 0.7); bollard('st_bollard', 0);

/* ---------------- lamps ---------------- */
// the street lamp: a cast foot, a tapered octagonal post and two cobra heads over the road and the pavement
box('st_lamp', 'metal_post_lo', 0.42, 0.05, 0.42, 0, 0.025, 0);
turned('st_lamp', 'metal_post_lo', 'y', [0, 0.05, 0], [[0, 0.17], [0.12, 0.17], [0.66, 0.135], [0.74, 0.12]], 8);
turned('st_lamp', 'metal_post', 'y', [0, 0.76, 0], [[0, 0.108], [6.05, 0.066]], 8);
turned('st_lamp', 'metal_post_lo', 'y', [0, 6.74, 0], [[0, 0.09], [0.2, 0.09], [0.32, 0.03]], 6);
box('st_lamp', 'metal_steel', 0.11, 0.24, 0.02, 0, 0.42, 0.152, 0, -0.07);
for (const s of [-1, 1]) {
  path('st_lamp', 'metal_post', [[s * 0.06, 6.86, 0], [s * 0.36, 7.09, 0]], 0.06, 0.06);
  loft('st_lamp', 'metal_post', [[0.3, 0.05, 7.05, 7.14], [0.4, 0.13, 7.05, 7.2], [0.72, 0.17, 7.05, 7.2], [0.9, 0.1, 7.06, 7.13]].map(([x, w, y0, y1]) => [[s * x, y0, -w], [s * x, y0, w], [s * x, (y0 + y1 * 2) / 3, w * 0.9], [s * x, y1, w * 0.45], [s * x, y1, -w * 0.45], [s * x, (y0 + y1 * 2) / 3, -w * 0.9]]));
  // the bowl of each head: drawn with the street lighting's own glow, so its origin is the light at 7.1 m
  loft('st_lamp_lens', 'glow_lens', [[-0.055, 1], [-0.1, 0.8], [-0.125, 0.4]].map(([y, k]) => [[-0.17, -0.13], [0.17, -0.13], [0.17, 0.13], [-0.17, 0.13]].map(([x, z]) => [s * 0.6 + x * k, y, z * k])));
}
// the yard and dock lamp: a foot, a post stretched to its height and a floodlight head
turned('st_yard_foot', 'concrete', 'y', [0, 0, 0], [[0, 0.17], [0.16, 0.15]], 8);
turned('st_yard_foot', 'metal_post_lo', 'y', [0, 0.16, 0], [[0, 0.12], [0.04, 0.12], [0.07, 0.085], [0.4, 0.075], [0.43, 0.05]], 8);
turned('st_yard_shaft', 'metal_post', 'y', [0, 0, 0], [[0, 0.055], [1, 0.045]], 8);
turned('st_yard_head', 'metal_post_lo', 'y', [0, -0.26, 0], [[0, 0.05], [0.04, 0.065], [0.14, 0.065], [0.17, 0.04]], 8);
box('st_yard_head', 'metal_post', 0.12, 0.12, 0.12, 0, -0.07, 0);
loft('st_yard_head', 'metal_post', [[-0.03, 0.46, 0.235], [0.05, 0.46, 0.235], [0.12, 0.38, 0.17]].map(([y, x, z]) => [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]]));
for (const x of [-0.2, 0, 0.2]) box('st_yard_head', 'metal_post_lo', 0.03, 0.03, 0.3, x, 0.13, 0);
for (const s of [-1, 1]) loft('st_yard_lens', 'glow_lens', [[-0.033, 1], [-0.085, 0.75]].map(([y, k]) => [[-0.17, -0.2], [0.17, -0.2], [0.17, 0.2], [-0.17, 0.2]].map(([x, z]) => [s * 0.25 + x * k, y, z * k])));

/* ---------------- fences, rails, gates ---------------- */
turned('st_fence_post', 'metal_steel', 'y', [0, 0, 0], [[0, 0.05], [2.06, 0.05], [2.09, 0.03]], 6);
turned('st_fence_post', 'concrete', 'y', [0, 0, 0], [[0, 0.13], [0.05, 0.1]], 6);
rod('st_fence_post', 'metal_dark', [0, 2.06, 0], [0, 2.4, 0], 0.05, 0.03);
for (const y of [1.1]) turned('st_fence_post', 'metal_dark', 'y', [0, y, 0], [[0, 0.056], [0.04, 0.056]], 6);
for (const [y, r] of [[2.02, 0.045], [0.12, 0.022]]) rod('st_fence_bay', 'metal_steel', [-0.5, y, 0], [0.5, y, 0], r, r);
for (const y of [2.14, 2.25, 2.36]) { rod('st_fence_bay', 'metal_dark', [-0.5, y, 0], [0.5, y, 0], 0.012); for (const x of [-0.33, 0, 0.33]) for (const d of [1, -1]) sheet('st_fence_bay', 'metal_dark', [[x - 0.03, y - 0.035, d * 0.007], [x + 0.03, y - 0.035, d * 0.007], [x, y + 0.045, d * 0.007]], [[0, 1, 2]], () => [0, 0, d]); }
box('st_rail_post', 'metal_paint_lo', 0.13, 0.03, 0.13, 0, 0.015, 0);
box('st_rail_post', 'metal_paint', 0.065, 1.04, 0.065, 0, 0.53, 0);
loft('st_rail_post', 'metal_paint_hi', [[1.05, 0.045], [1.08, 0.045], [1.1, 0.02]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
prism('st_rail_bay', 'metal_paint_hi', [[-0.035, 0.98], [0.035, 0.98], [0.035, 1.015], [0.018, 1.035], [-0.018, 1.035], [-0.035, 1.015]], -0.5, 0.5);
box('st_rail_bay', 'metal_paint', 1, 0.035, 0.03, 0, 0.85, 0); box('st_rail_bay', 'metal_paint', 1, 0.035, 0.03, 0, 0.12, 0);
for (const i of range(7)) box('st_rail_bay', 'metal_paint_lo', 0.016, 0.7, 0.016, (i - 3) / 7, 0.485, 0);
// the compound gate's steel posts, striped at bumper height
box('st_gatepost', 'concrete', 0.56, 0.12, 0.56, 0, 0.06, 0, 0.02);
box('st_gatepost', 'metal_gate', 0.42, 2.18, 0.42, 0, 1.19, 0, 0.035);
for (const y of [0.45, 0.85, 1.25]) box('st_gatepost', 'metal_gate_lo', 0.43, 0.18, 0.43, 0, y, 0, 0.035);
loft('st_gatepost', 'metal_gate_lo', [[2.27, 0.25], [2.33, 0.25], [2.4, 0.08]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
for (const s of [-1, 1]) { box('st_gatepost', 'red', 0.12, 0.12, 0.02, 0, 1.75, s * 0.217); box('st_gatepost', 'red', 0.02, 0.12, 0.12, s * 0.217, 1.75, 0); }
box('st_timber_post', 'board_lo', 0.16, 0.92, 0.16, 0, 0.46, 0, 0.012);
loft('st_timber_post', 'board', [[0.9, 0.1], [0.94, 0.1], [1, 0.02]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
turned('st_piling', 'wood_lo', 'y', [0, 0, 0], [[0, 0.165], [0.8, 0.15], [0.84, 0.12]], 8); turned('st_piling', 'iron', 'y', [0, 0.8, 0], [[0, 0.158], [0.05, 0.158], [0.1, 0.08]], 8);
for (const y of [0.42, 0.49, 0.56]) turned('st_piling', 'rope', 'y', [0, y, 0], [[0, 0.17], [0.03, 0.19], [0.06, 0.17]], 8);
for (const g of ['st_picket_bay', 'st_garden_gate']) {
  for (const y of [0.25, 0.75]) box(g, 'board_lo', 1, 0.07, 0.04, 0, y, -0.03);
  for (const i of range(6)) prism(g, i % 3 === 1 ? 'board_lo' : 'board', [[-0.005, 0.05], [0.025, 0.05], [0.025, 1], [-0.005, 1]], -0.5 + (i + 0.08) / 6, -0.5 + (i + 0.92) / 6);
}
rod('st_garden_gate', 'board_lo', [-0.45, 0.28, -0.03], [0.45, 0.72, -0.03], 0.07, 0.036); box('st_garden_gate', 'iron', 0.12, 0.05, 0.03, 0.4, 0.72, 0.035);
box('st_low_wall', 'bed_lo', 1, 0.1, 0.24, 0, 0.05, 0); box('st_low_wall', 'bed', 1, 0.76, 0.2, 0, 0.48, 0);
prism('st_low_wall', 'bed_hi', [[-0.14, 0.86], [0.14, 0.86], [0.14, 0.93], [0.05, 1], [-0.05, 1], [-0.14, 0.93]], -0.5, 0.5);
for (const [x, y, w] of [[-0.34, 0.22, 0.2], [0.1, 0.22, 0.2], [-0.12, 0.42, 0.2], [0.34, 0.42, 0.2], [-0.36, 0.62, 0.16], [0.14, 0.62, 0.2], [0.38, 0.76, 0.18]]) for (const s of [-1, 1]) box('st_low_wall', x > 0.2 ? 'bed_hi' : 'bed_lo', w, 0.075, 0.012, x, y, s * 0.101);

/* ---------------- planting beds: a side per edge, a post per corner, soil; 1 m tall and stretched to fit ---------------- */
box('st_bed_side', 'bed', 1, 0.8, 0.1, 0, 0.4, 0); box('st_bed_side', 'bed_hi', 1, 0.16, 0.16, 0, 0.92, 0); box('st_bed_side', 'bed_lo', 1, 0.12, 0.13, 0, 0.06, 0);
for (const [x, y] of [[-0.3, 0.35], [0.12, 0.35], [0.36, 0.62], [-0.08, 0.62]]) for (const s of [-1, 1]) box('st_bed_side', y > 0.5 ? 'bed_hi' : 'bed_lo', 0.26, 0.17, 0.012, x, y, s * 0.051);
box('st_bed_corner', 'bed_lo', 0.18, 0.94, 0.18, 0, 0.47, 0, 0.012); box('st_bed_corner', 'bed_hi', 0.22, 0.08, 0.22, 0, 0.98, 0, 0.012);
box('st_soil', 'soil', 1, 1, 1, 0, 0.5, 0);

/* ---------------- signs ---------------- */
box('st_sign_post', 'metal_post', 0.07, 1, 0.07, 0, 0.5, 0); box('st_sign_foot', 'concrete', 0.26, 0.08, 0.26, 0, 0.04, 0, 0.02); box('st_sign_foot', 'metal_post_lo', 0.13, 0.05, 0.13, 0, 0.1, 0);
// a frame round a board 1 m wide and 1/3.4 m tall, middle on the origin
{ const h = 1 / 3.4 / 2, t = 0.022; for (const s of [-1, 1]) { box('st_sign_frame', 'metal_chrome', 1 + t * 2, t, 0.035, 0, s * (h + t / 2), -0.012); box('st_sign_frame', 'metal_chrome', t, h * 2, 0.035, s * (0.5 + t / 2), 0, -0.012); box('st_sign_frame', 'metal_post_lo', 0.94, 0.022, 0.018, 0, s * h * 0.55, -0.022); } box('st_sign_frame', 'metal_post', 1, h * 2, 0.008, 0, 0, -0.012); }

/* ---------------- litter: three patches ---------------- */
{
  const flat = (g, m, w, d, x, z, a, y = 0.008, lift = 0) => { const c = Math.cos(a), s = Math.sin(a), q = (u, v, e) => [x + u * c - v * s, y + e, z + u * s + v * c]; sheet(g, m, [q(-w / 2, -d / 2, lift), q(0, -d / 2, 0), q(w / 2, -d / 2, lift * 0.6), q(-w / 2, d / 2, lift * 0.4), q(0, d / 2, 0), q(w / 2, d / 2, lift)], [[0, 1, 4, 3], [1, 2, 5, 4]], () => [0, 1, 0]); };
  const can = (g, m, x, z, a) => { const dx = Math.cos(a), dz = Math.sin(a), P = (t) => [x + dx * t, 0.034, z + dz * t]; rod(g, 'metal_chrome', P(-0.062), P(0.062), 0.05, 0.05, [0, 1, 0]); rod(g, m, P(-0.05), P(0.05), 0.062, 0.062, [0, 1, 0], 0.012); };
  const cup = (g, x, z, a) => { const dx = Math.cos(a), dz = Math.sin(a); rod(g, 'white', [x - dx * 0.07, 0.04, z - dz * 0.07], [x + dx * 0.05, 0.045, z + dz * 0.05], 0.07, 0.07, [0, 1, 0], 0.015); rod(g, 'red', [x - dx * 0.03, 0.043, z - dz * 0.03], [x + dx * 0.01, 0.045, z + dz * 0.01], 0.076, 0.076, [0, 1, 0], 0.015); rod(g, 'blue', [x + dx * 0.05, 0.047, z + dz * 0.05], [x + dx * 0.075, 0.048, z + dz * 0.075], 0.085, 0.085, [0, 1, 0], 0.015); };
  const ball = (g, x, z, r) => foliage(g, [[x, r * 0.8, z, r, r * 0.85]], ['paper', 'white', 'white'], 0.2);
  flat('st_litter_a', 'paper', 0.4, 0.28, -0.35, 0.1, 0.5, 0.01, 0.03); flat('st_litter_a', 'ink', 0.22, 0.05, -0.37, 0.05, 0.5, 0.03); can('st_litter_a', 'red', 0.3, -0.25, 0.8); ball('st_litter_a', 0.5, 0.3, 0.05); can('st_litter_a', 'green', -0.1, -0.4, 2.1);
  cup('st_litter_b', -0.3, -0.2, 1.1); flat('st_litter_b', 'tape', 0.24, 0.2, 0.35, 0.15, 2.2, 0.01, 0.05); ball('st_litter_b', 0.05, 0.38, 0.06); flat('st_litter_b', 'white', 0.15, 0.21, -0.55, 0.3, 0.9, 0.008, 0.012);
  turned('st_litter_c', 'green', 'x', [-0.4, 0.035, 0.1], [[0, 0.034], [0.15, 0.034], [0.2, 0.014], [0.26, 0.014]], 6); flat('st_litter_c', 'bloom_b', 0.16, 0.22, 0.2, 0.32, 0.4, 0.008, 0.01); can('st_litter_c', 'blue', 0.45, -0.2, 0.2); flat('st_litter_c', 'paper', 0.3, 0.22, 0, -0.35, 2.6, 0.01, 0.035);
}

/* ---------------- yard clutter ---------------- */
// containers lie along x with their doors at +x
for (const [g, L, H, W, n] of [['st_container', 6.4, 2.6, 2.8, 14], ['st_container_long', 11, 3, 3, 24]]) {
  const side = [], h = W / 2 - 0.06, x0 = -L / 2 + 0.16, st = (L - 0.32) / (n * 4);
  for (const i of range(n * 4 + 1)) side.push([x0 + i * st, h - ([0, 0, 1, 1][i % 4] ? 0.06 : 0)]);
  for (const s of [-1, 1]) { const v = side.flatMap(([x, z]) => [[x, 0.14, z * s], [x, H - 0.12, z * s]]); const f = range(side.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]); sheet(g, 'metal_paint', v, f.filter((_, i) => i % 4 !== 2), () => [0, 0, s]); sheet(g, 'metal_paint_lo', v, f.filter((_, i) => i % 4 === 2), () => [0, 0, s]); }
  box(g, 'metal_paint_lo', L - 0.1, 0.05, W - 0.1, 0, H - 0.05, 0); box(g, 'metal_paint_lo', L - 0.1, 0.05, W - 0.1, 0, 0.1, 0);
  for (const s of [-1, 1]) { for (const y of [0.09, H - 0.07]) box(g, 'metal_paint_hi', L, 0.14, 0.12, 0, y, s * (W / 2 - 0.06)); for (const e of [-1, 1]) box(g, 'metal_paint_hi', 0.16, H, 0.16, e * (L / 2 - 0.08), H / 2, s * (W / 2 - 0.08)); }
  for (const e of [-1, 1]) for (const y of [0.09, H - 0.07]) box(g, 'metal_paint_hi', 0.12, 0.14, W, e * (L / 2 - 0.06), y, 0);
  box(g, 'metal_paint', 0.05, H - 0.2, W - 0.2, -L / 2 + 0.09, H / 2, 0);
  for (const s of [-1, 1]) {
    box(g, 'metal_paint', 0.05, H - 0.24, W / 2 - 0.15, L / 2 - 0.09, H / 2, s * (W / 4 - 0.03));
    for (const z of [W * 0.12, W * 0.32]) { rod(g, 'metal_steel', [L / 2 - 0.035, 0.12, s * z], [L / 2 - 0.035, H - 0.12, s * z], 0.045); box(g, 'metal_steel', 0.04, 0.05, 0.26, L / 2 - 0.01, H * 0.42, s * (z - 0.1)); }
    for (const y of [0.45, H / 2, H - 0.45]) box(g, 'metal_dark', 0.05, 0.1, 0.12, L / 2 - 0.04, y, s * (W / 2 - 0.2));
    box(g, 'metal_mark', 0.9, 0.24, 0.02, -L * 0.3 * s, H * 0.74, s * (W / 2 - 0.045)); box(g, 'metal_mark', 0.5, 0.1, 0.02, -L * 0.3 * s, H * 0.62, s * (W / 2 - 0.045));
  }
  box(g, 'metal_mark', 0.02, 0.3, 0.5, L / 2 - 0.055, H * 0.76, W * 0.22 - 0.66);
}
{ const g = 'st_fuel_tank'; // along x, 6 m
  turned(g, 'metal_mark', 'x', [-3, 1.35, 0], [[0, 0.55], [0.18, 0.92], [0.4, 1.03], [5.6, 1.03], [5.82, 0.92], [6, 0.55]], 14);
  for (const x of [-1.9, 0, 1.9]) turned(g, 'metal_steel', 'x', [x - 0.05, 1.35, 0], [[0, 1.05], [0.1, 1.05]], 14);
  for (const x of [-1.9, 1.9]) prism(g, 'concrete', [[-0.95, 0], [0.95, 0], [0.8, 0.62], [-0.8, 0.62]], x - 0.2, x + 0.2);
  turned(g, 'metal_dark', 'y', [0.8, 2.36, 0], [[0, 0.22], [0.08, 0.22]], 8); rod(g, 'metal_dark', [-0.9, 2.3, 0], [-0.9, 2.55, 0], 0.07);
  for (const s of [-1, 1]) { box(g, 'red', 1.8, 0.2, 0.02, 0, 1.4, s * 1.052); box(g, 'yellow', 0.34, 0.34, 0.02, 1.4, 1.4, s * 1.052); }
  for (const x of [2.35, 2.65]) rod(g, 'metal_dark', [x, 0.1, 1.05], [x, 2.35, 0.45], 0.04); for (const i of range(6)) rod(g, 'metal_dark', [2.35, 0.4 + i * 0.35, 0.97 - i * 0.093], [2.65, 0.4 + i * 0.35, 0.97 - i * 0.093], 0.035);
  path(g, 'metal_steel', [[-2.4, 0.4, 0.3], [-2.4, 0.25, 0.9], [-1.4, 0.25, 0.95]], 0.07); box(g, 'red', 0.2, 0.2, 0.05, -2.4, 0.35, 0.95);
}
{ const g = 'st_wood_crate'; // 1.2 x 0.8 x 1.2
  box(g, 'wood_lo', 1.12, 0.72, 1.12, 0, 0.4, 0);
  for (const s of [-1, 1]) { for (const y of [0.11, 0.37, 0.63]) { box(g, 'wood', 1.18, 0.2, 0.03, 0, y + 0.03, s * 0.57); box(g, 'wood', 0.03, 0.2, 1.12, s * 0.575, y + 0.03, 0); }
    for (const u of [-0.53, 0.53]) box(g, 'slat_hi', 0.12, 0.8, 0.03, u, 0.4, s * 0.585); rod(g, 'slat_hi', [-0.46 * s, 0.1, s * 0.592], [0.46 * s, 0.7, s * 0.592], 0.1, 0.022, [0, 1, 0]); box(g, 'slat_hi', 0.03, 0.8, 0.12, s * 0.585, 0.4, 0.5); box(g, 'slat_hi', 0.03, 0.8, 0.12, s * 0.585, 0.4, -0.5); }
  for (const i of range(5)) box(g, i % 2 ? 'wood' : 'slat_hi', 1.18, 0.03, 0.22, 0, 0.785, -0.472 + i * 0.236);
}
{ const g = 'st_shop_pump'; // a petrol pump served from both sides (+z and -z), 1.2 wide
  box(g, 'concrete', 1.2, 0.1, 0.8, 0, 0.05, 0, 0.02); box(g, 'paint', 1.0, 1.0, 0.52, 0, 0.6, 0, 0.03); box(g, 'paint_trim', 1.02, 0.14, 0.54, 0, 0.28, 0); box(g, 'paint_lo', 0.94, 0.42, 0.46, 0, 1.31, 0, 0.02);
  loft(g, 'paint_trim', [[1.52, 0.5, 0.27], [1.7, 0.53, 0.3], [1.75, 0.48, 0.25]].map(([y, x, z]) => [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]]));
  for (const s of [-1, 1]) {
    box(g, 'gloss_glass', 0.78, 0.3, 0.02, 0, 1.31, s * 0.235); for (const [i, y] of [[0, 1.38], [1, 1.29], [2, 1.21]]) box(g, i ? 'cream' : 'bloom_b', i ? 0.26 : 0.34, 0.055, 0.012, -0.12 * s, y, s * 0.248);
    box(g, 'paint_lo', 0.36, 0.34, 0.02, -0.22, 0.72, s * 0.263); box(g, 'cream', 0.3, 0.08, 0.02, 0.24, 0.98, s * 0.263);
    box(g, 'iron', 0.05, 0.26, 0.09, s * 0.545, 0.92, s * 0.1); rod(g, 'metal_chrome', [s * 0.56, 0.82, s * 0.12], [s * 0.56, 0.72, s * 0.22], 0.035);
    path(g, 'rubber', [[s * 0.56, 1.02, s * 0.08], [s * 0.58, 1.2, 0], [s * 0.59, 0.5, -s * 0.12], [s * 0.59, 0.3, -s * 0.02], [s * 0.58, 0.45, s * 0.05]], 0.035);
  }
}
{ const g = 'st_ice_machine'; // 1.4 x 1.9 x 1.2, used for the ice machine and the bait freezer
  box(g, 'iron', 1.3, 0.1, 1.1, 0, 0.05, 0); box(g, 'paint', 1.4, 1.3, 1.16, 0, 0.75, -0.02, 0.03); box(g, 'paint_lo', 1.4, 0.45, 1.1, 0, 1.655, -0.04, 0.03);
  box(g, 'paint_trim', 1.3, 0.3, 0.03, 0, 1.66, 0.52); for (const x of [-0.36, -0.12, 0.12, 0.36]) box(g, 'white', 0.13, 0.13, 0.02, x, 1.66, 0.538, 0, 0);
  for (const s of [-1, 1]) { box(g, 'paint_lo', 0.62, 1.08, 0.04, s * 0.33, 0.8, 0.57, 0.012); box(g, 'gloss_glass', 0.46, 0.5, 0.012, s * 0.33, 1.0, 0.593); box(g, 'metal_chrome', 0.03, 0.34, 0.04, s * 0.06, 0.78, 0.6); box(g, 'paint_trim', 0.02, 0.6, 0.9, s * 0.703, 0.95, -0.02); }
  for (const i of range(4)) box(g, 'iron', 0.9, 0.025, 0.02, 0, 0.17 + i * 0.045, 0.562);
}
{ const g = 'st_boat_hull'; // a moored fishing boat, 8 m along x, bow at +x, deck at 1.75
  const ring = (x, w, k, y) => [[x, y, -w], [x + k, 0.15, -w * 0.45], [x + k, 0.02, 0], [x + k, 0.15, w * 0.45], [x, y, w]];
  const st = [[-4, 1.08, 0.05, 1.5], [-2.4, 1.26, 0, 1.48], [0, 1.3, 0, 1.52], [2, 1.12, 0, 1.6], [3.3, 0.6, -0.25, 1.7], [4, 0.06, -0.7, 1.75]];
  loft(g, 'paint', st.map(([x, w, k, y]) => ring(x, w, k, y)));
  for (const s of [-1, 1]) {
    path(g, 'paint_trim', st.map(([x, w, , y]) => [x, y - 0.1, s * (w + 0.0)]), 0.16, 0.05, [0, 1, 0]); path(g, 'slat', st.map(([x, w, , y]) => [x, y + 0.03, s * w]), 0.12, 0.06, [0, 0, 1]);
    for (const x of [-2.8, -0.9, 1]) { turned(g, 'rubber', 'z', [x, 0.98, s * 1.22], [[s * -0.02, 0.2], [s * 0.1, 0.2]], 8); rod(g, 'rope', [x, 1.18, s * 1.29], [x, 1.5, s * 1.29], 0.025); }
    for (const x of [1.9, 2.8, 3.6]) rod(g, 'metal_chrome', [x, 1.6, s * (1.15 - (x - 1.9) * 0.52)], [x, 2.15, s * (1.1 - (x - 1.9) * 0.52)], 0.035);
    rod(g, 'metal_chrome', [1.9, 2.15, s * 1.1], [3.75, 2.2, s * 0.12], 0.035);
  }
  sheet(g, 'slat_hi', st.flatMap(([x, w, , y]) => [[x, y + 0.012, -w], [x, y + 0.012, w]]), range(5).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]);
  box(g, 'slat', 1.3, 0.3, 1, -2.4, 1.66, 0, 0.02); foliage(g, [[-3.3, 1.68, 0.4, 0.42, 0.25]], ['net', 'net', 'net'], 0.2, 1.5); for (const [x, z] of [[-3.2, 0.6], [-3.5, 0.3]]) turned(g, 'float', 'y', [x, 1.85, z], [[0, 0.05], [0.06, 0.09], [0.12, 0.05]], 6);
}
{ const g = 'st_boat_door'; // a braced sliding door 1 x 1, thin along z; stretched to its opening
  box(g, 'paint_lo', 1, 1, 0.5, 0, 0.5, 0);
  for (const s of [-1, 1]) { for (const i of range(9)) box(g, 'paint', 0.1, 0.9, 0.3, -0.445 + i * 0.111, 0.5, s * 0.3); for (const y of [0.04, 0.5, 0.96]) box(g, 'paint_trim', 1, 0.05, 0.4, 0, y, s * 0.4); for (const x of [-0.488, 0, 0.488]) box(g, 'paint_trim', 0.024, 1, 0.4, x, 0.5, s * 0.4); }
}
{ const g = 'st_trailer'; // a stake-sided boat-yard trailer, 6.4 x 1.2 x 2.4 along x, drawbar at +x
  for (const s of [-1, 1]) {
    box(g, 'metal_dark', 5.5, 0.16, 0.12, -0.42, 0.52, s * 0.72);
    box(g, 'metal_paint', 5.6, 0.12, 0.08, -0.4, 0.64, s * 1.13); box(g, 'red', 0.03, 0.09, 0.22, -3.215, 0.6, s * 0.95);
    for (const x of [-0.95, -0.15]) { turned(g, 'rubber', 'z', [x, 0.36, s * 1.0 - 0.12], [[0, 0.31], [0.04, 0.36], [0.2, 0.36], [0.24, 0.31]], 12); turned(g, 'metal_mark', 'z', [x, 0.36, s * 1.0 + (s > 0 ? 0.11 : -0.135)], [[0, 0.2], [0.025, 0.16]], 8); }
    prism(g, 'metal_paint_lo', [[s * 0.86, 0.72], [s * 1.18, 0.72], [s * 1.18, 0.78], [s * 0.86, 0.78]], -1.5, 0.4);
    for (const x of [-3.1, -2.05, -1.0, 0.05, 1.1, 2.3]) box(g, 'metal_dark', 0.07, 0.52, 0.06, x, 0.93, s * 1.1);
    for (const y of [0.88, 1.1]) box(g, 'wood', 5.5, 0.15, 0.035, -0.4, y, s * 1.145);
    rod(g, 'metal_dark', [2.3, 0.52, s * 0.72], [3.1, 0.5, 0], 0.11, 0.12);
  }
  for (const y of [0.88, 1.1]) for (const x of [-3.12, 2.32]) box(g, 'wood_lo', 0.035, 0.15, 2.2, x, y, 0);
  for (const i of range(8)) box(g, i % 2 ? 'wood' : 'slat_hi', 0.67, 0.05, 2.2, -2.8 + i * 0.686, 0.7, 0);
  box(g, 'metal_steel', 0.2, 0.1, 0.14, 3.1, 0.5, 0); turned(g, 'metal_steel', 'y', [2.75, 0.06, 0.16], [[0, 0.08], [0.03, 0.08], [0.04, 0.03], [0.6, 0.03]], 8);
  // what it carries: a tarped load roped down, and two coils
  loft(g, 'net', [[0.725, 1.15, 0.8], [1.0, 1.1, 0.76], [1.16, 0.7, 0.45]].map(([y, x, z]) => [[-1.6 - x, y, -z], [-1.6 + x, y, -z], [-1.6 + x, y, z], [-1.6 - x, y, z]]), 0.03);
  for (const x of [-2.2, -1.0]) path(g, 'rope', [[x, 0.74, -0.86], [x, 1.02, -0.8], [x, 1.185, -0.42], [x, 1.185, 0.42], [x, 1.02, 0.8], [x, 0.74, 0.86]], 0.04);
  for (const [z, c] of [[-0.45, 'rope'], [0.4, 'float']]) for (const i of range(3)) turned(g, c, 'y', [1.1, 0.727 + i * 0.075, z], [[0, 0.32], [0.035, 0.36], [0.07, 0.32]], 12);
}
{ const g = 'st_vent_stack'; // a rooftop extractor, 2.2 x 2.2 x 2.2
  box(g, 'metal_dark', 2.2, 0.14, 2.2, 0, 0.07, 0); box(g, 'metal_paint', 2.0, 1.1, 2.0, 0, 0.69, 0, 0.03); box(g, 'metal_paint_lo', 2.1, 0.07, 2.1, 0, 1.27, 0, 0.015);
  for (const s of [-1, 1]) {
    box(g, 'iron', 1.5, 0.7, 0.02, 0, 0.72, s * 1.0); for (const i of range(6)) box(g, 'metal_paint_hi', 1.44, 0.035, 0.07, 0, 0.45 + i * 0.108, s * 1.02, 0, s * 0.5);
    box(g, 'metal_paint_lo', 0.02, 0.86, 0.9, s * 1.005, 0.7, -0.25); box(g, 'metal_chrome', 0.03, 0.16, 0.04, s * 1.02, 0.72, 0.1); box(g, 'metal_mark', 0.012, 0.16, 0.26, s * 1.012, 0.95, 0.62);
  }
  for (const [x, z, r] of [[-0.48, -0.42, 0.34], [0.5, -0.42, 0.34]]) { turned(g, 'metal_steel', 'y', [x, 1.3, z], [[0, r + 0.06], [0.05, r + 0.06], [0.06, r], [0.55, r]], 12); turned(g, 'metal_paint_lo', 'y', [x, 1.92, z], [[0, r + 0.14], [0.05, r + 0.15], [0.26, 0.05]], 12); for (const a of [0.8, 2.9, 5]) rod(g, 'metal_dark', [x + Math.cos(a) * r * 0.9, 1.82, z + Math.sin(a) * r * 0.9], [x + Math.cos(a) * r * 0.9, 1.95, z + Math.sin(a) * r * 0.9], 0.035); }
  path(g, 'metal_steel', [[0.1, 1.28, 0.55], [0.1, 1.75, 0.55], [0.1, 1.95, 0.72], [0.1, 1.95, 1.0]], 0.3, 0.3, [1, 0, 0]); box(g, 'iron', 0.24, 0.24, 0.02, 0.1, 1.95, 1.0);
}

await ba.asset.export(await finish(params.out));

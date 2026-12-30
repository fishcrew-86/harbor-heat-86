// Street furniture, trees, fences and yard clutter for the art library (src/game/render/streetArt.ts). Rebuild from the repo root:
//   ba --session street script --params '{"out":"<abs path>/src/assets/models/art/street.glb"}' art/baku/street.js
// Each group is one model on its own origin: base on y = 0, front to +z (the kerb side). `*_bay`, `*_side` and `*_shaft`
// pieces are 1 m long and get stretched to fit; `leaf*`, `paint*`, `bed*` and `board*` are recoloured by the game.
import { kit } from './kit.js';
await ba.session.reset({});
const { pivot, box, prism, turned, rod, path, loft, sheet, mesh, finish } = kit({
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
  paint_hi: 0xeef2f2, van_a: 0xd9682a, van_b: 0xe8b03a, van_a_old: 0x9d6440, van_b_old: 0xa88a55, boat: 0xe8e4da, rubber_hi: 0x3b3b3e, sack: 0x8a7450, sack_hi: 0x9a8258, sack_lo: 0x76633f, boom_red: 0xd42a1e,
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
  /** The same ball with every face cut in four */
  const finer = ({ v, f }) => {
    const v2 = [...v], mid = new Map(), f2 = [];
    const m = (a, b) => { const k = [a, b].sort((p, q) => p - q).join(); if (!mid.has(k)) { const p = v[a].map((c, i) => c + v[b][i]); const l = Math.hypot(...p); mid.set(k, v2.push(p.map((c) => c / l)) - 1); } return mid.get(k); };
    for (const [a, b, c] of f) { const [x, y, z] = [m(a, b), m(b, c), m(c, a)]; f2.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
    return { v: v2, f: f2 };
  };
  const once = finer({ v, f });
  return [{ v, f }, once, finer(once)];
})();
/** balls: [x, y, z, radius x, radius y, how many times its faces are cut in four]. */
function foliage(group, balls, slots = ['leaf_lo', 'leaf', 'leaf_hi'], jitter = 0.12, floor = -Infinity) {
  const made = balls.map(([x, y, z, rx, ry = rx, fine = 0]) => {
    const { v, f } = ico[fine], a = rnd() * TAU, c = Math.cos(a), s = Math.sin(a);
    return { c: [x, y, z], r: [rx, ry, rx], f, v: v.map(([p, q, w]) => { const k = 1 + (rnd() - 0.5) * 2 * jitter + (fine > 1 ? 0.07 * (Math.sin(p * 5 + x * 3) + Math.sin(q * 6 + y * 4) * Math.cos(w * 5 + z * 3)) : 0); return [x + (p * c - w * s) * rx * k, Math.max(floor, y + q * ry * k), z + (p * s + w * c) * rx * k]; }) };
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
foliage('st_tree_sycamore', [[0.1, 5.3, 0, 1.75, 1.5, 2], [1.45, 4.7, 0.5, 1.15, 0.95, 2], [-1.35, 4.6, 0.75, 1.15, 0.95, 2], [0.1, 4.45, -1.5, 1.15, 0.9, 2], [0.35, 4.3, 1.55, 0.95, 0.75, 2], [-1.3, 5.15, -0.85, 0.95, 0.85, 2], [1.25, 5.6, -0.8, 0.9, 0.85, 2], [-0.55, 6.4, 0.3, 0.95, 0.75, 2], [2.15, 4.25, -0.35, 0.65, 0.5, 2]], undefined, 0.05);
// an upright linden, crown in tiers
limb('st_tree_linden', 'bark', [[0, 0, 0], [0, 0.2, 0], [0.03, 2, 0], [0, 4.4, 0.02]], 0.31, 0.12, 7);
for (const [a, h] of [[1, 2.6], [3.1, 2.9], [5.2, 2.7]]) limb('st_tree_linden', 'bark_lo', [[0, h - 0.3, 0], [Math.cos(a) * 0.9, h + 0.75, Math.sin(a) * 0.9]], 0.1, 0.05, 4);
foliage('st_tree_linden', [[0, 4.5, 0, 1.55, 1.6, 2], [0, 6.05, 0.05, 1.1, 1.25, 2], [1.05, 3.75, 0.35, 0.95, 0.85, 2], [-0.9, 3.7, 0.7, 0.95, 0.85, 2], [-0.1, 3.65, -1.05, 0.95, 0.85, 2], [0.9, 5.1, -0.75, 0.8, 0.8, 2], [-0.95, 5.2, -0.4, 0.8, 0.8, 2], [0.2, 5.1, 1.1, 0.8, 0.8, 2], [0.05, 7.1, 0, 0.55, 0.7, 2]], undefined, 0.05);
// a wind-bent shore pine: flat pads of needles on a leaning trunk
limb('st_tree_pine', 'bark', [[0, 0, 0], [0.04, 0.3, 0], [0.32, 1.9, 0.08], [0.2, 3.3, 0], [0.55, 4.7, -0.1], [0.5, 5.7, -0.1]], 0.32, 0.1, 6);
for (const [y, x, z, h] of [[2.9, -1.35, 0.35, 3.75], [3.4, 1.75, 0.3, 4.2], [3.9, 0.1, -1.4, 4.7], [4.1, -0.7, 0.9, 5]]) limb('st_tree_pine', 'bark_lo', [[0.25, y, 0], [x * 0.6 + 0.1, (y + h) / 2 - 0.05, z * 0.6], [x, h, z]], 0.1, 0.05, 4);
foliage('st_tree_pine', [[0.65, 6.05, -0.1, 1.55, 0.62, 2], [-1.35, 4.05, 0.4, 1.15, 0.48, 2], [1.95, 4.5, 0.35, 1.2, 0.5, 2], [0.1, 5, -1.5, 1.15, 0.48, 2], [-0.75, 5.3, 1, 1.05, 0.45, 2], [1.35, 5.45, 1, 0.8, 0.38, 2], [0.3, 6.55, 0.1, 0.8, 0.4, 2]], undefined, 0.07);
// a small ornamental cherry for planting beds
limb('st_tree_small', 'bark', [[0, 0, 0], [0.03, 0.5, 0], [-0.03, 1.25, 0.02]], 0.1, 0.07, 6);
for (const a of [0.6, 2.7, 4.7]) limb('st_tree_small', 'bark_lo', [[-0.02, 1.1, 0], [Math.cos(a) * 0.45, 1.8, Math.sin(a) * 0.45]], 0.055, 0.03, 4);
foliage('st_tree_small', [[0, 2.35, 0, 0.8, 0.68, 2], [0.6, 1.95, 0.2, 0.5, 0.42, 2], [-0.55, 2, 0.3, 0.5, 0.42, 2], [0, 1.95, -0.6, 0.5, 0.42, 2], [0.25, 2.85, 0.1, 0.45, 0.35, 2]], undefined, 0.05);

seed = 1503270421; // where the bushes' own shapes start: changing a tree leaves them as they are
// bushes, hedges, bed planting
/** A leafy shrub: a dark core covered in overlapping leaves that lie along it like shingles, tips lifted, paler on top */
function shrub(g, balls, leaves) {
  foliage(g, balls.map(([x, y, z, rx, ry]) => [x, y * 0.92, z, rx * 0.86, ry * 0.86]), ['leaf_lo', 'leaf_lo', 'leaf_lo'], 0.06, 0);
  const total = balls.reduce((t, b) => t + b[3] * b[4], 0);
  for (const ball of balls) {
    const [x, y, z, rx, ry] = ball, count = Math.round((leaves * rx * ry) / total);
    for (const i of range(count)) {
      const q = 1 - ((i + 0.5) / count) * 1.75, a = i * 2.4 + rnd() * 0.5, flat = Math.sqrt(1 - q * q); // even over the ball, none underneath
      const n = [Math.cos(a) * flat, q, Math.sin(a) * flat];
      const at = [x + n[0] * rx * 0.84, y + n[1] * ry * 0.84, z + n[2] * rx * 0.84];
      if (at[1] < 0.04 || balls.some((o) => o !== ball && Math.hypot((at[0] - o[0]) / o[3], (at[1] - o[1]) / o[4], (at[2] - o[2]) / o[3]) < 0.8)) continue;
      const turn = rnd() * TAU, lie = [Math.cos(turn) * q + n[0] * 0.3, 0.75 - q * 0.5, Math.sin(turn) * q + n[2] * 0.3]; // up the sides, any way on top
      const dot = lie.reduce((t, c, k) => t + c * n[k], 0), along = lie.map((c, k) => c - n[k] * dot), l = Math.hypot(...along) || 1;
      const d = along.map((c, k) => (c / l) * 0.85 + n[k] * 0.55), side = cross(d, n), len = 0.17 + rnd() * 0.08, w = len * 0.3;
      const mid = at.map((c, k) => c + d[k] * len * 0.45 + n[k] * 0.012), tip = at.map((c, k) => c + d[k] * len);
      const v = [at, mid.map((c, k) => c + side[k] * w), tip, mid.map((c, k) => c - side[k] * w), at.map((c, k) => (c + tip[k]) / 2 - n[k] * 0.012)];
      const shadeOf = q + (rnd() - 0.5) * 0.7, f = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
      sheet(g, shadeOf > 0.55 ? 'leaf_hi' : shadeOf < -0.6 ? 'leaf_lo' : 'leaf', v, f, () => n);
      if (q < 0.75) sheet(g, 'leaf', [at, v[1], tip, v[3]], [[0, 1, 2], [0, 2, 3]], () => n.map((c) => -c));
    }
  }
}
shrub('st_bush_a', [[0, 0.36, 0, 0.42, 0.4], [0.34, 0.25, 0.12, 0.3, 0.27], [-0.32, 0.27, 0.16, 0.3, 0.28], [0.05, 0.24, -0.34, 0.31, 0.26], [0.08, 0.22, 0.36, 0.25, 0.22]], 165);
shrub('st_bush_b', [[-0.18, 0.34, 0, 0.39, 0.41], [0.3, 0.25, -0.08, 0.35, 0.3], [0.08, 0.2, 0.32, 0.3, 0.23]], 130);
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
// each barb is a sliver of wire that crosses its strand; bays are stretched to about 2.7 m, so it is drawn narrow
for (const [k, y] of [2.14, 2.25, 2.36].entries()) {
  rod('st_fence_bay', 'metal_dark', [-0.5, y, 0], [0.5, y, 0], 0.012);
  for (const i of range(4)) for (const d of [1, -1]) {
    const x = -0.41 + i * 0.25 + (k % 2) * 0.08, l = i % 2 ? 0.005 : -0.005;
    sheet('st_fence_bay', 'metal_dark', [[x - l - 0.0016, y - 0.023, 0], [x - l + 0.0016, y - 0.023, 0], [x + l + 0.0016, y + 0.023, 0], [x + l - 0.0016, y + 0.023, 0]], [[0, 1, 2, 3]], () => [0, 0, d]);
  }
}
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
{ const g = 'st_boat_hull', h = 'st_boat_house'; // a moored wooden fishing boat, 8 m along x, bow at +x, slip on its +z side. Deck at 1.75, wheelhouse roof at 3.95
  pivot(h, 1, 0, 0); // the wheelhouse with its mast and the working deck's gear: its prop stands a metre forward
  // stations: [x at the rail, half width at the rail, half width at the water, rail height, how far the stem rakes back]
  const st = [[-4, 1.12, 0.94, 2.06, 0], [-3, 1.22, 1.06, 2.03, 0], [-1.8, 1.28, 1.13, 2.03, 0], [-0.5, 1.3, 1.13, 2.06, 0], [0.8, 1.26, 1.03, 2.12, 0], [1.8, 1.12, 0.82, 2.2, 0.06], [2.6, 0.89, 0.54, 2.29, 0.16], [3.2, 0.62, 0.3, 2.37, 0.32], [3.65, 0.34, 0.12, 2.43, 0.5], [3.96, 0.05, 0.03, 2.48, 0.72]];
  /** the skin at station i, height t (0 water, 1 rail), pushed `out` */
  const at = (i, t, s, out = 0) => { const [x, w, b, top, k] = st[i]; return [x - k * (1 - t), top * t, s * (b + (w - b) * t ** 0.75 + out)]; };
  const width = (x) => { const i = Math.max(1, st.findIndex((q) => q[0] >= x)), [a, b] = [st[i - 1], st[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  const skin = (mat, t0, t1, o0, o1, s) => sheet(g, mat, st.flatMap((_, i) => [at(i, t0, s, o0), at(i, t1, s, o1)]), range(st.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([x]) => [x > 2 ? 0.6 : 0, t0 === t1 ? -1 : 0, s]);
  const inner = [...st.slice(0, 8), [3.5, 0.44, 0, 2.4]]; // the deck and the inside of the bulwark stop short of the stem
  /** a rail through points, `w` across the boat and `t` high */
  const strip = (mat, pts, w, t) => loft(g, mat, pts.map(([x, y, z]) => [[x, y - t / 2, z - w / 2], [x, y - t / 2, z + w / 2], [x, y + t / 2, z + w / 2], [x, y + t / 2, z - w / 2]]));
  /** a flat patch */
  const patch = (grp, mat, pts, dir) => sheet(grp, mat, pts, [range(pts.length)], () => dir);
  const strakes = [0.2, 0.34, 0.47, 0.6, 0.72, 0.84, 1];
  for (const s of [-1, 1]) {
    skin('paint_lo', 0, 1, -0.012, -0.012, s); // behind the planks, so no light shows between them
    skin('red_lo', 0, 0.15, 0, 0, s); skin('white', 0.15, 0.2, 0.012, 0.012, s);
    // clinker planks: each laps over the one below, with its edge in shadow
    for (const k of range(6)) { const top = k === 5; skin(top ? 'paint_trim' : 'paint', strakes[k] + 0.012, strakes[k + 1], 0.045, 0.004, s); skin('paint_lo', strakes[k], strakes[k] + 0.012, 0, 0.045, s); }
    // inside of the bulwark, its ribs, the cap rail and the rubbing rails
    sheet(g, 'cream', inner.flatMap(([x, w, , y]) => [[x, 1.72, s * (w - 0.17)], [x, y, s * (w - 0.07)]]), range(inner.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 0, -s]);
    for (const x of [-3.4, -2.6, -1.8, -1, 2.45]) box(g, 'slat', 0.07, 0.3, 0.05, x, 1.89, s * (width(x) - 0.12));
    strip('slat_hi', st.map(([x, w, , y]) => [x, y + 0.025, s * Math.max(0.02, w - 0.03)]), 0.17, 0.06);
    strip('slat', st.map((_, i) => at(i, 0.835, s, i === 9 ? 0.02 : 0.045)), 0.08, 0.07);
    for (const x of [-3.3, -2, -0.8]) box(g, 'ink', 0.22, 0.07, 0.07, x, 1.86, s * (width(x) + 0.012)); // scuppers
    // old tyres on ropes for fenders, open in the middle
    for (const x of [-3, -1.1, 0.9]) {
      const z = s * (width(x) + 0.03), y = 1.05;
      turned(g, 'rubber', 'z', [x, y, z], [[0, 0.2], [s * 0.03, 0.27], [s * 0.13, 0.27], [s * 0.16, 0.2]], 9); turned(g, 'ink', 'z', [x, y, z + s * 0.16], [[0, 0.13], [s * 0.004, 0.13]], 7);
      rod(g, 'rope', [x, y + 0.24, z + s * 0.08], [x, 2.09, s * (width(x) + 0.03)], 0.035);
    }
    // pulpit rail round the bow
    const rail = [[1.75, 0.86], [2.5, 0.68], [3.1, 0.46], [3.6, 0.2]].map(([x, d]) => [x, 2.86 + (x - 1.75) * 0.07, s * (width(x) - 0.08), d]);
    path(g, 'metal_chrome', [...rail.map((p) => p.slice(0, 3)), [3.85, 3.02, 0]], 0.04);
    for (const [x, y, z] of rail) rod(g, 'metal_chrome', [x, y, z], [x, 2.2 + (x - 1.75) * 0.11, z], 0.035);
    // cleats
    for (const x of [-3.7, 2.95]) { const [y, z] = [x > 0 ? 2.4 : 2.1, s * (width(x) - 0.04)]; box(g, 'metal_steel', 0.08, 0.07, 0.05, x, y, z); box(g, 'metal_steel', 0.26, 0.04, 0.05, x, y + 0.05, z); }
  }
  rod(g, 'slat', [3.26, 0, 0], [4, 2.52, 0], 0.09, 0.1); // the stem
  for (const s of [-1, 1]) path(g, 'slat', [0.1, 0.4, 0.6, 0.8, 1].map((t) => { const [x, y, z] = at(0, t, s, 0.012); return [x - 0.005, y, z]; }), 0.085, 0.075, [0, 0, 1]); // corner posts close the ends of the planks
  // transom: planked, with a name board, exhaust, ladder and rudder
  const tr = (t0, t1, mat, out) => sheet(g, mat, [at(0, t0, -1), at(0, t0, 1), at(0, t1, 1), at(0, t1, -1)].map(([x, y, z]) => [x - out, y, z]), [[0, 1, 2, 3]], () => [-1, 0, 0]);
  tr(0, 0.15, 'red_lo', 0); tr(0.15, 0.2, 'white', 0.01); tr(0.2, 0.84, 'paint', 0.01); tr(0.84, 1, 'paint_trim', 0.015);
  for (const t of strakes.slice(1, 6)) box(g, 'paint_lo', 0.02, 0.018, 2 * (0.94 + 0.18 * t ** 0.75) - 0.02, -4.012, 2.06 * t, 0);
  box(g, 'slat_hi', 0.07, 0.07, 2.36, -4.02, 2.085, 0); sheet(g, 'cream', [[-3.97, 1.72, -1.05], [-3.97, 1.72, 1.05], [-3.97, 2.06, 1.07], [-3.97, 2.06, -1.07]], [[0, 1, 2, 3]], () => [1, 0, 0]);
  box(g, 'slat', 0.035, 0.27, 1.2, -4.03, 1.5, 0);
  const LETTERS = { O: [7, 5, 5, 5, 7], S: [7, 4, 7, 1, 7], P: [7, 5, 7, 4, 4], R: [7, 5, 6, 5, 5], E: [7, 4, 6, 4, 7], Y: [5, 5, 7, 2, 2] };
  [...'OSPREY'].forEach((ch, n) => LETTERS[ch].forEach((row, r) => { for (let c = 0; c < 3; c++) { let len = 0; while (c + len < 3 && row & (4 >> (c + len))) len++; if (!len) continue; const z = -0.5 + n * 0.175 + 0.036 * c, y = 1.585 - r * 0.034; patch(g, 'bloom_b', [[-4.052, y, z], [-4.052, y - 0.034, z], [-4.052, y - 0.034, z + 0.036 * len], [-4.052, y, z + 0.036 * len]], [-1, 0, 0]); c += len; } }));
  box(g, 'slat', 0.16, 0.95, 0.06, -4.1, 0.42, 0); for (const y of [0.25, 0.7]) box(g, 'metal_steel', 0.24, 0.05, 0.09, -4.07, y, 0);
  turned(g, 'iron', 'x', [-4.01, 0.6, -0.6], [[0, 0.08], [-0.09, 0.08], [-0.09, 0.055], [-0.02, 0.055]], 6);
  for (const z of [0.52, 0.8]) rod(g, 'metal_steel', [-4.06, 0.12, z], [-4.06, 1.3, z], 0.03); for (const y of [0.2, 0.5, 0.8, 1.1]) rod(g, 'metal_steel', [-4.06, y, 0.52], [-4.06, y, 0.8], 0.035, 0.035, [0, 1, 0]);
  // deck boards along the boat, cut to its shape
  const edge = (x, w) => w - (x > 1 ? 0.17 : 0.1);
  for (const k of range(14)) {
    const [z0, z1] = [-1.26 + k * 0.18, -1.26 + (k + 1) * 0.18 - 0.012], q = inner.flatMap(([x, w]) => { const e = edge(x, w), c = (z) => Math.max(-e, Math.min(e, z)); return [[x, 1.752, c(z0)], [x, 1.752, c(z1)]]; });
    sheet(g, ['wood', 'slat_hi', 'wood'][(k * 2) % 3], q, range(inner.length - 1).filter((i) => [i, i + 1].some((j) => q[2 * j + 1][2] - q[2 * j][2] > 0.005)).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]);
  }
  sheet(g, 'slat', inner.flatMap(([x, w]) => [[x, 1.742, -edge(x, w)], [x, 1.742, edge(x, w)]]), range(inner.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]);
  // wheelhouse: tongued boards below, windows all round, a raked front and a door aft
  const F = (y) => 2.14 - Math.max(0, y - 2.6) * 0.2, W = 0.8;
  loft(h, 'cream', [-W, W].map((z) => [[-0.1, 1.75], [-0.1, 3.82], [F(3.82), 3.82], [F(2.6), 2.6], [2.14, 1.75]].map(([x, y]) => [x, y, z])));
  const pane = (pts, dir, lift) => { sheet(h, 'gloss_glass', pts.map((p) => p.map((c, i) => c + dir[i] * lift)), [range(pts.length)], () => dir); pts.forEach((p, i) => rod(h, 'slat', p.map((c, j) => c + dir[j] * 0.012), pts[(i + 1) % pts.length].map((c, j) => c + dir[j] * 0.012), 0.055, 0.045, dir)); };
  for (const s of [-1, 1]) {
    pane([[0.08, 2.74, s * W], [0.9, 2.74, s * W], [0.9, 3.56, s * W], [0.08, 3.56, s * W]], [0, 0, s], 0.012);
    pane([[1.04, 2.74, s * W], [F(2.74) - 0.12, 2.74, s * W], [F(3.56) - 0.12, 3.56, s * W], [1.04, 3.56, s * W]], [0, 0, s], 0.012);
    for (const i of range(10)) { const x = 0.1 + i * 0.21; patch(h, 'paint_lo', [[x, 1.8, s * (W + 0.006)], [x + 0.016, 1.8, s * (W + 0.006)], [x + 0.016, 2.6, s * (W + 0.006)], [x, 2.6, s * (W + 0.006)]], [0, 0, s]); } box(h, 'paint', 2.26, 0.09, 0.03, 1.02, 2.63, s * (W + 0.01)); box(h, 'slat', 2.28, 0.07, 0.04, 1.02, 1.79, s * (W + 0.012));
    pane([[F(2.76), 2.76, s * 0.05], [F(2.76), 2.76, s * 0.7], [F(3.56), 3.56, s * 0.7], [F(3.56), 3.56, s * 0.05]], [0.98, 0.196, 0], 0.012);
    box(h, s > 0 ? 'bloom_a' : 'green', 0.16, 0.1, 0.06, 1.55, 4.02, s * 0.86); box(h, 'ink', 0.2, 0.16, 0.02, 1.55, 4.03, s * 0.82);
  }
  box(h, 'paint', 0.03, 0.09, 1.62, 2.15, 2.63, 0); rod(h, 'iron', [F(3.5) + 0.03, 3.54, -0.3], [F(3.0) + 0.04, 3.0, -0.45], 0.02);
  box(h, 'slat', 0.05, 1.72, 0.66, -0.125, 2.64, -0.3); box(h, 'gloss_glass', 0.02, 0.5, 0.42, -0.155, 3.12, -0.3); for (const y of [2.05, 2.5]) box(h, 'slat_hi', 0.02, 0.34, 0.46, -0.155, y, -0.3); box(h, 'metal_mark', 0.05, 0.04, 0.12, -0.17, 2.68, -0.08);
  pane([[-0.1, 2.8, 0.16], [-0.1, 2.8, 0.66], [-0.1, 3.5, 0.66], [-0.1, 3.5, 0.16]], [-1, 0, 0], 0.012);
  loft(h, 'paint', [-0.42, 2.12].map((x) => [[-0.96, 3.8], [-0.96, 3.88], [-0.5, 3.95], [0, 3.97], [0.5, 3.95], [0.96, 3.88], [0.96, 3.8]].map(([z, y]) => [x, y, z])));
  for (const s of [-1, 1]) box(h, 'slat_hi', 2.56, 0.05, 0.04, 0.85, 3.83, s * 0.97); for (const x of [-0.43, 2.13]) box(h, 'slat_hi', 0.04, 0.05, 1.96, x, 3.83, 0);
  // on the roof: mast with lights, radar, aerial, searchlight, horn; the stovepipe behind
  rod(h, 'slat_hi', [0.35, 3.9, 0], [0.3, 5.7, 0], 0.085); rod(h, 'slat_hi', [0.32, 5.1, -0.55], [0.32, 5.1, 0.55], 0.055, 0.055, [0, 1, 0]); turned(h, 'glow_lens', 'y', [0.3, 5.7, 0], [[0, 0.06], [0.1, 0.06], [0.13, 0.03]], 6); turned(h, 'glow_lens', 'x', [0.38, 4.75, 0], [[0, 0.07], [0.07, 0.06]], 6);
  for (const s of [-1, 1]) { rod(h, 'iron', [0.32, 5.12, s * 0.52], [0.9, 3.95, s * 0.8], 0.014); rod(h, 'iron', [0.31, 5.55, 0], [-3.7, 2.1, s * 1.0], 0.014); }
  rod(h, 'iron', [0.31, 5.5, 0], [3.8, 3.0, 0], 0.014);
  box(h, 'white', 0.3, 0.16, 0.3, 1.05, 4.04, 0); box(h, 'white', 0.13, 0.11, 1.15, 1.05, 4.2, 0); rod(h, 'white', [0.0, 3.9, -0.7], [-0.1, 5.5, -0.75], 0.022);
  rod(h, 'iron', [1.8, 3.92, 0.45], [1.8, 4.06, 0.45], 0.05); turned(h, 'metal_chrome', 'x', [1.7, 4.15, 0.45], [[0, 0.06], [0.04, 0.12], [0.2, 0.13]], 8); turned(h, 'glow_lens', 'x', [1.9, 4.15, 0.45], [[0, 0.11], [0.015, 0.09]], 8); turned(h, 'metal_mark', 'x', [1.65, 4.02, -0.4], [[0, 0.03], [0.22, 0.04], [0.34, 0.09]], 6);
  // life ring on the slip side, coiled rope and an oilskin hook on the after wall
  { const c = [1.02, 2.2, W + 0.05]; for (const i of range(8)) { const p = (j) => [c[0] + Math.cos(j * TAU / 8) * 0.25, c[1] + Math.sin(j * TAU / 8) * 0.25, c[2]]; rod(h, i % 2 ? 'float' : 'white', p(i), p(i + 1.12), 0.1, 0.07, [0, 0, 1]); } }
  path(h, 'rope', range(9).map((i) => [-0.16, 2.42 + Math.sin(i * TAU / 8) * 0.19, 0.42 + Math.cos(i * TAU / 8) * 0.14]), 0.075, 0.05, [1, 0, 0]);
  // foredeck: hatch, anchor and bitts
  box(g, 'slat', 0.62, 0.16, 0.66, 2.62, 1.83, 0); box(g, 'cream', 0.54, 0.05, 0.58, 2.62, 1.93, 0); box(g, 'metal_steel', 0.05, 0.04, 0.16, 2.4, 1.97, 0);
  rod(g, 'slat', [3.2, 1.75, 0], [3.2, 2.5, 0], 0.12); rod(g, 'slat', [3.2, 2.36, -0.17], [3.2, 2.36, 0.17], 0.07, 0.07, [0, 1, 0]); rod(g, 'metal_dark', [3.1, 2.52, 0.12], [3.95, 2.6, 0.1], 0.05); path(g, 'metal_dark', [[3.76, 2.64, 0.33], [3.98, 2.61, 0.1], [3.76, 2.64, -0.13]], 0.05);
  // net drum across the stern, wound with net, floats along its edge
  for (const s of [-1, 1]) { path(h, 'metal_hyd', [[-3.62, 1.75, s * 0.78], [-3.2, 2.36, s * 0.78], [-2.78, 1.75, s * 0.78]], 0.08, 0.08); turned(h, 'metal_hyd', 'z', [-3.2, 2.36, s * 0.68], [[0, 0.44], [s * 0.04, 0.44]], 12); turned(h, 'metal_dark', 'z', [-3.2, 2.36, s * 0.73], [[0, 0.1], [s * 0.13, 0.1]], 6); }
  turned(h, 'net', 'z', [-3.2, 2.36, -0.67], [[0, 0.3], [0.14, 0.37], [0.3, 0.33], [0.47, 0.39], [0.66, 0.35], [0.85, 0.4], [1.02, 0.34], [1.18, 0.37], [1.34, 0.3]], 10);
  for (const i of range(7)) turned(h, 'float', 'z', [-3.2 + Math.cos(0.6 + i * 0.16) * 0.41, 2.36 + Math.sin(0.6 + i * 0.16) * 0.41, -0.58 + i * 0.17], [[0, 0.03], [0.05, 0.06], [0.1, 0.03]], 5);
  for (const i of range(4)) turned(h, 'reed_lo', 'z', [-3.2, 2.36, -0.47 + i * 0.3], [[0, 0.385], [0.02, 0.385]], 10);
  // engine box, fish crates and lobster pots on the working deck
  box(h, 'slat', 1.0, 0.42, 0.8, -1.15, 1.96, -0.52); box(h, 'cream', 1.08, 0.05, 0.88, -1.15, 2.19, -0.52); for (const x of [-1.45, -0.85]) box(h, 'metal_steel', 0.12, 0.02, 0.05, x, 2.22, -0.12); for (const i of range(3)) box(h, 'ink', 0.09, 0.2, 0.012, -1.4 + i * 0.22, 1.97, -0.115);
  for (const [y, mat, a] of [[1.76, 'blue', 0], [2.02, 'bloom_b', 0.05]]) { for (const s of [-1, 1]) { box(h, mat, 0.72, 0.24, 0.03, -2.12 + a, y + 0.12, -0.62 + s * 0.22); box(h, mat, 0.03, 0.24, 0.44, -2.12 + a + s * 0.345, y + 0.12, -0.62); } box(h, mat, 0.7, 0.03, 0.42, -2.12 + a, y + 0.02, -0.62); }
  for (const [i, x] of [-2.3, -2.12, -1.95, -1.82].entries()) { const z = -0.72 + (i % 2) * 0.17; turned(h, 'metal_steel', 'x', [x - 0.16, 2.2, z], [[0, 0.01], [0.08, 0.05], [0.2, 0.045], [0.28, 0.015], [0.34, 0.05]], 4, 0.7); }
  for (const [x, y, z] of [[-0.62, 1.76, 0.62], [-1.5, 1.76, 0.62], [-1.05, 2.18, 0.62]]) {
    const hoop = (dx) => [[-0.25, 0], [-0.25, 0.22], [-0.15, 0.38], [0.15, 0.38], [0.25, 0.22], [0.25, 0]].map(([dz, dy]) => [x + dx, y + dy + 0.02, z + dz]);
    box(h, 'slat', 0.8, 0.035, 0.52, x, y + 0.02, z); for (const dx of [-0.38, 0.38]) path(h, 'wood', hoop(dx), 0.04, 0.04, [1, 0, 0]); for (const j of [1, 2, 3, 4]) rod(h, 'wood', hoop(-0.4)[j], hoop(0.4)[j], 0.04, 0.025);
    loft(h, 'net', [-0.33, 0.33].map((dx) => hoop(dx).map(([p, q, r]) => [p, y + 0.04 + (q - y - 0.02) * 0.82, z + (r - z) * 0.84])));
  }
  for (const [x, z, a] of [[-0.3, 0.98, 'float'], [-0.3, -1.0, 'bloom_b']]) { turned(h, a, 'y', [x, 2.12, z * 0.98], [[0, 0.05], [0.07, 0.11], [0.2, 0.11]], 6); turned(h, 'white', 'y', [x, 2.32, z * 0.98], [[0, 0.11], [0.1, 0.11], [0.17, 0.04]], 6); rod(h, 'slat', [x, 2.45, z * 0.98], [x, 2.75, z * 0.98], 0.03); }
  // mooring lines to the slip: a bollard-high loop at its end and a cleat on its edge
  const line = (a, b, sag) => path(g, 'rope', range(5).map((i) => { const t = i / 4; return a.map((c, j) => c + (b[j] - c) * t - (j === 1 ? sag * 4 * t * (1 - t) : 0)); }), 0.045);
  line([2.95, 2.46, 0.72], [3.7, 2.2, 2.12], 0.16); line([-3.7, 2.16, 1.12], [-3.2, 2.2, 2.12], 0.12);
  for (const x of [-3.2, 3.7]) { box(g, 'iron', 0.2, 0.03, 0.12, x, 2.165, 2.12); box(g, 'iron', 0.07, 0.08, 0.06, x, 2.2, 2.12); box(g, 'iron', 0.3, 0.05, 0.06, x, 2.25, 2.12); }
}
seed = 1109299028; // the wear below was drawn from here on
{ const g = 'st_boat_door'; // a braced sliding door 1 x 1, thin along z; stretched to its opening
  box(g, 'paint_lo', 1, 1, 0.5, 0, 0.5, 0);
  for (const s of [-1, 1]) { for (const i of range(9)) box(g, 'paint', 0.1, 0.9, 0.3, -0.445 + i * 0.111, 0.5, s * 0.3); for (const y of [0.04, 0.5, 0.96]) box(g, 'paint_trim', 1, 0.05, 0.4, 0, y, s * 0.4); for (const x of [-0.488, 0, 0.488]) box(g, 'paint_trim', 0.024, 1, 0.4, x, 0.5, s * 0.4); }
}
/* ---------------- the hideout yards' parked van, tyres, drums, boat, barriers, gates and guard booth ---------------- */
// a boxy delivery van, 5.2 x 2.3 x 2.1, nose at +x; the scrapped one stands on blocks with its front wheels gone
for (const [g, wreck] of [['st_van', false], ['st_van_wreck', true]]) {
  const zAt = (y) => 1.03 - Math.max(0, y - 1.25) * 0.08;
  const arch = (x) => [[x + 0.47, 0.42], [x + 0.42, 0.66], [x + 0.22, 0.85], [x - 0.22, 0.85], [x - 0.42, 0.66], [x - 0.47, 0.42]];
  const side = [[-2.52, 0.42], [-2.54, 2.1], [-2.42, 2.2], [1.2, 2.2], [1.36, 2.13], [1.86, 1.4], [2.42, 1.26], [2.52, 1.1], [2.52, 0.42], ...arch(1.66), ...arch(-1.6)];
  loft(g, 'paint', [[-1, 0.05], [-1, 0], [1, 0], [1, 0.05]].map(([s, out], i) => side.map(([x, y]) => [x * (out ? 0.995 : 1), y, s * (zAt(y) + (i % 3 ? -0.05 : 0))])));
  box(g, 'iron', 4.7, 0.3, 1.5, 0, 0.58, 0);
  const on = (mat, pts, lift = 0.008, sides = [-1, 1]) => { for (const s of sides) sheet(g, mat, pts.map(([x, y]) => [x, y, s * (zAt(y) + lift)]), [range(pts.length)], () => [0, 0, s]); };
  const quad = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const [a, b] = wreck ? ['van_a_old', 'van_b_old'] : ['van_a', 'van_b'];
  on(a, quad(-2.5, 0.42, 1.0, 1.36)); on(b, quad(-2.5, 0.42, 1.41, 1.51)); on(a, [[0.56, 1.0], [2.36, 1.0], [2.3, 1.12], [0.56, 1.2]]);
  on('gloss_glass', [[0.62, 1.42], [1.68, 1.42], [1.26, 2.03], [0.62, 2.03]], 0.012, wreck ? [1] : [-1, 1]);
  if (wreck) on('wood', [[0.58, 1.38], [1.72, 1.38], [1.26, 2.07], [0.58, 2.07]], 0.02, [-1]);
  on('metal_gate', quad(-1.05, 1.1, 0.56, 0.63), 0.014);
  for (const x of [0.49, 1.2, -0.55]) on('iron', quad(x - 0.009, x + 0.009, x === 1.2 ? 0.9 : 0.5, x === 1.2 ? 1.38 : 2.08), 0.013);
  for (const s of [-1, 1]) {
    box(g, 'iron', 1.9, 0.04, 0.03, -1.52, 1.68, s * 1.0); box(g, 'metal_chrome', 0.18, 0.04, 0.04, 0.64, 1.28, s * 1.04); box(g, 'metal_chrome', 0.04, 0.16, 0.04, 0.36, 1.2, s * 1.045);
    box(g, 'paint_lo', 3.7, 0.045, 0.05, -0.62, 2.13, s * 0.965); box(g, 'iron', 2.15, 0.07, 0.1, 0.03, 0.42, s * 0.98);
    if (!(wreck && s > 0)) { rod(g, 'iron', [1.62, 1.44, s * 1.0], [1.66, 1.5, s * 1.17], 0.03); box(g, 'iron', 0.07, 0.28, 0.16, 1.68, 1.6, s * 1.13, 0.02); }
    for (const x of [1.66, -1.6]) {
      if (wreck && x > 0) { for (const i of range(2)) box(g, i ? 'concrete' : 'concrete_lo', 0.4, 0.2, 0.22, x + i * 0.03, 0.1 + i * 0.2, s * 0.72); turned(g, 'rust', 'z', [x, 0.5, s * 0.82], [[0, 0.17], [s * 0.05, 0.17], [s * 0.06, 0.06], [s * 0.12, 0.05]], 8); continue; }
      const flat = wreck ? 0.9 : 1, z = s * 0.89 - 0.12;
      turned(g, 'rubber', 'z', [x, 0.37 * flat, z], [[0, 0.32], [0.04, 0.37], [0.2, 0.37], [0.24, 0.32]], 14, flat);
      turned(g, wreck ? 'rust' : 'metal_mark', 'z', [x, 0.37 * flat, z + (s > 0 ? 0.235 : -0.02)], [[0, 0.2], [0.025, 0.17]], 10); turned(g, 'iron', 'z', [x, 0.37 * flat, z + (s > 0 ? 0.255 : -0.04)], [[0, 0.07], [0.025, 0.05]], 8);
    }
    box(g, 'rubber', 0.02, 0.26, 0.26, -2.12, 0.34, s * 0.86);
    // tail lamps, back doors and their windows
    box(g, 'red', 0.03, 0.26, 0.12, -2.54, 0.86, s * 0.92, 0.008); box(g, 'float', 0.032, 0.08, 0.12, -2.54, 1.05, s * 0.92);
    box(g, 'gloss_glass', 0.02, 0.44, 0.6, -2.542, 1.72, s * 0.45); for (const y of [0.7, 1.35, 1.98]) box(g, 'iron', 0.04, 0.09, 0.05, -2.54, y, s * 0.955);
    if (!(wreck && s > 0)) { turned(g, 'metal_chrome', 'x', [2.5, 0.88, s * 0.72], [[0, 0.15], [0.035, 0.14]], 12); turned(g, 'glow_lens', 'x', [2.53, 0.88, s * 0.72], [[0, 0.115], [0.02, 0.09]], 12); }
    else turned(g, 'iron', 'x', [2.5, 0.88, s * 0.72], [[0, 0.13], [0.025, 0.13]], 12);
    box(g, 'float', 0.03, 0.07, 0.2, 2.52, 0.67, s * 0.74);
  }
  box(g, 'iron', 0.012, 1.6, 0.02, -2.545, 1.3, 0); box(g, 'metal_chrome', 0.04, 0.14, 0.05, -2.555, 1.18, 0.08); box(g, 'cream', 0.02, 0.13, 0.34, -2.55, 0.78, -0.35);
  box(g, 'iron', 0.03, 0.25, 1.06, 2.515, 0.88, 0); for (const i of range(4)) box(g, 'metal_chrome', 0.03, 0.02, 1.04, 2.53, 0.79 + i * 0.06, 0);
  box(g, 'metal_dark', 0.14, 0.17, 1.98, 2.57, 0.47, 0, 0.025, wreck ? 0.05 : 0); box(g, 'metal_dark', 0.14, 0.15, 1.98, -2.57, 0.47, 0, 0.025); box(g, 'cream', 0.02, 0.12, 0.34, 2.645, 0.47, 0);
  // the windscreen lies on the raked face, in two panes with a rubber bar between
  const w = (t, z, l) => [1.36 + 0.5 * t + 0.83 * l, 2.13 - 0.73 * t + 0.56 * l, z];
  for (const [z0, z1] of [[-0.86, -0.02], [0.02, 0.86]]) sheet(g, 'gloss_glass', [w(0.1, z0, 0.012), w(0.93, z0 * 1.03, 0.012), w(0.93, z1 * 1.03, 0.012), w(0.1, z1, 0.012)], [[0, 1, 2, 3]], () => [1, 0.5, 0]);
  if (wreck) for (const [t, z] of [[0.3, 0.7], [0.8, 0.62], [0.55, 0.12], [0.15, 0.35]]) rod(g, 'white', w(0.5, 0.42, 0.018), w(t, z, 0.018), 0.012, 0.006);
  for (const z of [-0.5, 0.3]) rod(g, 'iron', w(0.97, z, 0.03), w(0.45, z + 0.3, 0.03), 0.02, 0.015);
  for (const x of [-1.6, -0.3]) { box(g, 'paint_lo', 0.46, 0.05, 0.46, x, 2.22, 0, 0.012); box(g, 'iron', 0.36, 0.03, 0.36, x, 2.255, 0); }
  if (wreck) {
    on('rust', [[-2.45, 0.5], [-2.14, 0.5], [-2.0, 0.72], [-2.2, 0.98], [-2.45, 0.86]], 0.012); on('rust', [[0.7, 0.5], [1.14, 0.5], [1.2, 0.74], [1.0, 0.8], [0.8, 0.68]], 0.012);
    on('rust', [[-1.3, 1.75], [-0.9, 1.7], [-0.75, 1.95], [-1.1, 2.06]], 0.01, [1]); on('paint_lo', [[-2.3, 1.7], [-1.5, 1.72], [-1.45, 2.02], [-2.25, 2.0]], 0.01, [-1]);
    sheet(g, 'rust', [[1.95, 1.394, -0.8], [2.35, 1.294, -0.7], [2.32, 1.302, -0.1], [2.0, 1.382, -0.25]], [[0, 1, 2, 3]], () => [0, 1, 0]);
  }
}
/** A tyre lying at y (or leaning by `lean` radians), hollow, with worn tread blocks and a paler sidewall */
function tyre(g, x, y, z, turn = 0, lean = 0) {
  const seg = 14, sec = [[0.27, 0.05], [0.3, 0.02], [0.45, 0], [0.52, 0.06], [0.52, 0.24], [0.45, 0.3], [0.3, 0.28], [0.27, 0.25]], n = sec.length;
  const c = Math.cos(lean), s = Math.sin(lean);
  const at = (i, [r, h]) => { const q = turn + (i / seg) * TAU, k = r > 0.5 && i % 2 ? r - 0.022 : r, u = Math.cos(q) * k, v = Math.sin(q) * k; return [x + u * c - (h - 0.15) * s, y + 0.15 + u * s + (h - 0.15) * c, z + v]; };
  const mid = (i) => at(i + 0.5, [0.4, 0.15]);
  for (const i of range(seg)) range(n).forEach((j) => {
    const a = sec[j], b = sec[(j + 1) % n], m = mid(i);
    const slot = j === 3 ? 'rubber' : j === 1 || j === 5 ? 'rubber_hi' : 'rubber';
    (tyre.parts[slot] ??= { v: [], f: [], m: [] }); const o = tyre.parts[slot], k = o.v.length;
    o.v.push(at(i, a), at(i + 1, a), at(i + 1, b), at(i, b)); o.f.push([k, k + 1, k + 2, k + 3]); o.m.push(m);
  });
  for (const [slot, o] of Object.entries(tyre.parts)) sheet(g, slot, o.v, o.f, (p) => sub(p, o.m.reduce((t, m) => (Math.hypot(...sub(p, m)) < Math.hypot(...sub(p, t)) ? m : t))));
  tyre.parts = {};
}
tyre.parts = {};
{ const g = 'st_tyres'; // 2 x 1.1 x 2: a stack of three, a pair, and one on its own, with an old rim left in the pair
  tyre(g, -0.5, 0, -0.5, 0.1); tyre(g, -0.47, 0.31, -0.53, 0.5); tyre(g, -0.52, 0.62, -0.48, 0.9);
  tyre(g, 0.5, 0, 0.4, 0.3); tyre(g, 0.46, 0.31, 0.43, 0.7); tyre(g, -0.4, 0, 0.55, 0.2);
  tyre(g, 0.18, 0.33, -0.5, 0, 1.22);
  turned(g, 'rust', 'y', [0.46, 0.36, 0.43], [[0, 0.27], [0.2, 0.27], [0.2, 0.24], [0.12, 0.2], [0.14, 0.05]], 10); turned(g, 'metal_steel', 'y', [0.46, 0.49, 0.43], [[0, 0.07], [0.04, 0.05]], 8);
}
{ const g = 'st_drum_four'; // four 55-gallon drums on a pallet, 1.6 x 1 x 1.6; painted in the yard's own colour
  pallet(g, 1.56, 1.56);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([p, q], k) => {
    const x = p * 0.36, z = q * 0.36, y = 0.133;
    turned(g, k === 2 ? 'metal_drum_lo' : 'metal_drum', 'y', [x, y, z], [[0.01, 0.305], [0.27, 0.305], [0.29, 0.322], [0.32, 0.305], [0.55, 0.305], [0.58, 0.322], [0.61, 0.305], [0.84, 0.305]], 12);
    turned(g, 'metal_drum_lo', 'y', [x, y + 0.825, z], [[0, 0.32], [0.035, 0.32], [0.035, 0.29], [0.015, 0.28]], 12);
    turned(g, 'metal_steel', 'y', [x + 0.16, y + 0.84, z + 0.06], [[0, 0.042], [0.024, 0.036]], 6); turned(g, 'metal_steel', 'y', [x - 0.17, y + 0.84, z - 0.05], [[0, 0.026], [0.02, 0.02]], 6);
    if (k % 2) turned(g, 'metal_gate', 'y', [x, y + 0.66, z], [[0, 0.309], [0.1, 0.309]], 12);
    else { box(g, 'yellow', 0.18, 0.18, 0.012, x, y + 0.44, z + q * 0.303); box(g, 'ink', 0.11, 0.03, 0.012, x, y + 0.47, z + q * 0.306); box(g, 'ink', 0.13, 0.02, 0.012, x, y + 0.41, z + q * 0.306); }
  });
  box(g, 'rust', 0.2, 0.012, 0.16, 0.32, 0.972, -0.42); for (const s of [-1, 1]) { box(g, 'rope', 0.72, 0.03, 0.012, 0, 0.34, s * 0.672); box(g, 'rope', 0.012, 0.03, 0.72, s * 0.672, 0.34, 0); for (const t of [-1, 1]) path(g, 'rope', range(4).map((i) => { const a = (i / 3) * TAU / 4; return [t * (0.36 + Math.sin(a) * 0.316), 0.34, s * (0.36 + Math.cos(a) * 0.316)]; }), 0.03, 0.012, [0, 1, 0]); }
}
{ const g = 'st_boat_trailer'; // a runabout on its road trailer, 6.4 x 1.2 x 2.4 along x, bow and drawbar at +x
  // stations: x, half width, keel, chine, sheer, cockpit floor (the sheer again where it is decked over)
  const st = [[-2.7, 0.99, 0.5, 0.68, 1.12, 1.12], [-2.45, 1.02, 0.5, 0.68, 1.12, 1.12], [-2.45, 1.02, 0.5, 0.68, 1.12, 0.74], [0.2, 1.04, 0.5, 0.71, 1.14, 0.74], [0.2, 1.04, 0.5, 0.71, 1.14, 1.14], [1.1, 0.84, 0.56, 0.8, 1.18, 1.18], [1.8, 0.47, 0.72, 0.94, 1.22, 1.22], [2.3, 0.04, 1.02, 1.1, 1.26, 1.26]];
  loft(g, 'boat', st.map(([x, w, k, c, y, f]) => { const n = Math.max(0.02, w - 0.17); return [[x, y, -w], [x, c, -w * 0.86], [x, k, 0], [x, c, w * 0.86], [x, y, w], [x, y, n], [x, f, n], [x, f, -n], [x, y, -n]]; }));
  const hull = st.filter((q, i) => i !== 2 && i !== 4), strip = range(5).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]);
  for (const s of [-1, 1]) {
    const up = (t, l) => ([x, w, , c, y]) => [x, c + (y - c) * t, s * (w * (0.86 + 0.14 * t) + l)];
    sheet(g, 'paint_trim', hull.flatMap((q) => [up(0.5, 0.01)(q), up(0.8, 0.01)(q)]), strip, () => [0, 0, s]);
    sheet(g, 'blue_lo', hull.flatMap(([x, w, k, c]) => [[x, k - 0.008, 0], [x, c - 0.004, s * (w * 0.86 + 0.006)]]), strip, () => [0, -1, s * 0.3]);
    path(g, 'metal_chrome', hull.map(([x, w, , , y]) => [x, y, s * (w + 0.008)]), 0.05, 0.03, [0, 1, 0]);
    for (const x of [1.0, 1.75]) rod(g, 'metal_chrome', [x, 1.18, s * (x < 1.5 ? 0.74 : 0.38)], [x + 0.05, 1.4, s * (x < 1.5 ? 0.7 : 0.35)], 0.025);
    path(g, 'metal_chrome', [[1.05, 1.4, s * 0.7], [1.8, 1.42, s * 0.35], [2.2, 1.42, 0]], 0.028, 0.028);
    // seats, the raked screen and its frame
    box(g, 'paint_trim', 0.5, 0.2, 0.52, -0.75, 0.86, s * 0.42, 0.03); box(g, 'white', 0.12, 0.42, 0.52, -1.0, 1.06, s * 0.42, 0.03);
    sheet(g, 'gloss_glass', [[0.42, 1.16, 0], [0.3, 1.16, s * 0.86], [0.02, 1.48, s * 0.78], [0.14, 1.48, 0]], [[0, 1, 2, 3]], () => [1, 0.4, 0]); sheet(g, 'gloss_glass', [[0.42, 1.16, 0], [0.3, 1.16, s * 0.86], [0.02, 1.48, s * 0.78], [0.14, 1.48, 0]], [[0, 1, 2, 3]], () => [-1, -0.4, 0]);
    rod(g, 'metal_chrome', [0.14, 1.49, 0], [0.02, 1.49, s * 0.78], 0.03); rod(g, 'metal_chrome', [0.3, 1.15, s * 0.86], [0.02, 1.49, s * 0.78], 0.03);
    // the trailer: galvanised rails, bunks, wheels under mudguards, lamps
    box(g, 'metal_steel', 4.7, 0.11, 0.08, -0.62, 0.36, s * 0.6); rod(g, 'metal_steel', [1.7, 0.36, s * 0.6], [2.75, 0.38, 0], 0.08, 0.11);
    box(g, 'wood', 3.6, 0.09, 0.12, -0.8, 0.54, s * 0.48, 0, s * -0.35); box(g, 'metal_gate', 2.5, 0.05, 0.012, -1.4, 0.36, s * 0.647);
    for (const x of [-0.95, -0.2]) { turned(g, 'rubber', 'z', [x, 0.32, s * 1.08 - 0.1], [[0, 0.27], [0.03, 0.32], [0.17, 0.32], [0.2, 0.27]], 12); turned(g, 'metal_mark', 'z', [x, 0.32, s * 1.08 + (s > 0 ? 0.095 : -0.12)], [[0, 0.17], [0.025, 0.14]], 8); }
    path(g, 'metal_steel', [[-1.36, 0.48, s * 1.1], [-1.2, 0.68, s * 1.1], [0.05, 0.68, s * 1.1], [0.21, 0.48, s * 1.1]], 0.22, 0.025, [0, 0, 1]);
    box(g, 'red', 0.03, 0.1, 0.24, -3.02, 0.42, s * 0.82); box(g, 'float', 0.032, 0.1, 0.08, -3.02, 0.42, s * 0.64);
    box(g, 'metal_chrome', 0.14, 0.03, 0.03, -2.3, 1.15, s * 0.9);
  }
  sheet(g, 'slat_hi', [[-2.44, 0.748, -0.84], [0.19, 0.748, -0.86], [0.19, 0.748, 0.86], [-2.44, 0.748, 0.84]], [[0, 1, 2, 3]], () => [0, 1, 0]); for (const z of [-0.42, 0, 0.42]) box(g, 'slat', 2.6, 0.006, 0.02, -1.13, 0.751, z);
  box(g, 'metal_dark', 0.04, 0.16, 1.9, -2.99, 0.42, 0); box(g, 'cream', 0.02, 0.1, 0.36, -3.02, 0.42, 0);
  for (const x of [-2.6, -1.4, 0.2, 1.4]) box(g, 'metal_steel', 0.08, 0.08, 1.2, x, 0.35, 0); rod(g, 'metal_dark', [-0.58, 0.32, -1.0], [-0.58, 0.32, 1.0], 0.07);
  box(g, 'metal_steel', 1.0, 0.1, 0.1, 2.65, 0.4, 0); box(g, 'metal_dark', 0.2, 0.12, 0.13, 3.08, 0.42, 0, 0.02); turned(g, 'metal_dark', 'y', [2.8, 0, 0.13], [[0, 0.08], [0.05, 0.08], [0.06, 0.028], [0.7, 0.028]], 8);
  rod(g, 'metal_steel', [2.5, 0.42, 0], [2.42, 1.08, 0], 0.08); turned(g, 'rubber', 'z', [2.37, 1.02, -0.07], [[0, 0.06], [0.14, 0.06]], 8); turned(g, 'metal_gate', 'z', [2.52, 0.8, -0.08], [[0, 0.09], [0.16, 0.09]], 8);
  // two webbing straps hold her down; the outboard is tilted clear of the road
  for (const x of [-1.7, 0.85]) { const [w, y] = x < 0 ? [1.03, 1.14] : [0.9, 1.17]; path(g, 'float', [[x, 0.4, -0.66], [x, 0.72, -w * 0.9], [x, y, -w - 0.02], [x, y + 0.02, -w + 0.05], [x, y + 0.02, w - 0.05], [x, y, w + 0.02], [x, 0.72, w * 0.9], [x, 0.4, 0.66]], 0.06, 0.012, [1, 0, 0]); }
  loft(g, 'boat', [[1.0, 0.16, 0.13], [1.12, 0.21, 0.17], [1.32, 0.2, 0.16], [1.42, 0.12, 0.1]].map(([y, a, b]) => [[-2.93 - a, y, -b], [-2.93 + a, y, -b], [-2.93 + a, y, b], [-2.93 - a, y, b]])); box(g, 'paint_trim', 0.424, 0.05, 0.345, -2.93, 1.19, 0);
  rod(g, 'metal_dark', [-2.88, 1.02, 0], [-3.02, 0.6, 0], 0.1, 0.16); box(g, 'metal_dark', 0.12, 0.3, 0.2, -2.74, 0.98, 0);
}
{ const g = 'st_barrier'; // a cast road barrier, 1.9 x 0.9 x 0.6 along x
  const out = [[-0.3, 0], [0.3, 0], [0.3, 0.09], [0.16, 0.3], [0.125, 0.87], [0.09, 0.9], [-0.09, 0.9], [-0.125, 0.87], [-0.16, 0.3], [-0.3, 0.09]];
  loft(g, 'concrete_hi', [[-0.95, 0.94], [-0.91, 1], [0.91, 1], [0.95, 0.94]].map(([x, k]) => out.map(([z, y]) => [x, y * (k < 1 ? 0.98 : 1), z * k])));
  const face = (y) => (y < 0.3 ? 0.3 - ((y - 0.09) / 0.21) * 0.14 : 0.16 - ((y - 0.3) / 0.57) * 0.035);
  for (const s of [-1, 1]) {
    const on = (mat, pts, l) => sheet(g, mat, pts.map(([x, y]) => [x, y, s * (face(y) + l)]), [range(pts.length)], () => [0, 0, s]);
    sheet(g, 'concrete_lo', [[-0.9, 0.005, s * 0.303], [0.9, 0.005, s * 0.303], [0.9, 0.088, s * 0.303], [-0.9, 0.088, s * 0.303]], [[0, 1, 2, 3]], () => [0, 0, s]);
    for (const x of [-0.45, 0.45]) { on('iron', [[x - 0.17, 0.092], [x + 0.17, 0.092], [x + 0.13, 0.17], [x - 0.13, 0.17]], 0.006); sheet(g, 'iron', [[x - 0.17, 0.002, s * 0.306], [x + 0.17, 0.002, s * 0.306], [x + 0.17, 0.092, s * 0.306], [x - 0.17, 0.092, s * 0.306]], [[0, 1, 2, 3]], () => [0, 0, s]); }
    on('metal_gate', [[-0.76, 0.62], [0.76, 0.62], [0.76, 0.74], [-0.76, 0.74]], 0.007); for (const i of range(6)) on('metal_gate_lo', [[-0.7 + i * 0.25, 0.62], [-0.58 + i * 0.25, 0.62], [-0.5 + i * 0.25, 0.74], [-0.62 + i * 0.25, 0.74]], 0.011);
    on('concrete', [[-0.88, 0.32], [-0.3, 0.32], [-0.38, 0.42], [-0.6, 0.38], [-0.84, 0.5]], 0.006); on('concrete_lo', [[0.62, 0.3], [0.7, 0.3], [0.685, 0.6], [0.65, 0.6]], 0.005); on('concrete_lo', [[0.1 * s, 0.78], [0.1 * s + 0.16, 0.8], [0.1 * s + 0.13, 0.865], [0.1 * s + 0.03, 0.86]], 0.004);
    box(g, 'metal_dark', 0.03, 0.12, 0.08, s * 0.945, 0.55, 0);
  }
  for (const x of [-0.5, 0.5]) path(g, 'metal_dark', [[x - 0.07, 0.89, 0], [x - 0.05, 0.945, 0], [x + 0.05, 0.945, 0], [x + 0.07, 0.89, 0]], 0.022);
}
{ const g = 'st_sandbags'; // a wall of filled sacks, 1.8 x 0.95 x 0.7 along x: four staggered courses, two deep, tied at the ears
  for (const c of range(4)) for (const r of [-1, 1]) for (const k of range(3)) {
    const l = 0.6, cx = Math.max(-0.61, Math.min(0.61, (k - 1) * 0.6 + (c % 2 ? 0.13 : -0.06))), y = 0.125 + c * 0.232 + rnd() * 0.012, z = r * (0.18 - (c > 2 ? 0.02 : 0)), yaw = (rnd() - 0.5) * 0.16, sag = rnd() * 0.02;
    loft(g, ['sack', 'sack_lo', 'sack_hi', 'sack'][(k * 5 + c * 3 + r + 1) % 4], [[-0.53, 0.05, 0.12], [-0.45, 0.115, 0.165], [-0.2, 0.132, 0.185], [0.2, 0.132, 0.185], [0.45, 0.115, 0.165], [0.53, 0.05, 0.12]].map(([u, h, w]) => [[1, 0], [0.72, 1], [-0.72, 1], [-1, 0], [-0.72, -1], [0.72, -1]].map(([e, v]) => {
      const p = u * l, q = e * w; return [cx + p * Math.cos(yaw) - q * Math.sin(yaw), y + v * h - sag * (1 - Math.abs(u)), z + p * Math.sin(yaw) + q * Math.cos(yaw)];
    })));
  }
}
{ const g = 'st_gate_leaf'; // the vehicle gate, 8 x 2.1 along x, on rollers
  for (const y of [0.16, 2.04]) box(g, 'metal_gate', 8, 0.11, 0.09, 0, y, 0, 0.012); box(g, 'metal_gate', 7.9, 0.06, 0.05, 0, 1.12, 0);
  for (const x of [-3.95, -1.32, 1.32, 3.95]) box(g, 'metal_gate', 0.1, 1.86, 0.09, x, 1.1, 0, 0.012);
  for (const i of range(25)) if (i % 8) box(g, 'metal_gate', 0.035, 1.8, 0.035, -3.95 + i * 0.329, 1.1, 0);
  for (const [x0, x1] of [[-3.9, -1.37], [3.9, 1.37]]) for (const s of [-1, 1]) rod(g, 'metal_gate', [x0, 0.24, s * 0.036], [x1, 1.96, s * 0.036], 0.05, 0.02, [0, 1, 0]);
  for (const s of [-1, 1]) {
    for (const x of [-2.63, 0, 2.63]) box(g, 'metal_gate_lo', 2.2, 0.24, 0.012, x, 0.42, s * 0.045); for (const x of [-2.63, 0, 2.63]) for (const i of range(6)) sheet(g, 'metal_gate', [[x - 1.02 + i * 0.36, 0.31, s * 0.053], [x - 0.86 + i * 0.36, 0.31, s * 0.053], [x - 0.7 + i * 0.36, 0.53, s * 0.053], [x - 0.86 + i * 0.36, 0.53, s * 0.053]], [[0, 1, 2, 3]], () => [0, 0, s]);
    for (const x of [-3.95, 3.95]) box(g, 'red', 0.07, 0.12, 0.012, x, 1.5, s * 0.05);
  }
  for (const x of [-3.4, 0, 3.4]) { turned(g, 'metal_dark', 'z', [x, 0.075, -0.03], [[0, 0.075], [0.06, 0.075]], 10); box(g, 'metal_dark', 0.16, 0.06, 0.1, x, 0.13, 0); }
  box(g, 'metal_dark', 0.22, 0.26, 0.13, -3.8, 1.12, 0, 0.015); box(g, 'metal_chrome', 0.03, 0.12, 0.15, -3.76, 1.14, 0);
}
{ const g = 'st_side_leaf'; // the people's gate, 1.65 x 2.05, hinged at -x
  for (const y of [0.16, 2]) box(g, 'metal_gate', 1.62, 0.07, 0.06, 0, y, 0, 0.01); for (const x of [-0.8, 0.8]) box(g, 'metal_gate', 0.07, 1.95, 0.06, x, 1.08, 0, 0.01);
  for (const i of range(9)) box(g, 'metal_gate', 0.028, 1.78, 0.028, -0.64 + i * 0.16, 1.08, 0); rod(g, 'metal_gate', [-0.76, 0.2, 0.022], [0.76, 1.94, 0.022], 0.05, 0.016, [0, 1, 0]);
  for (const s of [-1, 1]) { box(g, 'metal_gate_lo', 1.5, 0.22, 0.01, 0, 0.36, s * 0.026); box(g, 'cream', 0.34, 0.24, 0.01, -0.1, 1.4, s * 0.03); box(g, 'red', 0.3, 0.06, 0.012, -0.1, 1.47, s * 0.031); box(g, 'ink', 0.24, 0.025, 0.012, -0.1, 1.37, s * 0.031); }
  for (const y of [0.45, 1.7]) box(g, 'metal_dark', 0.1, 0.14, 0.09, -0.83, y, 0); box(g, 'metal_dark', 0.12, 0.18, 0.1, 0.77, 1.08, 0, 0.012); box(g, 'metal_chrome', 0.12, 0.03, 0.15, 0.72, 1.1, 0);
}
{ const g = 'st_gate_header'; // the bar over a people's gate, 1 long along x and stretched to fit
  box(g, 'metal_gate', 1, 0.16, 0.16, 0, 0, 0); for (const x of [-0.485, 0.485]) box(g, 'metal_gate_lo', 0.03, 0.2, 0.2, x, 0, 0);
  for (const s of [-1, 1]) for (const i of range(6)) sheet(g, 'metal_gate_lo', [[-0.43 + i * 0.145, -0.08, s * 0.083], [-0.375 + i * 0.145, -0.08, s * 0.083], [-0.325 + i * 0.145, 0.08, s * 0.083], [-0.38 + i * 0.145, 0.08, s * 0.083]], [[0, 1, 2, 3]], () => [0, 0, s]);
}
{ const g = 'st_flood'; // a security flood on a bracket: origin where the arm is fixed, lamp aimed out along +z and down
  const c = Math.cos(0.6), s = Math.sin(0.6), at = (y, z) => [-0.05 + y * c - z * s, 0.75 + y * s + z * c];
  const H = (mat, w, h, d, x, y, z, bevel = 0) => box(g, mat, w, h, d, x, ...at(y, z), bevel, 0.6);
  box(g, 'metal_dark', 0.2, 0.26, 0.05, 0, 0, 0.02, 0.012); rod(g, 'metal_steel', [0, 0, 0.03], [0, 0, 0.62], 0.065); rod(g, 'metal_steel', [0, -0.11, 0.04], [0, -0.02, 0.4], 0.035);
  H('metal_dark', 0.6, 0.4, 0.2, 0, 0, 0.03, 0.03); H('iron_hi', 0.64, 0.44, 0.05, 0, 0, 0.125, 0.012); H('iron_hi', 0.66, 0.025, 0.2, 0, 0.225, 0.22);
  for (const x of [-0.33, 0.33]) H('iron_hi', 0.02, 0.14, 0.2, x, 0.16, 0.22);
  for (const i of range(5)) H('metal_dark', 0.025, 0.34, 0.09, -0.2 + i * 0.1, 0, -0.1);
  for (const x of [-0.35, 0.35]) { box(g, 'metal_steel', 0.025, 0.07, 0.24, x, -0.04, 0.66); box(g, 'metal_chrome', 0.03, 0.05, 0.05, x * 1.03, ...at(0, 0.02)); } box(g, 'metal_steel', 0.72, 0.07, 0.03, 0, -0.03, 0.55);
}
{ const g = 'st_flood_pole'; // its pole, 2.7 down from the same origin
  turned(g, 'metal_post', 'y', [0, -2.7, 0], [[0, 0.085], [1.3, 0.075], [2.74, 0.065], [2.78, 0.03]], 8); box(g, 'metal_post_lo', 0.3, 0.03, 0.3, 0, -2.685, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(g, 'metal_dark', 0.04, 0.05, 0.04, x * 0.115, -2.66, z * 0.115);
  for (const y of [-0.1, 0.06]) turned(g, 'metal_dark', 'y', [0, y, 0], [[0, 0.08], [0.04, 0.08]], 8); box(g, 'metal_post_lo', 0.16, 0.24, 0.1, 0, -1.45, -0.1, 0.012); rod(g, 'iron', [0.03, -1.33, -0.1], [0.03, -0.05, -0.08], 0.022);
}
{ const g = 'st_booth'; // a guard's booth, 2.2 x 2.7 x 2.2, door to +z; the game lights the room behind its windows
  box(g, 'concrete', 2.3, 0.1, 2.3, 0, 0.05, 0, 0.015);
  for (const i of range(6)) box(g, i % 2 ? 'paint' : 'paint_hi', 2.18 - (i % 2) * 0.03, 0.15, 2.18 - (i % 2) * 0.03, 0, 0.175 + i * 0.15, 0);
  box(g, 'paint_lo', 2.28, 0.06, 2.28, 0, 1.03, 0, 0.012); box(g, 'paint_lo', 2.24, 0.1, 2.24, 0, 2.06, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(g, 'paint', 0.15, 1.95, 0.15, x * 1.035, 1.08, z * 1.035, 0.012);
  for (const s of [-1, 1]) {
    for (const t of s < 0 ? [-0.35, 0.35] : [-0.98, 0.0]) box(g, 'paint_lo', 0.06, 1.0, 0.05, t, 1.55, s * 1.09);
    for (const t of [-0.35, 0.35]) box(g, 'paint_lo', 0.05, 1.0, 0.06, s * 1.09, 1.55, t);
    box(g, 'paint_lo', 0.045, 0.045, 0.7, s * 1.095, 1.62, 0); box(g, 'metal_steel', 0.26, 0.04, 0.74, s * 1.2, 1.07, 0, 0.01);
  }
  box(g, 'green', 0.86, 0.92, 0.05, 0.52, 0.56, 1.1, 0.012); box(g, 'green_lo', 0.62, 0.6, 0.03, 0.52, 0.54, 1.125); for (const x of [0.12, 0.92]) box(g, 'green', 0.09, 1.06, 0.05, x, 1.54, 1.1); box(g, 'green', 0.86, 0.09, 0.05, 0.52, 2.0, 1.1);
  box(g, 'metal_chrome', 0.05, 0.14, 0.06, 0.18, 1.1, 1.15); box(g, 'concrete_lo', 1.0, 0.06, 0.3, 0.52, 0.03, 1.28); box(g, 'cream', 0.44, 0.3, 0.02, -0.5, 0.68, 1.1); box(g, 'red', 0.4, 0.07, 0.022, -0.5, 0.77, 1.102); for (const y of [0.69, 0.63, 0.58]) box(g, 'ink', 0.3, 0.02, 0.022, -0.5, y, 1.102);
  box(g, 'metal_gate', 2.82, 0.1, 2.82, 0, 2.13, 0, 0.015); loft(g, 'metal_dark', [[2.18, 1.43], [2.26, 1.43], [2.4, 0.8], [2.44, 0.78]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
  box(g, 'metal_steel', 0.8, 0.28, 0.66, -0.2, 2.56, 0, 0.02); box(g, 'iron', 0.7, 0.2, 0.012, -0.2, 2.56, 0.334); for (const i of range(4)) box(g, 'metal_steel', 0.68, 0.016, 0.03, -0.2, 2.49 + i * 0.045, 0.34); turned(g, 'iron', 'y', [-0.2, 2.7, 0], [[0, 0.24], [0.02, 0.24]], 12);
  rod(g, 'metal_dark', [0.62, 2.4, -0.4], [0.62, 2.7, -0.4], 0.03); box(g, 'metal_dark', 0.26, 0.1, 0.16, 0.52, 2.06, 1.3, 0.012);
}
{ const g = 'st_boom_post'; // the ramp boom's machine, 0.55 x 1.1 x 0.55
  box(g, 'concrete', 0.7, 0.08, 0.7, 0, 0.04, 0, 0.015); box(g, 'metal_gate', 0.6, 0.12, 0.6, 0, 0.2, 0, 0.012); box(g, 'metal_mark', 0.52, 1.0, 0.52, 0, 0.6, 0, 0.03);
  loft(g, 'metal_dark', [[1.08, 0.285], [1.12, 0.285], [1.16, 0.2]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
  for (const s of [-1, 1]) {
    box(g, 'metal_post_lo', 0.38, 0.52, 0.012, 0, 0.56, s * 0.262); box(g, 'metal_mark', 0.36, 0.5, 0.014, 0, 0.56, s * 0.263); for (const i of range(4)) box(g, 'iron', 0.22, 0.016, 0.012, 0, 0.38 + i * 0.04, s * 0.27); box(g, 'metal_chrome', 0.04, 0.07, 0.02, 0.13, 0.62, s * 0.272);
    turned(g, 'metal_dark', 'z', [0, 1.0, s * 0.2], [[0, 0.1], [s * 0.1, 0.1], [s * 0.11, 0.06]], 10); box(g, 'red', 0.012, 0.16, 0.3, s * 0.263, 0.78, 0); box(g, 'white', 0.014, 0.05, 0.22, s * 0.264, 0.78, 0);
  }
  turned(g, 'metal_dark', 'y', [0, 1.14, 0], [[0, 0.15], [0.05, 0.15], [0.1, 0.12], [0.2, 0.12]], 10);
}
{ const g = 'st_boom_arm'; // the arm itself, turning about its origin: eight 0.9 m bands out along +x, narrowing to the tip
  const h = (x) => 0.125 - x * 0.006;
  for (const k of range(8)) { const x0 = 0.3 + k * 0.9, x1 = x0 + 0.9; loft(g, k % 2 ? 'boom_red' : 'white', [x0, x1].map((x) => { const r = h(x), w = r * 0.72; return [[x, -r, -w * 0.7], [x, -r, w * 0.7], [x, -r * 0.6, w], [x, r * 0.6, w], [x, r, w * 0.7], [x, r, -w * 0.7], [x, r * 0.6, -w], [x, -r * 0.6, -w]]; })); }
  box(g, 'metal_dark', 0.05, 0.2, 0.18, 7.5, 0, 0, 0.012); box(g, 'metal_steel', 0.95, 0.24, 0.05, 0.1, 0, 0.115, 0.01); box(g, 'metal_steel', 0.95, 0.24, 0.05, 0.1, 0, -0.115, 0.01);
  for (const i of range(3)) box(g, 'metal_dark', 0.14, 0.3, 0.2, -0.46 + i * 0.16, 0, 0, 0.012); turned(g, 'metal_chrome', 'z', [0, 0, -0.17], [[0, 0.05], [0.34, 0.05]], 8); for (const x of [0.3, 0.5]) for (const s of [-1, 1]) box(g, 'metal_chrome', 0.04, 0.04, 0.02, x, 0, s * 0.145);
  // the STOP disc hung from its middle
  for (const x of [3.7, 4.1]) rod(g, 'metal_dark', [x, -0.08, 0], [x, -0.2, 0], 0.03); turned(g, 'white', 'z', [3.9, -0.42, -0.02], [[0, 0.38], [0.04, 0.38]], 16); for (const s of [-1, 1]) turned(g, 'boom_red', 'z', [3.9, -0.42, s * 0.02], [[0, 0.34], [s * 0.008, 0.34]], 16);
  const H = 0.2, W = 0.115, t = 0.03, F = { S: [[0, H - t, W, H], [0, H / 2 - t / 2, W, H / 2 + t / 2], [0, 0, W, t], [0, H / 2, t, H], [W - t, 0, W, H / 2]], T: [[0, H - t, W, H], [W / 2 - t / 2, 0, W / 2 + t / 2, H]], O: [[0, 0, W, t], [0, H - t, W, H], [0, 0, t, H], [W - t, 0, W, H]], P: [[0, 0, t, H], [0, H - t, W, H], [0, H / 2 - t / 2, W, H / 2 + t / 2], [W - t, H / 2, W, H]] };
  for (const s of [-1, 1]) [...'STOP'].forEach((ch, i) => { for (const [a, b, c, d] of F[ch]) { const u = -0.275 + i * 0.145; sheet(g, 'white', [[a, b], [c, b], [c, d], [a, d]].map(([p, q]) => [3.9 + s * (u + p), -0.52 + q, s * 0.031]), [[0, 1, 2, 3]], () => [0, 0, s]); } });
}
{ const g = 'st_boom_rest'; // the fork it lies in when shut
  box(g, 'concrete', 0.34, 0.06, 0.34, 0, 0.03, 0, 0.012); box(g, 'metal_mark', 0.12, 0.78, 0.12, 0, 0.42, 0, 0.012); for (const y of [0.3, 0.56]) box(g, 'metal_gate', 0.126, 0.1, 0.126, 0, y, 0, 0.012);
  box(g, 'metal_dark', 0.12, 0.05, 0.34, 0, 0.83, 0); for (const s of [-1, 1]) rod(g, 'metal_dark', [0, 0.84, s * 0.15], [0, 1.06, s * 0.2], 0.1, 0.03, [1, 0, 0]); box(g, 'rubber', 0.11, 0.03, 0.24, 0, 0.862, 0);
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

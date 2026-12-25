// The Ring Street building site (src/game/render/constructionSiteArt.ts places these). From the repo root:
//   ba --session construction script --params '{"out":"<abs path>/src/assets/models/art/construction.glb"}' art/baku/construction.js
// Long things lie along x, fronts face +z, and everything stands on y = 0 unless it says otherwise. Sizes that something
// solid depends on are the ones in src/game/data/constructionSite.ts.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, sheet, loft, finish } = kit({
  concrete: 0xbfb5a4, concrete_lo: 0x9c9384, concrete_hi: 0xd2c9b8, stain: 0x8f7f6c, pale: 0xe2ded2, pale_lo: 0xc6c0b2, joint: 0x8d877b,
  rust: 0x8a4a2c, metal_rust: 0xa8482a, metal_rust_lo: 0x7c3420, metal_amber: 0xe09a32, metal_band: 0xb9bcb8, bar: 0x7b4c36,
  metal_blue: 0x4270bd, metal_blue_lo: 0x3259a0, metal_blue_hi: 0x5684cf, metal_crane: 0xf7bd1e, metal_crane_lo: 0xd99c14, metal_steel: 0x8d979b, metal_dark: 0x3e4649, metal_pipe: 0x4a4038, metal_pipe_lo: 0x2c2622,
  dark: 0x1f2224, rubber: 0x26282a, ply: 0xc48a4c, ply_lo: 0x9d6a36, ply_hi: 0xd7a262, wood: 0xa07a4c, wood_lo: 0x7b5b36, sand: 0xc9a866, sand_hi: 0xd9bb7c, sand_lo: 0xb18f52,
  cream: 0xe6ddc6, cream_lo: 0xc4b99f, white: 0xece9df, red: 0xc23a2a, hazard: 0xe2b02e, tarp: 0x35523f, tarp_lo: 0x27402f, block: 0x9c9a92, block_lo: 0x7f7d76, poster_a: 0xd9693f, poster_b: 0xe2c46a, poster_c: 0x5aa39a,
  gloss_glass: 0x2c4450, glow_warm: 0xffd48a, glow_white: 0xfff0cc, glow_red: 0xff2a1c, glow_amber: 0xffa030,
});
const range = (n) => [...Array(n).keys()];
const FLOOR = 3.6, SLAB = 0.35;
/** Open pipe along x: a skin, a dark bore and a ring at each end */
function tube(g, mat, bore, [x, y, z], len, R, r, seg = 12) {
  const ring = (px, q) => range(seg).map((i) => { const a = ((i + 0.5) / seg) * Math.PI * 2; return [px, y + Math.sin(a) * q, z + Math.cos(a) * q]; });
  const quads = range(seg).map((i) => [i, (i + 1) % seg, seg + ((i + 1) % seg), seg + i]);
  const out = (p) => [0, p[1] - y, p[2] - z];
  sheet(g, mat, [...ring(x - len / 2, R), ...ring(x + len / 2, R)], quads, out);
  for (const s of [-1, 1]) {
    sheet(g, mat, [...ring(x + s * len / 2, R), ...ring(x + s * len / 2, r)], quads, () => [s, 0, 0]);
    sheet(g, bore, [...ring(x + s * len / 2, r), ...ring(x + s * (len / 2 - Math.min(1.2, len * 0.3)), r)], quads, (p) => [0, y - p[1], z - p[2]]);
    sheet(g, bore, ring(x + s * (len / 2 - Math.min(1.2, len * 0.3)), r), [range(seg)], () => [s, 0, 0]);
  }
}

/* ---------------- the frame ---------------- */
for (const [g, tone] of [['cs_slab_a', 'concrete'], ['cs_slab_b', 'concrete_hi'], ['cs_slab_c', 'stain']]) { // 1 x 1 m, its top on y = 0
  box(g, tone === 'stain' ? 'concrete' : tone, 1, SLAB, 1, 0, -SLAB / 2, 0);
  sheet(g, 'pale', [[-0.5, -SLAB - 0.004, -0.5], [0.5, -SLAB - 0.004, -0.5], [0.5, -SLAB - 0.004, 0.5], [-0.5, -SLAB - 0.004, 0.5]], [[0, 1, 2, 3]], () => [0, -1, 0]);
}
{ const g = 'cs_column', h = FLOOR - SLAB; // 0.7 square, floor to slab
  box(g, 'concrete', 0.7, h, 0.7, 0, h / 2, 0, 0.035);
  box(g, 'concrete_lo', 0.8, 0.14, 0.8, 0, 0.07, 0, 0.02);
  for (const y of [1.18, 2.3]) box(g, 'concrete_lo', 0.708, 0.03, 0.708, 0, y, 0);
  for (const s of [-1, 1]) for (const y of [0.6, 1.75, 2.8]) for (const u of [-0.17, 0.17]) { box(g, 'dark', 0.05, 0.05, 0.01, u, y, s * 0.352); box(g, 'dark', 0.01, 0.05, 0.05, s * 0.352, y, u); }
}
{ const g = 'cs_stub'; // where the next floor will start: a short column with its bars standing out of it
  box(g, 'concrete_hi', 0.7, 1.45, 0.7, 0, 0.725, 0, 0.035); box(g, 'concrete_lo', 0.8, 0.14, 0.8, 0, 0.07, 0, 0.02); box(g, 'concrete_lo', 0.6, 0.05, 0.6, 0, 1.46, 0);
  for (const [i, [x, z]] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].entries()) rod(g, 'bar', [x * 0.25, 1.4, z * 0.25], [x * 0.25 + Math.sin(i * 2.3) * 0.1, 2.75 + (i % 3) * 0.16, z * 0.25 + Math.cos(i * 1.7) * 0.1], 0.05);
  for (const y of [1.65, 1.95]) for (const s of [-1, 1]) { box(g, 'bar', 0.56, 0.035, 0.035, 0, y, s * 0.27); box(g, 'bar', 0.035, 0.035, 0.56, s * 0.27, y, 0); }
}
// 1 m of the beam that hangs under a floor's edge, its top at the underside of the slab
box('cs_beam', 'concrete', 1, 0.28, 0.42, 0, -0.14, 0); box('cs_beam', 'concrete_lo', 1, 0.03, 0.44, 0, -0.265, 0);
// bars left standing along a slab's edge, 1 m of them, sticking out sideways towards +z
for (const x of [-0.36, -0.12, 0.12, 0.36]) rod('cs_edge_bars', 'bar', [x, 0, -0.05], [x + 0.03, 0.06, 0.62], 0.04);
{ const g = 'cs_formwork', w = 7.18; // a ply shutter still standing on a floor's edge, with its walings and raking struts behind
  for (const i of range(6)) box(g, ['ply', 'ply_hi', 'ply', 'ply_lo', 'ply_hi', 'ply'][i], w / 6 - 0.02, i === 4 ? 2.15 : 2.4, 0.07, -w / 2 + (i + 0.5) * w / 6, i === 4 ? 1.075 : 1.2, 0.04);
  for (const y of [0.4, 1.2, 2]) box(g, 'wood_lo', w, 0.12, 0.09, 0, y, -0.04);
  for (const x of [-2.9, -0.95, 0.95, 2.9]) { rod(g, 'metal_amber', [x, 1.9, -0.08], [x, 0.04, -1.25], 0.07); box(g, 'metal_dark', 0.2, 0.04, 0.24, x, 0.02, -1.25); }
}
{ const g = 'cs_tarp'; // a green sheet tied to a floor's edge, 5 m wide, hanging from y = 0
  const n = 8, v = [], f = [];
  for (const i of range(n + 1)) for (const [y, k] of [[0, 0.25], [-1.1, 1], [-2.1 - Math.sin(i * 1.9) * 0.35, 1.3]]) v.push([-2.5 + i * 5 / n, y, 0.06 + (i % 2) * 0.13 * k]);
  for (const i of range(n)) for (const r of [0, 1]) f.push([i * 3 + r, i * 3 + r + 1, i * 3 + r + 4, i * 3 + r + 3]);
  sheet(g, 'tarp', v, f, () => [0, 0, 1]); sheet(g, 'tarp_lo', v.map(([x, y, z]) => [x, y, z - 0.012]), f, () => [0, 0, -1]);
}
{ const g = 'cs_bulb'; // a caged site lamp hung under a slab, from y = 0
  box(g, 'metal_dark', 0.3, 0.05, 0.3, 0, -0.025, 0); turned(g, 'glow_warm', 'y', [0, -0.34, 0], [[0, 0.07], [0.08, 0.14], [0.22, 0.14], [0.3, 0.08]], 8);
  for (const s of [-1, 1]) { box(g, 'metal_dark', 0.025, 0.36, 0.025, s * 0.17, -0.2, 0); box(g, 'metal_dark', 0.025, 0.36, 0.025, 0, -0.2, s * 0.17); } box(g, 'metal_dark', 0.37, 0.025, 0.025, 0, -0.38, 0); box(g, 'metal_dark', 0.025, 0.025, 0.37, 0, -0.38, 0);
}

/* ---------------- scaffold stair ---------------- */
{ const g = 'cs_stair', run = 5.8, w = 1.9, n = 15; // climbs towards +z, centred on its run
  for (const i of range(n)) { const z = -run / 2 + (i + 0.5) * run / n, y = (i + 1) * FLOOR / n; box(g, 'metal_steel', w - 0.12, 0.05, run / n + 0.04, 0, y - 0.09, z); box(g, 'hazard', w - 0.12, 0.02, 0.05, 0, y - 0.055, z - run / n / 2); }
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.05);
    rod(g, 'metal_dark', [x, -0.02, -run / 2], [x, FLOOR - 0.14, run / 2], 0.24, 0.06, [0, 1, 0]);
    for (const h of [0.55, 1.05]) rod(g, 'metal_crane', [x, h + 0.1, -run / 2 + 0.1], [x, FLOOR + h - 0.06, run / 2 - 0.1], 0.06);
    for (const i of range(5)) { const t = 0.02 + i * 0.24; rod(g, 'metal_crane', [x, t * FLOOR, -run / 2 + t * run], [x, t * FLOOR + 1.12, -run / 2 + t * run], 0.06); }
  }
}
box('cs_scaffold_leg', 'metal_steel', 0.09, 1, 0.09, 0, 0.5, 0);
box('cs_scaffold_foot', 'metal_dark', 0.3, 0.05, 0.3, 0, 0.025, 0);
rod('cs_scaffold_brace', 'metal_steel', [-0.5, 0, 0], [0.5, 1, 0], 0.06);
{ const g = 'cs_landing'; // boards on tubes, 2 x 1.7 m, its top on y = 0
  for (const i of range(6)) box(g, i % 2 ? 'wood' : 'wood_lo', 2, 0.06, 0.27, 0, -0.03, -0.71 + i * 0.284); for (const z of [-0.8, 0.8]) box(g, 'metal_steel', 2, 0.1, 0.09, 0, -0.11, z);
}
{ const g = 'cs_rail'; // 1 m of double handrail along x
  for (const y of [0.55, 1.03]) box(g, 'metal_crane', 1, 0.06, 0.06, 0, y, 0); box(g, 'metal_crane', 0.06, 1.03, 0.06, 0, 0.515, 0); box(g, 'wood', 1, 0.16, 0.03, 0, 0.08, 0);
}

/* ---------------- kicker and haul ramp: both climb towards +z, centred ---------------- */
{ const g = 'cs_kicker', L = 12, W = 6.5, H = 1.95, n = 16;
  const rise = (t) => H * (Math.exp(2 * t) - 1) / (Math.exp(2) - 1); // the same curve as rampProfile() in sim/math.ts
  const at = (i) => [rise(i / n), -L / 2 + L * i / n];
  const lanes = [-W / 2, -W / 6, W / 6, W / 2];
  for (const i of range(n)) {
    const [y0, z0] = at(i), [y1, z1] = at(i + 1);
    for (const k of range(3)) sheet(g, i < 6 ? ['ply_lo', 'wood', 'ply'][(i + k) % 3] : ['white', 'pale', 'white'][(Math.floor(i / 3) + k) % 3], [[lanes[k], y0, z0], [lanes[k + 1], y0, z0], [lanes[k + 1], y1, z1], [lanes[k], y1, z1]], [[0, 1, 2, 3]], () => [0, 1, 0]);
    for (const s of [-1, 1]) { const x = s * W / 2; sheet(g, i % 2 ? 'ply' : 'ply_lo', [[x, 0, z0], [x, 0, z1], [x, y1, z1], [x, y0, z0]], [[0, 1, 2, 3]], () => [s, 0, 0]); rod(g, i % 4 < 2 ? 'hazard' : 'dark', [x - s * 0.09, y0 + 0.035, z0], [x - s * 0.09, y1 + 0.035, z1], 0.18, 0.07, [1, 0, 0]); }
  }
  for (const k of range(6)) box(g, k % 2 ? 'ply' : 'ply_hi', W / 6 - 0.02, H - 0.02, 0.06, -W / 2 + (k + 0.5) * W / 6, H / 2, L / 2 - 0.03); // the tall end
  for (const x of [-3, -1, 1, 3]) box(g, 'wood_lo', 0.16, H - 0.1, 0.12, x, H / 2 - 0.05, L / 2 + 0.05);
  for (const s of [-1, 1]) for (const z of [0.5, 2.3, 4.1, 5.7]) { const y = rise((z + L / 2) / L); box(g, 'wood_lo', 0.1, y - 0.03, 0.14, s * (W / 2 + 0.05), y / 2 - 0.015, z); }
  for (const s of [-1, 1]) rod(g, 'wood_lo', [s * (W / 2 + 0.1), 0.06, 0.5], [s * (W / 2 + 0.1), rise(0.9) - 0.1, 4.9], 0.12, 0.05, [0, 1, 0]);
  // two painted arrows up the middle, a little off the slope
  for (const c of [0.36, 0.58, 0.8]) { const p = (u, t) => [u, rise(t) + 0.03, -L / 2 + L * t]; for (const s of [-1, 1]) sheet(g, 'red', [p(0, c + 0.11), p(0, c + 0.045), p(s * 2.2, c - 0.075), p(s * 2.2, c - 0.02)], [[0, 1, 2, 3]], () => [0, 1, 0]); }
  // sand thrown over the foot
  sheet(g, 'sand', [[-2.9, 0.034, -6.7], [-1.2, 0.034, -7], [0.8, 0.034, -6.8], [2.8, 0.034, -6.5], [2.4, rise(0.13) + 0.03, -4.4], [0.9, rise(0.22) + 0.04, -3.4], [-0.6, rise(0.12) + 0.03, -4.55], [-2.2, rise(0.18) + 0.04, -3.8]], [[0, 1, 6, 7], [1, 2, 5, 6], [2, 3, 4, 5]], () => [0, 1, 0]);
}
{ const g = 'cs_haul', L = 16, W = 8, H = FLOOR, n = 8;
  for (const i of range(n)) {
    const [a, b] = [i / n, (i + 1) / n], tone = ['concrete', 'concrete_hi', 'concrete', 'pale_lo'][i % 4];
    sheet(g, tone, [[-W / 2, H * a, L * a - L / 2], [W / 2, H * a, L * a - L / 2], [W / 2, H * b, L * b - L / 2], [-W / 2, H * b, L * b - L / 2]], [[0, 1, 2, 3]], () => [0, 1, 0]);
    for (const s of [-1, 1]) {
      const x = s * W / 2; sheet(g, i % 2 ? 'concrete' : 'concrete_lo', [[x, 0, L * a - L / 2], [x, 0, L * b - L / 2], [x, H * b, L * b - L / 2], [x, H * a, L * a - L / 2]], [[0, 1, 2, 3]], () => [s, 0, 0]);
      rod(g, i % 2 ? 'hazard' : 'dark', [x - s * 0.12, H * a + 0.05, L * a - L / 2], [x - s * 0.12, H * b + 0.05, L * b - L / 2], 0.24, 0.12, [1, 0, 0]);
    }
  }
  sheet(g, 'concrete_lo', [[-W / 2, 0, L / 2], [W / 2, 0, L / 2], [W / 2, H, L / 2], [-W / 2, H, L / 2]], [[0, 1, 2, 3]], () => [0, 0, 1]);
  for (const s of [-1, 1]) sheet(g, 'stain', [[s * 1.1, H * 0.01 + 0.03, -7.8], [s * 1.75, H * 0.01 + 0.03, -7.8], [s * 1.6, H * 0.62 + 0.03, 1.9], [s * 1.25, H * 0.62 + 0.03, 1.9]], [[0, 1, 2, 3]], () => [0, 1, 0]);
}

/* ---------------- tower crane ---------------- */
{ const g = 'cs_crane_base';
  box(g, 'concrete', 5.2, 0.5, 5.2, 0, 0.25, 0, 0.06); for (const s of [-1, 1]) { box(g, 'concrete_hi', 4.4, 0.58, 1.05, 0, 0.8, s * 1.75, 0.04); box(g, 'concrete_lo', 4.42, 0.03, 1.07, 0, 0.8, s * 1.75); box(g, 'hazard', 0.5, 0.2, 0.03, s * 1.5, 0.82, 2.285); box(g, 'hazard', 0.5, 0.2, 0.03, s * 1.5, 0.82, -2.285); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) { box(g, 'metal_dark', 0.5, 0.12, 0.5, x * 0.9, 0.56, z * 0.9); box(g, 'metal_crane', 0.24, 0.6, 0.24, x * 0.9, 0.86, z * 0.9); }
}
{ const g = 'cs_crane_mast', a = 0.9; // one 3 m section
  for (const x of [-a, a]) for (const z of [-a, a]) box(g, 'metal_crane', 0.2, 3, 0.2, x, 1.5, z);
  for (const s of [-1, 1]) for (const y of [0.05, 1.5]) {
    box(g, 'metal_crane', 1.8, 0.11, 0.11, 0, y, s * a); box(g, 'metal_crane', 0.11, 0.11, 1.8, s * a, y, 0);
    const d = y < 1 ? 1 : -1;
    rod(g, 'metal_crane_lo', [-a * d, y, s * a], [a * d, y + 1.45, s * a], 0.1); rod(g, 'metal_crane_lo', [s * a, y, -a * d], [s * a, y + 1.45, a * d], 0.1);
  }
  for (const x of [-0.22, 0.22]) box(g, 'metal_steel', 0.05, 3, 0.05, x, 1.5, -0.62); for (const y of range(5)) box(g, 'metal_steel', 0.44, 0.04, 0.04, 0, 0.3 + y * 0.6, -0.62);
}
/** A red warning lamp */
const lamp = (g, x, y) => { box(g, 'metal_dark', 0.34, 0.14, 0.34, x, y, 0); turned(g, 'glow_red', 'y', [x, y + 0.07, 0], [[0, 0.72], [0.9, 0.72], [1.3, 0.36]], 8); };
{ const g = 'cs_crane_head'; // stands on the mast; the jib reaches out along +x
  turned(g, 'metal_dark', 'y', [0, 0, 0], [[0, 1.35], [0.3, 1.35], [0.3, 1.1], [0.7, 1.1]], 14); box(g, 'metal_crane', 2.6, 0.4, 2.3, 0, 0.85, 0, 0.03);
  // the peak
  for (const z of [-0.8, 0.8]) { rod(g, 'metal_crane', [0.9, 1, z], [0, 8.6, z * 0.25], 0.22); rod(g, 'metal_crane', [-0.9, 1, z], [0, 8.6, z * 0.25], 0.22); for (const k of [0.3, 0.6]) box(g, 'metal_crane_lo', 1.8 * (1 - k), 0.12, 0.12, 0, 1 + 7.6 * k, z * (1 - 0.75 * k)); }
  for (const s of [-1, 1]) for (const k of [0.3, 0.6]) box(g, 'metal_crane_lo', 0.12, 0.12, 1.6 * (1 - 0.75 * k), s * 0.9 * (1 - k), 1 + 7.6 * k, 0);
  box(g, 'metal_crane', 0.6, 0.3, 0.6, 0, 8.65, 0);
  for (const [x, y] of [[16, 3.05], [33, 3.05], [-11.5, 1.7]]) for (const z of [-0.14, 0.14]) rod(g, 'metal_dark', [0, 8.6, z], [x, y, z], 0.1);
  // the driver's cab, lit, on the south side under the jib
  box(g, 'cream', 1.9, 0.75, 1.5, 1.7, 0.05, 1.75, 0.04); box(g, 'metal_crane', 2.05, 0.18, 1.65, 1.7, 1.72, 1.75, 0.03); box(g, 'glow_warm', 1.74, 1.1, 1.34, 1.7, 1.02, 1.75);
  for (const x of [0.79, 1.7, 2.61]) for (const z of [1.04, 2.46]) box(g, 'metal_dark', 0.09, 1.24, 0.09, x, 1.03, z); box(g, 'metal_dark', 2, 0.1, 1.6, 1.7, -0.36, 1.75);
  lamp(g, 0, 8.85);
}
{ const g = 'cs_crane_jib', J = 45; // a three-sided lattice, on the same origin as the head
  const n = 20, lo = 1.55, hi = 3.05, w = 0.65, x0 = 1.2, dx = (J - x0) / n;
  for (const z of [-w, w]) box(g, 'metal_crane', J - x0, 0.25, 0.25, (J + x0) / 2, lo, z); box(g, 'metal_crane', J - x0 - 0.8, 0.27, 0.27, (J + x0) / 2 - 0.4, hi, 0);
  for (const i of range(n)) { const x = x0 + i * dx, m = x + dx / 2; for (const s of [-1, 1]) { rod(g, 'metal_crane', [x, lo, s * w], [m, hi, 0], 0.09); rod(g, 'metal_crane', [m, hi, 0], [x + dx, lo, s * w], 0.09); } rod(g, 'metal_crane_lo', [x, lo, i % 2 ? w : -w], [x + dx, lo, i % 2 ? -w : w], 0.08); }
  // trolley, falls and hook, 16 m down
  box(g, 'metal_dark', 1.5, 0.3, 1.5, 29, 1.25, 0, 0.03); for (const z of [-0.28, 0.28]) box(g, 'metal_steel', 0.15, 15.4, 0.15, 29, -6.6, z); box(g, 'metal_crane', 0.5, 1.1, 0.9, 29, -14.6, 0, 0.06); for (const s of [-1, 1]) box(g, 'dark', 0.52, 0.2, 0.2, 29, -14.6, s * 0.25);
  path(g, 'metal_dark', [[29, -15.1, 0], [29, -15.8, 0], [29.3, -16.1, 0], [29.55, -15.8, 0]], 0.17, 0.17, [0, 0, 1]);
  lamp(g, J - 0.5, hi + 0.12); lamp(g, J / 2 + 1, hi + 0.12);
  for (const i of range(22)) box(g, 'glow_warm', 0.62, 0.46, 0.62, x0 + 1 + i * 2.02, lo - 0.32, 0);
}
{ const g = 'cs_crane_tail', T = 13.5; // the other way, with its winch and ballast
  for (const z of [-0.8, 0.8]) { box(g, 'metal_crane', T, 0.3, 0.2, -T / 2, 1.45, z); for (const y of [2.05, 2.55]) box(g, 'metal_crane', T - 1.5, 0.05, 0.05, -T / 2 + 0.3, y, z); for (const i of range(7)) box(g, 'metal_crane', 0.05, 1.1, 0.05, -1.4 - i * 1.9, 2, z); }
  box(g, 'metal_dark', T - 1, 0.06, 1.5, -T / 2, 1.6, 0); for (const i of range(4)) box(g, i % 2 ? 'concrete_hi' : 'concrete', 0.78, 2.6, 1.9, -T + 0.6 + i * 0.84, 0.95, 0, 0.04);
  box(g, 'metal_steel', 1.9, 1.1, 1.3, -7.6, 2.2, 0, 0.04); turned(g, 'metal_dark', 'z', [-5.6, 2.15, -0.5], [[0, 0.5], [0.06, 0.5], [0.07, 0.36], [0.93, 0.36], [0.94, 0.5], [1, 0.5]], 12);
  // a name board each side of the tail
  for (const s of [-1, 1]) { box(g, 'white', 4.6, 1.1, 0.06, -4.6, 2.35, s * 0.94); box(g, 'red', 4.6, 0.26, 0.07, -4.6, 1.93, s * 0.945); }
  lamp(g, -T + 0.2, 2.4);
  for (const i of range(6)) box(g, 'glow_warm', 0.62, 0.46, 0.62, -2 - i * 2.02, 1.2, 0);
}
{ const g = 'cs_crane_lamp'; for (const s of [-1, 1]) { box(g, 'metal_dark', 0.16, 0.3, 0.5, s * 1.08, 0, 0); box(g, 'glow_red', 0.7, 0.8, 0.8, s * 1.45, 0, 0, 0.1); } }
for (const s of [-1, 1]) box('cs_crane_bulbs', 'glow_warm', 0.4, 0.4, 0.4, s * 1.05, 0.4, s * 1.05); // a pair of bulbs up the mast

/* ---------------- things standing about ---------------- */
{ const g = 'cs_tank', y = 1.72, R = 1.36;
  turned(g, 'metal_rust', 'x', [-4.05, y, 0], [[0, 0.5], [0.18, 1], [0.5, 1.27], [0.85, R], [7.25, R], [7.6, 1.27], [7.92, 1], [8.1, 0.5]], 18);
  for (const [x, w, m] of [[-2.35, 0.62, 'metal_band'], [-1.35, 0.62, 'metal_amber'], [2.2, 0.62, 'metal_amber']]) turned(g, m, 'x', [x, y, 0], [[0, R], [0.01, R + 0.02], [w - 0.01, R + 0.02], [w, R]], 18);
  for (const x of [-3.15, 0.55, 3.15]) turned(g, 'metal_rust_lo', 'x', [x, y, 0], [[0, R], [0.01, R + 0.015], [0.07, R + 0.015], [0.08, R]], 18);
  for (const x of [-2.6, 2.6]) { prism(g, 'concrete', [[-1.25, 0], [1.25, 0], [1.25, 0.95], [0.85, 0.72], [0, 0.52], [-0.85, 0.72], [-1.25, 0.95]], x - 0.28, x + 0.28); box(g, 'concrete_lo', 0.76, 0.12, 2.8, x, 0.06, 0); }
  for (const x of [-0.6, 1.6]) { turned(g, 'metal_rust_lo', 'y', [x, y + R - 0.08, 0], [[0, 0.36], [0.24, 0.36], [0.24, 0.42], [0.31, 0.42]], 10); turned(g, 'metal_rust', 'z', [x, y + R + 0.34, -0.18], [[0, 0.05], [0.36, 0.05]], 6); }
  for (const s of [-1, 1]) rod(g, 'metal_steel', [0.1 + s * 0.22, 0, 1.62], [0.1 + s * 0.22, 3.05, 1.18], 0.06); for (const i of range(8)) { const t = (i + 0.6) / 8.4; box(g, 'metal_steel', 0.44, 0.045, 0.045, 0.1, 3.05 * t, 1.62 - 0.44 * t); }
  turned(g, 'metal_steel', 'x', [4.0, 0.95, 0], [[0, 0.12], [0.24, 0.12], [0.24, 0.2], [0.32, 0.2]], 8); sheet(g, 'white', [[-0.35, 1.72, 1.383], [0, 1.37, 1.383], [0.35, 1.72, 1.383], [0, 2.07, 1.383]].map(([x, h, z]) => [x + 1.6, h, z]), [[0, 1, 2, 3]], () => [0, 0, 1]);
}
{ const g = 'cs_pipes', r = 0.24;
  for (const [row, n] of [[0, 5], [1, 4], [2, 3]]) for (const i of range(n)) tube(g, (i + row) % 3 ? 'metal_pipe' : 'metal_pipe_lo', 'dark', [Math.sin(i * 3 + row * 5) * 0.12, 0.12 + r + row * r * 1.76, (i - (n - 1) / 2) * r * 2.04], 7.7, r, r - 0.045, 9);
  for (const x of [-2.6, 2.6]) { box(g, 'wood', 0.2, 0.12, 2.7, x, 0.06, 0); for (const s of [-1, 1]) { box(g, 'metal_amber', 0.12, 1.45, 0.1, x, 0.725, s * 1.27); prism(g, 'metal_amber', [[s * 1.2, 0.12], [s * 0.82, 0.12], [s * 1.2, 0.62]], x - 0.14, x + 0.14); } box(g, 'metal_amber', 0.1, 0.05, 1.7, x, 1.5, 0); }
}
{ const g = 'cs_culverts', R = 0.76;
  for (const [y, z] of [[R, -0.8], [R, 0.8], [R + 1.36, 0]]) for (const s of [-1, 1]) { tube(g, s > 0 ? 'concrete' : 'concrete_hi', 'dark', [s * 1.25, y, z], 2.36, R, R - 0.14, 14); }
  for (const x of [-1.9, -0.6, 0.6, 1.9]) for (const s of [-1, 1]) prism(g, 'wood_lo', [[s * 1.5, 0], [s * 1.12, 0], [s * 1.5, 0.34]], x - 0.1, x + 0.1);
}
{ const g = 'cs_slabs';
  for (const i of range(6)) { const y = 0.12 + i * 0.31, dx = Math.sin(i * 2.4) * 0.05, dz = Math.cos(i * 3.1) * 0.05; box(g, i % 2 ? 'pale' : 'pale_lo', 4.05, 0.24, 2.25, dx, y + 0.12, dz, 0.02); for (const s of [-1, 1]) { for (const k of range(5)) box(g, 'dark', 0.012, 0.11, 0.2, dx + s * 2.03, y + 0.12, dz - 0.8 + k * 0.4); box(g, 'wood_lo', 0.14, i ? 0.07 : 0.12, 2.2, s * 1.35, y - (i ? 0.035 : 0.06), 0); } }
}
{ const g = 'cs_cabin', L = 7.2, D = 2.6, H = 2.45, b = 0.28;
  box(g, 'cream', L, H, D, 0, b + H / 2, 0, 0.03); box(g, 'metal_blue', L + 0.03, 0.5, D + 0.03, 0, b + 0.3, 0); box(g, 'cream_lo', L + 0.2, 0.14, D + 0.16, 0, b + H + 0.05, 0, 0.02);
  for (const x of [-3, -1, 1, 3]) box(g, 'metal_dark', 0.3, b, 2.4, x, b / 2, 0); for (const i of range(13)) for (const s of [-1, 1]) box(g, 'cream_lo', 0.04, H - 0.6, 0.02, -3.3 + i * 0.55, b + H / 2 + 0.27, s * 1.31);
  for (const x of [-2.2, 1.9]) { box(g, 'metal_dark', 1.62, 1, 0.06, x, 1.85, 1.31); box(g, 'glow_warm', 1.46, 0.84, 0.03, x, 1.85, 1.335); box(g, 'metal_dark', 0.05, 0.86, 0.05, x, 1.85, 1.345); box(g, 'cream', 1.7, 0.07, 0.16, x, 1.32, 1.38); }
  box(g, 'metal_blue_lo', 0.98, 2.08, 0.06, -0.3, b + 1.06, 1.32); box(g, 'gloss_glass', 0.5, 0.5, 0.03, -0.3, b + 1.62, 1.36); box(g, 'metal_steel', 0.05, 0.16, 0.07, 0.05, b + 1, 1.38); for (const i of [0, 1]) box(g, 'metal_steel', 1.1, 0.06, 0.32, -0.3, 0.13 + i * 0.14, 1.72 - i * 0.26);
  box(g, 'metal_dark', 0.5, 0.12, 0.2, -0.3, b + 2.26, 1.38); box(g, 'glow_white', 0.42, 0.09, 0.14, -0.3, b + 2.17, 1.4);
  box(g, 'white', 1, 0.7, 0.03, 3.05, 1.8, 1.33); box(g, 'hazard', 1, 0.2, 0.035, 3.05, 2.05, 1.332); for (const i of range(3)) box(g, 'dark', 0.76 - i * 0.12, 0.05, 0.035, 3.05, 1.84 - i * 0.12, 1.332);
  box(g, 'metal_steel', 0.9, 0.55, 0.4, 2.4, 2.1, -1.45, 0.03); box(g, 'dark', 0.7, 0.36, 0.02, 2.4, 2.1, -1.66); turned(g, 'metal_dark', 'y', [-3, b + H, -0.7], [[0, 0.09], [0.7, 0.09], [0.71, 0.15], [0.8, 0.15]], 8);
}
{ const g = 'cs_drum'; // a cable drum standing on its rims
  for (const s of [-1, 1]) { turned(g, 'wood', 'z', [0, 0.85, s * 0.45 - 0.045], [[0, 0.85], [0.09, 0.85]], 16); turned(g, 'wood_lo', 'z', [0, 0.85, s * 0.5 - 0.012], [[0, 0.55], [0.024, 0.55]], 12); turned(g, 'metal_dark', 'z', [0, 0.85, s * 0.52 - 0.02], [[0, 0.13], [0.04, 0.13]], 8); }
  turned(g, 'metal_blue_lo', 'z', [0, 0.85, -0.42], [[0, 0.62], [0.12, 0.66], [0.26, 0.62], [0.42, 0.66], [0.58, 0.62], [0.72, 0.66], [0.84, 0.62]], 16);
}
{ const g = 'cs_mixer';
  turned(g, 'metal_amber', 'x', [-0.55, 1.05, 0], [[0, 0.2], [0.25, 0.5], [0.75, 0.55], [1.05, 0.36], [1.12, 0.36], [1.12, 0.3], [0.9, 0.28]], 12); turned(g, 'metal_dark', 'x', [-0.12, 1.05, 0], [[0, 0.56], [0.12, 0.56]], 12);
  for (const z of [-0.52, 0.52]) { path(g, 'metal_dark', [[-0.85, 0.35, z], [0, 1.05, z], [0.75, 0.06, z]], 0.08, 0.08, [0, 0, 1]); turned(g, 'rubber', 'z', [-0.7, 0.3, z - 0.08 + Math.sign(z) * 0.1], [[0, 0.3], [0.16, 0.3]], 12); } box(g, 'metal_dark', 0.08, 0.08, 1.1, -0.7, 0.3, 0); box(g, 'metal_rust', 0.5, 0.5, 0.6, -0.72, 0.75, 0, 0.03);
}
{ const g = 'cs_loo';
  box(g, 'metal_blue', 1.1, 2.1, 1.1, 0, 1.13, 0, 0.03); box(g, 'metal_dark', 1.2, 0.12, 1.2, 0, 0.06, 0); box(g, 'white', 1.16, 0.2, 1.16, 0, 2.26, 0, 0.06); box(g, 'metal_blue_hi', 0.86, 1.86, 0.04, 0, 1.1, 0.56); box(g, 'white', 0.3, 0.3, 0.02, 0, 1.65, 0.585); box(g, 'metal_steel', 0.05, 0.16, 0.05, 0.32, 1.1, 0.6); for (const s of [-1, 1]) for (const i of range(3)) box(g, 'dark', 0.015, 0.03, 0.5, s * 0.556, 1.8 + i * 0.08, 0);
}
{ const g = 'cs_skip';
  loft(g, 'metal_amber', [-0.94, 0.94].map((z) => [[-1.15, 0.08, z], [1.15, 0.08, z], [1.8, 1.02, z], [1.8, 1.24, z], [-1.8, 1.24, z], [-1.8, 1.02, z]]), 0.02); box(g, 'metal_crane_lo', 3.66, 0.1, 1.98, 0, 1.27, 0, 0.02); box(g, 'dark', 3.4, 0.06, 1.7, 0, 1.31, 0);
  for (const s of [-1, 1]) for (const x of [-0.8, 0, 0.8]) box(g, 'metal_crane_lo', 0.1, 1.1, 0.05, x, 0.65, s * 0.96); for (const [x, z, w, t] of [[-1, 0.2, 0.9, 0.3], [0, -0.3, 1.1, -0.2], [0.9, 0.25, 0.8, 0.4], [0.2, 0.45, 0.7, 0.1]]) box(g, x > 0.5 ? 'ply' : 'concrete', w, 0.26, 0.5, x, 1.4, z, 0.04, t);
}
{ const g = 'cs_heap'; // tipped sand
  const n = 14, ring = (r, y, k) => range(n).map((i) => { const a = i / n * Math.PI * 2, w = 1 + Math.sin(i * 2.7 + k) * 0.09; return [Math.cos(a) * 3.5 * r * w, y, Math.sin(a) * 2.95 * r * w]; });
  const rings = [ring(1, 0.02, 0), ring(0.72, 0.72, 1), ring(0.42, 1.5, 2), ring(0.14, 2.02, 3)], v = [...rings.flat(), [0, 2.12, 0]];
  for (const [m, k] of [['sand', 0], ['sand_hi', 1], ['sand_lo', 2]]) { const f = []; for (const r of range(3)) for (const i of range(n)) if ((i * 5 + r * 2) % 3 === k) f.push([r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i]); for (const i of range(n)) if (i % 3 === k) f.push([3 * n + i, 3 * n + (i + 1) % n, 4 * n]); sheet(g, m, v, f, (p) => [p[0], 2, p[2]]); }
}
{ const g = 'cs_floodlight'; // a lamp mast on its generator
  box(g, 'metal_amber', 1.05, 0.72, 1.05, 0, 0.62, 0, 0.04); box(g, 'metal_dark', 1.1, 0.12, 1.1, 0, 0.22, 0); for (const i of range(4)) box(g, 'dark', 0.6, 0.05, 0.02, 0, 0.45 + i * 0.12, 0.535); for (const s of [-1, 1]) { turned(g, 'rubber', 'x', [s * 0.55 - 0.08, 0.24, 0], [[0, 0.24], [0.16, 0.24]], 10); for (const z of [-1, 1]) box(g, 'metal_dark', 0.12, 0.2, 0.12, s * 0.45, 0.1, z * 0.45); }
  box(g, 'metal_steel', 0.15, 3.4, 0.15, 0, 2.6, 0); box(g, 'metal_steel', 0.1, 3.1, 0.1, 0, 5.6, 0); box(g, 'metal_dark', 1.5, 0.1, 0.12, 0, 7.05, 0); box(g, 'metal_dark', 0.12, 0.1, 1.5, 0, 7.05, 0);
  for (const [x, z] of [[-0.6, 0], [0.6, 0], [0, -0.6], [0, 0.6]]) { const o = [Math.sign(x), Math.sign(z)]; box(g, 'metal_dark', o[0] ? 0.3 : 0.72, 0.5, o[1] ? 0.3 : 0.72, x, 7.35, z, 0.03); box(g, 'glow_white', o[0] ? 0.05 : 0.6, 0.38, o[1] ? 0.05 : 0.6, x + o[0] * 0.17, 7.32, z + o[1] * 0.17); }
}
{ const g = 'cs_barrier';
  for (const s of [-1, 1]) for (const z of [-1, 1]) rod(g, 'metal_dark', [s * 0.95, 0.02, z * 0.24], [s * 0.95, 0.98, 0], 0.06); for (const y of [0.45, 0.8]) for (const i of range(6)) box(g, i % 2 ? 'white' : 'red', 0.4, 0.22, 0.05, -1 + i * 0.4, y, 0.04);
  for (const s of [-1, 1]) { box(g, 'dark', 0.12, 0.08, 0.12, s * 0.95, 1.0, 0); box(g, 'glow_amber', 0.16, 0.17, 0.1, s * 0.95, 1.12, 0, 0.02); }
}
{ const g = 'cs_blocks';
  box(g, 'wood_lo', 1.3, 0.12, 1.1, 0, 0.06, 0); for (const y of range(4)) for (const i of range(3)) box(g, (i + y) % 3 ? 'block' : 'block_lo', 0.41, 0.265, 1.04, -0.43 + i * 0.43, 0.26 + y * 0.28, 0, 0.012); for (const x of [-0.3, 0.3]) box(g, 'metal_blue_lo', 0.05, 1.13, 1.06, x, 0.68, 0);
}
{ const g = 'cs_timber'; for (const x of [-1.1, 1.1]) box(g, 'wood_lo', 0.14, 0.1, 1.25, x, 0.05, 0); for (const y of range(5)) for (const i of range(4)) box(g, ['wood', 'ply', 'ply_hi', 'wood_lo'][(i * 3 + y) % 4], 3 + Math.sin(i * 7 + y * 3) * 0.12, 0.14, 0.28, Math.sin(i + y * 2) * 0.06, 0.18 + y * 0.155, -0.45 + i * 0.3); }
{ const g = 'cs_rebar'; for (const x of [-2, 0, 2]) box(g, 'wood_lo', 0.14, 0.12, 1.1, x, 0.06, 0); for (const [y, n] of [[0.17, 9], [0.27, 8], [0.37, 6]]) for (const i of range(n)) box(g, (i + n) % 3 ? 'bar' : 'rust', 6 + Math.sin(i * 5 + n) * 0.2, 0.075, 0.075, Math.sin(i * 3) * 0.1, y, (i - (n - 1) / 2) * 0.11); for (const x of [-1.5, 1.5]) box(g, 'metal_steel', 0.05, 0.36, 1, x, 0.27, 0); }
{ const g = 'cs_fuel'; // a stores tank in its cradle
  turned(g, 'tarp', 'x', [-0.95, 1.05, 0], [[0, 0.4], [0.08, 0.55], [1.82, 0.55], [1.9, 0.4]], 12); for (const x of [-0.65, 0.65]) { for (const s of [-1, 1]) rod(g, 'metal_dark', [x, 0, s * 0.6], [x, 0.95, s * 0.5], 0.09); box(g, 'metal_dark', 0.09, 0.09, 1.1, x, 0.5, 0); } turned(g, 'metal_steel', 'y', [0.3, 1.55, 0], [[0, 0.12], [0.12, 0.12]], 8); path(g, 'dark', [[0.95, 0.8, 0], [1.05, 0.5, 0.1], [0.95, 0.2, 0.3]], 0.06, 0.06, [0, 0, 1]); box(g, 'red', 0.5, 0.3, 0.02, 0, 1.05, 0.56);
}
{ const g = 'cs_jersey'; const cut = [[-0.3, 0], [0.3, 0], [0.3, 0.1], [0.16, 0.36], [0.1, 0.82], [-0.1, 0.82], [-0.16, 0.36], [-0.3, 0.1]]; prism(g, 'pale', cut, -1.49, 1.49); for (const s of [-1, 1]) for (const i of range(3)) box(g, 'red', 0.5, 0.13, 0.02, -1 + i, 0.6, s * 0.138); }
{ const g = 'cs_digger'; // tracked excavator at rest, bucket on the ground towards +x
  for (const s of [-1, 1]) { prism(g, 'rubber', [[0, 0.16], [0.16, 0], [0.62, 0], [0.62, 0.72], [0, 0.72]].map(([a, y]) => [s * 0.75 + s * a * 0.8, y]), -1.75 - 0.8, 1.35 - 0.8); for (const i of range(5)) turned(g, 'metal_dark', 'z', [-2.1 + i * 0.62, 0.36, s * 1.24], [[0, 0.24], [s * 0.05, 0.22]], 10); for (const i of range(9)) box(g, 'dark', 0.14, 0.05, 0.55, -2.4 + i * 0.36, 0.74, s * 1.02); }
  turned(g, 'metal_dark', 'y', [-0.95, 0.6, 0], [[0, 0.7], [0.32, 0.7]], 12); box(g, 'metal_crane', 3, 0.95, 2.3, -1.4, 1.42, 0, 0.08); box(g, 'metal_dark', 0.7, 0.75, 2.2, -2.75, 1.4, 0, 0.12); for (const i of range(5)) box(g, 'dark', 0.9, 0.05, 0.02, -1.9, 1.15 + i * 0.13, 1.16); box(g, 'metal_crane_lo', 1.3, 0.1, 1.2, -2.05, 1.94, -0.45, 0.02);
  box(g, 'metal_crane', 1.35, 0.12, 1.02, -0.6, 2.86, 0.6, 0.03); box(g, 'gloss_glass', 1.2, 0.88, 0.9, -0.6, 2.36, 0.6); for (const x of [-1.22, 0.02]) for (const z of [0.13, 1.07]) box(g, 'metal_crane', 0.09, 0.95, 0.09, x, 2.35, z);
  path(g, 'metal_crane', [[0.05, 1.5, -0.35], [1.3, 2.95, -0.35], [2.5, 2.8, -0.35]], 0.42, 0.34, [0, 0, 1]); path(g, 'metal_crane', [[2.35, 3, -0.35], [3, 0.95, -0.35]], 0.3, 0.26, [0, 0, 1]); for (const [a, b] of [[[0.35, 1.3], [1.25, 2.6]], [[1.5, 3.2], [2.4, 3.15]]]) for (const s of [-1, 1]) rod(g, 'metal_steel', [a[0], a[1], -0.35 + s * 0.12], [b[0], b[1], -0.35 + s * 0.12], 0.1);
  loft(g, 'metal_dark', [-0.85, 0.15].map((z) => [[2.55, 0.1, z], [3.1, 0.02, z], [3.42, 0.35, z], [3.3, 1.0, z], [2.95, 0.98, z], [2.85, 0.45, z]])); for (const z of [-0.75, -0.45, -0.15, 0.08]) box(g, 'metal_steel', 0.28, 0.07, 0.12, 2.46, 0.08, z);
}

{ const g = 'cs_silo'; // a cement silo on legs, 8.6 m
  turned(g, 'pale', 'y', [0, 2.2, 0], [[0, 0.3], [1.3, 1.3], [5.6, 1.3], [6.2, 0.7], [6.25, 0.3]], 14); for (const y of [3.5, 5.1, 6.7]) turned(g, 'metal_steel', 'y', [0, y, 0], [[0, 1.3], [0.01, 1.34], [0.12, 1.34], [0.13, 1.3]], 14); turned(g, 'metal_blue', 'y', [0, 5.3, 0], [[0, 1.3], [0.01, 1.32], [1.2, 1.32], [1.21, 1.3]], 14);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { rod(g, 'metal_amber', [x * 1.05, 0, z * 1.05], [x * 0.95, 4, z * 0.95], 0.17); box(g, 'concrete', 0.5, 0.12, 0.5, x * 1.05, 0.06, z * 1.05); }
  for (const s of [-1, 1]) { rod(g, 'metal_amber', [-1.05, 0.5, s * 1.03], [1, 2.6, s * 0.98], 0.1); rod(g, 'metal_amber', [s * 1.03, 0.5, 1.05], [s * 0.98, 2.6, -1], 0.1); rod(g, 'metal_steel', [s * 0.2, 0.1, 1.6], [s * 0.2, 8.2, 1.45], 0.05); } for (const i of range(16)) box(g, 'metal_steel', 0.4, 0.04, 0.04, 0, 0.5 + i * 0.5, 1.58 - i * 0.0095); turned(g, 'metal_dark', 'y', [0, 1.7, 0], [[0, 0.2], [0.55, 0.3]], 8);
}
{ const g = 'cs_flag'; // a pole with an orange pennant and a lamp on top
  box(g, 'concrete', 0.5, 0.2, 0.5, 0, 0.1, 0); box(g, 'white', 0.11, 4.7, 0.11, 0, 2.5, 0); for (const y of [0.9, 1.9]) box(g, 'red', 0.13, 0.5, 0.13, 0, y, 0);
  for (const s of [-1, 1]) sheet(g, 'poster_a', [[0, 4.7, s * 0.012], [0, 3.6, s * 0.012], [-0.8, 3.95, 0.12 + s * 0.012], [-1.7, 4.2, -0.05 + s * 0.012], [-0.8, 4.45, 0.12 + s * 0.012]], [[0, 1, 2, 3, 4]], () => [0, 0, s]); box(g, 'glow_amber', 0.26, 0.28, 0.26, 0, 4.98, 0, 0.04);
}
{ const g = 'cs_tower', a = 1.2; // a scaffold tower on wheels: three lifts of boards, half sheeted
  for (const x of [-a, a]) for (const z of [-a, a]) { box(g, 'metal_steel', 0.1, 7.3, 0.1, x, 3.75, z); box(g, 'rubber', 0.16, 0.26, 0.2, x, 0.13, z); }
  for (const [i, y] of [2.2, 4.3, 6.4].entries()) { for (const k of range(5)) box(g, k % 2 ? 'wood' : 'wood_lo', 2.4, 0.07, 0.44, 0, y, -0.96 + k * 0.48);
    for (const s of [-1, 1]) { for (const h of i === 2 ? [0.5, 0.9] : [-0.1]) { box(g, 'metal_amber', 2.4, 0.07, 0.07, 0, y + h, s * a); box(g, 'metal_amber', 0.07, 0.07, 2.4, s * a, y + h, 0); }
      rod(g, 'metal_steel', [-a * s, y - 2, s * a], [a * s, y - 0.1, s * a], 0.06); rod(g, 'metal_steel', [s * a, y - 2, a * s], [s * a, y - 0.1, -a * s], 0.06); } }
  for (const s of [-1, 1]) box(g, 'metal_dark', 0.05, 6.4, 0.05, 0.6 + s * 0.2, 3.3, 1.28); for (const y of range(14)) box(g, 'metal_dark', 0.4, 0.04, 0.04, 0.6, 0.35 + y * 0.45, 1.28);
  for (const [nx, nz] of [[-1, 0], [0, -1]]) for (const o of [0, 0.012]) sheet(g, o ? 'tarp' : 'tarp_lo', range(6).flatMap((i) => [[2.25, 0], [4.25, 0.12]].map(([y, k]) => { const t = -1.2 + i * 0.48, d = 1.26 + (i % 2) * 0.07 + (i % 2) * k + o; return nx ? [-d, y, t] : [t, y, -d]; })), range(5).map((i) => [i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]), () => o ? [nx, 0, nz] : [-nx, 0, -nz]);
  box(g, 'block', 0.8, 0.4, 0.5, -0.5, 6.64, -0.5); turned(g, 'metal_blue', 'y', [0.6, 6.44, 0.5], [[0, 0.22], [0.5, 0.22]], 10);
}
{ const g = 'cs_panels'; // ply shutters leaning on a frame, their ribs to the back
  for (const [k, s] of [[0, 1], [1, 1], [2, -1]]) for (const i of range(3)) { const z = s * (0.62 - k % 2 * 0.17), x = -1.32 + i * 1.32 + k * 0.03, h = 2.85 - ((i * 2 + k) % 3) * 0.22;
    rod(g, ['ply', 'ply_hi', 'ply_lo'][(i + k) % 3], [x, 0.05, z], [x, h, z - s * 0.44], 1.26, 0.06, [1, 0, 0]); for (const u of [0.28, 0.72]) box(g, 'metal_amber', 1.24, 0.09, 0.07, x, h * u, z - s * (0.44 * u - 0.05)); }
  for (const x of [-1.95, 0, 1.95]) { rod(g, 'metal_dark', [x, 0, 0.45], [x, 2.7, 0], 0.09); rod(g, 'metal_dark', [x, 0, -0.45], [x, 2.7, 0], 0.09); }
}
// the painted board by the jump gate: RAMP, a car leaving a kicker, and an arrow to the left or right
const GLYPH = { R: ['1110', '1001', '1001', '1110', '1010', '1001', '1001'], A: ['0110', '1001', '1001', '1111', '1001', '1001', '1001'], M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], P: ['1110', '1001', '1001', '1110', '1000', '1000', '1000'] };
for (const [g, d] of [['cs_board_l', -1], ['cs_board_r', 1]]) {
  for (const x of [-1.2, 1.2]) { box(g, 'wood', 0.14, 3.7, 0.12, x, 1.85, -0.09); rod(g, 'wood_lo', [x, 0.05, -1.0], [x, 2, -0.12], 0.1); box(g, 'pale_lo', 0.36, 0.2, 0.4, x, 0.1, -0.95); }
  box(g, 'ply', 3, 2.5, 0.06, 0, 2.45, 0); box(g, 'hazard', 2.94, 2.44, 0.02, 0, 2.45, 0.04); box(g, 'white', 2.74, 2.24, 0.02, 0, 2.45, 0.052);
  const u = 0.118, y0 = 3.44, rows = 7; let x = -(19 + 0) * u / 2 - u / 2;
  for (const c of 'RAMP') { const w = GLYPH[c][0].length; for (const r of range(rows)) for (const m of GLYPH[c][r].matchAll(/1+/g)) box(g, 'dark', m[0].length * u, u * 1.02, 0.014, x + (m.index + m[0].length / 2) * u, y0 - r * u, 0.066); x += (w + 1) * u; }
  const flat = (mat, pts, z = 0.076) => sheet(g, mat, pts.map(([a, b]) => [a * d, b, z]), [pts.map((_, i) => i)], () => [0, 0, 1]);
  flat('red', [[-1.2, 1.8], [-0.7, 1.8], [-0.7, 1.95]]); flat('red', [[-0.7, 1.8], [-0.2, 1.8], [-0.2, 2.3], [-0.7, 1.95]]); // the kicker
  const [ca, sa] = [Math.cos(0.32), Math.sin(0.32)], car = (pts, m, z) => flat(m, pts.map(([a, b]) => [0.5 + (a * ca - b * sa) * 1.25, 2.12 + (a * sa + b * ca) * 1.25]), z);
  car([[-0.46, 0], [0.46, 0], [0.46, 0.13], [-0.46, 0.15]], 'dark'); car([[-0.3, 0.14], [0.22, 0.14], [0.1, 0.3], [-0.2, 0.3]], 'dark'); for (const a of [-0.28, 0.28]) car(range(8).map((i) => [a + Math.cos(i * Math.PI / 4) * 0.1, Math.sin(i * Math.PI / 4) * 0.1 - 0.03]), 'dark', 0.08);
  flat('red', [[-1.1, 1.46], [0.6, 1.46], [0.6, 1.62], [-1.1, 1.62]]); flat('red', [[0.6, 1.36], [1.15, 1.54], [0.6, 1.72]]);
  for (const a of [-0.8, 0.8]) { rod(g, 'metal_dark', [a, 3.7, 0], [a, 3.95, 0.5], 0.05); box(g, 'metal_dark', 0.7, 0.1, 0.24, a, 3.97, 0.55); box(g, 'glow_warm', 0.62, 0.05, 0.18, a, 3.9, 0.55); }
}
{ const g = 'cs_gate_string', L = 17.2, n = 14; // bulbs on a wire between two scaffold poles, over the jump gate
  const y = (t) => 6 - 1.0 * (1 - (2 * t - 1) ** 2);
  for (const s of [-1, 1]) { box(g, 'metal_amber', 0.14, 6.2, 0.14, s * L / 2, 3.1, 0); rod(g, 'metal_steel', [s * (L / 2 + 0.05), 4.6, 0], [s * (L / 2 + 1.6), 0.9, 0], 0.07); }
  for (const i of range(n)) rod(g, 'metal_dark', [L * (i / n - 0.5), y(i / n), 0], [L * ((i + 1) / n - 0.5), y((i + 1) / n), 0], 0.05);
  for (const i of range(n)) { const t = (i + 0.5) / n; box(g, 'metal_dark', 0.1, 0.12, 0.1, L * (t - 0.5), y(t) - 0.06, 0); turned(g, 'glow_warm', 'y', [L * (t - 0.5), y(t) - 0.38, 0], [[0, 0.07], [0.08, 0.15], [0.2, 0.14], [0.27, 0.05]], 7); }
}
{ const g = 'cs_litter'; // offcuts, a spilt sack and rubble, trodden into the sand
  for (const [m, w, x, z, t] of [['ply_lo', 1.9, -0.3, 0.2, 0.2], ['wood', 1.5, 0.3, -0.3, -0.5], ['wood_lo', 1.1, -0.7, -0.5, 1.1]]) box(g, m, w, 0.05, 0.2, x, 0.04, z, 0, t);
  for (const [m, w, x, z, t] of [['pale', 0.6, 1, 0.5, 0.5], ['cream', 0.55, 1.25, 0.1, -0.3]]) box(g, m, w, 0.16, 0.36, x, 0.09, z, 0.04, t);
  for (const i of range(9)) box(g, i % 2 ? 'block' : 'concrete_lo', 0.12 + (i % 3) * 0.07, 0.11, 0.14, Math.sin(i * 2.4) * (0.6 + i * 0.12), 0.06, Math.cos(i * 1.9) * (0.4 + i * 0.09), 0, i);
}
{ const g = 'cs_truss', L = 8; // two steel lattice girders, one on the other
  for (const x of [-2.6, 2.6]) box(g, 'wood_lo', 0.2, 0.14, 2, x, 0.07, 0);
  for (const [y0, m] of [[0.14, 'metal_dark'], [1.26, 'metal_steel']]) { const w = 0.75, h = 0.98; for (const z of [-w, w]) for (const y of [y0 + 0.07, y0 + h]) box(g, m, L, 0.13, 0.13, 0, y, z);
    for (const i of range(7)) { const x = -L / 2 + (i + 0.5) * L / 7, d = L / 14; for (const z of [-w, w]) rod(g, m, [x - d, i % 2 ? y0 + 0.07 : y0 + h, z], [x + d, i % 2 ? y0 + h : y0 + 0.07, z], 0.08); box(g, m, 0.08, 0.08, w * 2, x - d + 0.04, y0 + h, 0); } }
}

/* ---------------- the fence: 3 m bays along x, street side +z ---------------- */
for (const [g, h] of [['cs_hoarding_a', 2.4], ['cs_hoarding_b', 2.52]]) {
  const n = 10, w = 3 / n; // ribbed sheet
  for (const i of range(n)) { const x = -1.5 + i * w; const m = ['metal_blue', 'metal_blue_hi', 'metal_blue', 'metal_blue_lo', 'metal_blue'][(i * 2 + (h > 2.5 ? 1 : 0)) % 5];
    const p = [[x, 0.02], [x + w * 0.2, 0.09], [x + w * 0.65, 0.09], [x + w * 0.85, 0.02], [x + w, 0.02]];
    sheet(g, m, p.flatMap(([a, z]) => [[a, 0.06, z], [a, h, z]]), range(4).map((k) => [2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1]), () => [0, 0, 1]); }
  sheet(g, 'metal_blue_lo', [[-1.5, 0.06, 0], [1.5, 0.06, 0], [1.5, h, 0], [-1.5, h, 0]], [[0, 1, 2, 3]], () => [0, 0, -1]);
  sheet(g, 'stain', [[-1.5, 0.06, 0.096], [1.5, 0.06, 0.096], [1.5, 0.24, 0.096], [0.7, 0.3, 0.096], [0.1, 0.2, 0.096], [-0.8, 0.32, 0.096], [-1.5, 0.24, 0.096]], [[0, 1, 2, 3, 4, 5, 6]], () => [0, 0, 1]);
  box(g, 'metal_blue_lo', 3, 0.07, 0.15, 0, h, 0.035); for (const y of [0.45, 1.9]) box(g, 'wood_lo', 3, 0.12, 0.07, 0, y, -0.045);
  box(g, 'wood', 0.11, h - 0.1, 0.11, 1.44, h / 2 - 0.05, -0.12);
}
{ const g = 'cs_posters'; for (const [x, w, y, h, m] of [[-0.85, 0.7, 1.25, 1, 'poster_a'], [-0.1, 0.66, 1.3, 0.95, 'poster_b'], [0.62, 0.68, 1.22, 1, 'poster_c']]) { box(g, 'white', w + 0.06, h + 0.06, 0.012, x, y, 0.1); box(g, m, w, h, 0.012, x, y, 0.108); box(g, 'white', w * 0.7, h * 0.12, 0.012, x, y + h * 0.3, 0.114); box(g, 'dark', w * 0.5, h * 0.34, 0.012, x, y - h * 0.08, 0.114); } }
{ const g = 'cs_wall'; // white-painted blocks, 3 m, 1.05 high
  box(g, 'joint', 2.99, 0.92, 0.33, 0, 0.46, 0); for (const r of range(3)) for (const i of range(r % 2 ? 5 : 4)) { const w = r % 2 && (i === 0 || i === 4) ? 0.375 : 0.75, x = r % 2 ? (i === 0 ? -1.3125 : i === 4 ? 1.3125 : -1.5 + i * 0.75) : -1.125 + i * 0.75; box(g, (i * 2 + r) % 4 ? 'pale' : 'pale_lo', w - 0.03, 0.28, 0.37, x, 0.155 + r * 0.305, 0); }
  box(g, 'white', 3, 0.12, 0.44, 0, 0.99, 0);
  sheet(g, 'stain', [[-1.5, 0.01, 0.19], [1.5, 0.01, 0.19], [1.5, 0.2, 0.19], [0.9, 0.23, 0.19], [0.2, 0.15, 0.19], [-0.5, 0.25, 0.19], [-1.1, 0.17, 0.19], [-1.5, 0.2, 0.19]], [[0, 1, 2, 3, 4, 5, 6, 7]], () => [0, 0, 1]);
}
{ const g = 'cs_gatepost'; box(g, 'metal_dark', 0.24, 2.7, 0.24, 0, 1.35, 0, 0.02); for (const i of range(3)) box(g, i % 2 ? 'dark' : 'hazard', 0.26, 0.3, 0.26, 0, 0.35 + i * 0.3, 0); box(g, 'hazard', 0.26, 0.3, 0.26, 0, 0.95, 0); box(g, 'glow_amber', 0.24, 0.22, 0.24, 0, 2.79, 0, 0.04); }

await ba.asset.export(await finish(params.out));

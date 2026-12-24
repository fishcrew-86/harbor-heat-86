// Bars, arcades, plants, statues and showpieces for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session furniture_leisure script --params '{"out":"<abs path>/src/assets/models/art/furniture_leisure.glb"}' art/baku/furniture_leisure.js
// Each group is one model on its own origin: base on y = 0, front to +z. furnitureArtLeisure.ts places and tints them.
import bpy from 'bpy';
import { kit } from './kit.js';
await ba.session.reset({});
const K = kit({
  // recoloured to suit the room
  seat: 0xb0543a, wood: 0x7a4a2b, wood_dark: 0x54301c, trim: 0x3a2a20, top: 0xe6ddc8, metal_trim: 0xb8923e, body: 0x2f86a8, body_dark: 0x1c5268, bloom: 0xe2587a, bloom_dark: 0xb03c5c,
  black: 0x1c1d22, dark: 0x34343c, grey: 0x7c7f84, cream: 0xe9dec0, white: 0xf4eedd, stone: 0xb9b0a0, stone_dark: 0x968c7c, soil: 0x3a2c22, red: 0xc23a30, orange: 0xe5812b, gold: 0xe0b04a,
  navy: 0x2a3a6e, brown: 0x6b4630, felt: 0x2f7a55, felt_dark: 0x225c40, paper: 0xf2ead4,
  leaf: 0x4a8250, leaf_dark: 0x3a6a42, leaf_light: 0x6a9c58, frond: 0x4b8048, frond_light: 0x74a055, fern: 0x568a42, fern_light: 0x80ab58, stem: 0x6d7a45, bark: 0x7d5c3c, terracotta: 0xb5653f, basket: 0xc09a62, basket_dark: 0x94703f,
  metal_steel: 0x9aa3a8, metal_chrome: 0xd5dadd, metal_dark: 0x4a4f55, metal_iron: 0x3f5a52, metal_brass: 0xc79a45,
  gloss_red: 0xb8332c, gloss_black: 0x1b1c20, gloss_green: 0x2f6a44, gloss_amber: 0xb8722c, gloss_clear: 0xb9d3d2, gloss_cream: 0xefe4c8, gloss_blue: 0x2f5f9a, gloss_yellow: 0xe8b53a, gloss_ocean: 0x2f6a80, gloss_land: 0xc2a765, gloss_land_dark: 0xa58c4c,
  glow_screen: 0x0d2a3a, glow_mint: 0x5fe3ae, glow_gold: 0xffc857, glow_aqua: 0x36c8c4, glow_pink: 0xf0609a, glow_orange: 0xf28b3a, glow_white: 0xfff1cf, glow_lamp: 0xffd98c, glow_water: 0x3a8fa3, glow_ripple: 0x63b0bd, glow_red: 0xe2463c, glow_sky: 0x2b2f78, glow_road: 0x3c3c4c,
  tile: 0xd8dcd2, tile_blue: 0x3a7f9c, glass_pane: 0xbfe0dc, glass_prism: 0xd3efe6,
  clay: 0xa8714b, clay_light: 0xbd8860, clay_dark: 0x87563a, gloss_film: 0x22262e, tape: 0x2f6fa8,
  skin: 0xebe5d3, stripe: 0xc0392f, tyre: 0x1c1c1e, plane_trim: 0x2d323b, gloss_glass: 0x2a3c4a,
});
const { mesh, box, prism, turned, rod, path, loft, sheet, body, letters, finish } = K;
const PI = Math.PI, SIDES = [-1, 1], up = (n) => [...Array(n).keys()];

// ---- helpers
/** Everything drawn by fn, scaled about the origin */
function scaled(k, fn) {
  const before = new Set(Array.from(bpy.data.objects).map((o) => o.name));
  fn();
  for (const o of Array.from(bpy.data.objects)) if (!before.has(o.name)) for (const v of o.data.vertices) v.co = [v.co[0] * k, v.co[1] * k, v.co[2] * k];
}
/** Thin things seen from both sides, such as leaves: a front and a back skin with their own corners */
function thin(g, mat, verts, faces, back = mat) {
  const out = (f) => { const [a, b, c] = f.map((i) => verts[i]), u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
  for (const [m, list] of [[mat, faces], [back, faces.map((f) => [...f].reverse())]]) { let i = 0; sheet(g, m, verts, list, () => out(list[i++])); } // each face's own way round is kept
}
/** A flat working surface from a up to b, both [z, y]: rect() lays coloured shapes on it, u along x and v up the slope */
function plane(a, b) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dz = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
  const at = (u, v, o = 0) => [u, a[1] + dy * v - dz * o, a[0] + dz * v + dy * o];
  const poly = (g, mat, pts, o = 0.004) => sheet(g, mat, pts.map(([u, v]) => at(u, v, o)), [up(pts.length)], () => [0, -dz, dy]);
  const rect = (g, mat, u0, v0, u1, v1, o) => poly(g, mat, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], o);
  return { at, poly, rect, len };
}
const disc = (g, mat, axis, x, y, z, r, l, n = 12) => turned(g, mat, axis, [x, y, z], [[-l / 2, r], [l / 2, r]], n);
const ball = (g, mat, x, y, z, r, seg = 8, rows = 4, squash = 1) => turned(g, mat, 'y', [x, y, z], up(rows).map((i) => { const a = (i / (rows - 1) - 0.5) * PI * 0.86; return [Math.sin(a) * r * squash, Math.cos(a) * r]; }), seg);
/** A turned wall without end caps, for pots and glass; inward shows its inside */
const wall = (g, mat, prof, seg, [x, z] = [0, 0], inward = 1) => sheet(g, mat, prof.flatMap(([y, r]) => up(seg).map((i) => { const a = ((i + 0.5) / seg) * 2 * PI; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; })),
  up(prof.length - 1).flatMap((k) => up(seg).map((i) => [k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i])), (p) => [(p[0] - x) * inward, 0.02, (p[2] - z) * inward]);
const lid = (g, mat, y, r, seg, [x, z] = [0, 0]) => sheet(g, mat, up(seg).map((i) => { const a = ((i + 0.5) / seg) * 2 * PI; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; }), [up(seg)], () => [0, 1, 0]);
/** A ring of round bar: u and w are the unit directions it lies in */
function hoop(g, mat, [x, y, z], R, r, u, w, seg = 20, n = 6) {
  const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const v = up(seg).flatMap((i) => { const a = (i / seg) * 2 * PI; return up(n).map((j) => { const b = (j / n) * 2 * PI, q = R + Math.cos(b) * r, d = Math.sin(b) * r; return [x, y, z].map((o, k) => o + (u[k] * Math.cos(a) + w[k] * Math.sin(a)) * q + c[k] * d); }); });
  const f = up(seg).flatMap((i) => up(n).map((j) => [i * n + j, i * n + (j + 1) % n, ((i + 1) % seg) * n + (j + 1) % n, ((i + 1) % seg) * n + j]));
  return mesh(g, mat, v, f);
}
/** Bar with three sides, for stalks and wires that are only ever thin */
const stalk = (g, mat, a, b, r) => loft(g, mat, [a, b].map(([x, y, z]) => up(3).map((i) => [x + Math.cos(i * 2.094) * r, y, z + Math.sin(i * 2.094) * r])));
const GLYPH = { T: [7, 2, 2, 2, 2], I: [7, 2, 2, 2, 7], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], N: [5, 7, 7, 5, 5], O: [7, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], A: [2, 5, 7, 5, 5], U: [5, 5, 5, 5, 7], R: [6, 5, 6, 5, 5], B: [6, 5, 6, 5, 6], S: [7, 4, 7, 1, 7], H: [5, 5, 7, 5, 5], C: [7, 4, 4, 4, 7] };
/** Square lettering on a plane(), centred on u, `px` metres to a dot */
function title(g, mat, F, text, v0, px, o) {
  let u = (-(text.length * 4 - 1) * px) / 2;
  for (const ch of text) {
    GLYPH[ch].forEach((row, r) => { for (let c = 0; c < 3;) { if (!(row >> (2 - c) & 1)) { c++; continue; } let e = c; while (e < 3 && row >> (2 - e) & 1) e++; F.rect(g, mat, u + c * px, v0 + (4 - r) * px, u + e * px, v0 + (5 - r) * px, o); c = e; } });
    u += 4 * px;
  }
}

// ---- Bar: as many 0.8 m fronts as fit between two ends, then things to stand on it
{
  const g = 'leisure_bar_front';
  box(g, 'trim', 0.8, 0.1, 0.56, 0, 0.05, -0.02);
  box(g, 'wood', 0.8, 0.92, 0.05, 0, 0.56, 0.305);
  box(g, 'wood_dark', 0.8, 0.05, 0.08, 0, 0.125, 0.325, 0.01);
  box(g, 'wood_dark', 0.8, 0.05, 0.09, 0, 1.0, 0.335, 0.012);
  box(g, 'wood_dark', 0.6, 0.62, 0.02, 0, 0.56, 0.335);
  box(g, 'wood', 0.52, 0.54, 0.035, 0, 0.56, 0.342, 0.016);
  box(g, 'wood_dark', 0.07, 0.82, 0.04, -0.4, 0.56, 0.345, 0.012);
  box(g, 'wood', 0.8, 0.035, 0.6, 0, 0.42, -0.02); // staff side: a shelf of clean glasses
  box(g, 'top', 0.8, 0.06, 0.8, 0, 1.085, 0);
  box(g, 'wood_dark', 0.8, 0.075, 0.06, 0, 1.09, 0.415, 0.02);
  turned(g, 'metal_trim', 'x', [-0.4, 0.2, 0.42], [[0, 0.022], [0.8, 0.022]], 8);
  rod(g, 'metal_trim', [-0.4, 0.2, 0.42], [-0.4, 0.15, 0.33], 0.03);
  for (const x of [-0.24, -0.08, 0.08, 0.24]) turned(g, 'gloss_clear', 'y', [x, 0.44, -0.2], [[0, 0.028], [0.13, 0.038]], 6);
  const e = 'leisure_bar_end'; // the right-hand end; turned about for the left
  box(e, 'trim', 0.05, 0.1, 0.56, 0, 0.05, -0.02);
  box(e, 'wood', 0.05, 0.96, 0.64, 0, 0.57, 0.01, 0.008);
  for (const z of [-0.14, 0.16]) { box(e, 'wood_dark', 0.02, 0.66, 0.25, 0.026, 0.56, z); box(e, 'wood', 0.03, 0.58, 0.18, 0.03, 0.56, z, 0.012); }
  box(e, 'wood_dark', 0.03, 0.05, 0.68, 0.026, 1.02, 0.01, 0.01);
  box(e, 'wood_dark', 0.05, 0.075, 0.89, 0.025, 1.09, 0, 0.018);
  // the back bar's favourites on a tray
  const b = 'leisure_bottles';
  box(b, 'wood_dark', 0.52, 0.02, 0.17, 0, 0.01, 0);
  const bottle = (mat, cap, x, z, h, r) => {
    turned(b, mat, 'y', [x, 0.02, z], [[0, r * 0.94], [h * 0.56, r], [h * 0.7, r * 0.42], [h * 0.92, r * 0.36]], 8);
    turned(b, 'cream', 'y', [x, 0.02 + h * 0.16, z], [[0, r * 1.04], [h * 0.26, r * 1.04]], 8);
    turned(b, cap, 'y', [x, 0.02 + h * 0.92, z], [[0, r * 0.42], [h * 0.1, r * 0.42]], 6);
  };
  bottle('gloss_green', 'gold', -0.19, 0, 0.33, 0.042); bottle('gloss_amber', 'black', -0.07, 0.02, 0.29, 0.046);
  bottle('gloss_clear', 'red', 0.05, -0.02, 0.34, 0.038); bottle('gloss_red', 'gold', 0.17, 0.01, 0.27, 0.044);
  // a beer engine: two handles on a brass font, and a drip tray
  const t = 'leisure_bar_tap';
  box(t, 'metal_dark', 0.34, 0.025, 0.2, 0, 0.012, 0.06, 0.006);
  turned(t, 'metal_trim', 'y', [0, 0, -0.05], [[0, 0.06], [0.03, 0.045], [0.2, 0.035]], 10);
  turned(t, 'metal_trim', 'x', [-0.16, 0.24, -0.05], [[0, 0.03], [0.02, 0.045], [0.3, 0.045], [0.32, 0.03]], 10);
  for (const x of SIDES) {
    rod(t, 'metal_chrome', [x * 0.09, 0.24, -0.02], [x * 0.09, 0.22, 0.06], 0.022); rod(t, 'metal_chrome', [x * 0.09, 0.23, 0.055], [x * 0.09, 0.15, 0.06], 0.018);
    turned(t, x > 0 ? 'gloss_red' : 'gloss_cream', 'y', [x * 0.09, 0.27, -0.03], [[0, 0.012], [0.04, 0.016], [0.15, 0.026], [0.17, 0.014]], 8);
  }
  const s = 'leisure_bar_setting'; // coaster, a full glass and a bowl of nuts
  turned(s, 'seat', 'y', [-0.1, 0, 0], [[0, 0.055], [0.008, 0.055]], 8);
  turned(s, 'gloss_amber', 'y', [-0.1, 0.01, 0], [[0, 0.03], [0.1, 0.04]], 8); turned(s, 'gloss_cream', 'y', [-0.1, 0.11, 0], [[0, 0.042], [0.022, 0.038]], 8);
  turned(s, 'wood', 'y', [0.12, 0, 0.02], [[0, 0.035], [0.045, 0.075], [0.05, 0.065]], 8); turned(s, 'gloss_land', 'y', [0.12, 0.035, 0.02], [[0, 0.06], [0.03, 0.03]], 7);
}

// ---- Coffee station: cupboard, filter machine, cups
{
  const g = 'leisure_coffee';
  box(g, 'trim', 1.32, 0.08, 0.58, 0, 0.04, -0.02);
  box(g, 'wood', 1.4, 0.79, 0.64, 0, 0.47, -0.02, 0.01);
  for (const x of [-0.455, 0, 0.455]) { box(g, 'wood_dark', 0.44, 0.74, 0.012, x, 0.47, 0.302); box(g, 'wood', 0.415, 0.51, 0.025, x, 0.39, 0.308, 0.01); box(g, 'wood', 0.415, 0.13, 0.025, x, 0.755, 0.308); box(g, 'metal_trim', 0.12, 0.02, 0.025, x, 0.755, 0.33); box(g, 'metal_trim', 0.02, 0.1, 0.025, x + 0.15, 0.54, 0.33); }
  box(g, 'top', 1.44, 0.045, 0.7, 0, 0.885, 0, 0.012);
  box(g, 'top', 1.44, 0.08, 0.03, 0, 0.945, -0.335, 0.008);
  // machine: C-shaped body, two jugs on hotplates
  const x = -0.3, F = plane([0.142, 1.29], [0.142, 1.5]);
  box(g, 'metal_steel', 0.62, 0.06, 0.42, x, 0.94, -0.03, 0.012);
  box(g, 'metal_steel', 0.62, 0.34, 0.16, x, 1.13, -0.16);
  box(g, 'metal_steel', 0.62, 0.22, 0.38, x, 1.39, -0.05, 0.02);
  box(g, 'gloss_black', 0.56, 0.15, 0.012, x, 1.39, 0.142);
  box(g, 'metal_dark', 0.5, 0.025, 0.28, x, 1.512, -0.05);
  F.rect(g, 'red', x - 0.26, 0.05, x + 0.05, 0.075, 0.01); F.rect(g, 'gold', x - 0.26, 0.09, x + 0.05, 0.115, 0.01);
  for (const [i, m] of [[0, 'glow_gold'], [1, 'glow_red'], [2, 'glow_mint']]) F.rect(g, m, x + 0.1 + i * 0.055, 0.08, x + 0.135 + i * 0.055, 0.115, 0.01);
  for (const s of SIDES) {
    const jx = x + s * 0.15;
    turned(g, 'gloss_black', 'y', [jx, 0.97, 0.05], [[0, 0.09], [0.012, 0.09]], 8); // hotplate
    turned(g, 'brown', 'y', [jx, 0.985, 0.05], [[0, 0.075], [0.07, 0.09], [0.09, 0.08]], 8);
    turned(g, 'gloss_clear', 'y', [jx, 1.075, 0.05], [[0, 0.08], [0.055, 0.05], [0.075, 0.055]], 8);
    path(g, s > 0 ? 'orange' : 'gloss_black', [[jx, 1.14, 0.1], [jx, 1.13, 0.165], [jx, 1.03, 0.15]], 0.022, 0.022, [1, 0, 0]);
    turned(g, 'gloss_black', 'y', [jx, 1.235, 0.05], [[0, 0.05], [0.045, 0.085]], 8); // filter basket
  }
  // cups, sugar and a jar of stirrers
  for (const [cx, n] of [[0.2, 3], [0.32, 2]]) for (const i of up(n)) turned(g, i % 2 ? 'cream' : 'white', 'y', [cx, 0.908 + i * 0.045, -0.12], [[0, 0.035], [0.085, 0.046]], 6);
  for (const cx of [0.2, 0.34]) { turned(g, 'white', 'y', [cx, 0.908, 0.1], [[0, 0.036], [0.085, 0.042]], 8); turned(g, 'brown', 'y', [cx, 0.99, 0.1], [[0, 0.036], [0.005, 0.036]], 8); rod(g, 'white', [cx + 0.036, 0.95, 0.1], [cx + 0.066, 0.95, 0.1], 0.045, 0.012, [0, 1, 0]); }
  turned(g, 'gloss_clear', 'y', [0.54, 0.908, -0.1], [[0, 0.055], [0.12, 0.055]], 8); turned(g, 'metal_chrome', 'y', [0.54, 1.028, -0.1], [[0, 0.058], [0.02, 0.05], [0.04, 0.012]], 8);
  for (const i of up(3)) box(g, ['gloss_yellow', 'red', 'paper'][i], 0.14, 0.05, 0.1, 0.54, 0.933 + i * 0.03, 0.1 - i * 0.012);
}

// ---- House plants. Leaves are two skins thick at most, and every plant stays under 400 triangles
const pot = (g, mat, rim, r, h, seg = 10, foot = 0.72) => {
  wall(g, mat, [[0, r * foot], [h * 0.8, r * 0.93]], seg);
  wall(g, rim, [[h * 0.79, r * 0.99], [h, r]], seg); // the rim's underside is too low to see
  wall(g, rim, [[h, r * 0.88], [h - 0.05, r * 0.87]], seg, [0, 0], -1);
  sheet(g, rim, [1, 0.88].flatMap((k) => up(seg).map((i) => { const a = ((i + 0.5) / seg) * 2 * PI; return [Math.sin(a) * r * k, h, Math.cos(a) * r * k]; })), up(seg).map((i) => [i, (i + 1) % seg, seg + (i + 1) % seg, seg + i]), () => [0, 1, 0]);
  lid(g, 'soil', h - 0.04, r * 0.88, seg);
};
const arc = ([x, y, z], yaw, pitch, bend, len, n) => { // points along a drooping stem, and which way is sideways
  const pts = [[x, y, z]]; let p = pitch;
  for (let i = 0; i < n; i++) { const q = pts.at(-1), s = len / n; pts.push([q[0] + Math.sin(yaw) * Math.cos(p) * s, q[1] + Math.sin(p) * s, q[2] + Math.cos(yaw) * Math.cos(p) * s]); p -= bend / n; }
  return { pts, side: [Math.cos(yaw), 0, -Math.sin(yaw)] };
};
const off = (p, s, k, dy = 0) => [p[0] + s[0] * k, p[1] + dy, p[2] + s[2] * k];
/** Broad oval leaf with a crease down the middle */
function blade(g, mat, back, base, yaw, pitch, bend, len, w, lift = 0.025) {
  const { pts: [a, b, c, d], side: s } = arc(base, yaw, pitch, bend, len, 3);
  const v = [a, off(b, s, -w / 2, lift), b, off(b, s, w / 2, lift), off(c, s, -w * 0.42, lift), c, off(c, s, w * 0.42, lift), d];
  thin(g, mat, v, [[0, 2, 1], [0, 3, 2], [1, 2, 5, 4], [2, 3, 6, 5], [4, 5, 7], [5, 6, 7]], back);
}
/** Feathered frond: pairs of leaflets swept forward along a drooping stem */
function frond(g, mats, base, yaw, pitch, bend, len, w, n, droop) {
  const { pts, side: s } = arc(base, yaw, pitch, bend, len, n + 1);
  for (const q of SIDES) {
    const v = [], f = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1], t = pts[Math.min(n + 1, i + 2)], k = w * Math.sin(PI * (0.24 + 0.7 * (i / n)));
      v.push(a, b, off(t, s, q * k, -droop * k)); f.push(q > 0 ? [3 * i, 3 * i + 2, 3 * i + 1] : [3 * i, 3 * i + 1, 3 * i + 2]);
    }
    thin(g, mats[q > 0 ? 0 : 1], v, f);
  }
}
{
  const g = 'leisure_plant_rubber';
  pot(g, 'gloss_cream', 'seat', 0.34, 0.5);
  const stems = [[0.02, -0.02, 1.7, 0], [-0.1, 0.07, 1.3, 2], [0.11, 0.06, 1.06, 4.2]];
  stems.forEach(([x, z, h, a0], k) => {
    const lean = [x + Math.sin(a0) * 0.1, h, z + Math.cos(a0) * 0.1], n = [8, 5, 4][k];
    stalk(g, 'bark', [x, 0.44, z], lean, 0.022);
    for (const i of up(n)) { const t = 0.36 + (0.62 * i) / (n - 1), p = [x, 0.44, z].map((c, j) => c + (lean[j] - c) * t); blade(g, i % 3 === 0 ? 'leaf_dark' : i > n - 3 ? 'leaf_light' : 'leaf', 'leaf_dark', p, a0 + i * 2.4, 0.4 + t * 0.7, 1.0, 0.46 - t * 0.08, 0.26 - t * 0.05); }
  });
  stalk(g, 'terracotta', [0.02, 1.68, 0.08], [0.03, 1.84, 0.08], 0.013); // the red sheath of the next leaf
}
{
  const g = 'leisure_plant_palm';
  pot(g, 'basket', 'basket_dark', 0.36, 0.44, 8);
  wall(g, 'basket_dark', [[0.15, 0.302], [0.2, 0.313]], 8);
  const canes = [[0.05, 0.02, 1.02], [-0.1, 0.05, 0.8], [0.02, -0.11, 0.66]];
  for (const [x, z, h] of canes) wall(g, 'bark', [[0.4, 0.036], [h, 0.02]], 5, [x, z]);
  for (const i of up(10)) {
    const tall = i < 5, [x, z, h] = canes[tall ? 0 : 1 + i % 2], yaw = i * 2.4 + 0.3;
    const pitch = tall ? 1.42 - i * 0.13 : 1.15 - (i - 5) * 0.07, a = [x + Math.sin(yaw) * 0.05, h + 0.12, z + Math.cos(yaw) * 0.05];
    stalk(g, 'stem', [x, h - 0.03, z], a, 0.011);
    frond(g, i % 2 ? ['frond', 'frond_light'] : ['leaf', 'frond'], a, yaw, pitch, 1.75, tall ? 0.92 : 0.7, 0.2, 5, 0.45);
  }
}
{
  const g = 'leisure_plant_fern'; // a glazed bowl in a teak stand
  for (const i of up(4)) { const a = (i + 0.5) * PI / 2, x = Math.sin(a), z = Math.cos(a); rod(g, 'wood', [x * 0.36, 0, z * 0.36], [x * 0.31, 0.62, z * 0.31], 0.045, 0.035, [z, 0, -x]); }
  for (const s of SIDES) rod(g, 'wood_dark', [s * 0.24, 0.26, s * 0.24], [-s * 0.24, 0.262 + s * 0.002, -s * 0.24], 0.04, 0.03, [0, 1, 0]);
  wall(g, 'gloss_cream', [[0.28, 0.17], [0.43, 0.28], [0.58, 0.29]], 9);
  wall(g, 'seat', [[0.43, 0.288], [0.48, 0.292]], 9);
  lid(g, 'leaf_dark', 0.58, 0.29, 9);
  for (const i of up(12)) {
    const top = i < 5, yaw = i * 2.4;
    frond(g, i % 3 === 0 ? ['fern_light', 'fern'] : ['fern', 'leaf_light'], [Math.sin(yaw) * 0.06, 0.62, Math.cos(yaw) * 0.06], yaw, top ? 1.25 : 0.85, top ? 1.7 : 2.3, top ? 0.72 : 0.68, 0.125, 5, 0.25);
  }
}

// ---- Flower stand: stepped timber and buckets of cut flowers
{
  const g = 'leisure_flower_stand';
  for (const [y, z] of [[0.12, 0.2], [0.59, -0.2]]) {
    for (const k of up(4)) box(g, k % 2 ? 'wood' : 'wood_dark', 1, 0.03, 0.092, 0, y - 0.015, z + (k - 1.5) * 0.1);
    box(g, 'wood', 1, y > 0.3 ? 0.12 : 0.06, 0.025, 0, y - (y > 0.3 ? 0.09 : 0.06), z + 0.19, 0.006);
  }
  const e = 'leisure_flower_leg';
  prism(e, 'wood_dark', [[-0.4, 0], [0.4, 0], [0.4, 0.09], [0.02, 0.09], [0.0, 0.56], [-0.4, 0.56]], -0.03, 0.03);
  const bucket = (n) => {
    wall(n, 'metal_steel', [[0, 0.11], [0.26, 0.148]], 8); wall(n, 'metal_chrome', [[0.255, 0.154], [0.29, 0.158]], 8); wall(n, 'metal_dark', [[0.2, 0.13], [0.29, 0.156]], 8, [0, 0], -1); lid(n, 'leaf_dark', 0.24, 0.15, 8);
    const F = plane([0.142, 0.08], [0.164, 0.2]); F.rect(n, 'paper', -0.05, 0, 0.05, 0.08, 0.006); F.rect(n, 'red', -0.035, 0.035, 0.035, 0.05, 0.009);
    for (const i of up(6)) { const { pts: [a, b, c], side } = arc([0, 0.25, 0], i * 1.047 + 0.4, 1.1, 0.9, 0.3, 2); thin(n, i % 2 ? 'leaf' : 'leaf_light', [a, off(b, side, 0.045), c, off(b, side, -0.045)], [[0, 1, 2, 3]], 'leaf_dark'); }
  };
  const heads = (n, f) => { for (const i of up(7)) { const a = i * 2.4 + 0.6, q = i ? 0.09 + (i % 3) * 0.028 : 0.01, y = 0.48 + ((i * 2) % 3) * 0.05 + (i ? 0 : 0.08), p = [Math.sin(a) * q * 1.35, y, Math.cos(a) * q * 1.35]; stalk(n, 'stem', [Math.sin(a) * q * 0.5, 0.24, Math.cos(a) * q * 0.5], p, 0.007); f(p, i); } };
  bucket('leisure_flower_carnation'); heads('leisure_flower_carnation', ([x, y, z], i) => { const m = i % 3 === 2 ? 'bloom_dark' : 'bloom'; turned('leisure_flower_carnation', m, 'y', [x, y - 0.025, z], [[0, 0.022], [0.045, 0.07], [0.09, 0.034]], 6); });
  bucket('leisure_flower_tulip'); heads('leisure_flower_tulip', ([x, y, z], i) => turned('leisure_flower_tulip', i % 3 === 2 ? 'bloom_dark' : 'bloom', 'y', [x, y - 0.02, z], [[0, 0.02], [0.045, 0.05], [0.11, 0.026]], 6));
  bucket('leisure_flower_daisy'); heads('leisure_flower_daisy', ([x, y, z], i) => {
    const l = 0.4, a = i * 2.4 + 0.6, d = [i ? Math.sin(a) * l : 0, 1, 0.62 + (i ? Math.cos(a) * l : 0)]; // turned to the shopper
    const e1 = [d[1], -d[0], 0], n1 = Math.hypot(...e1), u = e1.map((c) => c / n1), nd = Math.hypot(...d), w = [(d[1] * u[2] - d[2] * u[1]) / nd, (d[2] * u[0] - d[0] * u[2]) / nd, (d[0] * u[1] - d[1] * u[0]) / nd];
    const at = (t, r, o) => [x + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r + d[0] / nd * o, y + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r + d[1] / nd * o, z + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r + d[2] / nd * o];
    const v = up(12).map((k) => at(k * PI / 6, k % 2 ? 0.04 : 0.078, k % 2 ? 0 : 0.012));
    thin('leisure_flower_daisy', i % 3 === 2 ? 'bloom_dark' : 'bloom', v, [up(12).reverse()]);
    loft('leisure_flower_daisy', 'gold', [0, 0.022].map((o) => up(5).map((k) => at(k * PI / 2.5, 0.024 - o * 0.4, o))));
  });
}

// ---- The Scales: a treasury bronze on a moulded plinth, never quite level
{
  const g = 'leisure_statue', B = 'metal_trim';
  box(g, 'stone_dark', 1.05, 0.1, 1.05, 0, 0.05, 0, 0.015); box(g, 'stone', 0.96, 0.1, 0.96, 0, 0.15, 0, 0.03);
  box(g, 'top', 0.8, 0.68, 0.8, 0, 0.54, 0, 0.02);
  for (const a of SIDES) { box(g, 'stone', 0.6, 0.5, 0.02, 0, 0.54, a * 0.402, 0.008); box(g, 'stone', 0.02, 0.5, 0.6, a * 0.402, 0.54, 0, 0.008); }
  box(g, 'stone', 0.92, 0.07, 0.92, 0, 0.915, 0, 0.025); box(g, 'stone_dark', 0.8, 0.05, 0.8, 0, 0.97, 0, 0.015);
  box(g, B, 0.44, 0.2, 0.02, 0, 0.56, 0.418, 0.008);
  const F = plane([0.43, 0.46], [0.43, 0.66]); for (const [i, w] of [[0, 0.15], [1, 0.11], [2, 0.16]]) F.rect(g, 'dark', -w, 0.045 + i * 0.045, w, 0.06 + i * 0.045);
  turned(g, B, 'y', [0, 0.99, 0], [[0, 0.3], [0.05, 0.3], [0.08, 0.2], [0.16, 0.13], [0.22, 0.075], [0.28, 0.1], [0.32, 0.055]], 12);
  turned(g, B, 'y', [0, 1.31, 0], [[0, 0.052], [0.6, 0.042], [1.16, 0.036]], 8);
  turned(g, B, 'y', [0, 1.86, 0], [[0, 0.045], [0.03, 0.075], [0.07, 0.075], [0.1, 0.045]], 10);
  turned(g, B, 'y', [0, 2.46, 0], [[0, 0.04], [0.04, 0.09], [0.14, 0.09], [0.18, 0.05], [0.25, 0.055], [0.33, 0.075], [0.4, 0.045], [0.45, 0.01]], 10);
  // laurel leaves up the stem
  for (const i of up(6)) blade(g, B, B, [Math.sin(i * PI / 3) * 0.05, 1.28, Math.cos(i * PI / 3) * 0.05], i * PI / 3, 1.25, 1.1, 0.3, 0.09);
  const T = 0.12, at = (x, y = 0) => [x * Math.cos(T) - y * Math.sin(T), 2.55 + x * Math.sin(T) + y * Math.cos(T), 0];
  for (const s of SIDES) {
    path(g, B, [at(0), at(s * 0.24, 0.05), at(s * 0.46, 0.02), at(s * 0.62, 0)], 0.05, 0.07, [0, 0, 1]);
    const [hx, hy] = at(s * 0.62, -0.01), py = hy - 0.72;
    ball(g, B, hx, hy, 0, 0.05, 7, 4);
    for (const k of up(3)) { const a = k * 2.094 + 0.5; stalk(g, B, [hx, hy - 0.03, 0], [hx + Math.sin(a) * 0.23, py + 0.05, Math.cos(a) * 0.23], 0.011); }
    turned(g, B, 'y', [hx, py, 0], [[0, 0.06], [0.01, 0.15], [0.05, 0.27], [0.065, 0.27]], 14);
    turned(g, 'dark', 'y', [hx, py + 0.066, 0], [[0, 0.25], [0.003, 0.25]], 14);
    if (s < 0) for (const [x, z, n] of [[-0.1, 0.02, 3], [0.03, -0.08, 5], [0.09, 0.07, 2], [-0.02, 0.12, 1]]) for (const i of up(n)) disc(g, i % 2 ? 'gold' : 'metal_brass', 'y', hx + x + (i % 2) * 0.012, py + 0.08 + i * 0.026, z, 0.062, 0.022, 8);
    else { box(g, 'paper', 0.2, 0.04, 0.14, hx, py + 0.09, 0, 0.006, 0); box(g, 'red', 0.03, 0.045, 0.145, hx, py + 0.09, 0); }
  }
}
// ---- Lobby sculpture: three hoops caught mid-spin on a terrazzo block
{
  const g = 'leisure_sculpture', B = 'metal_trim';
  box(g, 'black', 1.4, 0.07, 1.4, 0, 0.035, 0); box(g, 'dark', 1.3, 0.2, 1.3, 0, 0.17, 0, 0.035); box(g, 'grey', 1.16, 0.035, 1.16, 0, 0.285, 0, 0.012);
  box(g, B, 0.36, 0.09, 0.012, 0, 0.17, 0.655, 0.004);
  turned(g, B, 'y', [0, 0.3, 0], [[0, 0.24], [0.04, 0.22], [0.09, 0.1], [0.3, 0.055], [0.36, 0.08]], 12);
  const ring = (R, r, y, yaw, tip, mat, seg) => { const u = [Math.cos(yaw), 0, -Math.sin(yaw)], w = [Math.sin(yaw) * Math.sin(tip), Math.cos(tip), Math.cos(yaw) * Math.sin(tip)]; hoop(g, mat, [0, y, 0], R, r, u, w, seg, 6); };
  ring(0.7, 0.075, 1.38, 0.3, 0.12, B, 28); ring(0.52, 0.055, 1.72, 1.35, 0.4, 'gloss_red', 24); ring(0.36, 0.045, 2.2, 2.3, 0.7, 'glow_aqua', 20);
  ball(g, 'metal_chrome', 0.04, 1.5, 0.02, 0.2, 12, 7); ball(g, 'glow_gold', 0.02, 2.24, 0.02, 0.1, 9, 5);
  for (const [x, y, z] of [[0.36, 1.05, 0.3], [-0.42, 1.84, -0.12]]) ball(g, B, x, y, z, 0.085, 8, 5);
}
// ---- Library globe in a turned cradle
{
  const g = 'leisure_globe', C = [0, 0.96, 0], R = 0.31;
  for (const i of up(3)) { const a = i * 2.094 + 0.52, x = Math.sin(a), z = Math.cos(a); path(g, 'wood', [[x * 0.04, 0.34, z * 0.04], [x * 0.17, 0.27, z * 0.17], [x * 0.29, 0.05, z * 0.29]], 0.05, 0.06, [z, 0, -x]); ball(g, 'metal_trim', x * 0.3, 0.035, z * 0.3, 0.035, 6, 4); }
  turned(g, 'wood', 'y', [0, 0.24, 0], [[0, 0.035], [0.03, 0.07], [0.08, 0.05], [0.14, 0.045], [0.18, 0.075], [0.22, 0.04], [0.3, 0.035], [0.33, 0.06], [0.35, 0.03]], 10);
  // the cradle: two arms up to a flat horizon ring
  for (const s of SIDES) path(g, 'wood', [[0, 0.57, 0], [s * 0.2, 0.62, 0], [s * 0.34, 0.78, 0], [s * 0.37, 0.94, 0]], 0.045, 0.035, [0, 0, 1]);
  { const n = 20, ring = (r, y) => up(n).map((i) => [Math.sin(i / n * 2 * PI) * r, y, Math.cos(i / n * 2 * PI) * r]), v = [...ring(0.345, 0.985), ...ring(0.405, 0.985), ...ring(0.405, 0.955), ...ring(0.345, 0.955)]; mesh(g, 'wood', v, up(4).flatMap((k) => up(n).map((i) => { const j = (i + 1) % n, a = k * n, b = ((k + 1) % 4) * n; return [a + i, a + j, b + j, b + i]; }))); }
  hoop(g, 'metal_trim', C, 0.335, 0.012, [Math.sin(0.4), Math.cos(0.4), 0], [0, 0, 1], 22, 4);
  // lands by 15 degree squares: # high ground, + low
  const MAP = ['....+++....++++++++.....', '.++++##+..+++##+####++..', '..+###+...++########++..', '...+##+...+.+++####++...', '....++....+++++.+##+....', '.....+#+..+###+..+.+....', '.....+##+..+##+....+....', '.....+##....+#+....+##+.', '......#+....+.......+#+.', '......+.................', '........................'], rows = 12, cols = 24;
  const V = (i, j) => { const la = (0.5 - i / rows) * PI * 0.985, lo = (j / cols) * 2 * PI, x = Math.cos(la) * Math.sin(lo) * R, y = Math.sin(la) * R, z = Math.cos(la) * Math.cos(lo) * R; return [x * Math.cos(0.4) + y * Math.sin(0.4), C[1] + y * Math.cos(0.4) - x * Math.sin(0.4), z]; };
  const f = { gloss_ocean: [], gloss_land: [], gloss_land_dark: [] }, v = up(rows + 1).flatMap((i) => up(cols).map((j) => V(i, j)));
  for (const i of up(rows)) for (const j of up(cols)) { const c = MAP[i - 1]?.[j] ?? '.', k = (j + 1) % cols; f[c === '#' ? 'gloss_land_dark' : c === '+' ? 'gloss_land' : 'gloss_ocean'].push([i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j]); }
  for (const [m, list] of Object.entries(f)) sheet(g, m, v, list, (p) => [p[0], p[1] - C[1], p[2]]);
}
// ---- Flag on a stand: furled, so only the edge of the city's stripes shows
{
  const g = 'leisure_flag', B = 'metal_trim';
  turned(g, B, 'y', [0, 0, 0], [[0, 0.19], [0.03, 0.19], [0.05, 0.13], [0.09, 0.05], [0.16, 0.035]], 12);
  turned(g, 'wood', 'y', [0, 0.14, 0], [[0, 0.02], [2.3, 0.018]], 8);
  turned(g, B, 'y', [0, 2.42, 0], [[0, 0.02], [0.02, 0.045], [0.05, 0.03], [0.09, 0.04], [0.13, 0.03], [0.27, 0.004]], 8);
  const n = 14, ring = (y, r, tuck, dx, dz) => up(n).map((i) => { const a = (i / n) * 2 * PI, q = r * (i % 2 ? tuck : 1); return [dx + Math.sin(a) * q * 1.25, y - Math.max(0, Math.sin(a)) * r * 0.5, dz + Math.cos(a) * q]; });
  const rings = [ring(2.36, 0.035, 0.8, 0, 0), ring(2.12, 0.085, 0.66, 0.035, 0.01), ring(1.6, 0.115, 0.62, 0.055, 0.02), ring(1.12, 0.15, 0.6, 0.06, 0.02), ring(0.96, 0.155, 0.6, 0.06, 0.02)];
  const v = rings.flat(), col = ['navy', 'navy', 'navy', 'gloss_cream', 'red', 'red', 'gloss_cream', 'navy', 'navy', 'navy', 'gloss_cream', 'red', 'red', 'navy'], by = {};
  for (const r of up(4)) for (const i of up(n)) (by[r === 3 ? 'gold' : col[i]] ??= []).push([r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i]);
  for (const [m, f] of Object.entries(by)) sheet(g, m, v, f, (p) => [p[0] - 0.05, 0.01, p[2] - 0.015]);
  sheet(g, 'dark', v, [up(n).map((i) => 4 * n + i)], () => [0, -1, 0]);
  hoop(g, 'gold', [0.05, 1.95, 0.012], 0.095, 0.014, [1, 0.25, 0], [0, 0, 1], 10, 4); // tie-back cord and tassels
  for (const s of SIDES) { rod(g, 'gold', [0.09 + s * 0.02, 1.95, 0.1], [0.09 + s * 0.045, 1.66 - s * 0.03, 0.135], 0.012); turned(g, 'gold', 'y', [0.09 + s * 0.045, 1.56 - s * 0.03, 0.135], [[0, 0.03], [0.08, 0.02], [0.1, 0.008]], 6); }
}

// ---- V8 on a wheeled engine stand; the crank runs along x with the fan at +x
{
  const g = 'leisure_engine', S = 'metal_steel', D = 'metal_dark';
  for (const z of SIDES) { rod(g, 'gloss_red', [-0.56, 0.16, z * 0.34], [0.56, 0.16, z * 0.34], 0.07, 0.07, [0, 0, 1]); for (const x of SIDES) { disc(g, 'black', 'z', x * 0.5, 0.062, z * 0.34, 0.062, 0.05, 8); box(g, S, 0.07, 0.06, 0.09, x * 0.5, 0.12, z * 0.34, 0.008); rod(g, 'gloss_red', [x * 0.3, 0.17, z * 0.34], [x * 0.3, 0.6, z * 0.2], 0.05, 0.05, [1, 0, 0]); } }
  for (const x of [-0.45, 0, 0.45]) rod(g, 'gloss_red', [x, 0.161, -0.32], [x, 0.16, 0.32], 0.05, 0.05, [1, 0, 0]);
  prism(g, 'black', [[-0.13, 0.36], [0.13, 0.36], [0.16, 0.54], [-0.16, 0.54]], -0.32, 0.12, 0.015); prism(g, 'black', [[-0.1, 0.45], [0.1, 0.45], [0.16, 0.54], [-0.16, 0.54]], 0.12, 0.34, 0.012); // sump
  box(g, 'red', 0.68, 0.02, 0.36, 0, 0.55, 0);
  prism(g, 'gloss_blue', [[-0.16, 0.56], [0.16, 0.56], [0.2, 0.7], [0.35, 0.85], [0.21, 1.0], [0, 0.82], [-0.21, 1.0], [-0.35, 0.85], [-0.2, 0.7]], -0.36, 0.36);
  for (const s of SIDES) {
    const n = [0, Math.SQRT1_2, s * Math.SQRT1_2], at = (x, o, t = 0) => [x, 0.925 + n[1] * o - Math.SQRT1_2 * t, s * 0.28 + n[2] * o + s * Math.SQRT1_2 * t];
    const slab = (mat, x0, x1, o, w, t, bevel) => rod(g, mat, at(x0, o), at(x1, o), w, t, n, bevel);
    slab('gloss_blue', -0.35, 0.35, 0.045, 0.08, 0.2); slab('metal_chrome', -0.35, 0.35, 0.092, 0.014, 0.21); slab('metal_chrome', -0.33, 0.33, 0.135, 0.085, 0.16, 0.025);
    for (const x of [-0.18, 0, 0.18]) slab('gloss_red', x - 0.075, x + 0.075, 0.18, 0.012, 0.085);
    turned(g, 'black', 'y', at(0.27, 0.17), [[0, 0.03], [0.04, 0.03]], 8);
    for (const i of up(4)) { // exhaust ports into a log manifold, and plug leads over the covers
      const x = -0.27 + i * 0.18, p = at(x, 0.04, 0.1), q = [x, 0.72, s * 0.44];
      rod(g, D, p, q, 0.055, 0.05, [1, 0, 0]);
      const a = at(x + 0.05, 0.06, 0.11), b = at(x + 0.03, 0.2, 0.05);
      stalk(g, 'orange', a, b, 0.009); stalk(g, 'orange', b, [-0.3 + i * 0.03, 1.07, s * 0.05], 0.009);
    }
    turned(g, D, 'x', [-0.36, 0.71, s * 0.45], [[0, 0.03], [0.04, 0.04], [0.68, 0.04], [0.7, 0.03]], 8);
    rod(g, D, [-0.32, 0.71, s * 0.45], [-0.42, 0.56, s * 0.42], 0.06, 0.06, [0, 0, 1]);
  }
  box(g, S, 0.5, 0.12, 0.2, 0, 1.0, 0, 0.02); box(g, S, 0.2, 0.08, 0.15, 0.02, 1.1, 0, 0.012); // intake and carburettor
  for (const i of up(4)) for (const s of SIDES) rod(g, S, [-0.21 + i * 0.14, 1.03, s * 0.08], [-0.21 + i * 0.14, 0.97, s * 0.2], 0.07, 0.05, [1, 0, 0]);
  turned(g, 'metal_chrome', 'y', [0.02, 1.15, 0], [[0, 0.17], [0.03, 0.215]], 14); turned(g, 'cream', 'y', [0.02, 1.18, 0], [[0, 0.195], [0.06, 0.195]], 14); turned(g, 'metal_chrome', 'y', [0.02, 1.24, 0], [[0, 0.215], [0.018, 0.215], [0.045, 0.13], [0.05, 0.02]], 14);
  rod(g, S, [0.02, 1.28, 0], [0.02, 1.325, 0], 0.02); box(g, S, 0.07, 0.015, 0.015, 0.02, 1.32, 0);
  turned(g, 'gloss_black', 'y', [-0.32, 0.95, 0], [[0, 0.045], [0.08, 0.045], [0.09, 0.06], [0.14, 0.055]], 8); // distributor
  turned(g, S, 'x', [-0.36, 0.7, 0], [[0, 0.24], [-0.05, 0.24], [-0.18, 0.15], [-0.2, 0.15]], 12); // bell housing
  // front: timing case, pulleys, belt, alternator and fan
  prism(g, S, [[-0.13, 0.58], [0.13, 0.58], [0.16, 0.8], [0.08, 0.96], [-0.08, 0.96], [-0.16, 0.8]], 0.36, 0.41, 0.012);
  const pulley = (y, z, r) => { turned(g, D, 'x', [0.42, y, z], [[0, r], [0.015, r], [0.025, r * 0.84], [0.05, r]], 10); disc(g, 'metal_chrome', 'x', 0.478, y, z, r * 0.4, 0.02, 6); };
  pulley(0.66, 0, 0.11); pulley(0.9, 0, 0.08); pulley(0.88, -0.27, 0.05);
  turned(g, S, 'x', [0.24, 0.88, -0.27], [[0, 0.06], [0.03, 0.08], [0.14, 0.08], [0.17, 0.06]], 10);
  path(g, 'black', [[0.445, 0.66, 0.112], [0.445, 0.9, 0.082], [0.445, 0.98, 0.0], [0.445, 0.93, -0.28], [0.445, 0.85, -0.31], [0.445, 0.56, -0.05], [0.445, 0.56, 0.05], [0.445, 0.66, 0.112]], 0.02, 0.012, [1, 0, 0]);
  turned(g, S, 'x', [0.48, 0.9, 0], [[0, 0.04], [0.07, 0.05], [0.09, 0.03]], 8);
  for (const i of up(6)) { const a = i * PI / 3 + 0.2, d = [Math.sin(a), Math.cos(a)]; rod(g, 'gloss_yellow', [0.545, 0.9 + d[1] * 0.04, d[0] * 0.04], [0.545, 0.9 + d[1] * 0.27, d[0] * 0.27], 0.095, 0.012, [0.45, -d[0] * 0.9, d[1] * 0.9]); }
}

// ---- Full-size clay study of the coupe (art/baku/cars.js has the car): on a steel plate, half scraped, half taped up
{
  const g = 'leisure_clay', Y = 0.13, r = 0.34, ax = [-1.28, 1.3], sill = 0.2, crease = 0.55, bulge = 0.05, crown = 0.035;
  box(g, 'metal_steel', 2, 0.05, 4.4, 0, 0.105, 0, 0.012);
  for (const x of SIDES) rod(g, 'metal_dark', [x * 0.8, 0.045, -2.1], [x * 0.8, 0.045, 2.1], 0.12, 0.09, [1, 0, 0]);
  for (const z of [-1.4, -0.7, 0, 0.7, 1.4]) box(g, 'metal_dark', 1.98, 0.003, 0.012, 0, 0.133, z);
  const line = [[-2.05, 0.8, 0.74], [-1.9, 0.86, 0.83], [-1.28, 0.87, 0.86], [-0.6, 0.82, 0.84], [0.55, 0.79, 0.84], [1.3, 0.765, 0.85], [1.85, 0.67, 0.82], [2.05, 0.6, 0.7]];
  const sh = (z) => { let i = 0; while (i < line.length - 2 && z > line[i + 1][0]) i++; const [a, b] = [line[i], line[i + 1]], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const sideX = (z, y) => { const [ys, w] = sh(z), c = Math.min(crease, ys - 0.05); return y >= c ? w + bulge * (1 - (y - c) / (ys - c)) : w + bulge - 0.055 * (c - y) / (c - sill); };
  const R = r + 0.05, chord = Math.sqrt(R * R - (r - sill) ** 2), st = [];
  for (const [z] of [...line, [0]]) if (!ax.some((a) => Math.abs(z - a) < chord)) st.push([z, sill, 0]);
  for (const a of ax) for (const i of up(9)) { const dz = -Math.cos((i / 8) * PI) * chord, q = r + Math.sqrt(Math.max(0, R * R - dz * dz)); if (i === 0) st.push([a + dz, sill, -1]); st.push([a + dz, q, 0]); if (i === 8) st.push([a + dz, sill, 1]); }
  st.sort((p, q) => p[0] - q[0] || p[2] - q[2] || 0);
  // at an arch's ends the sill station sits outside the arch
  const rows = st.map(([z, y0]) => { const ys = sh(z)[0], c = Math.min(crease, ys - 0.05), y1 = Math.max(c, y0 + 0.012); return [y0, y1, Math.max(ys, y1 + 0.01)].map((y) => [sideX(z, y), y + Y, z]); });
  for (const s of SIDES) {
    const v = rows.flat().map(([x, y, z]) => [s * x, y, z]);
    for (const band of [0, 1]) {
      const f = { clay: [], clay_light: [] };
      for (let i = 0; i + 1 < st.length; i++) if (st[i + 1][0] - st[i][0] > 1e-4) f[s > 0 && st[i][0] < -0.4 && band ? 'clay_light' : 'clay'].push([i * 3 + band, i * 3 + band + 1, i * 3 + band + 4, i * 3 + band + 3]);
      for (const [m, list] of Object.entries(f)) if (list.length) sheet(g, m, v, list, () => [s, 0, 0]);
    }
    for (const a of ax) {
      const q = up(9).map((i) => { const t = -0.2 + (i / 8) * (PI + 0.4); return [a + Math.cos(t) * R, r + Math.sin(t) * R]; });
      sheet(g, 'dark', q.flatMap(([z, y]) => [[s * (sideX(z, y) - 0.004), y + Y, z], [s * 0.5, y + Y, z]]), up(8).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, r + Y - y, a - z]);
      turned(g, 'tyre', 'x', [s * 0.72, r + Y, a], [[-0.1, r * 0.9], [-0.08, r], [0.08, r], [0.1, r * 0.9]], 14);
      turned(g, 'grey', 'x', [s * 0.82, r + Y, a], [[0, r * 0.66], [s * 0.006, r * 0.64]], 12);
      turned(g, 'clay_dark', 'x', [s * 0.826, r + Y, a], [[0, r * 0.3], [s * 0.012, r * 0.2]], 8);
      for (const k of up(5)) { const t = k * 1.2566, c = Math.cos(t), d = Math.sin(t); rod(g, 'dark', [s * 0.828, r + Y + d * 0.11, a + c * 0.11], [s * 0.828, r + Y + d * 0.2, a + c * 0.2], 0.06, 0.006, [0, -c, d]); }
    }
    // tape: the shoulder line one side, a second idea for the crease on the other; door shuts scored on both
    const along = (y, m, z0, z1, w) => { const zs = [z0, ...line.map((p) => p[0]).filter((z) => z > z0 && z < z1), z1]; zs.slice(1).forEach((z, i) => { const p = (k) => [s * (sideX(k, y(k)) + 0.004), y(k) + Y, k]; rod(g, m, p(zs[i]), p(z), w, 0.004, [0, 1, 0]); }); };
    along((z) => sh(z)[0] - 0.04, s > 0 ? 'tape' : 'black', -1.95, 1.95, 0.014);
    along((z) => (s > 0 ? 0.42 : 0.38) + z * 0.01, s > 0 ? 'orange' : 'black', -0.86, 0.88, 0.012);
    for (const z of [0.6, -0.62]) { const pts = [[z, 0.26], [z, crease], [z, sh(z)[0]]].map(([k, y]) => [s * (sideX(k, y) + 0.002), y + Y, k]); path(g, 'clay_dark', pts, 0.014, 0.004, [0, 0, 1]); }
    box(g, 'clay_light', 0.012, 0.03, 0.17, s * 0.885, 0.68 + Y, -0.42, 0.005);
  }
  const COLS = [-1, -0.62, 0, 0.62, 1], topY = (z, t) => sh(z)[0] + crown * (1 - t * t) + Y;
  const deck = (z0, z1, mats) => { const zs = [z0, ...line.map((p) => p[0]).filter((z) => z > z0 + 0.03 && z < z1 - 0.03), z1]; for (const c of up(4)) sheet(g, mats[c], zs.flatMap((z) => [COLS[c], COLS[c + 1]].map((t) => [t * sh(z)[1], topY(z, t), z])), up(zs.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]); };
  deck(0.7, 2.05, ['clay', 'clay', 'clay_light', 'clay']); deck(-2.05, -1.52, ['clay', 'clay', 'clay', 'clay_light']); deck(-1.52, 0.7, ['clay', 'clay_dark', 'clay_dark', 'clay']);
  for (const [z, d] of [[2.05, 1], [-2.05, -1]]) { const [ys, w] = sh(z), c = Math.min(crease, ys - 0.05), q = [[sideX(z, sill), sill], [sideX(z, c), c], [w, ys], [w * 0.62, ys + crown * 0.6], [0, ys + crown]], ring = [...q, ...q.slice(0, -1).reverse().map(([x, y]) => [-x, y])]; sheet(g, 'clay', ring.map(([x, y]) => [x, y + Y, z]), [up(ring.length)], () => [0, 0, d]); }
  // nose and tail: scored lamps, slots and bumper breaks
  box(g, 'clay_light', 1.56, 0.13, 0.09, 0, 0.36 + Y, 2.05, 0.03); box(g, 'clay_dark', 0.8, 0.05, 0.02, 0, 0.5 + Y, 2.052); box(g, 'clay_light', 1.6, 0.15, 0.09, 0, 0.4 + Y, -2.05, 0.03); box(g, 'gloss_film', 1.28, 0.1, 0.02, 0, 0.66 + Y, -2.056, 0.006);
  for (const s of SIDES) { box(g, 'gloss_film', 0.3, 0.06, 0.02, s * 0.5, 0.53 + Y, 2.056, 0.005); path(g, 'clay_dark', [0.72, 1.3, 1.9].map((z) => [s * 0.62 * sh(z)[1], topY(z, 0.62) + 0.002, z]), 0.014, 0.004, [1, 0, 0]); }
  // greenhouse: solid clay with dark film where the glass will be
  const zA = 0.72, zF = -0.02, zR = -0.72, zC = -1.55, yb = 0.81 + Y, yr = 1.165 + Y, wb = 0.74, wr = 0.56;
  loft(g, 'clay', [[[-wb, yb - 0.04, zC], [wb, yb - 0.04, zC], [wb, yb - 0.04, zA], [-wb, yb - 0.04, zA]], [[-wr, yr, zR], [wr, yr, zR], [wr, yr, zF], [-wr, yr, zF]]]);
  loft(g, 'clay', [[[-wr, yr - 0.004, zR], [wr, yr - 0.004, zR], [wr, yr - 0.004, zF], [-wr, yr - 0.004, zF]], [[-wr * 0.7, yr + 0.045, zR + 0.1], [wr * 0.7, yr + 0.045, zR + 0.1], [wr * 0.7, yr + 0.045, zF - 0.1], [-wr * 0.7, yr + 0.045, zF - 0.1]]]);
  const mixp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
  const pane = (a, b, c, d, u0, u1, v0, v1, dir) => { const n = Math.hypot(...dir), at = (u, v) => mixp(mixp(a, b, u), mixp(d, c, u), v).map((q, i) => q + (dir[i] / n) * 0.006); sheet(g, 'gloss_film', [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], [[0, 1, 2, 3]], () => dir); };
  const lo = yb - 0.04, h = yr - lo;
  pane([-wb, lo, zA], [wb, lo, zA], [wr, yr, zF], [-wr, yr, zF], 0.07, 0.93, 0.16, 0.9, [0, zA - zF, h]);
  pane([-wb, lo, zC], [wb, lo, zC], [wr, yr, zR], [-wr, yr, zR], 0.09, 0.91, 0.16, 0.9, [0, zR - zC, -h]);
  for (const s of SIDES) { const a = [s * wb, lo, zC], b = [s * wb, lo, zA], c = [s * wr, yr, zF], d = [s * wr, yr, zR], dir = [s * h, wb - wr, 0]; pane(a, b, c, d, 0.33, 0.6, 0.18, 0.88, dir); pane(a, b, c, d, 0.63, 0.93, 0.18, 0.88, dir); }
  // the modeller's things, left on the plate and the roof
  box(g, 'wood', 0.42, 0.018, 0.1, 0.2, yr + 0.055, -0.4, 0.004); rod(g, 'metal_chrome', [-0.3, yr + 0.052, -0.3], [-0.12, yr + 0.052, -0.5], 0.03, 0.01, [1, 0, 0]);
  for (const [i, x] of [[0, 0.7], [1, 0.86], [2, 0.78]]) box(g, i % 2 ? 'clay' : 'clay_light', 0.13, 0.07, 0.26, x, 0.165 + (i > 1 ? 0.07 : 0), 2.02, 0.012);
  box(g, 'metal_dark', 0.14, 0.05, 0.14, -0.86, 0.155, 1.98, 0.01); rod(g, 'metal_chrome', [-0.86, 0.17, 1.98], [-0.86, 1.15, 1.98], 0.028); rod(g, 'metal_chrome', [-0.86, 0.72, 1.98], [-0.62, 0.72, 1.98], 0.018); box(g, 'red', 0.05, 0.06, 0.05, -0.86, 0.72, 1.98, 0.006); // height gauge
}

// ---- Jukebox: the hideout's (art/baku/decor.js) a size up, in the room's wood
scaled(1.09, () => {
  const g = 'leisure_jukebox', b = (mat, ...a) => box(g, mat, ...a), Z = (mat, x, y, z, r, l, n = 12) => disc(g, mat, 'z', x, y, z, r, l, n);
  b('wood', .83, 1.066, .545, 0, .553, 0, .039); Z('wood', 0, 1.05, 0, .416, .535, 24);
  b('black', .87, .085, .592, 0, .0425, 0, .015); b('dark', .59, .887, .04, 0, .555, .284); Z('black', 0, 1.062, .28, .303, .049, 24);
  for (const [r, mat] of [[.375, 'glow_gold'], [.313, 'glow_aqua']]) path(g, mat, [[r, .09, .302], ...up(15).map((i) => [r * Math.cos(i * PI / 14), 1.05 + r * Math.sin(i * PI / 14), .302]), [-r, .09, .302]], .044, .044, [0, 0, 1]);
  path(g, 'metal_trim', [[.344, .09, .3], ...up(13).map((i) => [.344 * Math.cos(i * PI / 12), 1.05 + .344 * Math.sin(i * PI / 12), .3]), [-.344, .09, .3]], .014, .05, [0, 0, 1]);
  Z('red', 0, 1.058, .313, .206, .032, 20); Z('gloss_black', 0, 1.058, .335, .178, .017, 20); Z('gold', 0, 1.058, .351, .064, .021);
  b('cream', .575, .187, .093, 0, .831, .34, .017);
  const F = plane([.387, .738], [.387, .92]); for (const i of up(2)) for (const j of up(5)) F.rect(g, j % 2 ? 'paper' : 'glow_pink', -.24 + j * .098, .1 + i * .036, -.155 + j * .098, .126 + i * .036);
  for (const i of up(10)) b(i % 2 ? 'gloss_red' : 'gloss_black', .039, .05, .023, -.226 + i * .05, .79, .395);
  for (const s of SIDES) for (let i = -2; i <= 2; i++) { const d = i * .102, h = .248 - Math.abs(d); rod(g, 'metal_trim', [d - h, .419 - s * h, .322], [d + h, .419 + s * h, .322], .013, .014); }
  for (const s of SIDES) { b('wood_dark', .02, .74, .4, s * .416, .56, 0, .006); b('metal_trim', .024, .03, .5, s * .418, .98, 0, .006); }
});

// ---- Arcade games: `body` is the machine's own colour. Three games; each cabinet stays under 500 triangles
['chase', 'invade', 'race'].forEach((game, n) => {
  const g = `leisure_cabinet_${game}`;
  const outline = [[-0.42, 0.05], [-0.42, 1.74], [-0.36, 1.8], [0.19, 1.8], [0.24, 1.58], [0.07, 1.5], [0.12, 1.09], [0.4, 0.98], [0.42, 0.89], [0.34, 0.82], [0.34, 0.05]];
  for (const s of SIDES) {
    prism(g, 'body', outline, s * 0.36, s * 0.4);
    // stripes swept up the side
    [['gold', 0.36], ['cream', 0.47], ['body_dark', 0.58]].forEach(([m, y]) => sheet(g, m, [[s * 0.403, y, -0.42], [s * 0.403, y + 0.09, -0.42], [s * 0.403, y + 0.44, 0.34 - (y > 0.5 ? 0.1 : 0)], [s * 0.403, y + 0.35, 0.34]], [[0, 1, 2, 3]], () => [s, 0, 0]));
    // T-moulding down the front edge
    const e = outline.slice(3).map(([z, y]) => [z + 0.003, y]); sheet(g, 'cream', e.flatMap(([z, y]) => [[s * 0.358, y, z], [s * 0.402, y, z]]), up(e.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, y > 1.7 ? 0.2 : y < 0.86 && y > 0.8 ? -0.5 : 0.1, 1]);
  }
  prism(g, 'black', [[-0.4, 0], [-0.4, 1.77], [0.18, 1.77], [0.215, 1.59], [0.045, 1.49], [0.09, 1.075], [0.385, 0.965], [0.395, 0.89], [0.315, 0.82], [0.315, 0]], -0.362, 0.362);
  const M = plane([0.216, 1.597], [0.183, 1.765]), S = plane([0.09, 1.08], [0.045, 1.49]), C = plane([0.385, 0.968], [0.092, 1.077]), D = plane([0.316, 0.05], [0.316, 0.82]);
  M.rect(g, ['glow_orange', 'glow_sky', 'glow_red'][n], -0.35, 0.008, 0.35, 0.165); M.rect(g, ['glow_red', 'glow_pink', 'glow_gold'][n], -0.35, 0.008, 0.35, 0.03, 0.007);
  title(g, ['glow_white', 'glow_mint', 'glow_white'][n], M, ['TIDE', 'NOVA', 'TURBO'][n], 0.05, 0.02, 0.008);
  S.rect(g, 'dark', -0.32, 0.02, 0.32, 0.4); S.rect(g, 'glow_screen', -0.27, 0.05, 0.27, 0.37, 0.007);
  const px = (m, u, v, w, h) => S.rect(g, m, u - w / 2, v - h / 2, u + w / 2, v + h / 2, 0.01);
  if (game === 'chase') { for (const [u, v, w, h] of [[0, 0.34, 0.46, 0.012], [0, 0.08, 0.46, 0.012], [-0.13, 0.27, 0.12, 0.03], [0.13, 0.27, 0.12, 0.03], [-0.13, 0.15, 0.12, 0.03], [0.13, 0.15, 0.12, 0.03], [0, 0.21, 0.08, 0.05]]) px('glow_aqua', u, v, w, h); for (const i of up(6)) px('glow_white', -0.2 + i * 0.055, 0.11, 0.012, 0.012); px('glow_gold', 0.14, 0.11, 0.035, 0.035); px('glow_pink', 0.2, 0.21, 0.035, 0.035); px('glow_orange', -0.2, 0.21, 0.035, 0.035); }
  if (game === 'invade') { for (const j of up(3)) for (const i of up(5)) px(['glow_pink', 'glow_gold', 'glow_mint'][j], -0.16 + i * 0.075, 0.23 + j * 0.045, 0.045, 0.025); px('glow_white', 0.03, 0.15, 0.008, 0.04); px('glow_mint', 0.03, 0.09, 0.07, 0.022); px('glow_mint', 0.03, 0.108, 0.02, 0.02); for (const u of [-0.17, 0.18]) px('glow_red', u, 0.13, 0.07, 0.025); }
  if (game === 'race') { S.rect(g, 'glow_orange', -0.27, 0.22, 0.27, 0.37, 0.009); S.poly(g, 'glow_gold', [[-0.09, 0.22], [0.09, 0.22], [0.07, 0.29], [0, 0.315], [-0.07, 0.29]], 0.011); S.poly(g, 'glow_road', [[-0.24, 0.05], [0.24, 0.05], [0.035, 0.22], [-0.035, 0.22]], 0.011); for (const [v, h, w] of [[0.07, 0.04, 0.02], [0.135, 0.03, 0.013], [0.185, 0.018, 0.008]]) S.rect(g, 'glow_white', -w / 2, v, w / 2, v + h, 0.013); px('glow_red', 0.09, 0.095, 0.09, 0.035); px('glow_red', 0.09, 0.122, 0.05, 0.02); }
  C.rect(g, 'body_dark', -0.35, 0.02, 0.35, 0.29); C.rect(g, 'gold', -0.35, 0.02, 0.35, 0.035, 0.006);
  const [jx, jy, jz] = C.at(-0.18, 0.13);
  stalk(g, 'metal_steel', [jx, jy, jz], [jx, jy + 0.09, jz + 0.02], 0.011); ball(g, 'gloss_red', jx, jy + 0.11, jz + 0.022, 0.033, 6, 3);
  for (const [i, u] of [[0, 0.04], [1, 0.13], [2, 0.22]]) { const [x, y, z] = C.at(u, 0.12 + (i % 2) * 0.03); turned(g, ['gloss_yellow', 'gloss_red', 'gloss_yellow'][i], 'y', [x, y - 0.005, z], [[0, 0.03], [0.022, 0.026]], 6); }
  // coin door, speaker slots under the marquee, a kick plate
  D.rect(g, 'metal_dark', -0.15, 0.27, 0.15, 0.6); D.rect(g, 'metal_steel', -0.13, 0.29, 0.13, 0.42, 0.008); D.rect(g, 'metal_steel', -0.13, 0.44, 0.13, 0.58, 0.008);
  for (const u of SIDES) { D.rect(g, 'glow_orange', u * 0.065 - 0.028, 0.47, u * 0.065 + 0.028, 0.55, 0.012); D.rect(g, 'black', u * 0.065 - 0.005, 0.49, u * 0.065 + 0.005, 0.53, 0.015); }
  D.rect(g, 'metal_dark', -0.355, 0, 0.355, 0.08);
});

// ---- Swimming pool: a raised, tiled tub. Sides stretch by the metre round fixed corners; water comes by the square
{
  const H = 0.55, wall = (g, L) => {
    box(g, 'tile', L, H - 0.07, 0.29, 0, (H - 0.07) / 2, -0.175);
    box(g, 'tile_blue', L, 0.09, 0.012, 0, H - 0.17, -0.026);
    for (const i of up(2)) box(g, 'stone', L, 0.012, 0.006, 0, 0.1 + i * 0.13, -0.0285);
    box(g, 'stone', L, 0.07, 0.35, 0, H - 0.035, -0.175, 0.02);
    box(g, 'tile_blue', L, 0.1, 0.008, 0, H - 0.115, -0.324);
  };
  // origin on the outside face, so the tub lies towards -z
  const g = 'leisure_pool_side'; wall(g, 1);
  for (const i of up(4)) box(g, 'stone', 0.012, 0.36, 0.006, -0.375 + i * 0.25, 0.2, -0.0285);
  box(g, 'stone_dark', 0.014, 0.004, 0.33, 0.5, H, -0.175);
  const c = 'leisure_pool_corner'; // fills a 0.35 m square, its outside corner at the origin towards +x and +z
  box(c, 'tile', 0.32, H - 0.07, 0.32, -0.19, (H - 0.07) / 2, -0.19); box(c, 'stone', 0.35, 0.07, 0.35, -0.175, H - 0.035, -0.175, 0.02); box(c, 'tile_blue', 0.334, 0.09, 0.334, -0.187, H - 0.17, -0.187);
  const l = 'leisure_pool_lamp'; box(l, 'metal_chrome', 0.34, 0.1, 0.02, 0, 0.36, -0.332, 0.01); box(l, 'glow_white', 0.28, 0.06, 0.02, 0, 0.36, -0.338, 0.008);
  const w = 'leisure_pool_water'; // one square metre, light playing on it
  sheet(w, 'glow_water', [[-0.5, 0.43, -0.5], [0.5, 0.43, -0.5], [0.5, 0.43, 0.5], [-0.5, 0.43, 0.5]], [[0, 1, 2, 3]], () => [0, 1, 0]);
  for (const [x, z, a, L] of [[-0.24, -0.27, 0.3, 0.32], [0.2, -0.1, -0.5, 0.26], [-0.1, 0.16, 0.9, 0.24], [0.3, 0.33, 0.15, 0.3], [-0.33, 0.38, -0.3, 0.2], [0.05, -0.42, 0.2, 0.18]]) { const u = [Math.cos(a), Math.sin(a)], q = (s, t) => [x + u[0] * s - u[1] * t, 0.434, z + u[1] * s + u[0] * t]; sheet(w, 'glow_ripple', [q(-L / 2, 0), q(-L * 0.1, 0.022), q(L / 2, 0.006), q(L * 0.1, -0.016)], [[0, 1, 2, 3]], () => [0, 1, 0]); }
  const s = 'leisure_pool_ladder';
  for (const x of SIDES) path(s, 'metal_chrome', [[x * 0.22, 0, 0.06], [x * 0.22, 0.82, 0.06], [x * 0.22, 0.98, -0.06], [x * 0.22, 0.98, -0.32], [x * 0.22, 0.82, -0.44], [x * 0.22, 0.42, -0.44]], 0.04, 0.04, [1, 0, 0]);
  for (const y of [0.2, 0.4]) box(s, 'metal_chrome', 0.42, 0.03, 0.09, 0, y, 0.06, 0.008);
}

// ---- Pool table, a game half played
{
  const g = 'leisure_pool_table', W = 2.6, D = 1.45, H = 0.85;
  const dot = (x, z) => sheet(g, 'cream', [[-1, 0], [0, 1], [1, 0], [0, -1]].map(([a, b]) => [x + a * 0.018, H + 0.003, z + b * 0.018]), [[0, 1, 2, 3]], () => [0, 1, 0]);
  for (const x of SIDES) for (const z of SIDES) turned(g, 'wood', 'y', [x * 1.05, 0, z * 0.5], [[0, 0.06], [0.05, 0.085], [0.1, 0.055], [0.15, 0.095], [0.4, 0.105], [0.47, 0.065], [0.52, 0.11]], 8);
  box(g, 'wood_dark', W - 0.24, 0.16, D - 0.24, 0, 0.62, 0, 0.02); box(g, 'wood', W - 0.12, 0.06, D - 0.12, 0, 0.7, 0, 0.015);
  box(g, 'felt', W - 0.3, 0.03, D - 0.3, 0, 0.785, 0); box(g, 'felt_dark', W - 0.4, 0.05, D - 0.4, 0, 0.745, 0);
  for (const s of SIDES) {
    box(g, 'wood', W, 0.12, 0.13, 0, H - 0.06, s * (D / 2 - 0.065), 0.022); box(g, 'wood', 0.13, 0.12, D - 0.2, s * (W / 2 - 0.065), H - 0.06, 0, 0.022);
    for (const x of SIDES) prism2(g, 'felt_dark', x * 0.61, s * (D / 2 - 0.13), 1.02, s, 0);
    prism2(g, 'felt_dark', s * (W / 2 - 0.13), 0, 0.98, s, 1);
    for (const i of up(6)) dot(-0.92 + i * 0.29 + (i > 2 ? 0.39 : 0), s * (D / 2 - 0.06));
    for (const i of [-1, 0, 1]) dot(s * (W / 2 - 0.06), i * 0.3);
  }
  function prism2(q, mat, x, z, L, s, turn) { // cushion: a wedge of cloth along a rail
    const pt = (l, d, y) => turn ? [x - s * d, y, l] : [x + l, y, z - s * d];
    loft(q, mat, [-1, 1].map((e) => [pt(e * L / 2, 0, H - 0.05), pt(e * L / 2, 0, H - 0.008), pt(e * (L / 2 - 0.04), 0.055, H - 0.014), pt(e * (L / 2 - 0.04), 0.045, H - 0.04)]));
  }
  for (const x of [-1, 0, 1]) for (const z of SIDES) {
    const px = x * (W / 2 - 0.135), pz = z * (D / 2 - (x ? 0.135 : 0.1));
    turned(g, 'metal_trim', 'y', [px, H - 0.02, pz], [[0, 0.088], [0.024, 0.088]], 12); turned(g, 'black', 'y', [px, H, pz], [[0, 0.07], [0.007, 0.068]], 12);
    turned(g, 'dark', 'y', [px, 0.56, pz], [[0, 0.05], [0.1, 0.075], [0.18, 0.075]], 7);
  }
  const y = 0.83;
  for (const [x, z, m] of [[0.52, 0, 'gloss_yellow'], [0.592, 0.04, 'gloss_blue'], [0.592, -0.04, 'gloss_red'], [0.664, 0, 'gloss_black'], [0.67, 0.085, 'gloss_green'], [0.74, -0.05, 'orange'], [0.2, -0.36, 'gloss_red'], [-0.34, 0.3, 'gloss_blue'], [-0.6, 0.1, 'white']]) ball(g, m, x, y, z, 0.034, 7, 4);
  // cue resting on the rail, with its chalk
  { const a = [-0.95, H + 0.018, 0.62], b = [0.35, H + 0.012, 0.3], d = b.map((c, i) => c - a[i]), at = (t) => a.map((c, i) => c + d[i] * t); rod(g, 'black', at(0), at(0.28), 0.03); rod(g, 'gold', at(0.28), at(0.3), 0.032); rod(g, 'gloss_cream', at(0.3), at(0.98), 0.02); rod(g, 'tape', at(0.98), at(1), 0.016); }
  box(g, 'tape', 0.035, 0.03, 0.035, 0.42, H + 0.016, D / 2 - 0.06, 0.004);
}

// ---- Hangar light aircraft: the bush plane (art/baku/plane.js) at three-quarter size, all one piece
scaled(0.75, () => {
  const g = 'leisure_plane', oct = (hw, lo, hi, c) => [[hw, lo + c], [hw, hi - c], [hw - c, hi], [c - hw, hi], [-hw, hi - c], [-hw, lo + c], [c - hw, lo], [hw - c, lo]];
  const T = 'plane_trim', S = 'metal_steel', hull = body([[3.08, 0.54, 0.92, 1.94, 0.22], [2.95, 0.6, 0.88, 1.92, 0.16], [2.4, 0.68, 0.82, 2.3, 0.1], [0.5, 0.68, 0.82, 2.3, 0.1], [-0.6, 0.62, 0.82, 2.18, 0.14], [-2.6, 0.36, 0.98, 1.94, 0.12], [-4.02, 0.1, 1.2, 1.76, 0.04]].map(([z, hw, lo, hi, c]) => ({ z, ring: oct(hw, lo, hi, c) })));
  hull.skin(g, 'skin');
  const pane = (e, by, st, l = 0.014) => hull.patch(g, 'gloss_glass', e, by, st, l);
  pane(2, 'x', [[2.9, 0.03, 0.42], [2.44, 0.03, 0.55]]); pane(1, 't', [[2.9, 0.12, 0.88], [2.44, 0.12, 0.88]]);
  for (const st of [[[2.62, 1.66, 1.72], [2.3, 1.62, 2.12], [1.62, 1.62, 2.12]], [[1.52, 1.62, 2.12], [0.86, 1.62, 2.12]], [[-0.72, 1.62, 1.96], [-1.12, 1.62, 1.86]]]) pane(0, 'y', st);
  for (const [z0, z1, lo, hi] of [[2.36, 1.57, 0.96, 2.17], [0.74, -0.52, 0.96, 2.0]]) { hull.patch(g, T, 0, 'y', [[z0, lo, hi], [z1, lo, hi]], 0.005); hull.patch(g, 'skin', 0, 'y', [[z0 - 0.035, lo + 0.035, hi - 0.035], [z1 + 0.035, lo + 0.035, hi - 0.035]], 0.01); }
  pane(0, 'y', [[0.6, 1.62, 1.92], [-0.36, 1.62, 1.9]]);
  hull.patch(g, 'stripe', 0, 'y', [[2.93, 1.2, 1.38], [-0.5, 1.2, 1.38], [-2.6, 1.34, 1.49], [-3.95, 1.5, 1.6]], 0.018); hull.patch(g, 'gold', 0, 'y', [[2.93, 1.11, 1.15], [-0.5, 1.11, 1.15], [-2.6, 1.27, 1.3], [-3.95, 1.46, 1.475]], 0.018);
  // radial engine in an open cowl
  const n = 14, NY = 1.45, tube = (mat, rings, inn = 1) => { const v = rings.flatMap(([z, r]) => up(n).map((i) => { const a = ((i + 0.5) / n) * PI * 2; return [Math.cos(a) * r, NY + Math.sin(a) * r, z]; })); sheet(g, mat, v, up(rings.length - 1).flatMap((k) => up(n).map((i) => { const j = (i + 1) % n; return [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]; })), ([x, y]) => [x * inn, (y - NY) * inn, inn > 0 ? 0.3 : 0]); };
  tube('skin', [[3.14, 0.57], [3.3, 0.62], [3.86, 0.62]]); tube('stripe', [[3.86, 0.62], [4.0, 0.605]]); tube('skin', [[4.0, 0.605], [4.12, 0.55], [4.121, 0.5]]); tube(T, [[4.12, 0.5], [3.5, 0.52]], -1);
  turned(g, T, 'z', [0, NY, 3.0], [[0, 0.5], [0.6, 0.51]], n); turned(g, S, 'z', [0, NY, 3.6], [[0, 0.2], [0.42, 0.18], [0.56, 0.1]], 10);
  for (const i of up(9)) { const a = (i / 9) * PI * 2 + PI / 2, p = (r, z) => [Math.cos(a) * r, NY + Math.sin(a) * r, z]; rod(g, S, p(0.16, 3.82), p(0.36, 3.82), 0.15, 0.17); rod(g, T, p(0.36, 3.82), p(0.47, 3.82), 0.17, 0.19); }
  turned(g, S, 'z', [0.42, 0.84, 2.7], [[0, 0.055], [0.02, 0.065], [0.75, 0.065]], 8);
  turned(g, 'stripe', 'z', [0, NY, 4.2], [[0, 0.17], [0.12, 0.165], [0.26, 0.1], [0.34, 0.02]], 10);
  for (const s of SIDES) { const turn = (q) => { const c = Math.cos(0.5), d = Math.sin(0.5), y = q[1] - NY; return [q[0] * c - y * d, NY + q[0] * d + y * c, q[2]]; }, ring = (r, w, tw) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = i * w / 2, m = j * 0.014; return turn([s * (u * Math.cos(tw) - m * Math.sin(tw)), NY + s * r, 4.29 + u * Math.sin(tw) + m * Math.cos(tw)]); }); loft(g, T, [ring(0.1, 0.1, 0.9), ring(0.4, 0.19, 0.65), ring(0.8, 0.18, 0.4), ring(1.0, 0.15, 0.3)]); loft(g, 'gold', [ring(1.0, 0.15, 0.3), ring(1.15, 0.08, 0.26)]); }
  // wing, flaps, struts
  const LE = 2.5, HG = 1.2, rise = (x) => 2.38 + Math.abs(x) * 0.018, foil = (x, le = LE, th = 1) => [[le, 0], [le - 0.07, 0.062], [le - 0.4, 0.105], [HG, 0.052], [HG, -0.05], [le - 0.35, -0.065], [le - 0.06, -0.045]].map(([z, y]) => [x, rise(x) + y * th, z]);
  const flap = (mat, x0, x1, t0 = 0.84, t1 = 0.84) => loft(g, mat, [[x0, t0], [x1, t1]].map(([x, te]) => [[HG + 0.03, 0.044], [te, 0.004], [te, -0.012], [HG + 0.03, -0.042]].map(([z, y]) => [x, rise(x) + y, z])));
  loft(g, 'skin', [foil(-3.9), foil(0), foil(3.9)]); flap('skin', -0.68, 0.68);
  for (const s of SIDES) {
    loft(g, 'stripe', [foil(s * 3.9), foil(s * 5.2, LE - 0.04), foil(s * 5.5, LE - 0.2, 0.8), foil(s * 5.6, LE - 0.45, 0.5)]); flap('stripe', s * 3.9, s * 5.6, 0.84, 1.04); flap('skin', s * 0.72, s * 2.06); flap('skin', s * 2.1, s * 3.86);
    const lo = [s * 0.66, 0.98, 1.95], hi = [s * 2.88, rise(2.88) - 0.01, 2.2]; box(g, T, 0.26, 0.07, 0.95, s * 2.78, rise(2.78) - 0.075, 1.83, 0.015); rod(g, 'skin', lo, hi, 0.14, 0.05); rod(g, 'skin', [s * 0.66, 0.98, 1.75], [s * 2.88, rise(2.88) - 0.01, 1.45], 0.11, 0.045);
    for (const x of [0.72, 2.08, 3.88]) rod(g, T, [s * x, rise(x) + 0.108, 2.08], [s * x, rise(x) + 0.056, HG], 0.035, 0.006, [1, 0, 0]);
    box(g, s > 0 ? 'red' : 'gloss_green', 0.12, 0.09, 0.3, s * 5.62, rise(5.6) + 0.01, 1.75, 0.02);
    const slab = (mat, pts, th) => loft(g, mat, [-th, th].map((y) => pts.map(([x, z]) => [s * x, 1.64 + y, z])), 0.012);
    slab('skin', [[0.06, -3.1], [1.5, -3.42], [1.72, -3.62], [1.72, -3.92], [0.06, -3.92]], 0.032); slab('skin', [[0.16, -3.96], [1.3, -3.96], [1.3, -4.345], [0.5, -4.4], [0.16, -4.14]], 0.024); slab('stripe', [[1.3, -3.955], [1.73, -3.955], [1.67, -4.31], [1.3, -4.345]], 0.028);
    path(g, T, [[s * 0.42, 0.9, 2.27], [s * 0.86, 0.66, 2.27], [s * 1.0, 0.44, 2.27]], 0.2, 0.06);
    turned(g, 'tyre', 'x', [s * 1.12, 0.42, 2.27], [[-0.17, 0.27], [-0.15, 0.37], [-0.07, 0.42], [0.07, 0.42], [0.15, 0.37], [0.17, 0.27]], 14); disc(g, S, 'x', s * 1.12, 0.42, 2.27, 0.2, 0.36, 8); disc(g, 'stripe', 'x', s * 1.12, 0.42, 2.27, 0.07, 0.4, 6);
    prism(g, 'gold', [[2.02, 0], [2.02, 0.14], [1.83, 0]], s * 1.12 - 0.12, s * 1.12 + 0.12); // chocks, since it is parked
    rod(g, T, [s * 0.085, 0.42, -3.85], [s * 0.085, 0.17, -3.92], 0.05, 0.02);
  }
  letters(g, T, 'N86HH', 0.62, (u, v) => { const x = -1.0 - u, z = 1.36 + v; return [x, rise(x) + 0.066 + Math.min(1, (z - HG) / 0.9) * 0.052, z]; }, [0, 1, 0]);
  prism(g, 'skin', [[-2.2, 1.95], [-3.15, 2.2], [-3.68, 3.02], [-3.98, 3.02], [-3.98, 1.7]], -0.045, 0.045, 0.015); prism(g, 'stripe', [[-4.02, 1.24], [-4.02, 3.04], [-4.4, 3.04], [-4.56, 2.8], [-4.62, 1.85], [-4.45, 1.36]], -0.036, 0.036, 0.012);
  path(g, T, [[0, 1.24, -3.4], [0, 0.62, -3.72], [0, 0.4, -3.86]], 0.1, 0.05, [1, 0, 0]); box(g, T, 0.2, 0.05, 0.08, 0, 0.42, -3.85); turned(g, 'tyre', 'x', [0, 0.18, -3.92], [[-0.06, 0.12], [-0.04, 0.18], [0.04, 0.18], [0.06, 0.12]], 10);
});

// ---- Lighthouse lamp: a beehive of prisms in a brass cage, on its iron clockwork
{
  const g = 'leisure_lens', B = 'metal_trim', I = 'metal_iron', n = 14, R = 0.72;
  turned(g, I, 'y', [0, 0, 0], [[0, 0.84], [0.07, 0.84], [0.1, 0.72], [0.52, 0.66], [0.58, 0.76], [0.66, 0.8], [0.7, 0.8]], n);
  for (const i of up(8)) { const a = (i / 8) * 2 * PI + PI / 8, x = Math.sin(a), z = Math.cos(a); rod(g, 'metal_dark', [x * 0.73, 0.1, z * 0.73], [x * 0.69, 0.54, z * 0.69], 0.07, 0.05, [z, 0, -x]); }
  box(g, B, 0.4, 0.26, 0.04, 0, 0.32, 0.68, 0.012); { const F = plane([0.702, 0.21], [0.702, 0.43]); for (const [i, w] of [[0, 0.13], [1, 0.09], [2, 0.14]]) F.rect(g, 'dark', -w, 0.05 + i * 0.05, w, 0.066 + i * 0.05); }
  turned(g, B, 'y', [0, 0.7, 0], [[0, 0.82], [0.05, 0.82], [0.07, 0.78]], n);
  // lamp inside: burner, chimney and flame
  turned(g, B, 'y', [0, 0.76, 0], [[0, 0.3], [0.04, 0.28], [0.1, 0.1], [0.5, 0.08], [0.56, 0.16], [0.66, 0.16]], 12); turned(g, 'glow_lamp', 'y', [0, 1.44, 0], [[0, 0.1], [0.14, 0.17], [0.42, 0.13], [0.62, 0.03]], 10); turned(g, 'metal_dark', 'y', [0, 2.2, 0], [[0, 0.07], [0.5, 0.05]], 8);
  // prisms, tilting in above and below the drum
  const rad = (y) => { const t = Math.max(0, Math.abs(y - 1.72) - 0.38); return R - t * t * 0.62; };
  for (const i of up(5)) for (const s of SIDES) { const y = 1.72 + s * (0.44 + i * 0.105), r0 = rad(y), r1 = rad(y + s * 0.05), v = turnedOpen(g, i % 2 ? 'glass_prism' : 'glass_pane', [[y - 0.045, r0 - 0.03], [y, r0 + 0.035], [y + 0.045, r1 - 0.02]], n); }
  for (const y of [1.37, 1.47, 1.97, 2.07]) turnedOpen(g, 'glass_prism', [[y - 0.036, R - 0.01], [y, R + 0.035], [y + 0.036, R - 0.01]], n);
  function turnedOpen(q, mat, prof, seg) { const v = prof.flatMap(([y, r]) => up(seg).map((i) => { const a = ((i + 0.5) / seg) * 2 * PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; })); sheet(q, mat, v, up(prof.length - 1).flatMap((k) => up(seg).map((i) => [k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i])), (p) => [p[0], 0, p[2]]); }
  // a bull's-eye in every other bay
  for (const i of up(4)) { const a = i * PI / 2, x = Math.sin(a), z = Math.cos(a), at = (t, r, o) => [x * (R + o) + z * Math.cos(t) * r, 1.72 + Math.sin(t) * r, z * (R + o) - x * Math.cos(t) * r]; loft(g, 'gloss_clear', [[0.0, 0.13], [0.05, 0.09], [0.07, 0.03]].map(([o, r]) => up(8).map((k) => at(k / 8 * 2 * PI, r, o)))); hoop(g, B, [x * (R + 0.01), 1.72, z * (R + 0.01)], 0.15, 0.016, [z, 0, -x], [0, 1, 0], 12, 3); }
  // brass cage
  for (const i of up(8)) { const a = ((i + 0.5) / 8) * 2 * PI, x = Math.sin(a), z = Math.cos(a); path(g, B, [0.76, 1.3, 2.14, 2.7].map((y) => [x * (rad(y) + 0.04), y, z * (rad(y) + 0.04)]), 0.035, 0.03, [z, 0, -x]); }
  for (const y of [1.3, 2.14]) hoop(g, B, [0, y, 0], R + 0.02, 0.022, [1, 0, 0], [0, 0, 1], n, 4);
  turned(g, B, 'y', [0, 2.68, 0], [[0, 0.56], [0.05, 0.58], [0.08, 0.5], [0.2, 0.36], [0.27, 0.16], [0.32, 0.12], [0.37, 0.14], [0.42, 0.1], [0.46, 0.02]], n);
}

// ---- Brass telescope on a weighted post, its big end to +z
{
  const g = 'leisure_scope', B = 'metal_trim', E = [0, 1.24, 0], dir = [0, 0.0998, 0.995], at = (t, y = 0) => [0, E[1] + dir[1] * t + dir[2] * y, dir[2] * t - dir[1] * y];
  turned(g, 'gloss_black', 'y', [0, 0, 0], [[0, 0.2], [0.03, 0.2], [0.05, 0.15], [0.09, 0.06]], 14);
  turned(g, 'wood', 'y', [0, 0.08, 0], [[0, 0.055], [0.05, 0.035], [0.1, 0.05], [0.16, 0.032], [0.7, 0.03], [0.76, 0.046], [0.8, 0.03]], 10);
  turned(g, B, 'y', [0, 0.87, 0], [[0, 0.04], [0.12, 0.04], [0.14, 0.055], [0.2, 0.055]], 10);
  for (const s of SIDES) { path(g, B, [[s * 0.03, 1.06, 0], [s * 0.095, 1.1, 0], [s * 0.095, 1.27, 0]], 0.045, 0.016, [0, 0, 1]); disc(g, 'gloss_black', 'x', s * 0.115, 1.24, 0, 0.035, 0.03, 8); }
  const tube = (mat, prof, seg = 11, y = 0) => { const V = prof.map(([t, r]) => up(seg).map((i) => { const a = ((i + 0.5) / seg) * 2 * PI, c = at(t, y + Math.sin(a) * r); return [c[0] + Math.cos(a) * r, c[1], c[2]]; })); loft(g, mat, V); };
  tube(B, [[-0.12, 0.062], [0.3, 0.07]]); tube('brown', [[-0.08, 0.068], [0.16, 0.0715]]); tube(B, [[0.3, 0.08], [0.34, 0.086], [0.46, 0.086], [0.47, 0.08]]); tube('gloss_glass', [[0.47, 0.07], [0.474, 0.066]]);
  tube(B, [[-0.14, 0.07], [-0.11, 0.07]]); tube(B, [[-0.28, 0.045], [-0.14, 0.047]], 12); tube(B, [[-0.38, 0.032], [-0.28, 0.033]], 10); tube('gloss_black', [[-0.42, 0.042], [-0.4, 0.045], [-0.37, 0.036]], 10);
  tube('gloss_black', [[-0.06, 0.02], [0.14, 0.022], [0.17, 0.028]], 8, 0.112); for (const t of [-0.02, 0.1]) { const a = at(t, 0.06), b = at(t, 0.1); rod(g, B, a, b, 0.02, 0.012, [1, 0, 0]); }
  disc(g, B, 'x', 0.075, ...at(-0.2, -0.02).slice(1), 0.024, 0.05, 8);
}

// ---- Turntable under a show car. Floors come up to 0.1 and the tyres stand at 0.12, so its top lies between
{
  const g = 'leisure_turntable', n = 32;
  wall(g, 'dark', [[0, 2.82], [0.06, 2.82]], n); wall(g, 'metal_trim', [[0.05, 2.85], [0.112, 2.85]], n);
  const ring = (r, y) => up(n).map((i) => { const a = ((i + 0.5) / n) * 2 * PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; });
  const band = (mat, r0, y0, r1, y1) => sheet(g, mat, [...ring(r0, y0), ...ring(r1, y1)], up(n).map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i]), () => [0, 1, 0]);
  band('metal_trim', 2.85, 0.112, 2.72, 0.119); band('grey', 2.72, 0.119, 2.5, 0.119); lid(g, 'dark', 0.115, 2.5, n);
  for (const i of up(16)) { const a = (i / 16) * 2 * PI, c = Math.cos(a), d = Math.sin(a), q = (r, t) => [d * r + c * t, 0.1185, c * r - d * t]; sheet(g, 'grey', [q(0.5, -0.02), q(0.5, 0.02), q(2.5, 0.03), q(2.5, -0.03)], [[0, 1, 2, 3]], () => [0, 1, 0]); }
}

const res = await ba.asset.export(await finish(params.out));
const tris = {}; for (const o of Array.from(bpy.data.objects)) { let t = 0; for (const p of o.data.polygons) t += p.vertices.length - 2; tris[o.name] = t; }
return { tris, warnings: res.warnings, bytes: res.bytes };

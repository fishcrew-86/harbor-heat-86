// Everyone who isn't crew: officers, gang members, drivers, and the parts the street crowd is put together from. Rebuild from the repo root:
//   ba --session people script --params '{"out":"<abs path>/src/assets/models/art/people.glb"}' art/baku/people.js
// Coordinates are the GAME's: x to the character's left, y up, z forwards, in metres.
// `person_<outfit>_<part>` are bodies for createAgentRig, cut at the same joints as the crew (CREW_JOINTS in crewLooks.ts).
// `ped_<part>` are one bone each for pedestrianMeshes.ts, on that bone's own origin. Colours come from npcMeshes.ts and
// pedestrianMeshes.ts by material name. The helpers follow crew.js, so everybody is built by the same hand.
import bpy from 'bpy';
await ba.session.reset({});
const D = bpy.data, C = bpy.context;
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = {
  skin: 0xe2ab86, skin_dark: 0xb5896b, hair: 0x5a3a22, hair_light: 0x7a5232, top: 0x3a4a66, top_dark: 0x28344a, shirt: 0xb8c4d4, shirt_dark: 0x8d99aa, trousers: 0x3f6596, trousers_dark: 0x2f4d74,
  shoe: 0x2a2624, sole: 0x15130f, belt: 0x3b2415, accent: 0xd9483b, lens: 0x1b1b22, metal: 0xd4af37, steel: 0xb9bfc8, eye: 0x2a1c18, iris: 0x5a3a22, white: 0xf3efe6, lip: 0xb9705a, mask: 0x1a2130, legs: 0xb5896b, glove: 0xc9a36a, glove_dark: 0x8f7044,
  glow_badge: 0xc79a34, glow_trim: 0x8d97a8,
};
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {}, slots = Object.keys(PAL);
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  m.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color').default_value = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
  mats[n] = m;
}
const J = {
  pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 1.62, 0], hair: [0, 1.62, 0], mask: [0, 1.62, 0],
  thigh_l: [0.11, 0.86, 0], thigh_r: [-0.11, 0.86, 0], shin_l: [0.11, 0.44, 0], shin_r: [-0.11, 0.44, 0],
  upper_arm_l: [0.29, 1.5, 0], upper_arm_r: [-0.29, 1.5, 0], forearm_l: [0.29, 1.165, 0], forearm_r: [-0.29, 1.165, 0],
};
/** Models by name, each a list of [material, points, faces] */
const models = {};
/** What the parts being made now are called, and where their points go in the model */
let prefix = '', place = (g, p) => p;
const range = (n) => [...Array(n).keys()];
/** Closed skin through rings of points that all have the same count */
function loft(group, mat, rings) {
  const n = rings[0].length, f = [range(n).reverse(), range(n).map((i) => (rings.length - 1) * n + i)];
  for (let r = 0; r + 1 < rings.length; r++) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  mesh(group, mat, rings.flat(), f);
}
/** A closed piece, its faces turned to point outwards */
function mesh(group, mat, points, faces) {
  const p = points.map((q) => place(group, q));
  let volume = 0;
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
    const [a, b, c] = [p[f[0]], p[f[i]], p[f[i + 1]]];
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  (models[`${prefix}_${group}`] ??= []).push([mat, p, volume < 0 ? faces.map((f) => [...f].reverse()) : faces]);
}
const pw = (v, p) => Math.sign(v) * Math.abs(v) ** p;
/** Level ring round (cx, cz); sq under 1 squares it off */
const ring = ([y, rx, rz, cx = 0, cz = 0], n = 10, sq = 0.8) => range(n).map((i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [cx + pw(Math.sin(a), sq) * rx, y, cz + pw(Math.cos(a), sq) * rz]; });
/** Solid through [y, rx, rz, cx, cz] stations */
const body = (g, m, st, n, sq) => loft(g, m, st.map((s) => ring(s, n, sq)));
const shellRing = ([y, rx, rz, gap, cz = 0], t = 0.02, n = 9, sq = 0.8) => {
  const a0 = Math.asin(Math.min(0.98, (gap / rx) ** (1 / sq)));
  const side = (d) => range(n).map((i) => { const a = a0 + (i / (n - 1)) * (Math.PI * 2 - 2 * a0); return [pw(Math.sin(a), sq) * (rx - d), y, cz + pw(Math.cos(a), sq) * (rz - d)]; });
  return [...side(0), ...side(t).reverse()];
};
/** Shell open at the front through [y, rx, rz, gap, cz] stations: gap is half the opening's width, t the cloth's thickness */
const shell = (g, m, st, t, n, sq) => loft(g, m, st.map((q) => shellRing(q, t, n, sq)));
/** How far forward (side 1) or back (side -1) a garment made of these rings reaches at (x, y), so trim can lie on it */
const surface = (rings) => Object.assign((x, y, side) => {
  const up = [...rings].sort((a, b) => a[0][1] - b[0][1]);
  const i = Math.max(0, Math.min(up.length - 2, up.findIndex((r) => r[0][1] > y) - 1)), k = Math.max(0, Math.min(1, (y - up[i][0][1]) / (up[i + 1][0][1] - up[i][0][1])));
  const ring = up[i].map((p, j) => p.map((v, c) => v + (up[i + 1][j][c] - v) * k));
  let z = -Infinity;
  ring.forEach((p, j) => { const q = ring[(j + 1) % ring.length], lo = Math.min(p[0], q[0]), hi = Math.max(p[0], q[0]); if (x >= lo && x <= hi && hi > lo) z = Math.max(z, side * (p[2] + (q[2] - p[2]) * (x - p[0]) / (q[0] - p[0]))); });
  return z === -Infinity ? 0 : side * z;
}, { rings });
/** Strip of cloth lying on a surface along [x, y] points; w is its width */
function tape(g, m, on, pts, w, side = -1, off = 0.007) {
  // also bend it wherever it crosses an edge of the cloth, so it never sinks in
  const bends = pts.flatMap(([x, y], i) => {
    if (i + 1 === pts.length) return [[x, y]];
    const [X, Y] = pts[i + 1], near = on.rings.reduce((q, r) => (Math.abs(r[0][1] - (y + Y) / 2) < Math.abs(q[0][1] - (y + Y) / 2) ? r : q));
    const cuts = [...near.filter((p) => p[2] * side > 0).map((p) => (p[0] - x) / (X - x)), ...on.rings.map((r) => (r[0][1] - y) / (Y - y))].filter((t) => t > 0.02 && t < 0.98).sort((a, b) => a - b).filter((t, k, all) => !k || t - all[k - 1] > 0.08);
    return [[x, y], ...cuts.map((t) => [x + (X - x) * t, y + (Y - y) * t])];
  });
  loft(g, m, bends.map(([x, y], i) => {
    const a = bends[Math.max(0, i - 1)], b = bends[Math.min(bends.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / l) * w / 2, ny = ((b[0] - a[0]) / l) * w / 2;
    return [[1, off], [-1, off], [-1, -0.01], [1, -0.01]].map(([s, o]) => [x + s * nx, y + s * ny, on(x + s * nx, y + s * ny, side) + side * o]);
  }));
}
/** Flat badge lying on a surface, from an outline of [x, y] points */
const badge = (g, m, on, pts, side = -1, off = 0.004) => loft(g, m, [off, -0.01].map((o) => pts.map(([x, y]) => [x, y, on(x, y, side) + side * o])));
/** Flat piece: an outline of [x, y, z] points, thickened by d along z (or x) */
const slab = (g, m, pts, d, axis = 2) => loft(g, m, [-d / 2, d / 2].map((o) => pts.map((p) => p.map((v, i) => (i === axis ? v + o : v)))));
const box = (g, m, x, y, z, w, h, d) => slab(g, m, [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], d);
/** Low-poly ball, stretched by (sx, sy, sz) */
const ball = (g, m, x, y, z, r, sx = 1, sy = 1, sz = 1, n = 7) => loft(g, m, [-0.9, -0.35, 0.35, 0.9].map((h) => ring([y + h * r * sy, Math.sqrt(1 - h * h) * r * sx, Math.sqrt(1 - h * h) * r * sz, x, z], n, 1)));
/** Faceted curl: a tumbled 20-sided ball */
function curl(g, m, x, y, z, r, spin) {
  const p = (1 + Math.sqrt(5)) / 2, l = Math.hypot(1, p), c = Math.cos(spin), s = Math.sin(spin);
  const pts = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]].map(([a, b, d]) => {
    const u = a * c - b * s, v = a * s + b * c, w = v * c - d * s, q = v * s + d * c;
    return [x + u / l * r, y + w / l * r, z + q / l * r];
  });
  mesh(g, m, pts, [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]);
}
/** Round strand through [x, y, z, r] points */
function strand(g, m, pts, n = 7, flat = 1) {
  loft(g, m, pts.map(([x, y, z, r], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[1] - a[1], b[2] - a[2]) || 1, uy = -(b[2] - a[2]) / l, uz = (b[1] - a[1]) / l; // across the strand, in the y-z plane
    return range(n).map((k) => { const t = ((k + 0.5) / n) * Math.PI * 2; return [x + Math.cos(t) * r, y + Math.sin(t) * r * uy * flat, z + Math.sin(t) * r * uz * flat]; });
  }));
}
const both = (f) => { f(1, 'l'); f(-1, 'r'); };

// ---- shared anatomy
/** Level ring round the top of one thigh, which reaches the middle of the body; g grows it */
const thighTop = (y, a, s, g = 0) => { const o = 0.11 + a * 0.95; return ring([y, (o - 0.002) / 2 + g, a * 1.1 + g, s * (o + 0.002) / 2]); };
/** Trousers: r = [hip, knee, calf, hem] radii. The thighs meet between the legs */
function legs(r, { boot = false, stripe = false, lace = boot ? 'sole' : 'accent' } = {}) {
  const [a, k, c, h] = r;
  both((s, e) => {
    const x = s * 0.11;
    loft(`thigh_${e}`, 'trousers', [ring([0.95, a * 0.475 + 0.02, a * 1.04, s * (a * 0.475 + 0.055)]), thighTop(0.885, a, s), thighTop(0.76, a, s), ...[[0.66, a * 0.95, a * 1.06, x], [0.55, (a + k) * 0.5, (a + k) * 0.53, x], [0.46, k, k * 1.06, x, 0.004], [0.41, k * 0.9, k * 0.95, x, 0.004], [0.375, k * 0.5, k * 0.55, x]].map((q) => ring(q))]);
    body(`shin_${e}`, 'trousers', [[0.5, k * 0.5, k * 0.55, x], [0.475, k * 0.88, k * 0.92, x], [0.44, k * 0.97, k * 1.02, x, 0.002], [0.33, c, c * 1.12, x, -0.012], [0.2, boot ? 0.068 : (c + h) * 0.5, boot ? 0.08 : (c + h) * 0.53, x, boot ? 0 : -0.008], ...(boot ? [[0.165, 0.069, 0.081, x], [0.162, 0.05, 0.06, x]] : [[0.1, h, h * 1.12, x, 0], [0.075, h * 0.98, h * 1.1, x, 0.004]])]);
    if (stripe) { box(`thigh_${e}`, 'accent', x + s * (a * 0.965), 0.66, 0, 0.012, 0.36, 0.026); slab(`shin_${e}`, 'accent', [[k * 0.97, 0.43, 0], [c, 0.33, -0.012], [h, 0.1, 0]].map(([q, y, z]) => [x + s * q, y, z + 0.013]).concat([[h, 0.1, 0], [c, 0.33, -0.012], [k * 0.97, 0.43, 0]].map(([q, y, z]) => [x + s * q, y, z - 0.013])), 0.014, 0); }
    shoe(`shin_${e}`, x, boot, lace);
  });
}
/** Shoe or boot, its sole on the ground */
function shoe(g, x, boot, lace) {
  const foot = (y, w, z0, z1) => range(10).map((i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return [x + pw(Math.sin(a), 0.7) * w, y, (z0 + z1) / 2 + pw(Math.cos(a), 0.75) * (z1 - z0) / 2]; });
  loft(g, 'sole', [foot(0, 0.054, -0.085, 0.195), foot(0.012, 0.058, -0.09, 0.2), foot(0.034, 0.057, -0.088, 0.198)]);
  loft(g, 'shoe', [foot(0.032, 0.054, -0.084, 0.192), foot(0.06, 0.053, -0.082, 0.184), foot(0.082, 0.049, -0.078, 0.13), ...(boot ? [foot(0.12, 0.054, -0.074, 0.076), foot(0.2, 0.061, -0.072, 0.07), foot(0.21, 0.056, -0.066, 0.064)] : [foot(0.1, 0.042, -0.062, 0.08), foot(0.13, 0.034, -0.044, 0.044)])]);
  // laces, bedded in the tongue
  for (const [y, z, w] of boot ? [[0.099, 0.1035, 0.036], [0.121, 0.0785, 0.034], [0.143, 0.075, 0.034]] : [[0.087, 0.112, 0.044], [0.0985, 0.082, 0.04], [0.113, 0.06, 0.036]]) box(g, lace, x, y, z, w, 0.009, 0.012);
}
/** What the hands are drawn in: skin, or gloves */
let handCloth = ['skin', 'skin_dark'];
/** Hand in a loose fist round the gun grip, its centre 0.66 below the shoulder */
function hand(e, s, k = 1) {
  const g = `forearm_${e}`, x = s * 0.29;
  body(g, handCloth[0], [[0.945, 0.027 * k, 0.031 * k, x], [0.882, 0.029 * k, 0.039 * k, x, 0.002], [0.85, 0.03 * k, 0.047 * k, x + s * 0.002, 0.002], [0.822, 0.021 * k, 0.045 * k, x + s * 0.005, 0.001]], 8, 0.7);
  box(g, handCloth[1], x, 0.814, 0.001, 0.036 * k, 0.03, 0.078 * k); // the dark between the fingers
  // four fingers, curled in from the knuckles
  [[0.0345, 0, 0.0084], [0.0118, -0.005, 0.0087], [-0.011, -0.003, 0.0084], [-0.0325, 0.005, 0.0076]].forEach(([z, dy, w]) => {
    const path = [[0.011, 0.846], [0.0175, 0.804 + dy], [-0.003, 0.785 + dy], [-0.024, 0.803 + dy]];
    loft(g, handCloth[0], path.map(([px, py], i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * 0.0105, ny = (b[0] - a[0]) / l * 0.0105;
      return [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([o, q]) => [x + s * (px + o * nx) * k, py + o * ny, (z + q * w) * k]);
    }));
  });
  strand(g, handCloth[0], [[x - s * 0.012, 0.878, 0.03 * k, 0.014], [x - s * 0.018, 0.85, 0.052 * k, 0.0145], [x - s * 0.02, 0.822, 0.056 * k, 0.011]], 6); // thumb
}
/**
 * Sleeves and arms. up/lo: radii at the shoulder, above the elbow, at the elbow and the wrist. `end` is how far down the
 * sleeve goes (y), in cloth `m`; below it the arm is bare.
 */
function arms(m, [r0, r1, r2, r3], end, { cuff = null, inset = 0.018, hk = 1, pad = 0 } = {}) {
  both((s, e) => {
    const x = s * 0.29, i = -s * inset, u = `upper_arm_${e}`, f = `forearm_${e}`;
    const short = end > 1.165;
    // the shoulder slopes out of the collar instead of standing up beside it
    const up = [[1.556 + pad, r0 * 0.5, r0 * 0.62, x - s * 0.062], [1.54 + pad, r0 * 0.8, r0 * 0.92, x - s * 0.044], [1.505 + pad, r0 * 0.96, r0 * 1.08, x - s * 0.026], [1.455, r0, r0 * 1.1, x + i], [1.39, r0 * 0.94, r0 * 1.03, x + i * 0.7]];
    const low = [[1.3, r1, r1 * 1.08, x + i * 0.3], [1.2, r2 * 1.06, r2 * 1.1, x], [1.165, r2, r2 * 1.04, x], [1.135, r2 * 0.85, r2 * 0.9, x], [1.115, r2 * 0.45, r2 * 0.5, x]];
    if (short) {
      body(u, m, [...up, [end, r1 * 1.2, r1 * 1.26, x + i * 0.3], [end - 0.004, r1 * 0.9, r1 * 0.95, x + i * 0.3]]);
      body(u, 'skin', [[end + 0.03, r1 * 0.85, r1 * 0.9, x + i * 0.3], ...low.slice(1).map((q) => [q[0], q[1] * 0.9, q[2] * 0.9, q[3]])]);
      if (cuff) body(u, cuff, [[end + 0.014, r1 * 1.24, r1 * 1.3, x + i * 0.3], [end - 0.008, r1 * 1.25, r1 * 1.31, x + i * 0.3]]);
    } else body(u, m, [...up, ...low]);
    const k = short ? 0.9 : 1;
    const arm = (y) => r2 + (r3 - r2) * (1.165 - y) / 0.265;
    if (short || end > 0.95) body(f, 'skin', [[1.2, r2 * 0.4, r2 * 0.45, x], [1.19, r2 * 0.78 * k, r2 * 0.82 * k, x], [1.15, r2 * 0.88 * k, r2 * 0.94 * k, x], [1.08, r2 * 0.86 * k, r2 * 0.92 * k, x], [0.9, r3 * 0.82, r3 * 0.95, x]], short ? 10 : 8);
    if (!short) {
      body(f, m, [[1.212, r2 * 0.45, r2 * 0.5, x], [1.195, r2 * 0.84, r2 * 0.88, x], [1.165, r2 * 0.97, r2 * 1.01, x], [1.11, r2 * 0.99, r2 * 1.05, x], [end, arm(end) * 1.02, arm(end) * 1.1, x], [end - 0.003, arm(end) * 0.8, arm(end) * 0.85, x]]);
      if (cuff) body(f, cuff, [[end + 0.026, arm(end) * 1.07, arm(end) * 1.15, x], [end - 0.006, arm(end) * 1.09, arm(end) * 1.17, x]]);
    }
    hand(e, s, hk);
  });
}
/** Pelvis and belt: a is the hip radius given to legs(), d the waist's depth. The thighs carry the outside of the hips up under the jacket, so no edge shows there when a leg swings; the seat fills the middle, flush with them */
function hips(a, waist, d, { belt = 'belt', buckle = 'metal' } = {}) {
  const seat = (y, front, side, up = 0) => [1, -1].flatMap((s) => range(5).map((k) => k + (s < 0 ? 5 : 0)).map((k) => { const edge = k % 5 === 0 || k % 5 === 4, [x, , z] = thighTop(y, a, s, edge ? front : side)[k]; return [x, edge ? y : y + up, z]; }));
  loft('pelvis', 'trousers', [ring([0.75, 0.012, a * 0.8, 0, a * 0.08]), seat(0.812, -0.005, -0.02, 0.03), seat(0.885, 0.0015, -0.016), ...[[0.95, waist * 1.015, d * 0.98], [0.985, waist, d * 0.94], [1.0, waist * 0.97, d * 0.9]].map((q) => ring(q))]);
  if (!belt) return;
  body('pelvis', belt, [[0.953, waist * 1.03, d * 1.005], [0.993, waist * 1.03, d * 0.985]], 10);
  if (buckle) box('pelvis', buckle, 0, 0.974, d * 0.985, 0.05, 0.034, 0.012);
}
/** The body under the clothes, in shirt cloth: w = half widths at waist, chest and shoulder; d depths at waist and chest */
function trunk(m, [waist, chest, sh], [dw, dc], { bust = 0, belly = 0 } = {}) {
  body('torso', m, [[0.95, waist * 0.98, dw], [1.02, waist, dw + belly * 0.7, 0, belly * 0.5], [1.12, waist * 1.01, dw + belly, 0, belly * 0.6], [1.24, (waist + chest) * 0.51, (dw + dc) / 2 + belly * 0.5, 0, belly * 0.4 + bust * 0.35],
    [1.33, chest * 0.99, dc + bust * 0.5, 0, bust * 0.5], [1.42, chest, dc, 0, bust * 0.2], [1.5, sh, dc * 0.84, 0, -0.006], [1.55, sh * 0.8, Math.max(0.078, dc * 0.64), 0, -0.01], [1.585, sh * 0.45, 0.07, 0, -0.01], [1.6, 0.068, 0.062, 0, -0.008]], 10);
}
/** Head: w scales its width, jaw the width of the jaw */
function head({ w = 1, jaw = 1, lips = 1, brow = 1, nose = 1, eyes = 1 } = {}) {
  const g = 'head';
  body(g, 'skin', [[1.5, 0.062 * w, 0.062, 0, -0.01], [1.6, 0.055 * w, 0.058, 0, -0.006], [1.72, 0.055 * w, 0.058, 0, -0.01]], 9, 1);
  const skull = [[1.655, 0.034 * jaw, 0.03, 0, 0.07], [1.668, 0.056 * jaw, 0.062, 0, 0.044], [1.705, 0.084 * jaw, 0.096, 0, 0.016], [1.765, 0.104 * w, 0.116, 0, 0.006], [1.83, 0.11 * w, 0.121, 0, 0.002], [1.89, 0.11 * w, 0.124, 0, -0.002], [1.95, 0.094 * w, 0.108, 0, -0.008], [1.985, 0.056 * w, 0.066, 0, -0.012]].map((q) => ring(q, 12, 0.85)), face = surface(skull);
  loft(g, 'skin', skull);
  // nose, eyes, brows, mouth, ears
  loft(g, 'skin', [[[-0.009, 1.838, 0.11], [0.009, 1.838, 0.11], [0.006, 1.838, 0.126], [-0.006, 1.838, 0.126]], [[-0.018 * nose, 1.776, 0.105], [0.018 * nose, 1.776, 0.105], [0.011 * nose, 1.778, 0.15], [-0.011 * nose, 1.778, 0.15]], [[-0.015, 1.766, 0.105], [0.015, 1.766, 0.105], [0.008, 1.767, 0.136], [-0.008, 1.767, 0.136]]]);
  // the front of the face at x, so flat pieces follow it round
  const f = (x) => 0.12 - Math.max(0, x - 0.035) * 0.6;
  const on = (m, pts, off, d) => both((s) => slab(g, m, pts.map(([x, y]) => [s * x, y, f(x) + off]), d));
  on('white', [[0.02, 1.818], [0.034, 1.8085], [0.056, 1.809], [0.071, 1.824], [0.058, 1.838], [0.032, 1.838]], 0.001, 0.014);
  on('iris', [[0.031, 1.823], [0.038, 1.8105], [0.053, 1.8105], [0.06, 1.823], [0.053, 1.836], [0.038, 1.836]], 0.0035, 0.014);
  on('eye', [[0.0385, 1.823], [0.0455, 1.8155], [0.0525, 1.823], [0.0455, 1.8305]], 0.006, 0.014);
  // upper lid and lashes: `eyes` sweeps them out
  on('eye', [[0.016, 1.825], [0.032, 1.832], [0.058, 1.832], [0.072 + 0.004 * eyes, 1.824 + 0.004 * eyes], [0.06, 1.8405 + 0.0015 * eyes], [0.031, 1.8395 + 0.0015 * eyes]], 0.0065, 0.014);
  on('hair', [[0.017, 1.853], [0.05, 1.862], [0.077, 1.856], [0.052, 1.863 + 0.011 * brow], [0.018, 1.854 + 0.015 * brow]], 0.002, 0.018);
  both((s) => {
    slab(g, 'white', [[s * 0.047, 1.827], [s * 0.052, 1.827], [s * 0.052, 1.832], [s * 0.047, 1.832]].map(([x, y]) => [x, y, f(Math.abs(x)) + 0.0085]), 0.014); // glint
    slab(g, 'skin', [[s * 0.112 * w, 1.785, 0.012], [s * 0.112 * w, 1.848, 0.016], [s * 0.112 * w, 1.85, -0.016], [s * 0.112 * w, 1.8, -0.014]], 0.022, 0);
  });
  // a bowed upper lip over a fuller lower one, with the mouth's line between them
  const mouth = (m, pts, off) => slab(g, m, pts.map(([x, y]) => [x, y, face(x, y, 1) + off]), 0.012);
  both((s) => {
    mouth('eye', [[0, 1.7225], [s * 0.026, 1.7235], [s * 0.032, 1.727], [s * 0.026, 1.7275], [0, 1.7275]], -0.0005);
    mouth('lip', [[0, 1.7265], [s * 0.026, 1.7272], [s * 0.031, 1.728], [s * 0.011, 1.7285 + 0.009 * lips], [0, 1.7285 + 0.0065 * lips]], 0.002);
    mouth('lip', [[0, 1.7238], [s * 0.026, 1.7245], [s * 0.014, 1.7215 - 0.0095 * lips], [0, 1.7215 - 0.0105 * lips]], 0.002);
  });
}
/** Hair that hugs the skull: open over the face up to the hairline, then closed over the crown. t = thickness */
function cap(t, { hairline = 1.895, nape = 1.72, side = 1, w = 1, top = 0, n = 9 } = {}) {
  shell('hair', 'hair', [[nape, (0.098 + t) * w, 0.112 + t, 0.085 * side, -0.014], [1.78, (0.11 + t) * w, 0.122 + t, 0.1 * side, -0.01], [1.84, (0.113 + t) * w, 0.125 + t, 0.1 * side, -0.006], [hairline, (0.112 + t) * w, 0.126 + t, 0.088 * side, -0.004]], 0.03 + t, n, 0.9);
  body('hair', 'hair', [[hairline - 0.012, (0.11 + t) * w, 0.125 + t, 0, -0.004], [1.94, (0.106 + t) * w, 0.12 + t, 0, -0.006], [1.985 + t * 0.6 + top, (0.076 + t) * w, 0.086 + t, 0, -0.01], [2.005 + t + top, 0.04 * w, 0.046, 0, -0.012]], n < 10 ? 10 : 12, 0.9);
}
/** Ski mask: a balaclava with an eye slot, over the whole head and neck */
function mask(w = 1) {
  const g = 'mask', r = (y, rx, rz, cz) => [y, (rx + 0.014) * w, rz + 0.016, 0, cz];
  body(g, 'mask', [[1.53, 0.078 * w, 0.078, 0, -0.008], [1.6, 0.07 * w, 0.074, 0, -0.004], r(1.655, 0.062, 0.07, 0.03), r(1.705, 0.092, 0.104, 0.016), r(1.765, 0.108, 0.13, 0.01), [1.8, 0.126 * w, 0.14, 0, 0.004]], 12, 0.85);
  shell(g, 'mask', [[1.798, 0.126 * w, 0.14, 0.082, 0.004], [1.852, 0.127 * w, 0.141, 0.082, 0]], 0.022, 12, 0.85);
  body(g, 'mask', [[1.85, 0.127 * w, 0.141, 0, 0], r(1.9, 0.114, 0.126, -0.002), r(1.955, 0.098, 0.112, -0.008), [2.0, 0.06 * w, 0.07, 0, -0.012], [2.01, 0.03, 0.035, 0, -0.012]], 12, 0.85);
}
/** Notched lapels lying on the jacket (its shell stations st), from the collar down to the button at y = bottom */
function lapels(m, st, bottom, w = 0.07) {
  const on = surface(st.map((q) => shellRing(q, 0.022))), up = [...st].sort((a, b) => a[0] - b[0]);
  const gap = (y) => { const i = Math.max(0, up.findIndex((q) => q[0] > y) - 1), a = up[i], b = up[i + 1]; return a[3] + (b[3] - a[3]) * (y - a[0]) / (b[0] - a[0]); };
  both((s) => loft('torso', m, [[bottom, 0.012], [1.325, w * 0.62], [1.415, w], [1.44, w * 0.6], [1.45, w * 0.95], [1.5, w * 0.85], [1.56, w * 0.6]].map(([y, d]) => {
    const x0 = gap(y) + 0.0005, x1 = x0 + d, z0 = on(x0, y, 1), z1 = on(x1, y, 1);
    return [[s * (x0 - 0.004), y, z0 + 0.009], [s * x1, y, z1 + 0.007], [s * x1, y, z1 - 0.01], [s * (x0 - 0.004), y, z0 - 0.01]];
  })));
}
/** Peak of a cap: starts on the band at y and dips towards the front */
function peak(g, m, y, rx, rz, reach, drop, cz = 0, half = 1.15, n = 7) {
  const at = (r, t, dy) => { const a = -half + (2 * half * t) / (n - 1), c = Math.cos((a / half) * Math.PI / 2); return [Math.sin(a) * (rx + r * 0.1), y + dy - drop * c * (r ? 1 : 0), cz + Math.cos(a) * rz + r * c]; };
  loft(g, m, [0, -0.01].map((dy) => [...range(n).map((t) => at(0, t, dy)), ...range(n).map((t) => at(reach, n - 1 - t, dy))]));
}
/** Moustache under the nose; `droop` pulls its ends down */
const tache = (droop = 0, m = 'hair') => both((s) => slab('hair', m, [[0, 1.759, 0.136], [s * 0.026, 1.754, 0.127], [s * 0.046, 1.735 - droop, 0.111], [s * 0.039, 1.728 - droop, 0.114], [s * 0.017, 1.739, 0.127], [0, 1.743, 0.134]], 0.022));
/** Aviators with thin rims */
function aviators() {
  both((s) => {
    slab('hair', 'lens', [[s * 0.014, 1.846, 0.137], [s * 0.066, 1.848, 0.126], [s * 0.07, 1.822, 0.124], [s * 0.052, 1.795, 0.128], [s * 0.028, 1.796, 0.135], [s * 0.014, 1.818, 0.138]], 0.008);
    slab('hair', 'metal', [[s * 0.009, 1.851, 0.134], [s * 0.07, 1.853, 0.1225], [s * 0.075, 1.822, 0.12], [s * 0.054, 1.79, 0.1245], [s * 0.026, 1.791, 0.1315], [s * 0.009, 1.817, 0.1345]], 0.008);
    loft('hair', 'metal', [[0.068, 0.12], [0.104, 0.085], [0.112, 0.0]].map(([x, z]) => [[s * x, 1.841, z], [s * (x + 0.005), 1.841, z], [s * (x + 0.005), 1.848, z], [s * x, 1.848, z]]));
  });
  box('hair', 'metal', 0, 1.846, 0.137, 0.03, 0.006, 0.006);
}
/** Two points of a shirt collar folded down at the neck */
const collarPoints = (m, z = 0) => both((s) => slab('torso', m, [[s * 0.006, 1.545, 0.098 + z], [s * 0.05, 1.6, 0.066 + z], [s * 0.078, 1.58, 0.05 + z], [s * 0.072, 1.525, 0.108 + z], [s * 0.044, 1.505, 0.122 + z]], 0.016));
const skinOf = (st, n = 12) => surface(st.map((q) => ring(q, n)));
const shellOf = (st) => surface(st.map((q) => shellRing(q, 0.022)));

const PEOPLE = {
  // Patrol officer: navy uniform jacket and tie, shield, shoulder patches, full duty belt, peaked cap
  cop() {
    hips(0.1, 0.172, 0.124, { belt: null });
    legs([0.1, 0.077, 0.076, 0.064], { stripe: true, lace: 'lens' });
    const coat = [[0.95, 0.166, 0.122], [0.995, 0.188, 0.138], [1.1, 0.192, 0.143], [1.23, 0.204, 0.147], [1.34, 0.222, 0.15], [1.44, 0.238, 0.14], [1.53, 0.248, 0.109, 0, -0.008], [1.572, 0.208, 0.089, 0, -0.012], [1.605, 0.098, 0.077, 0, -0.012]], on = skinOf(coat);
    body('torso', 'top', coat, 12);
    badge('torso', 'shirt', on, [[-0.058, 1.568], [0.058, 1.568], [0.03, 1.44], [0, 1.37], [-0.03, 1.44]], 1, 0.005);
    tape('torso', 'lens', on, [[0, 1.545], [0, 1.47], [0, 1.385]], 0.034, 1, 0.013); // tie
    box('torso', 'lens', 0, 1.55, 0.098, 0.03, 0.03, 0.02);
    collarPoints('shirt');
    both((s) => {
      tape('torso', 'top_dark', on, [[s * 0.064, 1.566], [s * 0.052, 1.46], [s * 0.006, 1.345]], 0.03, 1, 0.011); // lapels
      badge('torso', 'top_dark', on, [[s * 0.07, 1.375], [s * 0.15, 1.375], [s * 0.15, 1.345], [s * 0.11, 1.33], [s * 0.07, 1.345]], 1, 0.013);
      badge('torso', 'top_dark', on, [[s * 0.074, 1.345], [s * 0.146, 1.345], [s * 0.146, 1.262], [s * 0.074, 1.262]], 1, 0.007);
      box('torso', 'metal', s * 0.11, 1.345, 0.158, 0.012, 0.012, 0.01);
      // shoulder straps
      slab('torso', 'top_dark', [[s * 0.09, 1.612, -0.036], [s * 0.225, 1.566, -0.03], [s * 0.225, 1.566, 0.016], [s * 0.09, 1.612, 0.012]], 0.014, 1);
      box('torso', 'metal', s * 0.116, 1.613, -0.012, 0.012, 0.012, 0.012);
    });
    for (const y of [1.3, 1.2, 1.1, 1.02]) box('torso', 'metal', 0, y, on(0, y, 1) + 0.003, 0.016, 0.016, 0.012);
    tape('torso', 'top_dark', on, [[0.02, 1.33], [0.02, 1.18], [0.02, 0.98]], 0.006, 1, 0.003);
    // shield on the left of the chest, name plate on the right
    badge('torso', 'glow_badge', on, [[0.075, 1.442], [0.092, 1.436], [0.11, 1.45], [0.128, 1.436], [0.145, 1.442], [0.143, 1.408], [0.11, 1.382], [0.077, 1.408]], 1, 0.018);
    badge('torso', 'metal', on, [[-0.075, 1.41], [-0.145, 1.41], [-0.145, 1.39], [-0.075, 1.39]], 1, 0.012);
    // back: yoke, two pleats
    tape('torso', 'top_dark', on, [[0.21, 1.475], [0.07, 1.455], [-0.07, 1.455], [-0.21, 1.475]], 0.012, -1, 0.005);
    both((s) => tape('torso', 'top_dark', on, [[s * 0.11, 1.45], [s * 0.105, 1.2], [s * 0.085, 1.0]], 0.008, -1, 0.004));
    // microphone on the shoulder, its lead running down to the radio
    box('torso', 'lens', -0.13, 1.5, 0.118, 0.04, 0.055, 0.034);
    strand('torso', 'lens', [[-0.14, 1.475, 0.118, 0.006], [-0.186, 1.38, 0.112, 0.006], [-0.206, 1.24, 0.07, 0.006], [-0.2, 1.06, 0.04, 0.006]], 5);
    // duty belt: buckle, holster and pistol on the right hip, pouches, radio, handcuffs and torch
    body('pelvis', 'belt', [[0.93, 0.182, 0.132], [0.938, 0.188, 0.138], [0.985, 0.188, 0.138], [0.993, 0.182, 0.132]], 12);
    box('pelvis', 'steel', 0, 0.962, 0.138, 0.062, 0.044, 0.014);
    slab('pelvis', 'belt', [[-0.185, 0.985, 0.045], [-0.185, 0.985, -0.035], [-0.185, 0.86, -0.02], [-0.185, 0.8, 0.0], [-0.185, 0.8, 0.03], [-0.185, 0.88, 0.05]], 0.05, 0);
    slab('pelvis', 'lens', [[-0.19, 1.0, 0.012], [-0.19, 1.035, -0.05], [-0.19, 1.018, -0.064], [-0.19, 0.975, -0.022]], 0.03, 0);
    box('pelvis', 'top_dark', -0.212, 0.93, 0.01, 0.006, 0.02, 0.07);
    both((s) => { box('pelvis', 'lens', s * 0.088, 0.957, 0.138, 0.05, 0.062, 0.03); box('pelvis', 'metal', s * 0.088, 0.957, 0.155, 0.01, 0.01, 0.008); });
    box('pelvis', 'lens', 0.19, 0.95, -0.02, 0.04, 0.12, 0.062); // radio
    strand('pelvis', 'lens', [[0.192, 1.005, -0.034, 0.007], [0.198, 1.09, -0.036, 0.005]], 5);
    strand('pelvis', 'lens', [[0.196, 0.985, 0.05, 0.017], [0.198, 0.9, 0.052, 0.015], [0.198, 0.78, 0.05, 0.015]], 7); // torch
    box('pelvis', 'lens', -0.07, 0.955, -0.142, 0.07, 0.065, 0.032);
    for (const i of range(6)) { const a = (i / 6) * Math.PI * 2; box('pelvis', 'steel', 0.05 + Math.cos(a) * 0.024, 0.925 + Math.sin(a) * 0.024, -0.147, 0.016, 0.016, 0.008); }
    arms('top', [0.083, 0.07, 0.062, 0.043], 0.93, { cuff: 'top_dark', pad: 0.006, hk: 1.08 });
    both((s, e) => {
      slab(`upper_arm_${e}`, 'metal', [[s * 0.35, 1.45, -0.036], [s * 0.35, 1.45, 0.036], [s * 0.352, 1.385, 0.036], [s * 0.353, 1.352, 0], [s * 0.352, 1.385, -0.036]], 0.012, 0);
      slab(`upper_arm_${e}`, 'accent', [[s * 0.354, 1.444, -0.029], [s * 0.354, 1.444, 0.029], [s * 0.356, 1.387, 0.029], [s * 0.357, 1.362, 0], [s * 0.356, 1.387, -0.029]], 0.012, 0);
      for (const y of [1.268, 1.24]) slab(`upper_arm_${e}`, 'metal', [[s * 0.354, y - 0.014, -0.034], [s * 0.36, y + 0.006, 0], [s * 0.354, y - 0.014, 0.034], [s * 0.354, y - 0.028, 0.034], [s * 0.36, y - 0.008, 0], [s * 0.354, y - 0.028, -0.034]], 0.01, 0); // stripes of rank
    });
    head({ w: 1, jaw: 1.06, lips: 0.7, brow: 1.2, nose: 1.15 });
    cap(0.006, { nape: 1.74, hairline: 1.9 });
    tache();
    // peaked cap: band, flared crown, badge and a glossy peak
    body('hair', 'lens', [[1.888, 0.121, 0.137, 0, -0.002], [1.945, 0.124, 0.14, 0, -0.002]], 12, 0.9);
    body('hair', 'glow_trim', [[1.93, 0.1255, 0.1415, 0, -0.002], [1.942, 0.1265, 0.1425, 0, -0.002]], 12, 0.9);
    body('hair', 'top', [[1.943, 0.125, 0.141, 0, -0.002], [1.975, 0.156, 0.172, 0, 0.004], [1.993, 0.162, 0.178, 0, 0.006], [2.012, 0.152, 0.166, 0, 0.004], [2.026, 0.09, 0.1, 0, 0]], 12, 0.92);
    peak('hair', 'lens', 1.905, 0.12, 0.134, 0.07, 0.03);
    slab('hair', 'glow_badge', [[-0.028, 1.985, 0.166], [0, 1.996, 0.172], [0.028, 1.985, 0.166], [0.024, 1.945, 0.146], [0, 1.925, 0.142], [-0.024, 1.945, 0.146]], 0.018);
  },

  // Pier Rats: black biker jacket with the zip off to one side, red bandana, mullet, torn jeans and boots
  rat() {
    hips(0.09, 0.152, 0.11, { buckle: 'steel' });
    legs([0.09, 0.071, 0.07, 0.058], { boot: true });
    trunk('shirt', [0.148, 0.19, 0.195], [0.1, 0.114]);
    const coat = [[0.965, 0.18, 0.134, 0.082], [1.02, 0.192, 0.143, 0.07], [1.12, 0.192, 0.142, 0.052], [1.24, 0.204, 0.146, 0.052], [1.34, 0.222, 0.149, 0.066], [1.44, 0.24, 0.138, 0.082], [1.53, 0.25, 0.108, 0.076, -0.01], [1.57, 0.214, 0.089, 0.066, -0.014], [1.606, 0.108, 0.08, 0.054, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.022);
    lapels('top_dark', coat, 1.15, 0.095);
    shell('torso', 'top_dark', [[1.572, 0.112, 0.092, 0.07, -0.014], [1.626, 0.1, 0.094, 0.074, -0.016]], 0.014, 9, 1);
    both((s) => {
      tape('torso', 'steel', on, [[s * 0.083, 0.975], [s * 0.071, 1.02], [s * 0.056, 1.14]], 0.011, 1, 0.006);
      tape('torso', 'steel', on, [[s * 0.1, 1.085], [s * 0.158, 1.13]], 0.012, 1, 0.006); // slanted pocket zips
      box('torso', 'steel', s * 0.135, 1.452, on(0.135, 1.452, 1) + 0.008, 0.013, 0.013, 0.012);
      slab('torso', 'top_dark', [[s * 0.1, 1.615, -0.034], [s * 0.222, 1.572, -0.028], [s * 0.222, 1.572, 0.014], [s * 0.1, 1.615, 0.01]], 0.014, 1);
      for (const x of [0.13, 0.165, 0.2]) box('torso', 'steel', s * x, 1.612 - (x - 0.1) * 0.35, -0.01, 0.012, 0.014, 0.012);
    });
    tape('torso', 'top_dark', on, [[-0.09, 1.0], [-0.17, 1.0]], 0.03, 1, 0.008); // belt of the jacket
    box('torso', 'steel', -0.1, 1.0, on(0.1, 1.0, 1) + 0.008, 0.026, 0.036, 0.012);
    // back: a rat's head on a red disc, under a yoke
    tape('torso', 'top_dark', on, [[0.215, 1.47], [0.075, 1.455], [-0.075, 1.455], [-0.215, 1.47]], 0.012, -1, 0.005);
    badge('torso', 'accent', on, range(12).map((i) => { const a = (i + 0.5) / 12 * Math.PI * 2; return [Math.sin(a) * 0.108, 1.27 + Math.cos(a) * 0.108]; }), -1, 0.008);
    both((s) => badge('torso', 'lens', on, range(7).map((i) => { const a = (i / 7) * Math.PI * 2; return [s * 0.05 + Math.sin(a) * 0.03, 1.318 + Math.cos(a) * 0.03]; }), -1, 0.014));
    badge('torso', 'lens', on, [[-0.052, 1.29], [-0.03, 1.318], [0.03, 1.318], [0.052, 1.29], [0.03, 1.235], [0, 1.19], [-0.03, 1.235]], -1, 0.016);
    both((s) => badge('torso', 'shirt', on, [[s * 0.012, 1.272], [s * 0.034, 1.288], [s * 0.032, 1.27]], -1, 0.02));
    badge('torso', 'shirt', on, [[-0.01, 1.212], [0.01, 1.212], [0.006, 1.176], [-0.006, 1.176]], -1, 0.02);
    // bandana knotted at the throat
    body('torso', 'accent', [[1.578, 0.088, 0.086, 0, 0.0], [1.6, 0.092, 0.092, 0, 0.004], [1.63, 0.076, 0.076, 0, -0.002]], 10, 0.95);
    slab('torso', 'accent', [[-0.07, 1.6, 0.084], [0.07, 1.6, 0.084], [0.03, 1.53, 0.116], [0, 1.488, 0.128], [-0.03, 1.53, 0.116]], 0.016);
    // a chain from the belt
    strand('pelvis', 'steel', [[0.1, 0.96, 0.128, 0.007], [0.142, 0.89, 0.124, 0.007], [0.186, 0.9, 0.07, 0.007], [0.19, 0.965, 0.03, 0.007]], 5);
    both((s, e) => badge(`thigh_${e}`, 'skin_dark', skinOf([[0.44, 0.075, 0.08, s * 0.11], [0.62, 0.09, 0.1, s * 0.11]], 10), [[s * 0.085, 0.505], [s * 0.14, 0.51], [s * 0.145, 0.49], [s * 0.09, 0.482]], 1, 0.004)); // torn knees
    arms('top', [0.084, 0.071, 0.063, 0.044], 0.93, { cuff: 'top_dark', hk: 1.06 });
    both((s, e) => { slab(`forearm_${e}`, 'steel', [[s * 0.338, 1.05, 0.02], [s * 0.338, 1.05, 0.028], [s * 0.332, 0.95, 0.024], [s * 0.332, 0.95, 0.016]], 0.012, 0); });
    head({ w: 0.98, jaw: 0.96, lips: 0.8, brow: 1.3, nose: 1.25 });
    // mullet: spiked on top, long behind, held by a red band
    cap(0.012, { nape: 1.68, hairline: 1.905 });
    for (const [x, z, h, lean] of [[0, 0.09, 0.07, 0.03], [0.05, 0.06, 0.065, 0.02], [-0.05, 0.06, 0.065, 0.02], [0.02, 0.01, 0.075, 0], [-0.045, -0.02, 0.07, -0.02], [0.06, -0.03, 0.062, -0.02]]) loft('hair', 'hair', [ring([1.965, 0.036, 0.036, x, z], 5, 1), ring([1.99 + h * 0.5, 0.024, 0.024, x * 1.15, z + lean * 0.6], 5, 1), ring([1.99 + h, 0.005, 0.005, x * 1.3, z + lean * 1.6], 5, 1)]);
    body('hair', 'hair', [[1.545, 0.045, 0.02, 0, -0.118], [1.58, 0.082, 0.034, 0, -0.116], [1.68, 0.1, 0.046, 0, -0.108], [1.78, 0.098, 0.046, 0, -0.1], [1.84, 0.08, 0.036, 0, -0.09]], 9);
    shell('hair', 'accent', [[1.878, 0.128, 0.143, 0.012, -0.002], [1.912, 0.126, 0.142, 0.012, -0.004]], 0.02, 11, 0.9);
    box('hair', 'accent', 0, 1.895, 0.138, 0.04, 0.034, 0.012);
    both((s) => slab('hair', 'accent', [[s * 0.012, 1.9, -0.15], [s * 0.03, 1.895, -0.156], [s * 0.052, 1.8, -0.172], [s * 0.026, 1.792, -0.172]], 0.012));
    body('head', 'skin_dark', [[1.652, 0.034, 0.03, 0, 0.0722], [1.669, 0.0575, 0.063, 0, 0.0455], [1.702, 0.0835, 0.0965, 0, 0.0172]], 12, 0.85); // stubble
    box('hair', 'metal', 0.118, 1.772, 0.02, 0.012, 0.02, 0.014);
  },

  // Scrapyard Kings: big, bearded; cut-off work waistcoat over a green tee, welding goggles, gloves and a tool belt
  king() {
    handCloth = ['glove', 'glove_dark'];
    hips(0.108, 0.192, 0.145, { belt: null });
    legs([0.108, 0.08, 0.079, 0.066], { boot: true });
    trunk('shirt', [0.192, 0.214, 0.206], [0.14, 0.138], { belly: 0.028 });
    const coat = [[0.94, 0.222, 0.176, 0.12], [1.02, 0.222, 0.18, 0.106, 0.008], [1.12, 0.22, 0.182, 0.092, 0.014], [1.24, 0.226, 0.172, 0.084, 0.01], [1.35, 0.236, 0.161, 0.086, 0.002], [1.45, 0.244, 0.146, 0.09], [1.53, 0.25, 0.113, 0.08, -0.008], [1.572, 0.214, 0.092, 0.07, -0.014], [1.602, 0.116, 0.082, 0.058, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.024);
    shell('torso', 'top_dark', [[1.575, 0.12, 0.094, 0.08, -0.014], [1.63, 0.104, 0.096, 0.082, -0.018]], 0.014, 9, 1);
    lapels('top_dark', coat, 1.33, 0.05);
    both((s) => {
      badge('torso', 'top_dark', on, [[s * 0.115, 1.395], [s * 0.19, 1.395], [s * 0.19, 1.365], [s * 0.152, 1.348], [s * 0.115, 1.365]], 1, 0.013);
      badge('torso', 'top_dark', on, [[s * 0.13, 1.17], [s * 0.2, 1.17], [s * 0.2, 1.05], [s * 0.13, 1.05]], 1, 0.008);
      tape('torso', 'accent', on, [[s * 0.128, 1.172], [s * 0.202, 1.172]], 0.012, 1, 0.012);
      box('torso', 'metal', s * 0.152, 1.366, on(0.152, 1.366, 1) + 0.014, 0.013, 0.013, 0.01);
      for (const y of [1.0, 1.1, 1.2, 1.29]) box('torso', 'metal', s * 0.112, y, on(0.112, y, 1) + 0.003, 0.014, 0.014, 0.01);
    });
    // back: a crown over a rocker
    tape('torso', 'top_dark', on, [[0.215, 1.465], [0.075, 1.45], [-0.075, 1.45], [-0.215, 1.465]], 0.014, -1, 0.006);
    badge('torso', 'accent', on, [[0.1, 1.235], [0.115, 1.375], [0.06, 1.315], [0, 1.4], [-0.06, 1.315], [-0.115, 1.375], [-0.1, 1.235]], -1, 0.011);
    tape('torso', 'top_dark', on, [[0.098, 1.258], [-0.098, 1.258]], 0.014, -1, 0.016);
    for (const x of [0.06, 0, -0.06]) badge('torso', 'shirt', on, [[x, 1.31], [x + 0.014, 1.292], [x, 1.274], [x - 0.014, 1.292]], -1, 0.017);
    tape('torso', 'shirt', on, [[0.13, 1.17], [0.06, 1.15], [-0.06, 1.15], [-0.13, 1.17]], 0.034, -1, 0.009);
    // belt with a spanner, a hammer loop and a pouch
    body('pelvis', 'belt', [[0.945, 0.202, 0.152], [0.953, 0.207, 0.157], [0.99, 0.206, 0.156], [0.997, 0.2, 0.15]], 12);
    box('pelvis', 'steel', 0, 0.97, 0.156, 0.07, 0.05, 0.014);
    slab('pelvis', 'belt', [[0.208, 0.985, -0.045], [0.208, 0.985, 0.055], [0.208, 0.87, 0.05], [0.208, 0.85, 0.03], [0.208, 0.85, -0.03], [0.208, 0.87, -0.045]], 0.05, 0);
    box('pelvis', 'top_dark', 0.235, 0.955, 0.004, 0.006, 0.05, 0.1);
    strand('pelvis', 'steel', [[-0.22, 1.02, 0.03, 0.012], [-0.224, 0.9, 0.032, 0.01], [-0.224, 0.79, 0.034, 0.012]], 6, 1.4);
    slab('pelvis', 'steel', [[-0.22, 1.015, 0.012], [-0.22, 1.05, 0.004], [-0.22, 1.062, 0.018], [-0.22, 1.04, 0.03], [-0.22, 1.062, 0.044], [-0.22, 1.048, 0.056], [-0.22, 1.015, 0.048]], 0.016, 0);
    box('pelvis', 'belt', -0.212, 0.965, 0.031, 0.03, 0.034, 0.05);
    arms('shirt', [0.096, 0.084, 0.07, 0.05], 1.26, { cuff: 'shirt_dark', hk: 1.18, inset: 0.012 });
    both((s, e) => {
      body(`forearm_${e}`, 'glove', [[0.955, 0.052, 0.058, s * 0.29], [0.945, 0.056, 0.062, s * 0.29], [0.905, 0.047, 0.054, s * 0.29]], 9); // glove cuffs
      slab(`forearm_${e}`, 'top_dark', [[s * 0.348, 1.09, -0.014], [s * 0.35, 1.115, 0.004], [s * 0.348, 1.09, 0.022], [s * 0.342, 1.045, 0.004]], 0.012, 0); // tattoo
    });
    head({ w: 1.05, jaw: 1.2, lips: 0.8, brow: 1.4, nose: 1.3 });
    // knitted cap pulled down, goggles pushed up on it, and a full beard
    body('hair', 'top_dark', [[1.885, 0.124, 0.139, 0, -0.004], [1.892, 0.128, 0.143, 0, -0.004], [1.934, 0.127, 0.142, 0, -0.005], [1.94, 0.12, 0.135, 0, -0.005]], 12, 0.9);
    body('hair', 'top', [[1.93, 0.12, 0.134, 0, -0.005], [1.975, 0.108, 0.12, 0, -0.012], [2.016, 0.074, 0.084, 0, -0.02], [2.034, 0.03, 0.034, 0, -0.024]], 12, 0.9);
    shell('hair', 'hair', [[1.72, 0.112, 0.124, 0.096, -0.012], [1.8, 0.121, 0.13, 0.108, -0.01], [1.89, 0.122, 0.134, 0.1, -0.006]], 0.03, 8, 0.9);
    body('hair', 'hair', [[1.585, 0.03, 0.026, 0, 0.088], [1.612, 0.062, 0.05, 0, 0.066], [1.65, 0.094, 0.082, 0, 0.042], [1.692, 0.116, 0.116, 0, 0.016], [1.712, 0.116, 0.119, 0, 0.012]], 12, 0.85);
    both((s) => slab('hair', 'hair', [[s * 0.03, 1.7, 0.127], [s * 0.106, 1.7, 0.07], [s * 0.125, 1.82, 0.03], [s * 0.119, 1.84, 0.048], [s * 0.1, 1.758, 0.092], [s * 0.044, 1.735, 0.121]], 0.026));
    tache(0.006);
    both((s) => {
      loft('hair', 'steel', [[0.118, 0.038], [0.146, 0.037], [0.158, 0.031]].map(([z, r]) => range(8).map((i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [s * 0.045 + Math.cos(a) * r, 1.94 + Math.sin(a) * r, z - (Math.sin(a) * r) * 0.25]; })));
      loft('hair', 'lens', [[0.15, 0.027], [0.161, 0.026]].map(([z, r]) => range(8).map((i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [s * 0.045 + Math.cos(a) * r, 1.94 + Math.sin(a) * r, z - (Math.sin(a) * r) * 0.25]; })));
    });
    shell('hair', 'belt', [[1.92, 0.136, 0.151, 0.074, -0.005], [1.95, 0.133, 0.147, 0.074, -0.007]], 0.014, 9, 0.9);
    handCloth = ['skin', 'skin_dark'];
  },

  // Chrome Alley Crew: slick quiff and mirror aviators, satin bomber with amber trim, gold chain, black slacks
  chrome() {
    hips(0.09, 0.152, 0.11, { buckle: 'metal' });
    legs([0.09, 0.07, 0.066, 0.054], { stripe: true });
    trunk('shirt', [0.148, 0.188, 0.195], [0.1, 0.112]);
    const coat = [[0.985, 0.176, 0.13, 0.07], [1.02, 0.202, 0.152, 0.064], [1.1, 0.203, 0.152, 0.054], [1.22, 0.206, 0.15, 0.05], [1.34, 0.222, 0.15, 0.056], [1.44, 0.24, 0.139, 0.068], [1.53, 0.25, 0.108, 0.064, -0.01], [1.57, 0.212, 0.089, 0.058, -0.014], [1.604, 0.108, 0.079, 0.05, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.022);
    shell('torso', 'accent', [[0.94, 0.175, 0.13, 0.074], [0.962, 0.181, 0.136, 0.073]], 0.018);
    shell('torso', 'top_dark', [[0.96, 0.18, 0.135, 0.073], [1.0, 0.182, 0.138, 0.071]], 0.018);
    shell('torso', 'top_dark', [[1.575, 0.106, 0.09, 0.052, -0.012], [1.618, 0.09, 0.088, 0.054, -0.014]], 0.014, 9, 1);
    shell('torso', 'accent', [[1.616, 0.0905, 0.0885, 0.054, -0.014], [1.64, 0.094, 0.092, 0.062, -0.014]], 0.014, 9, 1);
    both((s) => {
      tape('torso', 'steel', on, [[s * 0.071, 1.0], [s * 0.057, 1.1], [s * 0.054, 1.22], [s * 0.06, 1.34], [s * 0.073, 1.45]], 0.011, 1, 0.006);
      tape('torso', 'accent', on, [[s * 0.08, 1.372], [s * 0.15, 1.402], [s * 0.21, 1.45]], 0.026, 1, 0.013);
      tape('torso', 'steel', on, [[s * 0.105, 1.09], [s * 0.155, 1.16]], 0.011, 1, 0.006);
    });
    // back: a winged wheel
    const disc = (r, n = 12) => range(n).map((i) => { const a = (i + 0.5) / n * Math.PI * 2; return [Math.sin(a) * r, 1.3 + Math.cos(a) * r]; });
    badge('torso', 'steel', on, disc(0.066), -1, 0.009);
    badge('torso', 'top_dark', on, disc(0.05), -1, 0.014);
    badge('torso', 'steel', on, disc(0.022, 8), -1, 0.019);
    both((s) => [[1.345, 0.2, 1.4], [1.312, 0.19, 1.352], [1.28, 0.17, 1.306]].forEach(([y, x, y1]) => tape('torso', 'accent', on, [[s * 0.07, y], [s * x, y1]], 0.022, -1, 0.008)));
    // gold chain on the tee
    both((s) => strand('torso', 'metal', [[s * 0.056, 1.585, 0.052, 0.006], [s * 0.042, 1.52, 0.1, 0.006], [s * 0.018, 1.455, 0.122, 0.006], [0, 1.435, 0.126, 0.007]], 5));
    box('torso', 'metal', 0, 1.42, 0.128, 0.022, 0.028, 0.01);
    arms('top', [0.086, 0.074, 0.067, 0.045], 0.935, { cuff: 'top_dark', hk: 1.04, inset: 0.022 });
    both((s, e) => {
      slab(`upper_arm_${e}`, 'accent', [[s * 0.35, 1.45, -0.014], [s * 0.35, 1.45, 0.014], [s * 0.36, 1.2, 0.013], [s * 0.36, 1.2, -0.013]], 0.012, 0);
      slab(`forearm_${e}`, 'accent', [[s * 0.357, 1.15, -0.013], [s * 0.357, 1.15, 0.013], [s * 0.341, 0.97, 0.011], [s * 0.341, 0.97, -0.011]], 0.012, 0);
    });
    body('forearm_l', 'metal', [[0.915, 0.039, 0.045, 0.29], [0.898, 0.039, 0.045, 0.29]], 8); // watch
    head({ w: 0.97, jaw: 1, lips: 0.9, brow: 1.1, nose: 1.1 });
    cap(0.008, { nape: 1.72, hairline: 1.9, w: 0.98 });
    // quiff rolled up and back, and swept sides
    loft('hair', 'hair', [[0.122, 1.898, 0.05, 0.02], [0.142, 1.945, 0.076, 0.034], [0.1, 1.99, 0.088, 0.045], [0.03, 2.005, 0.088, 0.04], [-0.05, 1.99, 0.08, 0.034], [-0.11, 1.945, 0.05, 0.02]].map(([z, y, w, h]) => range(9).map((i) => { const a = ((i + 0.5) / 9) * Math.PI * 2; return [Math.cos(a) * w, y + Math.sin(a) * h, z + Math.sin(a) * h * 0.3]; })));
    both((s) => strand('hair', 'hair_light', [[s * 0.045, 1.985, 0.122, 0.008], [s * 0.055, 2.028, 0.075, 0.012], [s * 0.052, 2.03, -0.005, 0.012], [s * 0.04, 2.0, -0.08, 0.006]], 5));
    both((s) => slab('hair', 'hair', [[s * 0.117, 1.86, 0.05], [s * 0.117, 1.86, 0.01], [s * 0.112, 1.76, 0.03], [s * 0.112, 1.76, 0.052]], 0.014, 0)); // sideburns
    aviators();
  },

  // Delivery driver: mesh-back cap, moustache, quilted work jacket over a green shirt, tan boots, keys on the belt
  driver() {
    hips(0.1, 0.168, 0.122, { buckle: 'steel' });
    legs([0.1, 0.078, 0.077, 0.066], { boot: true });
    trunk('shirt', [0.166, 0.202, 0.2], [0.118, 0.124], { belly: 0.012 });
    const coat = [[0.95, 0.196, 0.15, 0.08], [1.0, 0.206, 0.158, 0.07], [1.1, 0.206, 0.158, 0.056, 0.004], [1.22, 0.21, 0.156, 0.05, 0.004], [1.34, 0.226, 0.153, 0.056], [1.44, 0.242, 0.141, 0.07], [1.53, 0.252, 0.11, 0.066, -0.01], [1.572, 0.212, 0.09, 0.06, -0.014], [1.604, 0.11, 0.08, 0.052, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.024);
    shell('torso', 'top_dark', [[0.93, 0.204, 0.15, 0.088], [0.962, 0.204, 0.156, 0.08], [0.972, 0.198, 0.15, 0.08]], 0.02);
    // cord collar folded over
    shell('torso', 'belt', [[1.56, 0.142, 0.104, 0.074, -0.014], [1.6, 0.112, 0.097, 0.064, -0.016], [1.632, 0.092, 0.09, 0.062, -0.016]], 0.016, 10, 1);
    collarPoints('shirt_dark', -0.004);
    box('torso', 'white', 0, 1.24, 0.137, 0.014, 0.014, 0.01);
    box('torso', 'white', 0, 1.36, 0.128, 0.014, 0.014, 0.01);
    both((s) => {
      tape('torso', 'steel', on, [[s * 0.076, 0.98], [s * 0.06, 1.1], [s * 0.054, 1.22], [s * 0.06, 1.34], [s * 0.074, 1.44]], 0.01, 1, 0.006);
      for (const y of [1.2, 1.32]) tape('torso', 'top_dark', on, [[s * 0.075, y], [s * 0.2, y]], 0.007, 1, 0.003);
      badge('torso', 'top_dark', on, [[s * 0.1, 1.165], [s * 0.165, 1.165], [s * 0.185, 1.05], [s * 0.1, 1.05]], 1, 0.008);
    });
    for (const y of [1.08, 1.18]) tape('torso', 'top_dark', on, [[0.2, y], [0, y], [-0.2, y]], 0.007, -1, 0.003);
    tape('torso', 'top_dark', on, [[0.215, 1.47], [0.075, 1.455], [-0.075, 1.455], [-0.215, 1.47]], 0.012, -1, 0.005);
    // back: the firm's lorry on a white patch
    badge('torso', 'white', on, [[0.115, 1.41], [-0.115, 1.41], [-0.125, 1.4], [-0.125, 1.26], [-0.115, 1.25], [0.115, 1.25], [0.125, 1.26], [0.125, 1.4]], -1, 0.014);
    badge('torso', 'accent', on, [[0.09, 1.38], [-0.02, 1.38], [-0.02, 1.3], [0.09, 1.3]], -1, 0.02);
    badge('torso', 'accent', on, [[-0.03, 1.355], [-0.065, 1.355], [-0.088, 1.33], [-0.088, 1.3], [-0.03, 1.3]], -1, 0.02);
    for (const x of [0.07, -0.07]) badge('torso', 'lens', on, range(7).map((i) => { const a = (i / 7) * Math.PI * 2; return [x * 0.86 + Math.sin(a) * 0.018, 1.292 + Math.cos(a) * 0.018]; }), -1, 0.025);
    // name patch and pens
    badge('torso', 'white', on, [[0.09, 1.405], [0.16, 1.405], [0.16, 1.372], [0.09, 1.372]], 1, 0.009);
    tape('torso', 'accent', on, [[0.1, 1.388], [0.15, 1.388]], 0.009, 1, 0.013);
    badge('torso', 'top_dark', on, [[-0.09, 1.395], [-0.155, 1.395], [-0.155, 1.33], [-0.09, 1.33]], 1, 0.008);
    for (const [x, m] of [[-0.105, 'white'], [-0.12, 'accent']]) box('torso', m, x, 1.408, on(x, 1.4, 1) + 0.006, 0.008, 0.04, 0.008);
    strand('pelvis', 'steel', [[-0.17, 0.965, 0.05, 0.008], [-0.184, 0.92, 0.052, 0.007]], 5);
    for (const [dz, a] of [[-0.012, -0.01], [0.004, 0], [0.02, 0.012]]) slab('pelvis', 'metal', [[-0.186, 0.925, 0.05 + dz], [-0.186, 0.925, 0.062 + dz], [-0.19, 0.865, 0.062 + dz + a], [-0.19, 0.865, 0.05 + dz + a]], 0.005, 0);
    arms('top', [0.087, 0.075, 0.067, 0.047], 0.93, { cuff: 'top_dark', hk: 1.1, inset: 0.016 });
    both((s, e) => slab(`upper_arm_${e}`, 'accent', [[s * 0.358, 1.4, -0.028], [s * 0.358, 1.4, 0.028], [s * 0.36, 1.35, 0.028], [s * 0.36, 1.35, -0.028]], 0.01, 0));
    head({ w: 1.02, jaw: 1.1, lips: 0.8, brow: 1.2, nose: 1.25 });
    cap(0.006, { nape: 1.72, hairline: 1.9 });
    tache(0.012);
    both((s) => slab('hair', 'hair', [[s * 0.119, 1.86, 0.05], [s * 0.119, 1.86, 0.01], [s * 0.114, 1.755, 0.03], [s * 0.114, 1.755, 0.056]], 0.014, 0));
    // cap: tall foam front, mesh behind
    body('hair', 'top_dark', [[1.888, 0.123, 0.138, 0, -0.004], [1.94, 0.122, 0.137, 0, -0.005], [1.99, 0.106, 0.118, 0, -0.012], [2.02, 0.06, 0.068, 0, -0.018]], 12, 0.9);
    loft('hair', 'white', [[1.892, 0.128, 0.134, 0.07], [1.95, 0.127, 0.138, 0.066], [2.01, 0.108, 0.118, 0.05], [2.034, 0.07, 0.076, 0.02]].map(([y, rx, rz, back]) => [...range(7).map((i) => { const a = -1.15 + (2.3 * i) / 6; return [Math.sin(a) * rx, y, Math.cos(a) * rz + 0.004]; }), [rx * 0.8, y, back - 0.06], [-rx * 0.8, y, back - 0.06]]));
    peak('hair', 'accent', 1.905, 0.126, 0.134, 0.085, 0.022);
    slab('hair', 'accent', [[-0.036, 1.985, 0.134], [0.036, 1.985, 0.134], [0.036, 1.94, 0.146], [-0.036, 1.94, 0.146]], 0.014);
    slab('hair', 'white', [[-0.024, 1.968, 0.1475], [0.01, 1.968, 0.1475], [0.024, 1.956, 0.151], [0.01, 1.95, 0.1525], [-0.024, 1.95, 0.1525]], 0.006);
    ball('hair', 'accent', 0, 2.034, -0.004, 0.012, 1, 0.6, 1, 6);
  },

  // Passer-by: zipped blouson over an open-necked shirt, side parting, plain trousers
  civ() {
    hips(0.096, 0.16, 0.115);
    legs([0.096, 0.075, 0.074, 0.064]);
    trunk('shirt', [0.156, 0.196, 0.198], [0.108, 0.118]);
    const coat = [[0.985, 0.178, 0.132, 0.05], [1.02, 0.202, 0.152, 0.036], [1.1, 0.202, 0.152, 0.024], [1.22, 0.206, 0.15, 0.024], [1.33, 0.22, 0.15, 0.042], [1.44, 0.24, 0.139, 0.068], [1.53, 0.25, 0.108, 0.066, -0.01], [1.57, 0.212, 0.089, 0.058, -0.014], [1.604, 0.108, 0.079, 0.05, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.022);
    shell('torso', 'top_dark', [[0.95, 0.182, 0.134, 0.05], [0.995, 0.184, 0.139, 0.046], [1.0, 0.18, 0.135, 0.046]], 0.02);
    shell('torso', 'top_dark', [[1.572, 0.108, 0.091, 0.056, -0.012], [1.624, 0.094, 0.09, 0.062, -0.014]], 0.014, 9, 1);
    lapels('top_dark', coat, 1.34, 0.045);
    collarPoints('shirt', -0.004);
    both((s) => {
      tape('torso', 'steel', on, [[s * 0.041, 1.0], [s * 0.028, 1.1], [s * 0.028, 1.22], [s * 0.046, 1.335]], 0.009, 1, 0.006);
      tape('torso', 'top_dark', on, [[s * 0.1, 1.08], [s * 0.155, 1.17]], 0.018, 1, 0.006);
      slab('torso', 'top_dark', [[s * 0.1, 1.614, -0.034], [s * 0.225, 1.57, -0.028], [s * 0.225, 1.57, 0.014], [s * 0.1, 1.614, 0.01]], 0.013, 1);
      box('torso', 'metal', s * 0.122, 1.613, -0.01, 0.012, 0.012, 0.012);
    });
    badge('torso', 'top_dark', on, [[0.085, 1.37], [0.16, 1.37], [0.16, 1.34], [0.085, 1.34]], 1, 0.01);
    tape('torso', 'top_dark', on, [[0.215, 1.47], [0.1, 1.44], [0, 1.43], [-0.1, 1.44], [-0.215, 1.47]], 0.014, -1, 0.006);
    both((s) => tape('torso', 'top_dark', on, [[s * 0.12, 1.43], [s * 0.115, 1.2], [s * 0.1, 1.02]], 0.008, -1, 0.004));
    arms('top', [0.084, 0.072, 0.064, 0.044], 0.935, { cuff: 'top_dark', hk: 1.06 });
    head({ w: 1, jaw: 1.02, lips: 0.85, brow: 1.1, nose: 1.1 });
    cap(0.012, { nape: 1.71, hairline: 1.9 });
    // combed over from a side parting
    loft('hair', 'hair', [[0.1, 1.925, 0.02, 0.1], [0.055, 1.968, 0.034, 0.132], [-0.02, 1.98, 0.04, 0.14], [-0.08, 1.95, 0.034, 0.126], [-0.112, 1.905, 0.02, 0.085]].map(([x, y, t, z]) => [[x, y + t * 0.6, -0.08], [x, y + t, 0.0], [x, y + t * 0.9, z * 0.65], [x, y, z], [x, y - t, z - 0.022], [x, y - t, -0.08]]));
    strand('hair', 'hair_light', [[-0.03, 2.0, 0.118, 0.007], [-0.02, 2.026, 0.06, 0.009], [-0.01, 2.024, -0.02, 0.007]], 5);
  },

  // Traveller: amber blazer with big shoulders over a teal blouse, long feathered hair, a bag over the shoulder
  fare() {
    hips(0.093, 0.142, 0.112, { buckle: 'metal' });
    legs([0.093, 0.072, 0.07, 0.058]);
    trunk('shirt', [0.134, 0.164, 0.18], [0.094, 0.105], { bust: 0.034 });
    const coat = [[0.86, 0.206, 0.148, 0.086], [0.95, 0.19, 0.14, 0.072], [1.08, 0.18, 0.131, 0.052, 0.004], [1.2, 0.184, 0.137, 0.042, 0.012], [1.32, 0.195, 0.154, 0.062, 0.016], [1.43, 0.222, 0.134, 0.076, 0.002], [1.53, 0.25, 0.104, 0.07, -0.01], [1.575, 0.22, 0.086, 0.062, -0.014], [1.604, 0.114, 0.077, 0.052, -0.014]], on = shellOf(coat);
    shell('torso', 'top', coat, 0.022);
    lapels('top_dark', coat, 1.18, 0.07);
    box('torso', 'metal', -0.05, 1.165, on(0.05, 1.165, 1) + 0.006, 0.018, 0.018, 0.012);
    both((s) => tape('torso', 'top_dark', on, [[s * 0.1, 1.035], [s * 0.165, 1.035]], 0.016, 1, 0.007));
    tape('torso', 'top_dark', on, [[0, 1.54], [0, 1.3], [0, 1.05], [0, 0.875]], 0.007, -1, 0.004);
    // bow at the neck of the blouse
    both((s) => slab('torso', 'shirt_dark', [[0, 1.56, 0.104], [s * 0.045, 1.582, 0.094], [s * 0.05, 1.54, 0.104], [0, 1.545, 0.11]], 0.018));
    both((s) => slab('torso', 'shirt_dark', [[s * 0.002, 1.55, 0.112], [s * 0.016, 1.55, 0.11], [s * 0.034, 1.44, 0.14], [s * 0.014, 1.43, 0.142]], 0.012));
    // strap across the body to a bag at the right hip
    tape('torso', 'belt', on, [[0.13, 1.55], [0.09, 1.45], [0.03, 1.32]].map(([x, y]) => [x, y]), 0.02, 1, 0.018);
    tape('torso', 'belt', on, [[-0.05, 1.18], [-0.1, 1.08], [-0.16, 0.97]], 0.02, 1, 0.014);
    tape('torso', 'belt', on, [[0.13, 1.55], [0, 1.28], [-0.12, 1.05], [-0.16, 0.97]], 0.02, -1, 0.012);
    loft('torso', 'belt', [[0.79, 0.03, 0.09], [0.8, 0.042, 0.106], [0.93, 0.036, 0.1], [0.975, 0.024, 0.086]].map(([y, rx, rz]) => ring([y, rx, rz, -0.225, 0], 10, 0.6)));
    slab('torso', 'top_dark', [[-0.262, 0.965, -0.088], [-0.262, 0.965, 0.088], [-0.27, 0.9, 0.08], [-0.272, 0.872, 0], [-0.27, 0.9, -0.08]], 0.012, 0);
    box('torso', 'metal', -0.279, 0.89, 0, 0.008, 0.02, 0.026);
    arms('top', [0.086, 0.07, 0.062, 0.043], 1.0, { cuff: 'top_dark', hk: 0.98, pad: 0.026, inset: 0.022 });
    head({ w: 0.94, jaw: 0.86, lips: 1.2, brow: 0.7, nose: 0.8, eyes: 1.6 });
    cap(0.018, { nape: 1.62, hairline: 1.905, n: 8 });
    // long hair, flicked back from the face in wings
    body('hair', 'hair', [[1.44, 0.07, 0.022, 0, -0.142], [1.47, 0.13, 0.04, 0, -0.134], [1.6, 0.142, 0.056, 0, -0.112], [1.74, 0.138, 0.06, 0, -0.1], [1.86, 0.12, 0.06, 0, -0.085], [1.95, 0.08, 0.04, 0, -0.07]], 10);
    both((s) => {
      strand('hair', 'hair', [[s * 0.02, 1.93, 0.126, 0.018], [s * 0.07, 1.96, 0.118, 0.032], [s * 0.118, 1.915, 0.078, 0.036], [s * 0.142, 1.84, 0.03, 0.036], [s * 0.15, 1.75, 0.0, 0.034], [s * 0.144, 1.64, -0.014, 0.034], [s * 0.15, 1.53, -0.03, 0.02]], 7, 1.2);
      strand('hair', 'hair', [[s * 0.03, 1.99, 0.075, 0.022], [s * 0.078, 2.0, 0.045, 0.034], [s * 0.112, 1.96, -0.02, 0.036], [s * 0.126, 1.88, -0.07, 0.03]], 7, 1.2);
      strand('hair', 'hair_light', [[s * 0.05, 1.978, 0.13, 0.006], [s * 0.112, 1.94, 0.1, 0.009], [s * 0.156, 1.86, 0.045, 0.008], [s * 0.172, 1.76, 0.01, 0.005]], 5);
      box('hair', 'metal', s * 0.112, 1.755, 0.05, 0.014, 0.026, 0.014);
    });
  },
};

// one ski mask for all of them, a little wide so it fits every head
prefix = 'person';
mask(1.05);
for (const [name, make] of Object.entries(PEOPLE)) { prefix = `person_${name}`; make(); }
/** Heads are drawn a little large, so the faces read from the chase camera */
const HEAD = 1.13;
for (const [name, parts] of Object.entries(models)) {
  const joint = Object.keys(J).find((j) => name.endsWith(`_${j}`)), at = J[joint], k = ['head', 'hair', 'mask'].includes(joint) ? HEAD : 1;
  for (const part of parts) part[1] = part[1].map((p) => p.map((v, i) => (v - at[i]) * k));
}

// ---- the street crowd: one bone per model, few enough triangles for fifty people at once
/** Where a crowd part's points go: scale about the crew's joint at height y, then onto the bone's own origin */
const onBone = (sx, sy, sz, y0) => { place = (g, [x, y, z]) => [x * sx, (y - y0) * sy, z * sz]; };
prefix = 'ped';

// torso, from the hips' middle; the crowd's backs are shorter than the crew's
onBone(0.93, 0.8, 0.96, 0.86);
const seat = (g, hip = 0.172, d = 0.122) => body(g, 'trousers', [[0.77, 0.05, 0.085], [0.84, hip * 0.96, d * 0.96], [0.94, hip, d], [1.02, hip * 0.94, d * 0.95]], 8);
const neckline = (g, m, on, [w, top, low]) => badge(g, m, on, [[-w, top], [w, top], [0, low]], 1, 0.005);
const flaps = (g, m) => both((s) => slab(g, m, [[s * 0.004, 1.52, 0.115], [s * 0.05, 1.6, 0.07], [s * 0.088, 1.565, 0.06], [s * 0.066, 1.5, 0.125]], 0.018));
{ // suit jacket over a shirt and tie
  const g = 'torso_blazer';
  seat(g);
  const coat = [[0.8, 0.23, 0.166, 0.1], [0.98, 0.202, 0.146, 0.058], [1.16, 0.2, 0.144, 0.03], [1.33, 0.228, 0.15, 0.054], [1.47, 0.252, 0.134, 0.066], [1.555, 0.226, 0.096, 0.06, -0.01], [1.605, 0.1, 0.08, 0.05, -0.012]], on = surface(coat.map((q) => shellRing(q, 0.022, 7)));
  shell(g, 'top', coat, 0.022, 7);
  loft(g, 'shirt', [[1.0, 0.09, 0.126], [1.2, 0.08, 0.128], [1.42, 0.09, 0.124], [1.58, 0.07, 0.07]].map(([y, x, z]) => [[-x, y, z - 0.03], [0, y, z], [x, y, z - 0.03]]));
  slab(g, 'accent', [[-0.014, 1.55, 0.1], [0.014, 1.55, 0.1], [0.026, 1.24, 0.137], [0, 1.2, 0.138], [-0.026, 1.24, 0.137]], 0.012);
  both((s) => loft(g, 'top_dark', [[1.17, 0.032, 0.012], [1.33, 0.056, 0.054], [1.47, 0.068, 0.08], [1.58, 0.056, 0.05]].map(([y, x, w]) => [[s * x, y, on(x, y, 1) + 0.013], [s * (x + w), y, on(x + w, y, 1) + 0.012], [s * (x + w), y, on(x + w, y, 1) - 0.01], [s * x, y, on(x, y, 1) - 0.01]])));
  flaps(g, 'shirt');
  both((s) => box(g, 'top_dark', s * 0.135, 1.02, 0.125, 0.085, 0.022, 0.016));
  box(g, 'accent', 0.145, 1.385, 0.14, 0.05, 0.018, 0.012);
}
{ // zipped blouson with a band across the chest
  const g = 'torso_bomber';
  seat(g);
  const coat = [[0.96, 0.184, 0.136], [1.03, 0.212, 0.158], [1.2, 0.208, 0.152], [1.36, 0.23, 0.152], [1.47, 0.25, 0.132], [1.56, 0.216, 0.092, 0, -0.01], [1.605, 0.1, 0.08, 0, -0.01]];
  body(g, 'top', coat, 10);
  body(g, 'top_dark', [[0.905, 0.182, 0.134], [0.975, 0.194, 0.146]], 10);
  body(g, 'accent', [[1.357, 0.236, 0.158], [1.375, 0.239, 0.158], [1.413, 0.243, 0.149]], 10);
  shell(g, 'top_dark', [[1.57, 0.104, 0.09, 0.04, -0.01], [1.645, 0.088, 0.088, 0.05, -0.012]], 0.016, 6, 1);
  loft(g, 'metal', [[0.92, 0.137], [1.03, 0.16], [1.2, 0.153], [1.36, 0.16], [1.47, 0.134], [1.57, 0.09]].map(([y, z]) => [[-0.007, y, z - 0.01], [0.007, y, z - 0.01], [0.007, y, z + 0.005], [-0.007, y, z + 0.005]]));
  both((s) => slab(g, 'top_dark', [[s * 0.1, 1.09, 0.155], [s * 0.118, 1.085, 0.152], [s * 0.168, 1.2, 0.124], [s * 0.15, 1.205, 0.132]], 0.02));
}
{ // loose short-sleeved shirt worn outside the trousers
  const g = 'torso_shirt';
  seat(g);
  const coat = [[0.82, 0.23, 0.16], [0.835, 0.235, 0.164], [1.02, 0.202, 0.148], [1.2, 0.2, 0.146], [1.36, 0.224, 0.146], [1.47, 0.244, 0.13], [1.56, 0.212, 0.092, 0, -0.01], [1.605, 0.098, 0.078, 0, -0.01]], on = skinOf(coat, 10);
  body(g, 'top', coat, 10);
  neckline(g, 'skin', on, [0.05, 1.575, 1.43]);
  flaps(g, 'top_dark');
  loft(g, 'accent', [[0.835, 0.166], [1.02, 0.15], [1.2, 0.148], [1.36, 0.149], [1.44, 0.137]].map(([y, z]) => [[-0.014, y, z - 0.01], [0.014, y, z - 0.01], [0.014, y, z + 0.004], [-0.014, y, z + 0.004]]));
  both((s) => loft(g, 'accent', [[0.84, 0.12, 0.143], [1.02, 0.108, 0.136], [1.2, 0.105, 0.135], [1.36, 0.115, 0.134], [1.46, 0.12, 0.118]].map(([y, x, z]) => [[s * x, y, z - 0.012], [s * (x + 0.03), y, z - 0.022], [s * (x + 0.03), y, z + 0.002], [s * x, y, z + 0.012]])));
  badge(g, 'top_dark', on, [[0.075, 1.34], [0.16, 1.34], [0.155, 1.25], [0.08, 1.25]], 1, 0.007);
}
{ // fitted jacket with big shoulders, belted
  const g = 'torso_blouse';
  seat(g, 0.168, 0.12);
  const coat = [[0.85, 0.25, 0.168, 0.05], [0.95, 0.205, 0.146, 0.03], [1.04, 0.158, 0.118, 0.022], [1.2, 0.176, 0.13, 0.03, 0.006], [1.33, 0.2, 0.156, 0.052, 0.014], [1.46, 0.244, 0.128, 0.062], [1.57, 0.25, 0.09, 0.056, -0.01], [1.61, 0.1, 0.078, 0.05, -0.012]], on = surface(coat.map((q) => shellRing(q, 0.02, 7)));
  shell(g, 'top', coat, 0.02, 7);
  loft(g, 'shirt', [[1.1, 0.06, 0.112], [1.3, 0.08, 0.146], [1.45, 0.08, 0.112], [1.52, 0.06, 0.08]].map(([y, x, z]) => [[-x, y, z - 0.03], [0, y, z], [x, y, z - 0.03]]));
  body(g, 'belt', [[1.0, 0.172, 0.128], [1.055, 0.168, 0.126]], 9);
  box(g, 'metal', 0, 1.028, 0.13, 0.05, 0.05, 0.014);
  both((s) => loft(g, 'accent', [[1.12, 0.028, 0.012], [1.2, 0.032, 0.03], [1.33, 0.054, 0.056], [1.46, 0.064, 0.08], [1.58, 0.056, 0.05]].map(([y, x, w]) => [[s * x, y, on(x, y, 1) + 0.013], [s * (x + w), y, on(x + w, y, 1) + 0.012], [s * (x + w), y, on(x + w, y, 1) - 0.01], [s * x, y, on(x, y, 1) - 0.01]])));
}

// head and hair, from the neck
onBone(1.05, 1.05, 1.05, 1.62);
function crowdHead(g, { jaw = 1, lash = 0, brow = 1, lip = 1 }) {
  body(g, 'skin', [[1.52, 0.062, 0.062, 0, -0.01], [1.7, 0.054, 0.056, 0, -0.008]], 7, 1);
  body(g, 'skin', [[1.655, 0.034 * jaw, 0.03, 0, 0.068], [1.692, 0.078 * jaw, 0.087, 0, 0.025], [1.77, 0.106, 0.118, 0, 0.005], [1.88, 0.11, 0.124, 0, 0], [1.955, 0.09, 0.104, 0, -0.008], [1.985, 0.05, 0.06, 0, -0.012]], 10, 0.85);
  loft(g, 'skin', [[[-0.009, 1.84, 0.11], [0.009, 1.84, 0.11], [0, 1.84, 0.128]], [[-0.02, 1.77, 0.108], [0.02, 1.77, 0.108], [0, 1.776, 0.152]]]);
  both((s) => {
    slab(g, 'white', [[s * 0.02, 1.818, 0.121], [s * 0.05, 1.806, 0.114], [s * 0.074, 1.824, 0.103], [s * 0.05, 1.84, 0.114]], 0.016);
    slab(g, 'eye', [[s * 0.034, 1.822, 0.126], [s * 0.046, 1.808, 0.122], [s * 0.058, 1.822, 0.118], [s * 0.046, 1.838, 0.122]], 0.012);
    slab(g, 'eye', [[s * 0.016, 1.83, 0.126], [s * (0.076 + lash), 1.828 + lash, 0.107], [s * 0.056, 1.8435, 0.116]], 0.016); // lid
    slab(g, 'hair', [[s * 0.017, 1.854, 0.124], [s * 0.076, 1.857, 0.104], [s * 0.052, 1.863 + 0.011 * brow, 0.114], [s * 0.018, 1.855 + 0.015 * brow, 0.124]], 0.018);
    slab(g, 'skin_dark', [[s * 0.114, 1.79, 0.01], [s * 0.114, 1.85, 0.016], [s * 0.114, 1.85, -0.016], [s * 0.114, 1.8, -0.012]], 0.022, 0);
  });
  slab(g, 'lip', [[-0.032, 1.728, 0.111], [0, 1.736 + 0.004 * lip, 0.122], [0.032, 1.728, 0.111], [0, 1.724 - 0.007 * lip, 0.121]], 0.014);
}
crowdHead('head_m', { jaw: 1.06, brow: 1.2, lip: 0.6 });
crowdHead('head_f', { jaw: 0.88, lash: 0.006, brow: 0.6, lip: 1.3 });
/** Close hair: open over the face, closed over the crown */
function crowdCap(g, t, nape, { hairline = 1.9, side = 1 } = {}) {
  shell(g, 'hair', [[nape, 0.1 + t, 0.112 + t, 0.085 * side, -0.014], [1.8, 0.112 + t, 0.123 + t, 0.1 * side, -0.01], [hairline, 0.111 + t, 0.126 + t, 0.088 * side, -0.004]], 0.03 + t, 7, 0.9);
  body(g, 'hair', [[hairline - 0.012, 0.11 + t, 0.125 + t, 0, -0.004], [1.95, 0.104 + t, 0.118 + t, 0, -0.008], [2.0 + t, 0.05 + t, 0.058 + t, 0, -0.014]], 10, 0.9);
}
{ // side parting
  const g = 'hair_short';
  crowdCap(g, 0.017, 1.73);
  loft(g, 'hair', [[0.1, 1.925, 0.02, 0.1], [0.05, 1.97, 0.034, 0.138], [-0.04, 1.975, 0.04, 0.138], [-0.112, 1.905, 0.02, 0.085]].map(([x, y, t, z]) => [[x, y + t * 0.6, -0.08], [x, y + t, 0.01], [x, y, z], [x, y - t, z - 0.022], [x, y - t, -0.08]]));
}
{ // feathered wings off a centre parting, long at the back
  const g = 'hair_feather';
  crowdCap(g, 0.014, 1.68);
  both((s) => strand(g, 'hair', [[s * 0.016, 1.93, 0.13, 0.02], [s * 0.07, 1.965, 0.115, 0.034], [s * 0.12, 1.91, 0.06, 0.036], [s * 0.138, 1.81, -0.01, 0.03]], 5, 1.2));
  both((s) => strand(g, 'hair_light', [[s * 0.026, 1.99, 0.07, 0.02], [s * 0.09, 1.99, 0.02, 0.034], [s * 0.118, 1.9, -0.06, 0.028]], 4, 1.2));
  body(g, 'hair', [[1.59, 0.06, 0.022, 0, -0.106], [1.65, 0.096, 0.042, 0, -0.106], [1.8, 0.1, 0.044, 0, -0.092]], 7);
}
{ // perm
  const g = 'hair_perm';
  body(g, 'hair', [[1.895, 0.13, 0.143, 0, -0.006], [1.95, 0.124, 0.136, 0, -0.012], [2.02, 0.07, 0.076, 0, -0.018]], 8);
  for (const [x, y, z, r] of [[0, 1.965, 0.1, 0.066], [0, 2.03, 0.0, 0.08], [0, 1.94, -0.12, 0.085], [0, 1.79, -0.13, 0.092]]) curl(g, 'hair', x, y, z, r, y * 17);
  both((s) => { for (const [x, y, z, r, m] of [[0.078, 1.995, 0.055, 0.066, 'hair_light'], [0.13, 1.92, 0.01, 0.07, 'hair'], [0.138, 1.81, -0.02, 0.066, 'hair_light'], [0.12, 1.71, -0.045, 0.066, 'hair']]) curl(g, m, s * x, y, z, r, x * 23 + s); });
}
{ // bob with a fringe
  const g = 'hair_bob';
  shell(g, 'hair', [[1.66, 0.104, 0.1, 0.088, -0.012], [1.7, 0.136, 0.136, 0.104, -0.01], [1.83, 0.138, 0.146, 0.104, -0.008], [1.905, 0.126, 0.14, 0.09, -0.006]], 0.034, 7, 0.9);
  body(g, 'hair', [[1.893, 0.129, 0.143, 0, -0.006], [1.95, 0.118, 0.132, 0, -0.008], [2.025, 0.05, 0.058, 0, -0.014]], 10, 0.9);
  loft(g, 'hair_light', [[1.862, 0.137], [1.89, 0.146], [1.93, 0.134]].map(([y, z]) => [[-0.092, y, z - 0.05], [-0.05, y - 0.004, z - 0.01], [0.05, y + 0.006, z - 0.006], [0.096, y + 0.014, z - 0.05], [0, y, z - 0.06]]));
}
{ // thinning on top, with a moustache
  const g = 'hair_thin';
  shell(g, 'hair', [[1.72, 0.104, 0.116, 0.088, -0.014], [1.8, 0.12, 0.132, 0.106, -0.012], [1.885, 0.12, 0.134, 0.112, -0.012], [1.915, 0.108, 0.122, 0.104, -0.014]], 0.026, 8, 0.9);
  loft(g, 'hair', [[-0.07, 1.95, 0.075], [-0.02, 1.995, 0.06], [0.05, 1.98, 0.02], [0.09, 1.93, -0.02]].map(([x, y, z]) => [[x, y, z], [x, y + 0.012, z - 0.03], [x, y, z - 0.08], [x, y - 0.03, z - 0.04]]));
  both((s) => slab(g, 'hair', [[0, 1.762, 0.138], [s * 0.03, 1.756, 0.127], [s * 0.05, 1.727, 0.112], [s * 0.036, 1.728, 0.12], [0, 1.743, 0.136]], 0.022));
}
{ // baseball cap
  const g = 'hair_cap';
  shell(g, 'hair', [[1.73, 0.114, 0.126, 0.085, -0.014], [1.81, 0.124, 0.135, 0.1, -0.01], [1.9, 0.12, 0.133, 0.088, -0.004]], 0.04, 7, 0.9);
  body(g, 'accent', [[1.885, 0.125, 0.14, 0, -0.003], [1.95, 0.122, 0.136, 0, -0.005], [2.0, 0.092, 0.104, 0, -0.012], [2.025, 0.04, 0.046, 0, -0.016]], 10, 0.9);
  peak(g, 'accent', 1.905, 0.124, 0.134, 0.09, 0.022, 0, 1.15, 5);
  slab(g, 'shirt', [[-0.036, 1.985, 0.122], [0.036, 1.985, 0.122], [0.032, 1.925, 0.142], [-0.032, 1.925, 0.142]], 0.014);
}
{ // sunglasses
  const g = 'shades';
  both((s) => { slab(g, 'lens', [[s * 0.008, 1.85, 0.139], [s * 0.074, 1.852, 0.124], [s * 0.074, 1.814, 0.121], [s * 0.048, 1.796, 0.128], [s * 0.018, 1.802, 0.136]], 0.01); slab(g, 'lens', [[s * 0.076, 1.848, 0.118], [s * 0.118, 1.846, 0.0], [s * 0.118, 1.838, 0.0], [s * 0.076, 1.836, 0.118]], 0.006, 0); });
}
{ // the brick phone of a witness, held to the ear
  place = (g, p) => p;
  const g = 'phone';
  box(g, 'lens', 0.17, 0.15, 0.055, 0.05, 0.26, 0.075);
  box(g, 'lens', 0.148, 0.255, 0.055, 0.03, 0.05, 0.065);
  box(g, 'lens', 0.148, 0.05, 0.06, 0.028, 0.045, 0.06);
  strand(g, 'lens', [[0.178, 0.27, 0.035, 0.013], [0.178, 0.42, 0.035, 0.008]], 5);
  for (const i of range(3)) box(g, 'white', 0.1965, 0.17 - i * 0.032, 0.055, 0.006, 0.016, 0.05);
}

// limbs, hanging from their joints. Left and right share a shape, so they are the same both ways round
place = (g, p) => p;
const limb = (g, m, st, n = 7) => body(g, m, st.map(([y, rx, rz, cz = 0]) => [y, rx, rz, 0, cz]), n);
limb('thigh', 'trousers', [[0.06, 0.05, 0.075], [0.0, 0.09, 0.11], [-0.14, 0.092, 0.108], [-0.41, 0.068, 0.076], [-0.45, 0.04, 0.045]]);
limb('shin', 'trousers', [[0.045, 0.045, 0.05], [0.012, 0.0705, 0.0785], [-0.13, 0.066, 0.076, -0.008], [-0.376, 0.064, 0.078, 0.002]]);
// a skirt hangs from both thighs, wide enough to meet in the middle
limb('thigh_skirt', 'trousers', [[0.06, 0.072, 0.088], [-0.02, 0.102, 0.112], [-0.12, 0.119, 0.127], [-0.335, 0.126, 0.137], [-0.34, 0.09, 0.1]], 8);
limb('thigh_skirt', 'legs', [[-0.3, 0.062, 0.066], [-0.414, 0.053, 0.058], [-0.445, 0.034, 0.038]], 7);
limb('shin_bare', 'legs', [[0.03, 0.034, 0.038], [0, 0.053, 0.058], [-0.12, 0.055, 0.062, -0.012], [-0.28, 0.037, 0.043, -0.008], [-0.4, 0.034, 0.04]], 7);
{ // shoe, from the ankle
  const g = 'shoe', sole = (y, w, z0, z1) => range(8).map((i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [pw(Math.sin(a), 0.7) * w, y, (z0 + z1) / 2 + pw(Math.cos(a), 0.75) * (z1 - z0) / 2]; });
  loft(g, 'sole', [sole(-0.087, 0.057, -0.085, 0.188), sole(-0.056, 0.059, -0.088, 0.194)]);
  loft(g, 'shoe', [sole(-0.057, 0.055, -0.083, 0.188), sole(-0.018, 0.05, -0.078, 0.14), sole(0.025, 0.038, -0.05, 0.05)]);
}
limb('sleeve', 'top', [[0.062, 0.038, 0.046], [0.04, 0.068, 0.08], [-0.02, 0.08, 0.089], [-0.29, 0.061, 0.067], [-0.325, 0.036, 0.04]]);
limb('sleeve_short', 'top', [[0.062, 0.038, 0.046], [0.04, 0.068, 0.08], [-0.02, 0.08, 0.089], [-0.17, 0.082, 0.091]]);
limb('sleeve_short', 'accent', [[-0.15, 0.083, 0.092], [-0.176, 0.084, 0.093]]);
limb('sleeve_short', 'skin', [[-0.14, 0.054, 0.06], [-0.29, 0.049, 0.054], [-0.325, 0.03, 0.034]], 6);
/** A loose fist with the thumb in front */
function crowdHand(g) {
  limb(g, 'skin', [[-0.225, 0.027, 0.032], [-0.31, 0.034, 0.048, 0.003], [-0.372, 0.027, 0.037, 0.004]], 6);
  slab(g, 'skin', [[0, -0.262, 0.03], [0, -0.285, 0.062], [0, -0.33, 0.066], [0, -0.318, 0.04]], 0.026, 0);
}
limb('forearm', 'top', [[0.03, 0.038, 0.042], [0, 0.061, 0.066], [-0.235, 0.047, 0.053]]);
limb('forearm', 'shirt', [[-0.225, 0.041, 0.047], [-0.252, 0.042, 0.048]], 7);
crowdHand('forearm');
limb('forearm_bare', 'skin', [[0.028, 0.03, 0.034], [0, 0.049, 0.054], [-0.09, 0.048, 0.054], [-0.24, 0.031, 0.036]], 7);
crowdHand('forearm_bare');

const out = [], tris = {};
for (const [name, parts] of Object.entries(models)) {
  const verts = [], faces = [], paint = [], used = [...new Set(parts.map((p) => p[0]))];
  for (const [mat, points, fs] of parts) {
    const from = verts.length;
    verts.push(...points.map((p) => V(...p)));
    for (const f of fs) { faces.push(f.map((i) => i + from)); paint.push(used.indexOf(mat)); }
  }
  const me = D.meshes.new(name);
  me.from_pydata(verts, [], faces);
  for (const m of used) me.materials.append(mats[m]);
  me.polygons.foreach_set('material_index', paint);
  me.update();
  const o = D.objects.new(name, me);
  C.scene.collection.objects.link(o);
  o.data.shade_flat();
  out.push(name);
  tris[name] = faces.reduce((n, f) => n + f.length - 2, 0);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
const sums = {};
for (const [n, t] of Object.entries(tris)) { const k = n.startsWith('person_') ? n.split('_').slice(0, 2).join('_') : n; sums[k] = (sums[k] ?? 0) + t; }
return { sums, warnings: res.warnings, bytes: res.bytes };

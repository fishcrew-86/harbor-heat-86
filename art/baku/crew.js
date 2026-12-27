// Crew character models (#341). Rebuild one (model: 1 to 6) from the repo root:
//   ba --session crew script --params '{"model":1,"out":"<abs path>/src/assets/models/crew_1.glb"}' art/baku/crew.js
// Coordinates are the GAME's: x to the character's left, y up, z forwards, in metres. The game draws the body at 0.9 scale.
// Every part is its own object with its origin on the joint (J below, the same as CREW_JOINTS in crewLooks.ts), and the
// game bends it there: so parts overlap inside the joint and end rounded. Materials are only names: the colours come from
// crewLooks.ts (see them with `npm run look -- model crew:1`). `hair` holds everything the ski `mask` hides.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { skin: 0xe2ab86, skin_dark: 0xb5896b, hair: 0x5a3a22, top: 0xc8b48c, top_dark: 0x8f7d58, shirt: 0x2fa9a4, trousers: 0x3f6596, shoe: 0xf2f2ee, sole: 0xd9483b, belt: 0x3b2415, accent: 0xd9483b, lens: 0x1b1b22, metal: 0xd4af37, eye: 0x2a1c18, iris: 0x5a3a22, white: 0xf3efe6, lip: 0xb9705a, mask: 0x1a2130, trousers_dark: 0x314f75 };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
  m.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color').default_value = rgb;
  m.diffuse_color = rgb; mats[n] = m;
}
const J = {
  pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 1.62, 0], hair: [0, 1.62, 0], mask: [0, 1.62, 0],
  thigh_l: [0.11, 0.86, 0], thigh_r: [-0.11, 0.86, 0], shin_l: [0.11, 0.44, 0], shin_r: [-0.11, 0.44, 0],
  upper_arm_l: [0.29, 1.5, 0], upper_arm_r: [-0.29, 1.5, 0], forearm_l: [0.29, 1.165, 0], forearm_r: [-0.29, 1.165, 0], hand_l: [0.29, 0.9, 0], hand_r: [-0.29, 0.9, 0],
};
const groups = {};
const open = new Set();
const range = (n) => [...Array(n).keys()];
let count = 0;
/** Closed skin through rings of points that all have the same count */
function loft(group, mat, rings) {
  const n = rings[0].length, f = [range(n), range(n).map((i) => (rings.length - 1) * n + i)];
  for (let r = 0; r + 1 < rings.length; r++) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  mesh(group, mat, rings.flat(), f);
}
function mesh(group, mat, points, faces) {
  const name = `p${count++}`, me = D.meshes.new(name);
  me.from_pydata(points.map((v) => V(...v)), [], faces);
  me.update();
  const ob = D.objects.new(name, me);
  me.materials.append(mats[mat]);
  C.scene.collection.objects.link(ob);
  (groups[group] ??= []).push(ob);
}
const pw = (v, p) => Math.sign(v) * Math.abs(v) ** p;
/** Level ring round (cx, cz); sq under 1 squares it off */
const ring = ([y, rx, rz, cx = 0, cz = 0], n = 10, sq = 0.8) => range(n).map((i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [cx + pw(Math.sin(a), sq) * rx, y, cz + pw(Math.cos(a), sq) * rz]; });
/** Solid through [y, rx, rz, cx, cz] stations */
const body = (g, m, st, n, sq) => loft(g, m, st.map((s) => ring(s, n, sq)));
const shellRing = ([y, rx, rz, gap, cz = 0], t = 0.02, n = 11, sq = 0.8) => {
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
/** Flat print that follows every facet of the cloth under it: outlines (each convex) of [x, y] points, cut along the cloth's edges. Only its face is drawn, so it costs few triangles */
function print(g, m, on, polys, side = -1, off = 0.004) {
  const pts = [], faces = [];
  const area = (q) => q.reduce((a, [x, y], i) => { const [X, Y] = q[(i + 1) % q.length]; return a + x * Y - X * y; }, 0) / 2;
  const ccw = (q) => (area(q) < 0 ? [...q].reverse() : q);
  const cut = (poly, by) => by.reduce((out, a, i) => {
    const b = by[(i + 1) % by.length], d = ([x, y]) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    return out.flatMap((p, k) => {
      const q = out[(k + 1) % out.length], dp = d(p), dq = d(q), t = dp / (dp - dq), x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      return dp >= 0 ? (dq >= 0 ? [p] : [p, x]) : dq > 0 ? [x] : [];
    });
  }, poly);
  const up = [...on.rings].sort((a, b) => a[0][1] - b[0][1]);
  for (const poly of polys.map(ccw)) for (let i = 0; i + 1 < up.length; i++) for (let j = 0; j < up[i].length; j++) {
    const k = (j + 1) % up[i].length, quad = [up[i][j], up[i][k], up[i + 1][k], up[i + 1][j]];
    if (quad.some((p) => p[2] * side < 0.02)) continue;
    const bit = cut(poly, ccw(quad)).filter(([x, y], n, all) => { const [X, Y] = all[(n + 1) % all.length]; return Math.hypot(X - x, Y - y) > 1e-4; });
    if (bit.length < 3 || Math.abs(area(bit)) < 2e-6) continue;
    faces.push((side > 0 ? bit : [...bit].reverse()).map((_, n, all) => pts.length + (side > 0 ? n : all.length - 1 - n)));
    pts.push(...bit.map(([x, y]) => [x, y, on(x, y, side) + side * off]));
  }
  mesh(g, m, pts, faces);
  open.add(groups[g].at(-1)); // an open sheet: its facing is set here
}
/** Lines of width w for print(), through [x, y] points */
const lines = (pts, w) => pts.slice(1).map(([X, Y], i) => { const [x, y] = pts[i], l = Math.hypot(X - x, Y - y), a = -(Y - y) / l * w / 2, b = (X - x) / l * w / 2; return [[x + a, y + b], [X + a, Y + b], [X - a, Y - b], [x - a, y - b]]; });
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
/** Trousers: r = [hip, knee, calf, hem] radii. The thighs meet between the legs. `pocket` is how high the back pockets start; `roll` turns the hems up */
function legs(r, { boot = false, stripe = false, pocket = 0.87, roll = false } = {}) {
  const [a, k, c, h] = r;
  both((s, e) => {
    const x = s * 0.11;
    const thigh = [ring([0.95, a * 0.475 + 0.02, a * 1.04, s * (a * 0.475 + 0.055)]), thighTop(0.885, a, s), thighTop(0.76, a, s), ...[[0.66, a * 0.95, a * 1.06, x], [0.55, (a + k) * 0.5, (a + k) * 0.53, x], [0.46, k, k * 1.06, x, 0.004], [0.41, k * 0.9, k * 0.95, x, 0.004], [0.375, k * 0.5, k * 0.55, x]].map((q) => ring(q))], on = surface(thigh);
    loft(`thigh_${e}`, 'trousers', thigh);
    if (pocket) {
      print(`thigh_${e}`, 'trousers_dark', on, [[[0.098, pocket], [0.172, pocket], [0.17, pocket - 0.068], [0.135, pocket - 0.088], [0.1, pocket - 0.068]].map(([q, y]) => [s * q, y])]);
      if (pocket >= 0.87) print(`thigh_${e}`, 'trousers_dark', on, lines([[s * 0.1, 0.925], [s * 0.165, 0.845]], 0.009), 1);
    }
    if (roll) body(`shin_${e}`, 'trousers_dark', [[0.128, h * 1.1, h * 1.2, x], [0.077, h * 1.13, h * 1.24, x, 0.004]]);
    body(`shin_${e}`, 'trousers', [[0.5, k * 0.5, k * 0.55, x], [0.475, k * 0.88, k * 0.92, x], [0.44, k * 0.97, k * 1.02, x, 0.002], [0.33, c, c * 1.12, x, -0.012], [0.2, boot ? 0.068 : (c + h) * 0.5, boot ? 0.08 : (c + h) * 0.53, x, boot ? 0 : -0.008], ...(boot ? [[0.165, 0.069, 0.081, x], [0.162, 0.05, 0.06, x]] : [[0.1, h, h * 1.12, x, 0], [0.075, h * 0.98, h * 1.1, x, 0.004]])]);
    if (stripe) { box(`thigh_${e}`, 'accent', x + s * (a * 0.965), 0.66, 0, 0.012, 0.36, 0.026); slab(`shin_${e}`, 'accent', [[k * 0.97, 0.43, 0], [c, 0.33, -0.012], [h, 0.1, 0]].map(([q, y, z]) => [x + s * q, y, z + 0.013]).concat([[h, 0.1, 0], [c, 0.33, -0.012], [k * 0.97, 0.43, 0]].map(([q, y, z]) => [x + s * q, y, z - 0.013])), 0.014, 0); }
    shoe(`shin_${e}`, x, boot);
  });
}
/** Shoe or boot, its sole on the ground */
function shoe(g, x, boot) {
  const foot = (y, w, z0, z1) => range(10).map((i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return [x + pw(Math.sin(a), 0.7) * w, y, (z0 + z1) / 2 + pw(Math.cos(a), 0.75) * (z1 - z0) / 2]; });
  loft(g, 'sole', [foot(0, 0.054, -0.085, 0.195), foot(0.012, 0.058, -0.09, 0.2), foot(0.034, 0.057, -0.088, 0.198)]);
  loft(g, 'shoe', [foot(0.032, 0.054, -0.084, 0.192), foot(0.06, 0.053, -0.082, 0.184), foot(0.082, 0.049, -0.078, 0.13), ...(boot ? [foot(0.12, 0.054, -0.074, 0.076), foot(0.2, 0.061, -0.072, 0.07), foot(0.21, 0.056, -0.066, 0.064)] : [foot(0.1, 0.042, -0.062, 0.08), foot(0.13, 0.034, -0.044, 0.044)])]);
  // laces, bedded in the tongue
  for (const [y, z, w] of boot ? [[0.099, 0.1035, 0.036], [0.121, 0.0785, 0.034], [0.143, 0.075, 0.034]] : [[0.087, 0.112, 0.044], [0.0985, 0.082, 0.04], [0.113, 0.06, 0.036]]) box(g, boot ? 'sole' : 'accent', x, y, z, w, 0.009, 0.012);
}
/** Hand in a loose fist round the gun grip, its centre 0.66 below the shoulder */
function hand(e, s, k = 1) {
  const g = `hand_${e}`, x = s * 0.29;
  body(g, 'skin', [[0.945, 0.027 * k, 0.031 * k, x], [0.882, 0.029 * k, 0.039 * k, x, 0.002], [0.85, 0.03 * k, 0.047 * k, x + s * 0.002, 0.002], [0.822, 0.021 * k, 0.045 * k, x + s * 0.005, 0.001]], 8, 0.7);
  box(g, 'skin_dark', x, 0.814, 0.001, 0.036 * k, 0.03, 0.078 * k); // the dark between the fingers
  // four fingers, curled in from the knuckles
  [[0.0345, 0, 0.0084], [0.0118, -0.005, 0.0087], [-0.011, -0.003, 0.0084], [-0.0325, 0.005, 0.0076]].forEach(([z, dy, w]) => {
    const path = [[0.011, 0.846], [0.0175, 0.804 + dy], [-0.003, 0.785 + dy], [-0.024, 0.803 + dy]];
    loft(g, 'skin', path.map(([px, py], i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * 0.0105, ny = (b[0] - a[0]) / l * 0.0105;
      return [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([o, q]) => [x + s * (px + o * nx) * k, py + o * ny, (z + q * w) * k]);
    }));
  });
  strand(g, 'skin', [[x - s * 0.012, 0.878, 0.03 * k, 0.014], [x - s * 0.018, 0.85, 0.052 * k, 0.0145], [x - s * 0.02, 0.822, 0.056 * k, 0.011]], 6); // thumb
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
    const up = [[1.553 + pad, r0 * 0.5, r0 * 0.62, x - s * 0.078], [1.531 + pad, r0 * 0.78, r0 * 0.9, x - s * 0.054], [1.49 + pad, r0 * 0.95, r0 * 1.06, x - s * 0.03], [1.435, r0, r0 * 1.08, x + i], [1.36, r0 * 0.93, r0 * 1.02, x + i * 0.7]];
    const low = [[1.3, r1, r1 * 1.08, x + i * 0.3], [1.2, r2 * 1.06, r2 * 1.1, x], [1.165, r2, r2 * 1.04, x], [1.135, r2 * 0.85, r2 * 0.9, x], [1.115, r2 * 0.45, r2 * 0.5, x]];
    if (short) {
      body(u, m, [...up, [end, r1 * 1.2, r1 * 1.26, x + i * 0.3], [end - 0.004, r1 * 0.9, r1 * 0.95, x + i * 0.3]]);
      body(u, 'skin', [[end + 0.03, r1 * 0.85, r1 * 0.9, x + i * 0.3], ...low.slice(1).map((q) => [q[0], q[1] * 0.9, q[2] * 0.9, q[3]])]);
      if (cuff) body(u, cuff, [[end + 0.014, r1 * 1.24, r1 * 1.3, x + i * 0.3], [end - 0.008, r1 * 1.25, r1 * 1.31, x + i * 0.3]]);
    } else body(u, m, [...up, ...low]);
    const k = short ? 0.9 : 1;
    const arm = (y) => r2 + (r3 - r2) * (1.165 - y) / 0.265;
    if (!short && end > 0.95) body(f, 'skin', [[end + 0.02, arm(end) * 0.8, arm(end) * 0.85, x], [0.9, r3 * 0.82, r3 * 0.95, x]], 8); // only what shows below the sleeve
    if (short) body(f, 'skin', [[1.2, r2 * 0.4, r2 * 0.45, x], [1.19, r2 * 0.78 * k, r2 * 0.82 * k, x], [1.15, r2 * 0.88 * k, r2 * 0.94 * k, x], [1.08, r2 * 0.86 * k, r2 * 0.92 * k, x], [0.9, r3 * 0.82, r3 * 0.95, x]]);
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
  // only the front half: the jacket hides the rest
  loft('torso', m, [[0.95, waist * 0.98, dw], [1.02, waist, dw + belly * 0.7, 0, belly * 0.5], [1.12, waist * 1.01, dw + belly, 0, belly * 0.6], [1.24, (waist + chest) * 0.51, (dw + dc) / 2 + belly * 0.5, 0, belly * 0.4 + bust * 0.35],
    [1.33, chest * 0.99, dc + bust * 0.5, 0, bust * 0.5], [1.42, chest, dc, 0, bust * 0.2], [1.5, sh, dc * 0.84, 0, -0.006], [1.55, sh * 0.8, Math.max(0.078, dc * 0.64), 0, -0.01], [1.585, sh * 0.45, 0.07, 0, -0.01], [1.6, 0.068, 0.062, 0, -0.008]].map((q) => ring(q, 10).filter((_, i) => i < 3 || i > 6)));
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
function cap(t, { hairline = 1.895, nape = 1.72, side = 1, w = 1, top = 0, n = 11 } = {}) {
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

const CREW = {
  // 1. Feathered hair, moustache and aviators; cream blazer, sleeves pushed up, over a teal tee
  1() {
    hips(0.1, 0.16, 0.115);
    legs([0.1, 0.077, 0.075, 0.064], { pocket: 0.835, roll: true });
    trunk('shirt', [0.158, 0.2, 0.2], [0.108, 0.122]);
    const coat = [[0.84, 0.226, 0.152, 0.1], [0.95, 0.206, 0.144, 0.075], [1.08, 0.188, 0.137, 0.05], [1.2, 0.2, 0.142, 0.034], [1.33, 0.228, 0.15, 0.062], [1.44, 0.25, 0.144, 0.078, -0.004], [1.53, 0.256, 0.112, 0.07, -0.01], [1.565, 0.222, 0.092, 0.062, -0.014], [1.595, 0.13, 0.08, 0.055, -0.014], [1.615, 0.088, 0.078, 0.052, -0.014]], on = surface(coat.map((q) => shellRing(q, 0.024)));
    shell('torso', 'top', coat, 0.024);
    lapels('top_dark', coat, 1.2);
    // back: folded collar, a palm in front of a setting sun, centre seam and vent
    shell('torso', 'top_dark', [[1.57, 0.138, 0.098, 0.134, -0.016], [1.63, 0.092, 0.088, 0.089, -0.016]], 0.014, 7);
    print('torso', 'top_dark', on, lines([[0, 0.99], [0, 0.842]], 0.02), -1, 0.003);
    const sun = (y) => Math.sqrt(Math.max(0, 0.112 ** 2 - (y - 1.31) ** 2));
    for (const [a, b, m] of [[1.33, 1.419, 'metal'], [1.283, 1.32, 'metal'], [1.247, 1.27, 'accent'], [1.217, 1.232, 'accent']]) print('torso', m, on, [[a, (a + b) / 2, a + (b - a) * 0.85, b].map((y) => [sun(y), y]).concat([b, a + (b - a) * 0.85, (a + b) / 2, a].map((y) => [-sun(y), y]))], -1, 0.004);
    print('torso', 'shirt', on, [[[-0.016, 1.13], [0.016, 1.13], [0.006, 1.25], [-0.008, 1.25]], [[-0.008, 1.25], [0.006, 1.25], [0.022, 1.375], [0.01, 1.375]]], -1, 0.008); // trunk
    for (const [x, y, dx, dy] of [[0.075, 1.425, 0.135, 1.375], [-0.04, 1.435, -0.105, 1.39], [0.085, 1.375, 0.115, 1.305], [-0.045, 1.38, -0.08, 1.315], [0.03, 1.46, 0.06, 1.49]]) print('torso', 'shirt', on, [[[0.016, 1.368], [x, y - 0.018], [x, y + 0.012], [0.016, 1.39]], [[x, y - 0.018], [dx, dy], [x, y + 0.012]]], -1, 0.008); // fronds
    print('torso', 'shirt', on, [[[-0.085, 1.118], [0.085, 1.118], [0.05, 1.138], [-0.05, 1.138]]], -1, 0.008); // sand
    both((s) => { box('torso', 'top_dark', s * 0.125, 1.0, 0.127, 0.085, 0.014, 0.014); });
    box('torso', 'accent', 0.15, 1.36, 0.135, 0.06, 0.022, 0.016); // pocket square
    box('torso', 'metal', -0.042, 1.185, 0.146, 0.018, 0.018, 0.012);
    arms('top', [0.081, 0.068, 0.061, 0.042], 1.035, { cuff: 'top_dark', pad: 0.006, hk: 1.1 });
    head({ w: 1, jaw: 1.04, lips: 0.8 });
    cap(0.016, { nape: 1.69 });
    // feathered wings swept back from a centre parting
    both((s) => {
      strand('hair', 'hair', [[s * 0.02, 1.925, 0.125, 0.018], [s * 0.066, 1.96, 0.122, 0.03], [s * 0.108, 1.925, 0.08, 0.033], [s * 0.13, 1.87, 0.02, 0.03], [s * 0.132, 1.82, -0.04, 0.02]], 7, 1.2);
      strand('hair', 'hair', [[s * 0.03, 1.985, 0.08, 0.02], [s * 0.075, 2.0, 0.05, 0.033], [s * 0.108, 1.965, -0.01, 0.034], [s * 0.118, 1.9, -0.07, 0.026]], 7, 1.2);
    });
    body('hair', 'hair', [[1.615, 0.05, 0.02, 0, -0.1], [1.65, 0.085, 0.036, 0, -0.104], [1.74, 0.102, 0.044, 0, -0.1], [1.8, 0.09, 0.04, 0, -0.09]], 9);
    both((s) => slab('hair', 'hair', [[0, 1.757, 0.134], [s * 0.026, 1.752, 0.124], [s * 0.046, 1.73, 0.108], [s * 0.038, 1.726, 0.112], [s * 0.016, 1.738, 0.126], [0, 1.742, 0.132]], 0.022));
    both((s) => slab('hair', 'lens', [[s * 0.014, 1.846, 0.137], [s * 0.066, 1.848, 0.126], [s * 0.07, 1.822, 0.124], [s * 0.052, 1.795, 0.128], [s * 0.028, 1.796, 0.135], [s * 0.014, 1.818, 0.138]], 0.008));
    both((s) => slab('hair', 'metal', [[s * 0.009, 1.851, 0.134], [s * 0.07, 1.853, 0.1225], [s * 0.075, 1.822, 0.12], [s * 0.054, 1.79, 0.1245], [s * 0.026, 1.791, 0.1315], [s * 0.009, 1.817, 0.1345]], 0.008)); // rims
    box('hair', 'metal', 0, 1.846, 0.137, 0.03, 0.006, 0.006);
    both((s) => loft('hair', 'metal', [[0.068, 0.12], [0.104, 0.085], [0.112, 0.0]].map(([x, z]) => [[s * x, 1.841, z], [s * (x + 0.005), 1.841, z], [s * (x + 0.005), 1.848, z], [s * x, 1.848, z]])));
    mask();
  },

  // 2. Big perm and hoops; coral jacket with power shoulders, black tee, high-waisted light jeans
  2() {
    hips(0.093, 0.14, 0.112);
    legs([0.095, 0.07, 0.066, 0.052], { roll: true });
    trunk('shirt', [0.132, 0.162, 0.178], [0.094, 0.104], { bust: 0.036 });
    // jacket nipped at the waist, its hem over the belt so the body reads as one piece
    const coat = [[0.935, 0.186, 0.138, 0.076], [1.08, 0.18, 0.13, 0.06, 0.004], [1.2, 0.184, 0.136, 0.05, 0.012], [1.32, 0.194, 0.154, 0.068, 0.016], [1.43, 0.222, 0.134, 0.08, 0.002], [1.53, 0.25, 0.104, 0.074, -0.01], [1.575, 0.22, 0.084, 0.064, -0.014], [1.6, 0.12, 0.076, 0.054, -0.014], [1.618, 0.082, 0.072, 0.05, -0.014]], on = surface(coat.map((q) => shellRing(q, 0.022)));
    shell('torso', 'top', coat, 0.022);
    lapels('top_dark', coat, 1.2, 0.062);
    // back: a dark pointed yoke edged in gold, over a big star
    both((s) => {
      print('torso', 'shirt', on, [[[0, 1.4], [s * 0.175, 1.461], [s * 0.182, 1.545], [0, 1.6]]], -1, 0.004);
      print('torso', 'accent', on, lines([[0, 1.393], [s * 0.175, 1.454]], 0.013), -1, 0.005);
    });
    const star = range(10).map((i) => { const a = (i / 10) * Math.PI * 2, q = i % 2 ? 0.044 : 0.108; return [Math.sin(a) * q, 1.235 + Math.cos(a) * q]; });
    print('torso', 'accent', on, [star.filter((_, i) => i % 2), ...range(5).map((i) => [star[(i * 2 + 9) % 10], star[i * 2], star[i * 2 + 1]])], -1, 0.005);
    arms('top', [0.08, 0.063, 0.057, 0.041], 1.0, { cuff: 'top_dark', hk: 1.0, pad: 0.022, inset: 0.022 });
    head({ w: 0.94, jaw: 0.86, lips: 1.2, brow: 0.7, nose: 0.8, eyes: 1.6 });
    cap(0.034, { nape: 1.63, hairline: 1.9, n: 6 });
    // the perm: a cloud of curls, fullest at the sides
    for (const [x, y, z, r] of [[0, 2.0, 0.06, 0.062], [0.07, 1.985, 0.085, 0.052], [-0.07, 1.985, 0.085, 0.052], [0.025, 1.945, 0.125, 0.04], [-0.04, 1.95, 0.12, 0.04], [0, 2.02, -0.03, 0.07], [0, 1.96, -0.11, 0.075], [0, 1.85, -0.135, 0.08], [0, 1.74, -0.13, 0.078]]) curl('hair', 'hair', x, y, z, r * 1.12, x * 9 + y * 17);
    both((s) => { for (const [x, y, z, r] of [[0.095, 1.99, 0.01, 0.06], [0.135, 1.93, 0.05, 0.056], [0.15, 1.85, 0.03, 0.058], [0.15, 1.765, 0.02, 0.056], [0.128, 1.69, 0.01, 0.05], [0.11, 1.95, -0.075, 0.066], [0.135, 1.85, -0.075, 0.066], [0.122, 1.745, -0.078, 0.066], [0.075, 1.67, -0.095, 0.058]]) curl('hair', 'hair', s * x, y, z, r * 1.12, x * 23 + y * 11 + s); });
    both((s) => { for (const i of range(5)) { const a = (i / 5) * Math.PI * 2; box('hair', 'metal', s * 0.112 + Math.cos(a) * 0.021, 1.742 + Math.sin(a) * 0.021, 0.066, 0.014, 0.014, 0.006); } });
    mask(0.97);
  },

  // 3. Heavyset, full beard; bowling shirt worn loose, with a cream panel down each side of the buttons
  3() {
    hips(0.11, 0.196, 0.15, { buckle: null });
    legs([0.11, 0.08, 0.077, 0.064], { pocket: 0.865 });
    trunk('top', [0.2, 0.218, 0.205], [0.148, 0.145], { belly: 0.038 });
    const tee = [[0.885, 0.24, 0.206], [0.96, 0.23, 0.2, 0, 0.012], [1.1, 0.218, 0.194, 0, 0.02], [1.22, 0.222, 0.182, 0, 0.012], [1.34, 0.234, 0.166, 0, 0.004], [1.44, 0.244, 0.15], [1.53, 0.25, 0.112, 0, -0.008], [1.57, 0.212, 0.09, 0, -0.012], [1.6, 0.1, 0.074, 0, -0.012]], on = surface(tee.map((q) => ring(q, 12)));
    body('torso', 'top', tee, 12);
    // back: a dark yoke and cream band over the team's ball and pin
    print('torso', 'top_dark', on, [1, -1].map((s) => [[0, 1.45], [s * 0.225, 1.45], [s * 0.225, 1.53], [s * 0.19, 1.565], [0, 1.585]]), -1, 0.004);
    print('torso', 'shirt', on, lines([[0.232, 1.442], [-0.232, 1.442]], 0.016), -1, 0.005);
    print('torso', 'shirt', on, lines([[0.232, 0.93], [-0.232, 0.93]], 0.03), -1, 0.004);
    const disc = (x, y, q, n) => range(n).map((i) => { const a = (i + 0.5) / n * Math.PI * 2; return [x + Math.sin(a) * q, y + Math.cos(a) * q]; });
    print('torso', 'metal', on, [disc(0.08, 1.115, 0.105, 12)], -1, 0.005);
    print('torso', 'belt', on, [[0.11, 1.165], [0.142, 1.14], [0.13, 1.188]].map(([x, y]) => disc(x, y, 0.0125, 5)), -1, 0.008);
    const pin = [[1.01, 0.032], [1.12, 0.07], [1.205, 0.056], [1.285, 0.024], [1.34, 0.034], [1.385, 0.027], [1.405, 0.01]], width = (y) => { const k = pin.findIndex((q) => q[0] >= y) || 1, [a, p] = pin[k - 1], [b, q] = pin[k]; return p + (q - p) * (y - a) / (b - a); };
    const band = (a, b) => [[-0.04 - width(a), a], [-0.04 + width(a), a], [-0.04 + width(b), b], [-0.04 - width(b), b]];
    print('torso', 'shirt', on, pin.slice(1).map(([y], i) => band(pin[i][0], y)), -1, 0.011);
    print('torso', 'sole', on, [band(1.282, 1.298), band(1.312, 1.328)], -1, 0.014);
    const front = [[0.89, 0.203], [0.96, 0.209], [1.1, 0.212], [1.22, 0.192], [1.34, 0.168], [1.44, 0.147]];
    both((s) => loft('torso', 'shirt', front.map(([y, z]) => [[s * 0.026, y, z - 0.02], [s * 0.092, y, z - 0.03], [s * 0.092, y, z - 0.004], [s * 0.026, y, z + 0.005]])));
    for (const [y, z] of [[0.97, 0.213], [1.1, 0.214], [1.22, 0.195], [1.33, 0.172]]) box('torso', 'shirt', 0, y, z, 0.018, 0.018, 0.012);
    slab('torso', 'skin', [[-0.046, 1.555, 0.092], [0.046, 1.555, 0.092], [0, 1.44, 0.15]], 0.016); // open neck
    both((s) => slab('torso', 'top_dark', [[s * 0.004, 1.43, 0.16], [s * 0.05, 1.555, 0.09], [s * 0.074, 1.575, 0.05], [s * 0.105, 1.545, 0.092], [s * 0.088, 1.465, 0.142]], 0.018));
    arms('top', [0.095, 0.084, 0.07, 0.05], 1.25, { cuff: 'top_dark', hk: 1.18, inset: 0.012 });
    head({ w: 1.1, jaw: 1.24, lips: 0.8, brow: 1.3, nose: 1.25 });
    cap(0.008, { nape: 1.7, hairline: 1.905, w: 1.08 });
    // beard: jaw, chin and moustache, joined to the hair by sideburns
    body('hair', 'hair', [[1.625, 0.045, 0.034, 0, 0.074], [1.645, 0.084, 0.072, 0, 0.044], [1.69, 0.112, 0.114, 0, 0.016], [1.712, 0.114, 0.118, 0, 0.012]], 12, 0.85);
    both((s) => { slab('hair', 'hair', [[s * 0.03, 1.7, 0.126], [s * 0.104, 1.7, 0.07], [s * 0.124, 1.82, 0.03], [s * 0.118, 1.84, 0.048], [s * 0.1, 1.758, 0.092], [s * 0.044, 1.735, 0.12]], 0.026); slab('hair', 'hair', [[0, 1.76, 0.136], [s * 0.032, 1.754, 0.126], [s * 0.05, 1.724, 0.112], [s * 0.034, 1.728, 0.12], [0, 1.742, 0.134]], 0.024); });
    mask(1.1);
  },

  // 4. Athletic; high ponytail and headband, zipped track jacket with mint trim and striped trousers
  4() {
    // a loose jacket that blouses out over its waistband, and baggy trousers gathered at the ankle
    hips(0.094, 0.158, 0.114, { belt: 'top_dark', buckle: null });
    legs([0.096, 0.08, 0.078, 0.052], { stripe: true, pocket: 0 });
    const coat = [[0.94, 0.16, 0.122], [0.968, 0.176, 0.134], [0.995, 0.202, 0.154], [1.06, 0.205, 0.156], [1.16, 0.194, 0.146, 0, 0.004], [1.25, 0.196, 0.146, 0, 0.008], [1.33, 0.206, 0.15, 0, 0.01], [1.42, 0.222, 0.138, 0, 0.002], [1.52, 0.238, 0.108, 0, -0.01], [1.565, 0.2, 0.084, 0, -0.012], [1.595, 0.095, 0.074, 0, -0.012]], on = surface(coat.map((q) => ring(q, 12)));
    body('torso', 'top', coat, 12);
    // back: the chest chevron carries on round, over a darker one
    tape('torso', 'accent', on, [[0.165, 1.402], [0.072, 1.33], [0, 1.275], [-0.072, 1.33], [-0.165, 1.402]], 0.032, -1, 0.009);
    tape('torso', 'top_dark', on, [[0.165, 1.346], [0.072, 1.273], [0, 1.218], [-0.072, 1.273], [-0.165, 1.346]], 0.03, -1, 0.009);
    body('torso', 'accent', [[0.922, 0.17, 0.128], [0.935, 0.18, 0.138], [0.968, 0.182, 0.14]], 12);
    shell('torso', 'top_dark', [[1.57, 0.088, 0.084, 0.03, -0.008], [1.615, 0.074, 0.078, 0.034, -0.01], [1.645, 0.076, 0.08, 0.042, -0.01]], 0.014, 9, 1);
    loft('torso', 'accent', [[0.965, 0.138], [0.995, 0.153], [1.06, 0.155], [1.16, 0.149], [1.25, 0.153], [1.33, 0.159], [1.42, 0.139], [1.52, 0.098]].map(([y, z]) => [[-0.008, y, z - 0.02], [0.008, y, z - 0.02], [0.008, y, z + 0.006], [-0.008, y, z + 0.006]])); // zip
    both((s) => loft('torso', 'accent', [[1.29, 0.02, 0.157], [1.35, 0.115, 0.142], [1.395, 0.178, 0.108]].map(([y, x, z]) => [[s * x, y, z - 0.03], [s * x, y + 0.028, z - 0.034], [s * x, y + 0.028, z + 0.006], [s * x, y, z + 0.008]]))); // chest chevron
    arms('top', [0.077, 0.066, 0.062, 0.043], 0.93, { cuff: 'accent', hk: 1.06, inset: 0.024 });
    both((s, e) => { slab(`upper_arm_${e}`, 'accent', [[s * 0.345, 1.45, -0.016], [s * 0.345, 1.45, 0.016], [s * 0.356, 1.2, 0.014], [s * 0.356, 1.2, -0.014]], 0.012, 0); slab(`forearm_${e}`, 'accent', [[s * 0.353, 1.15, -0.014], [s * 0.353, 1.15, 0.014], [s * 0.338, 0.97, 0.012], [s * 0.338, 0.97, -0.012]], 0.012, 0); });
    head({ w: 0.95, jaw: 0.9, lips: 1.15, brow: 0.8, eyes: 1.6 });
    cap(0.007, { nape: 1.75, hairline: 1.91, w: 0.95 });
    shell('hair', 'accent', [[1.878, 0.123, 0.14, 0.012, -0.002], [1.914, 0.121, 0.139, 0.012, -0.004]], 0.024, 14, 0.9);
    box('hair', 'accent', 0, 1.896, 0.13, 0.05, 0.036, 0.012);
    body('hair', 'accent', [[1.955, 0.034, 0.034, 0, -0.125], [1.985, 0.034, 0.034, 0, -0.135]], 8);
    strand('hair', 'hair', [[0, 1.955, -0.09, 0.036], [0, 1.985, -0.14, 0.036], [0, 1.985, -0.195, 0.056], [0, 1.93, -0.235, 0.064], [0, 1.83, -0.24, 0.058], [0, 1.73, -0.225, 0.044], [0, 1.65, -0.215, 0.018]], 8);
    mask(0.97);
  },

  // 5. Lean, flat-top; red varsity jacket with pale sleeves over a white tee, grey jeans and high-tops
  5() {
    hips(0.088, 0.15, 0.108);
    legs([0.088, 0.074, 0.073, 0.06], { boot: true });
    trunk('shirt', [0.148, 0.19, 0.195], [0.1, 0.114]);
    const coat = [[1.0, 0.172, 0.128, 0.075], [1.04, 0.194, 0.146, 0.07], [1.16, 0.196, 0.145, 0.062], [1.3, 0.215, 0.145, 0.062], [1.43, 0.238, 0.136, 0.07], [1.53, 0.25, 0.106, 0.064, -0.01], [1.565, 0.214, 0.088, 0.058, -0.014], [1.6, 0.11, 0.078, 0.05, -0.014]], on = surface(coat.map((q) => shellRing(q, 0.022)));
    shell('torso', 'top', coat, 0.022);
    // back: a big team 86 (seen from behind, +x is on the left)
    const digit = (x, pts) => tape('torso', 'shirt', on, pts.map(([u, v]) => [x - u * 0.036, 1.29 + v * 0.082]), 0.023);
    digit(0.062, [[0, 1], [0.7, 1], [1, 0.7], [1, 0.25], [0.7, 0], [1, -0.25], [1, -0.7], [0.7, -1], [-0.7, -1], [-1, -0.7], [-1, -0.25], [-0.7, 0], [-1, 0.25], [-1, 0.7], [-0.7, 1], [0.02, 1]]);
    digit(0.062, [[-0.7, 0], [0.7, 0]]);
    digit(-0.062, [[0.95, 0.6], [0.7, 1], [-0.7, 1], [-1, 0.7], [-1, -0.7], [-0.7, -1], [0.7, -1], [1, -0.7], [1, -0.2], [0.7, 0.05], [-0.85, 0.05]]);
    shell('torso', 'top_dark', [[0.945, 0.174, 0.13, 0.08], [1.02, 0.184, 0.14, 0.074], [1.03, 0.18, 0.136, 0.074]], 0.02); // ribbed waistband
    shell('torso', 'top_dark', [[1.575, 0.104, 0.09, 0.05, -0.012], [1.625, 0.088, 0.088, 0.054, -0.014], [1.652, 0.092, 0.092, 0.062, -0.014]], 0.014, 9, 1); // stand-up collar
    both((s) => {
      for (const [y0, y1, x, z] of [[1.04, 1.16, 0.068, 0.136], [1.16, 1.3, 0.064, 0.136], [1.3, 1.43, 0.067, 0.134]]) box('torso', 'accent', s * x, (y0 + y1) / 2, z, 0.011, y1 - y0, 0.014); // zip
      slab('torso', 'top_dark', [[s * 0.1, 1.42, 0.126], [s * 0.19, 1.47, 0.092], [s * 0.196, 1.445, 0.1], [s * 0.106, 1.394, 0.134]], 0.024);
      slab('torso', 'accent', [[s * 0.1, 1.12, 0.14], [s * 0.145, 1.2, 0.127], [s * 0.152, 1.195, 0.127], [s * 0.107, 1.115, 0.14]], 0.02); // slanted pocket
    });
    arms('shirt', [0.081, 0.069, 0.064, 0.044], 0.925, { cuff: 'top_dark', hk: 1.1 });
    head({ w: 0.97, jaw: 1, lips: 0.95, brow: 1.2, nose: 1.2 });
    cap(0.005, { nape: 1.74, hairline: 1.9, w: 0.96 });
    body('hair', 'hair', [[1.9, 0.107, 0.124, 0, -0.004], [1.94, 0.112, 0.128, 0, -0.006], [1.997, 0.118, 0.133, 0, -0.006], [2.01, 0.112, 0.127, 0, -0.006]], 12, 0.6);
    mask(0.98);
  },

  // 6. Blonde bob with a fringe; denim jacket, collar up, over a yellow tee, boots
  6() {
    hips(0.092, 0.148, 0.11);
    legs([0.095, 0.07, 0.067, 0.056], { boot: true });
    trunk('shirt', [0.14, 0.166, 0.182], [0.096, 0.106], { bust: 0.03 });
    const coat = [[0.99, 0.188, 0.136, 0.085], [1.1, 0.186, 0.135, 0.08], [1.2, 0.188, 0.14, 0.076, 0.006], [1.32, 0.196, 0.15, 0.078, 0.012], [1.43, 0.218, 0.132, 0.078, 0.002], [1.525, 0.238, 0.104, 0.07, -0.01], [1.565, 0.206, 0.086, 0.062, -0.014], [1.6, 0.11, 0.076, 0.052, -0.014]], on = surface(coat.map((q) => shellRing(q, 0.022)));
    shell('torso', 'top', coat, 0.022);
    // back: yoke, two seams and a sunset patch
    tape('torso', 'top_dark', on, [[0.19, 1.44], [0.1, 1.425], [0, 1.4], [-0.1, 1.425], [-0.19, 1.44]], 0.012);
    both((s) => tape('torso', 'top_dark', on, [[s * 0.135, 1.42], [s * 0.118, 1.2], [s * 0.09, 1.0]], 0.01));
    const sun = (y) => Math.sqrt(Math.max(0, 0.11 ** 2 - (y - 1.265) ** 2));
    for (const [a, b, m] of [[1.29, 1.374, 'shirt'], [1.247, 1.277, 'shirt'], [1.215, 1.235, 'accent'], [1.188, 1.202, 'accent'], [1.163, 1.172, 'accent']]) print('torso', m, on, [[a, a + (b - a) * 0.5, a + (b - a) * 0.85, b].map((y) => [sun(y), y]).concat([b, a + (b - a) * 0.85, a + (b - a) * 0.5, a].map((y) => [-sun(y), y]))], -1, 0.005);
    shell('torso', 'top_dark', [[0.965, 0.174, 0.128, 0.088], [1.005, 0.178, 0.132, 0.086]], 0.02);
    shell('torso', 'top_dark', [[1.57, 0.104, 0.088, 0.052, -0.012], [1.63, 0.094, 0.094, 0.064, -0.016], [1.672, 0.112, 0.106, 0.084, -0.02]], 0.014, 9, 1); // collar up
    both((s) => {
      slab('torso', 'top_dark', [[s * 0.09, 1.385, 0.136], [s * 0.158, 1.385, 0.108], [s * 0.158, 1.35, 0.114], [s * 0.124, 1.335, 0.132], [s * 0.09, 1.35, 0.144]], 0.024); // pocket flap
      box('torso', 'metal', s * 0.124, 1.352, 0.14, 0.014, 0.014, 0.012);
      for (const [y, z] of [[1.06, 0.122], [1.16, 0.126], [1.26, 0.134]]) box('torso', 'metal', s * 0.092, y, z + 0.003, 0.015, 0.015, 0.012);
    });
    arms('top', [0.077, 0.063, 0.058, 0.042], 0.975, { cuff: 'top_dark', hk: 1.03, inset: 0.025 });
    head({ w: 0.95, jaw: 0.88, lips: 1.1, brow: 0.7, nose: 0.85, eyes: 1.6 });
    // the bob swings in at the jaw
    shell('hair', 'hair', [[1.66, 0.102, 0.1, 0.085, -0.012], [1.69, 0.128, 0.128, 0.102, -0.01], [1.76, 0.138, 0.142, 0.106, -0.01], [1.84, 0.134, 0.144, 0.1, -0.008], [1.9, 0.126, 0.14, 0.09, -0.006]], 0.034, 12, 0.9);
    body('hair', 'hair', [[1.893, 0.129, 0.143, 0, -0.006], [1.94, 0.118, 0.132, 0, -0.006], [1.995, 0.09, 0.1, 0, -0.012], [2.025, 0.044, 0.05, 0, -0.014]], 12, 0.9);
    loft('hair', 'hair', [[1.866, 0.134], [1.885, 0.142], [1.925, 0.134]].map(([y, z]) => [[-0.092, y, z - 0.05], [-0.06, y - 0.004, z - 0.012], [0.02, y, z], [0.08, y + 0.012, z - 0.02], [0.096, y + 0.014, z - 0.05], [0, y, z - 0.06]])); // fringe, swept to one side
    mask(0.97);
  },
};
CREW[params.model]();

/** Posture, given to the finished body so everything on the clothes moves with it: a hollow back, a fuller chest and
 * shoulder blades, a nipped waist, thighs forward and calves back. Nothing moves at the joints, the belt or the neck. */
const NIP = { 1: 0.03, 2: 0.08, 3: 0, 4: 0.04, 5: 0.02, 6: 0.07 }[params.model];
const bump = (y, mid, half) => (Math.abs(y - mid) < half ? Math.cos(((y - mid) / half) * Math.PI / 2) ** 2 : 0);
const posture = {
  torso: (x, y, z) => [x * (1 - NIP * bump(y, 1.12, 0.17)), y, z * (1 + 0.06 * bump(y, 1.38, 0.17)) + (params.model === 3 ? 0 : 0.012 * bump(y, 1.12, 0.17)) - 0.008 * bump(y, 1.42, 0.13)],
  thigh: (x, y, z) => [x, y, z + 0.006 * bump(y, 0.65, 0.19)],
  shin: (x, y, z) => [x, y, z - 0.015 * bump(y, 0.29, 0.14)],
};
for (const [g, obs] of Object.entries(groups)) {
  const f = posture[g.split('_')[0]];
  if (f) for (const o of obs) for (const v of o.data.vertices) { const [x, y, z] = f(v.co[0], v.co[2], -v.co[1]); v.co = V(x, y, z); }
}

/** Heads are drawn a little large, so the faces read from the chase camera */
const HEAD = 1.13;
const out = [];
for (const o of Object.values(groups).flat().filter((x) => !open.has(x))) {
  for (const x of D.objects) x.select_set(x === o);
  C.view_layer.objects.active = o;
  bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' });
  bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
}
for (const [g, obs] of Object.entries(groups)) {
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  if (obs.length > 1) bpy.ops.object.join();
  const o = obs[0], p = V(...J[g]);
  o.name = g;
  const k = ['head', 'hair', 'mask'].includes(g) ? HEAD : 1;
  for (const v of o.data.vertices) v.co = [0, 1, 2].map((i) => (v.co[i] - p[i]) * k);
  o.location = p;
  o.data.shade_flat();
  out.push(g);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { out, warnings: res.warnings, bytes: res.bytes };

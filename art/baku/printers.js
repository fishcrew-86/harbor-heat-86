// Money printer models (#294). Rebuild one (kind: small, medium or huge) from the repo root:
//   ba --session printers script --params '{"kind":"medium","out":"<abs path>/src/assets/models/printer_medium.glb"}' art/baku/printers.js
// Coordinates are the GAME's: x right, y up, z towards the player, in metres. The moving parts are separate objects with
// their origin on the axle; printerMeshes.ts spins them by name: roller_* and idler_* (reversed) about x, wheel_* about z.
// The cash pile, the fed sheet and the status lamp are drawn by the game, so leave room for them.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { cream: 0xded5bb, beige: 0xcbbf9f, brown: 0x6a4a33, dark: 0x24262b, steel: 0x8b939c, bill: 0x5f9c68, ink: 0x2e5a3a, band: 0xf0e6b4, red: 0xb83227, yellow: 0xe0b021, blue: 0x6f94a3, paper: 0xe9efdc };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const b = m.node_tree.nodes.get('Principled BSDF');
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
  b.inputs.get('Base Color').default_value = rgb; b.inputs.get('Roughness').default_value = n === 'steel' ? 0.35 : 0.7;
  m.diffuse_color = rgb; mats[n] = m;
}
const groups = {}, pivots = { body: [0, 0, 0] };
let count = 0;
function mesh(group, mat, verts, faces, bevel = 0, segs = 1) {
  const name = `p${count++}`;
  const me = D.meshes.new(name);
  me.from_pydata(verts.map((v) => V(...v)), [], faces);
  me.update();
  const ob = D.objects.new(name, me);
  me.materials.append(mats[mat]);
  C.scene.collection.objects.link(ob);
  if (bevel) { const b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'; b.angle_limit = 0.6; }
  (groups[group] ??= []).push(ob);
  return ob;
}
/** An open sheet: turns every face away from the point `inside`, since Blender can't tell which side of it is out */
const sheets = new Set();
function sheet(group, mat, verts, faces, inside) {
  const sub = (a, b) => a.map((c, i) => c - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const out = faces.map((f) => {
    const [a, b, c] = f.map((i) => verts[i]), u = sub(b, a), w = sub(c, a);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return dot(n, sub(a, inside)) < 0 ? [...f].reverse() : f;
  });
  sheets.add(mesh(group, mat, verts, out));
}
const BOXF = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
function box(group, mat, w, h, d, x, y, z, bevel = 0, tilt = 0) {
  const c = Math.cos(tilt), s = Math.sin(tilt), v = [];
  for (const dz of [-1, 1]) for (const [dx, dy] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
    const b = dy * h / 2, e = dz * d / 2;
    v.push([x + dx * w / 2, y + b * c - e * s, z + b * s + e * c]);
  }
  return mesh(group, mat, v, BOXF, bevel);
}
/** Extrude a (z, y) outline along x from x0 to x1 */
function prism(group, mat, outline, x0, x1, bevel = 0, segs = 1) {
  const n = outline.length, v = [];
  for (const x of [x0, x1]) for (const [z, y] of outline) v.push([x, y, z]);
  const f = [[...Array(n).keys()], [...Array(n).keys()].map((i) => 2 * n - 1 - i)];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, i + n, j + n, j]); }
  return mesh(group, mat, v, f, bevel, segs);
}
/** Cylinder along x around (y, z) */
function cyl(group, mat, r, x0, x1, y, z, seg = 14, bevel = 0) {
  return prism(group, mat, [...Array(seg).keys()].map((i) => { const a = (i / seg) * Math.PI * 2; return [z + Math.cos(a) * r, y + Math.sin(a) * r]; }), x0, x1, bevel);
}
/** Upright cylinder */
function tin(group, mat, r, h, x, y, z, seg = 12, bevel = 0) {
  const v = [], ids = [...Array(seg).keys()];
  for (const yy of [y, y + h]) for (const i of ids) { const a = (i / seg) * Math.PI * 2; v.push([x + Math.cos(a) * r, yy, z + Math.sin(a) * r]); }
  const f = [ids, ids.map((i) => 2 * seg - 1 - i)];
  for (const i of ids) { const j = (i + 1) % seg; f.push([i, i + seg, j + seg, j]); }
  return mesh(group, mat, v, f, bevel);
}
/** Cylinder along z around (x, y) */
function cylZ(group, mat, r, z0, z1, x, y, seg = 16) {
  const v = [], ids = [...Array(seg).keys()];
  for (const z of [z0, z1]) for (const i of ids) { const a = (i / seg) * Math.PI * 2; v.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]); }
  const f = [ids, ids.map((i) => 2 * seg - 1 - i)];
  for (const i of ids) { const j = (i + 1) % seg; f.push([i, i + seg, j + seg, j]); }
  return mesh(group, mat, v, f);
}
function gear(group, mat, r, teeth, x0, x1, y, z) {
  const o = [];
  for (let i = 0; i < teeth; i++) for (const [k, rr] of [[0, 0.84], [0.22, 0.84], [0.34, 1], [0.66, 1], [0.78, 0.84]]) { const a = ((i + k) / teeth) * Math.PI * 2; o.push([z + Math.cos(a) * r * rr, y + Math.sin(a) * r * rr]); }
  prism(group, mat, o, x0, x1);
  cyl(group, 'dark', r * 0.3, x1, x1 + 0.008, y, z, 8);
}

/** One printed note standing on the plane z = front, w wide and h tall. Layers sit 3 mm apart so they can't flicker across the room. */
function note(x, y, front, w, h) {
  box('body', 'bill', w, h, 0.002, x, y, front);
  box('body', 'band', w * 0.88, h * 0.8, 0.001, x, y, front + 0.0035);
  box('body', 'bill', w * 0.84, h * 0.73, 0.001, x, y, front + 0.0065);
  sheet('body', 'ink', [...Array(10).keys()].map((i) => [x + Math.cos(i / 10 * 6.2832) * w * 0.13, y + Math.sin(i / 10 * 6.2832) * h * 0.3, front + 0.01]), [[...Array(10).keys()]], [x, y, front - 1]);
  for (const s of [-1, 1]) box('body', 'band', w * 0.107, h * 0.19, 0.001, x + s * w * 0.31, y + s * h * 0.19, front + 0.0095);
}
/** Open press bay: three geared cylinders with a web of uncut notes wrapped over the top and bottom ones */
function pressBay(id, { x0, x1, web: [w0, w1], yTop, yLow, z, r, cols, rows }) {
  const R = r + 0.002, yMid = (yTop + yLow) / 2, g = (yTop - yLow) / 4;
  for (const [k, y, rr, zz] of [[`roller_${id}_top`, yTop, r, z], [`idler_${id}`, yMid, r * 0.8, z - 0.04], [`roller_${id}_low`, yLow, r, z]]) {
    pivots[k] = [0, y, zz];
    cyl(k, 'steel', rr, w0 - 0.04, w1 + 0.04, y, zz, 16, 0.004);
    cyl(k, 'dark', rr * 0.45, x0, x1, y, zz, 8);
    gear(k, k.startsWith('idler') ? 'brown' : 'steel', k.startsWith('idler') ? g * 0.94 : g, k.startsWith('idler') ? 14 : 15, x0 + 0.02, x0 + 0.055, y, zz);
  }
  const v = [], f = [], arc = (yc, from, i) => { const a = from - (i / 6) * Math.PI / 2; return [yc + Math.sin(a) * R, z + Math.cos(a) * R]; };
  for (let i = 0; i <= 6; i++) { const [y, zz] = arc(yTop, Math.PI / 2, i); v.push([w0, y, zz], [w1, y, zz]); }
  for (let i = 0; i <= 6; i++) { const [y, zz] = arc(yLow, 0, i); v.push([w0, y, zz], [w1, y, zz]); }
  for (let i = 0; i < 13; i++) f.push([2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1]);
  sheet('body', 'band', v, f, [(w0 + w1) / 2, yMid, z]);
  const cw = (w1 - w0) / cols, rh = (yTop - yLow) / rows;
  for (let c = 0; c < cols; c++) for (let k = 0; k < rows; k++) note(w0 + cw * (c + 0.5), yLow + rh * (k + 0.5), z + R + 0.002, cw * 0.91, rh * 0.86);
}

/** Print drum: a cylinder wrapped in note plates that goes round as the machine runs */
function printDrum({ x0, x1, notes: [n0, n1], y, z, r, cols, rows }) {
  const g = 'roller_drum', cw = (n1 - n0) / cols, step = (Math.PI * 2) / rows;
  pivots[g] = [0, y, z];
  cyl(g, 'band', r, n0 - 0.008, n1 + 0.008, y, z, 18);
  for (const x of [n0 - 0.018, n1 + 0.006]) cyl(g, 'steel', r * 1.1, x, x + 0.012, y, z, 18);
  cyl(g, 'dark', r * 0.3, x0, x1, y, z, 8);
  const at = (a, rr) => [y + Math.sin(a) * rr, z + Math.cos(a) * rr];
  for (let k = 0; k < rows; k++) for (let c = 0; c < cols; c++) {
    const xm = n0 + cw * (c + 0.5), a = step * (k + 0.5), v = [], f = [];
    for (let i = 0; i <= 3; i++) for (const x of [-1, 1]) v.push([xm + x * cw * 0.46, ...at(a + step * 0.43 * (i / 1.5 - 1), r * 1.05)]);
    for (let i = 0; i < 3; i++) f.push([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]);
    sheet(g, 'bill', v, f, [xm, y, z]);
    const pv = [], pf = []; // oval portrait, sliced so it follows the curve
    for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; for (const x of [-1, 1]) pv.push([xm + x * Math.max(0.1, Math.sin(t)) * cw * 0.14, ...at(a - Math.cos(t) * step * 0.28, r * 1.1)]); }
    for (let i = 0; i < 8; i++) pf.push([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]);
    sheet(g, 'ink', pv, pf, [xm, y, z]);
  }
}

if (params.kind === 'medium') {
// ---- Chassis: two sculpted side cheeks with the machine slung between them
const cheek = [[-0.35, 0.05], [-0.35, 0.93], [-0.31, 0.995], [-0.07, 0.995], [0.02, 0.94], [0.075, 0.865], [0.29, 0.845], [0.325, 0.8], [0.325, 0.12], [0.27, 0.05]];
prism('body', 'cream', cheek, -0.45, -0.385, 0.012, 2);
prism('body', 'cream', cheek, 0.385, 0.45, 0.012, 2);
for (const x of [-0.4175, 0.4175]) prism('body', 'brown', [[-0.352, 0.74], [-0.352, 0.79], [0.327, 0.79], [0.327, 0.74]], x - 0.034, x + 0.034); // the decade's brown stripe
box('body', 'beige', 0.78, 0.76, 0.42, 0, 0.45, -0.12); // inner housing, 0.2 m behind the cheeks
box('body', 'dark', 0.78, 0.05, 0.6, 0, 0.065, -0.01); // floor pan
box('body', 'beige', 0.78, 0.07, 0.16, 0, 0.115, 0.22, 0.01); // sill
for (let i = 0; i < 9; i++) prism('body', i % 2 ? 'dark' : 'yellow', [[0.3, 0.09], [0.3, 0.14], [0.304, 0.14], [0.304, 0.09]], -0.39 + i * 0.0867, -0.39 + (i + 1) * 0.0867); // caution strip
for (const x of [-0.38, 0.38]) for (const z of [-0.27, 0.24]) tin('body', 'dark', 0.035, 0.05, x, 0, z, 8);

// ---- Hood: rounded cover, louvres, ink tins
prism('body', 'cream', [[-0.34, 0.8], [-0.34, 0.95], [-0.3, 0.985], [-0.19, 0.985], [-0.175, 0.97], [-0.175, 0.8]], -0.385, 0.385, 0.01, 2);
for (let i = 0; i < 5; i++) box('body', 'dark', 0.2, 0.008, 0.01, 0.0, 0.988, -0.29 + i * 0.02);
for (const [x, m] of [[-0.3, 'ink'], [-0.2, 'dark'], [0.2, 'ink']]) {
  tin('body', 'steel', 0.042, 0.075, x, 0.985, -0.25, 12, 0.004);
  tin('body', m, 0.0435, 0.034, x, 1.005, -0.25, 12); // ink label
  tin('body', m, 0.034, 0.01, x, 1.06, -0.25, 12);
}
// ---- Print drum in the open top, in plain sight from where the player stands
box('body', 'dark', 0.77, 0.02, 0.2, 0, 0.845, -0.08);
printDrum({ x0: -0.385, x1: 0.385, notes: [-0.25, 0.33], y: 0.955, z: -0.075, r: 0.085, cols: 3, rows: 5 });
gear('roller_drum', 'steel', 0.082, 15, -0.345, -0.31, 0.955, -0.075);
// ---- Delivery slot and tray
box('body', 'steel', 0.66, 0.012, 0.07, 0.06, 0.872, 0.045, 0.004, 0.35);
box('body', 'brown', 0.78, 0.03, 0.32, 0, 0.825, 0.14, 0.006); // counter
box('body', 'dark', 0.66, 0.014, 0.21, 0.06, 0.847, 0.19);
box('body', 'steel', 0.66, 0.045, 0.012, 0.06, 0.865, 0.298, 0.004);
for (const x of [-0.275, 0.395 - 0.0]) box('body', 'steel', 0.012, 0.045, 0.21, x, 0.865, 0.19, 0.004);
// ---- Console on the slope
box('body', 'dark', 0.095, 0.02, 0.2, -0.33, 0.87, 0.14, 0.006, 0.28);
for (let i = 0; i < 6; i++) box('body', i === 5 ? 'yellow' : 'cream', 0.024, 0.016, 0.022, -0.35 + (i % 2) * 0.04, 0.892 - Math.floor(i / 2) * 0.0095, 0.095 + Math.floor(i / 2) * 0.036, 0.003, 0.28);
tin('body', 'red', 0.02, 0.022, -0.33, 0.858, 0.215, 10, 0.004);
box('body', 'beige', 0.062, 0.03, 0.075, 0.4175, 1.0, -0.15, 0.006); // lamp foot, seated on the flat of the cheek

// ---- Press bay
box('body', 'dark', 0.77, 0.6, 0.01, 0, 0.47, 0.095);
pressBay('a', { x0: -0.385, x1: 0.385, web: [-0.26, 0.3], yTop: 0.68, yLow: 0.23, z: 0.215, r: 0.062, cols: 2, rows: 3 });
} else if (params.kind === 'small') {
// ---- Desktop press: 0.6 x 0.45 x 0.5 m. Cash tray in front (0, 0.022, 0.16), lamp on the right cheek
const cheek = [[-0.25, 0.015], [-0.25, 0.25], [-0.22, 0.285], [-0.08, 0.285], [0.02, 0.24], [0.075, 0.12], [0.075, 0.015]];
for (const s of [-1, 1]) {
  prism('body', 'cream', cheek, s > 0 ? 0.255 : -0.3, s > 0 ? 0.3 : -0.255, 0.008, 2);
  prism('body', 'brown', [[-0.252, 0.06], [-0.252, 0.09], [0.077, 0.09], [0.077, 0.06]], s * 0.2775 - 0.0238, s * 0.2775 + 0.0238);
  for (const z of [-0.2, 0.04]) tin('body', 'dark', 0.02, 0.02, s * 0.27, 0, z, 8);
}
box('body', 'beige', 0.52, 0.2, 0.16, 0, 0.12, -0.16);
box('body', 'dark', 0.52, 0.03, 0.3, 0, 0.03, -0.09);
prism('body', 'cream', [[-0.245, 0.21], [-0.245, 0.262], [-0.215, 0.28], [-0.085, 0.28], [-0.06, 0.265], [-0.06, 0.21]], -0.257, 0.257, 0.008, 2); // hood
for (let i = 0; i < 4; i++) box('body', 'dark', 0.12, 0.006, 0.01, 0.1, 0.282, -0.15 + i * 0.02);
printDrum({ x0: -0.257, x1: 0.257, notes: [-0.19, 0.212], y: 0.165, z: -0.005, r: 0.066, cols: 3, rows: 6 });
gear('roller_drum', 'steel', 0.062, 14, -0.248, -0.225, 0.165, -0.005);
pivots.idler_feed = [0, 0.062, 0.035];
gear('idler_feed', 'brown', 0.047, 11, -0.248, -0.225, 0.062, 0.035);
cyl('idler_feed', 'dark', 0.022, -0.22, 0.257, 0.062, 0.035, 10);
// blank stock in the feeder
box('body', 'steel', 0.46, 0.15, 0.008, 0, 0.35, -0.222, 0.003, -0.3);
box('body', 'paper', 0.4, 0.17, 0.014, 0, 0.362, -0.208, 0, -0.3);
for (const x of [-0.215, 0.215]) box('body', 'steel', 0.012, 0.13, 0.03, x, 0.34, -0.212, 0.003, -0.3);
// console and ink
box('body', 'dark', 0.11, 0.014, 0.07, -0.17, 0.286, -0.125, 0.004);
for (let i = 0; i < 6; i++) box('body', i === 5 ? 'red' : 'cream', 0.02, 0.012, 0.016, -0.2 + (i % 3) * 0.03, 0.297, -0.14 + Math.floor(i / 3) * 0.028, 0.002);
box('body', 'beige', 0.044, 0.02, 0.05, 0.2775, 0.288, -0.15, 0.004); // lamp foot
// output tray
box('body', 'dark', 0.5, 0.016, 0.18, 0, 0.012, 0.16);
box('body', 'steel', 0.5, 0.035, 0.01, 0, 0.026, 0.245, 0.003);
for (const x of [-0.25, 0.25]) box('body', 'steel', 0.01, 0.035, 0.17, x, 0.026, 0.163, 0.003);
} else {
// ---- Two-tower offset press: 2.2 x 1.5 x 1.1 m. Cash on the delivery table (0.78, 0.616, -0.05), lamp on the control post
box('body', 'dark', 2.2, 0.1, 0.9, 0, 0.05, -0.05);
prism('body', 'blue', [[-0.47, 0.1], [-0.47, 0.42], [-0.44, 0.45], [0.35, 0.45], [0.38, 0.42], [0.38, 0.1]], -1.07, 1.07, 0.012, 2); // bed
for (let i = 0; i < 14; i++) box('body', i % 2 ? 'dark' : 'yellow', 0.152, 0.055, 0.012, -0.988 + i * 0.152, 0.15, 0.386); // caution strip
for (const x of [0.35, 0.8]) { box('body', 'dark', 0.34, 0.16, 0.008, x, 0.3, 0.383); for (let i = 0; i < 4; i++) box('body', 'steel', 0.3, 0.012, 0.012, x, 0.25 + i * 0.034, 0.389); } // motor vents
const side = [[-0.47, 0.44], [-0.47, 1.3], [-0.42, 1.36], [0.2, 1.36], [0.34, 1.24], [0.38, 1.14], [0.38, 0.44]];
for (const [id, xc, inks] of [['a', -0.76, ['ink', 'ink', 'dark']], ['b', -0.06, ['ink', 'dark', 'red']]]) {
  for (const s of [-1, 1]) prism('body', 'blue', side, xc + s * 0.275 - 0.03, xc + s * 0.275 + 0.03, 0.014, 2);
  box('body', 'blue', 0.5, 0.9, 0.5, xc, 0.89, -0.2);
  box('body', 'dark', 0.49, 0.76, 0.01, xc, 0.83, 0.07);
  prism('body', 'cream', [[-0.46, 1.2], [-0.46, 1.33], [-0.43, 1.355], [0.19, 1.355], [0.33, 1.23], [0.36, 1.16], [0.33, 1.145]], xc - 0.246, xc + 0.246, 0.01, 2); // ink hood
  box('body', 'brown', 0.49, 0.03, 0.02, xc, 1.15, 0.345);
  inks.forEach((m, i) => { const x = xc - 0.15 + i * 0.15; tin('body', 'steel', 0.056, 0.12, x, 1.35, -0.2, 12, 0.005); tin('body', m, 0.058, 0.06, x, 1.378, -0.2, 12); tin('body', m, 0.046, 0.012, x, 1.47, -0.2, 12); });
  for (let i = 0; i < 4; i++) box('body', 'dark', 0.3, 0.008, 0.02, xc, 1.358, 0.0 + i * 0.04);
  pressBay(id, { x0: xc - 0.245, x1: xc + 0.245, web: [xc - 0.145, xc + 0.205], yTop: 1.02, yLow: 0.56, z: 0.24, r: 0.075, cols: 2, rows: 4 });
}
// flywheel on the bed between the towers
pivots.wheel_drive = [-0.41, 0.6, 0.46];
{ const v = [], f = [], n = 20, at = [-0.41, 0.6];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; for (const [r, z] of [[0.175, 0.435], [0.175, 0.485], [0.14, 0.485], [0.14, 0.435]]) v.push([at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, z]); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const j = (i + 1) % n, l = (k + 1) % 4; f.push([4 * i + k, 4 * j + k, 4 * j + l, 4 * i + l]); }
  mesh('wheel_drive', 'red', v, f);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI, c = Math.cos(a) * 0.145, s = Math.sin(a) * 0.145, p = -Math.sin(a) * 0.014, q = Math.cos(a) * 0.014;
    const w = []; for (const z of [0.45, 0.47]) w.push([at[0] - c + p, at[1] - s + q, z], [at[0] + c + p, at[1] + s + q, z], [at[0] + c - p, at[1] + s - q, z], [at[0] - c - p, at[1] - s - q, z]);
    mesh('wheel_drive', 'steel', w, BOXF); }
  cylZ('wheel_drive', 'steel', 0.035, 0.36, 0.5, at[0], at[1], 10); }
// delivery: outfeed ramp with a running sheet, then the cash table
prism('body', 'steel', [[-0.4, 0.57], [-0.4, 0.6], [0.3, 0.6], [0.3, 0.57]], 0.24, 1.08, 0.006);
for (const x of [0.3, 1.02]) for (const z of [-0.34, 0.24]) box('body', 'dark', 0.05, 0.14, 0.05, x, 0.51, z);
for (const z of [-0.4, 0.3]) box('body', 'steel', 0.84, 0.09, 0.022, 0.66, 0.63, z, 0.006);
box('body', 'steel', 0.022, 0.09, 0.7, 1.085, 0.63, -0.05, 0.006);
box('body', 'dark', 0.06, 0.16, 0.6, 0.25, 0.75, -0.05, 0.01); // delivery slot
for (const x of [0.32, 0.42]) box('body', 'dark', 0.03, 0.03, 0.6, x, 0.615, -0.05, 0.008);
// control post
box('body', 'dark', 0.06, 0.52, 0.06, 0.98, 0.68, 0.43);
box('body', 'dark', 0.16, 0.03, 0.12, 0.98, 0.45, 0.43, 0.006);
box('body', 'cream', 0.26, 0.2, 0.12, 0.96, 1.03, 0.43, 0.014);
box('body', 'dark', 0.2, 0.07, 0.008, 0.96, 1.07, 0.492);
for (const [x, m] of [[0.885, 'bill'], [0.935, 'cream'], [0.985, 'yellow'], [1.035, 'red']]) box('body', m, 0.034, 0.034, 0.02, x, 0.985, 0.495, 0.005);
for (let i = 0; i < 5; i++) box('body', 'bill', 0.022, 0.012 + i * 0.009, 0.004, 0.89 + i * 0.034, 1.05 + i * 0.0045, 0.498); // output gauge
}
// ---- Join: one object per moving part, origin on its axle
const dg = C.evaluated_depsgraph_get();
const out = [];
for (const o of Object.values(groups).flat()) {
  if (sheets.has(o)) continue;
  for (const x of D.objects) x.select_set(x === o);
  C.view_layer.objects.active = o;
  bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' });
  bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
}
for (const [g, obs] of Object.entries(groups)) {
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  bpy.ops.object.convert({ target: 'MESH' });
  if (obs.length > 1) bpy.ops.object.join();
  const o = obs[0], p = V(...pivots[g]);
  o.name = g;
  for (const v of o.data.vertices) v.co = [v.co[0] - p[0], v.co[1] - p[1], v.co[2] - p[2]];
  o.location = p;
  o.data.shade_flat();
  out.push(g);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { out, gltf: res.gltf, warnings: res.warnings, bytes: res.bytes };

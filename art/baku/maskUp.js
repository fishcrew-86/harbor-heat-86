// First-person mask-up models (#545): a gloved right hand (the game mirrors it for the left) and the balaclava it pulls on.
// Rebuild from the repo root:
//   ba --session mask script --params '{"out":"<abs path>/src/assets/models/maskUp.glb"}' art/baku/maskUp.js
// Coordinates are the GAME's, in metres. `hand`: wrist at the origin, fingers along +z curled round an edge, back of the
// hand up (+y), thumb on +x. `mask`: middle of the head at the origin, face towards +z, neck opening at the bottom.
// The game recolours `sleeve` to the player's jacket.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { glove: 0x565d6b, glove_light: 0x7d8696, sleeve: 0xc8b48c, mask: 0x2a3446, mask_light: 0x5a6a88, lining: 0x12161f };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1], bsdf = m.node_tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = rgb;
  bsdf.inputs.get('Roughness').default_value = 0.85;
  m.diffuse_color = rgb; mats[n] = m;
}
const groups = {};
const range = (n) => [...Array(n).keys()];
let count = 0;
function mesh(group, mat, verts, faces, smooth = false) {
  const name = `p${count++}`, me = D.meshes.new(name);
  me.from_pydata(verts.map((v) => V(...v)), [], faces); me.update();
  const ob = D.objects.new(name, me);
  for (const m of [mat].flat()) me.materials.append(mats[m]);
  C.scene.collection.objects.link(ob);
  ob['smooth'] = smooth ? 1 : 0;
  (groups[group] ??= []).push(ob);
  return ob;
}
function loft(group, mat, rings, smooth) {
  const n = rings[0].length, f = [range(n), range(n).map((i) => (rings.length - 1) * n + i)];
  for (let r = 0; r + 1 < rings.length; r++) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  return mesh(group, mat, rings.flat(), f, smooth);
}
const sq = (v, p) => Math.sign(v) * Math.abs(v) ** p;
/** Rounded slab along z: [z, half width, half height, x, y] */
const slab = (g, m, rows, seg = 14, p = 0.75) => loft(g, m, rows.map(([z, w, h, x = 0, y = 0]) => range(seg).map((i) => { const a = (i / seg) * Math.PI * 2; return [x + sq(Math.cos(a), p) * w, y + sq(Math.sin(a), p) * h, z]; })), true);
const sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), norm = (a) => { const l = len(a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Tube through points, each with its radius: fingers and trims. `side` is roughly across the bend. */
function rope(g, m, pts, radii, { seg = 10, side = [1, 0, 0], closed = false } = {}) {
  const rings = pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + pts.length) % pts.length : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)];
    const t = norm(sub(b, a)), v = norm(cross(t, side)), u = cross(v, t), r = radii[i] ?? radii[0];
    return range(seg).map((k) => { const q = (k / seg) * Math.PI * 2; return p.map((c, d) => c + (u[d] * Math.cos(q) + v[d] * Math.sin(q)) * r); });
  });
  if (!closed) return loft(g, m, rings, true);
  const f = [];
  for (const r of range(rings.length)) for (const i of range(seg)) { const j = (i + 1) % seg, s = (r + 1) % rings.length; f.push([r * seg + i, r * seg + j, s * seg + j, s * seg + i]); }
  return mesh(g, m, rings.flat(), f, true);
}

// ---- Hand
slab('hand', 'sleeve', [[-0.46, 0.066, 0.062], [-0.3, 0.058, 0.054], [-0.12, 0.048, 0.044], [-0.035, 0.043, 0.038], [-0.034, 0.034, 0.03]], 14, 0.9);
slab('hand', 'sleeve', [[-0.058, 0.0475, 0.0425], [-0.05, 0.049, 0.044], [-0.036, 0.049, 0.044], [-0.028, 0.046, 0.041], [-0.027, 0.034, 0.03]], 14, 0.9);
slab('hand', 'glove_light', [[-0.036, 0.036, 0.031], [-0.03, 0.038, 0.033], [-0.012, 0.036, 0.029], [-0.008, 0.03, 0.022]], 14, 0.85);
slab('hand', 'glove', [[-0.03, 0.031, 0.026], [0, 0.031, 0.0225], [0.025, 0.038, 0.021, 0.002], [0.055, 0.044, 0.02, 0.001], [0.082, 0.0445, 0.0175], [0.098, 0.042, 0.013, 0, -0.002], [0.103, 0.034, 0.007, 0, -0.004]], 16, 0.72);
const FINGERS = [[-0.0335, 0.09, 0.82, 0.0094], [-0.0115, 0.096, 0.97, 0.0104], [0.011, 0.097, 1, 0.0107], [0.0325, 0.092, 0.92, 0.0104]];
for (const [x, z0, k, r] of FINGERS) {
  let y = -0.001, z = z0 - 0.014;
  const pts = [[x, y, z]], step = (d, deg) => { y -= Math.sin(deg * Math.PI / 180) * d * k; z += Math.cos(deg * Math.PI / 180) * d * k; pts.push([x * (1 - 0.0), y, z]); };
  step(0.016, 8); step(0.02, 24); step(0.014, 42); step(0.016, 66); step(0.01, 86); step(0.013, 106); step(0.006, 118); step(0.004, 122);
  rope('hand', 'glove', pts, [r * 0.9, r * 1.06, r, r * 1.05, r * 0.96, r * 1.0, r * 0.93, r * 0.72, r * 0.3]);
  // padded knuckle
  rope('hand', 'glove_light', [[x, 0.0085, z0 - 0.016], [x, 0.0105, z0 - 0.009], [x, 0.0095, z0 + 0.003], [x, 0.0055, z0 + 0.011]], [0.003, 0.0072, 0.0068, 0.0025], { seg: 8 });
}
rope('hand', 'glove', [[0.026, -0.006, 0.006], [0.041, -0.011, 0.026], [0.053, -0.019, 0.046], [0.056, -0.029, 0.064], [0.051, -0.039, 0.08], [0.044, -0.046, 0.091], [0.041, -0.048, 0.095]], [0.013, 0.0165, 0.0135, 0.0125, 0.0118, 0.009, 0.004], { side: [0, 1, 0] });

// ---- Balaclava
const N = 48;
const rows = [[-0.185, 0.094, 0.098, -0.006, 1], [-0.178, 0.096, 0.1, -0.006, 1], [-0.15, 0.09, 0.095, -0.006, 1], [-0.145, 0.083, 0.088, -0.006], [-0.118, 0.081, 0.088, -0.003], [-0.09, 0.087, 0.1, 0.004], [-0.06, 0.094, 0.11, 0.007], [-0.025, 0.1, 0.116, 0.007],
  [0.012, 0.103, 0.118, 0.004], [0.036, 0.104, 0.118, 0.001], [0.06, 0.103, 0.117, -0.001], [0.09, 0.098, 0.112, -0.004], [0.118, 0.085, 0.098, -0.007], [0.14, 0.064, 0.075, -0.009], [0.154, 0.038, 0.045, -0.01], [0.159, 0.01, 0.012, -0.01]];
const at = (r, i) => {
  const [y, rx, rz, cz, rib] = rows[r], a = (i / N) * Math.PI * 2; // 0 is the face (+z)
  const nose = Math.exp(-(((a > Math.PI ? a - 2 * Math.PI : a) / 0.16) ** 2)) * Math.exp(-(((y + 0.012) / 0.03) ** 2)) * 0.014;
  const k = rib && i % 2 ? 0.965 : 1;
  return [sq(Math.sin(a), 0.92) * rx * k, y, cz + sq(Math.cos(a), 0.92) * rz * k + nose];
};
const EYE = 7, E0 = 8, E1 = 10; // open between these rows, this many segments each side of the nose
const faces = [];
for (const r of range(rows.length - 1)) for (const i of range(N)) {
  const off = i < N / 2 ? i + 0.5 : i + 0.5 - N;
  if (r >= E0 && r < E1 && Math.abs(off) < EYE) continue;
  const j = (i + 1) % N;
  faces.push([r * N + i, r * N + j, (r + 1) * N + j, (r + 1) * N + i]);
}
faces.push(range(N).map((i) => (rows.length - 1) * N + i));
const skin = mesh('mask', ['mask', 'lining'], range(rows.length).flatMap((r) => range(N).map((i) => at(r, i))), faces, true);
const s = skin.modifiers.new('thick', 'SOLIDIFY'); s.thickness = 0.005; s.offset = -1; s.material_offset = 1; s.material_offset_rim = 0;
const edge = [];
for (let i = -EYE; i <= EYE; i++) edge.push(at(E0, (i + N) % N));
edge.push(at(E0 + 1, EYE));
for (let i = EYE; i >= -EYE; i--) edge.push(at(E1, (i + N) % N));
edge.push(at(E0 + 1, (N - EYE) % N));
rope('mask', 'mask_light', edge, [0.0042], { seg: 6, side: [0, 0, 1], closed: true });
rope('mask', 'mask_light', range(N).map((i) => { const p = at(2, i & ~1); return [p[0] * 1.012, -0.147, p[2] * 1.012]; }).filter((_, i) => i % 2 === 0), [0.0032], { seg: 6, side: [0, 1, 0], closed: true });

const out = [];
for (const [g, obs] of Object.entries(groups)) {
  if (params.only && g !== params.only) continue; // to look at one part alone
  for (const o of obs) {
    for (const x of D.objects) x.select_set(x === o);
    C.view_layer.objects.active = o;
    if (o !== skin) { bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' }); bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' }); }
    bpy.ops.object.convert({ target: 'MESH' });
    o.data.shade_smooth();
  }
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  bpy.ops.object.join();
  obs[0].name = g; out.push(g);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { out, warnings: res.warnings, bytes: res.bytes };

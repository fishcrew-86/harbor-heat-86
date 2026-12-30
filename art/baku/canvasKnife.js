// The craft knife for cutting canvases out of their frames (#859). With it, the gloved right hand made to fit round it.
// Rebuild from the repo root:
//   ba --session knife script --params '{"out":"<abs path>/src/assets/models/canvasKnife.glb"}' art/baku/canvasKnife.js
// Game coordinates, in metres: the tip of the blade at the origin, the handle along +y, the cutting edge towards +x.
// `fist` closes round that handle and may turn about it: wrist towards +x, back of the hand +z. `forearm` has the wrist at
// its origin and the elbow along +z. The game recolours `sleeve` to the player's jacket.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { grip: [0x23262d, 0.8, 0], brass: [0xc4923f, 0.4, 0.3], steel: [0xe6ebf0, 0.35, 0.15], tape: [0xb3342b, 0.85, 0],
  glove: [0x565d6b, 0.85, 0], glove_light: [0x7d8696, 0.85, 0], sleeve: [0xc8b48c, 0.85, 0] };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, [h, rough, metal]] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1], bsdf = m.node_tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = rgb; bsdf.inputs.get('Roughness').default_value = rough; bsdf.inputs.get('Metallic').default_value = metal;
  m.diffuse_color = rgb; mats[n] = m;
}
const range = (n) => [...Array(n).keys()], groups = { knife: [], fist: [], forearm: [] };
let group = 'knife', count = 0;
function mesh(mat, verts, faces) {
  const me = D.meshes.new(`p${count++}`); me.from_pydata(verts.map((v) => V(...v)), [], faces); me.update();
  const ob = D.objects.new(me.name, me); me.materials.append(mats[mat]); C.scene.collection.objects.link(ob); groups[group].push(ob);
}
/** Rounds along y: [height, radius] */
function turned(mat, rows, seg = 12) {
  const v = rows.flatMap(([y, r]) => range(seg).map((i) => { const a = (i / seg) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; }));
  const f = [range(seg), range(seg).map((i) => (rows.length - 1) * seg + i)];
  for (const r of range(rows.length - 1)) for (const i of range(seg)) { const j = (i + 1) % seg; f.push([r * seg + i, r * seg + j, (r + 1) * seg + j, (r + 1) * seg + i]); }
  mesh(mat, v, f);
}
// blade: thick along its back, nothing at the edge
const T = 0.0011;
mesh('steel', [[0, 0, 0], [-0.006, 0.013, -T], [-0.006, 0.013, T], [-0.006, 0.046, -T], [-0.006, 0.046, T], [0.007, 0.046, -T], [0.007, 0.046, T], [0.0085, 0.02, 0]],
  [[0, 1, 2], [1, 3, 4, 2], [0, 7, 5, 3, 1], [0, 2, 4, 6, 7], [7, 6, 5], [3, 5, 6, 4]]);
turned('brass', [[0.038, 0.0072], [0.041, 0.0092], [0.056, 0.0092], [0.059, 0.008]]);
for (const i of range(3)) turned('brass', [[0.043 + i * 0.0045, 0.0098], [0.0452 + i * 0.0045, 0.0098]]);
turned('grip', [[0.058, 0.0078], [0.066, 0.0092], [0.1, 0.0098], [0.15, 0.0088], [0.198, 0.0098], [0.204, 0.0074]]);
turned('tape', [[0.108, 0.0104], [0.128, 0.01]]);

// ---- the hand, laid out flat: [towards the fingertips, towards the thumb, towards the back of the hand]. The handle runs
// across the palm at an angle and leaves between the thumb and first finger
const TURN = (48 * Math.PI) / 180, [sn, cs] = [Math.sin(TURN), Math.cos(TURN)], HOLD = 0.116;
const place = ([a, b, z]) => [-sn * a + cs * b, HOLD - cs * a - sn * b, z];
const under = (b) => (b * cs) / sn; // how far forward the handle is under a finger at b
const sub = (a, b) => a.map((v, i) => v - b[i]), norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sq = (v, p) => Math.sign(v) * Math.abs(v) ** p;
function loft(mat, rings) {
  const n = rings[0].length, f = [range(n), range(n).map((i) => (rings.length - 1) * n + i)];
  for (const r of range(rings.length - 1)) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  mesh(mat, rings.flat(), f);
}
/** A tube through points given flat, each with its radius, curved between them so a finger bends rather than folds */
function rope(mat, flat, radii, side = [0, 1, 0], seg = 12) {
  const at = (i) => flat[Math.max(0, Math.min(flat.length - 1, i))], pts = [], rs = [];
  for (const i of range(flat.length - 1)) for (const t of i === flat.length - 2 ? [0, 0.33, 0.67, 1] : [0, 0.33, 0.67]) {
    pts.push(at(i).map((_, d) => { const [p, q, u, v] = [at(i - 1)[d], at(i)[d], at(i + 1)[d], at(i + 2)[d]]; return 0.5 * (2 * q + (u - p) * t + (2 * p - 5 * q + 4 * u - v) * t * t + (3 * q - p - 3 * u + v) * t ** 3); }));
    rs.push(radii[i] + (radii[i + 1] - radii[i]) * t);
  }
  loft(mat, pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), v = norm(cross(t, side)), u = cross(v, t);
    return range(seg).map((k) => { const q = (k / seg) * Math.PI * 2; return place(p.map((c, d) => c + (u[d] * Math.cos(q) + v[d] * Math.sin(q)) * rs[i])); });
  }));
}
/** The palm: [along, half width, half thickness, height, how far the knuckles slant] */
const palm = (mat, rows, seg = 18) => loft(mat, rows.map(([a, w, h, z, slant]) => range(seg).map((i) => {
  const q = (i / seg) * Math.PI * 2, b = sq(Math.cos(q), 0.75) * w;
  return place([a + slant * b, b, z + sq(Math.sin(q), 0.75) * h]);
})));
group = 'fist';
palm('glove', [[-0.1, 0.026, 0.021, 0.02, 0], [-0.088, 0.03, 0.022, 0.021, 0], [-0.066, 0.036, 0.0215, 0.022, 0], [-0.04, 0.042, 0.0185, 0.0245, 0.12], [-0.014, 0.0445, 0.0155, 0.0262, 0.35], [0.004, 0.0445, 0.0125, 0.0262, 0.5], [0.014, 0.041, 0.008, 0.0255, 0.52]]);
palm('glove_light', [[-0.108, 0.029, 0.0245, 0.0195, 0], [-0.104, 0.0325, 0.0265, 0.0195, 0], [-0.088, 0.034, 0.0265, 0.0205, 0], [-0.084, 0.03, 0.022, 0.021, 0]]);
for (const [b, r, k] of [[0.0335, 0.0106, 1.03], [0.0113, 0.0109, 1.06], [-0.0112, 0.0106, 1.02], [-0.0328, 0.0094, 0.95]]) {
  const a = under(b), root = 0.52 * b + 0.002, d = (0.0099 + r) / sn; // d: just touching the handle, measured along the finger
  const reach = Math.max(a + d * k, root + 0.016);
  rope('glove', [[root - 0.012, b, 0.0245], [root + 0.006, b, 0.0252], [(root + reach) / 2 + 0.006, b, 0.0205], [reach + 0.001, b, 0.007], [a + d * 0.93, b, -0.0085], [a + d * 0.45, b, -0.0188], [a - d * 0.16, b, -0.0204], [a - d * 0.56, b, -0.0172]],
    [r * 0.95, r * 1.08, r * 1.02, r * 1.06, r, r * 0.98, r * 0.9, r * 0.5]);
  rope('glove_light', [[root - 0.007, b, 0.0325], [root + 0.002, b, 0.0345], [root + 0.011, b, 0.0325]], [0.003, 0.0068, 0.003], undefined, 8); // padded knuckle
}
// the thumb lies along the handle and presses on it just behind the brass
rope('glove', [[-0.064, 0.02, 0.016], [-0.044, 0.034, 0.008], [-0.02, 0.0455, -0.003], [0.004, 0.0515, -0.0125], [0.024, 0.051, -0.0185], [0.038, 0.0475, -0.0205], [0.045, 0.0455, -0.0195]], [0.014, 0.0165, 0.0138, 0.0124, 0.0118, 0.0098, 0.005], [0, 0, 1]);

group = 'forearm';
const tubeZ = (mat, rows, seg = 16) => loft(mat, rows.map(([z, w, h]) => range(seg).map((i) => { const q = (i / seg) * Math.PI * 2; return [sq(Math.cos(q), 0.9) * w, sq(Math.sin(q), 0.9) * h, z]; })));
tubeZ('glove_light', [[-0.016, 0.014, 0.011], [-0.008, 0.021, 0.017], [0.006, 0.0255, 0.021], [0.03, 0.033, 0.029]]);
tubeZ('sleeve', [[0.016, 0.034, 0.03], [0.017, 0.043, 0.038], [0.026, 0.0455, 0.0405], [0.04, 0.0455, 0.0405], [0.046, 0.043, 0.038], [0.12, 0.049, 0.045], [0.3, 0.06, 0.056], [0.46, 0.068, 0.064]]);

const out = [];
for (const [name, obs] of Object.entries(groups)) {
  for (const o of obs) {
    for (const x of D.objects) x.select_set(x === o);
    C.view_layer.objects.active = o;
    bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' }); bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
    if (name !== 'knife') o.data.shade_smooth();
  }
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  bpy.ops.object.join();
  obs[0].name = name; out.push(name);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { warnings: res.warnings, bytes: res.bytes };

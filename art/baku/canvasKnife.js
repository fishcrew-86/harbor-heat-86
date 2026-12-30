// The craft knife for cutting canvases out of their frames (#859). The gloved hand that holds it is maskUp.glb's.
// Rebuild from the repo root:
//   ba --session knife script --params '{"out":"<abs path>/src/assets/models/canvasKnife.glb"}' art/baku/canvasKnife.js
// Game coordinates, in metres: the tip of the blade at the origin, the handle along +y, the cutting edge towards +x.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { grip: [0x23262d, 0.8, 0], brass: [0xc4923f, 0.4, 0.3], steel: [0xe6ebf0, 0.35, 0.15], tape: [0xb3342b, 0.85, 0] };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, [h, rough, metal]] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1], bsdf = m.node_tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = rgb; bsdf.inputs.get('Roughness').default_value = rough; bsdf.inputs.get('Metallic').default_value = metal;
  m.diffuse_color = rgb; mats[n] = m;
}
const range = (n) => [...Array(n).keys()], obs = [];
function mesh(mat, verts, faces) {
  const me = D.meshes.new(`p${obs.length}`); me.from_pydata(verts.map((v) => V(...v)), [], faces); me.update();
  const ob = D.objects.new(me.name, me); me.materials.append(mats[mat]); C.scene.collection.objects.link(ob); obs.push(ob);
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
turned('grip', [[0.058, 0.0078], [0.066, 0.0092], [0.1, 0.0098], [0.15, 0.0086], [0.176, 0.0092], [0.18, 0.0066]]);
turned('tape', [[0.108, 0.0104], [0.128, 0.01]]);
for (const o of obs) {
  for (const x of D.objects) x.select_set(x === o);
  C.view_layer.objects.active = o;
  bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' }); bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
}
for (const x of D.objects) x.select_set(obs.includes(x));
C.view_layer.objects.active = obs[0];
bpy.ops.object.join();
obs[0].name = 'knife';
const res = await ba.asset.export({ path: params.out, objects: ['knife'], export_animations: false });
return { warnings: res.warnings, bytes: res.bytes };

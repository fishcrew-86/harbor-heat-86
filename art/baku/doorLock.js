// The lock you pick (#885): a pin tumbler lock cut open along its side, a tension wrench and a pick. One lock for every door
// and till; lockPickView.ts sets as many chambers in a row as the lock has pins.
// Rebuild from the repo root:
//   ba --session lock script --params '{"out":"<abs path>/src/assets/models/doorLock.glb"}' art/baku/doorLock.js
// Game coordinates, in units of a chamber: the keyway runs along +x from the face at x = 0, up is +y, the cut side faces +z.
// The shear line is y = 0: pins above it are in the housing, below it in the plug. A chamber is 1 wide, centred on its origin.
//   face, chamber, cap     the housing: its front plate, one slice for each pin, and the back
//   plug_face, plug        the part that turns, about the x axis through y = -0.85
//   driver, key_pin        origins at the end where they meet; a key pin is 0.62 long
//   spring                 1 long, up from its origin, to be squashed along y
//   pick                   the tip at the origin, its shaft along -x; wrench: in the keyway's foot at x = 0, its arm hanging down
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y];
const PAL = { chrome: [0xc9d2dc, 0.28, 0.55], housing: [0x707b8b, 0.5, 0.35], cut: [0x4a5361, 0.75, 0.1], bore: [0x1b2028, 0.95, 0],
  brass: [0xd9a23c, 0.38, 0.35], brass_cut: [0xa9762a, 0.7, 0.15], slot: [0x14100c, 1, 0], driver: [0x8fc0dc, 0.4, 0.25], pin: [0xe2552f, 0.42, 0.2],
  tip: [0xffc9a8, 0.4, 0.1], spring: [0xdfe6ec, 0.4, 0.4], steel: [0xe8edf2, 0.3, 0.35], grip: [0xb3342b, 0.8, 0] };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, [h, rough, metal]] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1], b = m.node_tree.nodes.get('Principled BSDF');
  b.inputs.get('Base Color').default_value = rgb; b.inputs.get('Roughness').default_value = rough; b.inputs.get('Metallic').default_value = metal;
  m.diffuse_color = rgb; mats[n] = m;
}
const range = (n) => [...Array(n).keys()], groups = {};
let group = '', count = 0;
function mesh(mat, verts, faces, smooth = false) {
  const me = D.meshes.new(`p${count++}`); me.from_pydata(verts.map((v) => V(...v)), [], faces); me.update();
  const ob = D.objects.new(me.name, me); me.materials.append(mats[mat]); C.scene.collection.objects.link(ob);
  (groups[group] ??= []).push([ob, smooth]);
}
const box = (mat, [x0, x1], [y0, y1], [z0, z1]) => mesh(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
  [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]);
/** Rounds along an axis, each [how far along, radius] */
function turned(mat, rows, axis, seg = 20, [cy, cz] = [0, 0]) {
  const v = rows.flatMap(([t, r]) => range(seg).map((i) => { const a = (i / seg) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; return axis === 'x' ? [t, cy + c, cz + s] : [c, t, s]; }));
  const f = [range(seg), range(seg).map((i) => (rows.length - 1) * seg + i)];
  for (const r of range(rows.length - 1)) for (const i of range(seg)) { const j = (i + 1) % seg; f.push([r * seg + i, r * seg + j, (r + 1) * seg + j, (r + 1) * seg + i]); }
  mesh(mat, v, f, true);
}
/** The back half of a round bar along x, cut flat at z = 0 */
function half(mat, [x0, x1], r, cy, seg = 16, r0 = 0) {
  const arc = (rad) => range(seg + 1).map((i) => { const a = Math.PI / 2 + (i / seg) * Math.PI; return [cy + Math.sin(a) * rad, Math.cos(a) * rad]; });
  const ring = r0 ? [...arc(r), ...arc(r0).reverse()] : arc(r), n = ring.length;
  mesh(mat, [x0, x1].flatMap((x) => ring.map(([y, z]) => [x, y, z])), [range(n), range(n).map((i) => n + i), ...range(n).map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])], false);
}
const PLUG_Y = -0.85, PLUG_R = 0.84, SHELL_R = 1.3, TOP = 2.35;

group = 'chamber';
half('housing', [-0.5, 0.5], SHELL_R, PLUG_Y, 16, PLUG_R + 0.02);
// the tower over the plug: a back wall with a rib between each pair of pins, so every pin stands in its own bore
box('housing', [-0.5, 0.5], [0.3, TOP], [-0.78, -0.4]);
box('bore', [-0.36, 0.36], [0.0, TOP - 0.16], [-0.4, -0.37]);
box('cut', [-0.5, -0.36], [0.02, TOP - 0.16], [-0.42, 0]); box('cut', [0.36, 0.5], [0.02, TOP - 0.16], [-0.42, 0]);
box('chrome', [-0.5, 0.5], [TOP - 0.16, TOP], [-0.78, 0]);
// the shear line, where the housing ends and the plug begins
box('chrome', [-0.5, -0.36], [-0.005, 0.05], [-0.03, 0.012]); box('chrome', [0.36, 0.5], [-0.005, 0.05], [-0.03, 0.012]);

group = 'plug';
half('brass', [-0.5, 0.5], PLUG_R, PLUG_Y, 16);
box('bore', [-0.36, 0.36], [-0.62, -0.02], [-0.1, 0.012]);
box('brass_cut', [-0.5, -0.36], [-0.62, -0.02], [-0.02, 0.035]); box('brass_cut', [0.36, 0.5], [-0.62, -0.02], [-0.02, 0.035]);
box('slot', [-0.5, 0.5], [-1.52, -0.62], [-0.1, 0.014]);
box('brass_cut', [-0.5, 0.5], [-1.63, -1.52], [-0.02, 0.035]);

group = 'face';
turned('chrome', [[-0.32, 1.2], [-0.26, 1.36], [-0.1, 1.42], [0, 1.42]], 'x', 40, [PLUG_Y, 0]);
turned('housing', [[-0.36, 1.1], [-0.32, 1.12]], 'x', 32, [PLUG_Y, 0]);
group = 'plug_face';
turned('brass', [[-0.42, 0.8], [-0.36, 0.86], [-0.3, 0.86]], 'x', 32, [PLUG_Y, 0]);
box('slot', [-0.435, -0.41], [-1.52, -0.4], [-0.09, 0.09]);
box('slot', [-0.434, -0.41], [-1.52, -1.32], [-0.2, 0.09]);

group = 'cap';
box('housing', [0, 0.35], [0.02, TOP], [-0.78, 0]);
half('housing', [0, 0.35], SHELL_R, PLUG_Y, 16);

const R = 0.29;
group = 'driver';
turned('driver', [[0, R - 0.03], [0.03, R], [0.91, R], [0.95, R - 0.04]], 'y');
group = 'key_pin';
turned('pin', [[-0.5, R], [-0.03, R], [0, R - 0.03]], 'y');
turned('tip', [[-0.62, 0.07], [-0.5, R - 0.005]], 'y');

group = 'spring';
{ const turns = 5, n = turns * 14, seg = 6, r = 0.2, w = 0.032, v = [], f = [];
  for (const i of range(n + 1)) { const a = (i / 14) * Math.PI * 2, y = i / n; for (const k of range(seg)) { const q = (k / seg) * Math.PI * 2, d = r + Math.cos(q) * w; v.push([Math.cos(a) * d, y + Math.sin(q) * w, Math.sin(a) * d]); } }
  for (const i of range(n)) for (const k of range(seg)) { const l = (k + 1) % seg; f.push([i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k]); }
  mesh('spring', v, f, true); }

/** A flat bar through [x, y, half height] points, z thick */
function strip(mat, pts, d) {
  const n = pts.length, ring = [...pts.map(([x, y, h]) => [x, y + h]), ...[...pts].reverse().map(([x, y, h]) => [x, y - h])];
  const f = [];
  for (const i of range(n - 1)) { const a = i, b = i + 1, c = 2 * n - 2 - i, e = 2 * n - 1 - i; f.push([a, b, c, e], [2 * n + e, 2 * n + c, 2 * n + b, 2 * n + a]); }
  for (const i of range(2 * n)) { const j = (i + 1) % (2 * n); f.push([i, 2 * n + i, 2 * n + j, j]); }
  mesh(mat, [-d, d].flatMap((z) => ring.map(([x, y]) => [x, y, z])), f);
}
group = 'pick';
strip('steel', [[0.2, -0.13, 0.03], [0.08, -0.06, 0.06], [-0.02, -0.07, 0.07], [-0.2, -0.19, 0.06], [-0.4, -0.22, 0.05], [-5.6, -0.22, 0.06], [-5.9, -0.22, 0.16], [-6.3, -0.22, 0.2]], 0.045);
strip('grip', [[-6.0, -0.22, 0.24], [-6.2, -0.22, 0.3], [-8.6, -0.22, 0.26], [-8.9, -0.22, 0.18]], 0.11);
group = 'wrench';
strip('steel', [[1.2, 0, 0.07], [-0.95, 0, 0.07]], 0.05);
box('steel', [-1.09, -0.95], [-3.6, 0.07], [-0.05, 0.05]);

const out = [];
for (const [name, parts] of Object.entries(groups)) {
  for (const [o, smooth] of parts) {
    for (const x of D.objects) x.select_set(x === o);
    C.view_layer.objects.active = o;
    bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' }); bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
    if (smooth) bpy.ops.object.shade_smooth_by_angle({ angle: 0.7 });
  }
  const obs = parts.map(([o]) => o);
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  if (obs.length > 1) bpy.ops.object.join();
  obs[0].name = name; out.push(name);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { warnings: res.warnings, bytes: res.bytes };

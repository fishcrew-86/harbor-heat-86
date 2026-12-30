// The outside of the Tideline Art Gallery, "the Overhang" (#858). Rebuild from the repo root:
//   ba --session gallery script --params '{"out":"<abs path>/gallery.glb"}' art/baku/gallery.js
// Game coordinates round the ground floor's middle: x east, y up, z south to the canal, metres. The straight rooms inside
// (src/game/data/artGallery.ts) are 42 x 16 on the ground, 44 x 22 at (3, 4) from y 5.6, and 24 x 34 at (-2, 8) from y 11.2,
// so every shell here has to stay outside those. Material names set the finish: glow_ is neon, glass_ is lit at night.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y], TAU = Math.PI * 2;
const PAL = { clay: 0xdd7f5e, clay_d: 0xc8694b, wall_: 0xe9d9be, ribbon_: 0xf6e7cd, floor_: 0xa8744c, soffit_: 0xe8d6ba, stone: 0x9c9083, cream: 0xf6e7cd, glass_: 0x46606a, glow_warm: 0xffb066, glow_sign: 0xfff0d6, art_ink: 0x2c2a33, art_clay: 0xb94a30, art_gold: 0xe0a13c, art_blue: 0x2f6d86 };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const b = m.node_tree.nodes.get('Principled BSDF'), rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
  b.inputs.get('Base Color').default_value = rgb; b.inputs.get('Roughness').default_value = 0.7;
  m.diffuse_color = rgb; mats[n] = m;
}
const parts = [];
let count = 0;
function raw(mat, verts, faces, keep = true) {
  const me = D.meshes.new(`p${count++}`);
  me.from_pydata(verts.map((v) => V(...v)), [], faces); me.update(); me.materials.append(mats[mat]);
  const ob = D.objects.new(me.name, me); C.scene.collection.objects.link(ob);
  if (keep) parts.push(ob);
  return ob;
}
const only = (o) => { for (const x of D.objects) x.select_set(x === o); C.view_layer.objects.active = o; };
function outward(o) {
  only(o); bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' });
  bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
  return o;
}
const loop = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** Turned about an upright axis: [height, radius] from the bottom */
function lathe(mat, x, y, z, prof, n = 32, sx = 1, sz = 1) {
  const v = [], f = [], R = prof.length;
  for (const [h, r] of prof) for (let i = 0; i < n; i++) v.push([x + Math.cos((i / n) * TAU) * Math.max(r, 0.01) * sx, y + h, z + Math.sin((i / n) * TAU) * Math.max(r, 0.01) * sz]);
  for (let r = 0; r < R - 1; r++) for (let i = 0; i < n; i++) f.push([r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i]);
  f.push(loop(n, (i) => i), loop(n, (i) => (R - 1) * n + i));
  return outward(raw(mat, v, f));
}
/** A round bar along points */
function tube(mat, pts, r, closed = false, n = 10) {
  const cu = D.curves.new(`c${count++}`, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.use_fill_caps = true;
  const sp = cu.splines.new('POLY'); sp.points.add(pts.length - 1); pts.forEach((q, i) => { const w = V(...q); sp.points[i].co = [w[0], w[1], w[2], 1]; }); sp.use_cyclic_u = closed;
  cu.materials.append(mats[mat]); const ob = D.objects.new(cu.name, cu); C.scene.collection.objects.link(ob); parts.push(ob); return ob;
}
const bez = (n, f) => loop(n + 1, (i) => f(i / n));

/* One idea: ribbed terracotta that swells and rises like a wave, with one ribbon of glass flowing through it. Two colours
   and a warm light; no other shapes. */
const F = 5.6, S = 11.2, R = 16.6;
const spow = (v, p) => Math.sign(v) * Math.abs(v) ** p;
const smooth = (a, b, v) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
/** How near angle t is to a (1 there, 0 at w away) */
const near = (t, a, w) => { const d = Math.abs(((t - a + Math.PI * 3) % TAU) - Math.PI); return 1 - smooth(0, w, d); };
/** An outline round a room as evenly spaced samples {x, z, nx, nz, t}. t is 0 at the south and turns through the east. Each
 *  quarter has its own reach and bluntness. `room` is what must stay inside it. */
function curve({ x, z, east, west, north, south, blunt, bow = blunt, room }, count) {
  const at = (t) => { const s = Math.sin(t), c = Math.cos(t), n = c > 0 ? bow : blunt; return [x + (s > 0 ? east : west) * spow(s, 2 / n), z + (c > 0 ? south : north) * spow(c, 2 / n)]; };
  const fine = loop(6001, (i) => at((i / 6000) * TAU)), len = [0];
  for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const total = len[6000]; let j = 0;
  const p = loop(count, (i) => { const want = (i / count) * total; while (len[j + 1] < want) j++; const q = (want - len[j]) / (len[j + 1] - len[j]); return [fine[j][0] + (fine[j + 1][0] - fine[j][0]) * q, fine[j][1] + (fine[j + 1][1] - fine[j][1]) * q]; });
  const pts = p.map(([px, pz], i) => { const a = p[(i + count - 2) % count], b = p[(i + 2) % count], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return { x: px, z: pz, nx: -dz / l, nz: dx / l, t: (Math.atan2(px - x, pz - z) + TAU) % TAU }; });
  if (pts[0].nz < 0) for (const q of pts) { q.nx *= -1; q.nz *= -1; }
  for (const cx of [room[0], room[1]]) for (const cz of [room[2], room[3]]) {
    const n = cz > z ? bow : blunt, v = (Math.abs(cx - x) / (cx > x ? east : west)) ** n + (Math.abs(cz - z) / (cz > z ? south : north)) ** n;
    if (v > 1) throw new Error('a floor corner pokes out at ' + cx + ', ' + cz + ': ' + v);
  }
  pts.total = total; return pts;
}
let works = 0;
const misfits = []; // canvases the glass is too narrow for
const PER = 4, REED = [0, 0.8, 1, 0.8]; // samples across one rib, and how proud each stands
/** A ribbed wall between two edges that may rise and fall; closed at the back. `push(q, h)` swells it. */
function ribs(mat, pts, lo, hi, push, depth = 0.34, rows = 5, thick = 0.4) {
  const n = pts.length, v = [], f = [];
  for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) { const q = pts[i], a = lo(q), y = a + (hi(q) - a) * (r / rows), k = push(q, y) + REED[i % PER] * depth; v.push([q.x + q.nx * k, y, q.z + q.nz * k]); }
  for (const e of [hi, lo]) for (let i = 0; i < n; i++) { const q = pts[i], y = e(q), k = push(q, y) - thick; v.push([q.x + q.nx * k, y, q.z + q.nz * k]); }
  const R2 = rows + 3;
  const shut = (i) => hi(pts[i]) - lo(pts[i]) < 0.12, valley = [];
  for (let r = 0; r < R2; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = (r + 1) % R2; if (shut(i) || shut(j)) continue; f.push([r * n + i, r * n + j, q * n + j, q * n + i]); valley.push(r < rows && (i % PER === 0 || i % PER === PER - 1) ? 1 : 0); }
  const ob = outward(raw(mat, v, f)); ob.data.materials.append(mats.clay_d); // the valleys are darker, so the ribs still read at night
  ob.data.polygons.foreach_set('material_index', valley); return ob;
}
/** A smooth band (glass) between two edges, one sample a rib; `skip` leaves holes for doors */
function band(mat, pts, lo, hi, push, skip = () => false, rows = 3) {
  const p = pts.filter((_, i) => i % 4 === 0), n = p.length, v = [], f = [];
  const ring = (y, k) => p.map((q) => { const h = y(q), d = push(q, h) + k; return [q.x + q.nx * d, h, q.z + q.nz * d]; });
  for (let r = 0; r <= rows; r++) v.push(...ring((q) => lo(q) + (hi(q) - lo(q)) * (r / rows), 0));
  // outer face only: from inside you look straight out through it
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (skip(p[i]) || skip(p[j])) continue; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  return raw(mat, v, f);
}
/** A flat floor, roof or soffit filling an outline */
function fill(mat, pts, y, push, thick) {
  const p = pts.filter((_, i) => i % 4 === 0), n = p.length, ids = loop(n, (i) => i);
  const ring = (h) => p.map((q) => { const k = push(q, h); return [q.x + q.nx * k, h, q.z + q.nz * k]; });
  return outward(raw(mat, [...ring(y), ...ring(y + thick)], [ids, ids.map((i) => i + n), ...ids.map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])]));
}
/** A coping along an edge: a smooth square bar that covers the rib ends. k0..k1 out from the wall, h0..h1 up from the edge */
function coping(mat, pts, y, push, k0, k1, h0, h1, skip = () => false, size = () => 1) {
  const p = pts.filter((_, i) => i % 4 === 0), n = p.length, v = [], f = [];
  for (const [k, h] of [[k0, h0], [k1, h0], [k1, h1], [k0, h1]]) for (const q of p) { const a = y(q), g = size(q), d = push(q, a) + (k < 0 ? k : -0.1 + (k + 0.1) * g); v.push([q.x + q.nx * d, a + h * g, q.z + q.nz * d]); }
  for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = (r + 1) % 4; if (skip(p[i]) || skip(p[j])) continue; f.push([r * n + i, r * n + j, q * n + j, q * n + i]); }
  return outward(raw(mat, v, f));
}
const trim = (mat, pts, y, push, r) => tube(mat, pts.filter((_, i) => i % 4 === 0).map((q) => { const h = y(q), k = push(q, h); return [q.x + q.nx * k, h, q.z + q.nz * k]; }), r, true, 6);
/** A doorway: a rounded cream arch standing proud of the shell and reaching back to the room's wall. `turn` faces it (0 = south) */
function portal(x, z, turn, w, h, deep, edge) {
  const line = (a, b) => { const q = a / 2, r = q * 0.8; return [[-q, 0], ...loop(9, (i) => { const u = Math.PI - (i / 8) * (Math.PI / 2); return [-q + r + Math.cos(u) * r, b - r + Math.sin(u) * r]; }), ...loop(9, (i) => { const u = Math.PI / 2 - (i / 8) * (Math.PI / 2); return [q - r + Math.cos(u) * r, b - r + Math.sin(u) * r]; }), [q, 0]]; };
  const inn = line(w, h), out = line(w + edge * 2, h + edge), n = inn.length, v = [], f = [], c = Math.cos(turn), s = Math.sin(turn);
  const put = (a, y, d) => [x + a * c + d * s, y, z - a * s + d * c];
  for (const [l, d] of [[inn, -deep], [out, -deep], [out, 0.35], [inn, 0.55]]) for (const [a, y] of l) v.push(put(a, y, d));
  for (let r = 0; r < 4; r++) for (let i = 0; i < n - 1; i++) { const q = (r + 1) % 4; f.push([r * n + i, r * n + i + 1, q * n + i + 1, q * n + i]); }
  f.push([0, n, 2 * n, 3 * n], [n - 1, 2 * n - 1, 3 * n - 1, 4 * n - 1]); outward(raw('cream', v, f));
  { const half = w / 2 + edge + 0.35, top = (a) => { let y = 0; for (let i = 0; i < n - 1; i++) { const [p, q] = [out[i], out[i + 1]]; if (a >= p[0] && a <= q[0] && q[0] > p[0]) y = Math.max(y, p[1] + ((q[1] - p[1]) * (a - p[0])) / (q[0] - p[0])); } return Math.max(0, y - 0.1); }, sv = [], sf = [], cols = Math.round((2 * half) / 0.235);
    for (let i = 0; i <= cols; i++) { const a = -half + (2 * half * i) / cols; const d = 0.08 + REED[i % PER] * 0.16; sv.push(put(a, top(a), d), put(a, 4.95, d)); }
    for (let i = 0; i < cols; i++) sf.push([i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1]); raw('clay', sv, sf); }
  tube('glow_warm', inn.map(([a, y]) => put(a * 0.985, y === 0 ? 0.05 : y - 0.05, 0.1)), 0.06, false, 6);
}
/** The lit room behind the glass: a pale wall set back, a sill and ceiling closing the gap, slim mullions, and a few very
 *  large canvases. `from` says where round the outline each canvas hangs, `size` how long it is. */
function show(pts, lo, hi, push, skip, art, deep = 1) {
  const n = pts.length, step = pts.total / n, back = (q, h) => push(q, h) - deep;
  band('wall_', pts, (q) => lo(q) - 0.35, (q) => hi(q) + 0.35, back, skip, 1);
  coping('cream', pts, lo, push, -deep - 0.05, 0.1, -0.12, -0.02, skip); coping('cream', pts, hi, push, -deep - 0.05, 0.1, 0.02, 0.12, skip);
  coping('glow_warm', pts, hi, push, -deep + 0.1, -deep + 0.2, -0.04, 0.02, (q) => skip(q) || hi(q) - lo(q) < 1.2);
  const spot = (i) => { const j = Math.floor(i), u = i - j, p = pts[((j % n) + n) % n], q = pts[(((j + 1) % n) + n) % n]; return { x: mix(p.x, q.x, u), z: mix(p.z, q.z, u), nx: mix(p.nx, q.nx, u), nz: mix(p.nz, q.nz, u), t: p.t }; };
  const strip = (mat, i0, i1, a, b, k, cols = Math.max(16, Math.round((i1 - i0) / 2))) => { const v = [], f = []; for (let c = 0; c <= cols; c++) { const u = c / cols, q = spot(i0 + (i1 - i0) * u); for (const y of [a(u), b(u)]) { const d = back(q, y) + k; v.push([q.x + q.nx * d, y, q.z + q.nz * d]); } } for (let c = 0; c < cols; c++) f.push([c * 2, c * 2 + 2, c * 2 + 3, c * 2 + 1]); raw(mat, v, f); };
  const every = Math.round(3.2 / step), hung = art.map(([x, z, size]) => [x, z, size / 2 + 0.25]);
  for (let a = 0; a + every / 2 < n; a += every) { const q = pts[a]; if (skip(q) || hi(q) - lo(q) < 1 || hung.some(([x, z, w]) => Math.hypot(q.x - x, q.z - z) < w + 0.5)) continue; tube('art_ink', loop(4, (i) => { const y = lo(q) + ((hi(q) - lo(q)) * i) / 3, d = push(q, y) + 0.04; return [q.x + q.nx * d, y, q.z + q.nz * d]; }), 0.045, false, 4); }
  strip('floor_', 0, n, (u) => lo(spot(u * n)) - 0.2, (u) => lo(spot(u * n)) + Math.min(0.3, (hi(spot(u * n)) - lo(spot(u * n)) - 1.2) * 0.3) * (skip(spot(u * n)) ? 0 : 1), 0.03, n / 4);
  art.forEach(([x, z, size, kind = 'tide', sculpture = 0], b) => {
    let m = 0; for (let i = 0; i < n; i++) if (Math.hypot(pts[i].x - x, pts[i].z - z) < Math.hypot(pts[m].x - x, pts[m].z - z)) m = i;
    const w = size / 2 / step, qs = [pts[(m + Math.round(w) + n) % n], pts[(m - Math.round(w) + n) % n], pts[m]], y0 = Math.max(...qs.map(lo)) + 0.4, y1 = Math.min(...qs.map(hi)) - 0.35, h = y1 - y0;
    if (h < 0.9) { misfits.push([x, z, h.toFixed(2)]); return; }
    const at = (u) => () => y0 + h * u, arc = (cx, r) => [m - w + 2 * w * cx - r / step, m - w + 2 * w * cx + r / step];
    const round = (mat, cx, cy, R0, k, a = 0, b = 1) => { const c0 = m - w + 2 * w * cx; strip(mat, c0 - R0 / step, c0 + R0 / step, (u) => cy - a * 0 - R0 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2)) * (a ? 0 : 1), (u) => cy + b * R0 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2)), k); };
    strip('art_ink', m - w - 0.07 / step, m + w + 0.07 / step, () => y0 - 0.07, () => y1 + 0.07, 0.06);
    const v = works++, sets = [['art_gold', 'cream', 'art_blue', 'art_clay'], ['art_ink', 'art_blue', 'cream', 'art_gold'], ['cream', 'art_clay', 'art_ink', 'art_gold'], ['art_blue', 'art_gold', 'art_clay', 'cream'], ['art_clay', 'art_ink', 'art_gold', 'cream']], [A, B, G, H] = sets[(v * 2 + (v >> 2)) % 5], left = v % 2;
    strip(A, m - w, m + w, at(0), at(1), 0.09);
    if (kind === 'tide') { // water and a sun
      const wave = (l, amp, ph, c) => (u) => y0 + h * (l + amp * Math.sin(u * c + ph));
      strip(B, m - w, m + w, at(0), wave(0.42, 0.13, v, 4 + v % 3), 0.12); strip(G, m - w, m + w, at(0), wave(0.22, 0.1, v + 2, 7 - v % 3), 0.15);
      round(H, left ? 0.3 : 0.68, y0 + h * 0.74, h * 0.17, 0.12);
    } else if (kind === 'portrait') { // a head and shoulders, each with its own hair
      const R0 = Math.min(size * 0.23, h * 0.24), o = left ? -0.06 : 0.06;
      round(B, 0.5, y0, Math.min(size * 0.46, h * 0.42), 0.12, 1); strip(G, m - R0 * 0.4 / step, m + R0 * 0.4 / step, at(0.3), at(0.6), 0.14); round(G, 0.5 + o, y0 + h * 0.64, R0, 0.15);
      if (v % 3 === 0) round(H, 0.5 + o, y0 + h * 0.7, R0 * 1.12, 0.17, 1); else if (v % 3 === 1) round(H, 0.5 + o * 2.4, y0 + h * 0.8, R0 * 0.7, 0.17); else strip(H, m - w * 0.75, m + w * 0.75, at(0.76), at(0.84), 0.17);
    } else if (kind === 'blocks') {
      const X = (a) => m + (left ? a : -a) * w, bar = (mat, a, b2, y2, y3) => strip(mat, Math.min(X(a), X(b2)), Math.max(X(a), X(b2)), at(y2), at(y3), 0.12);
      bar(B, -1, -0.15, 0.38, 1); bar(G, 0.05, 0.4, 0, 0.62); bar(H, 0.52, 1, 0.55, 1); bar(H, -1, -0.45, 0, 0.24);
    } else if (kind === 'rings') { // overlapping half moons
      round(B, 0.36, y0 + h * 0.5, h * 0.36, 0.12, 1); round(G, 0.64, y0 + h * 0.32, h * 0.26, 0.14); round(H, 0.36, y0 + h * 0.24, h * 0.13, 0.16);
    } else for (let i = 0; i < 5; i++) strip([B, G, H][(i + v) % 3], m - w * 0.86 + i * w * 0.36, m - w * 0.64 + i * w * 0.36, at(0.1), at([0.5, 0.9, 0.7, 0.85, 0.4][(i + v) % 5]), 0.12);
    if (sculpture) { // a small piece on a plinth, in front of the wall beside the canvas
      const q = spot(m + sculpture * (w + 1 / step)), base = lo(q) + 0.02, d = back(q, base + 1) + 0.5, px = q.x + q.nx * d, pz = q.z + q.nz * d, tall = Math.min(0.9, hi(q) - base - 1);
      if (tall > 0.4) { lathe('cream', px, base - 0.1, pz, [[0, 0.26], [0.85, 0.26]], 12); lathe('art_ink', px, base + 0.75, pz, loop(9, (i) => [(i / 8) * tall, 0.09 + 0.17 * Math.sin((i / 8) * Math.PI * (b % 2 ? 1 : 2)) ** 2]), 12); }
    }
  });
}
/** Letters standing on or against a curve, centred on the sample facing angle t */
function sign(mat, text, pts, t, y, size, push, gap = 0.16) {
  const n = pts.length, glyphs = [];
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') { width += size * 0.55; continue; }
    const cu = D.curves.new('g' + count++, 'FONT'); cu.body = ch; cu.size = size * 1.4; cu.extrude = 0.1; cu.offset = size * 0.03; cu.resolution_u = 4;
    const ob = D.objects.new(cu.name, cu); C.scene.collection.objects.link(ob); only(ob); bpy.ops.object.convert({ target: 'MESH' });
    const vs = Array.from(ob.data.vertices, (q) => [q.co[0], q.co[1], q.co[2]]), fs = Array.from(ob.data.polygons, (q) => Array.from(q.vertices));
    const x0 = Math.min(...vs.map((q) => q[0])), x1 = Math.max(...vs.map((q) => q[0]));
    glyphs.push({ vs, fs, x0, w: x1 - x0, at: width }); width += x1 - x0 + size * gap; D.objects.remove(ob);
  }
  width -= size * gap;
  let mid = 0; for (let i = 0; i < n; i++) if (near(pts[i].t, t, 1) > near(pts[mid].t, t, 1)) mid = i;
  const out = (i) => { const q = pts[((i % n) + n) % n], k = push(q, y + size / 2); return [q.x + q.nx * k, q.z + q.nz * k]; };
  /** The sample s metres along the letters' own line, which is longer than the wall's on a bend */
  const along = (s) => { let i = mid, d = 0; const way = Math.sign(s); while (d < Math.abs(s)) { const a = out(i), b = out(i + way); d += Math.hypot(b[0] - a[0], b[1] - a[1]); i += way; } return pts[((i % n) + n) % n]; };
  for (const g of glyphs) {
    const s = g.at + g.w / 2 - width / 2, q = along(s), k = push(q, y + size / 2), ux = q.nz, uz = -q.nx;
    raw(mat, g.vs.map(([a, b, d]) => { const o = a - g.x0 - g.w / 2; return [q.x + ux * o + q.nx * (k + d), y + b, q.z + uz * o + q.nz * (k + d)]; }), g.fs);
  }
}
const SO = 0, EA = Math.PI / 2, NO = Math.PI, WE = Math.PI * 1.5;
/** How much a door at (x, z) pulls the glass down to the floor here */
const door = (list) => (q) => list.reduce((m, [x, z, w]) => Math.max(m, 1 - smooth(w * 0.55, w * 0.55 + 2.4, Math.hypot(q.x - x, q.z - z))), 0);
const mix = (a, b, q) => a + (b - a) * q;

/* ground: glass set back in the shade of the wave, ribbed only at the corners where the vault and the stairs are */
const g = curve({ x: 0, z: 0, east: 22.35, west: 22.35, north: 8.9, south: 8.9, blunt: 9, room: [-21, 21, -8, 8] }, 132 * PER);
const doors = [[-7, -8.9, 5], [3.6, 8.9, 4], [22.6, -4, 4], [-22.6, 5.2, 4]];
const hole = (list) => (q) => list.some(([x, z, w]) => Math.hypot(q.x - x, q.z - z) < w / 2 + 0.25);
const gGap = hole(doors), gArch = hole(doors.map(([x, z, w]) => [x, z, w + 1.2]));
const solid = (q) => Math.max(near(q.t, EA, 0.75), near(q.t, WE, 0.5), smooth(6, 11, q.x) * (q.z < 0 ? 1 : 0)); // the vault and yard wing is closed
const gLo = (q) => mix(0.5, 2.78, solid(q)), gHi = (q) => mix(4.35, 2.82, solid(q));
const flat = () => 0;
// the shell stops square at each arch, which covers the ends
const open = (y0, y1) => [(q) => (gGap(q) ? 0 : y0(q)), (q) => (gGap(q) ? 0 : y1(q))];
ribs('clay', g, ...open(() => 0, gLo), flat, 0.16, 2); ribs('clay', g, ...open(gHi, () => F - 0.48), flat, 0.16, 3);
{ const up = (q) => (gGap(q) ? 4.6 : F - 0.6), top = () => F - 0.48; ribs('clay', g, up, top, () => 0.01, 0.16, 1); }
const gShut = (q) => gGap(q) || gHi(q) - gLo(q) < 0.3;
coping('cream', g, gLo, flat, -0.4, 0.3, -0.06, 0.1, gArch); coping('cream', g, gHi, flat, -0.4, 0.3, -0.1, 0.06, gArch);
show(g, gLo, gHi, () => -0.1, gShut, [[-19.4, -8.3, 2.6, 'tide'], [-16, -8.9, 2, 'portrait', -1], [-12.4, -8.9, 3, 'rings'], [-1.8, -8.9, 2.1, 'portrait'], [2.4, -8.9, 3.6, 'blocks', -1], [-15.4, 8.9, 3, 'blocks', 1], [-9.8, 8.9, 5, 'tide'], [-3.6, 8.9, 2.1, 'portrait', 1], [9, 8.9, 3.6, 'rings'], [13.6, 8.9, 3, 'bars']], 0.62);
band('glass_', g, gLo, gHi, () => -0.05, gShut, 1);
portal(-7, -8.9, Math.PI, 5, 4.2, 0.8, 0.45);
for (const [x, z, turn] of [[3.6, 8.9, 0], [22.6, -4, Math.PI / 2], [-22.6, 5.2, -Math.PI / 2]]) portal(x, z, turn, 4, 3.6, x > 9 || x < -9 ? 1.5 : 0.8, 0.4);

/* first floor: a long swell whose west end climbs into a crest that hides the stair tower */
const m = curve({ x: 3, z: 4, east: 25.4, west: 26, north: 14.1, south: 13.4, blunt: 6.4, bow: 4.8, room: [-19, 25, -7, 15] }, 170 * PER);
const crest = (q) => smooth(-6, -21, q.x) * smooth(15, 5, q.z);
const mTop = (q) => S + 1.25 + 0.55 * near(q.t, EA, 1.1) + 8.6 * crest(q);
const mOut = (q) => Math.max(smooth(23, 26, q.x), smooth(10, 14, q.z)); // where it hangs clear of the ground floor
const mLow = (q) => F - 0.42 - 0.65 * mOut(q);
const mIn = (q, h) => -1.2 * mOut(q) * (1 - smooth(mLow(q), F - 0.36, h)) + 0.55 * Math.sin(Math.min(1, Math.max(0, (h - F) / 7)) * Math.PI) + 0.17 + 0.17 * Math.sin(3 * q.t + h * 0.35);
const mDoor = door([[13, 17, 3.6]]);
const mEye = (q) => 0.28 + 1.55 * near(q.t, EA + 0.12, 1.25) + 1.45 * near(q.t, NO + 0.62, 0.6) + 0.7 * near(q.t, WE + 0.55, 0.5), mMid = (q) => F + 2.75 + 0.4 * Math.sin(2 * q.t + 0.6);
const mLo = (q) => mix(mMid(q) - mEye(q), F + 0.05, mDoor(q)), mHi = (q) => mix(mMid(q) + mEye(q), F + 3.2, mDoor(q)), mGap = (q) => mDoor(q) > 0.9;
fill('soffit_', m, F - 0.4, (q) => mIn(q, F - 0.4) - 0.2, 0.03);
ribs('clay', m, mLow, mLo, mIn); ribs('clay', m, mHi, mTop, mIn, 0.34, 8);
show(m, mLo, mHi, (q, h) => mIn(q, h) - 0.12, mGap, [[28, -2.6, 2.3, 'portrait', 1], [28, 3, 5.4, 'tide'], [28, 9.6, 3, 'rings', -1], [18, -10, 2.4, 'blocks'], [23, 16, 3.4, 'bars', 1], [-3, -10, 3.6, 'tide', 1], [-9, -10, 1.8, 'portrait']]);
band('glass_', m, mLo, mHi, (q, h) => mIn(q, h) - 0.05, mGap, 3);
coping('cream', m, mTop, mIn, -0.5, 0.48, -0.08, 0.26); coping('cream', m, mLo, mIn, -0.4, 0.45, -0.06, 0.12); coping('cream', m, mHi, mIn, -0.4, 0.45, -0.12, 0.06);
coping('cream', m, mLow, mIn, -0.5, 0.46, -0.1, 0.1); trim('glow_warm', m, (q) => mLow(q) - 0.14, (q) => mIn(q, mLow(q)) - 0.02, 0.06);

/* top floor: the wave itself, its bow lifted over the canal round one great window */
const c = curve({ x: -2, z: 8, east: 13.9, west: 13.9, north: 19.8, south: 22.8, blunt: 5, bow: 3.6, room: [-14, 10, -9, 25] }, 142 * PER);
const lift = (q) => smooth(13, 30, q.z), cOut = (q) => smooth(16.5, 21, q.z);
const cLow = (q) => S - 0.42 - 1.1 * cOut(q), cTop = (q) => R + 1.25 + 4.6 * lift(q) + 0.5 * near(q.t, NO, 0.7);
const cIn = (q, h) => { const u = (h - cLow(q)) / (cTop(q) - cLow(q)); return -2 * cOut(q) * (1 - smooth(cLow(q), S - 0.36, h)) + 0.7 * Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) + 0.9 * lift(q) * smooth(0.4, 1, u) + 0.15 + 0.15 * Math.sin(3 * q.t + h * 0.35 + 1); };
const cDoor = door([[-15.7, 4.6, 2], [11.7, 0, 3.6]]);
const cFade = (q) => (q.z > 2 ? 1 : smooth(-15, -9.5, q.x)); // it slips behind the crest here, so its lines thin out to nothing
const cEye = (q) => 0.28 * cFade(q) + 2.35 * near(q.t, SO, 1.6) + 1.25 * near(q.t, NO - 0.08, 0.72), cMid = (q) => S + 2.75 + 0.6 * near(q.t, SO, 0.9) + 0.3 * Math.sin(2 * q.t);
const cLo = (q) => mix(cMid(q) - cEye(q), S + 0.05, cDoor(q)), cHi = (q) => mix(cMid(q) + cEye(q), S + 3.2, cDoor(q)), cGap = (q) => cDoor(q) > 0.9;
fill('soffit_', c, S - 0.4, (q) => cIn(q, S - 0.4) - 0.2, 0.03);
ribs('clay', c, cLow, cLo, cIn); ribs('clay', c, cHi, cTop, cIn, 0.34, 7);
show(c, cLo, cHi, (q, h) => cIn(q, h) - 0.12, cGap, [[-2, 30.8, 6.4, 'tide', 1], [8.3, 28, 3, 'portrait', 1], [11.8, 20.5, 4.2, 'rings'], [-12.3, 28, 3.2, 'blocks', -1], [-15.8, 20.5, 4, 'bars'], [-2, -11.8, 4.4, 'rings', 1]]);
band('glass_', c, cLo, cHi, (q, h) => cIn(q, h) - 0.05, cGap, 5);
coping('cream', c, cTop, cIn, -0.5, 0.48, -0.08, 0.26, undefined, cFade); coping('cream', c, cLo, cIn, -0.4, 0.45, -0.06, 0.12, undefined, cFade); coping('cream', c, cHi, cIn, -0.4, 0.45, -0.12, 0.06, undefined, cFade);
coping('cream', c, cLow, cIn, -0.5, 0.46, -0.1, 0.1, undefined, cFade); coping('glow_warm', c, cLow, cIn, -0.08, 0.1, -0.2, -0.08, (q) => q.z < 2 && q.x < -9.5);

/* signs: the name on the bow, what it is on the street and the approach */
sign('glow_sign', 'TIDELINE', c, SO, S + 7.15, 1.75, (q, h) => cIn(q, h) + 0.45);
sign('glow_sign', 'ART GALLERY', m, Math.atan2(-10, -14.1) + TAU, F - 0.12, 0.95, (q, h) => mIn(q, h) + 0.42);
sign('glow_sign', 'ART GALLERY', m, 0.95, S - 0.55, 1.3, (q, h) => mIn(q, h) + 0.5);
sign('glow_sign', 'ART GALLERY', m, EA, S + 0.05, 1.15, (q, h) => mIn(q, h) + 0.45);

/* small round lights let into the ceilings over the quay */
for (const [y, spots] of [[F - 0.4, loop(9, (i) => [-17 + i * 4.2, i % 2 ? 10.6 : 13.2])], [S - 0.4, [[-10, 17.5], [-2, 17.5], [6, 17.5], [-7, 21], [3, 21], [-2, 25]]]]) for (const [x, z] of spots) lathe('glow_warm', x, y - 0.05, z, [[0, 0.24], [0.05, 0.28]], 14);
/* exhibition banners on the closed wing, by the street */
for (const [x, a, b, d] of [[11.6, 'art_blue', 'art_gold', 'cream'], [14.6, 'art_gold', 'art_clay', 'art_ink'], [17.6, 'cream', 'art_blue', 'art_clay']]) {
  const slab = (mat, x0, x1, y0, y1, k) => raw(mat, [[x0, y0, -9.12 - k], [x1, y0, -9.12 - k], [x1, y1, -9.12 - k], [x0, y1, -9.12 - k]], [[0, 1, 2, 3]].map((q) => q.reverse()));
  slab(a, x - 0.85, x + 0.85, 0.7, 4.6, 0.12); slab(d, x - 0.6, x + 0.6, 1, 1.12, 0.14); slab(d, x - 0.6, x + 0.2, 1.3, 1.42, 0.14);
  raw(b, loop(24, (i) => [x + Math.cos((i / 24) * TAU) * 0.6, 3.2 + Math.sin((i / 24) * TAU) * 0.6, -9.26]), [loop(24, (i) => 23 - i)]); raw(d, loop(13, (i) => [x + Math.cos((i / 12) * Math.PI) * 0.6, 3.2 - Math.sin((i / 12) * Math.PI) * 0.6, -9.28]), [loop(13, (i) => i)]);
  tube('cream', [[x - 0.95, 4.6, -9.24], [x + 0.95, 4.6, -9.24]], 0.05, false, 6);
}
/* the quay stands on a solid wall, not on air */
outward(raw('stone', [[-23.9, -3, 14], [16.9, -3, 14], [16.9, -3, 17.4], [-23.9, -3, 17.4], [-23.9, -0.33, 14], [16.9, -0.33, 14], [16.9, -0.33, 17.4], [-23.9, -0.33, 17.4]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]));
/* a blade sign that reads along the road */
{
  const word = 'GALLERY', x = -17.2, z0 = -12.3, y0 = 7.3, pitch = 1.06, tall = word.length * pitch + 0.5, zz = [z0, z0 + 1.7];
  const box = (mat, hx, a, b, c0, c1) => outward(raw(mat, [[x - hx, a, c0], [x + hx, a, c0], [x + hx, a, c1], [x - hx, a, c1], [x - hx, b, c0], [x + hx, b, c0], [x + hx, b, c1], [x - hx, b, c1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]));
  box('art_ink', 0.16, y0, y0 + tall, zz[0], zz[1]); box('cream', 0.22, y0 - 0.12, y0, zz[0] - 0.08, zz[1] + 1); box('cream', 0.22, y0 + tall, y0 + tall + 0.12, zz[0] - 0.08, zz[1] + 1);
  for (const side of [-1, 1]) [...word].forEach((ch, i) => {
    const cu = D.curves.new('b' + count++, 'FONT'); cu.body = ch; cu.size = 1.15; cu.extrude = 0.05; cu.offset = 0.02; cu.resolution_u = 4;
    const ob = D.objects.new(cu.name, cu); C.scene.collection.objects.link(ob); only(ob); bpy.ops.object.convert({ target: 'MESH' });
    const vs = Array.from(ob.data.vertices, (q) => [q.co[0], q.co[1], q.co[2]]), fs = Array.from(ob.data.polygons, (q) => Array.from(q.vertices)), mid = (Math.min(...vs.map((q) => q[0])) + Math.max(...vs.map((q) => q[0]))) / 2;
    D.objects.remove(ob); raw('glow_sign', vs.map(([a, b, d]) => [x + side * (0.2 + d), y0 + tall - 0.25 - (i + 1) * pitch + 0.13 + b, (zz[0] + zz[1]) / 2 - side * (a - mid)]), fs);
  });
}
/* the quay: columns that open into the soffits like stems, and one ribbon sculpture made of the same curve */
const stem = (x, z, y0, y1, r) => lathe('cream', x, y0, z, loop(15, (i) => { const u = i / 14; return [u * (y1 - y0), r * (0.62 + 0.25 * (1 - smooth(0, 0.2, u)) + 1.9 * smooth(0.55, 1, u) ** 1.6)]; }), 28);
stem(-11, 16, 0, S - 0.45, 0.62); stem(7, 16, 0, S - 0.45, 0.62);
/** A ribbon that twists once as it loops */
function ribbon(x, y, z, size, turn) {
  const n = 96, v = [], f = [], w = 0.62;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, tw = a * 0.5 + 0.5, rr = 1.65 + 0.35 * Math.cos(2 * a), px = Math.cos(a) * rr, py = Math.sin(a) * rr * 1.25;
    for (const [sw, st] of [[-w, -0.07], [w, -0.07], [w, 0.07], [-w, 0.07]]) { const rad = sw * Math.sin(tw) + st * Math.cos(tw), dep = (sw * Math.cos(tw) - st * Math.sin(tw)) * size, l = (px + Math.cos(a) * rad) * size; v.push([x + l * Math.cos(turn) + dep * Math.sin(turn), y + (py + Math.sin(a) * rad) * size, z - l * Math.sin(turn) + dep * Math.cos(turn)]); }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const j = (i + 1) % n, l = (k + 1) % 4, o = i === n - 1 ? 2 : 0; f.push([i * 4 + k, i * 4 + l, j * 4 + (l + o) % 4, j * 4 + (k + o) % 4]); }
  outward(raw('ribbon_', v, f));
}
ribbon(10.5, 2.95, 13, 0.85, 0.2); lathe('clay', 10.5, 0, 13, [[0, 1.5], [0.75, 1.3]], 28);
ribbon(20, S + 5.9, 10, 1.7, 0.7); lathe('clay', 20, S, 10, [[0, 2.2], [1.9, 1.7]], 32); // the big one, on the terrace over the canal corner
/* roof lights: long low shells that swell like the walls */
for (const [z, w] of [[8.4, 8.6], [11.6, 9], [16.4, 9], [19.4, 8.6], [22.4, 7.6]]) {
  const v = [], f = [], n = 24, k = 9;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) { const u = (i / n) * 2 - 1, h = 2.1 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 3)), a = (j / k) * Math.PI; v.push([-2 + u * w, R + Math.sin(a) * h, z - Math.cos(a) * 1.2]); }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i * (k + 1) + j; f.push([a, a + 1, a + k + 2, a + k + 1]); }
  f.push(loop(k + 1, (j) => j), loop(k + 1, (j) => n * (k + 1) + j)); outward(raw('cream', v, f));
}
/* ---------------- one object a material, soft curves and crisp edges ---------------- */
const byMat = {};
for (const o of parts) { only(o); bpy.ops.object.convert({ target: 'MESH' }); (byMat[o.data.materials[0].name] ??= []).push(o); }
const out = [];
let tris = 0;
for (const [n, obs] of Object.entries(byMat)) {
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  if (obs.length > 1) bpy.ops.object.join();
  const o = obs[0]; o.name = n; only(o); o.data.shade_smooth();
  const e = o.modifiers.new('edges', 'EDGE_SPLIT'); e.split_angle = 0.7; bpy.ops.object.modifier_apply({ modifier: 'edges' });
  for (const p of o.data.polygons) tris += p.loop_total - 2;
  out.push(n);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { misfits, out, tris, bytes: res.bytes, warnings: res.warnings };

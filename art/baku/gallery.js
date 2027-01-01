// The outside of the Tideline Art Gallery, "the Overhang" (#858). Rebuild from the repo root:
//   ba --session gallery script --params '{"out":"<abs path>/src/assets/models/gallery.glb"}' art/baku/gallery.js
// Game coordinates round the ground floor's middle: x east, y up, z south to the canal, metres. The straight rooms inside
// (src/game/data/artGallery.ts) are 42 x 16 on the ground, 44 x 22 at (3, 4) from y 5.6, and 24 x 34 at (-2, 8) from y 11.2,
// so every shell here has to stay outside those. Each material is one object;
// src/game/render/galleryShell.ts says how each is drawn.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (x, y, z) => [x, -z, y], TAU = Math.PI * 2;
const PAL = { lime: 0xf3e2c6, soffit_: 0xa97a50, base: 0xb9a688, bronze: 0x5b4532, sign_: 0x6b5138, glass_: 0x1f3038, lamp_: 0xffd9a0 };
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

/* After the Guggenheim: one smooth form in one warm stone, bands that widen as they rise, a clear lobby in the shade below
   and one big window over the water. Nothing else on the outside, and the art stays inside. */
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
  const hold = (v, a, b) => Math.min(b, Math.max(a, v));
  for (const q of pts) q.gap = Math.hypot(q.x - hold(q.x, room[0], room[1]), q.z - hold(q.z, room[2], room[3])); // out from the straight room
  pts.total = total; pts.room = room; return pts;
}
const PER = 4;
/** A smooth band (glass) between two edges, every other sample; `skip` leaves holes for doors */
function band(mat, pts, lo, hi, push, skip = () => false, rows = 3) {
  const p = pts.filter((_, i) => i % 2 === 0), n = p.length, v = [], f = [];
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
/** Letters standing on or against a curve, centred on the sample facing angle t */
function sign(mat, text, pts, t, y, size, push, gap = 0.16) {
  const n = pts.length, glyphs = [];
  let width = 0, last = ' ';
  for (const ch of text) {
    if (/RY|RT|AR|GA|TA|LY/.test(last + ch)) width -= size * (last === 'R' && ch === 'Y' ? 0.26 : 0.12); // open-sided pairs sit closer
    last = ch;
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
  const along = (s) => { let i = mid, d = 0; const way = Math.sign(s); while (d < Math.abs(s)) { const a = out(i), b = out(i + way); const l = Math.hypot(b[0] - a[0], b[1] - a[1]), need = Math.abs(s) - d; if (l >= need) { const p = pts[((i % n) + n) % n], q = pts[(((i + way) % n) + n) % n], u = need / l; return { x: mix(p.x, q.x, u), z: mix(p.z, q.z, u), nx: mix(p.nx, q.nx, u), nz: mix(p.nz, q.nz, u), t: p.t }; } d += l; i += way; } return pts[((i % n) + n) % n]; };
  for (const g of glyphs) {
    const s = g.at + g.w / 2 - width / 2, q = along(s), k = push(q, y + size / 2), ux = q.nz, uz = -q.nx;
    raw(mat, g.vs.map(([a, b, d]) => { const o = a - g.x0 - g.w / 2; return [q.x + ux * o + q.nx * (k + d), y + b, q.z + uz * o + q.nz * (k + d)]; }), g.fs);
  }
}
const SO = 0, EA = Math.PI / 2, NO = Math.PI, WE = Math.PI * 1.5;
/** How much a door at (x, z) pulls the glass down to the floor here */
const door = (list) => (q) => list.reduce((m, [x, z, w]) => Math.max(m, 1 - smooth(w * 0.55, w * 0.55 + 2.4, Math.hypot(q.x - x, q.z - z))), 0);
const mix = (a, b, q) => a + (b - a) * q;


/** One closed limestone band: smooth, soft at its lower edge, leaning out as it rises. `lean` is how far it stands out at
 *  the bottom and the top. */
const leaning = (lo, hi, k0, k1) => (q, y) => { const a = lo(q), u = Math.min(1, Math.max(0, (y - a) / Math.max(0.2, hi(q) - a))), d = Math.min(1, Math.max(0, (y - a) / 0.7)); return k0 + (k1 - k0) * u - 0.45 * (1 - Math.sqrt(1 - (1 - d) ** 2)); };
function wall(pts, lo, hi, push, thick = 0.5, mat = 'lime') {
  const p = pts.filter((_, i) => i % 2 === 0), n = p.length, v = [], f = [], hs = [0, 0.02, 0.05, 0.1, 0.17, 0.28, 0.5, 0.75, 1];
  const ring = (y, k) => { for (const q of p) { const h = y(q), d = push(q, h) + k; v.push([q.x + q.nx * d, h, q.z + q.nz * d]); } };
  for (const u of hs) ring((q) => lo(q) + (hi(q) - lo(q)) * u, 0);
  ring(hi, -thick); ring((q) => lo(q), -thick);
  const R2 = hs.length + 2;
  for (let r = 0; r < R2; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = (r + 1) % R2; if (hi(p[i]) - lo(p[i]) < 0.05 || hi(p[j]) - lo(p[j]) < 0.05) continue; f.push([r * n + i, r * n + j, q * n + j, q * n + i]); }
  return outward(raw(mat, v, f));
}
/** A flat ledge or ceiling between two distances from an outline */
function ledge(mat, pts, y, k0, k1, thick, skip = () => false) {
  const p = pts.filter((_, i) => i % 2 === 0), n = p.length, v = [], f = [];
  for (const [k, h] of [[k0, 0], [k1, 0], [k1, thick], [k0, thick]]) for (const q of p) { const a = y(q), d = (typeof k === 'function' ? k(q) : k); v.push([q.x + q.nx * d, a + h, q.z + q.nz * d]); }
  for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = (r + 1) % 4; if (skip(p[i]) || skip(p[j])) continue; f.push([r * n + i, r * n + j, q * n + j, q * n + i]); }
  return outward(raw(mat, v, f));
}
/** A sheet filling the space between an outline and a rectangle: facing up (a parapet's top) or down (a ceiling). `edge` is
 *  its height at the rectangle, where that differs. */
function apron(mat, pts, y, push, [x0, x1, z0, z1], up, skip = () => false, face = 0, edge) {
  const p = pts.filter((_, i) => i % 2 === 0), n = p.length, v = [], f = [], hold = (a, lo, hi) => Math.min(hi, Math.max(lo, a));
  for (const q of p) { const k = push(q), a = [q.x + q.nx * k, q.z + q.nz * k], b = [hold(a[0], x0, x1), hold(a[1], z0, z1)]; const h = typeof y === 'function' ? y(q) : y, e = edge ? edge(q) : h; v.push([a[0], h, a[1]], [b[0], e, b[1]], [b[0], e - face, b[1]]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (skip(p[i]) || skip(p[j])) continue; if (Math.hypot(v[i * 3][0] - v[i * 3 + 1][0], v[i * 3][2] - v[i * 3 + 1][2]) + Math.hypot(v[j * 3][0] - v[j * 3 + 1][0], v[j * 3][2] - v[j * 3 + 1][2]) > 0.02) f.push(up ? [i * 3, j * 3, j * 3 + 1, i * 3 + 1] : [i * 3, i * 3 + 1, j * 3 + 1, j * 3]); if (face) f.push([i * 3 + 1, j * 3 + 1, j * 3 + 2, i * 3 + 2]); }
  const ob = raw(mat, v, f), polys = ob.data.polygons;
  // t turns from the south through the east, so check which way the sheet came out
  const flat = Array.from(polys).find((q) => Math.abs(q.normal[2]) > 0.9);
  if (flat && (flat.normal[2] > 0) !== up) ob.data.flip_normals();
  return ob;
}
/** A window in the gap between two bands: clear glass and slim bronze bars. You see in and out through it.
 *  `low` and `high` are how far down and up the straight room's own windows reach; there is no floor where it is `open`. */
function glaze(pts, lo, hi, k, bars, skip = () => false, [low, high] = [lo(pts[0]), hi(pts[0])], open = () => false) {
  const n = pts.length, every = Math.round(bars / (pts.total / n)), out = () => k, inner = (q) => -Math.min(1 - k, Math.max(0.08 - k, q.gap - 0.05));
  band('glass_', pts, (q) => lo(q) - 0.05, (q) => hi(q) + 0.05, out, skip, 1);
  ledge('lime', pts, (q) => lo(q) - 0.14, inner, k + 0.02, 0.1, skip); ledge('lamp_', pts, (q) => hi(q) + 0.02, inner, k + 0.02, 0.08, skip);
  // on to the straight room's wall, or from its windows you would look down to the street and up to the sky between the two
  apron('lime', pts, (q) => lo(q) - 0.04, inner, pts.room, true, (q) => skip(q) || open(q), 0, (q) => Math.min(lo(q), low) - 0.05); apron('lime', pts, (q) => hi(q) + 0.02, inner, pts.room, false, skip, 0, (q) => Math.max(hi(q), high) + 0.03);
  for (let a = 0; a + every / 2 < n; a += every) { const q = pts[a]; if (skip(q) || hi(q) - lo(q) < 0.8) continue; tube('bronze', [lo(q) - 0.05, hi(q) + 0.05].map((y) => [q.x + q.nx * (k + 0.03), y, q.z + q.nz * (k + 0.03)]), 0.05, false, 4); }
}
/** A plain bronze door frame standing in the glass */
function frame(x, z, turn, w, h, deep, base = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), bar = (x0, x1, y0, y1) => { const v = []; for (const [y, d] of [[y0, -deep], [y0, 0.12], [y1, 0.12], [y1, -deep]]) for (const a of [x0, x1]) v.push([x + a * c + d * s, y + base, z - a * s + d * c]); outward(raw('bronze', v, [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6], [6, 7, 1, 0], [0, 2, 4, 6], [1, 3, 5, 7]])); };
  const jamb = base ? 0.45 : 0.12;
  bar(-w / 2 - jamb, -w / 2, 0, h); bar(w / 2, w / 2 + jamb, 0, h); bar(-w / 2 - jamb, w / 2 + jamb, h, h + 0.14);
}

/* ground: a clear lobby set back in the shade, closed in plain stone where the vault, the yard and the stairs are */
const g = curve({ x: 0, z: 0, east: 22.35, west: 22.35, north: 8.9, south: 8.9, blunt: 9, room: [-21, 21, -8, 8] }, 132 * PER);
const doors = [[-7, -8.9, 3.8], [3.6, 8.9, 3.8], [22.35, -4, 3.8], [-22.35, 5.2, 3.8]];
const gGap = (q) => doors.some(([x, z, w]) => Math.hypot(q.x - x, q.z - z) < w / 2 + 0.1);
const stone = (q) => q.x > 5.2 && q.z < 6.5 || q.x < -14.6 && q.z > -2.6 || q.x > 19;
const deepStone = (q) => q.x > 5.8 && q.z < 5.9 || q.x < -15.2 && q.z > -2 || q.x > 19.6;
const gTop = () => F - 0.46;
wall(g, () => 0, (q) => (gGap(q) ? 0 : 0.36), () => 0.08, 0.3, 'base');
wall(g, (q) => (gGap(q) ? 3.4 : 0), (q) => (stone(q) ? gTop() : gGap(q) ? 3.4 : 0.35), () => 0, 0.4);
glaze(g, () => 0.4, () => F - 0.62, -0.12, 2.6, (q) => deepStone(q) || gGap(q));
glaze(g, () => 3.85, () => F - 0.62, -0.12, 1.9, (q) => stone(q) || !gGap(q));
{ // the canopy over the front door: a thin stone leaf, timber underneath
  const leaf = (grow, y0, y1, mat) => { const n = 48, v = [], ids = loop(n, (i) => i); for (const y of [y0, y1]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU; v.push([-7 + spow(Math.cos(a), 0.7) * (4.6 + grow), y, -9.3 + spow(Math.sin(a), 0.7) * (1.2 + grow)]); } outward(raw(mat, v, [ids, ids.map((i) => i + n), ...ids.map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])])); };
  leaf(0, 3.5, 3.72, 'lime'); leaf(-0.15, 3.46, 3.5, 'soffit_');
}
frame(-7, -8.9, Math.PI, 3.8, 3.26, 0.9); frame(3.6, 8.9, 0, 3.8, 3.26, 0.9); frame(22.35, -4, Math.PI / 2, 3.8, 3.26, 1.4); frame(-22.35, 5.2, -Math.PI / 2, 3.8, 3.26, 1.4);

/* first floor: two long bands with one line of glass between them, opening out at the canal corner */
const m = curve({ x: 3, z: 4, east: 25.4, west: 26, north: 14.1, south: 13.4, blunt: 6.4, bow: 4.6, room: [-19, 25, -7, 15] }, 170 * PER);
const mDoor = door([[13, 17, 3.2]]), mSkip = (q) => mDoor(q) > 0.9995;
const mWide = (q) => Math.max(near(q.t, 1.2, 0.75), near(q.t, 4.15, 0.95)), mBot = () => F - 0.45;
const mA = (q) => mix(F + 1.95 - 0.95 * mWide(q), F + 0.02, mDoor(q)), mB = (q) => mix(F + 2.45 + 0.85 * mWide(q), F + 3.1, mDoor(q)), inHall = (q) => (Math.abs(q.x + 2) / 14.2) ** (q.z > 8 ? 3 : 5) + (Math.abs(q.z - 8) / (q.z > 8 ? 23.8 : 19.8)) ** (q.z > 8 ? 3 : 5) < 0.96;
const mTop = (q) => (inHall(q) ? S - 0.42 : S + 1.2);
const mP = leaning(mBot, mA, 0, 0.3), mQ = leaning(mB, mTop, 0.45, 1.15);
wall(m, mBot, mA, mP); wall(m, mB, mTop, mQ);
glaze(m, mA, mB, -0.2, 3.2, mSkip, [F + 1, F + 3.3]); apron('soffit_', m, F - 0.41, () => -0.6, g.room, false);
apron('lime', m, S + 1.1, () => 0.8, m.room, true, inHall, 1.1);
frame(13, 17.3, 0, 3.6, 3, 2.2, F);

/* top floor: the great round hall, wider still, with its one big window over the water */
const c = curve({ x: -2, z: 8, east: 14.2, west: 14.2, north: 19.8, south: 23.8, blunt: 5, bow: 3, room: [-14, 10, -9, 25] }, 142 * PER);
const cDoor = door([[-16.2, 4.6, 1.8], [12.2, 0, 3.2]]), cSkip = (q) => cDoor(q) > 0.9995;
const cWide = (q) => near(q.t, SO, 1.05), cBot = () => S - 0.45;
const cA = (q) => mix(S + 1.95 - 1.15 * cWide(q), S + 0.02, cDoor(q)), cB = (q) => mix(S + 2.45 + 1.65 * cWide(q), S + 3.1, cDoor(q)), cTop = (q) => (q.x < -10 && Math.abs(q.z - 14) < 1.05 ? R - 0.02 : R + 1.3);
const slim = (q) => 1 - 0.75 * smooth(-7, -14.5, q.x), landing = (q) => q.x < -10 && Math.abs(q.z - 14) < 1.05;
const inDrum = (q) => ((q.x + 16.9) / 3) ** 2 + ((q.z + 0.6) / 4.8) ** 2 < 1;
/** Where the hall's front stands out past its straight wall, over the canal */
const overWater = (q) => q.z - q.nz > c.room[3];
const cP0 = leaning(cBot, cA, 0, 0.35), cQ0 = leaning(cB, cTop, 0.6, 1.9), cP = (q, y) => cP0(q, y) * slim(q), cQ = (q, y) => cQ0(q, y) * slim(q);
wall(c, cBot, (q) => (inDrum(q) ? cBot() : cA(q)), cP); wall(c, (q) => (inDrum(q) ? cTop(q) : cB(q)), cTop, cQ);
glaze(c, cA, cB, -0.2, 3.2, (q) => cSkip(q) || inDrum(q), [S + 0.8, S + 4.1], overWater);
{ // the underside stops at the hall's wall: between that and the big window you look straight down at the canal
  const p = c.filter((_, i) => i % 2 === 0), n = p.length, hold = (a, lo, hi) => Math.min(hi, Math.max(lo, a)), v = [], f = [];
  for (const q of p) { const x = q.x - q.nx * 0.6, z = Math.min(q.z - q.nz * 0.6, c.room[3]); v.push([x, S - 0.41, z], [hold(x, m.room[0], m.room[1]), S - 0.41, hold(z, m.room[2], m.room[3])]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i * 2, i * 2 + 1, j * 2 + 1, j * 2]); }
  const ob = raw('soffit_', v, f), flat = Array.from(ob.data.polygons).find((q) => Math.abs(q.normal[2]) > 0.9);
  if (flat && flat.normal[2] > 0) ob.data.flip_normals();
}
apron('lime', c, R + 1.1, (q) => 0.9 * slim(q), c.room, true, landing, 1.1);
frame(-16.35, 4.6, -Math.PI / 2, 2, 2.6, 2.3, S); frame(12.4, 0, Math.PI / 2, 3.6, 3, 2.3, S);

for (const [p, y, push, skip] of [[m, mTop, mQ, inHall], [c, cTop, cQ, (q) => landing(q) || inDrum(q)]]) ledge('bronze', p, y, (q) => push(q, y(q)) - 0.52, (q) => push(q, y(q)) + 0.04, 0.07, skip);

/* the stair tower: a plain rounded drum in the same stone, with one slot of glass and an arch where the stair comes out */
const w = curve({ x: -16.9, z: -0.7, east: 2.95, west: 3.1, north: 5.2, south: 4.2, blunt: 3.6, bow: 3.6, room: [-18.7, -14.9, -4.2, 2.8] }, 80 * PER);
const slot = (q) => q.nx < -0.9 && Math.abs(q.z + 0.7) < 0.8, arch = (q) => q.z > 2.2, flush = () => 0;
wall(w, () => S - 0.02, (q) => (slot(q) || arch(q) ? S - 0.02 : 19.4), flush, 0.3); wall(w, () => S + 3.3, (q) => (arch(q) ? 19.4 : S + 3.3), flush, 0.3);
wall(w, () => 19.38, () => 20.2, flush, 0.3); fill('lime', w, 19.5, () => -0.2, 0.1);
band('glass_', w, () => S, () => 19.4, () => -0.1, (q) => !slot(q), 1);

/* the roof stair climbs behind a solid stone balustrade */
{ const v = []; for (const x of [-19.02, -18.82]) for (const [z, y] of [[3.8, S], [13, R - 0.35], [15.1, R - 0.35], [15.1, R + 1.15], [13, R + 1.15], [3.8, S + 1.2]]) v.push([x, y, z]); outward(raw('lime', v, [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], ...loop(6, (i) => [i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i])])); }
{ // and against solid stone on the hall's side, which carries its landing
  const slab = (x0, x1, edge) => { const n = edge.length; outward(raw('lime', [x0, x1].flatMap((x) => edge.map(([z, y]) => [x, y, z])), [loop(n, (i) => i), loop(n, (i) => n + i), ...loop(n, (i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])])); };
  slab(-17.05, -15.95, [[6, S], [13, S], [13, R + 1.2], [6, S + 2.4]]); slab(-18.8, -15.95, [[13, S], [15.05, S], [15.05, R - 0.26], [13, R - 0.26]]);
}

/* one small sign to the street, one to the water */
sign('sign_', 'TIDELINE ART GALLERY', m, Math.atan2(-10, -14.1) + TAU, F - 0.12, 0.7, (q, h) => mP(q, h) + 0.12, 0.38);
sign('sign_', 'TIDELINE ART GALLERY', c, SO, S - 0.06, 0.7, (q, h) => cP(q, h) + 0.12, 0.34);

/* the quay: two plain round columns under the hall and one bronze */
for (const x of [-11, 7]) lathe('lime', x, 0, 16, [[0, 0.62], ...loop(12, (i) => { const u = i / 11; return [S - 2.4 + u * 1.98, 0.62 + 0.34 * u ** 2.4]; })], 28);
for (const [y, spots] of [[F - 0.42, loop(9, (i) => [-17 + i * 4.2, 12.4])], [S - 0.42, [[-10, 18.5], [-2, 19], [6, 18.5], [-7, 23], [3, 23]]]]) for (const [x, z] of spots) lathe('lamp_', x, y - 0.03, z, [[0, 0.16], [0.03, 0.19]], 14);
{ // a single smooth loop
  const n = 72, k = 14, v = [], f = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r = 0.36 + 0.2 * Math.cos(a - 0.9), cx = Math.cos(a) * 1.15, cy = Math.sin(a) * 1.4, dx = 0.35 * Math.sin(2 * a); for (let j = 0; j < k; j++) { const b = (j / k) * TAU; v.push([10.5 + cx + Math.cos(a) * Math.cos(b) * r, 2.55 + cy + Math.sin(a) * Math.cos(b) * r, 13 + dx + Math.sin(b) * r]); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const p = ((i + 1) % n) * k, q = (j + 1) % k; f.push([i * k + j, i * k + q, p + q, p + j]); }
  outward(raw('bronze', v, f)); lathe('lime', 10.5, 0, 13, [[0, 1.2], [0.7, 1.2]], 32);
}
/* roof lights over the great hall: low plain vaults, out of sight from the ground */
for (const z of [8.4, 11.6, 16.4, 19.4, 22.4]) {
  const v = [], f = [], k = 10;
  outward(raw('lamp_', [[-10.3, R + 0.04, z - 1.1], [6.3, R + 0.04, z - 1.1], [6.3, R + 0.04, z + 1.1], [-10.3, R + 0.04, z + 1.1], [-10.3, R + 0.08, z - 1.1], [6.3, R + 0.08, z - 1.1], [6.3, R + 0.08, z + 1.1], [-10.3, R + 0.08, z + 1.1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]));
  for (const x of [-10.4, 6.4]) for (let j = 0; j <= k; j++) { const a = (j / k) * Math.PI; v.push([x, R + Math.sin(a) * 1.3, z - Math.cos(a) * 1.2]); }
  for (let j = 0; j < k; j++) f.push([j, j + 1, k + 2 + j, k + 1 + j]);
  f.push(loop(k + 1, (j) => j), loop(k + 1, (j) => k + 1 + j)); outward(raw('glass_', v, f));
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
  const e = o.modifiers.new('edges', 'EDGE_SPLIT'); e.split_angle = 0.6; bpy.ops.object.modifier_apply({ modifier: 'edges' });
  for (const p of o.data.polygons) tris += p.loop_total - 2;
  out.push(n);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { out, tris, bytes: res.bytes, warnings: res.warnings };

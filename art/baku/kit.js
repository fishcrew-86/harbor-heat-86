// Shared helpers for building vehicles with Baku (#306). Coordinates are the GAME's: x to the vehicle's left, y up,
// z forward, in metres. Pieces go into named groups; finish() joins each group into one object whose origin is its pivot.
import bpy from 'bpy';

const V = (x, y, z) => [x, -z, y];
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const sub = (a, b) => a.map((c, i) => c - b[i]);
const add = (a, b) => a.map((c, i) => c + b[i]);
const mul = (a, k) => a.map((c) => c * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const range = (n) => [...Array(n).keys()];

export function kit(palette) {
  const D = bpy.data, C = bpy.context;
  for (const o of Array.from(D.objects)) D.objects.remove(o);
  const mats = {}, groups = {}, pivots = {}, open = new Set();
  for (const [n, h] of Object.entries(palette)) {
    const m = D.materials.new(n); m.use_nodes = true;
    m.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color').default_value = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
    mats[n] = m;
  }
  let count = 0;
  const pivot = (group, x, y, z) => { pivots[group] = [x, y, z]; };

  function mesh(group, mat, verts, faces, bevel = 0) {
    const name = `p${count++}`, me = D.meshes.new(name);
    me.from_pydata(verts.map((v) => V(...v)), [], faces);
    me.update();
    const ob = D.objects.new(name, me);
    me.materials.append(mats[mat]);
    C.scene.collection.objects.link(ob);
    if (bevel) { const b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = 0.5; }
    (groups[group] ??= []).push(ob);
    return ob;
  }
  /** An open surface: each face is turned towards dir(its middle), since Blender can't tell which side is out */
  function sheet(group, mat, verts, faces, dir) {
    const out = faces.map((f) => {
      const p = f.map((i) => verts[i]);
      const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
      const mid = mul(p.reduce(add), 1 / p.length);
      return dot(n, dir(mid)) < 0 ? [...f].reverse() : f;
    });
    const ob = mesh(group, mat, verts, out);
    open.add(ob);
    return ob;
  }
  /** Closed skin through rings of points that all have the same count */
  function loft(group, mat, rings, bevel = 0) {
    const n = rings[0].length, f = [range(n), range(n).map((i) => (rings.length - 1) * n + i)];
    for (let r = 0; r + 1 < rings.length; r++) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
    return mesh(group, mat, rings.flat(), f, bevel);
  }
  const box = (group, mat, w, h, d, x, y, z, bevel = 0, tilt = 0) => {
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const ring = (sz) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const b = sy * h / 2, e = sz * d / 2;
      return [x + sx * w / 2, y + b * c - e * s, z + b * s + e * c];
    });
    return loft(group, mat, [ring(-1), ring(1)], bevel);
  };
  /** Extrude a (z, y) outline along x */
  const prism = (group, mat, outline, x0, x1, bevel = 0) => loft(group, mat, [x0, x1].map((x) => outline.map(([z, y]) => [x, y, z])), bevel);
  /** Turned shape: [distance along the axis, radius] pairs from a point, along axis 'x', 'y' or 'z' */
  function turned(group, mat, axis, [x, y, z], profile, seg = 14, squash = 1) {
    return loft(group, mat, profile.map(([d, r]) => range(seg).map((i) => {
      const a = ((i + 0.5) / seg) * Math.PI * 2, u = Math.cos(a) * r, w = Math.sin(a) * r * squash;
      return axis === 'x' ? [x + d, y + w, z + u] : axis === 'y' ? [x + u, y + d, z + w] : [x + u, y + w, z + d];
    })));
  }
  /** Bar from a to b: w across, t thick, with w lying as near as it can to `flat` */
  function rod(group, mat, a, b, w, t = w, flat = [0, 0, 1], bevel = 0) {
    const along = unit(sub(b, a));
    const u = unit(sub(flat, mul(along, dot(flat, along)))), n = cross(along, u);
    const ring = (p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(p, add(mul(u, i * w / 2), mul(n, j * t / 2))));
    return loft(group, mat, [ring(a), ring(b)], bevel);
  }
  const path = (group, mat, points, w, t, flat) => points.slice(1).forEach((p, i) => rod(group, mat, points[i], p, w, t, flat));

  /**
   * A body made of sections {z, ring}. skin() draws it; patch() lays a panel on one of its edges between stations
   * [z, from, to], where from/to are heights (by 'y'), widths (by 'x') or fractions (by 't'). mirror does both sides.
   */
  function body(sections) {
    const at = (z) => {
      const up = sections[0].z < sections.at(-1).z;
      const s = up ? sections : [...sections].reverse();
      let i = 0;
      while (i < s.length - 2 && z > s[i + 1].z) i++;
      const t = Math.max(0, Math.min(1, (z - s[i].z) / (s[i + 1].z - s[i].z)));
      return s[i].ring.map((p, k) => [...mix(p, s[i + 1].ring[k], t), z]);
    };
    const on = (edge, z, v, by) => {
      const r = at(z), a = r[edge], b = r[(edge + 1) % r.length], k = by === 'x' ? 0 : 1;
      return mix(a, b, by === 't' ? v : (v - a[k]) / ((b[k] - a[k]) || 1));
    };
    function patch(group, mat, edge, by, stations, lift = 0.01, mirror = true) {
      const cuts = [];
      for (let i = 0; i + 1 < stations.length; i++) {
        const [a, b] = [stations[i], stations[i + 1]];
        const inner = sections.map((s) => s.z).filter((z) => (z - a[0]) * (z - b[0]) < -1e-9).sort((p, q) => (p - q) * Math.sign(b[0] - a[0]));
        for (const z of [a[0], ...inner]) cuts.push(mix(a, b, (z - a[0]) / (b[0] - a[0])));
      }
      cuts.push(stations.at(-1));
      const v = cuts.flatMap(([z, lo, hi]) => [on(edge, z, lo, by), on(edge, z, hi, by)]);
      const f = range(cuts.length - 1).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]);
      const mid = (z) => { const r = at(z); return [0, (Math.min(...r.map((p) => p[1])) + Math.max(...r.map((p) => p[1]))) / 2, z]; };
      const raised = v.map((p, i) => {
        const q = f[Math.min(f.length - 1, i >> 1)].map((k) => v[k]);
        const n = unit(cross(sub(q[1], q[0]), sub(q[3], q[0])));
        return add(p, mul(n, lift * Math.sign(dot(n, sub(p, mid(p[2]))) || 1)));
      });
      for (const s of mirror ? [1, -1] : [1]) sheet(group, mat, raised.map(([x, y, z]) => [x * s, y, z]), f, (p) => sub(p, mid(p[2])));
    }
    return { at, patch, skin: (group, mat) => loft(group, mat, sections.map(({ z, ring }) => ring.map(([x, y]) => [x, y, z]))) };
  }

  /** Painted block letters. place(u, v) puts a point of the text (u along it, v up it, in metres) in the world */
  function letters(group, mat, text, h, place, dir) {
    const w = h * 0.55, s = h * 0.16, seg = { a: [0, h - s, w, h], g: [0, (h - s) / 2, w, (h + s) / 2], d: [0, 0, w, s], f: [0, h / 2, s, h], b: [w - s, h / 2, w, h], e: [0, 0, s, h / 2], c: [w - s, 0, w, h / 2] };
    const glyph = { 2: 'abged', 8: 'abcdefg', 6: 'acdefg', H: 'bcefg', N: 'bcef', P: 'abefg', O: 'abcdef', L: 'def', I: 'ef', C: 'adef', E: 'adefg' };
    const v = [], f = [];
    const quad = (pts) => { f.push(range(4).map((i) => v.length + i)); v.push(...pts.map(([u, t]) => place(u, t))); };
    let u0 = 0;
    for (const ch of text) {
      for (const k of glyph[ch] ?? '') { const [a, b, c, d] = seg[k]; quad([[u0 + a, b], [u0 + c, b], [u0 + c, d], [u0 + a, d]]); }
      if (ch === 'N') quad([[u0 + s * 0.2, h], [u0 + s * 1.3, h], [u0 + w - s * 0.2, 0], [u0 + w - s * 1.3, 0]]);
      u0 += ch === '-' ? w * 0.6 : ch === 'I' ? s * 2.2 : w + s * 1.2;
    }
    sheet(group, mat, v, f, () => dir);
  }

  /** Join every group into one flat-shaded object on its pivot, and export */
  async function finish(path) {
    const names = [];
    for (const o of Object.values(groups).flat()) {
      if (open.has(o)) continue;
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
      const o = obs[0], p = V(...(pivots[g] ?? [0, 0, 0]));
      o.name = g;
      for (const v of o.data.vertices) v.co = [v.co[0] - p[0], v.co[1] - p[1], v.co[2] - p[2]];
      o.location = p;
      o.data.shade_flat();
      names.push(g);
    }
    return { path, objects: names, export_animations: false };
  }
  return { mesh, sheet, loft, box, prism, turned, rod, path, body, letters, pivot, finish };
}

// The two hands closed round the pistol's grip, seen in first person (#938). Rebuild from the repo root:
//   ba --session hands script --params '{"out":"<abs path>/src/assets/models/pistol_hands.glb"}' art/baku/pistol_hands.js
// Coordinates are the PISTOL MODEL's (gun_pistol.glb), in metres: x (+ is the player's left), y up, +z to the muzzle.
// Each hand is one object: hand_r (the shooting hand), hand_l (the support hand) and hand_mag (the left hand on the magazine).
// Its vertex colours are shading, darker in the creases, that the game multiplies by the crew member's skin. The nails are
// objects of their own (nails_r and so on).
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (p) => [p[0], -p[2], p[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A digit is its joints [x, y, z, radius], knuckle to tip, and which way its nail faces. */
const along = (n, at) => Array.from({ length: n }, (_, i) => at(i));
/** The wrist, straight back from the heel of a hand. The game bends it to the forearm: fpsPistolHands.ts has the same heels and ways. */
const wristOf = (heel, way) => [[0, 0.0275], [0.045, 0.0295], [0.088, 0.037], [0.118, 0.03]].map(([d, r]) => [...heel.map((c, k) => c + unit(way)[k] * d), r]);
const RIGHT = {
  wrist: wristOf([-0.025, -0.101, -0.2], [0.19, -0.36, -0.91]),
  // the back of the hand: from the wrist to each knuckle down the right of the grip
  back: [
    [[-0.024, -0.092, -0.2, 0.021], [-0.044, -0.024, -0.1, 0.0142]],
    [[-0.027, -0.097, -0.2, 0.022], [-0.049, -0.051, -0.097, 0.015]],
    [[-0.027, -0.103, -0.2, 0.022], [-0.048, -0.078, -0.102, 0.015]],
    [[-0.023, -0.109, -0.198, 0.021], [-0.043, -0.103, -0.111, 0.0142]],
    // the web, high up under the tail of the slide
    [[-0.038, -0.024, -0.118, 0.0155], [-0.006, -0.02, -0.138, 0.0125]],
    [[-0.022, -0.09, -0.18, 0.022], [-0.016, -0.042, -0.146, 0.0175]],
  ],
  // the palm behind the back strap, and the ball of the thumb
  ball: [
    [[-0.012, -0.104, -0.194, 0.022], [0.006, -0.066, -0.16, 0.023], [0.016, -0.027, -0.14, 0.0172]],
    [[-0.008, -0.11, -0.186, 0.022], [0.008, -0.1, -0.156, 0.02]],
  ],
  digits: [
    { nail: [0.62, 0.78, 0], pts: [[0.016, -0.025, -0.14, 0.0168], [0.034, -0.0055, -0.116, 0.0143], [0.04, 0, -0.08, 0.0124], [0.0385, 0, -0.046, 0.0098]] },
    { nail: [-0.5, 0, 0.85], pts: [[-0.045, -0.024, -0.096, 0.0142], [-0.043, -0.015, -0.046, 0.0122], [-0.034, -0.016, -0.014, 0.0108], [-0.012, -0.021, -0.001, 0.0092]] },
    ...along(3, (i) => ({ nail: [0.3, 0, 0.95], pts: [[-0.049 + 0.003 * i, -0.052 - 0.0255 * i, -0.094 - 0.007 * i, 0.0145 - 0.0005 * i], [-0.043, -0.0585 - 0.023 * i, -0.046 - 0.006 * i, 0.0128 - 0.0006 * i], [-0.014, -0.061 - 0.0222 * i, -0.027 - 0.0055 * i, 0.0114 - 0.0005 * i], [0.016, -0.061 - 0.0222 * i, -0.034 - 0.0055 * i, 0.0098 - 0.0004 * i]] })),
  ],
};
const LEFT = {
  wrist: wristOf([0.063, -0.112, -0.184], [0.1, -0.2, -0.97]),
  // the back of the hand, from the wrist to each knuckle round the left of the grip
  back: along(4, (i) => [[0.064, -0.106 - 0.005 * i, -0.182, 0.0205], [0.053 - 0.002 * i, -0.064 - 0.021 * i, -0.05 - 0.006 * i, 0.0146]]),
  // the heel and the ball of the thumb against the grip
  ball: [
    [[0.058, -0.104, -0.176, 0.021], [0.048, -0.08, -0.134, 0.0225], [0.046, -0.056, -0.106, 0.018]],
    [[0.05, -0.116, -0.15, 0.02], [0.042, -0.118, -0.11, 0.018]],
  ],
  digits: [
    { nail: [0.62, 0.78, 0], pts: [[0.047, -0.058, -0.112, 0.0178], [0.047, -0.0355, -0.08, 0.0146], [0.0435, -0.0255, -0.042, 0.0125], [0.039, -0.0245, -0.007, 0.0098]] },
    ...along(4, (i) => ({ nail: [-0.6, 0, 0.8], pts: [[0.052 - 0.002 * i, -0.064 - 0.021 * i, -0.05 - 0.006 * i, 0.0142 - 0.0004 * i], [0.041, -0.068 - 0.021 * i, -0.01 - 0.006 * i, 0.0126 - 0.0005 * i], [0.008, -0.07 - 0.021 * i, 0.001 - 0.006 * i, 0.0112 - 0.0005 * i], [-0.028, -0.07 - 0.021 * i, -0.012 - 0.006 * i, 0.0096 - 0.0004 * i]] })),
  ],
};
/** The left hand on the magazine in a reload, with the magazine home: palm under it, fingers up its front, thumb on its left */
const FINGERS = [0.033, 0.0105, -0.012, -0.033];
const MAG = {
  wrist: wristOf([0.038, -0.234, -0.212], [0.05, -0.33, -0.94]),
  back: FINGERS.map((x, i) => [[0.046 - 0.006 * i, -0.24, -0.215, 0.0205], [x, -0.201, -0.088 - 0.003 * i, 0.0146]]),
  ball: [
    [[0.047, -0.232, -0.208, 0.021], [0.045, -0.212, -0.165, 0.0205], [0.045, -0.199, -0.145, 0.0172]],
    [[0.03, -0.232, -0.2, 0.021], [0.004, -0.2, -0.13, 0.019]],
  ],
  digits: [
    { nail: [1, 0.2, 0], pts: [[0.046, -0.201, -0.148, 0.017], [0.052, -0.176, -0.126, 0.0143], [0.047, -0.15, -0.106, 0.0122], [0.039, -0.126, -0.092, 0.0097]] },
    ...FINGERS.map((x, i) => ({ nail: [0, 0.15, 1], pts: [[x, -0.201, -0.088 - 0.003 * i, 0.0142 - 0.0004 * i], [x * 1.02, -0.19, -0.05 - 0.002 * i, 0.0126 - 0.0005 * i], [x * 0.98, -0.164, -0.04 - 0.002 * i, 0.0112 - 0.0005 * i], [x * 0.92, -0.141, -0.047 - 0.002 * i, 0.0096 - 0.0004 * i]] })),
  ],
};
const jointsOf = (h) => [...h.wrist, ...h.back.flat(), ...h.ball.flat(), ...h.digits.flatMap((d) => d.pts)];

/** Distance to a cone with round ends */
function cone(p, a, b) {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = dot(ba, ba), rr = a[3] - b[3], a2 = l2 - rr * rr, il2 = 1 / l2, y = dot(pa, ba), z = y - l2;
  const q = [pa[0] * l2 - ba[0] * y, pa[1] * l2 - ba[1] * y, pa[2] * l2 - ba[2] * y], x2 = dot(q, q), y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - b[3];
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - a[3];
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - a[3];
}
/** Joins two shapes with a fillet about k wide */
const blend = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const chain = (p, pts, k) => { let d = cone(p, pts[0], pts[1]); for (let i = 2; i < pts.length; i++) d = blend(d, cone(p, pts[i - 1], pts[i]), k); return d; };
/** The back of the hand and the ball of the thumb meet in a soft valley; digits grow out of them, and only crease against each other */
function hand(h, p) {
  let back = 1, ball = 1, out = 1;
  for (const c of h.back) back = blend(back, chain(p, c, 0.014), 0.011); // the bones show between the knuckles
  for (const c of h.ball) ball = blend(ball, chain(p, c, 0.014), 0.016);
  const palm = blend(blend(back, ball, 0.016), chain(p, h.wrist, 0.012), 0.024);
  for (const f of h.digits) {
    // knuckles stand proud of the bones between them
    let d = chain(p, f.pts, 0.004);
    for (let i = 1; i < f.pts.length - 1; i++) { const j = f.pts[i]; d = blend(d, Math.hypot(p[0] - j[0], p[1] - j[1], p[2] - j[2]) - j[3] * 1.06, 0.005); }
    const root = f.pts[0], near = Math.hypot(p[0] - root[0], p[1] - root[1], p[2] - root[2]);
    out = blend(out, blend(palm, d, 0.004 + 0.012 * clamp(1.6 - near / 0.03, 0, 1)), 0.0022);
  }
  return Math.min(out, palm);
}

/** Skins a distance field: one vertex in each cell the surface crosses, joined across the cell edges it cuts */
function skinOf(field, lo, hi, step) {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / step) + 1), [nx, ny, nz] = n;
  const at = (i, j, k) => i + nx * (j + ny * k), val = new Float32Array(nx * ny * nz).fill(1);
  // coarse blocks first: only the ones near the surface are worked out in full
  const B = 6;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = field([lo[0] + (i + B / 2) * step, lo[1] + (j + B / 2) * step, lo[2] + (k + B / 2) * step]);
    const far = Math.abs(d) > step * B * 1.1;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++)
      val[at(a, b, c)] = far ? d : field([lo[0] + a * step, lo[1] + b * step, lo[2] + c * step]);
  }
  const ids = new Int32Array(nx * ny * nz).fill(-1), verts = [], faces = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    const edge = (i0, j0, k0, i1, j1, k1) => {
      const a = val[at(i + i0, j + j0, k + k0)], b = val[at(i + i1, j + j1, k + k1)];
      if ((a < 0) === (b < 0)) return;
      const t = a / (a - b);
      sx += i0 + (i1 - i0) * t; sy += j0 + (j1 - j0) * t; sz += k0 + (k1 - k0) * t; c++;
    };
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { edge(0, u, v, 1, u, v); edge(u, 0, v, u, 1, v); edge(u, v, 0, u, v, 1); }
    if (!c) continue;
    ids[at(i, j, k)] = verts.length;
    verts.push([lo[0] + (i + sx / c) * step, lo[1] + (j + sy / c) * step, lo[2] + (k + sz / c) * step]);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = val[at(i, j, k)] < 0;
    const quad = (b, q) => { if (a !== b) faces.push(a ? q : q.reverse()); };
    quad(val[at(i + 1, j, k)] < 0, [ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i, j - 1, k)]]);
    quad(val[at(i, j + 1, k)] < 0, [ids[at(i - 1, j, k - 1)], ids[at(i - 1, j, k)], ids[at(i, j, k)], ids[at(i, j, k - 1)]]);
    quad(val[at(i, j, k + 1)] < 0, [ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i, j, k)], ids[at(i - 1, j, k)]]);
  }
  return { verts, faces };
}

/** Roughly the grip and frame, so skin darkens where it meets the gun */
const gun = (p) => {
  const q = [Math.abs(p[0]) - 0.024, Math.abs(p[1] + 0.065) - 0.08, Math.abs(p[2] + 0.084 - (p[1] + 0.03) * 0.22) - 0.036];
  return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0) - 0.003;
};
/** What else is near each hand */
const others = new Map([[RIGHT, LEFT], [LEFT, RIGHT]]);
const all = (h, p) => Math.min(hand(h, p), others.has(h) ? hand(others.get(h), p) : 1, gun(p));

/** How light the skin is here: dark in the creases and against the gun */
function shade(h, p) {
  const e = 0.0015, f = (q) => hand(h, q), g = unit([0, 1, 2].map((k) => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return f(a) - f(b); }));
  const open = [0.005, 0.014].map((r) => clamp(all(h, [p[0] + g[0] * r, p[1] + g[1] * r, p[2] + g[2] * r]) / r, 0, 1));
  return 0.5 + 0.25 * open[0] + 0.25 * open[1];
}

/** A nail on the end of each digit: a flat dome lying along the last bone */
function nails(h, out) {
  for (const { pts, nail } of h.digits) {
    const [a, b] = pts.slice(-2), run = unit(sub(b, a)), t = dot(nail, run), up = unit(nail.map((c, k) => c - run[k] * t));
    const side = [run[1] * up[2] - run[2] * up[1], run[2] * up[0] - run[0] * up[2], run[0] * up[1] - run[1] * up[0]];
    const r = b[3], base = out.verts.length, N = 10, rings = [[1, 0], [0.8, 0.62], [0.4, 0.94]];
    const put = (u, v, w) => out.verts.push([0, 1, 2].map((k) => b[k] + run[k] * (u * r * 0.85 - r * 0.12) + side[k] * v * r * 0.66 + up[k] * r * (0.84 + w * 0.26 - v * v * 0.24 - Math.max(u, 0) ** 2 * 0.1)));
    for (const [wide, high] of rings) for (let i = 0; i < N; i++) { const q = (2 * Math.PI * i) / N, c = Math.cos(q), s = Math.sin(q); put(Math.sign(c) * Math.abs(c) ** 0.7 * wide, Math.sign(s) * Math.abs(s) ** 0.7 * wide, high); }
    put(0, 0, 1);
    for (let j = 0; j < 2; j++) for (let i = 0; i < N; i++) out.faces.push([base + j * N + i, base + (j + 1) * N + i, base + (j + 1) * N + (i + 1) % N, base + j * N + (i + 1) % N]);
    for (let i = 0; i < N; i++) out.faces.push([base + 2 * N + i, base + 3 * N, base + 2 * N + (i + 1) % N]);
  }
}

const skin = D.materials.new('skin');
skin.diffuse_color = [0.5, 0.25, 0.15, 1];
function add(name, { verts, faces }, shades) {
  const me = D.meshes.new(name);
  me.from_pydata(verts.map(V), [], faces);
  me.update();
  me.materials.append(skin);
  me.polygons.foreach_set('use_smooth', faces.map(() => true));
  if (shades) me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', shades.flatMap((c) => [c, c, c, 1]));
  const ob = D.objects.new(name, me);
  C.scene.collection.objects.link(ob);
  return ob;
}
for (const [side, h] of [['r', RIGHT], ['l', LEFT], ['mag', MAG]]) {
  const pts = jointsOf(h);
  const edge = (k, s) => s * Math.max(...pts.map((p) => s * p[k] + p[3])) + s * 0.012;
  const mesh = skinOf((p) => hand(h, p), [0, 1, 2].map((k) => edge(k, -1)), [0, 1, 2].map((k) => edge(k, 1)), 0.0022);
  const thin = add(`hand_${side}`, mesh, mesh.verts.map((p) => shade(h, p))).modifiers.new('thin', 'DECIMATE');
  thin.ratio = 0.14;
  const tips = { verts: [], faces: [] };
  nails(h, tips);
  add(`nails_${side}`, tips);
}
await ba.asset.export({ path: params.out });

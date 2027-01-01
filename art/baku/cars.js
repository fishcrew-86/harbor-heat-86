// Every road vehicle, one hollow shell each: body, tinted glass, a furnished cabin and one wheel. From the repo root:
//   ba --session cars script --params '{"car":"sedan","out":"<abs path>/src/assets/models/car_sedan.glb"}' <abs path>/art/baku/cars.js
// Origin on the ground at the middle, nose along +z, driver on the left (+x). roadVehicles.ts paints the materials,
// hangs the wheels and moves the named parts (steer, needle_speed, needle_rpm, trunk, door_l, door_r); its table
// repeats the axle, wheel, cargo and eye positions below, so change them together.
import { kit } from './kit.js';
import { lettering } from './lettering.js';
await ba.session.reset({});

const sweepLine = (pts, z) => { // [z, ...values] rows, straight between them
  let i = 0;
  while (i < pts.length - 2 && z > pts[i + 1][0]) i++;
  const [a, b] = [pts[i], pts[i + 1]], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  return a.slice(1).map((c, k) => c + (b[k + 1] - c) * t);
};
const TAN = { inA: 0x6b4a34, inB: 0x9c7a56, seat: 0xb08a62, seam: 0x5a3d2a };
const GREY = { inA: 0x34373f, inB: 0x575c67, seat: 0x6d7380, seam: 0x2a2d34 };
const RED = { inA: 0x2b2024, inB: 0x7a2630, seat: 0x9c2f3a, seam: 0x2b1a1e };
const BLACK = { inA: 0x24262b, inB: 0x3a3d45, seat: 0x4a4d56, seam: 0xb9bec8 };
const BLUE = { inA: 0x26344a, inB: 0x47617f, seat: 0x5c7a9c, seam: 0x1f2c40 };

/*
 * line: shoulder of the body, tail to nose, as [z, height, half width]. crease: the widest line, `bulge` outside it.
 * cab: windscreen base zA, roof front zF, roof rear zR, rear-window base zC, belt height, roof height, half widths at
 * belt and roof; cP: how much of the side glass is solid behind the rear window, at belt and roof.
 */
const SPEC = {
  coupe: {
    r: 0.34, ax: [-1.28, 1.3], sill: 0.24, crease: 0.55, bulge: 0.05, crown: 0.035, back: -2.05, front: 2.05,
    line: [[-2.05, 0.8, 0.74], [-1.9, 0.86, 0.83], [-1.28, 0.87, 0.86], [-0.6, 0.82, 0.84], [0.55, 0.79, 0.84], [1.3, 0.765, 0.85], [1.85, 0.67, 0.82], [2.05, 0.6, 0.7]],
    cab: { zA: 0.72, zF: -0.02, zR: -0.72, zC: -1.55, yb: 0.81, yr: 1.2, wb: 0.73, wr: 0.55, cP: [0.5, 0.06] },
    doors: [0.6, -0.62], trunk: 'lid', colors: GREY, steer: 3, shift: 'floor', dash: 'digital', seats: 'bucket',
    seatZ: -0.28, seatY: 0.4, look: { bumper: 'skin', rim: 'star' },
  },
  sedan: {
    r: 0.335, ax: [-1.34, 1.36], sill: 0.27, crease: 0.62, bulge: 0.045, crown: 0.03, back: -2.17, front: 2.17,
    line: [[-2.17, 0.88, 0.8], [-2.05, 0.93, 0.87], [-1.34, 0.94, 0.885], [0.62, 0.91, 0.885], [1.36, 0.9, 0.88], [2.05, 0.85, 0.86], [2.17, 0.81, 0.8]],
    cab: { zA: 0.78, zF: 0.2, zR: -0.92, zC: -1.34, yb: 0.94, yr: 1.42, wb: 0.78, wr: 0.62, cP: [0.24, 0.1] },
    doors: [0.68, -0.3, -1.05], trunk: 'lid', colors: TAN, steer: 2, shift: 'column', dash: 'strip', seats: 'bench',
    seatZ: -0.22, seatY: 0.52, rear: true, look: { bumper: 'chrome', rim: 'cap' },
  },
  police: {
    r: 0.345, ax: [-1.36, 1.38], sill: 0.27, crease: 0.63, bulge: 0.045, crown: 0.03, back: -2.2, front: 2.2,
    line: [[-2.2, 0.89, 0.82], [-2.08, 0.95, 0.885], [-1.36, 0.96, 0.9], [0.64, 0.93, 0.9], [1.38, 0.92, 0.895], [2.08, 0.87, 0.875], [2.2, 0.83, 0.82]],
    cab: { zA: 0.8, zF: 0.2, zR: -0.94, zC: -1.36, yb: 0.96, yr: 1.44, wb: 0.79, wr: 0.63, cP: [0.24, 0.1] },
    doors: [0.7, -0.3, -1.06], trunk: 'lid', colors: BLUE, steer: 2, shift: 'column', dash: 'strip', seats: 'bucket',
    seatZ: -0.22, seatY: 0.54, rear: true, look: { bumper: 'trim', rim: 'steel' },
  },
  muscle: {
    r: 0.36, ax: [-1.38, 1.42], sill: 0.26, crease: 0.6, bulge: 0.06, crown: 0.04, back: -2.35, front: 2.35,
    line: [[-2.35, 0.86, 0.8], [-2.22, 0.93, 0.86], [-1.38, 0.99, 0.89], [-0.5, 0.88, 0.84], [0.5, 0.87, 0.84], [1.42, 0.9, 0.87], [2.2, 0.86, 0.84], [2.35, 0.78, 0.78]],
    cab: { zA: 0.62, zF: 0.04, zR: -0.72, zC: -1.72, yb: 0.92, yr: 1.33, wb: 0.74, wr: 0.58, cP: [0.66, 0.1] },
    doors: [0.52, -0.62], trunk: 'lid', colors: BLACK, steer: 3, shift: 'floor', dash: 'round', seats: 'bucket',
    seatZ: -0.3, seatY: 0.46, look: { bumper: 'chrome', rim: 'five' },
  },
  exotic: {
    r: 0.345, ax: [-1.28, 1.3], sill: 0.2, crease: 0.48, bulge: 0.05, crown: 0.02, back: -2.1, front: 2.1,
    line: [[-2.1, 0.84, 0.86], [-1.98, 0.89, 0.93], [-1.28, 0.9, 0.94], [-0.7, 0.84, 0.9], [0.5, 0.74, 0.85], [1.3, 0.735, 0.87], [1.7, 0.6, 0.84], [2.1, 0.44, 0.74]],
    cab: { zA: 0.98, zF: 0.06, zR: -0.56, zC: -1.22, yb: 0.76, yr: 1.1, wb: 0.74, wr: 0.52, cP: [0.42, 0.06] },
    doors: [0.62, -0.5], trunk: 'lid', colors: RED, steer: 3, shift: 'gate', dash: 'round', seats: 'bucket',
    seatZ: -0.16, seatY: 0.31, look: { bumper: 'none', rim: 'star' },
  },
  offroad: {
    r: 0.42, ax: [-1.24, 1.3], sill: 0.5, crease: 0.82, bulge: 0.03, crown: 0.02, back: -2.05, front: 2.05,
    line: [[-2.05, 1.14, 0.88], [-1.95, 1.17, 0.91], [0.66, 1.16, 0.91], [1.98, 1.12, 0.89], [2.05, 1.1, 0.85]],
    cab: { zA: 0.72, zF: 0.36, zR: -1.86, zC: -1.98, yb: 1.17, yr: 1.8, wb: 0.85, wr: 0.74, cP: [0.14, 0.14] },
    doors: [0.62, -0.46], trunk: 'gate', colors: TAN, steer: 4, shift: 'floor', dash: 'strip', seats: 'bucket',
    seatZ: -0.2, seatY: 0.8, rear: true, look: { bumper: 'steel', rim: 'steel' },
  },
  pickup: {
    r: 0.4, ax: [-1.6, 1.62], sill: 0.46, crease: 0.78, bulge: 0.035, crown: 0.025, back: -2.6, front: 2.6,
    line: [[-2.6, 1.08, 0.97], [-0.62, 1.08, 0.97], [0.86, 1.08, 0.955], [1.62, 1.07, 0.95], [2.5, 1.02, 0.93], [2.6, 0.98, 0.88]],
    cab: { zA: 0.94, zF: 0.5, zR: -0.42, zC: -0.54, yb: 1.09, yr: 1.7, wb: 0.86, wr: 0.72, cP: [0.12, 0.12] },
    doors: [0.84, -0.4], trunk: 'bed', colors: BLUE, steer: 2, shift: 'floor', dash: 'strip', seats: 'bench',
    seatZ: -0.02, seatY: 0.76, look: { bumper: 'chrome', rim: 'steel' },
  },
  tow_truck: {
    r: 0.44, ax: [-1.8, 1.95], sill: 0.54, crease: 0.88, bulge: 0.035, crown: 0.03, back: -0.32, front: 2.88,
    line: [[-0.32, 1.22, 0.97], [1.25, 1.22, 0.96], [1.95, 1.21, 0.955], [2.76, 1.15, 0.94], [2.88, 1.1, 0.89]],
    cab: { zA: 1.3, zF: 0.86, zR: -0.18, zC: -0.32, yb: 1.23, yr: 1.9, wb: 0.88, wr: 0.75, cP: [0.12, 0.12] },
    doors: [1.2, -0.06], trunk: 'wrecker', colors: TAN, steer: 2, shift: 'floor', dash: 'strip', seats: 'bench',
    seatZ: 0.32, seatY: 0.88, look: { bumper: 'chrome', rim: 'steel' },
  },
  van: {
    r: 0.37, ax: [-1.5, 1.55], sill: 0.36, crease: 0.74, bulge: 0.03, crown: 0.02, back: -2.5, front: 2.5,
    line: [[-2.5, 1.18, 0.98], [1.5, 1.18, 0.98], [2.02, 1.12, 0.96], [2.42, 1.0, 0.92], [2.5, 0.94, 0.86]],
    cab: { zA: 1.98, zF: 1.4, zR: -2.44, zC: -2.5, yb: 1.18, yr: 2.05, wb: 0.975, wr: 0.95, cP: [3.05, 3.05] },
    doors: [1.62, 0.6], trunk: 'barn', colors: GREY, steer: 2, shift: 'column', dash: 'strip', seats: 'bucket',
    seatZ: 0.84, seatY: 0.86, hold: { floor: 0.64, z1: 0.5 }, look: { bumper: 'trim', rim: 'steel' },
  },
  truck: {
    r: 0.44, ax: [-1.75, 1.95], sill: 0.56, crease: 0.92, bulge: 0.03, crown: 0.02, back: 1.2, front: 2.84,
    line: [[1.2, 1.32, 1.0], [2.5, 1.32, 1.0], [2.76, 1.26, 0.98], [2.84, 1.2, 0.93]],
    cab: { zA: 2.6, zF: 2.26, zR: 1.26, zC: 1.2, yb: 1.33, yr: 2.16, wb: 0.97, wr: 0.9, cP: [0.2, 0.2] },
    doors: [2.46, 1.42], trunk: 'box', colors: TAN, steer: 2, shift: 'floor', dash: 'strip', seats: 'bench',
    seatZ: 1.72, seatY: 1.04, hold: { floor: 1.17, z0: -2.77, z1: 1.12, top: 2.87 }, look: { bumper: 'trim', rim: 'steel' },
  },
};
const S = SPEC[params.car], K = params.car, C = S.cab, half = S.front, work = K === 'pickup' || K === 'tow_truck'; // the two with a pickup's cab
const { box: rawBox, prism, turned, rod: rawRod, loft, sheet, pivot, finish } = kit({
  skin: 0xb04030, accent: 0x00a8c0, pin: 0x00a8c0, trim: 0x24272e, chrome: 0xe2e7ec, rim: 0xc9ced4, tyre: 0x191a1e, well: 0x101114, grille: 0x15171c,
  glass: 0x1d3142, head: 0xfff2d0, tail: 0xd02020, turnL: 0xff9a20, turnR: 0xff9a20, plate: 0xf0ede2, white: 0xf0f0ec,
  sirenL: 0xef4444, sirenR: 0x3b82f6, wood: 0x7a5233, carpet: 0x1e1d20, head_liner: 0xb9b2a4, dial: 0x0c0d10, gauge: 0xf3efe4, needle: 0xff4a20,
  lcd: 0x46ff9a, mirror: 0x9fb4c4, liner: 0x4a4f5c, floorboard: 0x2c2a2e, lamp: 0xfff1d0, slot: 0x9a7f22, hazRed: 0xd93829, hazWhite: 0xf3efe4, steel: 0x8b9199, dark: 0x3a3f46, chain: 0xb9a35a, beaconL: 0xf59e0b, beaconR: 0xf59e0b, rust: 0x8f5a2a, rustFade1: 0x9e4c2e, rustFade2: 0xa54030, mud: 0x8f7f66, worn: 0xb4b0a6, dice: 0xf6f2ea, mark: 0xe0481c, grip: K === 'sedan' ? 0xc9975e : 0xcfc6b0, ...S.colors,
});
// a bevel nobody could see is only triangles
const box = (g, m, w, h, d, x, y, z, bevel = 0, tilt = 0) => rawBox(g, m, w, h, d, x, y, z, Math.min(w, h, d) < 0.045 ? 0 : bevel, tilt);
// a bar along z needs its width laid some other way than the kit's default
const rod = (g, m, a, b, w, t = w, flat, bevel = 0) => rawRod(g, m, a, b, w, t, flat ?? (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3 ? [1, 0, 0] : [0, 0, 1]), bevel);
const both = (f) => { f(1); f(-1); };
const quad = (g, m, a, b, c, d, dir) => sheet(g, m, [a, b, c, d], [[0, 1, 2, 3]], () => dir);
/** a rectangular bar bent round corners in plan: pts are [x, z], h tall about y, d deep outwards */
function wrap(g, m, pts, y, h, d, bevel = 0.012) {
  const rings = pts.map(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let n = [b[1] - a[1], -(b[0] - a[0])]; const l = Math.hypot(...n) || 1; n = n.map((c) => c / l * d / 2);
    return [[x - n[0], y - h / 2, z - n[1]], [x + n[0], y - h / 2, z + n[1]], [x + n[0], y + h / 2, z + n[1]], [x - n[0], y + h / 2, z - n[1]]];
  });
  loft(g, m, rings, bevel);
}

// ---------------------------------------------------------------- the shell
const sh = (z) => sweepLine(S.line, z); // [shoulder height, half width]
const sideX = (z, y) => { // half width of the flank at a height
  const [ys, w] = sh(z), c = Math.min(S.crease, ys - 0.05);
  return y >= c ? w + S.bulge * (1 - (y - c) / (ys - c)) : w + S.bulge - 0.055 * (c - y) / (c - S.sill);
};
const R = S.r + 0.065, chord = Math.sqrt(R * R - (S.r - S.sill) ** 2);
const arches = S.ax.filter((a) => a - chord > S.back - 0.3);
{
  const st = [];
  for (const [z] of S.line) if (!arches.some((a) => Math.abs(z - a) < chord)) st.push([z, S.sill]);
  for (const a of arches) {
    st.push([a - chord, S.sill, -1], [a + chord, S.sill, 1]);
    for (let i = 0; i <= 10; i++) { const dz = -Math.cos((i / 10) * Math.PI) * chord; st.push([a + dz, S.r + Math.sqrt(R * R - dz * dz)]); }
  }
  for (const z of S.doors) st.push([z, S.sill]);
  st.sort((p, q) => p[0] - q[0] || (p[2] === -1 ? -1 : q[2] === -1 ? 1 : p[2] === 1 ? 1 : q[2] === 1 ? -1 : 0));
  const rows = st.map(([z, y0]) => { const ys = sh(z)[0], c = Math.min(S.crease, ys - 0.05), y1 = Math.max(c, y0 + 0.012); return [y0, y1, Math.max(ys, y1 + 0.01)].map((y) => [sideX(z, y), y, z]); });
  both((s) => {
    const v = rows.flat().map(([x, y, z]) => [s * x, y, z]);
    for (const band of [0, 1]) {
      const f = [];
      for (let i = 0; i + 1 < st.length; i++) if (st[i + 1][0] - st[i][0] > 1e-4) f.push([i * 3 + band, i * 3 + band + 1, i * 3 + band + 4, i * 3 + band + 3]);
      sheet('body', 'skin', v, f, () => [s, 0, 0]);
    }
    // wheel wells, and a lip round each arch
    for (const a of arches) {
      const arc = Array.from({ length: 13 }, (_, i) => { const t = -0.2 + (i / 12) * (Math.PI + 0.4); return [a + Math.cos(t) * R, S.r + Math.sin(t) * R]; });
      const x = (z, y) => sideX(z, y), inx = sh(a)[1] - 0.36;
      const inner = arc.flatMap(([z, y]) => [[s * (x(z, y) - 0.004), y, z], [s * inx, y, z]]);
      sheet('body', 'well', inner, arc.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, S.r - y, a - z]);
      sheet('body', 'well', arc.map(([z, y]) => [s * inx, y, z]), [arc.map((_, i) => i)], () => [s, 0, 0]);
      const wide = K === 'offroad' ? 0.075 : work ? 0.045 : 0.032, mat = K === 'offroad' ? 'trim' : 'skin', out = K === 'offroad' ? 0.05 : 0.016;
      const lip = arc.slice(1, -1).flatMap(([z, y]) => { const k = (R + wide) / R, z2 = a + (z - a) * k, y2 = Math.min(S.r + (y - S.r) * k, sh(z2)[0] - 0.004); return [[s * (x(z, y) + out), y, z], [s * (x(z2, y2) + out * 0.6), y2, z2], [s * (x(z, y) - 0.02), y, z]]; });
      sheet('body', mat, lip, arc.slice(2, -1).map((_, i) => [3 * i, 3 * i + 1, 3 * i + 4, 3 * i + 3]), () => [s, 0, 0]);
      sheet('body', mat, lip, arc.slice(2, -1).map((_, i) => [3 * i, 3 * i + 2, 3 * i + 5, 3 * i + 3]), ([, y, z]) => [0, S.r - y, a - z]);
    }
  });
}
// top surfaces across the car, crowned
const COLS = [-1, -0.62, -0.22, 0.22, 0.62, 1];
const topY = (z, t, lift = 0) => sh(z)[0] + S.crown * (1 - t * t) + lift;
function deck(g, m, zs, cols, lift = 0, extra = () => 0) {
  const v = zs.flatMap((z) => cols.map((t) => [t * sh(z)[1], topY(z, t, lift) + extra(z, t), z])), n = cols.length, f = [];
  for (let r = 0; r + 1 < zs.length; r++) for (let c = 0; c + 1 < n; c++) f.push([r * n + c, r * n + c + 1, (r + 1) * n + c + 1, (r + 1) * n + c]);
  sheet(g, m, v, f, () => [0, 1, 0]);
}
const between = (a, b) => [a, ...S.line.map((p) => p[0]).filter((z) => z > a + 0.03 && z < b - 0.03), b];
const cowl = C.zA - 0.03;
const hoodZ = between(cowl, half);
deck('body', 'skin', hoodZ, COLS, 0, (z, t) => K === 'muscle' && Math.abs(t) < 0.3 && z < half - 0.2 ? 0.045 : 0);
const face = (z, dir, y0 = S.sill) => { // closes the nose or the tail
  const [ys, w] = sh(z), c = Math.min(S.crease, ys - 0.05);
  const r = [[sideX(z, y0), y0], [sideX(z, c), c], [w, ys], [w * 0.5, topY(z, 0.5)], [0, topY(z, 0)]];
  const ring = [...r, ...r.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  sheet('body', 'skin', ring.map(([x, y]) => [x, y, z]), [ring.map((_, i) => i)], () => [0, 0, dir]);
};
face(half, 1);
// hood shut lines and underside
both((s) => { const p = between(cowl + 0.06, half - 0.14).map((z) => [s * 0.62 * sh(z)[1], topY(z, 0.62, 0.002), z]); p.slice(1).forEach((q, i) => rod('body', 'grille', p[i], q, 0.012, 0.005, [1, 0, 0])); });
quad('body', 'well', [-0.8, S.sill, S.back], [0.8, S.sill, S.back], [0.8, S.sill, half], [-0.8, S.sill, half], [0, -1, 0]);

// ---------------------------------------------------------------- greenhouse
const beltX = (z) => Math.min(C.wb, sh(z)[1] - 0.01);
const A = (s) => [s * beltX(C.zA), Math.max(C.yb, topY(C.zA, 0.86)), C.zA], F = (s) => [s * C.wr, C.yr, C.zF], RR = (s) => [s * C.wr, C.yr, C.zR], CC = (s) => [s * beltX(C.zC), Math.max(C.yb, work ? C.yb : topY(C.zC, 0.86)), C.zC];
const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const roofT = 0.045;
const roofCols = [-1, -0.5, 0.5, 1], roofZ = [C.zR, (C.zR + C.zF) / 2, C.zF];
{
  const roof = (y, m, dir) => { const v = roofZ.flatMap((z) => roofCols.map((t) => [t * C.wr, y + (Math.abs(t) < 1 ? 0.028 : 0), z])); const f = []; for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) f.push([r * 4 + c, r * 4 + c + 1, (r + 1) * 4 + c + 1, (r + 1) * 4 + c]); sheet(m === 'skin' ? 'body' : 'cabin', m, v, f, () => [0, dir, 0]); };
  roof(C.yr + roofT, 'skin', 1);
  roof(C.yr - 0.012, 'head_liner', -1);
  // the roof's edge all round
  const ring = [[-C.wr, C.zR], [-C.wr, C.zF], [-C.wr * 0.5, C.zF], [C.wr * 0.5, C.zF], [C.wr, C.zF], [C.wr, C.zR], [C.wr * 0.5, C.zR], [-C.wr * 0.5, C.zR]];
  const v = ring.flatMap(([x, z]) => { const h = Math.abs(x) < C.wr ? 0.028 : 0; return [[x, C.yr - 0.02 + h * 0.5, z], [x, C.yr + roofT + h, z]]; });
  sheet('body', 'skin', v, ring.map((_, i) => { const j = (i + 1) % ring.length; return [2 * i, 2 * i + 1, 2 * j + 1, 2 * j]; }), ([x, , z]) => [Math.abs(x) > C.wr - 0.01 ? x : 0, 0, z - (C.zF + C.zR) / 2]);
}
const cBase = lerp(CC(1), A(1), C.cP[0] / (C.zA - C.zC)), cTop = [C.wr, C.yr, C.zR + C.cP[1]];
const flip = (p, s) => [s * p[0], p[1], p[2]];
const slopeOut = 0.35;
both((s) => {
  // pillars; the panel behind the rear side glass is solid
  rod('body', 'skin', A(s), F(s), 0.07, 0.05, [0, 0, 1]);
  // the inside of the pillar and of the roof rails is trimmed, or slivers of paint show where they meet
  const inn = (q, dx, dy, dz) => [q[0] - s * dx, q[1] - dy, q[2] - dz];
  rod('cabin', 'trim', inn(A(s), 0.012, 0, 0.016), inn(lerp(A(s), F(s), 1.05), 0.012, 0.012, 0.016), 0.074, 0.05, [0, 0, 1]);
  rod('cabin', 'trim', inn(F(s), 0.014, 0.016, -0.02), inn([s * C.wr, C.yr, C.zR], 0.014, 0.016, 0), 0.056, 0.05, [1, 0, 0]);
  if (s > 0) rod('cabin', 'trim', inn(F(1), 0, 0.004, 0.01), inn(F(-1), 0, 0.004, 0.01), 0.056, 0.036, [0, 0, 1]);
  const c0 = CC(s), c1 = flip(cBase, s), c2 = flip(cTop, s), c3 = RR(s), o = (p) => [p[0] + s * 0.012, p[1], p[2]], i = (p) => [p[0] - s * 0.03, p[1], p[2]];
  quad('body', 'skin', o(c0), o(c1), o(c2), o(c3), [s, 0, 0]);
  quad('cabin', 'inB', i(c0), i(c1), i(c2), i(c3), [-s, 0, 0]);
  rod('body', 'skin', c1, c2, 0.03, 0.05, [0, 0, 1]);
  rod('body', 'skin', c0, c3, 0.05, 0.05, [0, 0, 1]);
  rod('body', 'skin', [s * C.wr, C.yr + 0.005, C.zF], [s * C.wr, C.yr + 0.005, C.zR], 0.05, 0.05, [1, 0, 0]);
  // side glass in one or more lights, split by the pillars between the doors
  const base = (z) => lerp(CC(s), A(s), (z - C.zC) / (C.zA - C.zC)), top = (z) => [s * C.wr, C.yr, z];
  const splits = S.doors.slice(1).filter((z) => z > cBase[2] + 0.12 && z < C.zA - 0.3);
  if (K === 'offroad') splits.push(-1.2);
  quad('glass', 'glass', c1, A(s), F(s), c2, [s, slopeOut, 0]);
  for (const z of splits) {
    const tz = Math.min(C.zF - 0.05, Math.max(cTop[2], z - (C.zA - C.zF) * 0.04));
    rod('body', K === 'sedan' ? 'skin' : 'trim', base(z), top(tz), 0.075, 0.045, [0, 0, 1]);
  }
  // door frame along the belt: outer ledge from glass to shoulder
  const zs = between(C.zC, C.zA);
  sheet('body', 'skin', zs.flatMap((z) => [[s * sh(z)[1], sh(z)[0], z], [base(z)[0] - s * 0.02, base(z)[1], z]]), zs.slice(1).map((_, j) => [2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2]), () => [s * 0.3, 1, 0]);
  const strip = K === 'sedan' || K === 'muscle' ? 'chrome' : 'trim';
  rod('body', strip, [c1[0] + s * 0.014, c1[1] + 0.006, c1[2]], [A(s)[0] + s * 0.014, A(s)[1] + 0.006, A(s)[2]], 0.02, 0.02, [0, 1, 0]);
});
quad('glass', 'glass', A(-1), A(1), F(1), F(-1), [0, 0.4, 1]);
if (S.trunk !== 'barn') quad(K === 'offroad' ? 'hatch' : 'glass', 'glass', CC(-1), CC(1), RR(1), RR(-1), [0, 0.4, -1]);
// cowl under the windscreen, with wipers
quad('body', 'trim', [-beltX(C.zA), A(1)[1], C.zA], [beltX(C.zA), A(1)[1], C.zA], [beltX(cowl), topY(cowl, 0.9) - 0.01, cowl + 0.09], [-beltX(cowl), topY(cowl, 0.9) - 0.01, cowl + 0.09], [0, 1, 0.3]);
for (const x of [0.12, -0.52]) { const p = (t, u) => { const a = lerp(A(-1), A(1), 0.5 + (x + u) / (2 * beltX(C.zA))), b = lerp(F(-1), F(1), 0.5 + (x + u) / (2 * beltX(C.zA))); const q = lerp(a, b, t); return [q[0], q[1] + 0.012, q[2] + 0.014]; }; rod('body', 'grille', p(0.03, 0), p(0.2, 0.42), 0.018, 0.012, [0, 1, 0]); }

// ---------------------------------------------------------------- tail: lid, tailgate, bed or cargo hold
const T0 = S.back;
if (S.trunk === 'lid') {
  const zc = C.zC + 0.03, lid = [-0.84, -0.42, 0, 0.42, 0.84], zs = between(T0, zc).filter((z) => z > T0 + 0.02 || z === T0);
  for (const e of [[-1, -0.84], [0.84, 1]]) deck('body', 'skin', zs, e);
  pivot('trunk', 0, topY(zc, 0), zc);
  deck('trunk', K === 'police' ? 'white' : 'skin', zs, lid, 0.003); // so the cruiser reads as black and white from behind too
  sheet('trunk', 'trim', zs.flatMap((z) => lid.map((t) => [t * sh(z)[1], topY(z, t) - 0.025, z])), zs.slice(1).flatMap((_, r) => [0, 1, 2, 3].map((c) => [r * 5 + c, r * 5 + c + 1, (r + 1) * 5 + c + 1, (r + 1) * 5 + c])), () => [0, -1, 0]);
  face(T0, -1);
  // the boot under it, trimmed in carpet
  const w = 0.62, y0 = 0.42, z0 = T0 + 0.08, z1 = zc - 0.06, yt = sh(T0)[0] - 0.02;
  const b = [[-w, y0, z0], [w, y0, z0], [w, y0, z1], [-w, y0, z1]], u = b.map(([x, , z]) => [x, yt, z]);
  both((q) => quad('body', 'trim', [q * w, yt, z0 - 0.06], [q * 0.86 * sh(z1)[1], yt, z0 - 0.06], [q * 0.86 * sh(z1)[1], yt, z1 + 0.08], [q * w, yt, z1 + 0.08], [0, 1, 0]));
  { const top = [-0.86, -0.42, 0, 0.42, 0.86].map((t) => [t * sh(zc)[1], topY(zc, t) - 0.003, zc - 0.012]); sheet('body', 'trim', [...top, ...top.map(([x, , z]) => [x, yt - 0.03, z])], [0, 1, 2, 3].map((k) => [k, k + 1, k + 6, k + 5]), () => [0, 0, -1]); } // shuts the boot off from the cabin
  // gutters from that ledge up to the deck, where the deck rises towards the window
  both((q) => zs.slice(1).forEach((z, i) => { const e = (k, y) => [q * 0.84 * sh(k)[1], y, k]; quad('body', 'trim', e(zs[i], yt - 0.03), e(z, yt - 0.03), e(z, topY(z, 0.84)), e(zs[i], topY(zs[i], 0.84)), [-q, 0, 0]); }));
  for (const [a, b2] of [[z0 - 0.07, z0], [z1, z1 + 0.08]]) quad('body', 'trim', [-w, yt, a], [w, yt, a], [w, yt, b2], [-w, yt, b2], [0, 1, 0]);
  sheet('body', 'carpet', [...b, ...u], [[0, 1, 2, 3], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], ([x, y, z]) => [-x * (Math.abs(x) > 0.5 ? 1 : 0), y < 0.43 ? 1 : 0, Math.abs(x) > 0.5 ? 0 : (z0 + z1) / 2 - z]);
}
if (S.trunk === 'gate') {
  const [ys, w] = sh(T0), yh = S.sill + 0.16, e = 0.74 / w;
  for (const k of [[-1, -e], [e, 1]]) deck('body', 'skin', [T0, C.zC], k);
  both((s) => quad('body', 'skin', [s * w, ys, T0], [s * 0.74, ys, T0], [s * 0.74, S.sill, T0], [s * sideX(T0, S.sill), S.sill, T0], [0, 0, -1]));
  quad('body', 'skin', [-0.74, S.sill, T0], [0.74, S.sill, T0], [0.74, yh, T0], [-0.74, yh, T0], [0, 0, -1]);
  box('body', 'floorboard', 1.5, 0.03, 0.62, 0, 0.66, T0 + 0.33, 0); both((s) => box('body', 'liner', 0.03, 0.6, 1.35, s * 0.76, 0.85, T0 + 0.7, 0)); // the load bay
  pivot('trunk', 0, yh, T0);
  deck('trunk', 'skin', [T0, C.zC], [-e, 0, e]); // the sill goes down with the gate
  box('trunk', 'skin', 1.46, ys - yh, 0.05, 0, (ys + yh) / 2, T0 + 0.005, 0.01);
  box('trunk', 'inB', 1.3, ys - yh - 0.12, 0.01, 0, (ys + yh) / 2, T0 + 0.036);
  // spare wheel on the gate
  turned('trunk', 'tyre', 'z', [-0.12, 0.98, T0 - 0.24], [[0, 0.3], [0.03, 0.37], [0.18, 0.37], [0.21, 0.3]], 16);
  turned('trunk', 'white', 'z', [-0.12, 0.98, T0 - 0.262], [[0, 0.2], [0.03, 0.24]], 12);
  turned('trunk', 'accent', 'z', [-0.12, 0.98, T0 - 0.275], [[0, 0.09], [0.02, 0.1]], 10);
}
if (S.trunk === 'bed') {
  const z0 = T0, z1 = C.zC - 0.08, w = 0.92, fl = 0.7, ys = (z) => sh(z)[0];
  both((s) => {
    quad('body', 'skin', [s * sh(z0)[1], ys(z0), z0], [s * sh(z1)[1], ys(z1), z1], [s * w, ys(z1), z1], [s * w, ys(z0), z0], [0, 1, 0]);
    quad('body', 'liner', [s * w, ys(z0), z0], [s * w, ys(z1), z1], [s * w, fl, z1], [s * w, fl, z0], [-s, 0, 0]);
    box('body', 'liner', 0.17, 0.16, 0.86, s * (w - 0.085), fl + 0.08, S.ax[0], 0.03);
    box('body', 'trim', 0.07, 0.025, z1 - z0 - 0.06, s * 0.945, ys(z0) + 0.012, (z0 + z1) / 2, 0.006); // bed rail caps
    quad('body', 'skin', [s * sideX(z0, S.sill), S.sill, z0], [s * sh(z0)[1], ys(z0), z0], [s * (w - 0.02), ys(z0), z0], [s * (w - 0.02), S.sill, z0], [0, 0, -1]);
  });
  quad('body', 'liner', [-w, fl, z0], [w, fl, z0], [w, fl, z1], [-w, fl, z1], [0, 1, 0]);
  for (let i = -4; i <= 4; i++) box('body', 'floorboard', 0.05, 0.012, z1 - z0 - 0.04, i * 0.17, fl + 0.006, (z0 + z1) / 2);
  quad('body', 'liner', [-w, fl, z1], [w, fl, z1], [w, ys(z1), z1], [-w, ys(z1), z1], [0, 0, -1]);
  quad('body', 'skin', [-w, S.sill, z0], [w, S.sill, z0], [w, fl, z0], [-w, fl, z0], [0, 0, -1]);
  quad('body', 'skin', [-0.96, C.yb, C.zC], [0.96, C.yb, C.zC], [0.96, C.yb - 0.02, z1], [-0.96, C.yb - 0.02, z1], [0, 1, -0.2]);
  quad('body', 'skin', [-w, C.yb, z1], [w, C.yb, z1], [w, C.yb + 0.03, C.zC], [-w, C.yb + 0.03, C.zC], [0, 0.6, -1]);
  pivot('trunk', 0, fl - 0.01, z0 + 0.02);
  box('trunk', 'skin', w * 2 - 0.03, ys(z0) - fl + 0.01, 0.05, 0, (ys(z0) + fl) / 2, z0 + 0.02, 0.01);
  box('trunk', 'skin', w * 2 - 0.4, 0.17, 0.02, 0, (ys(z0) + fl) / 2, z0 - 0.012, 0.012);
  box('trunk', 'grille', 0.22, 0.05, 0.02, 0, ys(z0) - 0.06, z0 - 0.014, 0.006);
  // roll bar with spot lamps behind the cab
  both((s) => { rod('body', 'trim', [s * 0.8, ys(z1), z1 - 0.12], [s * 0.66, 1.82, z1 - 0.12], 0.065, 0.065, [0, 0, 1], 0.015); rod('body', 'trim', [s * 0.7, 1.62, z1 - 0.12], [s * 0.86, ys(z1), z1 - 0.6], 0.05, 0.05, [0, 0, 1], 0.012); });
  rod('body', 'trim', [-0.68, 1.82, z1 - 0.12], [0.68, 1.82, z1 - 0.12], 0.065, 0.065, [0, 0, 1], 0.015);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) { turned('body', 'grille', 'z', [x, 1.92, z1 - 0.18], [[0, 0.05], [0.1, 0.085]], 10); turned('body', 'head', 'z', [x, 1.92, z1 - 0.08], [[0, 0.075], [0.012, 0.07]], 10); }
}
if (S.hold) { // van and box truck: a lined hold behind barn doors
  const H = S.hold, van = K === 'van', z0 = H.z0 ?? T0, z1 = H.z1, w = van ? 0.925 : 1.06, top = H.top ?? C.yr - 0.03, zc = (z0 + z1) / 2, d = z1 - z0, m = van ? 'skin' : 'white';
  quad('body', 'floorboard', [-w, H.floor, z0], [w, H.floor, z0], [w, H.floor, z1], [-w, H.floor, z1], [0, 1, 0]);
  both((s) => quad('body', 'liner', [s * w, H.floor, z0], [s * w, H.floor, z1], [s * w, top - 0.04, z1], [s * w, top - 0.04, z0], [-s, 0, 0]));
  quad('body', 'liner', [-w, H.floor, z1 - 0.03], [w, H.floor, z1 - 0.03], [w, top - 0.04, z1 - 0.03], [-w, top - 0.04, z1 - 0.03], [0, 0, -1]);
  quad('body', 'liner', [-w, top - 0.04, z0], [w, top - 0.04, z0], [w, top - 0.04, z1], [-w, top - 0.04, z1], [0, -1, 0]);
  box('body', 'lamp', 0.12, 0.02, 1.2, 0, top - 0.055, zc);
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) box('body', 'trim', 0.02, top - H.floor - 0.1, 0.04, s * (w - 0.006), (top + H.floor) / 2 - 0.03, z0 + 0.3 + k * (d - 0.5) / 5);
  if (van) for (let row = 0; row < 3; row++) for (const cx of [-0.47, 0.47]) { // painted pallet bays
    const cz = z0 + 0.57 + row * 0.95;
    for (const [bw, bd, ox, oz] of [[0.88, 0.025, 0, -0.44], [0.88, 0.025, 0, 0.44], [0.025, 0.88, -0.44, 0], [0.025, 0.88, 0.44, 0]]) box('body', 'slot', bw, 0.004, bd, cx + ox, H.floor + 0.005, cz + oz);
  }
  const ow = van ? C.wb : 1.12, y0 = van ? H.floor - 0.03 : H.floor - 0.045;
  if (van) {
    // the panel under the doors, the posts beside them and tubs over the rear wheels
    quad('body', 'skin', [-sideX(T0, S.sill), S.sill, T0], [sideX(T0, S.sill), S.sill, T0], [sideX(T0, H.floor), H.floor, T0], [-sideX(T0, H.floor), H.floor, T0], [0, 0, -1]);
    both((s) => { quad('body', 'skin', [s * sideX(T0, H.floor), H.floor, T0], [s * w, H.floor, T0], [s * w, C.yb, T0], [s * sideX(T0, C.yb), C.yb, T0], [0, 0, -1]); quad('body', 'skin', [s * C.wb, C.yb, T0], [s * w, C.yb, T0], [s * w, C.yr, T0], [s * C.wr, C.yr, T0], [0, 0, -1]); box('body', 'liner', 0.36, 0.2, 0.92, s * (w - 0.18), H.floor + 0.1, S.ax[0], 0.03); });
    quad('body', 'skin', [-C.wr, C.yr, T0], [C.wr, C.yr, T0], [C.wr, top - 0.04, T0], [-C.wr, top - 0.04, T0], [0, 0, -1]);
  } else {
    both((s) => { quad('body', m, [s * ow, y0, z0], [s * ow, y0, z1], [s * ow, top, z1], [s * ow, top, z0], [s, 0, 0]); quad('body', m, [s * ow, y0, z0], [s * w, y0, z0], [s * w, top, z0], [s * ow, top, z0], [0, 0, -1]); });
    quad('body', m, [-ow, top, z0], [ow, top, z0], [ow, top, z1], [-ow, top, z1], [0, 1, 0]);
    quad('body', m, [-ow, y0, z1], [ow, y0, z1], [ow, top, z1], [-ow, top, z1], [0, 0, 1]);
    quad('body', 'trim', [-ow, y0, z0], [ow, y0, z0], [ow, y0, z1], [-ow, y0, z1], [0, -1, 0]);
    for (const y of [y0 + 0.03, top]) both((s) => rod('body', 'chrome', [s * ow, y, z0], [s * ow, y, z1], 0.05, 0.05, [0, 1, 0], 0.01));
    both((s) => { for (const z of [z0, z1]) rod('body', 'chrome', [s * ow, y0, z], [s * ow, top, z], 0.05, 0.05, [0, 0, 1], 0.01); });
    rod('body', 'chrome', [-ow, top, z0], [ow, top, z0], 0.05, 0.05, [0, 1, 0], 0.01);
    // chassis: rails, tank, side guards and mudflaps
    both((s) => { box('body', 'trim', 0.12, 0.2, 3.9, s * 0.42, 0.86, -0.7); box('body', 'trim', 0.3, 0.05, 0.1, s * 0.9, 0.98, -0.2); box('body', 'grille', 0.03, 0.42, 0.46, s * 0.86, 0.6, -2.5 + 0.12); });
    turned('body', 'chrome', 'z', [0.82, 0.7, -0.75], [[0, 0.2], [0.03, 0.22], [0.87, 0.22], [0.9, 0.2]], 12);
    box('body', 'trim', 0.36, 0.36, 0.7, -0.82, 0.72, -0.35, 0.02);
    for (const x of [-0.95, -0.15, 0, 0.15, 0.95]) box('body', 'tail', 0.1, 0.06, 0.04, x, top + 0.02, z0 - 0.03);
    prism('body', m, [[z1 + 0.02, 2.24], [z1 + 0.98, 2.24], [z1 + 0.36, top]], -0.88, 0.88, 0.02); // wind deflector on the cab
    turned('body', 'accent', 'y', [0.6, C.yr + 0.05, 1.8], [[0, 0.03], [0.06, 0.03]], 6);
  }
  both((s) => {
    const g = s > 0 ? 'door_l' : 'door_r', e = van ? 0.955 : ow - 0.02, h = top - y0 - 0.02, cx = s * e / 2;
    pivot(g, s * e, y0, z0 - 0.035);
    box(g, m, e - 0.012, h, 0.045, cx, y0 + h / 2 + 0.01, z0 - 0.035, 0.008);
    box(g, 'liner', e - 0.1, h - 0.12, 0.01, cx, y0 + h / 2 + 0.01, z0 - 0.01);
    if (van) box(g, 'glass', e - 0.3, 0.36, 0.012, cx, top - 0.32, z0 - 0.062);
    rod(g, 'chrome', [s * 0.09, y0 + 0.12, z0 - 0.07], [s * 0.09, y0 + h - 0.12, z0 - 0.07], 0.025, 0.025, [1, 0, 0]);
    box(g, 'chrome', 0.05, 0.05, 0.05, s * 0.16, y0 + h * 0.4, z0 - 0.075, 0.01);
    for (const t of [0.12, 0.5, 0.88]) box(g, 'chrome', 0.1, 0.05, 0.03, s * (e - 0.05), y0 + h * t, z0 - 0.065, 0.006);
  });
}
if (K === 'tow_truck') { face(T0, -1); quad('body', 'skin', [-0.96, 1.22, T0], [0.96, 1.22, T0], [beltX(T0), C.yb + 0.02, T0], [-beltX(T0), C.yb + 0.02, T0], [0, 0, -1]); }
if (K === 'truck') { face(S.back, -1); quad('body', 'skin', [-0.97, 1.32, 1.2], [0.97, 1.32, 1.2], [0.9, 1.33, 1.2], [-0.9, 1.33, 1.2], [0, 0, -1]); }

// ---------------------------------------------------------------- outside details
const onSide = (s, z, y, o = 0.004) => [s * (sideX(z, y) + o), y, z];
/** A stripe w wide that follows the flank from z0 to z1 */
const stripe = (m, s, z0, z1, y, w) => { const p = between(z0, z1).map((z) => onSide(s, z, y, 0.006)); p.slice(1).forEach((q, i) => rod('body', m, p[i], q, w, 0.01, [0, 1, 0])); };
// these two leave the factory with no stripe: `pin` shows once its owner pays for one (#949, render/roadVehicles.ts)
if (K === 'sedan') both((s) => { stripe('pin', s, -2.02, 2.02, 0.765, 0.05); stripe('pin', s, -2.02, 2.02, 0.705, 0.014); });
if (K === 'exotic') both((s) => { stripe('pin', s, -1.95, 0.5, 0.7, 0.075); const p = between(0.5, 1.72).map((z) => onSide(s, z, 0.7 - Math.max(0, z - 1.1) * 0.24, 0.008)); p.slice(1).forEach((q, i) => rod('body', 'pin', p[i], q, 0.075, 0.01, [0, 1, 0])); });
both((s) => {
  for (const z of S.doors) { // door shut lines
    const y0 = arches.reduce((y, a) => Math.abs(z - a) < R ? Math.max(y, S.r + Math.sqrt(R * R - (z - a) ** 2) + 0.03) : y, S.sill + 0.04), ys = sh(z)[0];
    const ps = [y0, S.crease, ys].filter((y, i, l) => !i || y > l[0] + 0.03).map((y) => onSide(s, z, y));
    ps.slice(1).forEach((p, i) => rod('body', 'grille', ps[i], p, 0.012, 0.006, [0, 0, 1]));
  }
  const under = [Math.max(S.doors.at(-1), ...arches.map((a) => a < 0.6 ? a + chord + 0.02 : -9)), Math.min(S.doors[0], ...arches.map((a) => a > 0.6 ? a - chord - 0.02 : 9))];
  rod('body', 'grille', onSide(s, under[0], S.sill + 0.05), onSide(s, under[1], S.sill + 0.05), 0.012, 0.006, [0, 1, 0]);
  const hy = Math.min(sh(S.doors[1])[0] - 0.09, S.crease + 0.22);
  for (const z of S.doors.slice(1).map((d) => d + 0.13)) if (z < S.doors[0] - 0.4) box('body', K === 'coupe' || K === 'exotic' || K === 'police' ? 'trim' : 'chrome', 0.025, 0.035, 0.15, onSide(s, z, hy)[0] + s * 0.01, hy, z, 0.006);
  // mirrors
  const mz = C.zA - (S.hold ? 0.12 : 0.2), my = C.yb + (S.hold ? 0.3 : 0.1), mx = (sh(mz)[1] + (S.hold ? 0.2 : 0.12)), mm = K === 'sedan' || K === 'muscle' || work ? 'chrome' : 'trim', mh = S.hold ? 0.34 : 0.115;
  box('body', mm, S.hold ? 0.17 : 0.19, mh, 0.07, s * mx, my, mz, 0.015);
  box('body', 'mirror', S.hold ? 0.14 : 0.16, mh - 0.03, 0.008, s * mx, my, mz - 0.038);
  rod('body', mm, [s * (sh(mz)[1] - 0.1), my - 0.07, mz + 0.02], [s * (mx - 0.05), my - 0.02, mz], 0.035, 0.025, [0, 1, 0]);
  // front side marker
  const low = work || K === 'offroad' ? 0.14 : 0; // clear of their side stripes
  const fz = half - 0.24; box('body', s > 0 ? 'turnL' : 'turnR', 0.012, 0.055, 0.16, onSide(s, fz, sh(fz)[0] - 0.17 - low)[0], sh(fz)[0] - 0.17 - low, fz);
  if (T0 < -1) { const rz = T0 + 0.22; box('body', 'tail', 0.012, 0.055, 0.14, onSide(s, rz, sh(rz)[0] - 0.2 - low)[0], sh(rz)[0] - 0.2 - low, rz); }
});
// bumpers wrap round the corners
const bump = (end, y, h, d, mat, out = 0.05, back = 0.3) => { const w = sh(end)[1] + S.bulge, k = Math.sign(end - (T0 + half) / 2), w2 = sideX(end - k * back, y) + 0.02; const p = [[w2, end - k * back], [w - 0.01, end + k * (out - 0.045)], [w * 0.8, end + k * out], [-w * 0.8, end + k * out], [-(w - 0.01), end + k * (out - 0.045)], [-w2, end - k * back]]; wrap('body', mat, k > 0 ? p : p.map(([x, z]) => [-x, z]), y, h, d); };
const lampF = (x, y, w, h, m = 'head', z = half) => { box('body', 'chrome', w + 0.03, h + 0.03, 0.03, x, y, z + 0.004, 0.006); box('body', m, w, h, 0.03, x, y, z + 0.014, 0.006); };
const roundLamp = (x, y, r) => { turned('body', 'chrome', 'z', [x, y, half - 0.01], [[0, r + 0.02], [0.03, r + 0.02]], 14); turned('body', 'head', 'z', [x, y, half + 0.015], [[0, r], [0.018, r * 0.8]], 14); };
const tailF = (x, y, w, h, m = 'tail', z = T0, g = 'body') => box(g, m, w, h, 0.03, x, y, z - 0.012, 0.006);
const plate = (y, z, g = 'body') => { box(g, 'plate', 0.32, 0.15, 0.012, 0, y, z); box(g, 'accent', 0.32, 0.03, 0.004, 0, y + 0.055, z + (z < 0 ? -0.007 : 0.007)); box(g, 'grille', 0.24, 0.05, 0.004, 0, y - 0.015, z + (z < 0 ? -0.007 : 0.007)); };
const bars = (w, h, y, n, m = 'chrome', horizontal = false) => { box('body', 'grille', w, h, 0.02, 0, y, half + 0.004); for (let i = 0; i < n; i++) horizontal ? box('body', m, w, 0.012, 0.02, 0, y - h / 2 + (i + 0.5) * h / n, half + 0.018) : box('body', m, 0.012, h, 0.02, -w / 2 + (i + 0.5) * w / n, y, half + 0.018); };
const pipes = (xs, y = S.sill - 0.02, r = 0.035) => xs.forEach((x) => { turned('body', 'chrome', 'z', [x, y, T0 - 0.09], [[0, r], [0.3, r]], 8); turned('body', 'grille', 'z', [x, y, T0 - 0.094], [[0, r * 0.7], [0.01, r * 0.7]], 8); });

if (K === 'coupe') {
  bump(half, 0.4, 0.24, 0.1, 'skin', 0.05); bump(T0, 0.42, 0.24, 0.1, 'skin', 0.05);
  bump(half, 0.41, 0.045, 0.115, 'trim', 0.055); bump(T0, 0.43, 0.045, 0.115, 'trim', 0.055);
  wrap('body', 'trim', [[0.82, half - 0.3], [0.72, half + 0.05], [-0.72, half + 0.05], [-0.82, half - 0.3]], 0.25, 0.09, 0.06);
  box('body', 'grille', 0.62, 0.07, 0.02, 0, 0.565, half + 0.004);
  both((s) => { lampF(s * 0.5, 0.565, 0.24, 0.06); lampF(s * 0.68, 0.565, 0.07, 0.06, s > 0 ? 'turnL' : 'turnR');
    // pop-up lamp lids
    const z = 1.72; box('body', 'grille', 0.36, 0.006, 0.24, s * 0.5, topY(z, 0.6) + 0.004, z, 0, 0.12); box('body', 'skin', 0.34, 0.012, 0.22, s * 0.5, topY(z, 0.6) + 0.008, z, 0.004, 0.12);
    box('body', 'trim', 0.03, 0.055, 2.0 - 0.18, onSide(s, 0, 0.53)[0], 0.53, 0.0, 0.008); // rubbing strip
    box('body', 'accent', 0.008, 0.02, 1.8, onSide(s, 0, 0.6)[0], 0.6, 0);
    for (let i = 0; i < 4; i++) box('body', 'grille', 0.01, 0.025, 0.2, onSide(s, 0.76, 0.66 + 0.0)[0] - s * 0.002, 0.63 + i * 0.035, 0.8);
    tailF(s * 0.46, 0.67, 0.52, 0.13);
    rod('trunk', 'skin', [s * 0.6, 0.86, T0 + 0.16], [s * 0.6, 1.0, T0 + 0.1], 0.1, 0.03, [0, 0, 1]); });
  for (const i of [-1, 1]) box('body', 'grille', 1.5, 0.01, 0.012, 0, 0.67 + i * 0.022, T0 - 0.03);
  box('trunk', 'skin', 1.5, 0.035, 0.24, 0, 1.01, T0 + 0.1, 0.012, -0.08);
  box('body', 'grille', 0.36, 0.012, 0.3, 0, topY(1.0, 0) + 0.006, 1.02, 0, 0.05); // hood vent
  for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.17, a = lerp(CC(1), RR(1), t); box('body', 'trim', a[0] * 2 - 0.1, 0.012, 0.11, 0, a[1] + 0.035, a[2] - 0.02, 0.004, 0.1); } // rear louvres
  plate(0.42, T0 - 0.115); pipes([-0.55, -0.45]);
}
if (K === 'sedan' || K === 'police') {
  const p = K === 'police', gy = sh(half)[0] - 0.16, m = p ? 'trim' : 'chrome';
  bump(half, 0.44, 0.15, 0.12, m, 0.08); bump(T0, 0.46, 0.15, 0.12, m, 0.08);
  bump(half, 0.44, 0.045, 0.13, 'trim', 0.085); bump(T0, 0.46, 0.045, 0.13, 'trim', 0.085);
  bars(0.66, 0.2, gy, p ? 5 : 15, p ? 'trim' : 'chrome', p);
  if (!p) { box('body', 'chrome', 0.72, 0.03, 0.04, 0, gy + 0.115, half + 0.012, 0.006); box('body', 'chrome', 0.025, 0.07, 0.02, 0, topY(half - 0.05, 0) + 0.03, half - 0.05, 0.004); }
  both((s) => { lampF(s * 0.46, gy + 0.01, 0.19, 0.13); lampF(s * 0.67, gy + 0.01, 0.17, 0.13); lampF(s * 0.56, gy - 0.105, 0.38, 0.045, s > 0 ? 'turnL' : 'turnR');
    tailF(s * 0.6, 0.76, p ? 0.44 : 0.4, p ? 0.2 : 0.17); tailF(s * (p ? 0.335 : 0.44), 0.76, 0.07, p ? 0.2 : 0.11, 'plate', T0 - 0.004); if (!p) box('body', m, 0.44, 0.012, 0.03, s * 0.6, 0.76, T0 - 0.022);
    box('body', p ? 'trim' : 'chrome', 0.02, 0.035, 1.7, onSide(s, 0, 0.6)[0], 0.6, 0, 0.005);
    if (!p) { box('body', 'chrome', 0.02, 0.03, 0.42, onSide(s, 1.98, 0.6)[0] - s * 0.006, 0.6, 1.97, 0.005); box('body', 'chrome', 0.02, 0.03, 0.36, onSide(s, -1.95, 0.6)[0], 0.6, -1.95, 0.005); box('body', 'chrome', 0.015, 0.03, 1.86, onSide(s, 0, 0.3)[0], 0.3, 0, 0.004); }
  });
  if (p) {
    both((s) => { // white doors and roof, gold shield
      const zs = [S.doors[2] + 0.02, S.doors[0] - 0.02], ys = [S.sill + 0.06, S.crease, sh(0)[0] - 0.012];
      const v = zs.flatMap((z) => ys.map((y) => onSide(s, z, y, 0.002)));
      sheet('body', 'white', v, [[0, 1, 4, 3], [1, 2, 5, 4]], () => [s, 0, 0]);
      const x = onSide(s, 0.2, 0.75, 0.008)[0];
      sheet('body', 'accent', [[x, 0.84, 0.12], [x, 0.84, 0.3], [x, 0.76, 0.31], [x, 0.68, 0.21], [x, 0.76, 0.11]], [[0, 1, 2, 3, 4]], () => [s, 0, 0]);
      turned('body', 'chrome', 'z', [s * 0.8, 1.1, 0.72], [[0, 0.03], [0.09, 0.065]], 10); turned('body', 'head', 'z', [s * 0.8, 1.1, 0.81], [[0, 0.058], [0.008, 0.05]], 10); // spot lamps
    });
    box('body', 'white', C.wr * 2 - 0.02, 0.012, C.zF - C.zR - 0.04, 0, C.yr + roofT + 0.024, (C.zF + C.zR) / 2, 0.004);
    const bz = -0.28, by = C.yr + 0.14; box('body', 'trim', 1.2, 0.04, 0.26, 0, C.yr + 0.09, bz, 0.01);
    box('body', 'sirenL', 0.5, 0.11, 0.24, 0.33, by + 0.02, bz, 0.02); box('body', 'sirenR', 0.5, 0.11, 0.24, -0.33, by + 0.02, bz, 0.02); box('body', 'chrome', 0.15, 0.09, 0.2, 0, by + 0.01, bz, 0.01);
    both((s) => { box('body', 'trim', 0.06, 0.42, 0.07, s * 0.26, 0.58, half + 0.17, 0.012); rod('body', 'trim', [s * 0.26, 0.42, half + 0.15], [s * 0.26, 0.42, half - 0.05], 0.05, 0.05); });
    for (const y of [0.52, 0.72]) box('body', 'trim', 0.72, 0.05, 0.05, 0, y, half + 0.17, 0.01);
    rod('body', 'trim', [-0.5, 0.95, T0 + 0.45], [-0.5, 1.75, T0 + 0.3], 0.012); // whip aerial
  }
  plate(0.7, T0 - 0.02); pipes([-0.5]);
}
if (K === 'muscle') {
  const gy = 0.66;
  bump(half, 0.45, 0.11, 0.1, 'chrome', 0.07); bump(T0, 0.48, 0.11, 0.1, 'chrome', 0.07);
  box('body', 'grille', 1.42, 0.21, 0.02, 0, gy, half + 0.004); for (let i = 0; i < 5; i++) box('body', 'trim', 1.4, 0.01, 0.018, 0, gy - 0.08 + i * 0.04, half + 0.016);
  for (const y of [gy - 0.11, gy + 0.11]) box('body', 'chrome', 1.46, 0.018, 0.035, 0, y, half + 0.012, 0.004);
  both((s) => { roundLamp(s * 0.62, gy, 0.075); roundLamp(s * 0.43, gy, 0.075);
    for (const x of [0.3, 0.46, 0.62]) { box('body', 'chrome', 0.15, 0.17, 0.02, s * x, 0.71, T0 - 0.004, 0.004); tailF(s * x, 0.71, 0.12, 0.14, 'tail', T0 - 0.008); }
    lampF(s * 0.6, 0.35, 0.16, 0.05, s > 0 ? 'turnL' : 'turnR');
    for (const y of [0.72, 0.76]) stripe('accent', s, -0.42, 0.95, y, 0.022);
    for (let i = 0; i < 3; i++) box('body', 'grille', 0.012, 0.13, 0.03, onSide(s, -0.78 - i * 0.07, 0.8)[0], 0.8, -0.78 - i * 0.07); // hip gills
    // twin stripes over hood, roof and tail
    for (const [g, z0, z1, f] of [['body', cowl + 0.12, half - 0.04, (z) => topY(z, 0.15) + (z < half - 0.2 ? 0.045 : 0)], ['body', C.zR + 0.01, C.zF - 0.01, () => C.yr + roofT + 0.028], ['trunk', T0 + 0.02, C.zC, (z) => topY(z, 0.15)]]) {
      const zs = [z0, ...hoodZ.concat(S.line.map((q) => q[0])).filter((z) => z > z0 + 0.03 && z < z1 - 0.03).filter((z, i, l) => l.indexOf(z) === i).sort((a, b) => a - b), z1];
      sheet(g, 'accent', zs.flatMap((z) => [[s * 0.05, f(z) + 0.012, z], [s * 0.21, f(z) + 0.01, z]]), zs.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]);
    } });
  prism('body', 'grille', [[0.95, topY(0.95, 0) + 0.03], [1.5, topY(1.5, 0) + 0.03], [1.46, topY(1.46, 0) + 0.13], [1.0, topY(1.0, 0) + 0.15]], -0.2, 0.2, 0.02); // shaker scoop
  box('body', 'chrome', 0.34, 0.05, 0.02, 0, topY(1.48, 0) + 0.085, 1.5);
  box('trunk', 'skin', 1.56, 0.03, 0.2, 0, topY(T0 + 0.1, 0) + 0.06, T0 + 0.08, 0.01, -0.25); both((s) => box('trunk', 'skin', 0.05, 0.06, 0.14, s * 0.6, topY(T0 + 0.1, 0) + 0.02, T0 + 0.1));
  both((s) => rod('body', 'chrome', [s * 0.86, 0.24, -0.6], [s * 0.86, 0.24, 0.75], 0.07, 0.07, [0, 1, 0], 0.018)); // side pipes
  plate(0.47, T0 - 0.13); pipes([-0.5, 0.5], 0.27, 0.045);
}
if (K === 'exotic') {
  wrap('body', 'skin', [[0.88, half - 0.5], [0.78, half + 0.02], [0.5, half + 0.08], [-0.5, half + 0.08], [-0.78, half + 0.02], [-0.88, half - 0.5]], 0.28, 0.15, 0.12, 0.025);
  wrap('body', 'trim', [[0.88, half - 0.46], [0.8, half + 0.05], [0.5, half + 0.12], [-0.5, half + 0.12], [-0.8, half + 0.05], [-0.88, half - 0.46]], 0.185, 0.035, 0.12, 0.008);
  box('body', 'grille', 0.8, 0.06, 0.03, 0, 0.28, half + 0.14); wrap('body', 'trim', [[-0.95, T0 + 0.3], [-0.9, T0 - 0.03], [0.9, T0 - 0.03], [0.95, T0 + 0.3]], 0.34, 0.22, 0.1, 0.02);
  // pop-up headlamps, up
  both((s) => { const z = 1.72, y = topY(z, 0.6) + 0.045; box('body', 'skin', 0.32, 0.12, 0.2, s * 0.58, y, z, 0.015); box('body', 'trim', 0.29, 0.1, 0.02, s * 0.58, y, z + 0.1, 0.005); box('body', 'head', 0.25, 0.075, 0.02, s * 0.58, y, z + 0.112, 0.005); });
  both((s) => { lampF(s * 0.6, 0.285, 0.18, 0.045, 'head', half + 0.055); lampF(s * 0.6, 0.395, 0.1, 0.03, s > 0 ? 'turnL' : 'turnR', half);
    const z = 1.52; box('body', 'grille', 0.42, 0.006, 0.28, s * 0.48, topY(z, 0.55) + 0.02, z, 0, 0.35); box('body', 'skin', 0.4, 0.014, 0.26, s * 0.48, topY(z, 0.55) + 0.026, z, 0.004, 0.35);
    // long side strakes feeding a dark intake
    const f = []; const v = []; for (const zz of [-0.78, 0.42]) for (const y of [0.4, 0.48, 0.66]) v.push(onSide(s, zz, y, 0.003)); sheet('body', 'grille', v, [[0, 1, 4, 3], [1, 2, 5, 4]], () => [s, 0, 0]);
    for (let i = 0; i < 5; i++) { const y = 0.42 + i * 0.055; rod('body', 'skin', onSide(s, -0.8, y, 0.035), onSide(s, 0.44, y, 0.004), 0.026, 0.03, [0, 1, 0]); }
    box('body', 'grille', 0.78, 0.17, 0.02, s * 0.44, 0.68, T0 - 0.003); tailF(s * 0.62, 0.68, 0.34, 0.12, 'tail', T0 - 0.004); tailF(s * 0.4, 0.68, 0.08, 0.12, s > 0 ? 'turnL' : 'turnR', T0 - 0.004);
    rod('trunk', 'trim', [s * 0.62, 0.88, T0 + 0.3], [s * 0.66, 1.12, T0 + 0.08], 0.16, 0.03, [0, 0, 1]); box('trunk', 'skin', 0.03, 0.12, 0.34, s * 0.93, 1.13, T0 + 0.08, 0.008); });
  for (let i = 0; i < 6; i++) box('body', 'trim', 1.56, 0.014, 0.03, 0, 0.61 + i * 0.028, T0 - 0.03);
  box('trunk', 'skin', 1.84, 0.035, 0.32, 0, 1.14, T0 + 0.08, 0.012, -0.1);
  for (let i = 0; i < 6; i++) { const a = lerp(CC(1), RR(1), 0.05 + i * 0.16); box('body', 'trim', a[0] * 2 - 0.08, 0.014, 0.13, 0, a[1] + 0.03, a[2] - 0.02, 0.004, 0.12); }
  for (let i = 0; i < 4; i++) box('trunk', 'grille', 1.0, 0.008, 0.06, 0, topY(-1.4 - i * 0.12, 0) + 0.008, -1.4 - i * 0.12);
  plate(0.45, T0 - 0.09); pipes([-0.3, -0.2, 0.2, 0.3], 0.25, 0.04);
}
if (K === 'offroad') {
  const gy = 0.9;
  box('body', 'trim', 1.86, 0.14, 0.16, 0, 0.6, half + 0.1, 0.02); box('body', 'trim', 1.8, 0.12, 0.14, 0, 0.6, T0 - 0.08, 0.02);
  bars(1.0, 0.24, gy, 7); both((s) => { roundLamp(s * 0.65, gy + 0.01, 0.1); lampF(s * 0.65, gy - 0.16, 0.18, 0.05, s > 0 ? 'turnL' : 'turnR');
    tailF(s * 0.82, 0.92, 0.1, 0.26); tailF(s * 0.82, 0.75, 0.1, 0.07, s > 0 ? 'turnL' : 'turnR');
    rod('body', 'trim', [s * 0.45, 0.55, half + 0.18], [s * 0.45, 1.12, half + 0.16], 0.055, 0.055, [0, 0, 1], 0.014);
    box('body', 'trim', 0.18, 0.05, 1.5, s * 0.98, 0.45, 0.03, 0.012); // steps
    const lo = [0.66, 0.74]; for (const [m, y] of [['accent', 0.93], ['white', 0.99]]) stripe(m, s, -1.9, 1.92, y, 0.035);
    rod('body', 'trim', [s * 0.68, 1.95, -1.6], [s * 0.68, 1.95, 0.2], 0.035); for (const z of [-1.6, -0.7, 0.2]) rod('body', 'trim', [s * 0.68, 1.84, z], [s * 0.68, 1.95, z], 0.03); });
  for (const z of [-1.6, -1.15, -0.7, -0.25, 0.2]) rod('body', 'trim', [-0.68, 1.95, z], [0.68, 1.95, z], 0.03);
  rod('body', 'trim', [-0.45, 1.12, half + 0.16], [0.45, 1.12, half + 0.16], 0.055, 0.055, [0, 0, 1], 0.014);
  for (const x of [-0.45, -0.15, 0.15, 0.45]) { turned('body', 'grille', 'z', [x, 2.0, 0.24], [[0, 0.05], [0.09, 0.085]], 10); turned('body', 'head', 'z', [x, 2.0, 0.33], [[0, 0.075], [0.012, 0.07]], 10); }
  turned('body', 'grille', 'x', [-0.24, 0.62, half + 0.2], [[0, 0.06], [0.48, 0.06]], 10); // winch
  box('body', 'wood', 0.5, 0.2, 0.34, -0.28, 2.07, -1.2, 0.01); turned('body', 'accent', 'z', [0.3, 2.09, -1.45], [[0, 0.1], [0.7, 0.1]], 10); // box and bedroll on the rack
  plate(0.62, T0 - 0.16); pipes([-0.6], 0.42);
}
if (K === 'pickup') {
  const gy = 0.84;
  bump(half, 0.56, 0.17, 0.13, 'chrome', 0.09); box('body', 'chrome', 1.9, 0.15, 0.2, 0, 0.55, T0 - 0.05, 0.02); box('body', 'trim', 0.8, 0.02, 0.13, 0, 0.632, T0 - 0.08);
  bars(1.14, 0.25, gy, 3, 'chrome', true); box('body', 'chrome', 1.7, 0.025, 0.035, 0, gy + 0.14, half + 0.01, 0.004); box('body', 'accent', 0.16, 0.06, 0.02, 0, gy, half + 0.035, 0.006);
  both((s) => { lampF(s * 0.69, gy + 0.035, 0.2, 0.15); lampF(s * 0.69, gy - 0.095, 0.2, 0.06, s > 0 ? 'turnL' : 'turnR');
    tailF(s * 0.95, 0.88, 0.07, 0.3); tailF(s * 0.95, 0.68, 0.07, 0.09, s > 0 ? 'turnL' : 'turnR');
    for (const [z0, z1] of [[-2.52, -2.06], [-1.12, 1.14], [2.1, 2.5]]) { stripe('white', s, z0, z1, 0.93, 0.07); stripe('accent', s, z0, z1, 0.87, 0.03); }
    rod('body', 'chrome', [s * 0.95, 0.44, -1.05], [s * 0.95, 0.44, 1.05], 0.08, 0.08, [0, 1, 0], 0.02); // nerf bars
    box('body', 'grille', 0.03, 0.34, 0.3 * 0.06, s * 0.86, 0.38, -2.1); });
  plate(0.55, T0 - 0.158); pipes([-0.62], 0.42);
  turned('body', 'chrome', 'y', [-0.58, C.yr + 0.05, 0.36], [[0, 0.02], [0.02, 0.02]], 6); rod('body', 'trim', [0.7, 1.09, 1.0], [0.72, 1.85, 0.85], 0.012);
}
if (K === 'van') {
  const gy = 0.8; bump(half, 0.48, 0.18, 0.12, 'trim', 0.08); box('body', 'trim', 1.94, 0.16, 0.14, 0, 0.45, T0 - 0.09, 0.02);
  bars(0.96, 0.2, gy, 4, 'trim', true); both((s) => { lampF(s * 0.63, gy + 0.02, 0.2, 0.15); lampF(s * 0.82, gy + 0.02, 0.09, 0.15, s > 0 ? 'turnL' : 'turnR'); 
    box('body', 'tail', 0.09, 0.4, 0.1, s * 0.975, 1.02, T0 + 0.02, 0.006); box('body', s > 0 ? 'turnL' : 'turnR', 0.09, 0.12, 0.1, s * 0.98, 0.74, T0 + 0.02, 0.006); tailF(s * 0.79, 0.45, 0.3, 0.1, 'tail', T0 - 0.155); tailF(s * 0.56, 0.45, 0.12, 0.1, s > 0 ? 'turnL' : 'turnR', T0 - 0.155);
    for (const [z0, z1] of [[-2.45, -1.99], [-1.0, 1.05]]) { stripe('accent', s, z0, z1, 0.98, 0.09); box('body', 'trim', 0.02, 0.1, z1 - z0, onSide(s, 0, 0.6)[0], 0.6, (z0 + z1) / 2, 0.005); }
    rod('body', 'trim', [s * 0.8, C.yr + 0.12, -2.2], [s * 0.8, C.yr + 0.12, 1.0], 0.035); for (const z of [-2.2, -1.1, 0, 1.0]) rod('body', 'trim', [s * 0.8, C.yr + 0.04, z], [s * 0.8, C.yr + 0.12, z], 0.03); });
  for (const z of [-1.7, -0.6, 0.5]) rod('body', 'trim', [-0.8, C.yr + 0.12, z], [0.8, C.yr + 0.12, z], 0.03);
  both((s) => rod('body', 'chrome', [s * 0.18, C.yr + 0.16, -2.1], [s * 0.18, C.yr + 0.16, 0.9], 0.04)); for (let i = 0; i < 9; i++) rod('body', 'chrome', [-0.18, C.yr + 0.16, -2 + i * 0.35], [0.18, C.yr + 0.16, -2 + i * 0.35], 0.025); // ladder
  plate(0.45, T0 - 0.168); pipes([-0.6], 0.3);
}
if (K === 'truck') {
  const gy = 1.02; bump(half, 0.66, 0.26, 0.14, 'trim', 0.09, 0.4); bars(1.1, 0.24, gy, 5, 'chrome', true);
  both((s) => { lampF(s * 0.74, gy + 0.01, 0.22, 0.17); lampF(s * 0.74, gy - 0.125, 0.22, 0.05, s > 0 ? 'turnL' : 'turnR'); box('body', 'chrome', 0.2, 0.05, 0.22, s * 0.94, 0.52, 1.33, 0.012);
    stripe('accent', s, 1.26, 2.74, 1.14, 0.09); for (const x of [0.3, 0.7]) box('body', s > 0 ? 'turnL' : 'turnR', 0.1, 0.05, 0.05, s * x, C.yr + 0.09, C.zF - 0.04, 0.008);
    box('body', 'tail', 0.3, 0.12, 0.05, s * 0.8, 0.86, -2.74, 0.008); box('body', s > 0 ? 'turnL' : 'turnR', 0.12, 0.12, 0.05, s * 0.56, 0.86, -2.74, 0.008); });
  box('body', 'trim', 2.12, 0.36, 0.14, 0, 0.84, -2.69, 0.015);
  box('body', 'trim', 2.1, 0.14, 0.12, 0, 0.62, -2.72, 0.02); both((s) => box('body', 'trim', 0.08, 0.4, 0.08, s * 0.5, 0.82, -2.7)); box('body', 'plate', 0.32, 0.15, 0.012, 0, 0.84, -2.78);
  box('body', 'chrome', 1.2, 0.03, 0.03, 0, 0.92, half + 0.02);
}

if (K === 'tow_truck') {
  const gy = 0.9, text = lettering(sheet, { W: 0.33, I: -0.3 });
  // nose: a heavy chrome bumper with a push plate, a wide grille and square lamps
  bump(half, 0.6, 0.2, 0.14, 'chrome', 0.1); box('body', 'trim', 0.9, 0.34, 0.06, 0, 0.66, half + 0.14, 0.015); both((s) => box('body', 'grille', 0.07, 0.3, 0.04, s * 0.39, 0.66, half + 0.18, 0.008));
  bars(1.14, 0.27, gy, 4, 'chrome', true); box('body', 'chrome', 1.72, 0.028, 0.035, 0, gy + 0.16, half + 0.01, 0.004);
  both((s) => { lampF(s * 0.7, gy + 0.035, 0.21, 0.16); lampF(s * 0.7, gy - 0.1, 0.21, 0.06, s > 0 ? 'turnL' : 'turnR');
    for (const [z0, z1] of [[-0.3, 1.42], [2.46, 2.76]]) { stripe('accent', s, z0, z1, 0.8, 0.12); stripe('white', s, z0, z1, 0.725, 0.03); }
    rod('body', 'chrome', [s * 0.97, 0.47, -0.2], [s * 0.97, 0.47, 1.36], 0.1, 0.07, [0, 1, 0], 0.02); // step
    const at = (h) => (u, v) => onSide(s, 0.695 - s * u, h + v, 0.016); // the door leans in towards its top, and the word with it
    text('white', 'TOWING', 0.205, at(0.905), [s, 0, 0]);
    turned('body', 'chrome', 'z', [s * 0.34, C.yr + 0.12, 0.2], [[0, 0.03], [0.34, 0.03], [0.42, 0.075]], 10); // twin air horns
  });
  const tag = (x, y, z, k) => { box('body', 'plate', 0.4, 0.16, 0.012, x, y, z); box('body', 'accent', 0.4, 0.022, 0.004, x, y + 0.063, z + k * 0.007); text('dark', 'TOW 86', 0.074, (u, v) => [x + k * u, y - 0.06 + v, z + k * 0.009], [0, 0, k]); };
  tag(0, 0.66, half + 0.182, 1);
  // honest wear on the cab: rust round the front arch and along the sill, road dirt, scrapes, and a push plate that has pushed
  const JAG = [0.3, 0.55, 0.75, 0.68, 0.95, 0.8, 0.62, 0.7, 0.35];
  /** a ragged patch round a wheel arch from angle a0 to a1, w across at its widest */
  const archWear = (m, s, at, r, a0, a1, w) => { const v = JAG.flatMap((j, i) => { const t = i / (JAG.length - 1), a = a0 + (a1 - a0) * t, o = r + w * j * Math.sin(Math.PI * (0.06 + 0.88 * t)); return [at(Math.cos(a) * r, Math.sin(a) * r), at(Math.cos(a) * o, Math.sin(a) * o)]; }); sheet('body', m, v, JAG.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [s, 0, 0]); };
  /** rust that thins out into the paint in two steps (the game mixes them from the truck's own colour) */
  const archRust = (s, at, r, a0, a1, w) => {
    const p = (a, q) => at(Math.cos(a) * q, Math.sin(a) * q), n = JAG.length, e = (i) => Math.sin(Math.PI * (0.04 + 0.92 * i / (n - 1)));
    const rim = (k) => JAG.map((_, i) => r + w * e(i) * [0, 0.62 * JAG[i], 0.62 * JAG[i] + 0.2 + 0.26 * JAG[(i + 4) % n], 0.62 * JAG[i] + 0.46 + 0.62 * JAG[(i + 2) % n]][k]), a = (i) => a0 + (a1 - a0) * i / (n - 1);
    ['rust', 'rustFade1', 'rustFade2'].forEach((m, k) => { const lo = rim(k), hi = rim(k + 1); sheet('body', m, JAG.flatMap((_, i) => [p(a(i), lo[i]), p(a(i), hi[i])]), JAG.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [s, 0, 0]); });
  };
  /** and one creeping up from an edge at y0 */
  const footWear = (m, s, at, z0, z1, y0, h) => { const v = JAG.flatMap((j, i) => { const z = z0 + (z1 - z0) * i / (JAG.length - 1); return [at(z, y0), at(z, y0 + h * j)]; }); sheet('body', m, v, JAG.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [s, 0, 0]); };
  const scrape = (m, s, at, z, y, w, t = 0.02) => sheet('body', m, [at(z - w / 2, y), at(z + w / 2, y + 0.025), at(z + w / 2 - 0.03, y + 0.025 + t), at(z - w / 2 + 0.05, y + t * 0.8)], [[0, 1, 2, 3]], () => [s, 0, 0]);
  both((s) => {
    const cab = (z, y) => onSide(s, z, y, 0.0045), arch = (dz, dy) => cab(S.ax[1] + dz, S.r + dy);
    footWear('mud', s, cab, -0.28, 1.4, S.sill + 0.005, 0.1); footWear('mud', s, cab, 2.52, 2.84, S.sill + 0.005, 0.09);
    archRust(s, arch, R + 0.046, 2.3, 2.95, 0.074); archRust(s, arch, R + 0.046, 0.2, 0.75, 0.062);
    const over = (z, y) => onSide(s, z, y, 0.0065); footWear('rust', s, over, 1.24, 1.42, S.sill + 0.005, 0.1); footWear('rust', s, over, -0.3, -0.1, S.sill + 0.005, 0.09);
    scrape('worn', s, cab, 0.72, 0.675, 0.46); scrape('worn', s, cab, 2.6, 1.0, 0.22, 0.014);
    const nose = (x, y) => [s * x, y, half + 0.003]; // chips below the lamps, and a rusty corner
    for (const [x, y, w] of [[0.66, 0.735, 0.1], [0.8, 0.75, 0.07]]) sheet('body', 'rust', [nose(x - w / 2, y), nose(x + w / 2, y + 0.01), nose(x + w * 0.3, y - 0.05), nose(x - w * 0.2, y - 0.035)], [[0, 1, 2, 3]], () => [0, 0, 1]);
    for (let i = 0; i < 3; i++) { const x = 0.52 + i * 0.085, z = half + 0.1725; quad('body', 'hazRed', [s * x, 0.515, z], [s * (x + 0.04), 0.515, z], [s * (x + 0.075), 0.685, z], [s * (x + 0.035), 0.685, z], [0, 0, 1]); } // hazard bars on the bumper
    const push = half + 0.171; for (const [x, y, w] of [[0.27, 0.76, 0.09], [0.24, 0.53, 0.12]]) quad('body', 'worn', [s * (x - w / 2), y, push], [s * (x + w / 2), y + 0.02, push], [s * (x + w / 2), y + 0.04, push], [s * (x - w / 2), y + 0.028, push], [0, 0, 1]);
    const bar = half + 0.2015; quad('body', 'worn', [s * 0.355, 0.74, bar], [s * 0.425, 0.74, bar], [s * 0.425, 0.8, bar], [s * 0.355, 0.785, bar], [0, 0, 1]);
  });
  // the light bar: named lamps, so each can turn
  box('body', 'trim', 1.16, 0.045, 0.2, 0, C.yr + 0.1, 0.62, 0.012); both((s) => box('body', 'trim', 0.06, 0.08, 0.14, s * 0.4, C.yr + 0.06, 0.62));
  both((s) => { const g = s > 0 ? 'beacon_l' : 'beacon_r', m = s > 0 ? 'beaconL' : 'beaconR'; pivot(g, s * 0.42, C.yr + 0.12, 0.62);
    turned(g, m, 'y', [s * 0.42, C.yr + 0.12, 0.62], [[0, 0.1], [0.03, 0.105], [0.13, 0.09], [0.165, 0.045]], 10); box(g, 'chrome', 0.12, 0.09, 0.02, s * 0.42, C.yr + 0.185, 0.72, 0.005); });
  box('body', 'chrome', 0.5, 0.05, 0.14, 0, C.yr + 0.15, 0.62, 0.012);

  // chassis
  const X = S.ax[0], END = -2.8;
  both((s) => { box('body', 'trim', 0.11, 0.18, 2.55, s * 0.42, 0.7, -1.475); });
  for (const z of [-0.6, -1.3, -2.3]) box('body', 'trim', 0.84, 0.1, 0.1, 0, 0.7, z);
  turned('body', 'trim', 'x', [-0.6, S.r, X], [[0, 0.07], [1.2, 0.07]], 8); turned('body', 'trim', 'x', [-0.16, S.r, X], [[0, 0.09], [0.07, 0.17], [0.25, 0.17], [0.32, 0.09]], 8);
  // the wrecker body: a toolbox down each flank with the wheel arch cut out of it, and a deck between
  const LID = -1.36, top = 1.24, foot = 0.6, ar = 0.56, a0 = Math.asin((foot + 0.02 - S.r) / ar);
  // the flank's outline runs along the foot, over the arch and back along the top: cut from its two top corners
  const fan = (side) => { const n = side.length, rear = n - 2, front = n - 1, mid = 6; return [...Array.from({ length: n - 3 }, (_, i) => [i, i + 1, i < mid ? front : rear]), [mid, rear, front]]; };
  const arch = Array.from({ length: 11 }, (_, i) => { const a = a0 + i / 10 * (Math.PI - 2 * a0); return [X + Math.cos(a) * ar, S.r + Math.sin(a) * ar]; });
  both((s) => {
    const xi = 0.6, xo = 1.07, side = [[-0.42, foot], ...arch, [END, foot + 0.06], [END, top], [-0.42, top]];
    sheet('body', 'skin', side.map(([z, y]) => [s * xo, y, z]), fan(side), () => [s, 0, 0]);
    sheet('body', 'dark', side.map(([z, y]) => [s * xi, y, z]), fan(side), () => [-s, 0, 0]);
    quad('body', 'skin', [s * xi, top, -0.42], [s * xo, top, -0.42], [s * xo, top, s > 0 ? LID : END], [s * xi, top, s > 0 ? LID : END], [0, 1, 0]);
    quad('body', 'skin', [s * xi, foot, -0.42], [s * xo, foot, -0.42], [s * xo, top, -0.42], [s * xi, top, -0.42], [0, 0, 1]);
    quad('body', 'skin', [s * xi, foot + 0.06, END], [s * xo, foot + 0.06, END], [s * xo, top, END], [s * xi, top, END], [0, 0, -1]);
    quad('body', 'dark', [s * xi, foot, -0.42], [s * xo, foot, -0.42], [s * xo, foot, arch[0][0]], [s * xi, foot, arch[0][0]], [0, -1, 0]);
    sheet('body', 'well', arch.flatMap(([z, y]) => [[s * xo, y, z], [s * xi, y, z]]), arch.slice(1).map((_, i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, S.r - y, X - z]);
    // a rolled lip round the arch, and a steel rub rail
    arch.slice(1).forEach(([z, y], i) => rod('body', 'trim', [s * (xo + 0.012), arch[i][1], arch[i][0]], [s * (xo + 0.012), y, z], 0.05, 0.03, [s, 0, 0]));
    rod('body', 'steel', [s * (xo + 0.016), top - 0.03, -0.42], [s * (xo + 0.016), top - 0.03, END], 0.06, 0.03, [0, 1, 0]);
    // locker doors
    for (const [z0, z1, y0] of [[-0.48, -1.16, 0.67], [-2.44, -2.75, 0.72], [-1.32, -2.28, 1.06]]) {
      const zc = (z0 + z1) / 2, d = z0 - z1, h = top - 0.08 - y0;
      box('body', 'grille', 0.008, h + 0.03, d + 0.03, s * (xo + 0.002), y0 + h / 2, zc); box('body', 'skin', 0.02, h, d, s * (xo + 0.008), y0 + h / 2, zc);
      box('body', 'chrome', 0.02, 0.05, 0.1, s * (xo + 0.022), y0 + h * 0.6, zc); for (const e of [z0 - 0.08, z1 + 0.08]) if (d > 0.5) box('body', 'steel', 0.016, 0.03, 0.08, s * (xo + 0.02), y0 + h - 0.012, e);
    }
    box('body', 'accent', 0.006, 0.12, 0.66, s * (xo + 0.021), 0.8, -0.82); box('body', 'white', 0.006, 0.03, 0.66, s * (xo + 0.021), 0.725, -0.82);
    // the same life on the body: rust over the arch and at the foot, dirt, and scrapes across the lockers
    { const bed = (z, y) => [s * (xo + 0.004), y, z], over = (z, y) => [s * (xo + 0.0205), y, z], arch2 = (dz, dy) => bed(X + dz, S.r + dy);
      footWear('mud', s, bed, -1.2, -0.42, foot + 0.003, 0.075); footWear('mud', s, bed, END, -2.38, foot + 0.063, 0.07);
      archRust(s, arch2, ar + 0.03, 0.35, 1.0, 0.1); archRust(s, arch2, ar + 0.03, 1.95, 2.75, 0.12);
      footWear('rust', s, over, -0.72, -0.5, 0.672, 0.055); scrape('worn', s, over, -0.86, 1.06, 0.36); scrape('worn', s, over, -1.66, 1.09, 0.5, 0.016); scrape('worn', s, over, -2.6, 0.86, 0.2, 0.016); }
    // side markers, mudflap, tail lamps
    for (const z of [-0.5, -2.7]) box('body', s > 0 ? 'turnL' : 'turnR', 0.02, 0.04, 0.08, s * (xo + 0.03), top - 0.03, z);
    box('body', 'grille', 0.42, 0.36, 0.02, s * 0.84, 0.42, X - ar - 0.1); box('body', 'hazWhite', 0.36, 0.03, 0.006, s * 0.84, 0.27, X - ar - 0.113);
    box('body', 'grille', 0.4, 0.17, 0.02, s * 0.83, 1.06, END - 0.008); box('body', 'tail', 0.21, 0.13, 0.03, s * 0.91, 1.06, END - 0.02); box('body', s > 0 ? 'turnL' : 'turnR', 0.08, 0.13, 0.03, s * 0.75, 1.06, END - 0.02); box('body', 'plate', 0.05, 0.13, 0.03, s * 0.67, 1.06, END - 0.02);
    for (let i = 0; i < 5; i++) { const x0 = 0.62 + i * 0.09, sl = 0.05; sheet('body', i % 2 ? 'hazWhite' : 'hazRed', [[s * x0, 0.7, END - 0.004], [s * (x0 + 0.09), 0.7, END - 0.004], [s * Math.min(1.07, x0 + 0.09 + sl), 0.86, END - 0.004], [s * Math.min(1.07, x0 + sl), 0.86, END - 0.004]], [[0, 1, 2, 3]], () => [0, 0, -1]); }
    // chain and straps slung along the deck rail
    for (let i = 0; i < 6; i++) { const z = -1.5 - i * 0.11, dip = Math.sin(i / 5 * Math.PI) * 0.1; box('body', 'chain', i % 2 ? 0.055 : 0.02, i % 2 ? 0.02 : 0.055, 0.125, s * 0.575, top - dip, z); }
  });
  // the driver's side locker opens from the top: that is where cargo goes
  quad('body', 'trim', [0.6, 1.08, LID], [1.07, 1.08, LID], [1.07, 1.08, END], [0.6, 1.08, END], [0, 1, 0]);
  for (const x of [0.602, 1.068]) quad('body', 'trim', [x, 1.08, LID], [x, top, LID], [x, top, END], [x, 1.08, END], [0.835 - x, 0, 0]); for (const z of [LID - 0.002, END + 0.002]) quad('body', 'trim', [0.6, 1.08, z], [1.07, 1.08, z], [1.07, top, z], [0.6, top, z], [0, 0, z > -2 ? -1 : 1]);
  pivot('trunk', 0.835, top, LID); box('trunk', 'skin', 0.47, 0.03, LID - END, 0.835, top + 0.012, (LID + END) / 2); box('trunk', 'steel', 0.4, 0.008, LID - END - 0.1, 0.835, top + 0.03, (LID + END) / 2); box('trunk', 'chrome', 0.1, 0.04, 0.02, 0.835, top, END - 0.012);
  // deck plate, headboard and its window guard, work lamps
  quad('body', 'steel', [-0.6, 0.94, -0.42], [0.6, 0.94, -0.42], [0.6, 0.94, END], [-0.6, 0.94, END], [0, 1, 0]);
  for (let i = 0; i < 9; i++) for (const x of [-0.45, -0.15, 0.15, 0.45]) quad('body', 'dark', [x - 0.07, 0.945, -0.62 - i * 0.24], [x + 0.06, 0.945, -0.71 - i * 0.24], [x + 0.07, 0.945, -0.69 - i * 0.24], [x - 0.06, 0.945, -0.6 - i * 0.24], [0, 1, 0]);
  quad('body', 'skin', [-0.6, 0.66, END], [0.6, 0.66, END], [0.6, 0.94, END], [-0.6, 0.94, END], [0, 0, -1]); quad('body', 'dark', [-0.6, foot, -0.42], [0.6, foot, -0.42], [0.6, top, -0.42], [-0.6, top, -0.42], [0, 0, -1]); quad('body', 'dark', [-0.6, foot, -0.418], [0.6, foot, -0.418], [0.6, top, -0.418], [-0.6, top, -0.418], [0, 0, 1]);
  const rz = -0.5, rt = 2.02;
  both((s) => { rod('body', 'dark', [s * 0.86, top, rz], [s * 0.76, rt, rz], 0.08, 0.08);
    turned('body', 'dark', 'z', [s * 0.56, rt + 0.1, rz - 0.06], [[0, 0.085], [0.1, 0.05]], 10); turned('body', 'head', 'z', [s * 0.56, rt + 0.1, rz - 0.075], [[0, 0.07], [0.014, 0.075]], 10); });
  rod('body', 'dark', [-0.79, rt, rz], [0.79, rt, rz], 0.08, 0.08); rod('body', 'dark', [-0.84, 1.38, rz], [0.84, 1.38, rz], 0.05, 0.05);
  for (let i = -4; i <= 4; i++) rod('body', 'dark', [i * 0.15, 1.38, rz], [i * 0.15, rt, rz], 0.022, 0.022);
  // on the deck: a fuel can and a spare wheel
  box('body', 'hazRed', 0.16, 0.3, 0.24, 0.45, 1.09, -0.68, 0.02);
  turned('body', 'tyre', 'x', [-0.53, 1.12, -0.74], [[0, 0.13], [0.03, 0.17], [0.13, 0.17], [0.16, 0.13]], 12); turned('body', 'rim', 'x', [-0.375, 1.12, -0.74], [[0, 0.1], [0.012, 0.08]], 10);

  // the winch: a frame bolted to the deck, and a drum that turns in it
  const D = [0, 1.24, -1.12];
  both((s) => { prism('body', 'skin', [[-0.9, 0.94], [-1.4, 0.94], [-1.28, 1.4], [-1.0, 1.42]], s * 0.3, s * 0.35, 0.008); turned('body', 'chrome', 'x', [s * 0.35 - (s < 0 ? 0.03 : 0), D[1], D[2]], [[0, 0.06], [0.03, 0.045]], 8); });
  turned('body', 'dark', 'x', [-0.62, D[1], D[2]], [[0, 0.1], [0.02, 0.12], [0.25, 0.12], [0.27, 0.08]], 10); // its motor
  rod('body', 'steel', [0.46, 0.94, -1.5], [0.46, 1.42, -1.58], 0.03, 0.02); turned('body', 'needle', 'y', [0.46, 1.42, -1.58], [[0, 0.025], [0.05, 0.03]], 8); rod('body', 'steel', [0.52, 0.94, -1.5], [0.52, 1.38, -1.52], 0.03, 0.02); turned('body', 'grille', 'y', [0.52, 1.38, -1.52], [[0, 0.025], [0.05, 0.03]], 8); // levers
  pivot('drum', ...D);
  turned('drum', 'steel', 'x', [-0.26, D[1], D[2]], Array.from({ length: 8 }, (_, i) => [i * 0.52 / 7, i % 2 ? 0.137 : 0.122]), 10); // the cable's turns
  both((s) => { turned('drum', 'dark', 'x', [s * 0.265 - 0.012, D[1], D[2]], [[0, 0.2], [0.024, 0.2]], 12); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; box('drum', i ? 'chrome' : 'hazWhite', 0.034, 0.05, 0.05, s * 0.265, D[1] + Math.sin(a) * 0.16, D[2] + Math.cos(a) * 0.16); } });

  // the boom: two legs that meet at the pulley, hinged ahead of the drum
  const P = [0, 1.0, -1.62], TIP = [0, 2.12, -3.02];
  pivot('boom', ...P);
  both((s) => { rod('boom', 'skin', [s * 0.4, P[1], P[2]], [s * 0.1, TIP[1], TIP[2] + 0.04], 0.12, 0.1, [1, 0, 0], 0.016); rod('boom', 'hazWhite', [s * (0.4 - 0.3 * 0.62), P[1] + 1.12 * 0.62, P[2] - 1.36 * 0.62], [s * (0.4 - 0.3 * 0.7), P[1] + 1.12 * 0.7, P[2] - 1.36 * 0.7], 0.128, 0.108, [1, 0, 0]); rod('boom', 'hazRed', [s * (0.4 - 0.3 * 0.7), P[1] + 1.12 * 0.7, P[2] - 1.36 * 0.7], [s * (0.4 - 0.3 * 0.78), P[1] + 1.12 * 0.78, P[2] - 1.36 * 0.78], 0.128, 0.108, [1, 0, 0]);
    turned('body', 'dark', 'x', [s * 0.4 - 0.07, P[1], P[2]], [[0, 0.09], [0.14, 0.09]], 10);
    box('boom', 'dark', 0.022, 0.3, 0.3, s * 0.085, TIP[1], TIP[2]);
    rod('boom', 'chrome', [s * 0.24, 1.5, -2.25], [s * 0.3, 1.05, -2.52], 0.05, 0.05); turned('body', 'dark', 'y', [s * 0.3, 0.94, -2.53], [[0, 0.06], [0.24, 0.06]], 8); }); // lift rams
  rod('boom', 'skin', [-0.24, 1.6, -2.36], [0.24, 1.6, -2.36], 0.08, 0.08, [0, 1, 0], 0.012);
  rod('boom', 'grille', [0, D[1] + 0.13, D[2] - 0.03], [0, TIP[1] + 0.115, TIP[2] + 0.03], 0.02, 0.02, [1, 0, 0]); // the cable up to the pulley
  pivot('pulley', ...TIP);
  turned('pulley', 'chrome', 'x', [-0.05, TIP[1], TIP[2]], [[0, 0.125], [0.03, 0.1], [0.07, 0.1], [0.1, 0.125]], 14); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; turned('pulley', 'grille', 'x', [-0.055, TIP[1] + Math.sin(a) * 0.06, TIP[2] + Math.cos(a) * 0.06], [[0, 0.022], [0.11, 0.022]], 6); }

  // the hook, its origin at the eye the cable ends in
  const H = [0, 1.86, TIP[2] - 0.11];
  pivot('hook', 0, TIP[1], H[2]); // it swings from where the cable leaves the pulley
  rod('hook', 'grille', [0, H[1] - 0.02, H[2]], [0, TIP[1], H[2]], 0.034, 0.034, [0, 0, 1]);
  turned('hook', 'chrome', 'y', [0, H[1] - 0.09, H[2]], [[0, 0.045], [0.09, 0.03]], 8); box('hook', 'hazRed', 0.1, 0.13, 0.13, 0, H[1] - 0.15, H[2]);
  { const c = [H[1] - 0.33, H[2]], pts = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i / 9 * Math.PI * 1.5; return [0, c[0] + Math.sin(a) * 0.115, c[1] + Math.cos(a) * 0.115]; }); pts.unshift([0, H[1] - 0.2, H[2]]); pts.slice(1).forEach((p, i) => rod('hook', 'steel', pts[i], p, 0.055, 0.055 - i * 0.003, [1, 0, 0])); }

  // the wheel-lift, modelled down and out behind; the game folds it up against the tail
  const L = [0, 0.5, END - 0.04];
  pivot('lift', ...L);
  both((s) => box('body', 'dark', 0.06, 0.34, 0.16, s * 0.17, 0.52, END - 0.02));
  box('lift', 'skin', 0.2, 0.13, 0.62, 0, 0.42, END - 0.33, 0.015); box('lift', 'steel', 0.14, 0.09, 0.26, 0, 0.42, END - 0.72);
  box('lift', 'dark', 1.5, 0.12, 0.12, 0, 0.42, END - 0.84, 0.015); for (let i = -3; i <= 3; i++) sheet('lift', i % 2 ? 'hazWhite' : 'hazRed', [[i * 0.2 - 0.1, 0.375, END - 0.9 - 0.004], [i * 0.2 + 0.1, 0.375, END - 0.904], [i * 0.2 + 0.1, 0.465, END - 0.904], [i * 0.2 - 0.1, 0.465, END - 0.904]], [[0, 1, 2, 3]], () => [0, 0, -1]);
  both((s) => { box('lift', 'steel', 0.1, 0.09, 0.62, s * 0.76, 0.42, END - 1.1); box('lift', 'steel', 0.34, 0.08, 0.09, s * 0.92, 0.42, END - 1.38); box('lift', 'steel', 0.34, 0.08, 0.09, s * 0.92, 0.42, END - 0.84); });
  tag(-0.37, 0.8, END - 0.012, -1);
  // on the mudflaps, where the folded wheel-lift never covers it
  ['KEEP', 'BACK'].forEach((w, i) => text('white', w, 0.122, (u, v) => [(i ? -0.84 : 0.84) - u, 0.385 + v, X - ar - 0.1145], [0, 0, -1]));
  turned('body', 'chrome', 'y', [-0.93, 0.7, -0.4], [[0, 0.045], [1.5, 0.045], [1.56, 0.05]], 8); turned('body', 'grille', 'y', [-0.93, 2.262, -0.4], [[0, 0.036], [0.004, 0.036]], 8); // exhaust stack
  turned('body', 'steel', 'y', [-0.93, 1.3, -0.4], [[0, 0.07], [0.5, 0.07]], 8);
}

// ---------------------------------------------------------------- cabin
const DX = K === 'truck' ? 0.5 : K === 'van' ? 0.47 : work || K === 'offroad' ? 0.42 : 0.37;
const back = S.hold ? (K === 'van' ? 0.52 : 1.24) : C.zC + (work ? 0.05 : S.rear ? 0.05 : 0.32);
const yb = A(1)[1], floor = S.sill + 0.04, fire = Math.min(C.zA + 0.02, half - 0.1), zw = (z) => Math.min(beltX(Math.max(C.zC, z)), sideX(z, S.crease) - 0.06) - 0.02;
const dashZ = C.zA - (K === 'exotic' ? 0.56 : K === 'coupe' ? 0.46 : K === 'truck' || K === 'van' ? 0.32 : 0.34), dashY = yb + 0.015;
{
  const kick0 = Math.min(fire, S.ax[1] - R - 0.01), foot = sh(S.ax[1])[1] - 0.37; // the footwell narrows between the wheels
  quad('cabin', 'carpet', [-zw(0), floor, back], [zw(0), floor, back], [zw(0), floor, kick0], [-zw(0), floor, kick0], [0, 1, 0]);
  if (fire > kick0) quad('cabin', 'carpet', [-foot, floor, kick0], [foot, floor, kick0], [foot, floor, fire], [-foot, floor, fire], [0, 1, 0]);
  quad('cabin', 'carpet', [-foot, floor, fire], [foot, floor, fire], [foot, yb - 0.02, fire], [-foot, yb - 0.02, fire], [0, 0, -1]);
  if (K !== 'offroad') quad('cabin', 'carpet', [-zw(0), floor, back], [zw(0), floor, back], [zw(0), yb - 0.02, back], [-zw(0), yb - 0.02, back], [0, 0, 1]); // the 4x4 is open right through to its tailgate
  both((s) => { // door cards: two tones, armrest, window crank, pull, speaker
    const w = zw(0), z0 = S.hold ? back : Math.max(back, S.ax[0] + chord + 0.02), mid = Math.min(S.seatY + 0.16, yb - 0.06), tall = S.r + R + 0.05 < mid, zEnd = tall ? fire : kick0; // a low car's trim stops at the front wheels
    if (!tall) {
      quad('cabin', 'inA', [s * w, floor, z0], [s * w, floor, zEnd], [s * w, mid, zEnd], [s * w, mid, z0], [-s, 0, 0]);
      quad('cabin', 'carpet', [s * w, floor, kick0], [s * w, yb - 0.02, kick0], [s * foot, yb - 0.02, kick0], [s * foot, floor, kick0], [0, 0, -1]);
      quad('cabin', 'carpet', [s * foot, floor, kick0], [s * foot, floor, fire], [s * foot, yb - 0.02, fire], [s * foot, yb - 0.02, kick0], [-s, 0, 0]);
    }
    else { const kick = Math.min(fire, S.ax[1] - R - 0.01), lo = Math.min(mid - 0.02, S.r + R + 0.03); sheet('cabin', 'inA', [[s * w, floor, z0], [s * w, floor, kick], [s * w, lo, kick], [s * w, lo, fire], [s * w, mid, fire], [s * w, mid, z0]], [[0, 1, 2, 5], [2, 3, 4, 5]], () => [-s, 0, 0]); quad('cabin', 'inA', [s * w, floor, kick], [s * w, lo, kick], [s * (sh(S.ax[1])[1] - 0.37), lo, kick], [s * (sh(S.ax[1])[1] - 0.37), floor, kick], [0, 0, -1]); quad('cabin', 'inA', [s * (sh(S.ax[1])[1] - 0.37), floor, kick], [s * (sh(S.ax[1])[1] - 0.37), floor, fire], [s * (sh(S.ax[1])[1] - 0.37), lo, fire], [s * (sh(S.ax[1])[1] - 0.37), lo, kick], [-s, 0, 0]); }
    quad('cabin', 'inB', [s * w, mid, z0], [s * w, mid, zEnd], [s * (beltX(0.2) - 0.02), yb, zEnd], [s * (beltX(0.2) - 0.02), yb, z0], [-s, 0, 0]);
    const az = S.seatZ + 0.34; box('cabin', 'inA', 0.07, 0.055, 0.46, s * (w - 0.035), mid - 0.01, az, 0.014); box('cabin', 'chrome', 0.02, 0.03, 0.09, s * (w - 0.012), mid + 0.09, az + 0.3, 0.005);
    turned('cabin', 'chrome', 'x', [s * w - (s > 0 ? 0.03 : 0), mid - 0.13, az + 0.22], [[0, 0.02], [0.03, 0.02]], 8); rod('cabin', 'chrome', [s * (w - 0.035), mid - 0.13, az + 0.22], [s * (w - 0.035), mid - 0.05, az + 0.27], 0.018, 0.012); 
    turned('cabin', 'grille', 'x', [s * w - (s > 0 ? 0.012 : 0), S.seatY - 0.1, az + 0.34], [[0, 0.075], [0.012, 0.075]], 12);
  });
  // dash: padded top over a lower panel, wall to wall
  const w = zw(C.zA - 0.1), top = [[fire + 0.02, dashY - 0.05], [dashZ + 0.12, dashY], [dashZ + 0.01, dashY - 0.015], [dashZ, dashY - 0.055], [dashZ + 0.035, dashY - 0.075], [fire + 0.02, dashY - 0.12]];
  prism('cabin', 'inA', top, -w, w, 0.008);
  const lowFire = dashY - 0.34 < S.r + R ? Math.min(fire, S.ax[1] - R - 0.02) : fire; // clear of the wheel wells
  prism('cabin', 'inB', [[lowFire, dashY - 0.07], [dashZ + 0.045, dashY - 0.07], [dashZ + 0.07, dashY - 0.25], [dashZ + 0.16, dashY - 0.34], [lowFire, dashY - 0.34]], -w, w, 0.006);
  if (K === 'sedan' || K === 'truck') { const p = [[dashZ + 0.042, dashY - 0.085], [dashZ + 0.054, dashY - 0.175]]; quad('cabin', 'wood', [-w + 0.02, p[0][1], p[0][0]], [w - 0.02, p[0][1], p[0][0]], [w - 0.02, p[1][1], p[1][0]], [-w + 0.02, p[1][1], p[1][0]], [0, 0, -1]); }
  // glovebox and vents on the passenger side
  const gx = -DX, fz = dashZ + 0.05; box('cabin', 'seam', 0.4, 0.004, 0.01, gx, dashY - 0.19, fz + 0.008); box('cabin', 'seam', 0.4, 0.004, 0.01, gx, dashY - 0.3, fz + 0.055); box('cabin', 'chrome', 0.05, 0.02, 0.012, gx, dashY - 0.215, fz + 0.002, 0.004);
  const vent = (x) => { box('cabin', 'grille', 0.15, 0.06, 0.02, x, dashY - 0.12, fz - 0.004, 0.004); for (let i = 0; i < 4; i++) box('cabin', 'trim', 0.14, 0.004, 0.012, x, dashY - 0.142 + i * 0.015, fz - 0.016); };
  vent(-w + 0.12); vent(-0.02);
  // binnacle
  const bw = 0.42, by = dashY + 0.035, bz = dashZ - 0.06, glow = S.dash === 'digital' ? 'lcd' : 'gauge', cut = K === 'truck' ? 0.075 : K === 'van' ? 0.045 : 0; // from a high seat the hood would hide the dials
  prism('cabin', 'inA', [[bz + 0.24, by - 0.05], [bz + 0.14, by + 0.055], [bz - 0.025 + cut, by + 0.05], [bz - 0.03 + cut, by + 0.035], [bz + 0.1, by + 0.03], [bz + 0.12, by - 0.02]], DX - bw / 2, DX + bw / 2, 0.006);
  both((s) => prism('cabin', 'inA', [[bz + 0.14, by + 0.05], [bz - 0.02 + cut, by + 0.045], [bz + 0.02, by - 0.11], [bz + 0.14, by - 0.11]], DX + s * bw / 2 - 0.012, DX + s * bw / 2 + 0.012));
  // the instrument face leans back to meet the driver's eyes
  const f0 = [by - 0.105, bz + 0.035], f1 = [by + 0.036, bz + 0.085], len = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]), uy = (f1[0] - f0[0]) / len, uz = (f1[1] - f0[1]) / len, nz = -uy, ny = uz;
  const at = (u, v, o = 0) => [DX + u, f0[0] + uy * v + ny * o, f0[1] + uz * v + nz * o]; // u to the driver's left, v up the face, o out of it
  quad('cabin', 'dial', at(-bw / 2, 0), at(bw / 2, 0), at(bw / 2, len), at(-bw / 2, len), [0, ny, nz]);
  const disc = (m, u, v, r, o, n = 18) => sheet('cabin', m, Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return at(u + Math.cos(a) * r, v + Math.sin(a) * r, o); }), [Array.from({ length: n }, (_, i) => i)], () => [0, ny, nz]);
  const tick = (u, v, a, r0, r1, w2, m = glow, o = 0.006, g = 'cabin') => rod(g, m, at(u - Math.sin(a) * r0, v + Math.cos(a) * r0, o), at(u - Math.sin(a) * r1, v + Math.cos(a) * r1, o), w2, 0.002, [Math.cos(a), 0, 0.01]);
  const clock = (g, u, v, r, n, red = 99) => { // a dial whose needle sweeps from 7 to 5 o'clock; `needle_` groups turn about the face's normal
    disc('chrome', u, v, r + 0.005, 0.002); disc('dial', u, v, r, 0.004);
    for (let i = 0; i <= n; i++) { const a = -2.2 + 4.4 * i / n; tick(u, v, a, r * (i % 2 ? 0.8 : 0.68), r * 0.94, i % 2 ? 0.0025 : 0.004, i >= red ? 'needle' : glow); }
    if (g !== 'cabin') pivot(g, ...at(u, v, 0.009));
    tick(u, v, g === 'cabin' ? -0.6 : 0, -r * 0.15, r * 0.82, 0.005, 'needle', 0.009, g); disc('trim', u, v, r * 0.14, 0.012, 8);
  };
  const mid = len * 0.5;
  // from the seat, +u is on the driver's left: revs left, speed right
  clock('needle_rpm', 0.095, mid, 0.06, 14, 12); clock('needle_speed', -0.055, mid, 0.066, 16);
  clock('cabin', 0.18, mid + 0.03, 0.025, 4); clock('cabin', 0.18, mid - 0.033, 0.025, 4); clock('cabin', -0.158, mid + 0.03, 0.025, 4); clock('cabin', -0.158, mid - 0.033, 0.025, 4);
  if (S.dash === 'digital') for (let i = 0; i < 12; i++) quad('cabin', i > 9 ? 'needle' : 'lcd', at(0.02 - i * 0.0085, 0.008, 0.005), at(0.026 - i * 0.0085, 0.008, 0.005), at(0.026 - i * 0.0085, 0.014 + i * 0.0006, 0.005), at(0.02 - i * 0.0085, 0.014 + i * 0.0006, 0.005), [0, ny, nz]);
  // centre stack: radio with a lit dial, heater sliders, three pull knobs
  const cx = 0, cz = dashZ + 0.04; box('cabin', 'trim', 0.24, 0.24, 0.05, cx, dashY - 0.235, cz + 0.03, 0.006, 0.12);
  box('cabin', 'dial', 0.2, 0.055, 0.02, cx, dashY - 0.2, cz - 0.002, 0.004); box('cabin', 'lcd', 0.1, 0.022, 0.006, cx, dashY - 0.192, cz - 0.014); for (let i = 0; i < 5; i++) box('cabin', 'chrome', 0.016, 0.008, 0.008, cx - 0.036 + i * 0.018, dashY - 0.216, cz - 0.014);
  both((s) => turned('cabin', 'chrome', 'z', [cx + s * 0.082, dashY - 0.2, cz - 0.034], [[0, 0.013], [0.022, 0.015]], 8));
  for (let i = 0; i < 2; i++) { box('cabin', 'gauge', 0.15, 0.004, 0.004, cx, dashY - 0.258 - i * 0.03, cz + 0.004 + i * 0.004); box('cabin', i ? 'needle' : 'chrome', 0.014, 0.02, 0.018, cx - 0.03 + i * 0.07, dashY - 0.258 - i * 0.03, cz - 0.002 + i * 0.004, 0.003); }
  for (const x of [DX + 0.27, DX + 0.31]) if (x < w - 0.03) turned('cabin', 'chrome', 'z', [x, dashY - 0.13, cz - 0.018], [[0, 0.012], [0.03, 0.01]], 8);
  // steering wheel: its face leans back, and the game turns it about the column
  const TILT = K === 'truck' ? 0.75 : K === 'van' ? 0.55 : 0.36, W = [DX, dashY - (K === 'truck' ? 0.05 : 0.065), dashZ - (K === 'truck' || K === 'van' ? 0.17 : 0.19)], RW = K === 'truck' ? 0.23 : S.steer === 3 ? 0.175 : 0.195;
  const on = (a, r, d = 0) => { const u = Math.cos(a) * r, v = Math.sin(a) * r; return [W[0] + u, W[1] + v * Math.cos(TILT) + d * Math.sin(TILT), W[2] + v * Math.sin(TILT) - d * Math.cos(TILT)]; };
  pivot('steer', ...W);
  const N = 20, rim = Array.from({ length: N }, (_, i) => { const a = i / N * Math.PI * 2; return [0, 1, 2, 3, 4, 5].map((k) => { const b = k / 6 * Math.PI * 2; return on(a, RW + Math.cos(b) * 0.0145, Math.sin(b) * 0.0145); }); });
  const pale = K === 'sedan' || K === 'van' || K === 'truck'; // honey wood or ivory plastic, so the rim stands off the dash by day and night
  for (let i = 0; i < N; i++) loft('steer', pale ? 'grip' : 'trim', [rim[i], rim[(i + 1) % N]]);
  // a band at the top of the rim shows which way the wheel is turned
  const band = [-1, -0.5, 0, 0.5, 1].map((q) => [0, 1, 2, 3, 4, 5].map((k) => { const b = k / 6 * Math.PI * 2; return on(Math.PI / 2 + q * 0.13, RW + Math.cos(b) * 0.0175, Math.sin(b) * 0.0175); }));
  loft('steer', pale ? 'mark' : 'white', band);
  const spokes = S.steer === 3 ? [0, Math.PI, -Math.PI / 2] : S.steer === 4 ? [0.3, Math.PI - 0.3, -0.75, Math.PI + 0.75] : [-0.12, Math.PI + 0.12], face2 = [0, Math.sin(TILT), -Math.cos(TILT)], side = (a) => [-Math.sin(a), Math.cos(a) * Math.cos(TILT), Math.cos(a) * Math.sin(TILT)];
  for (const a of spokes) { rod('steer', S.steer === 3 || K === 'sedan' ? 'chrome' : pale ? 'trim' : 'inA', on(a, 0.03, -0.012), on(a, RW, 0), S.steer === 3 ? 0.03 : 0.045, 0.012, side(a), 0.003); if (S.steer === 3) for (const r of [0.45, 0.62, 0.78]) rod('steer', 'grille', on(a, RW * r - 0.007, -0.0005 * 0 + 0.0005), on(a, RW * r + 0.007, 0.0005), 0.014, 0.014, side(a)); }
  turned2('steer', 'inA', on, S.steer === 3 ? 0.045 : 0.07, 0.012); turned2('steer', K === 'police' ? 'chrome' : 'accent', on, 0.02, 0.018);
  rod('cabin', 'trim', on(0, 0, -0.02), on(0, 0, -0.24), 0.07, 0.07, [1, 0, 0], 0.012);
  rod('cabin', 'trim', on(0, 0, -0.06), [W[0] + 0.14, W[1] + 0.02, W[2] + 0.05], 0.014, 0.014); // indicator stalk
  if (S.shift === 'column') { rod('cabin', 'chrome', on(0, 0, -0.07), [W[0] - 0.19, W[1] + 0.05, W[2] + 0.02], 0.014, 0.014); box('cabin', 'trim', 0.03, 0.03, 0.03, W[0] - 0.2, W[1] + 0.053, W[2] + 0.018, 0.008); }
  // tunnel, console and shifter
  const zs = S.seatZ, sy = S.seatY, th = S.hold || S.seats === 'bench' ? 0.12 : Math.max(0.16, sy - floor + 0.05);
  box('cabin', 'carpet', 0.24, th, dashZ + 0.1 - back, 0, floor + th / 2, (dashZ + 0.1 + back) / 2, 0.02);
  if (S.shift !== 'column') {
    const gz = dashZ - (K === 'truck' || work ? 0.02 : 0.16), y0 = floor + th, y1 = Math.max(y0 + 0.16, dashY - (work || K === 'truck' ? 0.24 : 0.2));
    if (S.shift === 'gate') box('cabin', 'chrome', 0.11, 0.008, 0.14, 0, y0 + 0.004, gz, 0.003); else turned('cabin', 'grille', 'y', [0, y0, gz], [[0, 0.06], [0.05, 0.025]], 8);
    rod('cabin', 'chrome', [0, y0, gz], [0.01, y1, gz - 0.03], 0.016, 0.016); turned('cabin', K === 'muscle' ? 'dial' : 'grille', 'y', [0.01, y1 - 0.01, gz - 0.03], [[0, 0.014], [0.018, 0.026], [0.036, 0.024], [0.046, 0.01]], 10);
    if (K === 'muscle') turned('cabin', 'white', 'y', [0.01, y1 + 0.036, gz - 0.03], [[0, 0.011], [0.002, 0.011]], 8);
    if (K === 'offroad' || work) { rod('cabin', 'chrome', [-0.08, y0, gz - 0.02], [-0.08, y1 - 0.08, gz - 0.05], 0.013, 0.013); box('cabin', 'needle', 0.03, 0.03, 0.03, -0.08, y1 - 0.07, gz - 0.05, 0.008); }
  }
  for (const x of [DX - 0.11, DX, DX + 0.12]) box('cabin', 'chrome', 0.06, 0.075, 0.014, x, floor + 0.13, fire - 0.14, 0.004, 0.5); // pedals
  // seats: cushion, ribbed back and headrest
  const ch = 0.13, bh = Math.min(0.56, C.yr - sy - 0.16), lean = -0.2;
  const seat = (x, w2, z, hr = true, y = sy) => {
    box('cabin', 'seat', w2, ch, 0.5, x, y - ch / 2, z + 0.02, 0.028, -0.05); box('cabin', 'trim', w2 - 0.06, Math.max(0.03, y - ch - floor), 0.4, x, (y - ch + floor) / 2, z);
    box('cabin', 'seat', w2, bh, 0.12, x, y + bh / 2 - 0.02, z - 0.28 + lean * 0.12, 0.03, lean);
    if (S.seats === 'bucket' && w2 < 0.6) both((s) => { box('cabin', 'inA', 0.07, bh * 0.75, 0.16, x + s * (w2 / 2 - 0.02), y + bh * 0.42, z - 0.23 + lean * 0.1, 0.02, lean); box('cabin', 'inA', 0.07, 0.1, 0.44, x + s * (w2 / 2 - 0.02), y - 0.015, z + 0.03, 0.02, -0.05); });
    const n = Math.round(w2 / 0.12); for (let i = 1; i < n; i++) { const xx = x - w2 / 2 + i * w2 / n; if (Math.abs(xx - x) > w2 / 2 - 0.07 && w2 < 0.6) continue; box('cabin', 'seam', 0.008, 0.01, 0.4, xx, y - 0.001, z + 0.03, 0, -0.05); box('cabin', 'seam', 0.008, bh * 0.78, 0.01, xx, y + bh / 2, z - 0.225 + lean * 0.1, 0, lean); }
    if (hr) for (const hx of w2 > 0.8 ? [DX, -DX] : [x]) box('cabin', 'seat', 0.24, 0.13, 0.08, hx, y + bh + 0.045, z - 0.31 + lean * 0.3 - 0.03, 0.025, lean);
  };
  if (S.seats === 'bench') seat(0, zw(0) * 2 - 0.12, zs); else both((s) => seat(s * DX, K === 'exotic' || K === 'coupe' ? 0.44 : 0.48, zs));
  if (S.rear) seat(0, 2 * sh(S.ax[0])[1] - 0.74, K === 'offroad' ? -1.02 : C.zC + 0.54, false, sy);
  if (!S.hold && !work && K !== 'offroad') { const z1 = S.rear ? C.zC + 0.12 : C.zC + 0.34; quad('cabin', 'inA', [-beltX(C.zC) + 0.02, CC(1)[1] - 0.03, C.zC + 0.06], [beltX(C.zC) - 0.02, CC(1)[1] - 0.03, C.zC + 0.06], [zw(0) - 0.02, yb - 0.03, z1], [-zw(0) + 0.02, yb - 0.03, z1], [0, 1, 0]); }
  // mirror on the windscreen, sun visors
  const m0 = lerp(A(1), F(1), 0.86), mz = m0[2] - 0.09, my = m0[1] - 0.035;
  box('cabin', 'trim', 0.24, 0.065, 0.03, 0.0, my, mz, 0.01); box('cabin', 'mirror', 0.22, 0.05, 0.004, 0, my, mz - 0.017); rod('cabin', 'trim', [0, my, mz + 0.01], [0, C.yr - 0.01, C.zF + 0.01], 0.018);
  both((s) => box('cabin', 'head_liner', 0.34, 0.016, 0.1, s * DX, C.yr - 0.024, C.zF - 0.05, 0, 0.1));
  // what makes each one somebody's car
  if (K === 'muscle') for (const [x, y] of [[-0.03, 0.15], [0.03, 0.19]]) { rod('cabin', 'white', [0, my - 0.03, mz], [x, my - y + 0.025, mz], 0.004); box('cabin', 'dice', 0.05, 0.05, 0.05, x, my - y, mz, 0.008); box('cabin', 'dial', 0.012, 0.012, 0.002, x, my - y, mz - 0.026); box('cabin', 'dial', 0.012, 0.012, 0.002, x + 0.014, my - y + 0.014, mz - 0.026); box('cabin', 'dial', 0.012, 0.012, 0.002, x - 0.014, my - y - 0.014, mz - 0.026); }
  if (K === 'sedan') { rod('cabin', 'white', [0, my - 0.03, mz], [0, my - 0.08, mz], 0.003); sheet('cabin', 'accent', [[-0.03, my - 0.15, mz], [0.03, my - 0.15, mz], [0, my - 0.075, mz]], [[0, 1, 2]], () => [0, 0, -1]); }
  if (K === 'police') { box('cabin', 'trim', 0.2, 0.13, 0.2, 0, floor + th + 0.14, dashZ - 0.13, 0.01); for (let i = 0; i < 4; i++) box('cabin', i ? 'plate' : 'needle', 0.02, 0.012, 0.012, -0.05 + i * 0.034, floor + th + 0.17, dashZ - 0.234); box('cabin', 'lcd', 0.09, 0.022, 0.008, 0, floor + th + 0.125, dashZ - 0.233); box('cabin', 'grille', 0.05, 0.075, 0.03, -0.14, dashY - 0.16, dashZ + 0.0, 0.008);
    for (let i = -6; i <= 6; i++) rod('cabin', 'chrome', [i * 0.095, sy + 0.25, zs - 0.5], [i * 0.095, C.yr - 0.03, zs - 0.5], 0.008); for (const y of [sy + 0.25, sy + 0.5, C.yr - 0.05]) rod('cabin', 'chrome', [-0.6, y, zs - 0.5], [0.6, y, zs - 0.5], 0.014); }
  if (work || K === 'offroad') { box('cabin', 'plate', 0.16, 0.004, 0.11, -0.3, dashY + 0.008, dashZ + 0.17, 0, 0.05); turned('cabin', 'plate', 'y', [-0.12, dashY - 0.002, dashZ + 0.12], [[0, 0.03], [0.05, 0.025]], 10); }
  if (K === 'van' || K === 'truck') { box('cabin', 'wood', 0.2, 0.008, 0.26, -0.42, dashY + 0.01, dashZ + 0.17, 0, 0.12); box('cabin', 'plate', 0.17, 0.004, 0.21, -0.42, dashY + 0.018, dashZ + 0.165, 0, 0.12); turned('cabin', 'white', 'y', [-0.1, dashY - 0.005, dashZ + 0.14], [[0, 0.03], [0.09, 0.038]], 10); turned('cabin', 'accent', 'y', [-0.1, dashY + 0.025, dashZ + 0.14], [[0, 0.0345], [0.025, 0.037]], 10); }
}
function turned2(g, m, on, r, d) { const ring = (q, rr) => Array.from({ length: 12 }, (_, i) => on(i / 12 * Math.PI * 2, rr, q)); loft(g, m, [ring(-0.02, r), ring(d * 0.6, r), ring(d, r * 0.8)]); }

// ---------------------------------------------------------------- one wheel, outer face towards +x
{
  const r = S.r, w = K === 'exotic' || K === 'muscle' ? 0.27 : K === 'offroad' ? 0.29 : K === 'tow_truck' ? 0.25 : 0.23, h = w / 2, ri = r * (K === 'offroad' || K === 'truck' ? 0.55 : 0.66), look = S.look.rim, N = 20;
  pivot('wheel', 0, 0, 0);
  const ring = (x, rr) => Array.from({ length: N }, (_, i) => { const a = (i + 0.5) / N * Math.PI * 2; return [x, Math.sin(a) * rr, Math.cos(a) * rr]; });
  const tube = (m, prof) => { const v = prof.flatMap(([x, rr]) => ring(x, rr)), f = []; for (let p = 0; p + 1 < prof.length; p++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; f.push([p * N + i, p * N + j, (p + 1) * N + j, (p + 1) * N + i]); } return [v, f, m]; };
  const [tv, tf] = tube('tyre', [[-h, ri], [-h, r * 0.93], [-h * 0.8, r], [h * 0.8, r], [h, r * 0.93], [h, ri]]);
  sheet('wheel', 'tyre', tv, tf, ([x, y, z]) => Math.hypot(y, z) > r * 0.955 ? [0, y, z] : [Math.sign(x) * 3, y, z]);
  const [rv, rf] = tube('rim', [[h, ri + 0.004], [h + 0.012, ri], [h + 0.004, ri * 0.9], [h * 0.2, ri * 0.84]]);
  sheet('wheel', look === 'cap' ? 'chrome' : 'rim', rv, rf, ([, y, z]) => [1, -y * 2, -z * 2]);
  sheet('wheel', 'grille', ring(h * 0.2, ri * 0.85), [Array.from({ length: N }, (_, i) => i)], () => [1, 0, 0]);
  sheet('wheel', 'grille', ring(-h * 0.9, ri), [Array.from({ length: N }, (_, i) => i)], () => [-1, 0, 0]);
  if (K === 'muscle') { const [wv, wf] = tube('white', [[h + 0.003, r * 0.8], [h + 0.003, r * 0.84]]); sheet('wheel', 'white', wv, wf, () => [1, 0, 0]); }
  if (look === 'cap') { loft('wheel', 'chrome', [ring(h * 0.2, ri * 0.86), ring(h * 0.75, ri * 0.7), ring(h + 0.01, ri * 0.3)]); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; rod('wheel', 'grille', [h * 0.74, Math.sin(a) * ri * 0.72, Math.cos(a) * ri * 0.72], [h * 0.52, Math.sin(a) * ri * 0.79, Math.cos(a) * ri * 0.79], 0.012, 0.006, [0, Math.cos(a), -Math.sin(a)]); } }
  if (look === 'star' || look === 'five') { const n = 5; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = [0, Math.sin(a), Math.cos(a)], t = [0, Math.cos(a), -Math.sin(a)], q = (x, rr, e) => [x, d[1] * rr + t[1] * e, d[2] * rr + t[2] * e], w0 = look === 'star' ? 0.05 : 0.038, w1 = look === 'star' ? 0.034 : 0.055;
      loft('wheel', 'rim', [[q(h * 0.75, 0.02, -w0), q(h * 0.95, 0.02, 0), q(h * 0.75, 0.02, w0), q(h * 0.35, 0.02, 0)], [q(h * 0.8, ri * 0.93, -w1), q(h * 0.95, ri * 0.93, 0), q(h * 0.8, ri * 0.93, w1), q(h * 0.35, ri * 0.93, 0)]]); }
    turned('wheel', 'chrome', 'x', [h * 0.7, 0, 0], [[0, 0.055], [h * 0.35, 0.04]], 10); }
  if (look === 'steel') { loft('wheel', 'rim', [ring(h * 0.21, ri * 0.86), ring(h * 0.55, ri * 0.72), ring(h * 0.5, ri * 0.4)]); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; turned('wheel', 'grille', 'x', [h * 0.5, Math.sin(a) * ri * 0.58, Math.cos(a) * ri * 0.58], [[0, 0.022], [h * 0.09, 0.022]], 6); } turned('wheel', 'chrome', 'x', [h * 0.5, 0, 0], [[0, ri * 0.36], [h * 0.25, ri * 0.3], [h * 0.45, ri * 0.12]], 12); }
}

const res = await ba.asset.export(await finish(params.out));
return { car: K, warnings: res.warnings, bytes: res.bytes };

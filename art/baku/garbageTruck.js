// The Municipal Garbage Truck (#725): a cab-over 1980s rear loader with a side arm. From the repo root:
//   ba --session refuse script --params '{"out":"<abs path>/src/assets/models/garbageTruck.glb"}' <abs path>/art/baku/garbageTruck.js
// Origin on the ground at the middle, nose along +z, driver on the left (+x). garbageTruckMesh.ts paints the materials, hangs
// the wheels and moves the named parts (steer, needle_speed, needle_rpm, boom, forearm, claw, blade, bags); its TRUCK table
// repeats the axle, wheel, arm and cabin positions below, so change them together.
import { kit } from './kit.js';
await ba.session.reset({});

const { box: rawBox, prism, turned, rod: rawRod, loft, sheet, pivot, finish } = kit({
  skin: 0x5c7a3d, dark: 0x41562b, cab: 0xe8e6dc, trim: 0x24272e, chrome: 0xe2e7ec, rim: 0xc9ced4, tyre: 0x191a1e, well: 0x101114, grille: 0x15171c,
  worn: 0x8b8f92, rust: 0x6b4c2e, grime: 0x4b5a33, hazRed: 0xd93829, hazWhite: 0xf3efe4, sack: 0x1d1f26, glass: 0x1d3142,
  head: 0xfff2d0, tail: 0xd02020, turnL: 0xff9a20, turnR: 0xff9a20, beaconL: 0xf59e0b, beaconR: 0xf59e0b, plate: 0xf0ede2, mirror: 0x9fb4c4,
  carpet: 0x1e1d20, head_liner: 0xb9b2a4, inA: 0x34373f, inB: 0x6f7468, seat: 0x6b4a34, seam: 0x3d2a1e, dial: 0x0c0d10, gauge: 0xf3efe4, needle: 0xff4a20,
  lcd: 0x46ff9a, grip: 0xcfc6b0, mark: 0xe0481c, wood: 0x7a5233,
});
const box = (g, m, w, h, d, x, y, z, bevel = 0, tilt = 0) => rawBox(g, m, w, h, d, x, y, z, Math.min(w, h, d) < 0.1 ? 0 : bevel, tilt);
const rod = (g, m, a, b, w, t = w, flat, bevel = 0) => rawRod(g, m, a, b, w, t, flat ?? (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3 ? [1, 0, 0] : [0, 0, 1]), Math.min(w, t) < 0.1 ? 0 : bevel);
const both = (f) => { f(1); f(-1); };
const quad = (g, m, a, b, c, d, dir) => sheet(g, m, [a, b, c, d], [[0, 1, 2, 3]], () => dir);
const lerp = (a, b, t) => a + (b - a) * t;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const B = (...a) => box('body', ...a), R = (...a) => rod('body', ...a);

// ---------------------------------------------------------------- painted lettering, one flat quad per stroke
const FONT = {
  A: [[0, 0, 0, .7], [0, .7, .3, 1], [.3, 1, .7, 1], [.7, 1, 1, .7], [1, .7, 1, 0], [0, .4, 1, .4]], B: [[0, 0, 0, 1], [0, 1, .85, 1], [.85, 1, .85, .5], [0, .5, 1, .5], [1, .5, 1, 0], [1, 0, 0, 0]],
  C: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]], E: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [0, .5, .8, .5]], H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, .5, 1, .5]], I: [[.5, 0, .5, 1]],
  K: [[0, 0, 0, 1], [0, .4, 1, 1], [.35, .6, 1, 0]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 0, .5]], R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 0, .5], [.45, .5, 1, 0]], S: [[1, 1, 0, 1], [0, 1, 0, .5], [0, .5, 1, .5], [1, .5, 1, 0], [1, 0, 0, 0]],
  T: [[0, 1, 1, 1], [.5, 1, .5, 0]], Y: [[0, 1, .5, .5], [1, 1, .5, .5], [.5, .5, .5, 0]], 8: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0], [0, .5, 1, .5]], 6: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, .5], [1, .5, 0, .5]],
};
const textWidth = (s, h) => s.length * h * 0.78 - h * 0.23;
/** place(u, v): u along the line from its middle, v up from its foot */
function text(mat, s, h, place, dir) {
  const w = h * 0.55, t = h * 0.095, v = [], f = [];
  let u0 = -textWidth(s, h) / 2;
  for (const ch of s) {
    for (const [a, b, c, d] of FONT[ch] ?? []) {
      const p = [u0 + t + a * (w - 2 * t), t + b * (h - 2 * t)], q = [u0 + t + c * (w - 2 * t), t + d * (h - 2 * t)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), e = [(q[0] - p[0]) / l * t, (q[1] - p[1]) / l * t];
      f.push(range(4).map((i) => v.length + i));
      v.push(place(p[0] - e[0] - e[1], p[1] - e[1] + e[0]), place(p[0] - e[0] + e[1], p[1] - e[1] - e[0]), place(q[0] + e[0] + e[1], q[1] + e[1] - e[0]), place(q[0] + e[0] - e[1], q[1] + e[1] + e[0]));
    }
    u0 += h * 0.78;
  }
  sheet('body', mat, v, f, () => dir);
}

// ---------------------------------------------------------------- chassis
const AX = [-1.75, 1.95], WR = 0.46, TRACK = 0.96;
both((s) => {
  B('trim', 0.12, 0.18, 4.9, s * 0.42, 0.81, 0.3);
  R('trim', [s * 0.42, 0.74, -2.1], [s * 0.42, 0.6, -3.02], 0.07);
  // mudguards over the twin wheels, with flaps
  const arc = range(8).map((i) => { const a = 0.12 + i / 7 * (Math.PI - 0.12 - 0.35); return [AX[0] - Math.cos(a) * 0.52, WR + Math.sin(a) * 0.52]; });
  const thin = arc.map(([z, y]) => { const k = 0.545 / 0.52; return [AX[0] + (z - AX[0]) * k, WR + (y - WR) * k]; });
  loft('body', 'trim', arc.map(([z, y], i) => [[s * 0.5, y, z], [s * 1.1, y, z], [s * 1.1, thin[i][1], thin[i][0]], [s * 0.5, thin[i][1], thin[i][0]]]));
  B('grille', 0.56, 0.4, 0.02, s * 0.8, 0.36, -2.275); B('hazWhite', 0.5, 0.035, 0.006, s * 0.8, 0.2, -2.289);
  // underrun rail
  R('worn', [s * 1.04, 0.5, -1.02], [s * 1.04, 0.5, 1.2], 0.07, 0.04, [0, 1, 0]);
  for (const z of [-0.95, 1.1]) R('trim', [s * 1.03, 0.5, z], [s * 0.86, 0.96, z], 0.05);
});
for (const z of [-1.12, -0.1, 0.89]) B('trim', 1.8, 0.1, 0.1, 0, 0.95, z);
turned('body', 'trim', 'x', [-0.5, WR, AX[0]], [[0, 0.075], [1, 0.075]], 8); turned('body', 'trim', 'x', [-0.17, WR, AX[0]], [[0, 0.1], [0.08, 0.18], [0.26, 0.18], [0.34, 0.1]], 8);
B('trim', 1.6, 0.1, 0.12, 0, 0.45, AX[1]); R('trim', [0, 0.5, -1.6], [0, 0.6, 1.4], 0.08);
B('grille', 0.7, 0.34, 1.1, 0, 0.44, 2.2, 0.05); // engine and sump under the cab
// fuel tank on the right, toolbox and hydraulic tank on the left
turned('body', 'chrome', 'z', [-0.79, 0.68, -1.0], [[0, 0.18], [0.03, 0.21], [1.17, 0.21], [1.2, 0.18]], 10);
for (const z of [-0.8, 0]) turned('body', 'trim', 'z', [-0.79, 0.68, z - 0.02], [[0, 0.22], [0.04, 0.22]], 10);
turned('body', 'trim', 'x', [-1.04, 0.79, -0.4], [[0, 0.04], [0.09, 0.04]], 8);
B('dark', 0.34, 0.38, 0.72, 0.79, 0.7, -0.55, 0.02); B('trim', 0.012, 0.3, 0.6, 0.963, 0.7, -0.55); B('chrome', 0.02, 0.035, 0.1, 0.975, 0.76, -0.55);
B('worn', 0.3, 0.3, 0.42, 0.76, 0.73, 0.15, 0.03); turned('body', 'trim', 'y', [0.8, 0.88, 0.15], [[0, 0.045], [0.04, 0.045]], 8);
// exhaust: out at the tailpipe the game's smoke comes from
turned('body', 'worn', 'z', [-0.22, 0.6, -0.9], [[0, 0.05], [0.05, 0.1], [0.75, 0.1], [0.8, 0.05]], 8);
for (const [a, b] of [[[-0.22, 0.6, -0.88], [-0.3, 0.62, -2.28]], [[-0.3, 0.62, -2.26], [-0.6, 0.5, -2.56]], [[-0.6, 0.5, -2.54], [-0.6, 0.5, -3.1]]]) R(b[2] < -3 ? 'rust' : 'worn', a, b, 0.08, 0.08, [1, 0, 0], 0.02);

// ---------------------------------------------------------------- packer body
const ring = (o, z, top = 0) => { const r = [[0.98 + o * 0.6, 1.0 - o], [1.07 + o, 1.08 - o * 0.4], [1.07 + o, 2.36 + o * 0.4 - top], [0.86 + o * 0.4, 2.62 + o - top]]; return [...r, ...[...r].reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]); };
loft('body', 'skin', [ring(0, -2.24), ring(0, 0.07)]);
for (const z of [0.04, -0.4, -0.84, -1.28, -1.72, -2.18]) loft('body', z > 0 || z < -2 ? 'dark' : 'skin', [ring(0.035, z - 0.04), ring(0.035, z + 0.04)]);
both((s) => {
  R('dark', [s * 1.095, 1.12, 0], [s * 1.095, 1.12, -2.14], 0.09, 0.06, [0, 1, 0]); // rail along the foot
  // sign panel, its lettering and a stripe under it
  B('cab', 0.03, 0.46, 1.78, s * 1.118, 1.98, -1.06); B('hazRed', 0.012, 0.045, 1.78, s * 1.137, 1.72, -1.06); B('cab', 0.022, 0.09, 1.78, s * 1.118, 1.7, -1.06);
  const at = (h) => (u, v) => [s * 1.137, h + v, -1.06 - s * u];
  text('dark', 'HARBOR CITY', 0.2, at(1.98), [s, 0, 0]); text('dark', 'SANITATION', 0.15, at(1.79), [s, 0, 0]);
  // honest wear: rust creeping up from the foot rail, long scrapes between the ribs
  for (const [z, w, h] of [[-0.24, 0.16, 0.13], [-1.12, 0.2, 0.1], [-1.5, 0.12, 0.17], [-2.0, 0.17, 0.12]]) sheet('body', 'rust', [[-1, 0], [-0.85, 0.45], [-0.3, 0.6], [0.2, 0.35], [0.75, 0.5], [1, 0]].map(([u, v]) => [s * 1.0745, 1.165 + v * h * 0.7, z + u * w * 0.62]), [[0, 1, 2, 3, 4, 5]], () => [s, 0, 0]);
  for (const [z, y, w] of [[-0.62, 1.42, 0.24], [-1.06, 1.32, 0.3], [-1.93, 1.5, 0.22]]) quad('body', 'grime', [s * 1.0745, y, z - w / 2], [s * 1.0745, y + 0.03, z + w / 2], [s * 1.0745, y + 0.055, z + w / 2 - 0.02], [s * 1.0745, y + 0.02, z - w / 2 + 0.03], [s, 0, 0]);
  for (const z of [-0.1, -1.1, -2.04]) B(s > 0 ? 'turnL' : 'turnR', 0.03, 0.045, 0.09, s * 1.13, 1.12, z);
});
// roof hatch
B('dark', 0.9, 0.08, 0.62, 0, 2.645, -1.06); B('trim', 0.3, 0.03, 0.05, 0, 2.7, -0.84);

// the open charging hopper between cab and body, which the arm tips into
const HX = 0.84, H0 = 0.08, H1 = 1.0, HT = 2.44;
both((s) => { B('skin', 0.05, 1.46, H1 - H0, s * (HX - 0.025), 1.7, (H0 + H1) / 2); for (const z of [0.3, 0.97]) if (s < 0 || z > 0.9) B('dark', 0.03, 1.4, 0.05, s * (HX + 0.012), 1.7, z); });
B('skin', 2 * HX - 0.1, 1.46, 0.05, 0, 1.7, H1 - 0.025);
both((s) => quad('body', 'well', [s * (HX - 0.053), 1.5, H0], [s * (HX - 0.053), 1.5, H1], [s * (HX - 0.053), HT, H1], [s * (HX - 0.053), HT, H0], [-s, 0, 0]));
quad('body', 'well', [-0.8, 1.5, 0.076 + 0.01], [0.8, 1.5, 0.086], [0.8, HT, 0.086], [-0.8, HT, 0.086], [0, 0, 1]);
quad('body', 'well', [-0.8, 1.5, H1 - 0.053], [0.8, 1.5, H1 - 0.053], [0.8, HT, H1 - 0.053], [-0.8, HT, H1 - 0.053], [0, 0, -1]);
quad('body', 'well', [-0.8, 1.55, H0], [0.8, 1.55, H0], [0.8, 1.55, H1], [-0.8, 1.55, H1], [0, 1, 0]);
B('trim', 1.6, 0.03, H1 - H0 - 0.03, 0, 0.965, (H0 + H1) / 2);
both((s) => B('worn', 0.09, 0.05, H1 - H0 - 0.02, s * (HX - 0.025), HT + 0.01, (H0 + H1) / 2 + 0.02)); B('worn', 2 * HX - 0.14, 0.05, 0.09, 0, HT + 0.01, H1 - 0.03);
// right side: ladder up to it, and the engine's snorkel
for (const z of [0.44, 0.8]) { R('worn', [-0.95, 1.02, z], [-0.95, 2.6, z], 0.035); for (const y of [1.1, 2.3]) R('worn', [-0.95, y, z], [-0.84, y, z], 0.03, 0.03, [0, 0, 1]); }
for (let i = 0; i < 6; i++) R('worn', [-0.95, 1.14 + i * 0.24, 0.44], [-0.95, 1.14 + i * 0.24, 0.8], 0.03);
turned('body', 'trim', 'y', [-0.93, 0.98, 1.11], [[0, 0.055], [1.42, 0.055], [1.44, 0.1], [1.56, 0.09]], 8); R('trim', [-0.93, 1.04, 1.11], [-0.5, 0.92, 1.11], 0.09);
B('worn', 0.1, 0.04, 0.14, -0.86, 1.9, 1.05);

// ---------------------------------------------------------------- tailgate and rear hopper
const up = (z, y0, y1, y2) => { const r = [[1.07, y0], [1.07, y1], [0.86, y2]]; return [...r, ...[...r].reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]); };
loft('body', 'dark', [up(-2.245, 1.64, 2.33, 2.585), up(-2.5, 1.64, 2.31, 2.56), up(-3.0, 1.69, 2.0, 2.19)]);
const wall = [[-2.245, 1.0], [-2.245, 1.7], [-3.02, 1.73], [-3.13, 1.42], [-3.2, 1.0], [-3.13, 0.82], [-2.76, 0.7], [-2.32, 0.76]];
both((s) => {
  prism('body', 'dark', wall, s * 0.985, s * 1.085);
  // hydraulic rams that lift the gate, and the crew's grab rails
  turned('body', 'trim', 'x', [s * 1.085 - (s < 0 ? 0.075 : 0), 1.12, -2.36], [[0, 0.05], [0.075, 0.05]], 8); turned('body', 'trim', 'x', [s * 1.07 - (s < 0 ? 0.09 : 0), 2.05, -2.74], [[0, 0.05], [0.09, 0.05]], 8);
  const p = (t) => [s * 1.13, lerp(1.12, 2.05, t), lerp(-2.36, -2.74, t)];
  R('hazRed', p(0.05), p(0.62), 0.085, 0.07, [0, 0, 1], 0.015); R('chrome', p(0.6), p(0.97), 0.045, 0.04, [0, 0, 1]);
  R('chrome', [s * 1.14, 1.15, -3.05], [s * 1.14, 1.86, -2.93], 0.032); for (const [y, z] of [[1.17, -3.047], [1.84, -2.933]]) R('chrome', [s * 1.14, y, z], [s * 1.06, y, z], 0.03, 0.03, [0, 0, 1]);
  // hazard stripes down the jambs
  const j0 = [0.99, -3.213], j1 = [1.42, -3.142], j2 = [1.72, -3.036];
  const on = (t) => t < 0.58 ? [lerp(j0[0], j1[0], t / 0.58), lerp(j0[1], j1[1], t / 0.58)] : [lerp(j1[0], j2[0], (t - 0.58) / 0.42), lerp(j1[1], j2[1], (t - 0.58) / 0.42)];
  const cuts = [0, 0.145, 0.29, 0.435, 0.58, 0.72, 0.86, 1];
  cuts.slice(1).forEach((t, i) => { const a = on(cuts[i]), b = on(t); quad('body', i % 2 ? 'hazWhite' : 'hazRed', [s * 0.99, ...a], [s * 1.08, ...a], [s * 1.08, ...b], [s * 0.99, ...b], [0, 0, -1]); });
  // lamps on the beam, repeated up high
  B('tail', 0.24, 0.11, 0.04, s * 0.84, 0.6, -3.135, 0.01); B(s > 0 ? 'turnL' : 'turnR', 0.13, 0.11, 0.04, s * 0.63, 0.6, -3.135, 0.01); B('plate', 0.08, 0.09, 0.03, s * 0.5, 0.6, -3.13);
  B('tail', 0.16, 0.08, 0.04, s * 0.9, 1.94, -3.01, 0.01); B(s > 0 ? 'turnL' : 'turnR', 0.1, 0.08, 0.04, s * 0.74, 1.94, -3.01, 0.01);
  // riding steps
  B('worn', 0.36, 0.035, 0.24, s * 0.88, 0.44, -3.205); for (const x of [0.74, 1.02]) B('trim', 0.03, 0.12, 0.05, s * x, 0.5, -3.09);
});
B('trim', 2.08, 0.14, 0.12, 0, 0.6, -3.06, 0.015); both((s) => B('trim', 0.07, 0.16, 0.08, s * 0.95, 0.74, -3.05));
B('plate', 0.38, 0.13, 0.012, 0, 0.6, -3.128); text('dark', 'SAN 86', 0.075, (u, v) => [-u, 0.563 + v, -3.138], [0, 0, -1]);
for (const x of [-0.16, 0, 0.16]) B('tail', 0.09, 0.05, 0.05, x, 2.2, -2.99);
for (let i = 0; i < 12; i++) { const x0 = -0.99 + i * 0.165; quad('body', i % 2 ? 'hazWhite' : 'hazRed', [x0, 1.71, -3.006], [x0 + 0.165, 1.71, -3.006], [x0 + 0.165, 1.8, -3.006], [x0, 1.8, -3.006], [0, 0, -1]); }
text('hazWhite', 'KEEP BACK', 0.14, (u, v) => [-u, 1.865 + v, -3.006], [0, 0, -1]);
// the bowl the bags go in: worn bright inside, with a rolled lip
const bowl = [[-3.17, 1.0], [-3.09, 0.86], [-2.75, 0.75], [-2.36, 0.81], [-2.29, 1.05]];
sheet('body', 'worn', bowl.flatMap(([z, y]) => [[-0.99, y, z], [0.99, y, z]]), range(4).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, , z]) => [0, 0.6, -2.74 - z]);
const under = [[-3.2, 1.0], [-3.13, 0.825], [-2.76, 0.705], [-2.32, 0.765], [-2.25, 1.0]];
sheet('body', 'dark', under.flatMap(([z, y]) => [[-0.99, y, z], [0.99, y, z]]), range(4).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, y - 1.1, z + 2.74]);
B('chrome', 1.97, 0.05, 0.05, 0, 1.01, -3.185, 0.012);
quad('body', 'well', [-0.985, 1.0, -2.285], [0.985, 1.0, -2.285], [0.985, 1.66, -2.285], [-0.985, 1.66, -2.285], [0, 0, -1]);
both((s) => quad('body', 'grime', [s * 0.982, 1.05, -2.3], [s * 0.982, 1.05, -3.1], [s * 0.982, 1.62, -3.0], [s * 0.982, 1.62, -2.3], [-s, 0, 0]));
// the blade sweeps the bowl
pivot('blade', 0, 1.57, -2.62);
turned('blade', 'trim', 'x', [-0.97, 1.57, -2.62], [[0, 0.05], [1.94, 0.05]], 8);
loft('blade', 'hazRed', [-0.95, 0.95].map((x) => [[1.6, -2.6], [1.57, -2.66], [1.3, -2.68], [1.09, -2.6], [1.09, -2.57], [1.3, -2.64], [1.54, -2.6]].map(([y, z]) => [x, y, z])));
box('blade', 'worn', 1.88, 0.05, 0.035, 0, 1.075, -2.585);
for (const x of [-0.6, 0, 0.6]) box('blade', 'trim', 0.05, 0.36, 0.035, x, 1.36, -2.69);
// what has been thrown in so far
pivot('bags', 0, 0.755, -2.74);
for (const [x, z, r, sq] of [[-0.68, -2.76, 0.19, 1.15], [-0.26, -2.74, 0.2, 1.1], [0.19, -2.77, 0.18, 1.2], [0.63, -2.74, 0.2, 1.1]]) {
  turned('bags', 'sack', 'y', [x, 0.755, z], [[0, r * 0.75], [r * 0.5, r], [r * 0.95, r * 0.78], [r * 1.3, r * 0.2]], 6, sq);
}

// ---------------------------------------------------------------- side arm: stands folded in the gap beside the charging hopper
const ARM = [0.98, 1.1, 0.65], BOOM = 1.42, REACH = 0.75, OUT = 0.16;
B('trim', 0.5, 0.12, 0.34, 0.7, 0.82, ARM[2]); for (const z of [-0.14, 0.14]) B('trim', 0.17, 0.34, 0.05, 0.95, 1.03, ARM[2] + z, 0.01);
pivot('boom', ...ARM);
turned('boom', 'chrome', 'z', [ARM[0], ARM[1], ARM[2] - 0.18], [[0, 0.055], [0.36, 0.055]], 8);
box('boom', 'hazRed', 0.1, BOOM - 0.02, 0.18, ARM[0], ARM[1] + BOOM / 2, ARM[2], 0.018);
turned('boom', 'trim', 'y', [ARM[0], ARM[1] + 0.2, ARM[2] - 0.135], [[0, 0.038], [0.62, 0.038]], 8); turned('boom', 'chrome', 'y', [ARM[0], ARM[1] + 0.8, ARM[2] - 0.135], [[0, 0.02], [0.44, 0.02]], 6);
for (const y of [0.18, 1.24]) box('boom', 'trim', 0.07, 0.06, 0.09, ARM[0], ARM[1] + y, ARM[2] - 0.12);
for (const y of [0.35, 0.95]) box('boom', 'hazWhite', 0.106, 0.09, 0.186, ARM[0], ARM[1] + y, ARM[2]);
const EL = [ARM[0], ARM[1] + BOOM, ARM[2]]; // modelled reaching straight out
pivot('forearm', ...EL);
turned('forearm', 'chrome', 'z', [EL[0], EL[1], EL[2] - 0.13], [[0, 0.05], [0.26, 0.05]], 8);
for (const z of [-0.105, 0.105]) box('forearm', 'trim', 0.13, 0.26, 0.03, EL[0], EL[1] + 0.08, EL[2] + z);
box('forearm', 'trim', REACH, 0.09, 0.13, EL[0] + REACH / 2, EL[1] + OUT, EL[2], 0.012);
const CL = [EL[0] + REACH, EL[1] + OUT, EL[2]];
pivot('claw', ...CL);
box('claw', 'trim', 0.1, 0.13, 0.83, ...CL); turned('claw', 'chrome', 'z', [CL[0], CL[1], CL[2] - 0.09], [[0, 0.075], [0.18, 0.075]], 8);
both((s) => { box('claw', 'hazRed', 0.5, 0.11, 0.05, CL[0] + 0.27, CL[1], CL[2] + s * 0.4, 0.012); box('claw', 'grille', 0.3, 0.08, 0.02, CL[0] + 0.32, CL[1], CL[2] + s * 0.365); });

// ---------------------------------------------------------------- cab shell
const Z0 = 1.22, ZC = 2.83, ZF = 2.95, SILL = 0.62, CREASE = 1.0, BELT = 1.44, ROOF = 2.28, AR = 0.57;
const low = (y) => y < CREASE ? lerp(1.05, 1.08, (y - SILL) / (CREASE - SILL)) : lerp(1.08, 1.065, (y - CREASE) / (BELT - CREASE)); // half width below the windows
const high = (y) => lerp(1.055, 0.98, (y - BELT) / (ROOF - BELT)); // and above
const zs = (y) => lerp(2.8, 2.72, (y - BELT) / (ROOF - BELT)), fx = (y) => lerp(0.965, 0.905, (y - BELT) / (ROOF - BELT)), fz = (y) => lerp(2.925, 2.845, (y - BELT) / (ROOF - BELT));
both((s) => {
  const t0 = Math.asin((SILL - WR) / AR), arc = range(11).map((i) => { const t = Math.PI - t0 - i / 10 * (Math.PI - 2 * t0); return [AX[1] + Math.cos(t) * AR, WR + Math.sin(t) * AR]; });
  const st = [[Z0, SILL], ...arc, [ZC, SILL]];
  const v = st.flatMap(([z, y0]) => [y0, Math.max(CREASE, y0 + 0.012), BELT].map((y) => [s * low(y), y, z]));
  sheet('body', 'cab', v, range(st.length - 1).flatMap((i) => [[3 * i, 3 * i + 1, 3 * i + 4, 3 * i + 3], [3 * i + 1, 3 * i + 2, 3 * i + 5, 3 * i + 4]]), () => [s, 0, 0]);
  // corner of the nose
  const c = [SILL, CREASE, BELT].flatMap((y) => [[s * low(y), y, ZC], [s * 0.985, y, ZF]]);
  sheet('body', 'cab', c, [[0, 1, 3, 2], [2, 3, 5, 4]], () => [s, 0, 1]);
  // wheel arch: liner, inner wall and a black lip
  sheet('body', 'well', arc.flatMap(([z, y]) => [[s * (low(y) - 0.02), y, z], [s * 0.72, y, z]]), range(10).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), ([, y, z]) => [0, WR - y, AX[1] - z]);
  sheet('body', 'well', arc.map(([z, y]) => [s * 0.72, y, z]), [range(11)], () => [s, 0, 0]);
  loft('body', 'trim', arc.map(([z, y]) => { const k = (AR + 0.045) / AR, z2 = AX[1] + (z - AX[1]) * k, y2 = WR + (y - WR) * k; return [[s * (low(y) - 0.02), y, z], [s * (low(y) + 0.03), y, z], [s * (low(y2) + 0.022), y2, z2], [s * (low(y2) - 0.02), y2, z2]]; }));
  // belt ledge, rear quarter, header and the thick front pillar
  sheet('body', 'cab', [[s * low(BELT), BELT, Z0], [s * low(BELT), BELT, ZC], [s * 0.985, BELT, ZF], [s * 0.94, BELT, 2.9], [s * 1.03, BELT, 2.78], [s * 1.03, BELT, Z0]], [[0, 1, 4, 5], [1, 2, 3, 4]], () => [0, 1, 0]);
  const at = (y, z) => [s * high(y), y, z];
  quad('body', 'cab', at(BELT, Z0), at(BELT, 1.5), at(ROOF, 1.5), at(ROOF, Z0), [s, 0, 0]);
  quad('body', 'cab', at(2.19, 1.5), at(2.19, zs(2.19)), at(ROOF, zs(ROOF)), at(ROOF, 1.5), [s, 0, 0]);
  quad('body', 'cab', at(BELT, zs(BELT)), at(ROOF, zs(ROOF)), [s * fx(ROOF), ROOF, fz(ROOF)], [s * fx(BELT), BELT, fz(BELT)], [s, 0, 1]);
  quad('glass', 'glass', at(BELT, 1.5), at(BELT, zs(BELT)), at(2.19, zs(2.19)), at(2.19, 1.5), [s, 0.1, 0]);
  // rubber round the door glass, and the quarter-light bar
  const rim = [[BELT + 0.012, 1.51], [BELT + 0.012, zs(BELT) - 0.012], [2.185, zs(2.19) - 0.012], [2.185, 1.51]].map(([y, z]) => [s * (high(y) + 0.006), y, z]);
  rim.forEach((p, i) => R('trim', p, rim[(i + 1) % 4], 0.03, 0.03, [1, 0, 0])); R('trim', [s * (high(BELT) + 0.004), BELT, 2.48], [s * (high(2.19) + 0.004), 2.19, 2.42], 0.028, 0.028, [1, 0, 0]);
  // door: shut lines, handle, hinges, number and stripe
  const flank = (y, z, o = 0.004) => [s * (low(y) + o), y, z];
  R('grille', flank(SILL + 0.02, 1.32), flank(CREASE, 1.32), 0.014, 0.008); R('grille', flank(CREASE, 1.32), flank(BELT, 1.32), 0.014, 0.008);
  R('grille', flank(SILL + 0.02, 2.66), flank(CREASE, 2.66), 0.014, 0.008); R('grille', flank(CREASE, 2.66), flank(BELT, 2.66), 0.014, 0.008);
  R('grille', [s * (high(BELT) + 0.004), BELT, 1.32], [s * (high(ROOF) + 0.004), 2.26, 1.32], 0.014, 0.008);
  R('chrome', flank(1.33, 1.4, 0.03), flank(1.33, 1.56, 0.03), 0.035, 0.03, [0, 1, 0]); for (const y of [1.12, 1.36]) R('trim', flank(y - 0.035, 2.685, 0.01), flank(y + 0.035, 2.685, 0.01), 0.04, 0.03);
  for (const [a, b] of [[1.34, 2.64], [2.68, ZC]]) R('hazRed', flank(1.1, a, 0.006), flank(1.1, b, 0.006), 0.045, 0.008, [0, 1, 0]); R('hazRed', flank(1.1, 1.225, 0.006), flank(1.1, 1.3, 0.006), 0.045, 0.008, [0, 1, 0]);
  text('dark', '86', 0.22, (u, v) => flank(1.165 + v, 2.02 - s * u, 0.006), [s, 0, 0]);
  // grab rails and steps
  R('chrome', [s * 1.115, 1.2, 1.27], [s * 1.05, 2.1, 1.27], 0.03); for (const y of [1.22, 2.08]) R('chrome', [s * lerp(1.115, 1.05, (y - 1.2) / 0.9), y, 1.27], [s * 1.0, y, 1.27], 0.026, 0.026, [0, 0, 1]);
  B('worn', 0.2, 0.035, 0.24, s * 0.99, 0.4, 2.69); for (const z of [2.6, 2.78]) B('trim', 0.03, 0.24, 0.03, s * 0.95, 0.52, z);
  // west-coast mirrors on tube arms
  for (const y of [1.7, 2.02]) R('chrome', [s * (high(y) - 0.02), y, 2.7], [s * 1.235, y, 2.82], 0.022);
  B('trim', 0.15, 0.4, 0.05, s * 1.235, 1.86, 2.83); quad('body', 'mirror', [s * 1.18, 1.68, 2.802], [s * 1.29, 1.68, 2.802], [s * 1.29, 2.04, 2.802], [s * 1.18, 2.04, 2.802], [0, 0, -1]);
  // lamps: twin round headlights in a square bezel, indicator below
  B('chrome', 0.4, 0.21, 0.03, s * 0.73, 1.0, ZF + 0.012, 0.012); B('grille', 0.36, 0.17, 0.01, s * 0.73, 1.0, ZF + 0.03);
  for (const x of [0.64, 0.82]) { turned('body', 'chrome', 'z', [s * x, 1.0, ZF + 0.03], [[0, 0.082], [0.022, 0.08]], 10); sheet('body', 'head', range(10).map((i) => { const a = (i + 0.5) / 5 * Math.PI; return [s * x + Math.cos(a) * 0.066, 1 + Math.sin(a) * 0.066, ZF + 0.056]; }), [range(10)], () => [0, 0, 1]); }
  B(s > 0 ? 'turnL' : 'turnR', 0.28, 0.055, 0.035, s * 0.73, 0.85, ZF + 0.012, 0.008);
  R('hazRed', [s * 0.985, 1.215, ZF], [s * 1.08, 1.1, ZC], 0.045, 0.014, [0, 1, 0]);
  // tow hooks, and slashes on the ends of the bumper
  B('trim', 0.05, 0.08, 0.09, s * 0.42, 0.485, 3.05);
  for (let i = 0; i < 3; i++) { const x = 0.6 + i * 0.13; quad('body', 'hazRed', [s * x, 0.545, 3.124], [s * (x + 0.065), 0.545, 3.124], [s * (x + 0.125), 0.755, 3.124], [s * (x + 0.06), 0.755, 3.124], [0, 0, 1]); }
  // rust at the arch and sill
  sheet('body', 'rust', [[1.36, 0.63], [1.36, 0.76], [1.3, 0.7], [1.25, 0.72], [1.235, 0.63]].map(([z, y]) => flank(y, z, 0.0035)), [range(5)], () => [s, 0, 0]);
  if (s < 0) for (const i of [0, 1]) turned('body', 'chrome', 'z', [-0.72 - i * 0.09, 2.425, 2.3], [[0, 0.018], [0.22 + i * 0.05, 0.022], [0.3 + i * 0.05, 0.04]], 6); // air horns
});
quad('body', 'cab', [-0.985, SILL, ZF], [0.985, SILL, ZF], [0.985, BELT, ZF], [-0.985, BELT, ZF], [0, 0, 1]);
quad('body', 'cab', [-0.985, BELT, ZF], [0.985, BELT, ZF], [0.94, BELT, 2.9], [-0.94, BELT, 2.9], [0, 1, 0]);
sheet('body', 'cab', [[SILL, 1.05], [CREASE, 1.08], [BELT, 1.06], [ROOF, 0.98]].flatMap(([y, x]) => [[-x, y, Z0], [x, y, Z0]]), range(3).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 0, -1]);
quad('body', 'well', [-1.04, SILL + 0.01, Z0], [1.04, SILL + 0.01, Z0], [1.04, SILL + 0.01, 1.38], [-1.04, SILL + 0.01, 1.38], [0, -1, 0]); quad('body', 'well', [-0.72, SILL + 0.01, 1.38], [0.72, SILL + 0.01, 1.38], [0.72, SILL + 0.01, 2.51], [-0.72, SILL + 0.01, 2.51], [0, -1, 0]); quad('body', 'well', [-0.95, SILL + 0.01, 2.51], [0.95, SILL + 0.01, 2.51], [0.95, SILL + 0.01, ZF], [-0.95, SILL + 0.01, ZF], [0, -1, 0]);
// windscreen in two panes
quad('glass', 'glass', [-fx(BELT), BELT, fz(BELT)], [fx(BELT), BELT, fz(BELT)], [fx(2.19), 2.19, fz(2.19)], [-fx(2.19), 2.19, fz(2.19)], [0, 0.1, 1]);
quad('body', 'cab', [-fx(2.19), 2.19, fz(2.19)], [fx(2.19), 2.19, fz(2.19)], [fx(ROOF), ROOF, fz(ROOF)], [-fx(ROOF), ROOF, fz(ROOF)], [0, 0, 1]);
{
  const p = (x, y, o = 0.005) => [x, y, fz(y) + o], e = 0.012, r = [[-fx(BELT) + e, BELT + e], [fx(BELT) - e, BELT + e], [fx(2.19) - e, 2.185], [-fx(2.19) + e, 2.185]];
  r.forEach(([x, y], i) => R('trim', p(x, y), p(...r[(i + 1) % 4]), 0.032, 0.03, [0, 0, 1])); R('trim', p(0, BELT), p(0, 2.19), 0.026, 0.03, [0, 0, 1]);
  for (const x of [0.12, -0.72]) { R('grille', p(x + 0.3, BELT + 0.015, 0.03), p(x + 0.1, BELT + 0.17, 0.026), 0.016, 0.012, [1, 0, 0]); R('grille', p(x - 0.08, BELT + 0.09, 0.024), p(x + 0.42, BELT + 0.3, 0.022), 0.02, 0.012, [0, 1, 0]); }
}
// roof, visor, marker lights, horns and the beacon bar
box('body', 'cab', 2.0, 0.1, 1.66, 0, ROOF + 0.055, 2.03, 0.035); box('body', 'cab', 1.3, 0.035, 0.9, 0, ROOF + 0.115, 1.75, 0.015);
prism('body', 'dark', [[2.84, 2.33], [2.84, 2.295], [3.0, 2.255], [3.0, 2.275]], -0.9, 0.9);
for (const x of [-0.44, -0.22, 0, 0.22, 0.44]) B(x > 0 ? 'turnL' : 'turnR', 0.09, 0.045, 0.06, x, ROOF + 0.125, 2.79, 0.01);
B('trim', 1.1, 0.045, 0.17, 0, ROOF + 0.15, 2.25, 0.01);
for (const [x, m] of [[0.44, 'beaconL'], [-0.44, 'beaconR']]) { turned('body', 'trim', 'y', [x, ROOF + 0.165, 2.25], [[0, 0.095], [0.03, 0.095]], 8); turned('body', m, 'y', [x, ROOF + 0.19, 2.25], [[0, 0.082], [0.09, 0.076], [0.125, 0.045]], 8); }
B('hazWhite', 0.52, 0.09, 0.1, 0, ROOF + 0.215, 2.25, 0.01);
// grille and bumper
B('chrome', 0.94, 0.4, 0.02, 0, 0.98, ZF + 0.008); B('grille', 0.88, 0.34, 0.012, 0, 0.98, ZF + 0.02);
for (let i = 0; i < 6; i++) B('chrome', 0.86, 0.022, 0.03, 0, 0.84 + i * 0.056, ZF + 0.03); B('chrome', 0.03, 0.34, 0.036, 0, 0.98, ZF + 0.032);
B('chrome', 0.24, 0.075, 0.02, 0, 1.3, ZF + 0.008, 0.006); B('dark', 0.2, 0.045, 0.01, 0, 1.3, ZF + 0.021); R('hazRed', [-0.985, 1.215, ZF + 0.003], [0.985, 1.215, ZF + 0.003], 0.045, 0.01, [0, 1, 0]);
loft('body', 'cab', [[-1.1, 2.8], [-1.08, 2.98], [-0.98, 3.06], [0.98, 3.06], [1.08, 2.98], [1.1, 2.8]].map(([x, z], i) => { const k = [[0.06, 0], [0.055, 0.03], [0.02, 0.06], [-0.02, 0.06], [-0.055, 0.03], [-0.06, 0]][i]; const o = i < 3 ? -1 : 1, dx = Math.abs(k[0]) * o, dz = k[1]; return [[x - dx, 0.52, z - dz], [x + dx, 0.52, z + dz], [x + dx, 0.78, z + dz], [x - dx, 0.78, z - dz]]; }));
both((s) => B('trim', 0.1, 0.1, 0.3, s * 0.42, 0.72, 2.88)); B('plate', 0.42, 0.15, 0.012, 0, 0.65, 3.128); text('dark', 'SAN 86', 0.085, (u, v) => [u, 0.608 + v, 3.138], [0, 0, 1]);
for (const [x, w] of [[-0.3, 0.12], [0.36, 0.17]]) B('worn', w, 0.02, 0.005, x, 0.765, 3.124);

// ---------------------------------------------------------------- cabin
const FLOOR = 0.68, DX = 0.5, dashY = 1.445, dashZ = 2.63, FIRE = 2.88, C = (...a) => box('cabin', ...a), cq = (...a) => quad('cabin', ...a);
cq('carpet', [-0.7, FLOOR, 1.26], [0.7, FLOOR, 1.26], [0.7, FLOOR, FIRE], [-0.7, FLOOR, FIRE], [0, 1, 0]);
cq('carpet', [-0.7, FLOOR, FIRE], [0.7, FLOOR, FIRE], [0.7, BELT, FIRE], [-0.7, BELT, FIRE], [0, 0, -1]);
sheet('cabin', 'inB', [[FLOOR, 1.03], [CREASE, 1.04], [BELT, 1.03], [ROOF - 0.01, 0.95]].flatMap(([y, x]) => [[-x, y, 1.25], [x, y, 1.25]]), range(3).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 0, 1]);
cq('head_liner', [-0.95, ROOF - 0.012, 1.25], [0.95, ROOF - 0.012, 1.25], [0.86, ROOF - 0.012, 2.82], [-0.86, ROOF - 0.012, 2.82], [0, -1, 0]);
cq('trim', [-fx(2.18) + 0.02, 2.18, fz(2.18) - 0.03], [fx(2.18) - 0.02, 2.18, fz(2.18) - 0.03], [fx(ROOF) - 0.02, ROOF, fz(ROOF) - 0.03], [-fx(ROOF) + 0.02, ROOF, fz(ROOF) - 0.03], [0, 0, -1]);
both((s) => {
  cq('carpet', [s * 0.7, FLOOR, 1.25], [s * 0.7, FLOOR, FIRE], [s * 0.7, 1.07, FIRE], [s * 0.7, 1.07, 1.25], [-s, 0, 0]); sheet('cabin', 'carpet', [[0.7, 1.25], [1.04, 1.25], [1.04, ZC], [0.96, FIRE], [0.7, FIRE]].map(([x, z]) => [s * x, 1.07, z]), [range(5)], () => [0, 1, 0]);
  cq('carpet', [s * 0.7, 1.07, FIRE], [s * 0.96, 1.07, FIRE], [s * 0.96, BELT, FIRE], [s * 0.7, BELT, FIRE], [0, 0, -1]); cq('inA', [s * 1.04, 1.07, ZC], [s * 0.96, 1.07, FIRE], [s * 0.96, BELT, FIRE], [s * 1.03, BELT, ZC], [-s, 0, -1]);
  cq('inA', [s * 1.04, 1.07, 1.25], [s * 1.04, 1.07, ZC], [s * 1.04, 1.25, ZC], [s * 1.04, 1.25, 1.25], [-s, 0, 0]); cq('inB', [s * 1.04, 1.25, 1.25], [s * 1.04, 1.25, ZC], [s * 1.03, BELT, ZC], [s * 1.03, BELT, 1.25], [-s, 0, 0]);
  const i = (y, z) => [s * (high(y) - 0.025), y, z];
  cq('inB', i(BELT, 1.25), i(BELT, 1.5), i(ROOF, 1.5), i(ROOF, 1.25), [-s, 0, 0]); cq('trim', i(2.18, 1.5), i(2.18, zs(2.18)), i(ROOF, zs(ROOF)), i(ROOF, 1.5), [-s, 0, 0]);
  cq('trim', i(BELT, zs(BELT) - 0.01), i(ROOF, zs(ROOF) - 0.01), [s * (fx(ROOF) - 0.012), ROOF, fz(ROOF) - 0.022], [s * (fx(BELT) - 0.012), BELT, fz(BELT) - 0.022], [-s, 0, -1]);
  C('inA', 0.07, 0.055, 0.5, s * 1.0, 1.22, 2.0, 0.014); C('chrome', 0.02, 0.03, 0.1, s * 1.025, 1.33, 2.38);
  box('cabin', 'head_liner', 0.36, 0.016, 0.1, s * DX, ROOF - 0.03, 2.72, 0, 0.1);
});
const w = 1.02;
prism('cabin', 'inA', [[FIRE + 0.02, dashY - 0.05], [dashZ + 0.12, dashY], [dashZ + 0.01, dashY - 0.015], [dashZ, dashY - 0.055], [dashZ + 0.035, dashY - 0.075], [FIRE + 0.02, dashY - 0.12]], -0.94, 0.94, 0.008);
both((s) => prism('cabin', 'inA', [[2.8, dashY - 0.03], [dashZ + 0.02, dashY - 0.018], [dashZ + 0.02, dashY - 0.075], [2.8, dashY - 0.11]], s * 0.935, s * w)); // the ends stop short of the slanting corners
prism('cabin', 'inB', [[FIRE - 0.01, dashY - 0.07], [dashZ + 0.045, dashY - 0.07], [dashZ + 0.07, dashY - 0.25], [dashZ + 0.16, dashY - 0.34], [FIRE - 0.01, dashY - 0.34]], -0.93, 0.93);
C('seam', 0.4, 0.004, 0.01, -DX, dashY - 0.19, dashZ + 0.058); C('seam', 0.4, 0.004, 0.01, -DX, dashY - 0.3, dashZ + 0.105); C('chrome', 0.05, 0.02, 0.012, -DX, dashY - 0.215, dashZ + 0.052);
for (const x of [-0.82, -0.02]) { C('grille', 0.15, 0.06, 0.02, x, dashY - 0.12, dashZ + 0.046); for (let i = 0; i < 3; i++) cq('chrome', ...[[-1, 0], [1, 0], [1, 0.005], [-1, 0.005]].map(([u, v]) => [x + u * 0.07, dashY - 0.14 + i * 0.019 + v, dashZ + 0.032]), [0, 0, -1]); }
{ // binnacle and dials, laid out like the box truck's (cars.js)
  const bw = 0.42, by = dashY + 0.035, bz = dashZ - 0.06, cut = 0.075;
  prism('cabin', 'inA', [[bz + 0.24, by - 0.05], [bz + 0.14, by + 0.055], [bz - 0.025 + cut, by + 0.05], [bz - 0.03 + cut, by + 0.035], [bz + 0.1, by + 0.03], [bz + 0.12, by - 0.02]], DX - bw / 2, DX + bw / 2);
  both((s) => prism('cabin', 'inA', [[bz + 0.14, by + 0.05], [bz - 0.02 + cut, by + 0.045], [bz + 0.02, by - 0.11], [bz + 0.14, by - 0.11]], DX + s * bw / 2 - 0.012, DX + s * bw / 2 + 0.012));
  const f0 = [by - 0.105, bz + 0.035], f1 = [by + 0.036, bz + 0.085], len = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]), uy = (f1[0] - f0[0]) / len, uz = (f1[1] - f0[1]) / len, nz = -uy, ny = uz;
  const at = (u, v, o = 0) => [DX + u, f0[0] + uy * v + ny * o, f0[1] + uz * v + nz * o];
  cq('dial', at(-bw / 2, 0), at(bw / 2, 0), at(bw / 2, len), at(-bw / 2, len), [0, ny, nz]);
  const disc = (m, u, v, r, o, n = 12) => sheet('cabin', m, range(n).map((i) => { const a = i / n * Math.PI * 2; return at(u + Math.cos(a) * r, v + Math.sin(a) * r, o); }), [range(n)], () => [0, ny, nz]);
  const tick = (u, v, a, r0, r1, wide, m, o, g = 'cabin') => { const c = Math.cos(a), q = Math.sin(a), p = (r, e) => at(u - q * r + c * e, v + c * r + q * e, o); quad(g, m, p(r0, -wide / 2), p(r0, wide / 2), p(r1, wide / 2), p(r1, -wide / 2), [0, ny, nz]); };
  const clock = (g, u, v, r, n, red = 99) => {
    disc('chrome', u, v, r + 0.005, 0.003); disc('dial', u, v, r, 0.006);
    for (let i = 0; i <= n; i++) { const a = -2.2 + 4.4 * i / n; tick(u, v, a, r * (i % 2 ? 0.8 : 0.68), r * 0.94, i % 2 ? 0.0025 : 0.004, i >= red ? 'needle' : 'gauge', 0.009); }
    if (g !== 'cabin') pivot(g, ...at(u, v, 0.012));
    tick(u, v, g === 'cabin' ? -0.6 : 0, -r * 0.15, r * 0.82, 0.005, 'needle', 0.012, g); disc('trim', u, v, r * 0.14, 0.015, 8);
  };
  const mid = len / 2;
  clock('needle_rpm', 0.095, mid, 0.06, 10, 9); clock('needle_speed', -0.055, mid, 0.066, 12);
  for (const u of [0.18, -0.158]) for (const v of [0.03, -0.033]) clock('cabin', u, mid + v, 0.025, 4);
}
// centre stack: radio, and the packer's levers with their red stop button
C('trim', 0.24, 0.24, 0.05, 0, dashY - 0.235, dashZ + 0.07, 0.006, 0.12); C('dial', 0.2, 0.055, 0.02, 0, dashY - 0.2, dashZ + 0.038); C('lcd', 0.1, 0.022, 0.006, 0, dashY - 0.192, dashZ + 0.026);
both((s) => turned('cabin', 'chrome', 'z', [s * 0.082, dashY - 0.2, dashZ + 0.006], [[0, 0.013], [0.022, 0.015]], 8));
C('inA', 0.26, 0.2, 0.2, 0, FLOOR + 0.22, 2.56, 0.02); for (const [x, m] of [[-0.05, 'mark'], [0.05, 'gauge']]) { rod('cabin', 'chrome', [x, FLOOR + 0.3, 2.55], [x, FLOOR + 0.42, 2.5], 0.014); C(m, 0.034, 0.034, 0.034, x, FLOOR + 0.43, 2.495, 0.008); }
{ // steering wheel: a big flat one, turned by the game about its column
  const TILT = 0.75, W = [DX, dashY - 0.05, dashZ - 0.17], RW = 0.23, N = 16;
  const on = (a, r, d = 0) => { const u = Math.cos(a) * r, v = Math.sin(a) * r; return [W[0] + u, W[1] + v * Math.cos(TILT) + d * Math.sin(TILT), W[2] + v * Math.sin(TILT) - d * Math.cos(TILT)]; };
  const side = (a) => [-Math.sin(a), Math.cos(a) * Math.cos(TILT), Math.cos(a) * Math.sin(TILT)];
  pivot('steer', ...W);
  const tube = (a, t) => range(6).map((k) => { const b = k / 6 * Math.PI * 2; return on(a, RW + Math.cos(b) * t, Math.sin(b) * t); });
  { // one closed ring
    const v = range(N).flatMap((i) => tube(i / N * Math.PI * 2, 0.0145)), mid = range(N).map((i) => on(i / N * Math.PI * 2, RW));
    const f = range(N).flatMap((i) => range(6).map((k) => [i * 6 + k, i * 6 + (k + 1) % 6, (i + 1) % N * 6 + (k + 1) % 6, (i + 1) % N * 6 + k]));
    sheet('steer', 'grip', v, f, (p) => { const near = mid.reduce((a, b) => Math.hypot(...a.map((c, i) => c - p[i])) < Math.hypot(...b.map((c, i) => c - p[i])) ? a : b); return p.map((c, i) => c - near[i]); });
  }
  loft('steer', 'mark', [-1, 0, 1].map((q) => tube(Math.PI / 2 + q * 0.13, 0.0185)));
  for (const a of [-0.12, Math.PI + 0.12, -Math.PI / 2]) rod('steer', 'trim', on(a, 0.03, -0.012), on(a, RW, 0), 0.04, 0.012, side(a), 0.003);
  const hub = (m, r, d) => loft('steer', m, [[-0.02, r], [d * 0.6, r], [d, r * 0.8]].map(([q, rr]) => range(10).map((i) => on(i / 10 * Math.PI * 2, rr, q)))); hub('inA', 0.065, 0.012); hub('dark', 0.03, 0.03);
  rod('cabin', 'trim', on(0, 0, -0.025), on(0, 0, -0.24), 0.07, 0.07, [1, 0, 0], 0.012); rod('cabin', 'trim', on(0, 0, -0.06), [W[0] + 0.14, W[1] + 0.02, W[2] + 0.05], 0.014);
}
for (const x of [DX - 0.11, DX, DX + 0.12]) box('cabin', 'chrome', 0.06, 0.075, 0.014, x, FLOOR + 0.13, FIRE - 0.14, 0, 0.5);
// vinyl seats, the driver's further forward to reach the wheel
for (const [x, z] of [[DX, 2.0], [-DX, 1.72]]) {
  const y = 1.04, lean = -0.2; C('seat', 0.4, 0.13, 0.5, x, y - 0.065, z + 0.02, 0.028, -0.05); C('trim', 0.34, 0.23, 0.38, x, 0.795, z);
  C('seat', 0.42, 0.56, 0.12, x, y + 0.26, z - 0.3, 0.03, lean); C('seat', 0.26, 0.13, 0.08, x, y + 0.6, z - 0.385, 0.025, lean);
  for (const o of [-0.08, 0.08]) { C('seam', 0.008, 0.01, 0.4, x + o, y + 0.001, z + 0.03, 0, -0.05); C('seam', 0.008, 0.44, 0.01, x + o, y + 0.27, z - 0.238, 0, lean); }
}
C('trim', 0.24, 0.065, 0.03, 0, 2.1, 2.72); C('mirror', 0.22, 0.05, 0.004, 0, 2.1, 2.702); rod('cabin', 'trim', [0, 2.12, 2.735], [0, 2.26, 2.76], 0.018);
// clipboard, coffee and a hi-vis vest on the back wall
C('wood', 0.2, 0.008, 0.26 * 0.6, -0.42, dashY + 0.004, dashZ + 0.13, 0, 0.12); C('plate', 0.17, 0.004, 0.13, -0.42, dashY + 0.012, dashZ + 0.127, 0, 0.12); turned('cabin', 'plate', 'y', [-0.1, dashY - 0.008, dashZ + 0.13], [[0, 0.03], [0.09, 0.038]], 10);
C('mark', 0.34, 0.5, 0.03, 0, 1.62, 1.275); for (const x of [-0.09, 0.09]) C('gauge', 0.04, 0.5, 0.006, x, 1.62, 1.295);

// ---------------------------------------------------------------- one wheel, outer face towards +x: a painted steel disc
{
  const h = 0.135, r = WR, ri = 0.27, N = 16; pivot('wheel', 0, 0, 0);
  const ringAt = (x, q, n = N) => range(n).map((i) => { const a = (i + 0.5) / n * Math.PI * 2; return [x, Math.sin(a) * q, Math.cos(a) * q]; });
  const tube = (m, prof, dir) => sheet('wheel', m, prof.flatMap(([x, q]) => ringAt(x, q)), range(prof.length - 1).flatMap((p) => range(N).map((i) => { const j = (i + 1) % N; return [p * N + i, p * N + j, (p + 1) * N + j, (p + 1) * N + i]; })), dir);
  const flat = r / Math.cos(Math.PI / N); // the flats, not just the corners, reach the road
  tube('tyre', [[-h, ri], [-h, r * 0.92], [-h * 0.78, flat], [h * 0.78, flat], [h, r * 0.92], [h, ri]], ([x, y, z]) => Math.hypot(y, z) > r * 0.95 ? [0, y, z] : [Math.sign(x) * 3, y, z]);
  tube('rim', [[h, ri + 0.004], [h + 0.014, ri], [h + 0.006, ri * 0.9], [h * 0.15, ri * 0.82]], ([, y, z]) => [1, -y * 2, -z * 2]);
  sheet('wheel', 'grille', ringAt(-h * 0.9, ri), [range(N)], () => [-1, 0, 0]);
  loft('wheel', 'rim', [ringAt(h * 0.1, ri * 0.84), ringAt(h * 0.5, ri * 0.66), ringAt(h * 0.5, ri * 0.36)]);
  for (const i of range(6)) { const a = i / 6 * Math.PI * 2, c = [Math.sin(a), Math.cos(a)], q = (rr, e) => [0, c[0] * rr + c[1] * e, c[1] * rr - c[0] * e]; quad('wheel', 'grille', ...[[0.7, -0.028], [0.7, 0.028], [0.81, 0.024], [0.81, -0.024]].map(([rr, e]) => { const p = q(ri * rr, e); return [h * (0.5 - (rr - 0.66) / 0.18 * 0.4) + 0.006, p[1], p[2]]; }), [1, 0, 0]); } // hand holes
  
  turned('wheel', 'hazRed', 'x', [h * 0.5, 0, 0], [[0, ri * 0.36], [h * 0.35, ri * 0.32], [h * 0.55, ri * 0.14]], 10);
  for (const i of range(6)) { const a = (i + 0.5) / 6 * Math.PI * 2; turned('wheel', 'chrome', 'x', [h * 0.5, Math.sin(a) * ri * 0.5, Math.cos(a) * ri * 0.5], [[0, 0.016], [0.018, 0.013]], 4); }
}

const res = await ba.asset.export(await finish(params.out));
return { warnings: res.warnings, bytes: res.bytes };

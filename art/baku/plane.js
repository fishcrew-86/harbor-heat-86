// The Bush Plane (#306): a cream 1980s high-wing taildragger with a radial engine. Rebuild from the repo root:
//   ba --session plane script --params '{"out":"<abs path>/src/assets/models/plane.glb"}' <abs path>/art/baku/plane.js
// The nose points along +z and the main wheels stand on y = 0. vehicleModels.ts turns the named parts (prop, rudder,
// elevator, aileron_l/r, wheel_l/r) and paints the materials, so `accent` and `glow` take the crew's colour.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, body, letters, pivot, sheet, finish } = kit({
  skin: 0xebe5d3, accent: 0x00d4ff, glow: 0x00d4ff, trim: 0x2d323b, glass: 0x2a3c4a, tyre: 0x1c1c1e, steel: 0xa9b1ba,
  red: 0xff3030, green: 0x30ff60, white: 0xfff6e0, landing: 0xfff6e0,
});

// ---- Fuselage: eight-sided sections. Edges: 0 right side, 1 right shoulder, 2 roof, 3 left shoulder, 4 left side, ...
const oct = (hw, lo, hi, c) => [[hw, lo + c], [hw, hi - c], [hw - c, hi], [c - hw, hi], [-hw, hi - c], [-hw, lo + c], [c - hw, lo], [hw - c, lo]];
const SIDE = 0, SHOULDER = 1, ROOF = 2;
const hull = body([
  [3.08, 0.54, 0.92, 1.94, 0.22], [2.95, 0.6, 0.88, 1.92, 0.16], [2.4, 0.68, 0.82, 2.3, 0.1], [0.5, 0.68, 0.82, 2.3, 0.1],
  [-0.6, 0.62, 0.82, 2.18, 0.14], [-2.6, 0.36, 0.98, 1.94, 0.12], [-4.02, 0.1, 1.2, 1.76, 0.04],
].map(([z, hw, lo, hi, c]) => ({ z, ring: oct(hw, lo, hi, c) })));
hull.skin('body', 'skin');
// windscreen in two panes with corner lights, then the side windows
hull.patch('body', 'glass', ROOF, 'x', [[2.9, 0.03, 0.42], [2.44, 0.03, 0.55]], 0.012);
hull.patch('body', 'glass', SHOULDER, 't', [[2.9, 0.12, 0.88], [2.44, 0.12, 0.88]], 0.012);
hull.patch('body', 'glass', SIDE, 'y', [[2.62, 1.66, 1.72], [2.3, 1.62, 2.12], [1.62, 1.62, 2.12]], 0.012);
hull.patch('body', 'glass', SIDE, 'y', [[1.52, 1.62, 2.12], [0.86, 1.62, 2.12]], 0.012);
hull.patch('body', 'glass', SIDE, 'y', [[-0.72, 1.62, 1.96], [-1.12, 1.62, 1.86]], 0.012);
// pilot's doors, and the big cargo door behind them on the side crates are kicked out of
const door = (z0, z1, lo, hi) => {
  hull.patch('body', 'trim', SIDE, 'y', [[z0, lo, hi], [z1, lo, hi]], 0.004);
  hull.patch('body', 'skin', SIDE, 'y', [[z0 - 0.035, lo + 0.035, hi - 0.035], [z1 + 0.035, lo + 0.035, hi - 0.035]], 0.008);
};
door(2.36, 1.57, 0.96, 2.17);
door(0.74, -0.52, 0.96, 2.0);
hull.patch('body', 'glass', SIDE, 'y', [[0.6, 1.62, 1.94], [0.2, 1.62, 1.94]], 0.012);
hull.patch('body', 'glass', SIDE, 'y', [[0.06, 1.62, 1.92], [-0.36, 1.62, 1.9]], 0.012);
for (const s of [-1, 1]) {
  box('body', 'steel', 0.03, 0.03, 0.13, s * 0.7, 1.5, 1.72, 0.006);
  box('body', 'steel', 0.03, 0.03, 0.15, s * 0.685, 1.5, -0.3, 0.006);
  box('body', 'trim', 0.2, 0.025, 0.34, s * 0.78, 0.82, 1.9, 0.006); // boarding step
  rod('body', 'trim', [s * 0.62, 0.95, 1.9], [s * 0.8, 0.83, 1.9], 0.04);
}
// the crew-colour stripe sweeps up to the tail, with a pinstripe under it
hull.patch('body', 'glow', SIDE, 'y', [[2.93, 1.2, 1.38], [-0.5, 1.2, 1.38], [-2.6, 1.34, 1.49], [-3.95, 1.5, 1.6]], 0.014);
hull.patch('body', 'accent', SIDE, 'y', [[2.93, 1.11, 1.15], [-0.5, 1.11, 1.15], [-2.6, 1.27, 1.3], [-3.95, 1.46, 1.475]], 0.014);

// ---- Radial engine: an open cowl with the cylinders showing behind the prop
const NOSE = [0, 1.45, 0], SEG = 14;
const tube = (mat, rings) => { // open tube: profile runs round the wall of the cowl, outside to inside
  const v = rings.flatMap(([z, r]) => [...Array(SEG).keys()].map((i) => { const a = ((i + 0.5) / SEG) * Math.PI * 2; return [Math.cos(a) * r, NOSE[1] + Math.sin(a) * r, z]; }));
  const f = [];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < SEG; i++) { const j = (i + 1) % SEG; f.push([k * SEG + i, k * SEG + j, (k + 1) * SEG + j, (k + 1) * SEG + i]); }
  return { v, f };
};
const out = ([x, y]) => [x, y - NOSE[1], 0];
let t = tube('skin', [[3.14, 0.57], [3.3, 0.62], [3.86, 0.62]]); sheet('body', 'skin', t.v, t.f, out);
t = tube('glow', [[3.86, 0.62], [4.0, 0.605]]); sheet('body', 'glow', t.v, t.f, out);
t = tube('skin', [[4.0, 0.605], [4.12, 0.55], [4.12, 0.5]]); sheet('body', 'skin', t.v, t.f, ([x, y]) => [x, y - NOSE[1], 1]);
t = tube('trim', [[4.12, 0.5], [3.5, 0.52]]); sheet('body', 'trim', t.v, t.f, (p) => out(p).map((c) => -c));
turned('body', 'trim', 'z', [0, NOSE[1], 3.0], [[0, 0.5], [0.6, 0.51]], SEG);
turned('body', 'steel', 'z', [0, NOSE[1], 3.6], [[0, 0.2], [0.42, 0.18], [0.56, 0.1]], 10);
for (let i = 0; i < 9; i++) {
  const a = (i / 9) * Math.PI * 2 + Math.PI / 2, p = (r, z) => [Math.cos(a) * r, NOSE[1] + Math.sin(a) * r, z];
  rod('body', 'steel', p(0.16, 3.82), p(0.36, 3.82), 0.15, 0.17);
  rod('body', 'trim', p(0.36, 3.82), p(0.47, 3.82), 0.17, 0.19);
  rod('body', 'steel', p(0.17, 4.0), p(0.44, 3.94), 0.025);
}
turned('body', 'steel', 'z', [0.42, 0.84, 2.7], [[0, 0.055], [0.02, 0.065], [0.75, 0.065]], 8); // exhaust
turned('body', 'trim', 'z', [0.42, 0.84, 2.69], [[0, 0.045], [0.005, 0.045]], 8);

// ---- Propeller (turned about z by the game)
pivot('prop', ...NOSE.slice(0, 2), 4.3);
turned('prop', 'accent', 'z', [0, NOSE[1], 4.2], [[0, 0.17], [0.12, 0.165], [0.26, 0.1], [0.34, 0.02]], 10);
for (const s of [-1, 1]) {
  const ring = (r, w, twist) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const u = i * w / 2, n = j * 0.014;
    return [s * (u * Math.cos(twist) - n * Math.sin(twist)), NOSE[1] + s * r, 4.29 + u * Math.sin(twist) + n * Math.cos(twist)];
  });
  loft('prop', 'trim', [ring(0.1, 0.1, 0.9), ring(0.4, 0.19, 0.65), ring(0.8, 0.18, 0.4), ring(1.0, 0.15, 0.3)]);
  loft('prop', 'skin', [ring(1.0, 0.15, 0.3), ring(1.15, 0.08, 0.26)]);
}

// ---- Wing: an aerofoil cut off at the hinge line, with flaps and ailerons behind it
const LE = 2.5, HINGE = 1.2, TE = 0.84, rise = (x) => 2.38 + Math.abs(x) * 0.018;
const foil = (x, le = LE, th = 1) => [[le, 0], [le - 0.07, 0.062], [le - 0.4, 0.105], [HINGE, 0.052], [HINGE, -0.05], [le - 0.35, -0.065], [le - 0.06, -0.045]].map(([z, y]) => [x, rise(x) + y * th, z]);
loft('body', 'skin', [foil(-3.9), foil(0), foil(3.9)]);
const flap = (group, mat, x0, x1, te0 = TE, te1 = TE) => loft(group, mat, [[x0, te0], [x1, te1]].map(([x, te]) => [[HINGE + 0.03, 0.044], [te, 0.004], [te, -0.012], [HINGE + 0.03, -0.042]].map(([z, y]) => [x, rise(x) + y, z])));
flap('body', 'skin', -0.68, 0.68);
for (const s of [-1, 1]) {
  loft('body', 'glow', [foil(s * 3.9), foil(s * 5.2, LE - 0.04), foil(s * 5.5, LE - 0.2, 0.8), foil(s * 5.6, LE - 0.45, 0.5)]);
  flap('body', 'glow', s * 3.9, s * 5.6, TE, TE + 0.2);
  flap('body', 'skin', s * 0.72, s * 2.06);
  const g = s > 0 ? 'aileron_l' : 'aileron_r';
  pivot(g, 0, rise(3), HINGE);
  flap(g, 'skin', s * 2.1, s * 3.86);
  // struts in a V, with a jury strut
  const lo = [s * 0.66, 0.98, 1.95], f = [s * 2.88, rise(2.88) - 0.01, 2.2], r = [s * 2.88, rise(2.88) - 0.01, 1.45];
  for (const z of [2.2, 1.45]) box('body', 'trim', 0.26, 0.07, 0.2, s * 2.78, rise(2.78) - 0.075, z, 0.015); // strut fittings
  rod('body', 'skin', lo, f, 0.14, 0.05);
  rod('body', 'skin', [s * 0.66, 0.98, 1.75], r, 0.11, 0.045);
  for (const [a, b] of [[lo, f], [[s * 0.66, 0.98, 1.75], r]]) { const p = a.map((c, i) => c + (b[i] - c) * 0.62); rod('body', 'trim', p, [p[0], rise(p[0]) - 0.04, p[2]], 0.035); }
  // fuel cap, a walkway by the root and panel lines, all on top where the chase camera looks
  turned('body', 'steel', 'y', [s * 1.35, rise(1.35) + 0.085, 1.9], [[0, 0.07], [0.025, 0.06]], 8);
  box('body', 'trim', 0.2, 0.012, 0.7, s * 0.5, rise(0.5) + 0.088, 1.7, 0, -0.058);
  for (const x of [0.72, 2.08, 3.88]) rod('body', 'trim', [s * x, rise(x) + 0.108, 2.08], [s * x, rise(x) + 0.056, HINGE], 0.035, 0.006, [1, 0, 0]);
  for (const x of [1.0, 1.8, 2.4, 3.5]) box('body', 'trim', 0.03, 0.05, 0.16, s * x, rise(x) - 0.06, HINGE - 0.02); // hinge brackets
  box('body', s > 0 ? 'red' : 'green', 0.12, 0.09, 0.3, s * 5.62, rise(5.6) + 0.01, 1.75, 0.02);
}
box('body', 'landing', 0.42, 0.075, 0.03, -2.3, rise(2.3) + 0.002, LE + 0.004);
rod('body', 'steel', [3.3, rise(3.3) - 0.05, LE - 0.1], [3.3, rise(3.3) - 0.1, LE + 0.3], 0.025); // pitot
rod('body', 'trim', [0, 2.3, 0.45], [0, 2.75, 0.3], 0.03, 0.02); // aerial, and its wire to the fin
rod('body', 'trim', [0, 2.74, 0.3], [0, 2.95, -3.75], 0.03);
// registration across the right wing, read from behind
letters('body', 'trim', 'N86HH', 0.62, (u, v) => { const x = -1.0 - u, z = 1.36 + v; return [x, rise(x) + 0.062 + Math.min(1, (z - HINGE) / 0.9) * 0.052, z]; }, [0, 1, 0]);

// ---- Tail: fin and rudder, tailplane and elevators
prism('body', 'skin', [[-2.2, 1.95], [-3.15, 2.2], [-3.68, 3.02], [-3.98, 3.02], [-3.98, 1.7]], -0.045, 0.045, 0.015);
pivot('rudder', 0, 0, -4.02);
prism('rudder', 'glow', [[-4.02, 1.24], [-4.02, 2.5], [-4.6, 2.5], [-4.62, 1.85], [-4.45, 1.36]], -0.035, 0.035, 0.012);
prism('rudder', 'glow', [[-4.02, 2.5], [-4.02, 3.04], [-4.4, 3.04], [-4.56, 2.8], [-4.6, 2.5]], -0.037, 0.037, 0.012);
prism('body', 'glow', [[-3.35, 2.5], [-3.5, 2.74], [-3.97, 2.74], [-3.97, 2.5]], -0.052, 0.052);
pivot('elevator', 0, 1.64, -3.96);
for (const s of [-1, 1]) {
  const slab = (group, mat, pts, th) => loft(group, mat, [-th, th].map((y) => pts.map(([x, z]) => [s * x, 1.64 + y, z])), 0.012);
  slab('body', 'skin', [[0.06, -3.1], [1.5, -3.42], [1.72, -3.62], [1.72, -3.92], [0.06, -3.92]], 0.032);
  slab('elevator', 'skin', [[0.16, -3.96], [1.72, -3.96], [1.66, -4.3], [0.5, -4.4], [0.16, -4.14]], 0.024);
  slab('elevator', 'glow', [[1.3, -3.955], [1.73, -3.955], [1.67, -4.31], [1.3, -4.345]], 0.028);
  rod('body', 'trim', [s * 0.2, 1.3, -3.6], [s * 1.0, 1.61, -3.6], 0.04, 0.025);
}
box('body', 'white', 0.08, 0.08, 0.1, 0, 3.07, -3.82, 0.015);

// ---- Undercarriage: sprung legs on fat tundra tyres, and a tailwheel
for (const s of [-1, 1]) {
  path('body', 'trim', [[s * 0.42, 0.9, 2.27], [s * 0.86, 0.66, 2.27], [s * 0.98, 0.44, 2.27]], 0.2, 0.06);
  box('body', 'trim', 0.1, 0.1, 0.1, s * 0.94, 0.42, 2.27);
  const g = s > 0 ? 'wheel_l' : 'wheel_r';
  pivot(g, s * 1.12, 0.42, 2.27);
  turned(g, 'tyre', 'x', [s * 1.12, 0.42, 2.27], [[-0.17, 0.27], [-0.15, 0.37], [-0.07, 0.42], [0.07, 0.42], [0.15, 0.37], [0.17, 0.27]], 16);
  turned(g, 'steel', 'x', [s * 1.12, 0.42, 2.27], [[-0.18, 0.2], [0.18, 0.2]], 8);
  for (const k of [0, 1, 2, 3]) { const a = (k / 4) * Math.PI * 2; box(g, 'trim', 0.385, 0.05, 0.05, s * 1.12, 0.42 + Math.sin(a) * 0.13, 2.27 + Math.cos(a) * 0.13); }
}
path('body', 'trim', [[0, 1.24, -3.4], [0, 0.62, -3.72], [0, 0.4, -3.86]], 0.1, 0.05, [1, 0, 0]);
rod('body', 'trim', [0, 1.2, -3.85], [0, 0.6, -3.74], 0.04);
for (const s of [-1, 1]) rod('body', 'trim', [s * 0.085, 0.42, -3.85], [s * 0.085, 0.17, -3.92], 0.05, 0.02);
box('body', 'trim', 0.2, 0.05, 0.08, 0, 0.42, -3.85);
turned('body', 'tyre', 'x', [0, 0.18, -3.92], [[-0.06, 0.12], [-0.04, 0.18], [0.04, 0.18], [0.06, 0.12]], 12);

const res = await ba.asset.export(await finish(params.out));
return { gltf: res.gltf, warnings: res.warnings, bytes: res.bytes };

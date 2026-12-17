// The Speedboat (#306): a white 1980s deep-V runabout with an outboard. Rebuild from the repo root:
//   ba --session boat script --params '{"out":"<abs path>/src/assets/models/boat.glb"}' <abs path>/art/baku/boat.js
// The bow points along +z and the waterline is y = 0.22. vehicleModels.ts turns the named parts (helm, outboard, screw)
// and paints the materials, so `accent` and `glow` take the crew's colour. The pilot sits at x -0.4, z -1.28 on a seat
// 0.75 high, with hands on the wheel at y 0.86, z -0.75 (poseAtHelm), so keep those.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, body, letters, pivot, sheet, finish } = kit({
  skin: 0xeeeae0, accent: 0x00d4ff, glow: 0x00d4ff, trim: 0x2d323b, vinyl: 0xf3efe4, screen: 0x3a566e, teak: 0x9a7350, chrome: 0xdbe2ea,
  mark: 0xc23a2e, gauge: 0xf3efe4, glass: 0x2a3c4a, red: 0xff3030, green: 0x30ff60, white: 0xfff6e0,
});

// ---- Hull sections from the transom to the raked bow: half beam and height of the gunwale, the chine, and the keel
const KEY = [
  [-3.1, 1.04, 0.58, 0.92, -0.02, -0.32], [-1.5, 1.13, 0.58, 1.0, 0, -0.38], [0.15, 1.15, 0.6, 0.98, 0.03, -0.4], [1.2, 1.06, 0.65, 0.8, 0.1, -0.37],
  [2.1, 0.78, 0.72, 0.48, 0.22, -0.25], [2.75, 0.42, 0.79, 0.18, 0.38, 0.02], [3.2, 0.04, 0.85, 0.02, 0.66, 0.56],
];
// smooth curve through those, three steps to a span, so the bow reads as bent plywood rather than a few flats
const ST = KEY.slice(1).flatMap((_, i) => [0, 1, 2].map((k) => {
  const [a, b, c, d] = [-1, 0, 1, 2].map((o) => KEY[Math.max(0, Math.min(KEY.length - 1, i + o))]), t = k / 3;
  return b.map((q, j) => j === 0 ? q + (c[0] - q) * t : 0.5 * (2 * q + (c[j] - a[j]) * t + (2 * a[j] - 5 * q + 4 * c[j] - d[j]) * t * t + (3 * q - a[j] - 3 * c[j] + d[j]) * t ** 3));
})).concat([KEY.at(-1)]);
const ring = ([, hw, g, cx, cy, k]) => [[0, k], [cx, cy], [cx + 0.03, cy + 0.05], [hw, g], [-hw, g], [-cx - 0.03, cy + 0.05], [-cx, cy]];
const hull = body(ST.map((s) => ({ z: s[0], ring: ring(s) })));
const TOP = 2; // the topsides edge, chine to gunwale
const gun = (z, inset = 0, lift = 0) => { const p = hull.at(z)[3]; return [Math.max(0, p[0] - inset), p[1] + lift, z]; };
const flip = ([x, y, z]) => [-x, y, z];
// the shell, open on top so the cockpit can be sunk into it
{
  const v = ST.flatMap((s) => ring(s).map(([x, y]) => [x, y, s[0]]));
  const strips = (edges) => ST.slice(1).flatMap((_, i) => edges.map((e) => [i * 7 + e, i * 7 + (e + 1) % 7, (i + 1) * 7 + (e + 1) % 7, (i + 1) * 7 + e]));
  sheet('body', 'skin', v, strips([1, 2, 4, 5]), ([x]) => [x, 0, 0]); // topsides face out, the bottom faces down
  sheet('body', 'skin', v, strips([0, 6]), () => [0, -1, 0]);
  sheet('body', 'skin', v.slice(-7), [[0, 1, 2, 3, 4, 5, 6]], () => [0, 0, 1]); // the stem
  sheet('body', 'skin', v.slice(0, 7), [[0, 1, 2, 3, 4, 5, 6]], () => [0, 0, -1]);
}
hull.patch('body', 'glow', TOP, 't', [[-3.08, 0.42, 0.68], [1.2, 0.42, 0.68], [2.75, 0.5, 0.62], [3.1, 0.55, 0.58]], 0.012);
hull.patch('body', 'accent', TOP, 't', [[-3.08, 0.3, 0.35], [1.2, 0.3, 0.35], [2.6, 0.41, 0.44]], 0.012);
hull.patch('body', 'trim', TOP, 't', [[-3.08, 0.0, 0.1], [1.2, 0.0, 0.1], [2.75, 0.0, 0.08]], 0.014);
const zs = ST.map((s) => s[0]);
for (const side of [(p) => p, flip]) { // rubbing strake with a bright insert
  path('body', 'trim', [...zs.slice(0, -1).map((z) => side(gun(z, -0.015, -0.02))), [0, gun(3.2)[1] - 0.02, 3.23]], 0.1, 0.06, [0, 1, 0]);
  path('body', 'chrome', [...zs.slice(0, -1).map((z) => side(gun(z, -0.047, -0.02))), [0, gun(3.2)[1] - 0.02, 3.262]], 0.03, 0.02, [0, 1, 0]);
}

// ---- Deck: a crowned foredeck, side decks and an aft deck round the sunken cockpit
const FRONT = 0.2, BACK = -2.55, SIDE = 0.2, FLOOR = 0.34;
const crown = (z, t) => { const [x, y] = gun(z); return [x * t, y + 0.075 * (1 - t * t) + 0.01, z]; }; // t from -1 to 1 across
{
  const rows = [FRONT, ...zs.filter((z) => z > FRONT + 0.05)], cols = [-1, -0.55, 0, 0.55, 1];
  const v = rows.flatMap((z) => cols.map((t) => crown(z, t))), f = [];
  for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < 4; c++) f.push([r * 5 + c, r * 5 + c + 1, (r + 1) * 5 + c + 1, (r + 1) * 5 + c]);
  sheet('body', 'skin', v, f, () => [0, 1, 0]);
  // two crew-colour stripes run up the foredeck
  for (const s of [-1, 1]) {
    const sr = rows.slice(0, -2), sv = sr.flatMap((z) => [0.1, 0.32].map((t) => [s * gun(z)[0] * t, crown(z, 0)[1] - (crown(z, 0)[1] - crown(z, 0.55)[1]) * t / 0.55 + 0.012, z]));
    sheet('body', 'glow', sv, sr.slice(1).map((_, i) => i).map((i) => [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]), () => [0, 1, 0]);
  }
}
for (const side of [(p) => p, flip]) {
  const ds = [FRONT, -1.5, BACK];
  const outer = ds.map((z) => side(gun(z, 0, 0.01))), inner = ds.map((z) => side(gun(z, SIDE, 0.03))), low = ds.map((z) => side([gun(z, SIDE)[0], FLOOR, z]));
  const two = (mat, a, b, dir) => sheet('body', mat, [...a, ...b], [[0, 1, 4, 3], [1, 2, 5, 4]], dir);
  two('skin', outer, inner, () => [0, 1, 0]);
  two('vinyl', inner, low, ([x]) => [-x, 0, 0]); // padded cockpit sides
  path('body', 'glow', ds.map((z) => side(gun(z, SIDE - 0.005, 0.035))), 0.06, 0.035, [1, 0, 0]); // coaming
}
{
  const [xb, yb] = gun(BACK), [xt, yt] = gun(-3.1), w = xb - SIDE;
  sheet('body', 'skin', [[-xb, yb + 0.01, BACK], [xb, yb + 0.01, BACK], [xt, yt + 0.01, -3.1], [-xt, yt + 0.01, -3.1]], [[0, 1, 2, 3]], () => [0, 1, 0]);
  sheet('body', 'vinyl', [[-w, yb + 0.01, BACK], [w, yb + 0.01, BACK], [w, FLOOR, BACK], [-w, FLOOR, BACK]], [[0, 1, 2, 3]], () => [0, 0, 1]);
  const wf = gun(FRONT, SIDE)[0];
  const k = crown(FRONT, 0.55);
  sheet('body', 'trim', [[-wf, 0.62, FRONT], [-k[0], k[1], FRONT], [0, crown(FRONT, 0)[1], FRONT], [k[0], k[1], FRONT], [wf, 0.62, FRONT], [wf, FLOOR, FRONT], [-wf, FLOOR, FRONT]], [[0, 1, 2, 3, 4, 5, 6]], () => [0, 0, -1]);
  // teak sole, laid in planks
  const n = 9, full = 2 * wf;
  box('body', 'trim', full, 0.02, FRONT - BACK, 0, FLOOR - 0.02, (FRONT + BACK) / 2);
  for (let i = 0; i < n; i++) box('body', 'teak', full / n - 0.02, 0.02, FRONT - BACK, -wf + (i + 0.5) * full / n, FLOOR - 0.005, (FRONT + BACK) / 2);
}
// engine hatch on the aft deck, deck hatch forward
for (const s of [-1, 1]) box('body', 'vinyl', 0.62, 0.05, 0.4, s * 0.42, 0.615, -2.83, 0.015);
box('body', 'trim', 0.52, 0.03, 0.44, 0, 0.785, 1.42, 0.01, 0.06);
box('body', 'glass', 0.44, 0.03, 0.36, 0, 0.795, 1.42, 0.01, 0.06);

// ---- Dash and helm
prism('body', 'trim', [[FRONT, 0.4], [FRONT, 0.72], [-0.05, 0.86], [-0.3, 0.86], [-0.46, 0.62], [-0.4, 0.4]], -0.86, -0.02, 0.015);
prism('body', 'trim', [[FRONT, 0.5], [FRONT, 0.72], [-0.02, 0.8], [-0.2, 0.8], [-0.28, 0.62], [-0.22, 0.5]], 0.02, 0.86, 0.015);
box('body', 'teak', 0.74, 0.012, 0.24, -0.44, 0.749, -0.388, 0, -0.982 + Math.PI / 2 - 1.57); // dash face backing, tilted with it
for (const [x, r] of [[-0.66, 0.05], [-0.52, 0.075], [-0.33, 0.075], [-0.19, 0.05]]) {
  // gauges sit on the slanted face: centre it, then push out along its normal
  const n = [0, 0.555, -0.832], c = [x, 0.75, -0.375].map((q, i) => q + n[i] * 0.004), e = c.map((q, i) => q + n[i] * 0.03), m = c.map((q, i) => q + n[i] * 0.034);
  rod('body', 'chrome', c, e, r * 1.7, r * 1.7, [1, 0, 0]);
  rod('body', 'gauge', e, m, r * 1.35, r * 1.35, [1, 0, 0]);
  rod('body', 'mark', m, m.map((q, i) => q + n[i] * 0.003), r * 0.2, r * 1.1, [1, 0, 0]);
}
box('body', 'chrome', 0.05, 0.05, 0.12, -0.8, 0.82, -0.5); // throttle box and lever
rod('body', 'chrome', [-0.8, 0.82, -0.52], [-0.8, 1.0, -0.46], 0.025);
box('body', 'mark', 0.05, 0.05, 0.05, -0.8, 1.01, -0.455, 0.012);
// the wheel is turned about its tilted column by the game
const W = [-0.4, 0.86, -0.75], TILT = 0.9; // its face leans back towards the pilot
const onWheel = (a, r, d = 0) => { const u = Math.cos(a) * r, w = Math.sin(a) * r; return [W[0] + u, W[1] + w * Math.cos(TILT) - d * Math.sin(TILT), W[2] + w * Math.sin(TILT) + d * Math.cos(TILT)]; };
pivot('helm', ...W);
for (let i = 0; i < 12; i++) rod('helm', 'trim', onWheel((i / 12) * Math.PI * 2, 0.18), onWheel(((i + 1) / 12) * Math.PI * 2, 0.18), 0.036, 0.036, [0, 1, 0]);
for (const a of [0.15, Math.PI - 0.15, -Math.PI / 2]) rod('helm', 'chrome', onWheel(a, 0.02), onWheel(a, 0.17), 0.035, 0.015, [0, Math.sin(TILT), -Math.cos(TILT)]);
rod('helm', 'accent', onWheel(0, 0, -0.02), onWheel(0, 0, 0.02), 0.07, 0.07, [1, 0, 0]);
rod('body', 'trim', onWheel(0, 0, 0.02), [W[0], 0.7, -0.4], 0.05);

// ---- Wraparound windscreen in a bright frame
{
  const low = [[-0.95, 0.64, -0.75], [-0.93, 0.67, -0.05], [-0.55, 0.715, 0.32], [0, 0.735, 0.38], [0.55, 0.715, 0.32], [0.93, 0.67, -0.05], [0.95, 0.64, -0.75]];
  const high = [[-0.9, 0.94, -0.86], [-0.84, 1.1, -0.32], [-0.48, 1.16, -0.04], [0, 1.18, 0.0], [0.48, 1.16, -0.04], [0.84, 1.1, -0.32], [0.9, 0.94, -0.86]];
  sheet('glass', 'screen', [...low, ...high], [0, 1, 2, 3, 4, 5].map((i) => [i, i + 1, i + 8, i + 7]), ([x, , z]) => [x, 0, z + 0.8]);
  path('body', 'chrome', high, 0.035, 0.035, [0, 1, 0]);
  path('body', 'trim', low, 0.04, 0.03, [0, 1, 0]);
  for (const i of [0, 1, 3, 5, 6]) rod('body', 'chrome', low[i], high[i], 0.03, 0.03, [1, 0, 0]);
}

// ---- Seats: two buckets and a stern bench, white vinyl with crew-colour piping
for (const x of [-0.4, 0.4]) {
  box('body', 'trim', 0.4, 0.2, 0.36, x, 0.44, -1.3);
  box('body', 'vinyl', 0.5, 0.2, 0.48, x, 0.65, -1.28, 0.035);
  box('body', 'accent', 0.515, 0.04, 0.495, x, 0.6, -1.28, 0.012);
  box('body', 'vinyl', 0.5, 0.46, 0.1, x, 0.96, -1.545, 0.03, -0.12);
  for (const k of [-1, 0, 1]) box('body', 'accent', 0.05, 0.36, 0.015, x + k * 0.14, 0.96, -1.49, 0, -0.12);
  box('body', 'accent', 0.505, 0.14, 0.02, x, 1.035, -1.606, 0, -0.12); // the chase camera sees the backs
  box('body', 'trim', 0.505, 0.03, 0.02, x, 0.93, -1.594, 0, -0.12);
  for (const s of [-1, 1]) box('body', 'vinyl', 0.06, 0.16, 0.3, x + s * 0.25, 0.79, -1.4, 0.02);
}
box('body', 'trim', 1.56, 0.12, 0.48, 0, 0.4, -2.26);
for (const x of [-0.52, 0, 0.52]) {
  box('body', 'vinyl', 0.5, 0.16, 0.5, x, 0.54, -2.24, 0.03);
  box('body', 'vinyl', 0.5, 0.3, 0.1, x, 0.74, -2.48, 0.03, -0.15);
  box('body', 'accent', 0.5, 0.05, 0.11, x, 0.8, -2.486, 0.012, -0.15);
}

// ---- Deck fittings: bow rail, cleats, nav lights, stern light, name on the transom
for (const s of [-1, 1]) {
  const foot = [1.0, 1.7, 2.3, 2.8].map((z) => { const p = gun(z, 0.1, 0.03); return [s * p[0], p[1], z]; });
  const rail = foot.map(([x, y, z], i) => [x, y + [0.1, 0.2, 0.22, 0.22][i], z]);
  path('body', 'chrome', [foot[0], ...rail.slice(1), [0, 1.06, 3.12]], 0.028);
  for (const i of [1, 2, 3]) rod('body', 'chrome', foot[i], rail[i], 0.024);
  for (const z of [-2.75, 0.75]) { const p = gun(z, 0.1, 0.045); box('body', 'chrome', 0.04, 0.05, 0.06, s * p[0], p[1], z); box('body', 'chrome', 0.04, 0.02, 0.2, s * p[0], p[1] + 0.03, z, 0.006); }
  const lamp = gun(2.5, 0.16, 0.075);
  box('body', s > 0 ? 'red' : 'green', 0.11, 0.1, 0.18, s * lamp[0], lamp[1], 2.5, 0.02);
}
rod('body', 'chrome', [0.82, 0.6, -2.95], [0.82, 1.02, -2.95], 0.03);
box('body', 'white', 0.1, 0.1, 0.1, 0.82, 1.06, -2.95, 0.02);
letters('body', 'trim', 'HH86', 0.17, (u, v) => [0.86 - u, 0.3 + v, -3.112], [0, 0, -1]);

// ---- Outboard: bracket on the transom, then everything that swings when you steer
box('body', 'trim', 0.34, 0.46, 0.14, 0, 0.42, -3.16, 0.02);
pivot('outboard', 0, 0, -3.28);
const hood = (y, w, z0, z1, c = 0.07) => [[w, z0 + c], [w, z1 - c], [w - c, z1], [c - w, z1], [-w, z1 - c], [-w, z0 + c], [c - w, z0], [w - c, z0]].map(([x, z]) => [x, y, z]);
loft('outboard', 'trim', [hood(0.6, 0.2, -3.62, -3.2), hood(0.7, 0.26, -3.76, -3.2), hood(1.02, 0.26, -3.78, -3.22), hood(1.14, 0.2, -3.72, -3.28)]);
loft('outboard', 'glow', [hood(0.8, 0.268, -3.79, -3.19), hood(0.9, 0.268, -3.79, -3.19)]);
loft('outboard', 'accent', [hood(1.135, 0.19, -3.7, -3.3), hood(1.165, 0.16, -3.67, -3.33)]);
box('outboard', 'trim', 0.24, 0.1, 0.3, 0, 0.56, -3.36, 0.02);
const fin = (y, z0, z1, w) => [[0, z0], [w, z0 - (z0 - z1) * 0.3], [w, z1 + 0.08], [0, z1], [-w, z1 + 0.08], [-w, z0 - (z0 - z1) * 0.3]].map(([x, z]) => [x, y, z]);
loft('outboard', 'chrome', [fin(-0.62, -3.42, -3.54, 0.015), fin(-0.36, -3.32, -3.6, 0.05), fin(0.56, -3.26, -3.6, 0.08)]);
box('outboard', 'chrome', 0.3, 0.025, 0.46, 0, -0.1, -3.52, 0.008);
turned('outboard', 'chrome', 'z', [0, -0.36, -3.68], [[0, 0.07], [0.3, 0.085], [0.48, 0.02]], 8);
pivot('screw', 0, -0.36, -3.74);
turned('screw', 'trim', 'z', [0, -0.36, -3.84], [[0, 0.03], [0.15, 0.065]], 8);
for (const k of [0, 1, 2]) {
  const a = (k / 3) * Math.PI * 2, p = (r, o, z) => [Math.cos(a + o) * r, -0.36 + Math.sin(a + o) * r, z];
  loft('screw', 'chrome', [[p(0.05, -0.3, -3.71), p(0.16, -0.45, -3.71), p(0.19, 0.1, -3.75), p(0.05, 0.4, -3.78)], [p(0.05, -0.3, -3.725), p(0.16, -0.45, -3.725), p(0.19, 0.1, -3.765), p(0.05, 0.4, -3.795)]]);
}

const res = await ba.asset.export(await finish(params.out));
return { gltf: res.gltf, warnings: res.warnings, bytes: res.bytes };

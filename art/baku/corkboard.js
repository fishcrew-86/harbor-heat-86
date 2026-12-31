// ba --session cork script --params '{"out":"<absolute path>/src/assets/models/corkboard.glb"}' art/baku/corkboard.js
// Hangs on a wall: 1.5 wide, 1 high, its back at z = -0.05 and its front to +Z. One polaroid for each personal record.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, loft, turned, rod, finish } = kit({
  wood: 0x7a4526, edge: 0xa8683a, cork: 0xc99355, fleck: 0xb07a3f, pale: 0xdcab6d,
  white: 0xf6f1e2, card: 0xffe08a, news: 0xd9d4c3, ink: 0x2b2a33, grey: 0x8d8f94,
  sky: 0x4f9fc4, sea: 0x1f5f7c, dusk: 0xf0894e, sun: 0xffd45e, night: 0x27305a, floor: 0x3f7f7a,
  fish: 0xb9d3d6, red: 0xe0322e, blue: 0x3a7bff, gem: 0x8ff0ea, car: 0xd9413a, teal: 0x2ba79c, road: 0x5a5560, pinb: 0x2f6fd6, pinw: 0x2f9e58,
});
const B = 'board';
const [W, H] = [1.5, 1];

// cork in a wooden frame
box(B, 'cork', W - 0.08, H - 0.08, 0.05, 0, H / 2, -0.025);
for (const s of [-1, 1]) {
  box(B, 'wood', W, 0.075, 0.09, 0, H / 2 + s * (H / 2 - 0.0375), -0.005, 0.01);
  box(B, 'wood', 0.075, H - 0.15, 0.09, s * (W / 2 - 0.0375), H / 2, -0.005, 0.01);
  box(B, 'edge', W - 0.12, 0.016, 0.012, 0, H / 2 + s * (H / 2 - 0.083), 0.006);
  box(B, 'edge', 0.016, H - 0.15, 0.012, s * (W / 2 - 0.083), H / 2, 0.006);
}
let seed = 86;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A flat shape on the board: its outline is in the paper's own (u, v), turned by `a` round (x, y) */
const flat = (mat, points, [x, y, a], z, t = 0.003) => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  loft(B, mat, [z, z + t].map((q) => points.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c, q])));
};
const rect = (w, h, u = 0, v = 0) => [[u - w / 2, v - h / 2], [u + w / 2, v - h / 2], [u + w / 2, v + h / 2], [u - w / 2, v + h / 2]];
const round = (r, u = 0, v = 0, n = 10, ry = r) => Array.from({ length: n }, (_, i) => [u + Math.cos((i / n) * 6.283) * r, v + Math.sin((i / n) * 6.283) * ry]);

for (let i = 0; i < 46; i++) {
  const r = 0.007 + rand() * 0.011;
  flat(i % 3 ? 'fleck' : 'pale', round(r, 0, 0, 5, r * 0.7), [(rand() - 0.5) * 1.26, 0.12 + rand() * 0.76, rand() * 3], -0.001);
}

/** A polaroid: white card, deep lower edge, and a picture `draw`n in four layers */
function polaroid(x, y, a, back, draw) {
  const at = [x, y, a];
  flat('white', rect(0.27, 0.31), at, 0.004, 0.004);
  flat(back, rect(0.226, 0.206, 0, 0.028), at, 0.009, 0.003);
  draw((mat, points, layer = 1) => flat(mat, points.map(([u, v]) => [u, v + 0.028]), at, 0.0125 + layer * 0.0035, 0.003));
  return at;
}
/** Pushpin through a paper's top middle */
const pins = {};
function pin(name, mat, x, y) {
  turned(B, 'grey', 'z', [x, y, 0.004], [[0, 0.003], [0.022, 0.003]], 6);
  turned(B, mat, 'z', [x, y, 0.022], [[0, 0.017], [0.006, 0.017], [0.009, 0.01], [0.022, 0.009], [0.025, 0.015], [0.031, 0.013]], 10);
  pins[name] = [x, y, 0.036];
}
const pinned = (name, mat, [x, y, a], up = 0.137) => pin(name, mat, x - Math.sin(a) * up, y + Math.cos(a) * up);

// the biggest fish
pinned('fish', 'red', polaroid(-0.5, 0.7, 0.07, 'sky', (d) => {
  d('sea', rect(0.226, 0.07, 0, -0.068), 0);
  d('fish', round(0.072, -0.012, 0.012, 12, 0.036));
  d('fish', [[0.05, 0.012], [0.098, 0.05], [0.088, 0.012], [0.098, -0.028]]);
  d('teal', [[-0.03, 0.044], [0.012, 0.068], [0.022, 0.042]]);
  d('ink', round(0.007, -0.055, 0.02, 8), 2);
}));
// the longest jump: a car over a gap at sunset
pinned('jump', 'pinb', polaroid(0.01, 0.735, -0.05, 'dusk', (d) => {
  d('sun', round(0.042, 0.052, 0.022, 12), 0);
  d('road', [[-0.113, -0.103], [-0.03, -0.103], [-0.03, -0.045], [-0.113, -0.085]]);
  d('road', [[0.07, -0.103], [0.113, -0.103], [0.113, -0.07], [0.07, -0.07]]);
  const tilt = ([u, v]) => [u * 0.96 - v * 0.26, u * 0.26 + v * 0.96 + 0.012];
  d('car', [[-0.062, -0.014], [0.062, -0.014], [0.062, 0.008], [0.03, 0.013], [0.014, 0.036], [-0.03, 0.036], [-0.045, 0.013], [-0.062, 0.01]].map(tilt), 2);
  for (const u of [-0.036, 0.036]) d('ink', round(0.0145, u, -0.016, 10).map(tilt), 3);
}));
// the cleanest score: a cut stone
pinned('score', 'red', polaroid(0.5, 0.69, 0.06, 'night', (d) => {
  d('gem', [[0, -0.066], [0.074, 0.018], [0.044, 0.054], [-0.044, 0.054], [-0.074, 0.018]]);
  d('white', [[-0.02, 0.018], [0.02, 0.018], [0.026, 0.048], [-0.026, 0.048]], 2);
  d('teal', [[0.006, -0.05], [0.064, 0.013], [0.026, 0.013]], 2);
}));
// the highest Heat escaped: a patrol car's lamps
pinned('heat', 'pinw', polaroid(-0.23, 0.31, -0.08, 'night', (d) => {
  d('road', rect(0.226, 0.05, 0, -0.078), 0);
  d('white', [[-0.086, -0.066], [0.086, -0.066], [0.086, -0.022], [0.05, -0.014], [0.036, 0.022], [-0.036, 0.022], [-0.05, -0.014], [-0.086, -0.022]]);
  d('ink', [[-0.034, -0.012], [0.034, -0.012], [0.026, 0.014], [-0.026, 0.014]], 2);
  d('red', rect(0.036, 0.026, -0.02, 0.037), 2);
  d('blue', rect(0.036, 0.026, 0.02, 0.037), 2);
  for (const s of [-1, 1]) d('sun', round(0.011, s * 0.065, -0.04, 8), 2);
}));
// the return load streak: a box truck
pinned('freight', 'pinb', polaroid(0.27, 0.32, 0.05, 'floor', (d) => {
  d('grey', rect(0.226, 0.046, 0, -0.08), 0);
  d('card', rect(0.112, 0.088, -0.032, 0.004));
  d('car', [[0.03, -0.04], [0.09, -0.04], [0.09, -0.006], [0.07, 0.026], [0.03, 0.026]]);
  d('gem', [[0.044, -0.004], [0.078, -0.004], [0.066, 0.016], [0.044, 0.016]], 2);
  for (const u of [-0.055, 0.062]) d('ink', round(0.018, u, -0.045, 10), 2);
}));

// papers between them: a clipping, a yellow note and a scrap of map
const clip = [-0.54, 0.315, 0.05];
flat('news', rect(0.2, 0.27), clip, 0.002);
flat('ink', rect(0.16, 0.03, 0, 0.095), clip, 0.006);
flat('grey', rect(0.075, 0.075, -0.042, 0.028), clip, 0.006);
for (let i = 0; i < 4; i++) flat('grey', rect(0.07, 0.008, 0.045, 0.058 - i * 0.02), clip, 0.006);
for (let i = 0; i < 4; i++) flat('grey', rect(i === 3 ? 0.1 : 0.16, 0.008, i === 3 ? -0.03 : 0, -0.034 - i * 0.022), clip, 0.006);
pinned('clip', 'pinw', clip, 0.12);
const note = [0.555, 0.33, -0.07];
flat('card', rect(0.19, 0.19), note, 0.002);
for (let i = 0; i < 4; i++) flat('ink', rect(i === 3 ? 0.07 : 0.13, 0.007, i === 3 ? -0.03 : 0, 0.03 - i * 0.03), note, 0.006);
pinned('note', 'red', note, 0.075);

// red string from pin to pin
for (const [a, b] of [['clip', 'fish'], ['fish', 'jump'], ['jump', 'score'], ['fish', 'heat'], ['heat', 'jump'], ['jump', 'freight'], ['freight', 'score'], ['score', 'note']]) {
  const [p, q] = [pins[a], pins[b]];
  const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.012, 0.038];
  rod(B, 'red', p, mid, 0.008, 0.008);
  rod(B, 'red', mid, q, 0.008, 0.008);
}
const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };

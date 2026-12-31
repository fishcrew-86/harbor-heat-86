// The police helicopter (#47): a white and navy 1980s light turbine with two long blades. Rebuild from the repo root:
//   ba --session heli script --params '{"out":"<abs path>/src/assets/models/helicopter.glb"}' <abs path>/art/baku/helicopter.js
// The nose points along +z and the skids stand on y = 0. policeHelicopterMesh.ts paints the materials and turns the named
// parts: rotor (about y), tail_rotor (about x) and lamp, the searchlight, which looks along its own +z.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, body, letters, pivot, finish } = kit({
  white: 0xe9e8e1, navy: 0x1f3a78, gold: 0xe0a52c, trim: 0x2d323b, glass: 0x24384a, steel: 0xa9b1ba, blade: 0x2b2e34,
  lens: 0xfff1c8, beacon_red: 0xff3030, beacon_blue: 0x3b82f6,
});

// ---- Cabin: ten-sided sections. Edges: 0 flank, 1 side, 2 window band, 3 shoulder, 4 roof, ... 9 belly
const ring = (hw, lo, hi) => {
  const h = hi - lo, half = [[hw * 0.55, lo], [hw, lo + 0.26 * h], [hw, lo + 0.52 * h], [hw * 0.88, lo + 0.82 * h], [hw * 0.48, hi]];
  return [...half, ...[...half].reverse().map(([x, y]) => [-x, y])];
};
const FLANK = 0, SIDE = 1, WINDOW = 2, SHOULDER = 3, ROOF = 4, BELLY = 9;
const hull = body([
  [2.86, 0.14, 0.92, 1.1], [2.72, 0.4, 0.74, 1.28], [2.36, 0.68, 0.56, 1.56], [1.86, 0.85, 0.47, 1.93], [1.3, 0.9, 0.45, 2.14],
  [-0.55, 0.9, 0.45, 2.14], [-1.25, 0.76, 0.56, 2.06], [-2.0, 0.46, 0.95, 1.92], [-2.7, 0.25, 1.28, 1.8],
].map(([z, hw, lo, hi]) => ({ z, ring: ring(hw, lo, hi) })));
hull.skin('body', 'white');
// navy underside with a gold line over it, sweeping back to the boom
hull.patch('body', 'navy', BELLY, 't', [[2.72, 0, 1], [-2.62, 0, 1]], 0.006, false);
hull.patch('body', 'navy', FLANK, 't', [[2.72, 0, 1], [-2.62, 0, 1]], 0.006);
hull.patch('body', 'gold', SIDE, 't', [[2.72, 0, 0.13], [-2.62, 0, 0.13]], 0.008);
// the bubble: two big panes either side of a centre post, corner panes, and chin windows by the pilots' feet
hull.patch('body', 'glass', ROOF, 't', [[2.66, 0.04, 0.47], [1.42, 0.04, 0.47]], 0.012);
hull.patch('body', 'glass', SHOULDER, 't', [[2.66, 0.03, 0.99], [1.42, 0.03, 0.99]], 0.012);
hull.patch('body', 'glass', WINDOW, 't', [[2.6, 0.12, 0.96], [1.46, 0.12, 0.96]], 0.012);
hull.patch('body', 'glass', FLANK, 't', [[2.5, 0.42, 0.9], [1.95, 0.42, 0.9]], 0.014);
// doors: a dark seam, the panel inside it, and the window
const door = (z0, z1) => {
  for (const [edge, lo, hi] of [[SIDE, 0.2, 1], [WINDOW, 0, 0.97]]) hull.patch('body', 'trim', edge, 't', [[z0, lo, hi], [z1, lo, hi]], 0.004);
  hull.patch('body', 'white', SIDE, 't', [[z0 - 0.03, 0.26, 1], [z1 + 0.03, 0.26, 1]], 0.009);
  hull.patch('body', 'white', WINDOW, 't', [[z0 - 0.03, 0, 0.93], [z1 + 0.03, 0, 0.93]], 0.009);
  hull.patch('body', 'glass', WINDOW, 't', [[z0 - 0.1, 0.08, 0.86], [z1 + 0.1, 0.08, 0.86]], 0.014);
  for (const s of [-1, 1]) box('body', 'steel', 0.03, 0.035, 0.14, s * 0.915, 1.345, z1 + 0.16, 0.006);
};
door(1.3, 0.42);
door(0.36, -0.54);
hull.patch('body', 'white', SIDE, 'y', [[1.12, 0.965, 1.325], [-0.38, 0.965, 1.325]], 0.012); // a clean band for the lettering, over the seams
for (const s of [-1, 1]) {
  // read from outside: along -z on the left side (+x), along +z on the right
  letters('body', 'navy', 'POLICE', 0.31, (u, v) => [s * 0.918, 0.99 + v, 0.37 + s * (0.62 - u)], [s, 0, 0]);
  prism('body', 'trim', [[-1.3, 1.36], [-1.32, 1.6], [-1.62, 1.62], [-1.62, 1.4]], s * 0.6, s * 0.69); // baggage bay vent
}
letters('body', 'white', 'POLICE', 0.42, (u, v) => [v - 0.21, 0.435, 0.97 - u], [0, -1, 0]); // for the street below, clear of the skid tubes

// ---- Turbine housing on the roof: intake at the front, two stacks at the back
const cowl = body([[1.12, 0.2, 2.1, 2.2], [0.8, 0.4, 2.04, 2.52], [0.2, 0.46, 2.02, 2.68], [-0.9, 0.46, 1.96, 2.66], [-1.6, 0.34, 1.9, 2.42], [-2.3, 0.16, 1.8, 2.02]]
  .map(([z, hw, lo, hi]) => ({ z, ring: ring(hw, lo, hi) })));
cowl.skin('body', 'white');
cowl.patch('body', 'navy', WINDOW, 't', [[0.72, 0.1, 0.9], [-2.1, 0.1, 0.9]], 0.008);
cowl.patch('body', 'trim', SHOULDER, 't', [[1.02, 0.15, 0.9], [0.84, 0.15, 0.9]], 0.012);
cowl.patch('body', 'trim', SIDE, 't', [[0.66, 0.25, 0.9], [0.24, 0.25, 0.9]], 0.012);
for (const z of [-0.5, -0.64, -0.78]) cowl.patch('body', 'trim', SIDE, 't', [[z, 0.25, 0.9], [z - 0.07, 0.25, 0.9]], 0.012); // louvres
for (const s of [-1, 1]) {
  rod('body', 'steel', [s * 0.22, 2.45, -1.0], [s * 0.36, 2.86, -1.24], 0.2, 0.24, [0, 0, 1], 0.03);
  rod('body', 'trim', [s * 0.357, 2.852, -1.236], [s * 0.363, 2.868, -1.244], 0.14, 0.18);
  box('body', s > 0 ? 'beacon_blue' : 'beacon_red', 0.16, 0.13, 0.26, s * 0.3, 2.7, 0.24, 0.03);
  box('body', 'trim', 0.24, 0.05, 0.34, s * 0.62, 0.44, -0.95);
  box('body', s > 0 ? 'beacon_blue' : 'beacon_red', 0.2, 0.12, 0.28, s * 0.62, 0.37, -0.95, 0.03); // and under the belly
}

// ---- Boom, tailplane and fin
turned('body', 'white', 'z', [0, 1.55, 0], [[-2.45, 0.27], [-3.4, 0.225], [-6.3, 0.125], [-6.62, 0.11], [-6.7, 0.04]], 10);
turned('body', 'navy', 'z', [0, 1.55, 0], [[-5.0, 0.18], [-5.45, 0.165]], 10);
turned('body', 'gold', 'z', [0, 1.55, 0], [[-4.93, 0.182], [-5.0, 0.18]], 10);
for (const s of [-1, 1]) {
  const slab = (mat, x0, x1, dz, th) => loft('body', mat, [[x0, 0], [x1, dz]].map(([x, d]) => [[-4.05 - d, 0], [-4.12 - d, th], [-4.5, th * 0.6], [-4.62, 0], [-4.5, -th * 0.6], [-4.12 - d, -th]].map(([z, y]) => [s * x, 1.56 + y, z])));
  slab('white', 0.12, 1.02, 0.06, 0.035);
  prism('body', 'navy', [[-3.98, 1.5], [-4.2, 1.96], [-4.62, 1.96], [-4.7, 1.5], [-4.58, 1.22], [-4.2, 1.22]], s * 1.02, s * 1.06, 0.01);
}
prism('body', 'navy', [[-5.75, 1.6], [-6.5, 2.72], [-6.92, 2.72], [-6.66, 1.6]], -0.045, 0.045, 0.015);
prism('body', 'gold', [[-6.3, 2.42], [-6.36, 2.51], [-6.866, 2.51], [-6.846, 2.42]], -0.05, 0.05);
prism('body', 'navy', [[-6.0, 1.5], [-6.66, 1.5], [-6.86, 0.84], [-6.56, 0.84]], -0.04, 0.04, 0.015);
path('body', 'steel', [[0, 0.88, -6.6], [0, 0.72, -6.85], [0, 0.72, -7.1]], 0.04, 0.04, [1, 0, 0]); // tail guard
box('body', 'beacon_red', 0.09, 0.09, 0.14, 0, 2.77, -6.72, 0.02);
turned('body', 'trim', 'x', [0, 1.62, -6.46], [[0.05, 0.09], [0.24, 0.07]], 8);

// ---- Tail rotor (turned about x by the game)
pivot('tail_rotor', 0.29, 1.62, -6.46);
turned('tail_rotor', 'steel', 'x', [0.29, 1.62, -6.46], [[-0.05, 0.08], [0.07, 0.05]], 8);
for (const s of [-1, 1]) {
  const span = (mat, a, b) => box('tail_rotor', mat, 0.035, b - a, 0.17, 0.29, 1.62 + s * (a + b) / 2, -6.46, 0.01);
  span('blade', 0.06, 0.66); span('gold', 0.66, 0.74); span('blade', 0.74, 0.86);
}

// ---- Main rotor on its mast (turned about y by the game): two blades, a weighted bar and the pitch links
turned('body', 'steel', 'y', [0, 2.6, 0.1], [[0, 0.17], [0.1, 0.1], [0.5, 0.075]], 10);
turned('body', 'trim', 'y', [0, 2.78, 0.1], [[0, 0.2], [0.05, 0.2]], 10); // swashplate
pivot('rotor', 0, 3.14, 0.1);
turned('rotor', 'steel', 'y', [0, 3.04, 0.1], [[0, 0.12], [0.16, 0.12], [0.24, 0.05]], 10);
box('rotor', 'steel', 1.5, 0.09, 0.2, 0, 3.14, 0.1, 0.02);
for (const s of [-1, 1]) {
  const foil = (r, chord, y) => [[0.32, 0], [0.22, 0.026], [-0.3, 0.012], [-0.68, 0], [-0.3, -0.012], [0.22, -0.02]].map(([c, t]) => [s * r, 3.14 + y + t, 0.1 + s * c * chord]);
  loft('rotor', 'blade', [foil(0.6, 0.3, 0), foil(0.95, 0.4, 0), foil(4.7, 0.4, -0.05)]);
  loft('rotor', 'gold', [foil(4.7, 0.4, -0.05), foil(4.95, 0.4, -0.056)]);
  loft('rotor', 'blade', [foil(4.95, 0.4, -0.056), foil(5.25, 0.36, -0.06)]);
  rod('rotor', 'steel', [s * 0.13, 2.84, 0.1], [s * 0.42, 3.1, 0.1 + s * 0.08], 0.035);
  rod('rotor', 'trim', [0, 3.3, 0.1], [0, 3.3, 0.1 + s * 0.85], 0.035, 0.035, [1, 0, 0]);
  turned('rotor', 'steel', 'z', [0, 3.3, 0.1 + s * 0.85], [[-0.1, 0.05], [0.1, 0.05]], 8);
}

// ---- Skids on two sprung bows, with a step
for (const s of [-1, 1]) {
  path('body', 'trim', [[s * 1.08, 0.05, -1.35], [s * 1.08, 0.05, 1.75], [s * 1.08, 0.12, 2.05], [s * 1.08, 0.32, 2.28]], 0.1, 0.1, [1, 0, 0]);
  for (const z of [-0.8, 1.05]) path('body', 'trim', [[0, 0.44, z], [s * 0.62, 0.42, z], [s * 0.92, 0.28, z], [s * 1.08, 0.06, z]], 0.09, 0.07);
  box('body', 'trim', 0.2, 0.03, 0.5, s * 1.0, 0.36, 0.72, 0.01);
  rod('body', 'trim', [s * 0.8, 0.5, 0.72], [s * 1.0, 0.36, 0.72], 0.05);
}
rod('body', 'trim', [0, 0.6, -1.05], [0, 0.32, -1.15], 0.03, 0.08); // belly aerial
rod('body', 'trim', [0, 2.13, 1.36], [0, 2.42, 1.22], 0.03, 0.05);

// ---- Searchlight under the nose (aimed by the game)
box('body', 'trim', 0.3, 0.06, 0.3, 0, 0.46, 1.78, 0.02);
pivot('lamp', 0, 0.24, 1.78);
turned('lamp', 'trim', 'z', [0, 0.24, 1.78], [[-0.24, 0.1], [-0.16, 0.18], [0.16, 0.22], [0.2, 0.22]], 12);
turned('lamp', 'lens', 'z', [0, 0.24, 1.78], [[0.2, 0.185], [0.215, 0.185]], 12);

const res = await ba.asset.export(await finish(params.out));
return { gltf: res.gltf, warnings: res.warnings, bytes: res.bytes };

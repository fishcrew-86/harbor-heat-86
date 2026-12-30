// The Battery Bank and the Vent Filter (#806). Fronts face +Z. Run once for each:
// ba --session gear script --params '{"kind":"battery","out":"<absolute path>/src/assets/models/batteryBank.glb"}' art/baku/powerGear.js
// ba --session gear script --params '{"kind":"vent","out":"<absolute path>/src/assets/models/ventFilter.glb"}' art/baku/powerGear.js
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, letters, pivot, finish } = kit({
  black: 0x1b1c26, dark: 0x3a3d48, steel: 0x7f8c92, pale: 0xb9c2c2, cream: 0xe9dec0, yellow: 0xe2a92f, red: 0xc8382f,
  blue: 0x2f6fa8, copper: 0xc07a3e, mint: 0x69ffbc, orange: 0xf28b26, white: 0xfaf4de, green: 0x3f8f63, felt: 0x4c5560,
});
const F = 'frame';
const b = (mat, ...a) => box(F, mat, ...a);

if (params.kind === 'battery') {
  // 0.9 wide, 0.95 high, 0.5 deep: a trolley with four truck batteries under a control head
  for (const x of [-0.39, 0.39]) for (const z of [-0.2, 0.2]) {
    b('yellow', 0.045, 0.84, 0.045, x, 0.47, z, 0.006);
    turned(F, 'black', 'x', [x, 0.045, z], [[-0.02, 0.045], [0.02, 0.045]], 10);
  }
  for (const y of [0.1, 0.4, 0.68]) {
    b('dark', 0.8, 0.025, 0.42, 0, y, 0);
    for (const z of [-0.2, 0.2]) b('yellow', 0.8, 0.045, 0.035, 0, y, z, 0.005);
  }
  for (const [row, y] of [0.115, 0.415].entries()) for (const x of [-0.185, 0.185]) {
    const case_ = row ? 'blue' : 'black';
    b(case_, 0.32, 0.17, 0.33, x, y + 0.085, 0, 0.012);
    b(row ? 'pale' : 'red', 0.33, 0.035, 0.34, x, y + 0.185, 0, 0.008);
    b('cream', 0.22, 0.075, 0.006, x, y + 0.09, 0.168);
    for (const [s, m] of [[-1, 'black'], [1, 'red']]) b(m, 0.045, 0.013, 0.006, x + s * 0.06, y + 0.09, 0.172);
    b('red', 0.013, 0.045, 0.006, x + 0.06, y + 0.09, 0.172);
    for (const s of [-1, 1]) turned(F, 'copper', 'y', [x + s * 0.11, y + 0.2, 0.1], [[0, 0.022], [0.03, 0.017]], 8);
    for (let i = 0; i < 3; i++) turned(F, 'yellow', 'y', [x - 0.05 + i * 0.05, y + 0.2, -0.05], [[0, 0.014], [0.01, 0.014]], 8);
  }
  // cables: across each shelf, then up to the head
  for (const y of [0.335, 0.635]) path(F, 'red', [[-0.075, y, 0.1], [-0.04, y + 0.025, 0.12], [0.04, y + 0.025, 0.12], [0.075, y, 0.1]], 0.022, 0.022);
  path(F, 'red', [[-0.295, 0.335, 0.1], [-0.35, 0.36, 0.16], [-0.35, 0.6, 0.18], [-0.3, 0.7, 0.18]], 0.024, 0.024);
  path(F, 'black', [[0.295, 0.335, 0.1], [0.35, 0.36, 0.16], [0.35, 0.6, 0.18], [0.3, 0.7, 0.18]], 0.024, 0.024);
  // the control head, with a big round dial
  b('steel', 0.86, 0.24, 0.42, 0, 0.815, 0, 0.018);
  b('dark', 0.8, 0.19, 0.012, 0, 0.815, 0.212, 0.004);
  turned(F, 'pale', 'z', [-0.2, 0.812, 0.214], [[0, 0.092], [0.014, 0.088]], 20);
  turned(F, 'white', 'z', [-0.2, 0.812, 0.224], [[0, 0.076], [0.006, 0.076]], 20);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI / 2 + 0.95 - i * (1.9 / 6), at = (r) => [-0.2 + Math.cos(a) * r, 0.79 + Math.sin(a) * r, 0.233];
    rod(F, i > 4 ? 'red' : 'black', at(0.066), at(0.084), 0.008, 0.004);
  }
  pivot('needle', -0.2, 0.79, 0.237);
  rod('needle', 'red', [-0.2, 0.778, 0.237], [-0.2, 0.862, 0.237], 0.009, 0.005);
  turned('needle', 'black', 'z', [-0.2, 0.79, 0.234], [[0, 0.013], [0.01, 0.011]], 10);
  b('yellow', 0.055, 0.016, 0.006, 0.0, 0.815, 0.22);
  b('yellow', 0.016, 0.055, 0.006, 0.0, 0.815, 0.22);
  letters(F, 'yellow', '2', 0.1, (u, v) => [0.045 + u, 0.765 + v, 0.223], [0, 0, 1]);
  for (const [i, m] of ['mint', 'mint', 'orange'].entries()) turned(F, m, 'z', [0.22, 0.868 - i * 0.05, 0.217], [[0, 0.015], [0.012, 0.011]], 10);
  b('black', 0.075, 0.12, 0.02, 0.32, 0.815, 0.222, 0.005);
  b('red', 0.034, 0.06, 0.032, 0.32, 0.838, 0.232, 0.005);
  for (const s of [-1, 1]) rod(F, 'black', [s * 0.3, 0.942, -0.12], [s * 0.3, 0.942, 0.12], 0.03, 0.016);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b('black', 0.008, 0.014, 0.26, s * 0.431, 0.745 + i * 0.027, 0);
} else {
  // 0.6 wide, 0.9 high, 0.5 deep: a drum fan over a stack of pleated filters, with a duct out of the top
  for (const x of [-0.23, 0.23]) for (const z of [-0.17, 0.17]) turned(F, 'black', 'y', [x, 0, z], [[0, 0.03], [0.05, 0.035]], 10);
  b('steel', 0.58, 0.72, 0.44, 0, 0.41, 0, 0.02);
  b('dark', 0.6, 0.03, 0.46, 0, 0.065, 0, 0.006);
  b('dark', 0.6, 0.03, 0.46, 0, 0.765, 0, 0.006);
  // the fan, in a round mouth
  const [fx, fy] = [0, 0.53];
  turned(F, 'orange', 'z', [fx, fy, 0.215], [[0, 0.21], [0.05, 0.204]], 24);
  turned(F, 'black', 'z', [fx, fy, 0.248], [[0, 0.185], [0.018, 0.185]], 24);
  pivot('fan', fx, fy, 0.274);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, pt = (r, t) => [fx + Math.cos(a + t) * r, fy + Math.sin(a + t) * r, 0.274];
    rod('fan', i ? 'pale' : 'yellow', pt(0.03, 0), pt(0.16, 0.3), 0.075, 0.006, [-Math.sin(a), Math.cos(a), 0.5], 0.002);
  }
  turned('fan', 'copper', 'z', [fx, fy, 0.267], [[0, 0.036], [0.022, 0.028]], 14);
  for (const r of [0.07, 0.125, 0.18]) for (let i = 0; i < 20; i++) {
    const at = (k) => [fx + Math.cos(k * Math.PI / 10) * r, fy + Math.sin(k * Math.PI / 10) * r, 0.294];
    rod(F, 'dark', at(i), at(i + 1), 0.005, 0.005);
  }
  for (const a of [Math.PI / 4, 3 * Math.PI / 4]) rod(F, 'dark', [fx - Math.cos(a) * 0.182, fy - Math.sin(a) * 0.182, 0.294], [fx + Math.cos(a) * 0.182, fy + Math.sin(a) * 0.182, 0.294], 0.007, 0.007);
  // pleated filters in a drawer below
  b('green', 0.5, 0.17, 0.014, 0, 0.185, 0.224, 0.004);
  b('black', 0.44, 0.115, 0.01, 0, 0.18, 0.229);
  for (let i = 0; i < 15; i++) b(i % 2 ? 'cream' : 'pale', 0.024, 0.1, 0.02, -0.196 + i * 0.028, 0.18, 0.234 + (i % 2) * 0.004);
  // acoustic foam on both sides
  for (const s of [-1, 1]) {
    b('felt', 0.01, 0.6, 0.36, s * 0.291, 0.415, 0);
    for (let i = 0; i < 7; i++) b('black', 0.014, 0.03, 0.34, s * 0.293, 0.17 + i * 0.08, 0, 0.004);
  }
  // the ribbed duct
  for (let i = 0; i < 6; i++) turned(F, i % 2 ? 'steel' : 'pale', 'y', [0, 0.78 + i * 0.02, -0.03], [[0, 0.13 - (i % 2) * 0.014], [0.02, 0.13 - (i % 2) * 0.014]], 18);
  turned(F, 'black', 'y', [0, 0.898, -0.03], [[0, 0.105], [0.008, 0.105]], 18);
}
await ba.asset.export(await finish(params.out));

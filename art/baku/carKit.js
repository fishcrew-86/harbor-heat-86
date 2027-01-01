// What the Auto Bay fits inside a car (#954). Rebuild from the repo root:
//   ba --session carkit script --params '{"out":"<abs path>/src/assets/models/scanner.glb"}' art/baku/carKit.js
// The police scanner: stands on y = 0, its face towards +Z. scannerRig.ts lights the five lamps, `led0` (left) to `led4`, by name.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, pivot, finish } = kit({
  black: 0x17191d, dark: 0x2d3138, steel: 0x8f989f, bright: 0xd0d6da, wood: 0x6b4428, amber: 0xffa62b, lamp: 0x4a1512, cream: 0xe6dcc4,
});
const b = (mat, ...a) => box('frame', mat, ...a);
for (const x of [-0.085, 0.085]) b('black', 0.03, 0.012, 0.1, x, 0.006, 0, 0.002);     // rubber feet
b('black', 0.216, 0.066, 0.13, 0, 0.045, 0, 0.006);
for (const x of [-0.112, 0.112]) b('wood', 0.01, 0.07, 0.134, x, 0.045, 0, 0.002);     // wood-look cheeks, as on any set of 1986
b('steel', 0.206, 0.058, 0.004, 0, 0.045, 0.066, 0.001);                               // brushed face
b('black', 0.118, 0.022, 0.003, 0.036, 0.058, 0.069);                                 // the strip the lamps sit in
for (let i = 0; i < 5; i++) {
  const x = -0.01 + i * 0.023;    // on the right, clear of the dials' hood
  pivot(`led${i}`, x, 0.058, 0.071);
  box(`led${i}`, 'lamp', 0.014, 0.012, 0.006, x, 0.058, 0.072, 0.002);
  b('cream', 0.012, 0.0035, 0.002, x, 0.041, 0.069);                                    // each channel's label
  b('dark', 0.013, 0.009, 0.006, x, 0.029, 0.07, 0.0015);                               // and its button
}
for (let i = 0; i < 5; i++) b('black', 0.03, 0.0032, 0.002, -0.052, 0.027 + i * 0.0085, 0.069); // speaker slots
for (const [y, r] of [[0.061, 0.0105], [0.032, 0.0085]]) {
  turned('frame', 'black', 'z', [-0.088, y, 0.068], [[0, r], [0.014, r * 0.86]], 14);    // volume and squelch
  b('bright', 0.002, r * 0.9, 0.002, -0.088, y + r * 0.45, 0.0825);
}
// the whip aerial at the back
turned('frame', 'steel', 'y', [-0.09, 0.078, -0.045], [[0, 0.008], [0.014, 0.006]], 10);
rod('frame', 'bright', [-0.09, 0.09, -0.045], [-0.1, 0.25, -0.052], 0.0035, 0.0035);
turned('frame', 'black', 'y', [-0.1, 0.248, -0.052], [[0, 0.005], [0.01, 0.004]], 8);
path('frame', 'black', [[0.07, 0.03, -0.065], [0.08, 0.012, -0.085], [0.07, 0.003, -0.11]], 0.005);
await ba.asset.export(await finish(params.out));

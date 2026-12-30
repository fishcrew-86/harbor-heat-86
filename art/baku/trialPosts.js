// ba --session trial script --params '{"out":"<abs>/src/assets/models/trialPosts.glb"}' art/baku/trialPosts.js
// The posts of the time trials (#810), one group each on its own origin: base on y = 0, the side you drive towards is +z.
//   gate: a sand-filled oil drum with a striped pole; `flag` hangs from it and is turned by the wind.
//   start: a scaffold tower for one end of the start banner, with the lights that count you in (`lamp_1..3`, `lamp_go`).
import { kit } from './kit.js';
await ba.session.reset({});
const { pivot, box, rod, turned, sheet, finish } = kit({
  drum: 0xe0a52c, drum_lo: 0x2a2b2f, drum_rim: 0x9a7422, sand: 0xc7ad78, pole: 0xece6d8, pole_red: 0xd2402f, lantern: 0xffd23f,
  flag: 0xff3f8e, flag_lo: 0x2ad4d0, steel: 0x8d979c, steel_lo: 0x5b656b, foot: 0x3a4046, box_dark: 0x1d2024, box_rim: 0x34393f,
  lamp_red: 0xff3b2e, lamp_green: 0x39e07a, bag: 0x7a6a4a, bag_hi: 0x94835f,
});
// ---- gate ----
turned('gate', 'drum', 'y', [0, 0, 0], [[0, 0.29], [0.03, 0.31], [0.27, 0.31], [0.3, 0.33], [0.33, 0.31], [0.57, 0.31], [0.6, 0.33], [0.63, 0.31], [0.87, 0.31], [0.9, 0.325]], 16);
for (const y of [0.05, 0.65]) turned('gate', 'drum_lo', 'y', [0, y, 0], [[0, 0.312], [0, 0.318], [0.2, 0.318], [0.2, 0.312]], 16);
turned('gate', 'drum_rim', 'y', [0, 0.88, 0], [[0, 0.33], [0.04, 0.33], [0.04, 0.29], [0.0, 0.29]], 16);
turned('gate', 'sand', 'y', [0, 0.8, 0], [[0, 0.29], [0.06, 0.28], [0.13, 0.08]], 12);
for (let i = 0; i < 7; i++) turned('gate', i % 2 ? 'pole_red' : 'pole', 'y', [0, 0.85 + i * 0.4, 0], [[0, 0.075], [0.4, 0.075]], 8);
turned('gate', 'lantern', 'y', [0, 3.65, 0], [[0, 0.09], [0.06, 0.19], [0.24, 0.19], [0.32, 0.07]], 10);
// a swallow-tailed flag, thick enough to be seen from both sides
pivot('flag', 0, 3.0, 0);
const cloth = (y0, y1, mat) => {
  const n = 6, pts = [];
  for (let i = 0; i <= n; i++) { const u = i / n, x = 0.08 + u * 1.7, z = Math.sin(u * 5) * 0.07 * u; pts.push([x, y0 + u * 0.05, z], [x, y1 - u * 0.03, z]); }
  const faces = Array.from({ length: n }, (_, i) => [2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1]);
  sheet('flag', mat, pts.map(([x, y, z]) => [x, y, z + 0.006]), faces, () => [0, 0, 1]);
  sheet('flag', mat, pts.map(([x, y, z]) => [x, y, z - 0.006]), faces, () => [0, 0, -1]);
};
cloth(2.5, 3.05, 'flag_lo'); cloth(3.05, 3.62, 'flag');
// ---- start ----
for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
  rod('start', 'steel', [x, 0.06, z], [x, 6.1, z], 0.06);
  box('start', 'foot', 0.22, 0.06, 0.22, x, 0.03, z, 0.01);
}
for (let k = 0; k < 6; k++) {
  const y = 0.35 + k * 0.95, up = y + 0.95;
  for (const s of [-0.3, 0.3]) {
    rod('start', 'steel_lo', [-0.3, y, s], [0.3, y, s], 0.045); rod('start', 'steel_lo', [s, y, -0.3], [s, y, 0.3], 0.045);
    rod('start', 'steel_lo', k % 2 ? [-0.3, y, s] : [0.3, y, s], k % 2 ? [0.3, up, s] : [-0.3, up, s], 0.035);
    rod('start', 'steel_lo', k % 2 ? [s, y, -0.3] : [s, y, 0.3], k % 2 ? [s, up, 0.3] : [s, up, -0.3], 0.035);
  }
}
for (const [x, z, y] of [[0, 0.02, 0.12], [0.02, 0.0, 0.3]]) box('start', y < 0.2 ? 'bag' : 'bag_hi', 0.52, 0.18, 0.4, x, y, z, 0.05);
// the lights face the cars waiting behind the line (-z)
box('start', 'box_dark', 0.62, 2.3, 0.2, 0, 2.75, -0.44, 0.02);
for (const y of [1.59, 3.91]) box('start', 'box_rim', 0.7, 0.06, 0.28, 0, y, -0.46, 0.01);
[['lamp_1', 'lamp_red', 3.6], ['lamp_2', 'lamp_red', 3.05], ['lamp_3', 'lamp_red', 2.5], ['lamp_go', 'lamp_green', 1.93]].forEach(([name, mat, y]) => {
  box('start', 'box_rim', 0.5, 0.04, 0.16, 0, y + 0.25, -0.61); // a peak over each lamp
  pivot(name, 0, y, -0.54);
  turned(name, mat, 'z', [0, y, -0.54], [[-0.07, 0.08], [-0.045, 0.17], [0, 0.22]], 16);
});
const made = await ba.asset.export(await finish(params.out));
return { bytes: made.bytes, warnings: made.warnings };

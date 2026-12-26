// Rat Pen (#395): a timber breeding rack with two wire cages, a feed hopper and a shelf for boxed rats. Rebuild from the repo root:
//   ba --session rats script --params '{"out":"<abs path>/src/assets/models/ratPen.glb"}' art/baku/ratPen.js
// Coordinates are the GAME's: x right, y up, z towards the player, in metres. Envelope 1200 x 1500 x 600 mm.
// `wheel` turns about z on its axle and `bulbs` light up. The rats, feed, water, boxes and status lamp change while
// playing, so ratPenMesh.ts draws them: keep the hopper window, the bottles, the cages and the bottom shelf clear.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, pivot, finish } = kit({
  timber: 0xa8753f, plank: 0x8a5c33, teal: 0x2a8a86, cream: 0xe9dec0, straw: 0xd8b964, wire: 0xb4bcc2, steel: 0x7d878f,
  dark: 0x2a2833, red: 0xc23a30, orange: 0xf28b26, glass: 0xc3dde2, bulb: 0xffa04a, white: 0xfaf4de,
});
const b = (mat, ...args) => box('frame', mat, ...args);
const disc = (group, mat, axis, x, y, z, r, l, n = 12) => turned(group, mat, axis, [x, y, z], [[-l / 2, r], [l / 2, r]], n);

// timber rack
for (const x of [-.572, .572]) for (const z of [-.272, .272]) b('timber', .055, 1.27, .055, x, .635, z, .006);
b('plank', 1.14, .035, .55, 0, .1, 0, .005);
b('timber', 1.2, .04, .6, 0, 1.285, 0, .006);
for (const s of [-1, 1]) b('timber', .04, .06, .5, .572 * s, .25, 0);
// one cream back for both cages and the hopper column
b('cream', 1.1, .82, .02, 0, .86, -.268);

const L = -.545, R = .335, F = .262; // cage: left, right, front
for (const [y, top] of [[.46, .85], [.88, 1.265]]) {
  const mid = (L + R) / 2, w = R - L;
  b('teal', w + .03, .03, .54, mid, y, 0, .005);
  b('teal', w + .03, .07, .018, mid, y + .035, F, .004);
  for (const x of [L, R]) b('teal', .018, .07, .52, x, y + .035, 0, .004);
  b('straw', w - .01, .02, .5, mid, y + .024, 0);
  for (let i = 0; i < 12; i++) {
    const x = L + .06 + ((i * .37) % 1) * (w - .12), z = -.2 + ((i * .61) % 1) * .4, a = i * 1.9;
    rod('frame', i % 3 ? 'white' : 'straw', [x - Math.cos(a) * .03, y + .037, z - Math.sin(a) * .03], [x + Math.cos(a) * .03, y + .039, z + Math.sin(a) * .03], .006, .004);
  }
  // wire front and sides
  const h = top - y - .06, cy = y + .06 + h / 2;
  for (let i = 0; i <= 14; i++) box('frame', 'wire', .007, h, .007, L + (w * i) / 14, cy, F);
  for (const x of [L, R]) for (let i = 1; i < 8; i++) box('frame', 'wire', .007, h, .007, x, cy, -.262 + (.524 * i) / 8);
  for (const yy of [y + .16, top - .1]) {
    b('wire', w, .008, .009, mid, yy, F + .002);
    for (const x of [L, R]) b('wire', .009, .008, .52, x, yy, 0);
  }
  // door latch
  b('orange', .05, .025, .016, .02, y + .23, F + .01, .003);
  // heat lamp under the roof
  turned('frame', 'steel', 'y', [-.1, top - .075, -.05], [[0, .075], [.045, .035], [.075, .03]], 12);
  disc('bulbs', 'bulb', 'y', -.1, top - .08, -.05, .045, .03, 10);
  // water bottle clipped to the front
  disc('frame', 'glass', 'y', -.43, y + .245, F + .05, .034, .17, 10);
  disc('frame', 'red', 'y', -.43, y + .15, F + .05, .038, .025, 10);
  disc('frame', 'dark', 'y', -.43, y + .335, F + .05, .036, .012, 10);
  rod('frame', 'steel', [-.43, y + .14, F + .05], [-.43, y + .09, F - .02], .012);
  b('steel', .09, .012, .03, -.43, y + .27, F + .012);
}
// nest tray for the litter, upper cage
for (const [w, d, x, z] of [[.24, .014, -.4, -.215], [.24, .014, -.4, -.035], [.014, .18, -.52, -.125], [.014, .18, -.28, -.125]]) b('orange', w, .045, d, x, .935, z);
b('white', .23, .012, .17, -.4, .922, -.125);

// running wheel, lower cage: two rims, spokes and treads
pivot('wheel', .2, .645, -.12);
for (const z of [-.155, -.085]) {
  for (let i = 0; i < 14; i++) {
    const p = (k) => [.2 + Math.cos((k / 14) * Math.PI * 2) * .135, .645 + Math.sin((k / 14) * Math.PI * 2) * .135, z];
    rod('wheel', 'orange', p(i), p(i + 1), .012, .01);
  }
}
for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; box('wheel', 'cream', .012, .006, .07, .2 + Math.cos(a) * .135, .645 + Math.sin(a) * .135, -.12); }
for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; rod('wheel', 'orange', [.2 - Math.cos(a) * .13, .645 - Math.sin(a) * .13, -.158], [.2 + Math.cos(a) * .13, .645 + Math.sin(a) * .13, -.158], .012, .008); }
rod('frame', 'steel', [.2, .645, -.26], [.2, .645, -.15], .02);

// feed hopper on the right: an open-fronted steel column with a chute to each cage
b('steel', .19, .62, .02, .45, .92, .06, .003);
for (const x of [.362, .538]) b('steel', .016, .64, .2, x, .91, .16, .003);
b('steel', .19, .05, .2, .45, .6, .16, .004);
b('steel', .19, .03, .21, .45, 1.24, .16, .004);
for (const y of [.76, .92, 1.08]) b('dark', .03, .008, .004, .378, y, .263); // level marks
b('orange', .19, .035, .012, .45, .6, .268, .003);
for (const y of [.53, .95]) b('steel', .06, .03, .12, .335, y, .14, .003);
b('dark', .11, .09, .02, .45, .5, .24, .004);
b('white', .085, .065, .006, .45, .5, .252);
for (let i = 0; i < 3; i++) b('dark', .06, .006, .002, .45, .482 + i * .018, .256);
b('dark', .07, .02, .07, .45, 1.312, .2, .003); // seat of the status lamp

// painted board: RATS
b('red', .72, .2, .03, -.12, 1.4, .2, .006);
b('cream', .74, .012, .034, -.12, 1.494, .2); b('cream', .74, .012, .034, -.12, 1.306, .2);
const H = .13, W = .1, T = .026, Z = .219, y0 = 1.335;
const bar = (x0, yy0, x1, yy1) => b('white', x1 - x0, yy1 - yy0, .01, (x0 + x1) / 2, (yy0 + yy1) / 2, Z);
const strokes = {
  R: [[0, 0, T, H], [T, H - T, W, H], [W - T, H / 2, W, H - T], [T, H / 2 - T / 2, W, H / 2 + T / 2]],
  A: [[0, 0, T, H], [W - T, 0, W, H], [T, H - T, W - T, H], [T, H / 2 - T / 2, W - T, H / 2 + T / 2]],
  T: [[0, H - T, W, H], [W / 2 - T / 2, 0, W / 2 + T / 2, H - T]],
  S: [[0, H - T, W, H], [0, H / 2, T, H - T], [0, H / 2 - T / 2, W, H / 2 + T / 2], [W - T, T, W, H / 2 - T / 2], [0, 0, W, T]],
};
[...'RATS'].forEach((ch, i) => {
  const x = -.12 - (4 * W + 3 * .045) / 2 + i * (W + .045);
  for (const [a, c, d, e] of strokes[ch]) bar(x + a, y0 + c, x + d, y0 + e);
  if (ch === 'R') rod('frame', 'white', [x + .045, y0 + H / 2, Z], [x + W - .012, y0, Z], .026, .01, [1, 0, 0]);
});
await ba.asset.export(await finish(params.out));

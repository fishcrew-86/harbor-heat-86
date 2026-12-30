// ba script --params '{"out":"<abs>/src/assets/models/rodRack.glb"}' art/baku/rodRack.js
// The free loaner rods beside every fishing spot (#811). Front faces +Z, base on y = 0.
import { kit } from './kit.js';

const GLYPHS = {
  D: [[0, 0, .2, 1], [0, .82, .8, .18], [0, 0, .8, .18], [.78, .14, .2, .72]],
  E: [[0, 0, .2, 1], [0, .82, .95, .18], [0, .41, .8, .18], [0, 0, .95, .18]],
  F: [[0, 0, .2, 1], [0, .82, .95, .18], [0, .41, .8, .18]],
  O: [[0, 0, .2, 1], [.8, 0, .2, 1], [0, .82, 1, .18], [0, 0, 1, .18]],
  R: [[0, 0, .2, 1], [0, .82, .92, .18], [0, .42, .92, .18], [.8, .5, .2, .42], [.62, 0, .24, .44]],
  S: [[0, .82, 1, .18], [0, .41, 1, .18], [0, 0, 1, .18], [0, .5, .2, .4], [.8, .1, .2, .4]],
};
await ba.session.reset({});
const { box, turned, rod, finish } = kit({
  wood: 0x8a5a34, wood_dark: 0x5c3c24, board: 0x147278, trim: 0xf6e7c1, cream_glow: 0xfff3d2, // lit at night by render/wayfindingProps.ts
 
  cork: 0xe8af65, blank: 0xb9472f, metal: 0xb8c4c2, ink: 0x1b2530, bucket: 0xe0a02c,
});
const text = (str, h, cx, y, z) => {
  const w = h * .66, gap = h * .2;
  let x = cx - (str.length * w + (str.length - 1) * gap) / 2;
  for (const ch of str) {
    for (const [rx, ry, rw, rh] of GLYPHS[ch] ?? []) box('rack', 'cream_glow', rw * w, rh * h, .024, x + (rx + rw / 2) * w, y + (ry + rh / 2) * h, z);
    x += w + gap;
  }
};
// frame: two posts on feet, a butt tray and a notched rail
for (const s of [-1, 1]) {
  box('rack', 'wood_dark', .1, 2.12, .1, s * .68, 1.06, -.1, .012);
  box('rack', 'wood_dark', .12, .09, .56, s * .68, .045, .02, .012);
}
box('rack', 'wood', 1.42, .08, .36, 0, .16, .04, .012);
box('rack', 'wood_dark', 1.42, .1, .04, 0, .23, .22, .008);
box('rack', 'wood', 1.42, .1, .09, 0, 1.12, -.1, .01);
// sign
box('rack', 'trim', 1.56, .56, .05, 0, 1.86, -.02, .012);
box('rack', 'board', 1.48, .48, .05, 0, 1.86, .006, .01);
text('FREE', .2, 0, 1.86, .042);
text('RODS', .14, 0, 1.67, .042);
// three plain rods standing in the tray, leaning on the rail
for (const x of [-.44, -.06, .32]) {
  const at = (t) => [x, .21 + t * 1.36, .12 - t * .17];
  rod('rack', 'cork', at(0), at(.3), .06);
  rod('rack', 'blank', at(.3), at(1), .034);
  rod('rack', 'metal', at(.36), at(.385), .05);
  rod('rack', 'metal', at(.68), at(.7), .046);
  const [, ry, rz] = at(.25);
  box('rack', 'metal', .03, .05, .09, x, ry, rz + .06);
  turned('rack', 'ink', 'x', [x, ry, rz + .13], [[-.045, .062], [.045, .062]], 10);
  turned('rack', 'metal', 'x', [x, ry, rz + .13], [[-.05, .04], [.05, .04]], 10);
}
// bait bucket
turned('rack', 'bucket', 'y', [.54, .2, .06], [[0, .085], [.2, .11]], 10);
turned('rack', 'ink', 'y', [.54, .4, .06], [[0, .095], [.006, .095]], 10);
const result = await ba.asset.export(await finish(params.out));
return { warnings: result.warnings, bytes: result.bytes };

// Building signs with real shape (#938): src/game/render/buildingSigns.ts hangs them and adds the lettering. From the repo root:
//   ba --session signs script --params '{"out":"<abs path>/src/assets/models/art/signs.glb"}' art/baku/signs.js
// Each is fixed to a wall: its back on z = 0, its foot on y = 0, its front to +z. Materials are named as in artModels.ts.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, loft, turned, rod, finish } = kit({
  body: 0x6e2430, body_d: 0x45161f, cream: 0xefe2c4, soffit: 0xd9c9a4, metal_brass: 0xc79a4a, metal_dark: 0x3a4145, glow_bulb: 0xffdf9a,
});
const bulb = (g, x, y, z, r = 0.075) => turned(g, 'glow_bulb', 'y', [x, y - r, z], [[0, r * 0.5], [r, r], [r * 2, r * 0.5]], 6);

/* ---- cinema canopy: a wedge, so that it reads from a car coming either way ---- */
const M = 'sg_marquee';
const [BACK, FRONT, DEEP, TALL] = [5.5, 4, 2.6, 1.7];
/** The canopy's outline `out` metres bigger all round, at height y */
const plan = (y, out = 0) => [[-BACK - out, y, 0], [-FRONT - out * 0.8, y, DEEP + out], [FRONT + out * 0.8, y, DEEP + out], [BACK + out, y, 0]];
loft(M, 'body', [plan(0.1), plan(TALL - 0.1)]);
loft(M, 'metal_brass', [plan(0, 0.1), plan(0.16, 0.1)]);
loft(M, 'metal_brass', [plan(TALL - 0.16, 0.1), plan(TALL, 0.1)]);
loft(M, 'soffit', [plan(-0.03, -0.18), plan(0.02, -0.18)]);
// bulbs: round the top and bottom edges, and in rows underneath, over the doors
const edge = (y, out, gap) => {
  const p = plan(y, out);
  for (let s = 0; s < 3; s++) {
    const [a, b] = [p[s], p[s + 1]], n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap);
    for (let i = s ? 0 : 1; i < n + (s === 1 ? 1 : 0); i++) bulb(M, a[0] + ((b[0] - a[0]) * i) / n, y, a[2] + ((b[2] - a[2]) * i) / n);
  }
};
edge(0.08, 0.12, 0.42);
edge(TALL - 0.08, 0.12, 0.42);
for (const z of [0.5, 1.2, 1.9]) for (let x = -3.6; x <= 3.61; x += 0.9) bulb(M, x, -0.05, z, 0.09);
// the stays that hold it up
for (const s of [-1, 1]) rod(M, 'metal_dark', [s * 3.9, TALL, 2.2], [s * 3.9, TALL + 2, 0.05], 0.07, 0.07);

/* ---- blade: a tall sign end-on to the wall, read along the street ---- */
const B = 'sg_blade';
const H = 6.2;
const slab = (mat, t, z0, z1, y0, y1) => box(B, mat, t, y1 - y0, z1 - z0, 0, (y0 + y1) / 2, (z0 + z1) / 2);
slab('body', 0.4, 0.35, 2.05, 0.3, H);
slab('metal_brass', 0.46, 0.27, 2.13, 0.16, 0.34);
// a stepped crown
slab('metal_brass', 0.46, 0.27, 2.13, H, H + 0.16);
slab('body', 0.36, 0.55, 1.85, H + 0.16, H + 0.62);
slab('metal_brass', 0.4, 0.5, 1.9, H + 0.62, H + 0.74);
slab('body', 0.3, 0.85, 1.55, H + 0.74, H + 1.25);
slab('metal_brass', 0.34, 0.8, 1.6, H + 1.25, H + 1.36);
for (const y of [0.9, 3.2, 5.5]) for (const x of [-0.12, 0.12]) rod(B, 'metal_dark', [x, y, 0], [x, y, 0.4], 0.09, 0.09);
for (let y = 0.6; y < H - 0.1; y += 0.42) bulb(B, 0, y, 2.1, 0.085);
await ba.asset.export(await finish(params.out));

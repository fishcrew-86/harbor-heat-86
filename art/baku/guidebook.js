// ba --session guidebook script --params '{"out":"<absolute path>/src/assets/models/guidebook.glb"}' art/baku/guidebook.js
// The Security Panel Guidebook lying shut (#888): cover up (+Y), spine to -X, top edge to -Z, its middle at y = 0. The cover's print
// is drawn in the game (guidebookMesh.ts). `hand` is a right hand under its bottom edge, thumb on the cover, its wrist at WRIST there.
import { kit } from './kit.js';
await ba.session.reset({});
const { loft, finish } = kit({ cover: 0x2f4470, scuff: 0x8d9bb8, paper: 0xebe1c8, leaf: 0xc9bb98, red: 0xb3392b, manila: 0xd3bf8b, wire: 0xd5dae2, skin: 0xe2ab86, nail: 0xf0c6a6 });
const range = (n) => [...Array(n).keys()];
const B = 'book', [W, L] = [0.25, 0.34], TOP = 0.0185;

/** A flat piece with rounded corners, from y0 to y1; `r` are its corner radii, from (-x, -z) round by (+x, -z) */
function slab(mat, x0, x1, z0, z1, y0, y1, r = [0, 0, 0, 0], group = B) {
  const at = [[x0, z0, 1, 1, Math.PI], [x1, z0, -1, 1, 1.5 * Math.PI], [x1, z1, -1, -1, 0], [x0, z1, 1, -1, 0.5 * Math.PI]];
  const edge = at.flatMap(([x, z, sx, sz, a], i) => (r[i] ? range(4) : [0]).map((k) => (r[i]
    ? [x + sx * r[i] + Math.cos(a + k * Math.PI / 6) * r[i], z + sz * r[i] + Math.sin(a + k * Math.PI / 6) * r[i]] : [x, z])));
  loft(group, mat, [y0, y1].map((y) => edge.map(([x, z]) => [x, y, z])));
}
/** A round strand through [x, y, z, radius] points */
function strand(group, mat, pts, n = 7) {
  const sub = (a, b) => a.map((c, i) => c - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((c) => c / l); };
  let side = [1, 0, 0];
  loft(group, mat, pts.map((p, i) => {
    const along = unit(sub(pts[Math.min(pts.length - 1, i + 1)].slice(0, 3), pts[Math.max(0, i - 1)].slice(0, 3)));
    const up = unit(cross(along, side));
    side = unit(cross(up, along));
    return range(n).map((k) => { const a = ((k + 0.5) / n) * Math.PI * 2; return [0, 1, 2].map((q) => p[q] + (side[q] * Math.cos(a) + up[q] * Math.sin(a)) * p[3]); });
  }));
}

// two boards, worn at the outer corners
const [x0, x1, z0, z1] = [-W / 2, W / 2, -L / 2, L / 2], R = 0.016;
for (const s of [-1, 1]) {
  const [y0, y1] = s > 0 ? [TOP - 0.0045, TOP] : [-TOP, -TOP + 0.0045];
  slab('cover', x0, x1, z0, z1, y0, y1, [0.004, R, R, 0.004]);
  for (const z of [-1, 1]) slab('scuff', x1 - 0.02, x1 + 0.0008, z > 0 ? z1 - 0.02 : z0 - 0.0008, z > 0 ? z1 + 0.0008 : z0 + 0.02, y0 + 0.0008, y1 - 0.0008, z > 0 ? [0.019, 0, R, 0] : [0, R, 0, 0.019]);
}
// the leaves: well-thumbed bundles that no longer line up, darker between
const leaves = [[0.007, 0.006, 0.004], [0.009, 0.0045, 0.006], [0.0055, 0.0075, 0.005], [0.0085, 0.005, 0.0065]], thick = (2 * TOP - 0.009) / leaves.length;
leaves.forEach(([side, top, foot], i) => {
  const y = -TOP + 0.0045 + i * thick;
  slab('paper', x0 + 0.004, x1 - side, z0 + top, z1 - foot, y + 0.0007, y + thick - 0.0002, [0, 0.01, 0.01, 0]);
  slab('leaf', x0 + 0.004, x1 - side - 0.002, z0 + top + 0.002, z1 - foot - 0.002, y - 0.0002, y + 0.0007);
});
// a tab for each building
['red', 'manila', 'manila'].forEach((mat, i) => slab(mat, x1 - 0.02, x1 + 0.017, z0 + 0.03 + i * 0.058, z0 + 0.078 + i * 0.058, 0.0085 - i * 0.0085, 0.0105 - i * 0.0085, [0, 0.008, 0.008, 0]));
// twin loops of wire through the spine edge
for (const i of range(12)) for (const t of [-0.0032, 0.0032]) {
  const z = z0 + 0.022 + i * (L - 0.044) / 11 + t, c = x0 + 0.004;
  strand(B, 'wire', range(11).map((k) => { const a = (k / 10) * Math.PI * 1.7 - Math.PI * 0.85 + Math.PI; return [c + Math.cos(a) * 0.0185 + 0.002, Math.sin(a) * 0.0255, z, 0.0017]; }), 5);
}

// the hand, palm up: heel below the bottom edge, fingers flat under the back, thumb over on to the cover
const H = 'hand', X = 0.03, under = -TOP;
const palm = (z, w, up, down, x = X, k = 0.75) => range(10).map((i) => { const a = ((i + 0.5) / 10) * Math.PI * 2, p = (v) => Math.sign(v) * Math.abs(v) ** k; return [x + p(Math.cos(a)) * w, (up + down) / 2 + p(Math.sin(a)) * (up - down) / 2, z]; });
loft(H, 'skin', [palm(0.262, 0.024, 0.006, -0.046), palm(0.243, 0.026, 0.005, -0.045), palm(0.222, 0.034, 0.002, -0.046), palm(0.196, 0.041, -0.004, -0.047), palm(0.174, 0.043, under + 0.002, -0.046), palm(0.142, 0.041, under + 0.002, -0.041), palm(0.13, 0.037, under - 0.002, -0.037)]);
[[-0.032, 0.056, 0.0094], [-0.0105, 0.046, 0.0102], [0.011, 0.05, 0.01], [0.0315, 0.068, 0.0088]].forEach(([x, tip, r]) =>
  strand(H, 'skin', [[X + x, under - r - 0.004, 0.146, r], [X + x * 1.06, under - r - 0.005, 0.12, r * 1.06], [X + x * 1.12, under - r - 0.003, tip + 0.032, r], [X + x * 1.14, under - r - 0.0005, tip + 0.008, r * 0.92], [X + x * 1.14, under - r, tip, r * 0.5]], 8));
strand(H, 'skin', [[X + 0.02, -0.02, 0.226, 0.017], [X + 0.036, -0.004, 0.208, 0.0165], [X + 0.043, 0.017, 0.19, 0.0138], [X + 0.041, TOP + 0.0115, 0.168, 0.0125], [X + 0.03, TOP + 0.0105, 0.144, 0.0128], [X + 0.019, TOP + 0.0085, 0.124, 0.0108], [X + 0.0145, TOP + 0.006, 0.1165, 0.005]], 8);
strand(H, 'nail', [[X + 0.0255, TOP + 0.0205, 0.135, 0.002], [X + 0.0215, TOP + 0.0192, 0.128, 0.0052], [X + 0.0185, TOP + 0.0155, 0.1215, 0.0045], [X + 0.017, TOP + 0.013, 0.119, 0.001]], 6);
const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };
